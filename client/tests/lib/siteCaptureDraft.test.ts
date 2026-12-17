// Program v3 amendment: future clocks beyond the frozen 60s tolerance are rejected.
// First peer-contract adaptation retained 37 passes/2 failures at age -1ms; that
// prior expectation was incompatible with the already documented 60s tolerance.
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { readSiteCaptureRecovery, writeSiteCaptureRecovery, forgetSiteCaptureRecovery, siteCaptureDraftKey, siteCaptureRecoveryFits, SITE_CAPTURE_DRAFT_TTL_MS,
  SITE_CAPTURE_RECOVERY_MAX_CHARS, type SiteCaptureRecovery } from "@/lib/siteCaptureDraft";
const now = 1000000000;
const make = (): SiteCaptureRecovery => ({ version: 1, savedAt: now,
    requestId: "capture-00000000-0000-4000-8000-000000000001", retryToken: "00000000-0000-4000-8000-000000000002",
    draft: { task: "Synthetic task", location: "Austin TX", email: "qa@example.invalid", method: "phone", region: "us", regionManuallySet: false }, pending: null });
function pending(row: SiteCaptureRecovery, acknowledged = false) {
    return { endpoint: "/api/inbound-request" as const, acknowledged,
        body: JSON.stringify({ requestId: row.requestId, retryToken: row.retryToken, buyerType: "site_operator", taskStatement: row.draft.task, siteLocation: row.draft.location, captureRegion: row.draft.region }) };
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); localStorage.clear(); });
afterEach(() => vi.useRealTimers());

