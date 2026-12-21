// @vitest-environment node
/**
 * The confirmation that replaced the questionnaire.
 *
 * The site page stopped leading with a screen and the verdict downstream did
 * not move with it: a blank gate never qualifies, footage may only lower a
 * disposition, and supply requires `qualified`. So a site could submit, film,
 * and be reconstructed, and nothing in the system could promote it.
 *
 * The fix is not a looser verdict. It is a brief we draft from their evidence
 * and they correct, whose confirmation writes their answers as
 * `operator_stated` -- the provenance a verdict needs. These tests pin the two
 * things that makes load-bearing: that confirming reaches `qualified`, and that
 * it cannot launder one of our own guesses into their statement.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { sharedFakeFirestoreState } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return {
    default: {
      firestore: {
        FieldValue: {
          serverTimestamp: () => "SERVER_TIMESTAMP",
          delete: () => FAKE_FIELD_DELETE,
        },
      },
    },
    dbAdmin: sharedFakeFirestore,
  };
});

vi.mock("../logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const { confirmBrief, draftBrief, saveBrief, CONFIRMABLE_BASES } = await import(
  "../utils/siteTaskBrief"
);
const { gateFields } = await import("../../client/src/data/siteTaskQualification");

const REQUEST = "req-1";

it("repeating an unchanged confirmation preserves the context and all retained work", async () => {
  const { projectWebsiteTaskContext } = await import("../utils/websiteTaskContext");
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-10-29T06:00:00Z"));
    sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, {
      request: { buyerType: "site_operator", capture_mode: "self_capture" },
    });
    await saveBrief(draftBrief({ requestId: REQUEST, summary: "Move one sealed part into its tray",
      captureMode: "self_capture", proposed: [] }));
    await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana" });
    const prior = structuredClone(sharedFakeFirestoreState.docs.get(`siteTaskBriefs/${REQUEST}`));
    const request = sharedFakeFirestoreState.docs.get(`inboundRequests/${REQUEST}`)!;
    sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, { ...request,
      capture_coverage_request: { state: "completed" }, capture_coverage_pending: false });
    const before = structuredClone([...sharedFakeFirestoreState.docs.entries()]);
    vi.setSystemTime(new Date("2026-10-29T06:01:00Z"));
    await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana" });
    const next = sharedFakeFirestoreState.docs.get(`siteTaskBriefs/${REQUEST}`);
    const firstContext = projectWebsiteTaskContext(prior);
    const nextContext = projectWebsiteTaskContext(next);
    const { context_digest: firstDigest, confirmed_at: firstTime, ...firstInputs } = firstContext;
    const { context_digest: nextDigest, confirmed_at: nextTime, ...nextInputs } = nextContext;
    expect(nextInputs).toEqual(firstInputs);
    expect(nextTime).toBe(firstTime);
    expect(nextDigest).toBe(firstDigest);
    expect([...sharedFakeFirestoreState.docs.entries()]).toEqual(before);
  } finally { vi.useRealTimers(); }
});

async function confirmedExample(operatorUnknown?: string[]) {
  sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, {
    request: { buyerType: "site_operator", capture_mode: "self_capture" },
  });
  await saveBrief(draftBrief({ requestId: REQUEST, summary: "Move one sealed part into its tray",
    captureMode: "self_capture", proposed: [] }));
  return confirmBrief({ requestId: REQUEST, confirmedBy: "Dana", operatorUnknown });
}

it("keeps unknown-field ordering and the original attester on an unchanged confirmation", async () => {
  const { projectWebsiteTaskContext } = await import("../utils/websiteTaskContext");
  const first = (await confirmedExample(["sceneStability", "taskShape"]))!;
  const before = structuredClone([...sharedFakeFirestoreState.docs.entries()]);
  const next = (await confirmBrief({ requestId: REQUEST, confirmedBy: "Another operator",
    operatorUnknown: ["taskShape", "sceneStability"] }))!;
  expect(next.brief.confirmedBy).toBe("Dana");
  expect(projectWebsiteTaskContext(next.brief)).toEqual(projectWebsiteTaskContext(first.brief));
  expect([...sharedFakeFirestoreState.docs.entries()]).toEqual(before);
});

it("reuses a legacy confirmation without adding task-family or unknown-field semantics", async () => {
  const { projectWebsiteTaskContext } = await import("../utils/websiteTaskContext");
  await confirmedExample();
  const legacy = sharedFakeFirestoreState.docs.get(`siteTaskBriefs/${REQUEST}`)!;
  delete legacy.taskFamily;
  legacy.operatorUnknown = null;
  legacy.unresolved = ["sceneStability"];
  sharedFakeFirestoreState.docs.set(`siteTaskBriefs/${REQUEST}`, legacy);
  const prior = projectWebsiteTaskContext(legacy as any);
  const before = structuredClone([...sharedFakeFirestoreState.docs.entries()]);
  const next = (await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana" }))!;
  expect(next.brief).not.toHaveProperty("taskFamily");
  expect(projectWebsiteTaskContext(next.brief)).toEqual(prior);
  expect([...sharedFakeFirestoreState.docs.entries()]).toEqual(before);
});

it("backfills only a missing confirmation alias using the retained original time", async () => {
  const first = (await confirmedExample())!;
  const raw = sharedFakeFirestoreState.docs.get(`inboundRequests/${REQUEST}`)!;
  delete raw.site_task_brief_confirmed_at;
  raw.capture_coverage_request = { state: "completed" };
  raw.capture_coverage_pending = false;
  const expected = structuredClone([...sharedFakeFirestoreState.docs.entries()]);
  expected.find(([path]) => path === `inboundRequests/${REQUEST}`)![1]
    .site_task_brief_confirmed_at = first.brief.confirmedAtIso;
  await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana" });
  expect([...sharedFakeFirestoreState.docs.entries()]).toEqual(expected);
});

it("does not recreate a missing job from a retained confirmed brief", async () => {
  await confirmedExample();
  sharedFakeFirestoreState.docs.delete(`inboundRequests/${REQUEST}`);
  const before = structuredClone([...sharedFakeFirestoreState.docs.entries()]);
  await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana" });
  expect([...sharedFakeFirestoreState.docs.entries()]).toEqual(before);
});

it("a real task edit still creates a fresh confirmation and processing identity", async () => {
  const { projectWebsiteTaskContext } = await import("../utils/websiteTaskContext");
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-10-29T06:00:00Z"));
    const first = (await confirmedExample())!;
    vi.setSystemTime(new Date("2026-10-29T06:01:00Z"));
    const next = (await confirmBrief({ requestId: REQUEST, confirmedBy: "Another operator",
      summary: "Move the sealed part into a different tray" }))!;
    expect(next.brief.confirmedAtIso).toBe("2026-10-29T06:01:00.000Z");
    expect(next.brief.confirmedBy).toBe("Another operator");
    expect(projectWebsiteTaskContext(next.brief).context_digest)
      .not.toBe(projectWebsiteTaskContext(first.brief).context_digest);
    expect(sharedFakeFirestoreState.docs.get(`siteTaskBriefs/${REQUEST}`)?.summary).toBe(next.brief.summary);
  } finally { vi.useRealTimers(); }
});

it.each(["brief", "answers"])("a no-op confirmation still fences a concurrent %s edit", async kind => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  await confirmedExample();
  const original = sharedFakeFirestore.runTransaction.bind(sharedFakeFirestore);
  const intercept = vi.spyOn(sharedFakeFirestore, "runTransaction").mockImplementationOnce(async callback => {
    const path = kind === "brief" ? `siteTaskBriefs/${REQUEST}` : `inboundRequests/${REQUEST}`;
    const record = sharedFakeFirestoreState.docs.get(path)!;
    sharedFakeFirestoreState.docs.set(path, { ...record, ...(kind === "brief"
      ? { summary: "A concurrent task correction" }
      : { siteTaskGates: { sceneStability: clearValue("sceneStability") } }) });
    return original(callback);
  });
  try {
    await expect(confirmBrief({ requestId: REQUEST, confirmedBy: "Dana" }))
      .rejects.toThrow(kind === "brief" ? "brief_changed_before_confirmation" : "brief_answers_changed_before_confirmation");
  } finally { intercept.mockRestore(); }
});

/** The clear option for a gate, which is what a passing answer looks like. */
function clearValue(fieldId: string): string {
  const field = gateFields.find((candidate) => candidate.id === fieldId);
  const clear = field?.options.find((option) => option.verdict === "clear");
  return clear?.value ?? field?.options[0]?.value ?? "";
}

