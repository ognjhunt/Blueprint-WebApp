// @vitest-environment jsdom
/**
 * The click that was missing.
 *
 * Tier 2 built the brief, the attestation, and the readiness ladder, and
 * shipped no way for an operator to confirm anything — so no site could reach
 * `qualified` through the new path, and the dead end was still a dead end. This
 * is the UI that closes it, so these tests pin the two things that make it an
 * attestation rather than a form: the operator's correction is what gets sent,
 * and "I am not sure" is a real answer that neither loops nor blocks.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/csrf", () => ({
  withCsrfHeader: async (headers: Record<string, string>) => headers,
}));

const authMocks = vi.hoisted(() => ({
  currentUser: null as unknown,
  listeners: [] as Array<(user: unknown) => void>,
  signInWithGoogle: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  sendEmailVerification: vi.fn(async () => undefined),
  workspaceRequest: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/accountAuth", () => ({
  watchAuth: async (listener: (user: unknown) => void) => {
    authMocks.listeners.push(listener);
    listener(authMocks.currentUser);
    return () => undefined;
  },
  currentAuthUser: async () => authMocks.currentUser,
  signInWithGoogleAccount: authMocks.signInWithGoogle,
  createPasswordAccount: authMocks.createUserWithEmailAndPassword,
  signInPasswordAccount: authMocks.signInWithEmailAndPassword,
  sendAccountVerification: authMocks.sendEmailVerification,
}));
vi.mock("@/lib/workspaceRequest", () => ({
  WorkspaceRequestError: class extends Error {},
  workspaceRequest: authMocks.workspaceRequest,
}));

import { TaskBriefReview, type DraftedBrief } from "@/components/site/TaskBriefReview";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  authMocks.currentUser = null;
  authMocks.listeners.length = 0;
  for (const mock of [
    authMocks.signInWithGoogle, authMocks.createUserWithEmailAndPassword,
    authMocks.signInWithEmailAndPassword, authMocks.sendEmailVerification, authMocks.workspaceRequest,
  ]) mock.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A brief with one confirmable answer and one open question. */
function brief(overrides: Partial<DraftedBrief> = {}): DraftedBrief {
  return {
    summary: "Cartons from a conveyor onto a pallet",
    captureMode: "self_capture",
    proposed: [
      {
        fieldId: "sceneStability",
        value: "stable",
        basis: "observation",
        reading: "The pallet station does not move between the clips.",
      },
      {
        fieldId: "objectVariety",
        value: "under_10",
        basis: "assumption",
        reading: "Guessing from the description; please confirm.",
      },
    ],
    unresolved: ["accessWindow"],
    successCriteria: { successDefinition: "Carton reaches the pallet without damage", successRate: 95, cycleTimeSeconds: 30, unknown: false },
    ...overrides,
  };
}

function lastConfirmBody(): Record<string, unknown> {
  const call = fetchMock.mock.calls.find(([url]) => String(url).includes("/confirm"));
  return JSON.parse((call?.[1] as { body: string }).body);
}