it("retains a legacy company value and the exact frozen submission after the company field is removed", () => {
    const key = siteCaptureDraftKey(null, "none"), row = make();
    row.draft.company = "Legacy site";
    row.pending = pending(row);
    const body = JSON.parse(row.pending.body);
    row.pending.body = JSON.stringify({ ...body, company: row.draft.company });
    localStorage.setItem(key, JSON.stringify(row));
    const restored = readSiteCaptureRecovery(key)!;
    expect(restored.draft.company).toBe("Legacy site");
    expect(writeSiteCaptureRecovery(key, { ...restored, savedAt: now + 1,
        pending: { ...restored.pending!, acknowledged: true } })).toBe(true);
    expect(readSiteCaptureRecovery(key)).toMatchObject({ draft: { company: "Legacy site" },
        pending: { body: row.pending.body, acknowledged: true } });
});
const definitions = ["anonymous", "account-a"].flatMap(scope => [
    { condition: "unsubmitted", age: 0 }, { condition: "uncertain", age: 0 }, { condition: "saved", age: 0 },
    { condition: "ttl-before", age: SITE_CAPTURE_DRAFT_TTL_MS - 1 }, { condition: "ttl-exact", age: SITE_CAPTURE_DRAFT_TTL_MS }, { condition: "ttl-after", age: SITE_CAPTURE_DRAFT_TTL_MS + 1 },
    { condition: "future-clock", age: -60001 }, { condition: "bad-version", age: 0 }, { condition: "bad-id", age: 0 }, { condition: "bad-retry", age: 0 },
    { condition: "bad-field", age: 0 }, { condition: "bad-method", age: 0 }, { condition: "foreign-private-link", age: 0 }, { condition: "explicit-clear", age: 0 }, { condition: "wrong-account", age: 0 }
].map(row => ({ scope, ...row }))).map((row, index) => ({ caseId: `A-R-${String(index + 1).padStart(3, "0")}`, ...row }));
it.each(definitions)("$caseId preserved return $scope $condition", ({ scope, condition, age }) => {
    const key = siteCaptureDraftKey(scope === "anonymous" ? null : scope, "none");
    const row = make();
    if (condition === "uncertain" || condition === "saved")
        row.pending = pending(row, condition === "saved");
    if (condition === "bad-version")
        (row as any).version = 2;
    if (condition === "bad-id")
        row.requestId = "bad";
    if (condition === "bad-retry")
        row.retryToken = "bad";
    if (condition === "bad-field")
        (row.draft as any).task = { nested: "data" };
    if (condition === "bad-method")
        (row.draft as any).method = "arbitrary";
    if (condition === "foreign-private-link")
        (row as any).captureUrl = "https://foreign.invalid/capture-upload/token";
    expect(writeSiteCaptureRecovery(key, row)).toBe(true);
    if (condition === "explicit-clear")
        expect(forgetSiteCaptureRecovery(key)).toBe(true);
    vi.setSystemTime(now + age);
    const result = readSiteCaptureRecovery(condition === "wrong-account" ? siteCaptureDraftKey("other-account", "none") : key);
    const valid = ["unsubmitted", "uncertain", "saved", "ttl-before", "foreign-private-link"].includes(condition);
    expect(Boolean(result)).toBe(valid);
    if (valid) {
        expect(result?.requestId).toBe(row.requestId);
        expect(result?.retryToken).toBe(row.retryToken);
        expect(result?.pending).toEqual(row.pending);
    }
    if (condition === "foreign-private-link")
        expect(localStorage.getItem(key)).not.toContain("foreign.invalid");
    if (!valid && !["wrong-account", "explicit-clear"].includes(condition))
        expect(localStorage.getItem(key)).not.toBeNull();
});
it("A-R-031 preserved stale autosave cannot erase uncertain snapshot", () => { const key = siteCaptureDraftKey(null, "none"), row = make(); const p = pending(row); writeSiteCaptureRecovery(key, { ...row, pending: p }); expect(writeSiteCaptureRecovery(key, { ...row, draft: { ...row.draft, task: "Later stale edit" } })).toBe(false); expect(readSiteCaptureRecovery(key)?.pending).toEqual(p); });
it("A-R-032 preserved stale autosave cannot erase acknowledgement", () => { const key = siteCaptureDraftKey(null, "none"), row = make(), p = pending(row, true); writeSiteCaptureRecovery(key, { ...row, pending: p }); expect(writeSiteCaptureRecovery(key, row)).toBe(false); expect(readSiteCaptureRecovery(key)?.pending).toEqual(p); });
it("A-R-034 preserved expired snapshot cannot resurrect recovery", () => { const key = siteCaptureDraftKey(null, "none"), row = make(); writeSiteCaptureRecovery(key, { ...row, pending: pending(row) }); vi.setSystemTime(now + SITE_CAPTURE_DRAFT_TTL_MS); expect(readSiteCaptureRecovery(key)).toBeNull(); expect(writeSiteCaptureRecovery(key, { ...make(), savedAt: Date.now() })).toBe(false); expect(localStorage.getItem(key)).not.toBeNull(); });
it("A-R-035 preserved explicit clear removes scoped recovery", () => { const key = siteCaptureDraftKey("owned-account", "none"), row = make(); writeSiteCaptureRecovery(key, { ...row, pending: pending(row) }); expect(forgetSiteCaptureRecovery(key)).toBe(true); expect(localStorage.getItem(key)).toBeNull(); });
it("A-R-036 preserved different rejection bytes cannot erase uncertainty", () => { const key = siteCaptureDraftKey(null, "none"), row = make(), p = pending(row); writeSiteCaptureRecovery(key, { ...row, pending: p }); expect(writeSiteCaptureRecovery(key, row, { releasePendingBody: p.body + " " })).toBe(false); expect(readSiteCaptureRecovery(key)?.pending).toEqual(p); });
it("A-R-037 preserved exact refusal permits corrected snapshot", () => { const key = siteCaptureDraftKey(null, "none"), row = make(), p = pending(row); writeSiteCaptureRecovery(key, { ...row, pending: p }); expect(writeSiteCaptureRecovery(key, row, { releasePendingBody: p.body })).toBe(true); expect(readSiteCaptureRecovery(key)?.pending).toBeNull(); const next = { ...row, draft: { ...row.draft, task: "Corrected" } }; expect(writeSiteCaptureRecovery(key, { ...next, pending: pending(next) })).toBe(true); expect(readSiteCaptureRecovery(key)?.pending?.body).toBe(pending(next).body); });
it("A-R-038 preserved changed request identity cannot overwrite protected snapshot", () => { const key = siteCaptureDraftKey(null, "none"), row = make(), p = pending(row); writeSiteCaptureRecovery(key, { ...row, pending: p }); expect(writeSiteCaptureRecovery(key, { ...row, requestId: "capture-00000000-0000-4000-8000-000000000003" })).toBe(false); expect(readSiteCaptureRecovery(key)?.pending).toEqual(p); });
it("A-R-039 preserved corrupted identity cannot become a new intake", () => { const key = siteCaptureDraftKey(null, "none"), row = make(), p = pending(row); writeSiteCaptureRecovery(key, { ...row, pending: p }); const corrupted = JSON.stringify({ ...row, requestId: "capture-00000000-0000-4000-8000-000000000003", pending: p }); localStorage.setItem(key, corrupted); expect(readSiteCaptureRecovery(key)).toBeNull(); expect(writeSiteCaptureRecovery(key, { ...row, pending: p })).toBe(false); expect(localStorage.getItem(key)).toBe(corrupted); });
it("A-R-040 preserved changed retry credential cannot corrupt snapshot", () => { const key = siteCaptureDraftKey(null, "none"), row = make(), p = pending(row); writeSiteCaptureRecovery(key, { ...row, pending: p }); expect(writeSiteCaptureRecovery(key, { ...row, retryToken: "00000000-0000-4000-8000-000000000003" })).toBe(false); expect(readSiteCaptureRecovery(key)?.pending).toEqual(p); });