/** Every self-capture gate proposed from evidence, all of it confirmable. */
function fullyProposed() {
  return gateFields
    .filter((field) => !field.bindsForCaptureModes?.includes("site_visit") || field.id !== "serviceArea")
    .filter((field) => field.id !== "serviceArea")
    .map((field) => ({
      fieldId: field.id,
      value: clearValue(field.id),
      basis: "description" as const,
      reading: `Operator stated: ${field.id}`,
    }));
}

beforeEach(() => {
  sharedFakeFirestoreState.docs.clear();
});

describe("drafting a brief", () => {
  it("leaves a gate we only assumed in the unresolved list", async () => {
    // The line that stops the brief filling itself in. An assumption is a
    // question wearing an answer's clothes.
    const brief = draftBrief({
      requestId: REQUEST,
      summary: "Cartons from a conveyor onto a pallet",
      captureMode: "self_capture",
      proposed: [
        {
          fieldId: "sceneStability",
          value: clearValue("sceneStability"),
          basis: "observation",
          reading: "The pallet station does not move between the clips",
        },
        {
          fieldId: "taskShape",
          value: clearValue("taskShape"),
          basis: "assumption",
          reading: "Probably one repeated job, going by the description",
        },
      ],
    });

    expect(brief.unresolved).toContain("taskShape");
    expect(brief.unresolved).toContain("sceneStability");
  });

  it("asks the capture-blocking questions first", async () => {
    // Order is the whole difference between a form and a next action. Only the
    // gates that change what to film are worth holding a recording for.
    const brief = draftBrief({
      requestId: REQUEST,
      summary: "Cartons",
      captureMode: "self_capture",
      proposed: [],
    });

    const firstThree = brief.unresolved.slice(0, 3);
    expect(firstThree).toContain("sceneStability");
    expect(firstThree).toContain("taskShape");
    expect(firstThree).toContain("objectVariety");
    // The business facts come after, because no camera answers them.
    expect(brief.unresolved.indexOf("deploymentTimeline")).toBeGreaterThan(2);
  });

  it("drops a proposal for a gate that does not bind this capture mode", async () => {
    const brief = draftBrief({
      requestId: REQUEST,
      summary: "Cartons",
      captureMode: "self_capture",
      proposed: [
        {
          fieldId: "serviceArea",
          value: clearValue("serviceArea"),
          basis: "description",
          reading: "They told us where it is",
        },
      ],
    });

    // Service area is about our driving, not their room, and a self-capture is
    // not held to it.
    expect(brief.proposed.map((answer) => answer.fieldId)).not.toContain("serviceArea");
  });
});