describe("confirming a brief is an attestation", () => {
  it("shows what we understood, with where each answer came from", () => {
    render(<TaskBriefReview token="tok" brief={brief()} />);

    // The summary is the site's to correct: it is what the job is screened as.
    expect(screen.getByLabelText(/^Describe the job/)).toHaveValue("Cartons from a conveyor onto a pallet");
    // The confirmable answer shows its basis.
    expect(screen.getByText(/seen in your video/i)).toBeInTheDocument();
    // The assumption is not pre-filled as an answer -- it is an open question,
    // and so is the unresolved gate. Both show the open-question copy.
    expect(screen.getAllByText(/could not tell from what you sent/i).length).toBe(2);
  });

  it("sends the operator's name and their correction, not our reading", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, disposition: "qualified", stage: "capture_needed", nextAction: "Film it." }),
    });

    render(<TaskBriefReview token="tok" brief={brief()} />);

    // Correct the one confirmable answer.
    fireEvent.change(screen.getByLabelText(/between shifts/i), { target: { value: "reconfigured" } });
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana Okafor" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));

    await waitFor(() => expect(screen.getByText(/that is confirmed/i)).toBeInTheDocument());

    const body = lastConfirmBody();
    expect(body.confirmedBy).toBe("Dana Okafor");
    expect((body.answers as Record<string, string>).sceneStability).toBe("reconfigured");
  });

  it("treats 'I am not sure' on an open question as unknown, and still confirms", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, disposition: "needs_conversation", stage: "capture_needed", nextAction: "Film it." }),
    });

    render(<TaskBriefReview token="tok" brief={brief()} />);

    // The open question defaults to unset; choosing "not sure" records it as
    // unknown rather than looping or blocking.
    const openSelect = screen.getByLabelText(/distinct items/i);
    fireEvent.change(openSelect, { target: { value: "__unknown" } });
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));

    await waitFor(() => expect(screen.getByText(/that is confirmed/i)).toBeInTheDocument());

    const body = lastConfirmBody();
    expect(body.unknown).toContain("objectVariety");
    expect((body.answers as Record<string, string>).objectVariety).toBeUndefined();
  });

  // Owner, 2026-11-30 (friction audit S-4): the start form never asks a name, and the private link already says who
  // confirms, so the name is optional here too; without one the confirmation is the site's, as the reword form records it.
  it("confirms without a name, recorded as the site's, and says the name is optional", async () => {
    render(<TaskBriefReview token="tok" brief={brief()} />);
    expect(screen.getByLabelText("Your name (optional)")).not.toBeRequired();

    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/confirm"))).toBe(true));
    expect(lastConfirmBody().confirmedBy).toBe("site");
    expect(screen.queryByText(/add your name/i)).toBeNull();
  });

  it("starts with no name when the last confirmation was the site's own", () => {
    render(<TaskBriefReview token="tok" brief={brief({ confirmedBy: "site" })} />);
    expect(screen.getByLabelText("Your name (optional)")).toHaveValue("");
  });

  it("surfaces the next action the verdict returns, not a raw disposition", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        disposition: "qualified",
        stage: "capture_needed",
        nextAction: "We have enough to guide the recording. Film the work area now.",
        stillNeeded: ["deploymentTimeline"],
      }),
    });

    render(<TaskBriefReview token="tok" brief={brief()} />);
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));

    await waitFor(() =>
      expect(screen.getByText(/enough to guide the recording/i)).toBeInTheDocument(),
    );
    expect(screen.getByText(/deploymentTimeline/)).toBeInTheDocument();
  });
});

const confirmed = (extra: Record<string, unknown> = {}) => ({
  ok: true,
  status: 200,
  json: async () => ({ ok: true, disposition: "qualified", stage: "capture_needed", nextAction: "Film it.", ...extra }),
});