// This diagnostic control is outside the 39-case program denominator.
it("positive control: future clock inside the frozen 60s tolerance", () => {
 const key=siteCaptureDraftKey(null,"clock-positive");
 for (const age of [-1,-60000]) {localStorage.clear();vi.setSystemTime(now); const row=make();expect(writeSiteCaptureRecovery(key,row)).toBe(true);vi.setSystemTime(now+age);expect(readSiteCaptureRecovery(key)?.requestId).toBe(row.requestId);}
});

// Stress test 2026-11-29 (lane A, A-5): the draft counts the description as the form and the routes do, trimmed.
it("keeps a 5,000-character description typed with spaces or a line break around it", () => {
    const key = siteCaptureDraftKey(null, "none");
    const row = make();
    row.draft.task = `  ${"t".repeat(5000)}\n`;
    expect(writeSiteCaptureRecovery(key, row)).toBe(true);
    expect(readSiteCaptureRecovery(key)?.draft.task).toBe(row.draft.task);
});

// Stress test 2026-11-29 (A-7; owner-approved): a description over the limit was refused by the draft, so the form
// also blamed the browser and a reload lost it. The draft keeps it, up to the store's own bound; a submission waiting to
// be sent again is still never over the limit, and a record the store could not read back is never written.
it("keeps a description over the limit as a draft, up to the store's own bound, but never as a submission", () => {
    const key = siteCaptureDraftKey(null, "none");
    const row = make();
    const over = ` ${"t".repeat(10001)} `;
    expect(writeSiteCaptureRecovery(key, { ...row, draft: { ...row.draft, task: over } })).toBe(true);
    expect(readSiteCaptureRecovery(key)?.draft.task).toBe(over);
    expect(siteCaptureRecoveryFits({ ...row, draft: { ...row.draft, task: "t".repeat(20_000) } })).toBe(true);
    const huge = { ...row, draft: { ...row.draft, task: "t".repeat(SITE_CAPTURE_RECOVERY_MAX_CHARS) } };
    expect(siteCaptureRecoveryFits(huge)).toBe(false);
    expect(writeSiteCaptureRecovery(key, huge)).toBe(false);
    expect(readSiteCaptureRecovery(key)?.draft.task).toBe(over);
    localStorage.clear();
    const task = "t".repeat(10001);
    localStorage.setItem(key, JSON.stringify({ ...row, draft: { ...row.draft, task }, pending: { endpoint: "/api/inbound-request", acknowledged: false,
      body: JSON.stringify({ requestId: row.requestId, retryToken: row.retryToken, buyerType: "site_operator", taskStatement: task,
        siteLocation: row.draft.location.trim(), captureRegion: row.draft.region }) } }));
    expect(readSiteCaptureRecovery(key)).toBeNull();
});