describe("confirming a brief is the attestation", () => {
  it("writes every answer as operator-stated and reaches a verdict", async () => {
    // The dead end, closed. Before this there was no path from an unscreened
    // submission to `qualified` -- not through footage, not through anything.
    sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, {
      requestId: REQUEST,
      request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us" },
    });
    await saveBrief(
      draftBrief({
        requestId: REQUEST,
        summary: "Cartons from a conveyor onto a pallet",
        captureMode: "self_capture",
        proposed: fullyProposed(),
      }),
    );

    const result = await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana Okafor" });

    expect(result).toBeTruthy();
    expect(result!.disposition).toBe("qualified");
    expect(result!.readiness.nextAction).not.toContain("Your footage");
    expect(result!.readiness.stage).toBe("capture_needed");
    for (const source of Object.values(result!.sources)) {
      expect(source).toBe("operator_stated");
    }

    const stored = sharedFakeFirestoreState.docs.get(`inboundRequests/${REQUEST}`) as Record<
      string,
      unknown
    >;
    expect(stored.site_task_brief_confirmed_at).toBeTruthy();
    expect((stored.site_task_triage as Record<string, unknown>).disposition).toBe("qualified");
  });

  it("requires proposal review after a material correction even on the first confirmation", async () => {
    const recommendation = { id: "pre-confirmation-plan", purpose: "Prior scope" };
    const listing = { enabled: true, details: { title: "Independent approved public title" } };
    sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, {
      requestId: REQUEST, request: { buyerType: "site_operator", capture_mode: "self_capture" },
      siteTaskGates: { sceneStability: "stable" }, pilot_recommendation: recommendation, public_task_listing: listing,
    });
    await saveBrief(draftBrief({ requestId: REQUEST, summary: "Cartons", captureMode: "self_capture", proposed: [] }));
    await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana", operatorAnswers: { sceneStability: "rearranged" } });
    const stored = sharedFakeFirestoreState.docs.get(`inboundRequests/${REQUEST}`) as any;
    expect(stored.pilot_recommendation).toEqual({ ...recommendation, reviewRequired: true });
    expect(stored.public_task_listing).toEqual(listing);
  });
  it("refuses to turn one of our assumptions into their answer", async () => {
    // The worst outcome available here would be a `qualified` verdict nobody
    // actually made. An assumption has to be answered, not accepted.
    sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, {
      requestId: REQUEST,
      request: { buyerType: "site_operator", capture_mode: "self_capture" },
    });
    const proposed = fullyProposed().map((answer) =>
      answer.fieldId === "objectVariety" ? { ...answer, basis: "assumption" as const } : answer,
    );
    await saveBrief(
      draftBrief({ requestId: REQUEST, summary: "Cartons", captureMode: "self_capture", proposed }),
    );

    const result = await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana Okafor" });

    expect(result!.answers.objectVariety).toBeUndefined();
    expect(result!.disposition).not.toBe("qualified");
    expect(CONFIRMABLE_BASES).not.toContain("assumption");
  });

  it("lets the operator's correction win over our reading", async () => {
    sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, {
      requestId: REQUEST,
      request: { buyerType: "site_operator", capture_mode: "self_capture" },
    });
    const wrongValue = gateFields
      .find((field) => field.id === "sceneStability")!
      .options.find((option) => option.verdict !== "clear")!.value;

    await saveBrief(
      draftBrief({
        requestId: REQUEST,
        summary: "Cartons",
        captureMode: "self_capture",
        proposed: fullyProposed().map((answer) =>
          answer.fieldId === "sceneStability" ? { ...answer, value: wrongValue } : answer,
        ),
      }),
    );

    const result = await confirmBrief({
      requestId: REQUEST,
      confirmedBy: "Dana Okafor",
      operatorAnswers: { sceneStability: clearValue("sceneStability") },
    });

    expect(result!.answers.sceneStability).toBe(clearValue("sceneStability"));
  });

  it("treats 'I do not know' as an outstanding question, not a loop", async () => {
    sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, {
      requestId: REQUEST,
      request: { buyerType: "site_operator", capture_mode: "self_capture" },
    });
    await saveBrief(
      draftBrief({
        requestId: REQUEST,
        summary: "Cartons",
        captureMode: "self_capture",
        proposed: fullyProposed(),
      }),
    );

    const result = await confirmBrief({
      requestId: REQUEST,
      confirmedBy: "Dana Okafor",
      operatorUnknown: ["accessWindow"],
    });

    // Blank, recorded, and blocking exactly what it blocks -- and the
    // confirmation still succeeded rather than bouncing them back to the form.
    expect(result!.answers.accessWindow).toBeUndefined();
    expect(result!.brief.operatorUnknown).toContain("accessWindow");
    expect(result!.readiness.blockingEvaluation).toContain("accessWindow");
    // It does not block a recording, so they can still film.
    expect(result!.readiness.blockingCapture).not.toContain("accessWindow");
  });

  it("ignores an answer for a field that is not a gate", async () => {
    sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, {
      requestId: REQUEST,
      request: { buyerType: "site_operator", capture_mode: "self_capture" },
    });
    await saveBrief(
      draftBrief({
        requestId: REQUEST,
        summary: "Cartons",
        captureMode: "self_capture",
        proposed: fullyProposed(),
      }),
    );

    const result = await confirmBrief({
      requestId: REQUEST,
      confirmedBy: "Dana Okafor",
      operatorAnswers: { notAGate: "whatever", sceneStability: clearValue("sceneStability") },
    });

    expect(result!.answers.notAGate).toBeUndefined();
  });

  it("returns null when there is no brief to confirm", async () => {
    expect(await confirmBrief({ requestId: "req-nobody", confirmedBy: "Dana" })).toBeNull();
  });
});