describe("bounded progressive review", () => {
  it("saves a factual correction without requiring a goal or an account", async () => {
    fetchMock.mockResolvedValueOnce(confirmed());
    render(<TaskBriefReview token="tok" brief={brief({ successCriteria: null, confirmedBy: "Dana",
      operatorAnswers: { sceneStability: "stable" } })} optionalAccount
      account={{ claimed: false, email: "dana@acme.example", claimToken: "claim-tok" }} />);
    expect(screen.queryByLabelText(/choose a password/i)).toBeNull();
    expect(screen.getByLabelText(/^save to my account$/i)).not.toBeChecked();
    fireEvent.change(screen.getByLabelText(/between shifts/i), { target: { value: "minor_drift" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));
    await screen.findByText(/that is confirmed/i);
    expect(lastConfirmBody()).toMatchObject({ confirmedBy: "Dana", answers: { sceneStability: "minor_drift" } });
    expect(lastConfirmBody()).not.toHaveProperty("successCriteria");
    expect(authMocks.createUserWithEmailAndPassword).not.toHaveBeenCalled();
    expect(authMocks.signInWithEmailAndPassword).not.toHaveBeenCalled();
    expect(authMocks.workspaceRequest).not.toHaveBeenCalled();
  });
  it("confirms assessment without hypothetical pilot intent or publication", async () => {
    fetchMock.mockResolvedValueOnce(confirmed());
    render(<TaskBriefReview token="tok" brief={brief()} />);
    expect(screen.queryByLabelText(/would you consider/i)).toBeNull();
    expect(screen.queryByLabelText(/job type/i)).toBeNull();
    expect(screen.queryByLabelText(/idle and clear/i)).toBeNull();
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));
    await screen.findByText(/that is confirmed/i);
    expect(lastConfirmBody().pilotIntent).toBeUndefined();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("task-listings"))).toBe(false);
  });
  it("retains recorded choices and permits corrections without repeating questions", () => {
    const { rerender } = render(<TaskBriefReview token="tok" brief={brief({ operatorAnswers: { sceneStability: "stable" }, operatorUnknown: ["objectVariety"] })} />);
    expect(screen.queryByText(/could not tell from what you sent/i)).toBeNull();
    fireEvent.change(screen.getByLabelText(/between shifts/i), { target: { value: "reconfigured" } });
    fireEvent.change(screen.getByLabelText(/successful cycle/i), { target: { value: "Customer's edited goal" } });
    rerender(<TaskBriefReview token="tok" brief={brief({ summary: "Updated evidence", operatorAnswers: { sceneStability: "stable" }, successCriteria: { successDefinition: "Server's newer suggestion", successRate: 99, cycleTimeSeconds: 15, unknown: false } })} />);
    expect(screen.getByLabelText(/between shifts/i)).toHaveValue("reconfigured");
    expect(screen.getByLabelText(/successful cycle/i)).toHaveValue("Customer's edited goal");
  });
  it("loads the operator's recorded deployment preferences for optional correction", () => {
    render(<TaskBriefReview token="tok" brief={brief({ pilotIntent: { pilotConsideration: "evaluation_only", deploymentPath: "pilot_only" } })} />);
    expect(screen.getByLabelText(/would you consider a deployment here/i)).toHaveValue("evaluation_only");
    expect(screen.getByLabelText(/if its first stage meets the agreed targets/i)).toHaveValue("pilot_only");
  });
  // Owner, 2026-11-28: pages say "deployment", never "pilot" (stress test 2026-11-29, J-15). The stored values stay.
  it("says deployment, never pilot, on an older job's recorded preferences", () => {
    render(<TaskBriefReview token="tok" brief={brief({ pilotIntent: { pilotConsideration: "evaluation_only", deploymentPath: "pilot_only" } })} />);
    const block = screen.getByText("Your recorded deployment preferences").closest("details")!;
    expect(block.textContent).not.toMatch(/pilot/i);
    expect(screen.getByRole("option", { name: "The first stage only" })).toHaveValue("pilot_only");
  });
});