// Owner, 2026-11-30: a description may run to 10,000 characters, in paragraphs, with quotes and inch marks. A submission of
// one waiting to be sent again holds it twice (`taskStatement`, `taskDescription`), each written out by JSON; the store
// keeps and reads back every such submission, so the form never says the browser cannot save a description within the
// limit.
it("keeps a submission of a 10,000-character description in paragraphs, with quotes and inch marks, waiting to be sent again", () => {
    const key = siteCaptureDraftKey(null, "none");
    const row = make();
    const paragraph = 'Each carton is 16" x 12" x 10", marked "FRAGILE", and lands on the conveyor every 20 seconds.\n\n';
    const task = `${paragraph.repeat(120).slice(0, 9999)}.`;
    expect(task.trim()).toHaveLength(10000);
    row.draft.task = task;
    const body = JSON.stringify({ requestId: row.requestId, retryToken: row.retryToken, firstName: "", lastName: "",
      email: row.draft.email, roleTitle: "Site operator", buyerType: "site_operator", accountSignup: false, acceptedTerms: true,
      siteName: row.draft.location, siteLocation: row.draft.location, taskStatement: task.trim(), taskDescription: task.trim(),
      successCriteria: { successDefinition: "x".repeat(1000) }, captureRegion: row.draft.region, descriptionOnly: true,
      context: { sourcePageUrl: `https://tryblueprint.io/contact/site-operator?${"q".repeat(300)}` } });
    const waiting = { ...row, pending: { endpoint: "/api/inbound-request" as const, acknowledged: false, body } };
    expect(siteCaptureRecoveryFits(waiting)).toBe(true);
    expect(writeSiteCaptureRecovery(key, waiting)).toBe(true);
    expect(readSiteCaptureRecovery(key)?.pending?.body).toBe(body);
    // A body that holds the description a third time is no submission the form makes, and is never read back.
    const padded = JSON.stringify({ ...JSON.parse(body), extra: task.repeat(4) });
    localStorage.setItem(key, JSON.stringify({ ...waiting, pending: { ...waiting.pending, body: padded } }));
    expect(readSiteCaptureRecovery(key)).toBeNull();
});

// The kind of robot a site wants (owner, 2026-12-01): the draft keeps the kinds picked, in the form's order, and a copy
// holding anything else is not read back.
it("keeps the kinds of robot picked under Add details, and reads no copy holding anything else", () => {
    const key = siteCaptureDraftKey(null, "none");
    const row = make();
    row.draft.robotKinds = ["humanoid_wheeled", "arm"];
    expect(writeSiteCaptureRecovery(key, row)).toBe(true);
    expect(readSiteCaptureRecovery(key)!.draft.robotKinds).toEqual(["arm", "humanoid_wheeled"]);
    // Any kind (none picked) writes nothing for it.
    expect(writeSiteCaptureRecovery(key, { ...row, savedAt: now + 1, draft: { ...row.draft, robotKinds: [] } })).toBe(true);
    expect(readSiteCaptureRecovery(key)!.draft).not.toHaveProperty("robotKinds");
    for (const bad of [["bipedal"], ["arm", "arm"], "arm"]) {
        localStorage.setItem(key, JSON.stringify({ ...row, draft: { ...row.draft, robotKinds: bad } }));
        expect(readSiteCaptureRecovery(key)).toBeNull();
    }
});

// The job's optional dates (owner, 2026-12-08): the draft keeps a start and an end date, and a copy holding anything that is
// not a real YYYY-MM-DD date is not read back.
it("keeps the start and end date typed under Add details, and reads no copy holding anything else", () => {
    const key = siteCaptureDraftKey(null, "none");
    const row = make();
    row.draft.startDate = "2027-01-05"; row.draft.endDate = "2027-02-02";
    expect(writeSiteCaptureRecovery(key, row)).toBe(true);
    expect(readSiteCaptureRecovery(key)!.draft).toMatchObject({ startDate: "2027-01-05", endDate: "2027-02-02" });
    // None typed writes nothing for them.
    expect(writeSiteCaptureRecovery(key, { ...row, savedAt: now + 1, draft: { ...row.draft, startDate: undefined, endDate: undefined } })).toBe(true);
    expect(readSiteCaptureRecovery(key)!.draft).not.toHaveProperty("startDate");
    expect(readSiteCaptureRecovery(key)!.draft).not.toHaveProperty("endDate");
    for (const bad of [{ startDate: "5 Jan 2027" }, { endDate: "2027-02-30" }, { startDate: 20270105 }]) {
        localStorage.setItem(key, JSON.stringify({ ...row, draft: { ...row.draft, ...bad } }));
        expect(readSiteCaptureRecovery(key)).toBeNull();
    }
});