it("preserves an agreed pilot's brief and does not queue video work for a description-only confirmation", async () => {
  sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, { request: { buyerType: "site_operator", capture_mode: "self_capture" } });
  await saveBrief(draftBrief({ requestId: REQUEST, summary: "Move one sealed part into its tray", captureMode: "self_capture", proposed: [] }));
  await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana" });
  const prior = sharedFakeFirestoreState.docs.get(`siteTaskBriefs/${REQUEST}`);
  const request = sharedFakeFirestoreState.docs.get(`inboundRequests/${REQUEST}`)!;
  expect(request.capture_coverage_pending).toBeUndefined();
  sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, { ...request, job_marketplace: { agreement: { proposalId: "selected-proposal" } } });
  await expect(confirmBrief({ requestId: REQUEST, confirmedBy: "Dana", summary: "A different physical task" })).rejects.toThrow("A deployment agreement is recorded");
  expect(sharedFakeFirestoreState.docs.get(`siteTaskBriefs/${REQUEST}`)).toEqual(prior);
});

it("a gate changed to 'I am not sure' is gone from the job and the brief, and an unchanged press is then accepted", async () => {
  sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, { request: { buyerType: "site_operator", capture_mode: "self_capture" } });
  await saveBrief(draftBrief({ requestId: REQUEST, summary: "Move one sealed part into its tray", captureMode: "self_capture", proposed: [] }));
  await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana", operatorUnknown: [],
    operatorAnswers: { sceneStability: clearValue("sceneStability"), objectVariety: clearValue("objectVariety") } });
  // What a screening call settled lives beside the answers and is not this writer's to drop.
  const call = { cleared_field_ids: [], answered_field_ids: [], resolved_by: "ops", resolved_at: "2026-12-01T00:00:00.000Z", note: "Spoke" };
  const stored = sharedFakeFirestoreState.docs.get(`inboundRequests/${REQUEST}`)!;
  (stored.site_task_triage as Record<string, unknown>).call_resolution = call;
  stored.workspace_task = { notes: "kept" };

  await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana", operatorUnknown: ["sceneStability"],
    pilotIntent: { pilotConsideration: "yes", deploymentPath: "this_site" } });

  const job = sharedFakeFirestoreState.docs.get(`inboundRequests/${REQUEST}`)!;
  const brief = sharedFakeFirestoreState.docs.get(`siteTaskBriefs/${REQUEST}`)!;
  expect(job.siteTaskGates).not.toHaveProperty("sceneStability");
  expect(job.siteTaskGates).toHaveProperty("objectVariety");
  expect(job.site_task_gate_sources).not.toHaveProperty("sceneStability");
  expect(brief.operatorAnswers).not.toHaveProperty("sceneStability");
  expect(brief.operatorUnknown).toEqual(["sceneStability"]);
  expect((job.site_task_triage as Record<string, unknown>).call_resolution).toEqual(call);
  expect(job.workspace_task).toMatchObject({ notes: "kept" });

  sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, { ...job, job_marketplace: { agreement: { proposalId: "selected-proposal" } } });
  const before = structuredClone([...sharedFakeFirestoreState.docs.entries()]);
  const again = await confirmBrief({ requestId: REQUEST, confirmedBy: "Dana", operatorUnknown: ["sceneStability"] });
  expect(again!.reusedConfirmation).toBe(true);
  expect([...sharedFakeFirestoreState.docs.entries()]).toEqual(before);
});