describe("the same step saves the site to an account", () => {
  const account = { claimed: false, email: "dana@acme.example", claimToken: "claim-tok" };
  const unverified = { email: "dana@acme.example", emailVerified: false, reload: vi.fn(), getIdToken: vi.fn() };

  it("creates the account first, then sends one verification click that finishes the claim", async () => {
    authMocks.createUserWithEmailAndPassword.mockResolvedValueOnce(unverified);
    fetchMock.mockResolvedValueOnce(confirmed());
    render(<TaskBriefReview token="tok" brief={brief()} account={account} />);
    fireEvent.change(screen.getByLabelText(/choose a password/i), { target: { value: "hunter22" } });
    fireEvent.click(screen.getByLabelText(/accept the/i));
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm and save$/i }));

    await waitFor(() => expect(screen.getByText(/check your inbox/i)).toBeInTheDocument());
    expect(authMocks.createUserWithEmailAndPassword).toHaveBeenCalledWith("dana@acme.example", "hunter22");
    // Workspace and terms are set up now, so the verification click is the last step.
    expect(authMocks.workspaceRequest).toHaveBeenCalledWith(unverified, "/setup", "POST", expect.objectContaining({ workspaceType: "site_operator", acceptedTerms: true }));
    expect(authMocks.sendEmailVerification).toHaveBeenCalledWith(unverified, expect.stringMatching(/\/claim\/claim-tok\?auto=1$/));
  });

  it("claims in place when Google has already verified the email", async () => {
    authMocks.signInWithGoogle.mockResolvedValueOnce({ email: "dana@acme.example", emailVerified: true });
    fetchMock.mockResolvedValueOnce(confirmed());
    render(<TaskBriefReview token="tok" brief={brief()} account={account} />);
    fireEvent.click(screen.getByLabelText(/accept the/i));
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /save with google/i }));

    await waitFor(() => expect(screen.getByText(/saved to your account/i)).toBeInTheDocument());
    expect(authMocks.workspaceRequest).toHaveBeenCalledWith(expect.anything(), "/claim", "POST", { token: "claim-tok", acceptedTerms: true });
    expect(authMocks.sendEmailVerification).not.toHaveBeenCalled();
  });

  it("confirms nothing when the account is for a different email", async () => {
    authMocks.signInWithGoogle.mockResolvedValueOnce({ email: "someone@else.example", emailVerified: true });
    render(<TaskBriefReview token="tok" brief={brief()} account={account} />);
    fireEvent.click(screen.getByLabelText(/accept the/i));
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /save with google/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/dana@acme.example/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks nothing more of a site already in an account", () => {
    render(<TaskBriefReview token="tok" brief={brief()} account={{ claimed: true, email: "dana@acme.example", claimToken: null }} />);
    expect(screen.queryByText(/save this site to your account/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /confirm it/i })).toBeInTheDocument();
  });
});

/**
 * Audit N3: a site can start with footage and no description, so its brief's
 * summary is a placeholder. The job is screened and prepared from that
 * sentence, so the review asks for it, and a site can correct a summary we read
 * wrong before confirming.
 */