/** Owner decision 2026-11-07, "Confirm at upload": the data-layer rules behind the start form's one box. */
describe("a brief confirmed at submission", () => {
  const SUBMITTED = "2026-11-07T14:00:00.000Z";
  const base = {
    requestId: REQUEST,
    summary: "  Pick up each packed carton and place it at the end of the table  ",
    captureMode: "self_capture",
    consent: { granted: true, statementVersion: "2026-11-07.v1" },
    statedAnswers: {} as Record<string, string>,
    successCriteria: null,
    confirmedBy: "site-job-fixture",
    submittedAtIso: SUBMITTED,
  };

  it("is confirmed by the submission, in the site's words, by the submitter, at the submission time", async () => {
    const { briefConfirmedAtSubmission, confirmedAtSubmission } = await import("../utils/siteTaskBrief");
    const brief = briefConfirmedAtSubmission({ ...base, statedAnswers: { sceneStability: "stable", notAGate: "x" } })!;
    expect(brief).toMatchObject({
      summary: "Pick up each packed carton and place it at the end of the table",
      confirmedAtIso: SUBMITTED, draftedAtIso: SUBMITTED, confirmedBy: "site-job-fixture",
      operatorAnswers: { sceneStability: "stable" }, operatorUnknown: [], successCriteria: null,
      submissionConsent: { statementVersion: "2026-11-07.v1", recordedAtIso: SUBMITTED },
      // Owner direction 2026-11-23: the Pipeline's reading decides the family, never a keyword guess.
      taskFamily: "general_task", taskFamilyFromReading: true,
    });
    expect(brief.unresolved).not.toContain("sceneStability");
    expect(confirmedAtSubmission(brief)).toBe(true);
    expect(confirmedAtSubmission({ ...brief, confirmedAtIso: "2026-11-08T00:00:00.000Z" })).toBe(false);
    expect(confirmedAtSubmission({ ...brief, confirmedAtIso: null })).toBe(false);
  });

  it.each([
    { label: "no box", change: { consent: undefined } },
    { label: "an unticked box", change: { consent: { granted: false, statementVersion: "2026-11-07.v1" } } },
    { label: "a statement the site was not shown", change: { consent: { granted: true, statementVersion: "2026-10-06.v1" } } },
    { label: "a string instead of the box", change: { consent: "yes" } },
    { label: "no description", change: { summary: "   " } },
    { label: "the placeholder description", change: { summary: "Your site task" } },
    { label: "no submitter", change: { confirmedBy: " " } },
    { label: "no submission time", change: { submittedAtIso: "not a time" } },
  ])("confirms nothing with $label", async ({ change }) => {
    const { briefConfirmedAtSubmission } = await import("../utils/siteTaskBrief");
    expect(briefConfirmedAtSubmission({ ...base, ...change } as typeof base)).toBeNull();
  });

  // Owner, 2026-12-01 ("i approve"): the start form shows no confirmation line of its own; the press under its one line
  // confirms, recorded under that line's version, and only beside that same line as the post's description authority.
  it("confirms under the start form's line only beside that same line, and still under an older form's own line", async () => {
    const { briefConfirmedAtSubmission } = await import("../utils/siteTaskBrief");
    for (const line of ["2026-11-29.v7", "2026-11-30.v9"])
      expect(briefConfirmedAtSubmission({ ...base, consent: { granted: true, statementVersion: line }, descriptionAuthorityVersion: line })
        ?.submissionConsent).toEqual({ statementVersion: line, recordedAtIso: SUBMITTED });
    for (const shown of ["2026-11-30.v9", "2026-11-23.v6", null, undefined])
      expect(briefConfirmedAtSubmission({ ...base, consent: { granted: true, statementVersion: "2026-11-29.v7" },
        descriptionAuthorityVersion: shown }), String(shown)).toBeNull();
    // A form loaded before 2026-12-01 sends the line it showed under the box, whatever its description authority.
    expect(briefConfirmedAtSubmission({ ...base, consent: { granted: true, statementVersion: "2026-11-21.v2" },
      descriptionAuthorityVersion: "2026-11-29.v7" })?.submissionConsent).toEqual({ statementVersion: "2026-11-21.v2", recordedAtIso: SUBMITTED });
    expect(briefConfirmedAtSubmission({ ...base, consent: { granted: true, statementVersion: "2026-11-21.v2" } })?.submissionConsent)
      .toEqual({ statementVersion: "2026-11-21.v2", recordedAtIso: SUBMITTED });
  });

  it("clears the confirmation when the task changes, keeps it when nothing changed, and never confirms", async () => {
    const { briefConfirmedAtSubmission, reviseBriefTask, getBrief } = await import("../utils/siteTaskBrief");
    const brief = briefConfirmedAtSubmission(base)!;
    sharedFakeFirestoreState.docs.set(`siteTaskBriefs/${REQUEST}`, structuredClone(brief));
    sharedFakeFirestoreState.docs.set(`inboundRequests/${REQUEST}`, { request: { buyerType: "site_operator" },
      site_task_brief_confirmed_at: SUBMITTED });

    const same = await reviseBriefTask({ requestId: REQUEST, summary: brief.summary, revisedBy: "ops-fixture" });
    expect(same).toMatchObject({ reconfirmationRequired: false });
    expect(await getBrief(REQUEST)).toEqual(brief);

    const edited = await reviseBriefTask({ requestId: REQUEST, summary: "Open the cabinet door", revisedBy: "ops-fixture" });
    expect(edited?.reconfirmationRequired).toBe(true);
    expect(await getBrief(REQUEST)).toMatchObject({ summary: "Open the cabinet door", confirmedAtIso: null, confirmedBy: null,
      submissionConsent: brief.submissionConsent, lastTaskEdit: { by: "ops-fixture", clearedConfirmedAtIso: SUBMITTED } });
    expect(sharedFakeFirestoreState.docs.get(`inboundRequests/${REQUEST}`)!.site_task_brief_confirmed_at).toBeUndefined();
    expect(await reviseBriefTask({ requestId: "req-nobody", summary: "x", revisedBy: "ops-fixture" })).toBeNull();
  });

  it("leaves a legacy brief's task context and evidence digests exactly as they were", async () => {
    const { projectWebsiteTaskContext } = await import("../utils/websiteTaskContext");
    const { scientificBriefDigest } = await import("../utils/jobEvidenceContract");
    // A brief confirmed through the review before 2026-11-07, as stored then.
    const legacy = {
      requestId: "legacy-fixture", summary: "Move one sealed part into its tray", proposed: [], unresolved: ["taskShape"],
      captureMode: "self_capture" as const, draftedAtIso: "2026-10-20T10:00:00.000Z", draftedFrom: [],
      confirmedAtIso: "2026-10-21T10:00:00.000Z", confirmedBy: "Dana", operatorAnswers: { sceneStability: "stable" },
      operatorUnknown: [], successCriteria: { successDefinition: "Part in tray", successRate: 90, cycleTimeSeconds: 20, unknown: false },
    };
    expect(projectWebsiteTaskContext(legacy).context_digest)
      .toBe("sha256:93a13cf6fa7e2aa6af218dcc5cda3a4a04d9f01e23c18fd430c43985bad38fef");
    expect(scientificBriefDigest(legacy)).toBe("sha256:9d16d978194085f73b9b0e89028fdbe9a46d7bcfcc01adb88ca5466426fdba6b");
  });
});

/**
 * One projection writes a confirmation onto the job, for the review click and
 * for the submission itself (2026-11-07). Under the submission rule an unasked
 * gate is a disclosed unknown, never a stop; a stated blocking or marginal
 * answer still is, and an older brief is screened exactly as before.
 */
describe("the confirmation projection", () => {
  const binding = (mode: string) => gateFields.filter((field) => !field.bindsForCaptureModes || field.bindsForCaptureModes.includes(mode as never));
  const base = { summary: "Pick up each packed carton and place it at the end of the table", captureMode: "self_capture" as const,
    successCriteria: null };
  const consent = { statementVersion: "2026-11-07.v1", recordedAtIso: "2026-11-07T14:00:00.000Z" };

  it("screens an older brief exactly as before: an unanswered gate needs a conversation and nothing is disclosed", async () => {
    const { projectConfirmationOntoJob } = await import("../utils/siteTaskBrief");
    const { triageGateAnswers } = await import("../../client/src/lib/gateTriage");
    const projection = projectConfirmationOntoJob({ brief: base, answers: {}, confirmedAt: "SERVER_TIMESTAMP", atIso: consent.recordedAtIso });
    expect(projection.disposition).toBe(triageGateAnswers({}, undefined, "self_capture").disposition);
    expect(projection.disposition).toBe("needs_conversation");
    expect(projection.jobFields.site_task_triage).not.toHaveProperty("disclosed_unknown_field_ids");
    expect(projection.jobFields).not.toHaveProperty("workspace_task");
  });

  it("carries a submission-confirmed brief's unasked gates as disclosed unknowns and qualifies it", async () => {
    const { projectConfirmationOntoJob } = await import("../utils/siteTaskBrief");
    const projection = projectConfirmationOntoJob({ brief: { ...base, submissionConsent: consent }, answers: {},
      confirmedAt: consent.recordedAtIso, atIso: consent.recordedAtIso,
      workspace: { successCriteria: { successDefinition: "Upright", successRate: null, cycleTimeSeconds: null, unknown: false } } });
    expect(projection.disposition).toBe("qualified");
    expect(projection.disclosedUnknown).toEqual(binding("self_capture").map((field) => field.id));
    expect(projection.jobFields).toMatchObject({
      siteTaskGates: {}, site_task_brief_confirmed_at: consent.recordedAtIso,
      site_task_triage: { disposition: "qualified", incomplete: true, disclosed_unknown_field_ids: projection.disclosedUnknown },
      site_task_scope: { supported: true, kind: "rigid_pick_and_place", screenedAtIso: consent.recordedAtIso },
      workspace_task: { terms: { successDefinition: "Upright", successRate: null, cycleTimeSeconds: null } },
    });
  });

  it("keeps a stated blocking answer and a stated marginal answer as the stops they are", async () => {
    const { projectConfirmationOntoJob } = await import("../utils/siteTaskBrief");
    const fields = binding("self_capture");
    const blocking = fields.find((field) => field.options.some((option) => option.verdict === "blocking"))!;
    const marginal = fields.find((field) => field.options.some((option) => option.verdict === "marginal"))!;
    const project = (answers: Record<string, string>) => projectConfirmationOntoJob({ brief: { ...base, submissionConsent: consent },
      answers, confirmedAt: consent.recordedAtIso, atIso: consent.recordedAtIso }).disposition;
    expect(project({ [blocking.id]: blocking.options.find((option) => option.verdict === "blocking")!.value })).toBe("not_now");
    expect(project({ [marginal.id]: marginal.options.find((option) => option.verdict === "marginal")!.value })).toBe("needs_conversation");
  });

  it("lets a disclosed unknown block neither a recording nor an evaluation, and only when it is disclosed", async () => {
    const { assessReadiness } = await import("../../client/src/lib/siteTaskReadiness");
    const input = { answers: {}, captureMode: "self_capture", briefDrafted: true, briefConfirmed: true,
      evidence: { hasAny: true, hasVisual: true, explainsTask: true, coversScene: true }, reconstructed: true };
    expect(assessReadiness(input).isSupply).toBe(false);
    const all = binding("self_capture").map((field) => field.id);
    expect(assessReadiness({ ...input, disclosedUnknown: all })).toMatchObject({ isSupply: true, blockingCapture: [], blockingEvaluation: [] });
    expect(assessReadiness({ ...input, disclosedUnknown: all.slice(1) }).isSupply).toBe(false);
  });
});