describe("the job in the site's own sentence", () => {
  const confirmed = { ok: true, status: 200, json: async () => ({ ok: true, disposition: "qualified", stage: "capture_needed", nextAction: "Done." }) };

  it("requires a description when the brief has none, and sends it", async () => {
    fetchMock.mockResolvedValueOnce(confirmed);
    render(<TaskBriefReview token="tok" brief={brief({ summary: "Your site task" })} />);

    const summary = screen.getByLabelText(/^Describe the job/) as HTMLInputElement;
    expect(summary.value).toBe("");
    expect(summary).toBeRequired();
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Describe the job, so we know what the robot should do.");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/confirm"))).toBe(false);

    fireEvent.change(summary, { target: { value: "Pick up each carton and place it at the end of the table" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));
    await waitFor(() => expect(screen.getByText(/that is confirmed/i)).toBeInTheDocument());
    expect(lastConfirmBody().summary).toBe("Pick up each carton and place it at the end of the table");
  });

  it("starts from the drafted summary and sends it only when the site changes it", async () => {
    fetchMock.mockResolvedValue(confirmed);
    const { unmount } = render(<TaskBriefReview token="tok" brief={brief()} />);
    expect(screen.getByLabelText(/^Describe the job/)).toHaveValue("Cartons from a conveyor onto a pallet");
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));
    await waitFor(() => expect(screen.getByText(/that is confirmed/i)).toBeInTheDocument());
    expect(lastConfirmBody()).not.toHaveProperty("summary");
    unmount();

    fetchMock.mockClear();
    render(<TaskBriefReview token="tok" brief={brief()} />);
    fireEvent.change(screen.getByLabelText(/^Describe the job/), { target: { value: "Pick each carton off the conveyor and set it on the table" } });
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));
    await waitFor(() => expect(screen.getByText(/that is confirmed/i)).toBeInTheDocument());
    expect(lastConfirmBody().summary).toBe("Pick each carton off the conveyor and set it on the table");
  });

  // Stress test, 2026-11-24: the start form takes 2,000 characters, the editor took 300, so a longer description could
  // not be corrected (typing was blocked, a paste was cut, and the confirmation was refused as unreadable).
  it("lets a site correct a description as long as the start form takes, and says plainly when it is too long", async () => {
    fetchMock.mockResolvedValue(confirmed);
    const long = "Pick up each sealed carton from the end of the conveyor and place it on the cart beside the line. ".repeat(4)
      + "The cartons come in three sizes.";
    expect(long.length).toBeGreaterThan(300);
    render(<TaskBriefReview token="tok" brief={brief({ summary: long })} />);
    const summary = screen.getByLabelText(/^Describe the job/);
    expect(summary.tagName).toBe("TEXTAREA");
    expect(summary).toHaveValue(long);
    expect(summary).not.toHaveAttribute("maxlength");
    fireEvent.change(summary, { target: { value: long.replace("three sizes", "four sizes") } });
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));
    await waitFor(() => expect(screen.getByText(/that is confirmed/i)).toBeInTheDocument());
    expect(lastConfirmBody().summary).toBe(long.replace("three sizes", "four sizes"));
  });

  it("refuses a description over 10,000 characters in a plain sentence, and sends nothing", () => {
    render(<TaskBriefReview token="tok" brief={brief()} />);
    const summary = screen.getByLabelText(/^Describe the job/);
    fireEvent.change(summary, { target: { value: "x".repeat(10001) } });
    expect(screen.getByText("Your description is 10,001 characters. Shorten it to 10,000 characters or fewer.")).toBeVisible();
    expect(summary).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/confirm"))).toBe(false);
  });

  it("shows the server's field error when the sentence is still missing", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ code: "task_brief_summary_required",
      error: "Describe the job, for example “Pick up each carton and place it at the end of the table.”" }) });
    render(<TaskBriefReview token="tok" brief={brief()} />);
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Describe the job, for example/);
  });
});

it("shows 'I am not sure' as chosen under a drafted answer, and the first answer can be chosen next", async () => {
  fetchMock.mockResolvedValueOnce(confirmed());
  render(<TaskBriefReview token="tok" brief={brief({ unresolved: [], proposed: [
    { fieldId: "sceneStability", value: "variable", basis: "description", reading: "You said it moves." }] })} />);
  const box = document.querySelector<HTMLSelectElement>("#fix-sceneStability")!;
  fireEvent.change(box, { target: { value: "__unknown" } });
  expect(box.selectedOptions[0]).toHaveTextContent("I am not sure");
  fireEvent.change(box, { target: { value: box.options[0].value } });
  fireEvent.click(screen.getByRole("button", { name: /confirm it/i }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  expect(lastConfirmBody().answers).toEqual({ sceneStability: box.options[0].value });
  expect(lastConfirmBody().unknown).toEqual([]);
});

it("tries the whole account step again when the workspace was refused", async () => {
  authMocks.createUserWithEmailAndPassword.mockResolvedValueOnce({ email: "dana@acme.example", emailVerified: false });
  authMocks.workspaceRequest.mockRejectedValueOnce(new Error("Your workspace could not be set up."));
  fetchMock.mockResolvedValueOnce(confirmed());
  render(<TaskBriefReview token="tok" brief={brief()} account={{ claimed: false, email: "dana@acme.example", claimToken: "claim-tok" }} />);
  fireEvent.change(screen.getByLabelText(/choose a password/i), { target: { value: "hunter22" } });
  fireEvent.click(screen.getByLabelText(/accept the/i));
  fireEvent.click(screen.getByRole("button", { name: /confirm and save$/i }));
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Check your inbox.")).toBeInTheDocument();
  expect(authMocks.sendEmailVerification).toHaveBeenCalledTimes(1);
});
