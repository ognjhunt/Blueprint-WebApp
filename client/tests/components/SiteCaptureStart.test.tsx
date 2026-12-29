// @vitest-environment jsdom
/**
 * The start form: the job described, the site's street address and an email (owner, 2026-12-01). The country comes from
 * the address picked, and no country select is ever shown; typed text is read only when no provider can answer for it,
 * as a US address ending with a state or a ZIP code (owner, 2026-12-02).
 */
import { SITE_START_CONSENT_DESCRIBED_V11 } from "@/lib/siteStartConsent";
import { act, fireEvent, cleanup, render as renderView, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetClientEnvCacheForTests } from "@/lib/client-env";
import { JOB_OFFERS_PAUSE_MS } from "@/components/site/PostEstimate";

import { DESCRIBE_EXAMPLE, DEVELOPMENT_AUTHORING_LINKS, JOB_FROM_LINK_LINE, PLACE_CHOOSE_FROM_LIST, PLACE_NOT_FOUND, RESTORED_DRAFT_LINE, RESTORED_DRAFT_START_OVER, SiteCaptureStart } from "@/components/site/SiteCaptureStart";
import { GENERIC_DETAIL_HINTS, JOB_EXAMPLES, JOB_EXAMPLES_TITLE, fullerTypedExample } from "@/lib/jobExamples";
import { jobFromHandoff } from "@/lib/jobLink";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { JOB_DETAILS_TITLE, JOB_DETAIL_FIELDS, composeJobDescription, jobDetailFields } from "@/lib/jobDetails";
import { EXAMPLE_KIND, jobDetailHints, jobKindLabel } from "@/lib/jobDetailKinds";
import { SITE_PLACE_REQUIRED } from "@/lib/intakeFieldLimits";
import { newSiteCaptureRecovery, siteCaptureDraftKey } from "@/lib/siteCaptureDraft";
import { DESCRIBED_JOB_KEY, writeDescribedJob } from "@/lib/describedJob";
import { RECORDING_RIGHTS_STATEMENT } from "@/lib/recordingRightsStatement";
import { SITE_START_CONSENT_SAVED_V9, SITE_START_CONSENT_WITH_VIDEO_V6 as SITE_START_CONSENT_WITH_VIDEO } from "@/lib/siteStartConsent";
import { TASK_CONFIRMATION_STATEMENTS, TASK_CONFIRMATION_VERSION } from "@/lib/taskConfirmationStatement";
import { FOOTAGE_UPLOAD_NOTICE } from "@/lib/footageNotice";
/** The share box the start form had until 2026-11-12: sharing is now the service, said in the line under the button. */
const SHARE_LABEL = "Also share an anonymised summary of this job with robot companies Fullshift has approved (optional)";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import postcss, { type AtRule } from "postcss";
import { criticalCss } from "../../../scripts/criticalCss";
import { SITE_CAPTURE_START_FORM, siteCaptureStartSubmission } from "../../../server/tests/helpers/siteCaptureStartSubmission";

// The posting form's own tests: posting is off by default until both sides are ready (owner, 2026-12-21), so this file
// turns it on. What a site sees while it is off is in SiteCaptureStart.postingOff.test.tsx.
vi.mock("@/lib/client-env", async (original) => ({ ...(await original<typeof import("@/lib/client-env")>()), POSTING_OPEN: true }));

/**
 * The location providers' answers, when a test sets them (`answerPlaces`, `pickPlace`): Google's server proxy and Photon
 * answer here, outside `fetchMock`, so what a test counts of the form's own requests is unchanged.
 */
const places = vi.hoisted(() => ({ answer: null as null | ((url: string) => unknown) }));
/** Suggestions from the keyless provider for any text (Google's proxy unavailable); none answers when given null. */
function answerPlaces(features: Record<string, unknown>[] | null) {
  places.answer = (url) => url.startsWith("/api/location-autocomplete") ? { ok: false, status: 503, json: async () => ({}) }
    : url.startsWith("https://photon.komoot.io/") ? (features ? photon(features) : { ok: false, status: 503, json: async () => ({}) }) : null;
}
/**
 * The place, picked from the suggestions for what the address field holds (owner, 2026-12-01: the country comes only from
 * a picked place; the form shows no country select). The suggestion reads exactly as typed, so a test's address is the one
 * sent; it reports its country alone (the provider's city and state are tested where they matter).
 */
async function pickPlace(country: "us" | "non_us", root: ParentNode = document) {
  const input = root.querySelector<HTMLInputElement>("#start-location")!;
  const label = input.value.trim() || "12 Testfield Road, Austin, TX";
  answerPlaces([{ name: label, countrycode: country === "us" ? "US" : "DE", type: "house" }]);
  try {
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.change(input, { target: { value: label } });
    const list = await waitFor(() => { const found = root.querySelector<HTMLElement>('[role="listbox"]'); if (!found) throw new Error("no suggestions"); return found; });
    fireEvent.click(within(list).getAllByRole("option")[0]);
    await waitFor(() => expect(input).toHaveValue(label));
  } finally { places.answer = null; }
}


vi.mock("@/lib/csrf", () => ({
  withCsrfHeader: async (headers: Record<string, string>) => headers,
}));
const upload = vi.hoisted(() => ({ send: vi.fn(), retry: vi.fn() }));
// The one-line consent is a switch, off until the Pipeline accepts its recording version (START_FORM_SHORT_CONSENT).
// Most tests here cover it on; the "switch off" block below covers the default that ships.
const consentSwitch = vi.hoisted(() => ({ short: true }));
vi.mock("@/lib/siteStartConsent", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/siteStartConsent")>();
  return { ...original, get START_FORM_SHORT_CONSENT() { return consentSwitch.short; } };
});
vi.mock("@/lib/selfCaptureVideo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/selfCaptureVideo")>()),
  uploadSelfCaptureVideo: upload.send,
  retrySelfCaptureProcessing: upload.retry,
}));

const account = vi.hoisted(() => ({ user: null as any, loading: false }));
// The account a guest creates with the form, held off the page's own sign-in.
const created = vi.hoisted(() => ({ create: vi.fn(), verify: vi.fn(), current: vi.fn() }));
vi.mock("@/lib/accountAuth", () => ({ createDetachedPasswordAccount: created.create, sendAccountVerification: created.verify,
  detachedAccountUser: created.current }));
// Explicit unit durability contract fake; native storage is exercised separately.
// Native strict IndexedDB execution is a separate layer.
const durability = vi.hoisted(() => ({ rows: new Map<string, { value: any; retired: boolean }>() }));
vi.mock("@/lib/siteCaptureDurability", () => ({
  readDurableSiteCaptureRecovery: async (key: string) => {
    const row = durability.rows.get(key);
    return row ? JSON.parse(JSON.stringify(row)) : null;
  },
  writeDurableSiteCaptureRecovery: async (key: string, value: any, replaceIdentity = false) => {
    const current = durability.rows.get(key);
    if (!replaceIdentity && current && (current.retired || current.value?.requestId !== value.requestId
      || current.value?.retryToken !== value.retryToken)) throw new Error("Fixture durability transaction aborted");
    const { task, location, email, method, region, regionManuallySet, regionFromPlace, placeParts, privateHandling, jobFrequency, purchaseReadiness, details, example, kind, kindByHand } = value.draft;
    durability.rows.set(key, { retired: false, value: {
      version: value.version, savedAt: value.savedAt, requestId: value.requestId, retryToken: value.retryToken,
      draft: { task, location, email, method, region, regionManuallySet, ...(regionFromPlace ? { regionFromPlace } : {}), ...(regionFromPlace && placeParts ? { placeParts } : {}), ...(privateHandling === true ? { privateHandling } : {}), ...(jobFrequency ? { jobFrequency } : {}), ...(purchaseReadiness ? { purchaseReadiness } : {}), ...(details ? { details } : {}), ...(example ? { example } : {}), ...(kind ? { kind } : {}), ...(kindByHand ? { kindByHand } : {}) },
      pending: value.pending ? { body: value.pending.body, endpoint: value.pending.endpoint, acknowledged: value.pending.acknowledged } : null,
    } });
  },
  retireDurableSiteCaptureRecovery: async (key: string) => { durability.rows.set(key, { value: null, retired: true }); },
  durableSiteCaptureRecoveryKeys: async () => [...durability.rows.keys()],
}));

async function renderReady(ui: React.ReactElement) {
  let result!: ReturnType<typeof renderView>;
  await act(async () => { result = renderView(ui); });
  return result;
}
const fetchMock = vi.fn();

function photon(properties: Record<string, unknown>[]) {
  return { ok: true, json: async () => ({ features: properties.map((props) => ({ properties: props })) }) };
}

beforeEach(() => {
  consentSwitch.short = true;
  // A sub-screen lives in the URL's hash; every test starts on the form itself.
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  resetClientEnvCacheForTests();
  durability.rows.clear();
  vi.stubGlobal("navigator", { userAgent: navigator.userAgent, locks: { request: async (_key: string, action: () => unknown) => action() } });
  window.localStorage.clear();
  window.sessionStorage.clear();
  account.user = null;
  account.loading = false;
  fetchMock.mockReset();
  upload.send.mockReset();
  upload.retry.mockReset();
  created.create.mockReset().mockResolvedValue({ uid: "new-site", email: "owner@example.com", getIdToken: async () => "new-site-token" });
  created.verify.mockReset().mockResolvedValue(undefined);
  created.current.mockReset().mockResolvedValue(null);
  places.answer = null;
  vi.stubGlobal("fetch", (url: unknown, init?: unknown) => places.answer?.(String(url)) ?? fetchMock(url, init));
  vi.stubGlobal("FormData", window.FormData);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The optional sentence in the site's words; typing it is the confirmation (owner direction 2026-11-11). */
function describeTask(task: string, root: ParentNode = document) {
  fireEvent.change(root.querySelector("#start-task")!, { target: { value: task } });
}

/**
 * "Add more about the job" opens in place, one quiet link away (owner, 2026-11-12: a drop-down, not a screen of their own).
 * It is there once the box has words (first-yes design, 3 and 11).
 */
function openDetails() {
  const summary = screen.getByText(JOB_DETAILS_TITLE, { selector: "summary > span" }).closest("summary")!;
  if (!summary.closest("details")!.open) fireEvent.click(summary);
}

/** The country select the form had until 2026-12-01 (`#start-region`): never shown now. */
function region() {
  return document.querySelector("#start-region") as HTMLSelectElement | null;
}

// The country is not printed any more. A US location shows neither the country select nor the
// outside-the-US notice; a non-US one shows the notice.
// Stress test 2026-11-29 (lane J, J-10): a site outside the United States is saved and never listed, so the notice says
// that, not only that a video cannot be taken.
const nonUsNotice = /For now we list only jobs from sites in the United States\. You can save your job, but deployment companies won't see it\./;
function expectInferredUnitedStates() {
  expect(region()).toBeNull();
  expect(screen.queryByText(nonUsNotice)).toBeNull();
}
function expectInferredOutsideUnitedStates() {
  expect(screen.getByText(nonUsNotice)).toBeInTheDocument();
}

// Walk finding F1 (2026-12-02): a phone on a slow network saw only "Start a job / Loading…" for about 5 s. The form is
// in the prerendered page, ready to type in, and only its button waits for the page's script: nothing can be sent, and
// never as a GET of contact details.
it("prerenders the form ready to type in, with its button held until handlers attach and never a GET of contact details", () => {
  const document = new DOMParser().parseFromString(renderToString(<SiteCaptureStart />), "text/html");
  const form = document.querySelector("form")!;
  expect(form).not.toBeNull();
  expect(form.getAttribute("method")).toBe("post");
  expect(document.body.textContent).not.toContain("Loading…");
  for (const id of ["start-task", "start-location", "start-email"]) {
    const field = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement;
    expect(field, id).not.toBeNull();
    expect(field.disabled, id).toBe(false);
    expect(field.closest("fieldset[disabled]"), id).toBeNull();
  }
  expect(document.querySelector("label[for=start-task]")?.textContent).toBe("Describe the job");
  const submit = document.querySelector<HTMLButtonElement>("button[type=submit]")!;
  expect(submit.textContent).toBe("Post my job");
  // A disabled default button also stops Enter in a field from sending the form.
  expect(submit.disabled).toBe(true);
  // Every other button in the form is a plain button, so none can send it either.
  for (const button of Array.from(form.querySelectorAll("button")).filter(button => button !== submit)) {
    expect(button.getAttribute("type")).toBe("button");
  }
  // No robot tiles on the form (first-yes design, 3 and 11). A date typed before the page's script runs would be undone:
  // the date fields wait for it.
  expect(document.querySelector("#start-robots")).toBeNull();
  expect(document.querySelector("#start-dates-start")?.hasAttribute("disabled")).toBe(true);
  // A screen tall while the saved copy is checked, so a restored draft does not push the footer about.
  expect(document.querySelector(".bare-screen")?.classList.contains("dj-start-pending")).toBe(true);
});

// Measured layout shift (2026-12-12), a full load of /post from the home page's "Post a job" on a throttled phone
// (390 x 844): the panel on who sees the site's details ("You choose who to meet.") comes before the form in the page's
// markup but is drawn after it on a phone (`order: 1`). Painted while the browser was still reading the form, it sat
// under the part read so far (y=553) and the rest of the form pushed it off the screen: 0.098, in 4 passes of 5. A rule on
// the form's screen, `.dj-post:has(.dj-submit .bare-consent)` (743a7f1), held it back until the form was read, but Chrome
// checked it again on every change React made inside the form: typing the 313-character description on that phone took
// 979 ms of style recalculation, up from 381 ms. Now the prerendered page and the browser's first draw mark the panel,
// where a phone keeps its place unseen, and the mark goes once the page's script has taken the form over.
describe("on a phone, the panel on who sees the site's details waits unseen until the page's script has the form", () => {
  const css = readFileSync(path.resolve(__dirname, "../../src/components/site/described-job.css"), "utf8");
  const WAITS = ".dj-post-side .dj-post-privacy.dj-privacy-waits";
  const MARK = "dj-privacy-waits";
  const panel = (root: ParentNode = document) => root.querySelector<HTMLElement>(".dj-post-privacy")!;
  /** Every rule that names the mark: the media it sits in (null: none) and what it sets. */
  function waitingRules(source: string) {
    const rules: Array<{ media: string | null; selector: string; sets: string[] }> = [];
    postcss.parse(source).walkRules(rule => {
      if (!rule.selector.includes(MARK)) return;
      const group = rule.parent?.type === "atrule" ? rule.parent as AtRule : null;
      rules.push({ media: group?.name === "media" && group.parent?.type === "root" ? group.params : null, selector: rule.selector,
        sets: (rule.nodes ?? []).flatMap(node => node.type === "decl" ? [`${node.prop}: ${node.value}`] : []) });
    });
    return rules;
  }
  const PHONE_RULE = { media: "(max-width: 580px) and (scripting: enabled)", selector: WAITS, sets: ["visibility: hidden"] };

  it.each([true, false])("is marked in the prerendered page before any of the form is read (one-line consent: %s)", short => {
    consentSwitch.short = short;
    const markup = renderToString(<SiteCaptureStart />);
    const page = new DOMParser().parseFromString(markup, "text/html");
    expect(panel(page).textContent).toContain("You choose who to meet.");
    // The panel comes first in the markup, in the same screen as the form.
    expect(panel(page).compareDocumentPosition(page.querySelector(".dj-post-form")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(page.querySelector(".dj-post-form")!.closest(".dj-post")).toBe(panel(page).closest(".dj-post"));
    expect(page.querySelector(WAITS)).toBe(panel(page));
    // Read only as far as the start of the form: the panel is already marked, so it is never drawn under half a form.
    const cut = markup.indexOf('<div class="dj-post-form"');
    expect(cut).toBeGreaterThan(markup.indexOf("You choose who to meet."));
    expect(new DOMParser().parseFromString(markup.slice(0, cut), "text/html").querySelector(WAITS)).not.toBeNull();
  });

  // The client's first draw must be the prerendered page exactly: React 18 does not mend a class that differs when it
  // adopts the page, it only warns, so a panel marked by the server alone would keep its mark and stay unseen.
  it.each([false, true])("keeps the mark as the browser adopts the prerendered page, without a mismatch, and drops it straight after (sign-in still loading: %s)", async loading => {
    account.loading = loading;
    const container = document.createElement("div");
    container.innerHTML = renderToString(<SiteCaptureStart />);
    document.body.appendChild(container);
    const prerendered = panel(container);
    const classes: string[] = [];
    const watch = new MutationObserver(records => { for (const record of records) classes.push((record.target as HTMLElement).className); });
    watch.observe(prerendered, { attributes: true, attributeFilter: ["class"] });
    const errors = vi.spyOn(console, "error");
    const mismatch = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      expect(prerendered).toHaveClass(MARK);
      await act(async () => { root = hydrateRoot(container, <SiteCaptureStart />, { onRecoverableError: mismatch }); });
      expect(mismatch).not.toHaveBeenCalled();
      expect(errors).not.toHaveBeenCalled();
      // The same element, adopted as it was and then changed once: its mark taken off, nothing else.
      for (const record of watch.takeRecords()) classes.push((record.target as HTMLElement).className);
      expect(panel(container)).toBe(prerendered);
      expect(classes).toEqual(["bench-privacy dj-post-privacy"]);
    } finally {
      watch.disconnect();
      errors.mockRestore();
      act(() => root?.unmount());
      container.remove();
    }
  });

  // Reload or Back after a home-page check: history still holds those words, and no check of this page is waiting. The
  // waiting screen was drawn over the prerendered page, which was thrown away with whatever had been typed into it.
  it("adopts the prerendered page after a reload that history still remembers, keeping what was typed", async () => {
    window.history.replaceState({ bpJob: "Sort returns by condition" }, "", "/post");
    const container = document.createElement("div");
    const served = window.history.state;
    window.history.replaceState(null, "");
    container.innerHTML = renderToString(<SiteCaptureStart />);
    window.history.replaceState(served, "");
    document.body.appendChild(container);
    const box = container.querySelector<HTMLTextAreaElement>("#start-task")!;
    box.value = "Load trays into the washer";
    const mismatch = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => { root = hydrateRoot(container, <SiteCaptureStart />, { onRecoverableError: mismatch }); });
      expect(mismatch).not.toHaveBeenCalled();
      expect(container.querySelector("#start-task")).toBe(box);
      expect(box).toHaveValue("Load trays into the washer");
      expect(container).not.toHaveTextContent("Checking your job");
    } finally {
      act(() => root?.unmount());
      container.remove();
      window.history.replaceState(null, "", "/");
    }
  });

  it("is not marked in a form the page's script draws itself, in both consent modes", async () => {
    for (const short of [true, false]) {
      consentSwitch.short = short;
      // A page reached from another page of the site, with no prerendered markup: unmarked once its first draw is done.
      const { unmount } = await renderReady(<SiteCaptureStart />);
      expect(panel()).toHaveClass("dj-post-privacy");
      expect(panel()).not.toHaveClass(MARK);
      unmount();
    }
  });

  it("is not marked once a saved draft is put back in a form drawn again", async () => {
    seedDraft(null, { task: "Move totes to the cart", location: "Austin, TX", email: "draft@example.test" });
    account.loading = true;
    const view = await renderReady(<SiteCaptureStart />);
    const before = panel();
    account.loading = false;
    await act(async () => { view.rerender(<SiteCaptureStart />); });
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Move totes to the cart"));
    expect(panel()).not.toBe(before);
    expect(panel()).not.toHaveClass(MARK);
  });

  it("is not marked beside a job this browser already saved", async () => {
    const key = siteCaptureDraftKey(null, "default");
    const fresh = newSiteCaptureRecovery();
    const draft = { ...fresh.draft, task: "Move totes to the cart", location: "Austin, TX", region: "us" as const };
    const body = JSON.stringify({ requestId: fresh.requestId, retryToken: fresh.retryToken, buyerType: "site_operator",
      taskStatement: composeJobDescription(draft.task, null), siteLocation: draft.location, captureRegion: draft.region });
    const saved = { ...fresh, draft, pending: { body, endpoint: "/api/inbound-request", acknowledged: true } };
    window.localStorage.setItem(key, JSON.stringify(saved));
    durability.rows.set(key, { retired: false, value: JSON.parse(JSON.stringify(saved)) });
    await renderReady(<SiteCaptureStart />);
    await screen.findByRole("button", { name: "Return to saved job" });
    expect(panel()).not.toHaveClass(MARK);
  });

  it("is not marked for a signed-in account, nor in the new form drawn for another account", async () => {
    signedIn({ workspaceType: "site_operator" }, []);
    const view = await renderReady(<SiteCaptureStart />);
    await screen.findByText(/This job will be saved to your account\./);
    const first = panel();
    expect(first).not.toHaveClass(MARK);
    account.user = { uid: "owner-2", email: "other@example.invalid", getIdToken: async () => "other-token" };
    await act(async () => { view.rerender(<SiteCaptureStart />); });
    expect(panel()).not.toBe(first);
    expect(panel()).not.toHaveClass(MARK);
  });

  it("is kept unseen in its place by a phone's rule alone, where scripts run, and the prerendered page inlines that rule", () => {
    expect(waitingRules(css)).toEqual([PHONE_RULE]);
    // Unseen, not taken out: the space under the form stays as it will be, so nothing below it moves when it shows.
    // No rule on the form's screen or the form waits on what they hold (`:has()`): Chrome checks such a rule again on every
    // change React makes inside it, which is every keystroke.
    postcss.parse(css).walkRules(rule => {
      expect(rule.selector, rule.selector).not.toMatch(/\.(?:dj-post|dj-start|bare-start-form)\b[^\s>+~,]*:has\(/);
    });
    // A prerendered page paints with only the CSS it inlines (`scripts/criticalCss.ts`), the rest loading after: the rule
    // must be in it, or the panel would be drawn under the part of the form read so far.
    expect(waitingRules(criticalCss(css, renderToString(<SiteCaptureStart />)))).toEqual([PHONE_RULE]);
  });
});

it.each([DEVELOPMENT_AUTHORING_LINKS.managedAgentAuthoringConsent])(
  "keeps %s entry links on the managed-agent disclosure",
  async (authoring) => {
    const previousUrl = window.location.href;
    window.history.replaceState(null, "", `?authoring=${authoring}`);
    try {
      await renderReady(<SiteCaptureStart />);
      const disclosure = screen.getByRole("checkbox", { name: /GPT-6\.1 Sol managed-agent 3D authoring/ });
      expect(disclosure).not.toBeChecked();
      fireEvent.click(disclosure);
      expect(disclosure).toBeChecked();
    } finally {
      window.history.replaceState(null, "", previousUrl);
    }
  },
);

// Owner, 2026-11-12: the optional details and "What you're agreeing to" open in place, like a drop-down, never a new
// screen. The optional details are "Add more about the job" since 2026-12-14 (first-yes design, 3 and 11).
it("opens the optional details and the statements in place, on the same screen and address", async () => {
  consentSwitch.short = true;
  const previousUrl = window.location.href;
  window.history.replaceState(null, "", "/contact/site-operator");
  try {
    await renderReady(<SiteCaptureStart />);
    describeTask("Move boxes");
    const details = screen.getByText(JOB_DETAILS_TITLE, { selector: "summary > span" }).closest("details")!;
    const agreeing = screen.getByText("What you're agreeing to", { selector: "summary" }).closest("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(agreeing).not.toHaveAttribute("open");
    // The job is asked on the screen itself, never inside the optional details (owner, 2026-11-20).
    expect(screen.getByLabelText("Describe the job")).toBeVisible();
    expect(screen.getByLabelText("Describe the job").closest("details")).toBeNull();
    expect(screen.getByLabelText("Anything unusual")).not.toBeVisible();

    fireEvent.click(details.querySelector("summary")!);
    expect(details).toHaveAttribute("open");
    expect(screen.getByLabelText("Anything unusual")).toBeVisible();
    // The retired frequency and pilot questions are gone (ledger AL13, AL14).
    expect(screen.queryByLabelText(/How often does it happen/)).toBeNull();
    expect(screen.queryByLabelText(/Where are you in the process/)).toBeNull();
    fireEvent.click(screen.getByText("What you're agreeing to", { selector: "summary" }));
    expect(agreeing).toHaveAttribute("open");
    // The job's confirmation has no line of its own (owner, 2026-12-01): pressing under the one line confirms it.
    expect(within(agreeing).queryByText("Your description of the job")).toBeNull();
    expect(agreeing.textContent).not.toContain(TASK_CONFIRMATION_STATEMENTS["2026-11-21.v2"]);
    expect(within(agreeing).getByText(/We share your name, address and contact details only with a company you agree to meet\./)).toBeVisible();
    // Both stay on the one form: the heading, the fields and the button are all still there, at the same address.
    expect(screen.getByRole("heading", { level: 1, name: "Check your job" })).toBeVisible();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Post my job" })).toBeVisible();
    expect(window.location.pathname + window.location.hash).toBe("/contact/site-operator");
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  } finally { window.history.replaceState(null, "", previousUrl); }
});

it("has no statements disclosure while the one-line consent is off: they are quoted under the button", async () => {
  consentSwitch.short = false;
  await renderReady(<SiteCaptureStart />);
  expect(screen.getByRole("heading", { level: 1, name: "Post a job" })).toBeVisible();
  expect(document.querySelector("details[data-agreeing]")).toBeNull();
  expect(document.querySelector("[data-consent-statements]")).toBeInTheDocument();
});

/**
 * Owner, 2026-12-01: the form never shows a country select. The country (what a job's listing and a video need) comes
 * from the address picked, a suggestion or "Use my location"; typed text with suggestions for it is never read for one
 * (the privacy gate, review 2026-11-11: "Perth, WA", "Vancouver, WA" and "Washington" read as US from the text alone). An
 * address typed and not picked is to be chosen from the list. Owner, 2026-12-02: only when no provider can answer for it
 * is a typed US address, one ending with a state or a ZIP code, posted as typed (`typedUsAddress`); anything else is not.
 */
describe("the country comes only from the address picked", () => {
  function noCountrySelect() {
    expect(region()).toBeNull();
    expect(document.querySelector("select")).toBeNull();
    expect(screen.queryByText(/Country of the site|Choose the site country|Only needed if your location|Choose the country of the site/)).toBeNull();
  }
  function readyToPost() {
    describeTask("Move sealed cartons to the dock");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  }
  function answerPosts() {
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: true, status: 201, json: async () => ({ captureUrl: "/capture-upload/fixture.synthetic" }) } : photon([]));
  }
  const sentBody = () => JSON.parse(postsTo("/api/inbound-request")[0][1].body);

  it("never shows a country select: on load, typed and not picked, picked in the US, picked outside it", async () => {
    answerPosts();
    await renderReady(<SiteCaptureStart />);
    noCountrySelect();
    readyToPost();
    const location = document.querySelector("#start-location")!;
    fireEvent.change(location, { target: { value: "Perth, WA" } });
    noCountrySelect();
    answerPlaces([{ name: "Perth", type: "city", state: "Western Australia", countrycode: "AU" }]);
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByText(PLACE_CHOOSE_FROM_LIST);
    noCountrySelect();
    fireEvent.change(location, { target: { value: "Testfield Depot, Austin, TX" } });
    await pickPlace("us");
    noCountrySelect();
    expect(screen.queryByText(nonUsNotice)).toBeNull();
    expect(screen.getByRole("button", { name: "Post my job" })).toBeInTheDocument();
    fireEvent.change(location, { target: { value: "Testweg Depot, Munich" } });
    await pickPlace("non_us");
    noCountrySelect();
    expectInferredOutsideUnitedStates();
    expect(screen.getByRole("button", { name: "Save my job" })).toBeInTheDocument();
    expect(postsTo("/api/inbound-request")).toHaveLength(0);
  });

  // Owner, 2026-12-02: an address picked outside the United States is said at the address field at once, announced, and
  // read with the field, not only by the button turning to "Save my job" (which stays, for a site that still wants to save).
  it("says at the address field, the moment a place outside the United States is picked, that companies won't see the job", async () => {
    answerPosts();
    await renderReady(<SiteCaptureStart />);
    readyToPost();
    const location = document.querySelector<HTMLInputElement>("#start-location")!;
    const status = location.closest(".bare-field")!.querySelector('[role="status"].dj-region-status')!;
    expect(status).toBeEmptyDOMElement();
    fireEvent.change(location, { target: { value: "Testweg 4, Munich" } });
    await pickPlace("non_us");
    const notice = within(status as HTMLElement).getByText(nonUsNotice);
    expect(notice).toHaveAttribute("id", "start-location-region");
    expect(location.getAttribute("aria-describedby")!.split(" ")).toContain("start-location-region");
    expect(screen.getAllByText(nonUsNotice)).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Save my job" })).toBeInTheDocument();
    expect(document.querySelector("[data-consent-line]")).toHaveTextContent(SITE_START_CONSENT_SAVED_V9);
    // A place in the United States clears it.
    fireEvent.change(location, { target: { value: "12 Testfield Road, Austin, TX" } });
    await pickPlace("us");
    expect(status).toBeEmptyDOMElement();
    expect(location.getAttribute("aria-describedby") ?? "").not.toContain("start-location-region");
    expect(screen.getByRole("button", { name: "Post my job" })).toBeInTheDocument();
  });

  it.each(["Perth, WA", "Vancouver, WA", "Washington", "Austin, TX", "austin tx", "Austin, Texas, United States"])(
    "never reads a country from typed text (%s): with suggestions for it, nothing is sent until one is chosen", async (typed) => {
      answerPosts();
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      fireEvent.change(document.querySelector("#start-location")!, { target: { value: typed } });
      expect(screen.queryByText(nonUsNotice)).toBeNull();
      answerPlaces([{ name: "Austin", type: "city", state: "Texas", countrycode: "US" }]);
      fireEvent.submit(screen.getByRole("form"));
      expect(await screen.findByText(PLACE_CHOOSE_FROM_LIST)).toHaveAttribute("id", "start-location-error");
      expect(postsTo("/api/inbound-request")).toHaveLength(0);
      expect(upload.send).not.toHaveBeenCalled();
      noCountrySelect();
    });

  it("asks to choose a typed address from the list: said under the field, which takes focus with its suggestions open", async () => {
    answerPosts();
    await renderReady(<SiteCaptureStart />);
    readyToPost();
    const location = document.querySelector<HTMLInputElement>("#start-location")!;
    fireEvent.change(location, { target: { value: "Testfield Depot" } });
    answerPlaces([{ name: "Testfield Depot", type: "house", city: "Austin", state: "Texas", countrycode: "US" }]);
    fireEvent.submit(screen.getByRole("form"));
    const error = await screen.findByText(PLACE_CHOOSE_FROM_LIST);
    expect(error).toHaveAttribute("id", "start-location-error");
    expect(error.closest(".bare-field")).toBe(location.closest(".bare-field"));
    expect(location).toHaveAttribute("aria-invalid", "true");
    expect(location.getAttribute("aria-describedby")).toContain("start-location-error");
    await waitFor(() => expect(document.activeElement).toBe(location));
    const list = await screen.findByRole("listbox");
    expect(location).toHaveAttribute("aria-expanded", "true");
    // On a phone, focusing the field scrolls it into view from the button below: that scroll leaves the list open.
    fireEvent.scroll(window);
    expect(screen.getByRole("listbox")).toBe(list);
    expect(within(list).getAllByRole("option").map(option => option.textContent)).toEqual(["Testfield Depot, Austin, Texas"]);
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0);
    // Picking it clears the ask; the next press posts the place's country and its city, state and country.
    fireEvent.click(within(list).getByRole("option"));
    await waitFor(() => expect(document.querySelector("#start-location-error")).toBeNull());
    expect(location).not.toHaveAttribute("aria-invalid");
    places.answer = null;
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    expect(sentBody()).toMatchObject({ siteLocation: "Testfield Depot, Austin, Texas", captureRegion: "us",
      siteLocationMetadata: { source: "photon", city: "Austin", state: "Texas", country: "US" },
      descriptionAuthority: { granted: true, statementVersion: "2026-12-15.v11" } });
  });

  it("asks again once a picked address is edited by hand", async () => {
    answerPosts();
    await renderReady(<SiteCaptureStart />);
    readyToPost();
    const location = document.querySelector("#start-location")!;
    fireEvent.change(location, { target: { value: "Testfield Depot, Austin, TX" } });
    await pickPlace("us");
    fireEvent.change(location, { target: { value: "Perth, WA" } });
    expect(screen.queryByText(nonUsNotice)).toBeNull();
    answerPlaces([{ name: "Perth", type: "city", state: "Western Australia", countrycode: "AU" }]);
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByText(PLACE_CHOOSE_FROM_LIST);
    expect(postsTo("/api/inbound-request")).toHaveLength(0);
  });

  // Owner, 2026-12-02: when the search fails or does not know the place, a typed US address (one ending with a state or a
  // ZIP code) is posted as typed: the country, the state and, in a full address, the city, source "typed". This overrides
  // "the country comes only from a picked address" (2026-12-01) for this case alone.
  it.each([["fail", null], ["find nothing", []]] as const)(
    "posts a typed US address when Google and Photon both %s for it, on the first press", async (_how, features) => {
      answerPosts();
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      fireEvent.change(document.querySelector("#start-location")!, { target: { value: "12 Testfield Road, Austin, TX 78701" } });
      answerPlaces(features === null ? null : [...features]);
      fireEvent.submit(screen.getByRole("form"));
      await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
      expect(screen.queryByText(PLACE_NOT_FOUND)).toBeNull();
      expect(sentBody()).toMatchObject({ siteLocation: "12 Testfield Road, Austin, TX 78701", captureRegion: "us",
        descriptionAuthority: { granted: true, statementVersion: "2026-12-15.v11" } });
      // Never the street or the ZIP code: the city of a full address, the state and the country only.
      expect(sentBody().siteLocationMetadata).toEqual({ source: "typed", city: "Austin", state: "Texas", country: "US" });
      noCountrySelect();
    });

  it("posts a typed ZIP code's state when no state is typed, and never a city from a part that could be the site's name", async () => {
    answerPosts();
    await renderReady(<SiteCaptureStart />);
    readyToPost();
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Acme Foods, 43301" } });
    answerPlaces(null);
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    expect(sentBody()).toMatchObject({ captureRegion: "us", siteLocationMetadata: { source: "typed", state: "Ohio", country: "US" } });
    expect(sentBody().siteLocationMetadata).not.toHaveProperty("city");
  });

  // Owner, 2026-12-09: with suggestions showing, a typed US address is taken without a pick when a state is typed beside
  // its ZIP code and agrees with it, a suggestion is not all outside the US, and the text did not change while it was
  // looked up. It is sent as an unanswered lookup's typed address is: the country, the state and, in a full address, the city.
  describe("a typed US address with suggestions showing", () => {
    const usSuggestion = [{ name: "Testfield Road", type: "street", city: "Austin", state: "Texas", countrycode: "US" }];

    it("posts one with its state and ZIP code on the first press, and closes the list", async () => {
      answerPosts();
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      const location = document.querySelector<HTMLInputElement>("#start-location")!;
      answerPlaces(usSuggestion);
      fireEvent.focus(location);
      fireEvent.change(location, { target: { value: "12 Testfield Road, Austin, TX 78701" } });
      await screen.findByRole("listbox");
      fireEvent.submit(screen.getByRole("form"));
      await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
      expect(screen.queryByText(PLACE_CHOOSE_FROM_LIST)).toBeNull();
      expect(screen.queryByText(PLACE_NOT_FOUND)).toBeNull();
      expect(screen.queryByRole("listbox")).toBeNull();
      expect(sentBody()).toMatchObject({ siteLocation: "12 Testfield Road, Austin, TX 78701", captureRegion: "us" });
      expect(sentBody().siteLocationMetadata).toEqual({ source: "typed", city: "Austin", state: "Texas", country: "US" });
      noCountrySelect();
    });

    it.each(["12 Main St 78701", "Berlin 10115", "Paris, France 75001", "Austin, TX"])(
      "asks to choose %j from the list and sends nothing", async (typed) => {
        answerPosts();
        await renderReady(<SiteCaptureStart />);
        readyToPost();
        fireEvent.change(document.querySelector("#start-location")!, { target: { value: typed } });
        answerPlaces(usSuggestion);
        fireEvent.submit(screen.getByRole("form"));
        expect(await screen.findByText(PLACE_CHOOSE_FROM_LIST)).toHaveAttribute("id", "start-location-error");
        expect(postsTo("/api/inbound-request")).toHaveLength(0);
        noCountrySelect();
      });

    it("asks to choose when every suggestion is outside the US", async () => {
      answerPosts();
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      fireEvent.change(document.querySelector("#start-location")!, { target: { value: "5 Pine St, Seattle, WA 98101" } });
      answerPlaces([{ name: "Pine Street", type: "street", city: "Perth", state: "Western Australia", countrycode: "AU" }]);
      fireEvent.submit(screen.getByRole("form"));
      expect(await screen.findByText(PLACE_CHOOSE_FROM_LIST)).toBeInTheDocument();
      expect(postsTo("/api/inbound-request")).toHaveLength(0);
    });

    // A foreign address typed in US form: Trento, Italy, where "TN" and 381xx agree as Tennessee. Only the suggestions,
    // all Italian, tell it apart.
    it("asks to choose an address typed in US form when every suggestion is in another country", async () => {
      answerPosts();
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Piazza Duomo 1, Trento, TN 38122" } });
      answerPlaces([{ name: "Piazza Duomo", type: "street", city: "Trento", state: "Trentino-Alto Adige", countrycode: "IT" }]);
      fireEvent.submit(screen.getByRole("form"));
      expect(await screen.findByText(PLACE_CHOOSE_FROM_LIST)).toBeInTheDocument();
      expect(postsTo("/api/inbound-request")).toHaveLength(0);
    });

    // Fix round 1: the check fails closed. A typed address is taken only beside a suggestion known to be in the United
    // States: Photon's code "US", or Google's text ending "USA" or "United States". Unknown is not US.
    function googleAnswers(suggestions: { label: string; secondaryText?: string }[]) {
      places.answer = (url) => url.startsWith("/api/location-autocomplete")
        ? { ok: true, json: async () => ({ suggestions: suggestions.map((suggestion, index) => ({ placeId: `fixture-${index}`,
          mainText: suggestion.label.split(", ")[0], ...suggestion })) }) }
        : url.startsWith("https://photon.komoot.io/") ? photon([]) : null;
    }

    it.each([
      ["Google's text ending with USA", [{ label: "12 Testfield Rd, Austin, TX 78701, USA", secondaryText: "Austin, TX 78701, USA" }]],
      ["a mix that includes one known US suggestion", [{ label: "Testfield Road, Toronto, ON, Canada" }, { label: "Testfield Lane" },
        { label: "12 Testfield Rd, Austin, TX, United States" }]],
    ])("takes a full US address beside %s", async (_case, suggestions) => {
      answerPosts();
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      fireEvent.change(document.querySelector("#start-location")!, { target: { value: "12 Testfield Road, Austin, TX 78701" } });
      googleAnswers(suggestions);
      fireEvent.submit(screen.getByRole("form"));
      await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
      expect(screen.queryByText(PLACE_CHOOSE_FROM_LIST)).toBeNull();
      expect(sentBody()).toMatchObject({ captureRegion: "us",
        siteLocationMetadata: { source: "typed", city: "Austin", state: "Texas", country: "US" } });
    });

    // Google leaves "USA" off a place in the region asked for ("us"): a state's code at the end says it is in the US.
    it("takes a full US address beside a Google suggestion that ends with a state's code", async () => {
      answerPosts();
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      fireEvent.change(document.querySelector("#start-location")!, { target: { value: "12 Main Street, Springfield, IL 62701" } });
      googleAnswers([{ label: "12 Main St, Springfield, IL", secondaryText: "Springfield, IL" }]);
      fireEvent.submit(screen.getByRole("form"));
      await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
      expect(screen.queryByText(PLACE_CHOOSE_FROM_LIST)).toBeNull();
      expect(sentBody()).toMatchObject({ siteLocation: "12 Main Street, Springfield, IL 62701", captureRegion: "us",
        siteLocationMetadata: { source: "typed", city: "Springfield", state: "Illinois", country: "US" } });
    });

    it.each([
      ["Piazza Duomo 1, Trento, TN 38122", [{ label: "Piazza del Duomo, 1, 38122 Trento TN, Italy", secondaryText: "38122 Trento TN, Italy" }]],
      ["Piazza Duomo 1, Trento, TN 38122", [{ label: "Piazza del Duomo, Trento, Province of Trento, Italy",
        secondaryText: "Trento, Province of Trento, Italy" }]],
      ["12 Testfield Road, Austin, TX 78701", [{ label: "Testfield Road", secondaryText: "Austin" }, { label: "Testfield Depot" }]],
    ])("asks to choose %j beside Google suggestions not known to be in the US, and sends nothing", async (typed, suggestions) => {
      answerPosts();
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      fireEvent.change(document.querySelector("#start-location")!, { target: { value: typed } });
      googleAnswers(suggestions);
      fireEvent.submit(screen.getByRole("form"));
      expect(await screen.findByText(PLACE_CHOOSE_FROM_LIST)).toBeInTheDocument();
      expect(postsTo("/api/inbound-request")).toHaveLength(0);
    });

    it("asks to choose a full US address when the suggestions carry no country at all", async () => {
      answerPosts();
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      fireEvent.change(document.querySelector("#start-location")!, { target: { value: "12 Testfield Road, Austin, TX 78701" } });
      answerPlaces([{ name: "Testfield Road", type: "street", city: "Austin", state: "Texas" }]);
      fireEvent.submit(screen.getByRole("form"));
      expect(await screen.findByText(PLACE_CHOOSE_FROM_LIST)).toBeInTheDocument();
      expect(postsTo("/api/inbound-request")).toHaveLength(0);
    });

    it("does not take text edited while it was looked up", async () => {
      answerPosts();
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      const location = document.querySelector<HTMLInputElement>("#start-location")!;
      fireEvent.change(location, { target: { value: "12 Testfield Road, Austin, TX 78701" } });
      let answer: (() => void) | undefined;
      places.answer = (url) => url.startsWith("/api/location-autocomplete") ? { ok: false, status: 503, json: async () => ({}) }
        : url.startsWith("https://photon.komoot.io/") ? new Promise((resolve) => { answer = () => resolve(photon(usSuggestion)); }) : null;
      fireEvent.submit(screen.getByRole("form"));
      await waitFor(() => expect(answer).toBeTypeOf("function"));
      fireEvent.change(location, { target: { value: "14 Testfield Road, Austin, TX 78701" } });
      await act(async () => { answer?.(); });
      expect(await screen.findByText(PLACE_CHOOSE_FROM_LIST)).toBeInTheDocument();
      expect(postsTo("/api/inbound-request")).toHaveLength(0);
    });
  });

  // Owner, 2026-12-07: a second job from the same browser keeps the email, like a remembered sign-in email.
  it("prefills the email on a second job from a browser that posted, and editable", async () => {
    answerPosts();
    const first = await renderReady(<SiteCaptureStart />);
    expect(document.querySelector("#start-email")).toHaveValue("");
    readyToPost();
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Acme Foods, 43301" } });
    answerPlaces(null);
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem("bp-last-job-email")!)).toEqual({ email: "owner@example.test" }));
    first.unmount();
    // A fresh job: the saved draft of the first one is gone, the remembered email is not.
    for (const key of Object.keys(window.localStorage)) if (key !== "bp-last-job-email") window.localStorage.removeItem(key);
    await renderReady(<SiteCaptureStart />);
    const field = document.querySelector<HTMLInputElement>("#start-email")!;
    await waitFor(() => expect(field).toHaveValue("owner@example.test"));
    expect(screen.getByText("We send your private job link here.")).toBeInTheDocument();
    fireEvent.change(field, { target: { value: "other@example.test" } });
    expect(field).toHaveValue("other@example.test");
  });

  it("leaves the email empty on a browser that never posted", async () => {
    await renderReady(<SiteCaptureStart />);
    expect(document.querySelector("#start-email")).toHaveValue("");
    expect(window.localStorage.getItem("bp-last-job-email")).toBeNull();
  });

  it.each([["fail", null], ["find nothing", []]] as const)(
    "does not post a typed address with no state or ZIP code when Google and Photon both %s for it, and says so under the field",
    async (_how, features) => {
      // Owner, 2026-12-01: the form never asks for a country, and a job with no country is saved but never listed, so a
      // typed address no provider can find, and that does not end as a US address does, is not posted half-way: said
      // under the field, the draft kept as typed.
      answerPosts();
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      fireEvent.change(document.querySelector("#start-location")!, { target: { value: "12 Testfield Road" } });
      answerPlaces(features === null ? null : [...features]);
      fireEvent.submit(screen.getByRole("form"));
      expect(await screen.findByText(PLACE_NOT_FOUND)).toHaveTextContent("Add its ZIP code, or choose it from the list.");
      expect(postsTo("/api/inbound-request")).toHaveLength(0);
      expect(document.activeElement?.id).toBe("start-location");
      expect((document.querySelector("#start-location") as HTMLInputElement).value).toBe("12 Testfield Road");
      noCountrySelect();
    });

  it("asks Photon when Google finds nothing for the typed address, and offers what it finds", async () => {
    answerPosts();
    await renderReady(<SiteCaptureStart />);
    readyToPost();
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Testfield Depot" } });
    places.answer = (url) => url.startsWith("/api/location-autocomplete") ? { ok: true, json: async () => ({ suggestions: [] }) }
      : url.startsWith("https://photon.komoot.io/") ? photon([{ name: "Testfield Depot", type: "house", city: "Austin", state: "Texas", countrycode: "US" }]) : null;
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByText(PLACE_CHOOSE_FROM_LIST);
    expect(await screen.findByRole("option", { name: "Testfield Depot, Austin, Texas" })).toBeInTheDocument();
    expect(postsTo("/api/inbound-request")).toHaveLength(0);
  });

  it.each(["us", "non_us"] as const)("keeps an older draft's hand-chosen country (%s) without a select, until the address is edited", async (chosen) => {
    const key = siteCaptureDraftKey(null, "default");
    const first = await renderReady(<SiteCaptureStart />);
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin TX" } });
    await waitFor(() => expect(durability.rows.get(key)?.value.draft).toMatchObject({ location: "Austin TX" }));
    first.unmount();
    // A draft the form saved before 2026-12-01, whose country select the person set by hand.
    const stored = durability.rows.get(key)!.value;
    const draft = { ...stored.draft, region: chosen, regionManuallySet: true };
    durability.rows.set(key, { retired: false, value: { ...stored, draft } });
    localStorage.setItem(key, JSON.stringify({ ...stored, draft }));
    answerPosts();
    await renderReady(<SiteCaptureStart />);
    noCountrySelect();
    if (chosen === "non_us") expectInferredOutsideUnitedStates(); else expect(screen.queryByText(nonUsNotice)).toBeNull();
    readyToPost();
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    expect(sentBody()).toMatchObject({ siteLocation: "Austin TX", captureRegion: chosen });
    expect(sentBody()).not.toHaveProperty("siteLocationMetadata");
    noCountrySelect();
  });

  it("drops an older draft's hand-chosen country once its address is edited", async () => {
    const key = siteCaptureDraftKey(null, "default");
    const first = await renderReady(<SiteCaptureStart />);
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin TX" } });
    await waitFor(() => expect(durability.rows.get(key)?.value.draft).toMatchObject({ location: "Austin TX" }));
    first.unmount();
    const stored = durability.rows.get(key)!.value;
    const draft = { ...stored.draft, region: "non_us", regionManuallySet: true };
    durability.rows.set(key, { retired: false, value: { ...stored, draft } });
    localStorage.setItem(key, JSON.stringify({ ...stored, draft }));
    answerPosts();
    await renderReady(<SiteCaptureStart />);
    expectInferredOutsideUnitedStates();
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    expect(screen.queryByText(nonUsNotice)).toBeNull();
    noCountrySelect();
    readyToPost();
    answerPlaces([{ name: "Austin", type: "city", state: "Texas", countrycode: "US" }]);
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByText(PLACE_CHOOSE_FROM_LIST);
    expect(postsTo("/api/inbound-request")).toHaveLength(0);
  });

  it.each(["Berlin, Germany", "London UK", "Toronto, Canada"])("keeps the upload hold once a place outside the US is picked (%s)", async (typed) => {
    await renderReady(<SiteCaptureStart />);
    chooseUploadNow();
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: typed } });
    noCountrySelect();
    await pickPlace("non_us");
    expectInferredOutsideUnitedStates();
    expect(screen.getAllByText(nonUsNotice)).toHaveLength(1);
    expect(document.querySelector("#start-footage")).toBeNull();
    expect(upload.send).not.toHaveBeenCalled();
  });

  it("posts a picked Austin TX description on the first press with the place's country", async () => {
    signedIn({ workspaceType: "site_operator" }, [{ ok: true, body: { captureUrl: null } }]);
    await renderReady(<SiteCaptureStart />);
    await screen.findByText(/This job will be saved to your account\./);
    describeTask("Slide the dishwasher racks");
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin TX" } });
    await pickPlace("us");
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByRole("link", { name: "Saved to your account" });
    const calls = postsTo("/api/workspace/capture-start");
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0][1].body)).toMatchObject({ siteLocation: "Austin TX", captureRegion: "us", descriptionOnly: true, consentAttestation: null });
    expect(upload.send).not.toHaveBeenCalled();
  });

  it("clears the prior country while a new Google pick awaits details and ignores details after another edit", async () => {
    let resolveDetails: ((place: unknown) => void) | undefined;
    try {
      signedIn({ workspaceType: "site_operator" }, []);
      const previousFetch = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
        if (url.startsWith("/api/location-autocomplete/country")) return { ok: true, json: () => new Promise((resolve) => { resolveDetails = resolve; }) };
        if (url.startsWith("/api/location-autocomplete")) return { ok: true, json: async () => ({ suggestions: [{ label: "Berlin, Germany", placeId: "fixture-berlin" }] }) };
        return previousFetch(url, init);
      });
      await renderReady(<SiteCaptureStart />);
      await screen.findByText(/This job will be saved to your account\./);
      describeTask("Slide the racks");
      const location = document.querySelector("#start-location")!;
      fireEvent.change(location, { target: { value: "Austin TX" } });
      fireEvent.click(await screen.findByText("Berlin, Germany"));
      expect((location as HTMLInputElement).value).toBe("Berlin, Germany");
      expect(screen.queryByText(nonUsNotice)).toBeNull();
      // Pressed while the pick's details are still coming: nothing is sent before they come.
      fireEvent.submit(screen.getByRole("form"));
      expect(postsTo("/api/workspace/capture-start")).toHaveLength(0);
      await waitFor(() => expect(resolveDetails).toBeTypeOf("function"));
      fireEvent.change(location, { target: { value: "Austin TX" } });
      await act(async () => { resolveDetails?.({ countryCode: "DE" }); });
      // The late details are ignored after the edit, and the typed text resolves nothing: no country, nothing sent.
      await waitFor(() => expect(screen.getByText(PLACE_CHOOSE_FROM_LIST)).toBeInTheDocument());
      expect(screen.queryByText(nonUsNotice)).toBeNull();
      expect(postsTo("/api/workspace/capture-start")).toHaveLength(0);
      noCountrySelect();
    } finally { vi.unstubAllEnvs(); }
  });

  it("posts a pick whose country the provider could not give with no country, never a guessed one", async () => {
    let resolveDetails: ((place: unknown) => void) | undefined;
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (url.startsWith("/api/location-autocomplete/country")) return { ok: true, json: () => new Promise((resolve) => { resolveDetails = resolve; }) };
      if (url.startsWith("/api/location-autocomplete")) return { ok: true, json: async () => ({ suggestions: [{ label: "Warehouse", placeId: "fixture-warehouse" }] }) };
      return init?.method === "POST"
        ? { ok: true, status: 200, json: async () => ({ captureUrl: "https://example.test/capture-upload/fixture.synthetic" }) } : photon([]);
    });
    try {
      await renderReady(<SiteCaptureStart />);
      readyToPost();
      const location = document.querySelector("#start-location")!;
      fireEvent.change(location, { target: { value: "Warehouse" } });
      fireEvent.click(await screen.findByText("Warehouse"));
      await waitFor(() => expect(resolveDetails).toBeTypeOf("function"));
      await act(async () => { resolveDetails!({ countryCode: null }); });
      fireEvent.submit(screen.getByRole("form"));
      await screen.findByText("Your job is saved.", { selector: "h1" });
      expect(postsTo("/api/inbound-request")).toHaveLength(1);
      expect(sentBody()).toMatchObject({ siteLocation: "Warehouse", captureRegion: "", descriptionOnly: true, consentAttestation: null });
      expect(sentBody()).not.toHaveProperty("siteLocationMetadata");
    } finally { vi.unstubAllEnvs(); }
  });

  it("asks for the place, never a country, when nothing is given", async () => {
    await renderReady(<SiteCaptureStart />);
    noCountrySelect();
    expect(document.querySelector("#start-location")).not.toBeRequired();
    fireEvent.submit(screen.getByRole("form"));
    expect(document.querySelector("#start-location-error")).toHaveTextContent(SITE_PLACE_REQUIRED);
    noCountrySelect();
    expect(postsTo("/api/inbound-request")).toHaveLength(0);
  });

  it("takes the country from the address that was picked", async () => {
    fetchMock.mockResolvedValue(photon([{ name: "Austin", state: "Texas", country: "United States", countrycode: "US" }]));
    await renderReady(<SiteCaptureStart />);
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "austin" } });

    fireEvent.click(await screen.findByText("Austin, Texas, United States"));

    await waitFor(expectInferredUnitedStates);
  });

  it("says up front that a site outside the US cannot be recorded yet", async () => {
    fetchMock.mockResolvedValue(photon([{ name: "Munich", country: "Germany", countrycode: "DE" }]));
    await renderReady(<SiteCaptureStart />);
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "munich" } });

    fireEvent.click(await screen.findByText("Munich, Germany"));

    expect(await screen.findByText(nonUsNotice)).toBeInTheDocument();
  });

  it("shows the outside-US line under the button when a pick settled on the press turns out to be outside the US", async () => {
    let resolveDetails: ((place: unknown) => void) | undefined;
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (url.startsWith("/api/location-autocomplete/country")) return { ok: true, json: () => new Promise((resolve) => { resolveDetails = resolve; }) };
      if (url.startsWith("/api/location-autocomplete")) return { ok: true, json: async () => ({ suggestions: [{ label: "Testweg 4, Munich, Germany", placeId: "fixture-munich" }] }) };
      return init?.method === "POST" ? { ok: true, status: 200, json: async () => ({ captureUrl: null }) } : photon([]);
    });
    await renderReady(<SiteCaptureStart />);
    readyToPost();
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Testweg 4" } });
    fireEvent.click(await screen.findByText("Testweg 4, Munich, Germany"));
    expect(screen.getByRole("button", { name: "Post my job" })).toBeInTheDocument();
    // Pressed under "Post my job" while the pick's details are still coming; they say Germany.
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(resolveDetails).toBeTypeOf("function"));
    await act(async () => { resolveDetails!({ countryCode: "DE", city: "Munich", state: "Bavaria" }); });
    // Nothing is sent under a line the person did not read: the form now shows the outside-US line and "Save my job".
    await screen.findByRole("button", { name: "Save my job" });
    expectInferredOutsideUnitedStates();
    expect(postsTo("/api/inbound-request")).toHaveLength(0);
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    expect(sentBody()).toMatchObject({ captureRegion: "non_us", descriptionAuthority: { granted: true, statementVersion: "2026-11-30.v9" },
      taskConfirmation: { granted: true, statementVersion: "2026-11-30.v9" } });
  });
});

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: account.user, loading: account.loading }) }));


// Owner, 2026-12-01 ("region doesn't help here ... we should just be asking specifically for the address"): the form asks
// for the site's street address; companies still see only the city and state.
it("asks for the site's street address, and says companies see the city and state only", async () => {
  await renderReady(<SiteCaptureStart />);
  const label = document.querySelector('label[for="start-location"]')!;
  expect(label).toHaveTextContent(/^Site address/);
  expect(document.querySelector("#start-location")).not.toBeRequired();
  // One placeholder, the helper, and one quiet "Use my location" on the label's row.
  expect(document.querySelector("#start-location")).toHaveAttribute("placeholder", "Street address");
  expect(document.querySelector("#start-location-help")).toHaveTextContent("Companies see the city and state only.");
  expect(document.body.textContent).not.toMatch(/City or region|Where is the job\?/);
  expect(screen.getByRole("button", { name: "Use my location" })).toBeInTheDocument();
  // Bench (2026-12-11): the map pin is drawn in "Use my location" on the label's row, not beside the field.
  expect(screen.getByRole("button", { name: "Use my location" }).querySelector("svg.bench-ic")).not.toBeNull();
});

it("keeps location controls out of the address field's spoken label", async () => {
  await renderReady(<SiteCaptureStart />);
  const input = screen.getByRole("combobox", { name: "Site address", exact: true });
  fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
  expect(screen.getByRole("status", { name: "Location preference" })).toHaveTextContent("Couldn’t find your location");
  expect(input).toHaveAccessibleName("Site address");
  expect(input.closest("label")).toBeNull();
});

// A picked street address is sent as the site gave it; its structured parts are the provider's city, state and country,
// never its street, house number, postcode, place id or coordinates.
it.each(["photon", "google_places"] as const)("sends a picked street address with its city, state and country only (%s)", async (source) => {
  fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
    if (init?.method === "POST") return { ok: true, status: 201, json: async () => ({ captureUrl: null }) };
    if (url.startsWith("/api/location-autocomplete/country")) return { ok: true, json: async () => ({ countryCode: "US", city: "Austin", state: "Texas" }) };
    if (url.startsWith("/api/location-autocomplete")) return source === "google_places"
      ? { ok: true, json: async () => ({ suggestions: [{ label: "12 Testfield Rd, Austin, TX 78701, USA", placeId: "fixture-testfield",
        mainText: "12 Testfield Rd", secondaryText: "Austin, TX 78701, USA" }] }) }
      : { ok: false, status: 503, json: async () => ({ code: "not_configured" }) };
    return photon([{ housenumber: "12", street: "Testfield Road", city: "Austin", state: "Texas", postcode: "78701", countrycode: "us", type: "house" }]);
  });
  await renderReady(<SiteCaptureStart />);
  describeTask("Move sealed cartons to the dock");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "12 Testfield" } });
  const label = source === "photon" ? "12 Testfield Road, Austin, Texas" : "12 Testfield Rd, Austin, TX 78701, USA";
  fireEvent.click(await screen.findByRole("option", { name: source === "photon" ? label : "12 Testfield Rd Austin, TX 78701, USA" }));
  await waitFor(() => expect(document.querySelector("#start-location")).toHaveValue(label));
  await waitFor(expectInferredUnitedStates);
  fireEvent.submit(screen.getByRole("form"));
  await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
  const sent = JSON.parse(postsTo("/api/inbound-request")[0][1].body);
  expect(sent).toMatchObject({ siteLocation: label, siteName: label, captureRegion: "us" });
  expect(sent.siteLocationMetadata).toEqual({ source, city: "Austin", state: "Texas", country: "US" });
  expect(JSON.stringify(sent.siteLocationMetadata)).not.toMatch(/Testfield|12|78701|fixture-testfield|lat|lng/);
});

it("clears an inferred country when the address is edited", async () => {
  fetchMock.mockResolvedValue(photon([{ name: "Austin", countrycode: "US" }]));
  await renderReady(<SiteCaptureStart />);
  const location = document.querySelector("#start-location")!;
  fireEvent.change(location, { target: { value: "austin" } });
  fireEvent.click(await screen.findByText("Austin"));
  expectInferredUnitedStates();
  fireEvent.change(location, { target: { value: "Berlin" } });
  expect(screen.queryByText(nonUsNotice)).toBeNull();
  fireEvent.change(location, { target: { value: "Berlin, Germany" } });
  // Typed text resolves nothing: the chosen place's country is gone, and no country select is shown.
  expect(region()).toBeNull();
  expect(screen.queryByText(nonUsNotice)).toBeNull();
});

function signedIn(setup: { ok?: boolean; workspaceType?: string | null; siteSetupAvailable?: boolean }, posts: Array<{ ok: boolean; status?: number; body?: unknown }>) {
  account.user = { uid: "owner-1", email: "owner@example.com", getIdToken: async () => "owner-token" };
  const queue = [...posts];
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === "/api/workspace/setup") return { ok: setup.ok !== false, json: async () => ({ workspaceType: setup.workspaceType ?? null, siteSetupAvailable: setup.siteSetupAvailable === true }) };
    if (init?.method !== "POST") return photon([]);
    const next = queue.shift() ?? { ok: true };
    return { ok: next.ok, status: next.status ?? (next.ok ? 200 : 500), json: async () => next.body ?? {} };
  });
}

async function fillAndSubmit() {
  describeTask("Pack cartons");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.submit(screen.getByRole("form"));
}

function postsTo(url: string) {
  return fetchMock.mock.calls.filter(c => c[0] === url && c[1]?.method === "POST");
}

/**
 * Choose "Upload a video now". The video goes with the form for a signed-in
 * site account, and for a guest, who creates its account with the form.
 */
function chooseUploadNow() {
  { const toUpload = document.querySelector("#start-method-upload"); if (toUpload) fireEvent.click(toUpload); };
}

it("prepares the phone capture with explicit description authority and no recording or fee grant", async () => {
  signedIn({ workspaceType: "site_operator" }, [{ ok: true, body: { captureUrl: "/capture-upload/tok.signed" } }]);
  await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  describeTask("Pack cartons");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  expect(document.querySelector("#start-description-authority")).toBeNull();
  // The line under the button is the one the site agrees to; the full statement is one tap away.
  // A job posted by describing it (owner, 2026-11-29): the line under the button is the described-job statement v7.
  expect(document.querySelector("[data-consent-line]")).toHaveTextContent(SITE_START_CONSENT_DESCRIBED_V11);
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  const payload = JSON.parse(postsTo("/api/workspace/capture-start")[0][1].body);
  expect(payload).toMatchObject({ descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-12-15.v11" }, consentAttestation: null });
  expect(payload.matchFee).toBeUndefined();
  expect(upload.send).not.toHaveBeenCalled();
  // The job page opens on its quick taps; this link is what shows if it does not open by itself.
  expect(screen.getByRole("link", { name: "Open my job" })).toHaveAttribute("href", "/capture-upload/tok.signed?step=taps");
});

// Owner, 2026-11-29: the form is three fields; a video is added on the job page, never here.
it("has no video field and no film-it-next path: three fields and one button", async () => {
  await renderReady(<SiteCaptureStart />);
  expect(document.querySelector("#start-footage")).toBeNull();
  expect(screen.queryByRole("button", { name: /I have a video|Film it next/ })).toBeNull();
  expect(screen.queryByText(/Video of the job/)).toBeNull();
  for (const id of ["#start-task", "#start-location", "#start-email"]) expect(document.querySelector(id)).toBeVisible();
  expect(screen.getAllByRole("button", { name: /Post my job|Save my job|Send video/ }).map(button => button.textContent)).toEqual(["Post my job"]);
});

// Owner direction 2026-11-11: a site sends an email and a video; Fullshift drafts the job
// description from the video. Owner, 2026-12-01: pressing the button under the one line confirms the description, recorded
// under that line's version (v7 under "Post my job").
it("asks for the sentence on the first screen, required, and sends it as the confirmation", async () => {
  signedIn({ workspaceType: "site_operator" }, [{ ok: true, body: { captureUrl: "/capture-upload/tok.signed" } }]);
  await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  const task = document.querySelector<HTMLTextAreaElement>("#start-task")!;
  expect(task).toBeRequired();
  expect(task.closest("details")).toBeNull();
  expect(task).toBeVisible();
  expect(screen.getByLabelText("Describe the job")).toBe(task);
  // Pressing "Post my job" under the one line is the confirmation (owner, 2026-12-01): no line of its own under the field.
  expect(document.querySelector("#start-task-help")).toBeNull();
  expect(screen.queryByText(/Typing it confirms/)).toBeNull();
  expect(document.querySelector("#start-task-confirmation")).toBeNull();
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(task, { target: { value: "Pack cartons into the shipping box" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  const sent = JSON.parse(postsTo("/api/workspace/capture-start")[0][1].body);
  expect(sent).toMatchObject({
    taskStatement: "Pack cartons into the shipping box", taskDescription: "Pack cartons into the shipping box",
    taskConfirmation: { granted: true, statementVersion: "2026-12-15.v11" },
    descriptionAuthority: { granted: true, statementVersion: "2026-12-15.v11" },
    captureMode: "self_capture", hasExistingFootage: false, descriptionOnly: true, consentAttestation: null,
  });
  expect(sent).not.toHaveProperty("publicTaskListing");
  // "What counts as success?" is asked after posting (first-yes design, 3, 6 and 11), never on this form.
  expect(sent).not.toHaveProperty("successCriteria");
  expect(screen.getByRole("link", { name: "Open my job" })).toHaveAttribute("href", "/capture-upload/tok.signed?step=taps");
  expect(upload.send).not.toHaveBeenCalled();
});

// Owner, 2026-12-08: the job carries actual dates, optional. Since 2026-12-14 (first-yes design, 3 and 11) they sit in
// "Add more about the job", after the four optional boxes.
it("asks an optional start date and end date under Add more about the job, and sends them as ISO dates", async () => {
  signedIn({ workspaceType: "site_operator" }, [{ ok: true, body: { captureUrl: "/capture-upload/tok.signed" } }]);
  await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  fireEvent.change(document.querySelector("#start-task")!, { target: { value: "Pack cartons into the shipping box" } });
  const start = document.querySelector<HTMLInputElement>("#start-dates-start")!;
  const end = document.querySelector<HTMLInputElement>("#start-dates-end")!;
  expect(start.closest("details")).toBe(document.querySelector("#start-detail-unusual")!.closest("details"));
  expect(start).toHaveAttribute("type", "date");
  expect(end).toHaveAttribute("type", "date");
  expect(start).not.toBeRequired();
  expect(end).not.toBeRequired();
  expect(screen.getByLabelText("Start date")).toBe(start);
  expect(screen.getByLabelText("End date")).toBe(end);
  openDetails();
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(start, { target: { value: "2027-01-05" } });
  fireEvent.change(end, { target: { value: "2027-02-02" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(JSON.parse(postsTo("/api/workspace/capture-start")[0][1].body)).toMatchObject({ jobDates: { start: "2027-01-05", end: "2027-02-02" } });
});

it("sends no dates when none are given, and only a start when only a start is", async () => {
  signedIn({ workspaceType: "site_operator" }, [{ ok: true, body: { captureUrl: "/capture-upload/tok.signed" } }]);
  await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  fireEvent.change(document.querySelector("#start-task")!, { target: { value: "Pack cartons into the shipping box" } });
  openDetails();
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-dates-start")!, { target: { value: "2027-01-05" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(JSON.parse(postsTo("/api/workspace/capture-start")[0][1].body).jobDates).toEqual({ start: "2027-01-05" });
});

it("does not send a job whose end date is before its start date, and says so under the end date", async () => {
  signedIn({ workspaceType: "site_operator" }, [{ ok: true, body: { captureUrl: "/capture-upload/tok.signed" } }]);
  await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  fireEvent.change(document.querySelector("#start-task")!, { target: { value: "Pack cartons into the shipping box" } });
  openDetails();
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-dates-start")!, { target: { value: "2027-02-02" } });
  fireEvent.change(document.querySelector("#start-dates-end")!, { target: { value: "2027-01-05" } });
  fireEvent.submit(screen.getByRole("form"));
  expect(await screen.findByText("Check the dates: the end date cannot be before the start date.")).toBeVisible();
  expect(postsTo("/api/workspace/capture-start")).toHaveLength(0);
  // Fixing the end date sends the job.
  fireEvent.change(document.querySelector("#start-dates-end")!, { target: { value: "2027-03-01" } });
  expect(screen.queryByText("Check the dates: the end date cannot be before the start date.")).toBeNull();
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(JSON.parse(postsTo("/api/workspace/capture-start")[0][1].body).jobDates).toEqual({ start: "2027-02-02", end: "2027-03-01" });
});

// Owner, 2026-11-30: "we need to stop just asking for 1 sentence - the site should be able to be as descriptive as
// possible". The field invites detail: its label, a box that grows with the text, one helper line, what helps (never
// required), a realistic example, a counter only near the limit, and no word anywhere about one sentence. Since
// 2026-12-01 (owner) no line under it asks to be agreed to. Owner, 2026-11-30 (friction audit S2-8): the helper line, what
// helps and the example open in place from one quiet line, "What helps ›", and the placeholder is short, so "Post my job"
// is above the fold on a phone (e2e/site-journey-fold-390.spec.ts).
// Owner, 2026-12-01: the line under "Start a job" read as internal messaging, and the fields say what the form asks.
it("has no line under its heading", async () => {
  await renderReady(<SiteCaptureStart />);
  const heading = screen.getByRole("heading", { level: 1, name: "Post a job" });
  expect(screen.queryByText(/No video needed/)).toBeNull();
  expect(screen.queryByText(/in your own words, the place and your email/)).toBeNull();
  expect(document.querySelector(".dj-start-sub")).toBeNull();
  expect(heading.nextElementSibling?.tagName).not.toBe("P");
});

// Owner, 2026-12-02: tell a site outside the United States before it types. One short line above the description box; the
// statement under the button is unchanged.
it("says above the description box, before anything is typed, that jobs are shown only from the United States for now", async () => {
  await renderReady(<SiteCaptureStart />);
  const line = screen.getByText("For now, jobs are shown to deployment companies only from sites in the United States.");
  expect(line).toBe(document.querySelector("#start-region-line"));
  expect(line.compareDocumentPosition(document.querySelector("#start-task")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // Bench (2026-12-11): the line sits in the page's side column, under the steps, before the form beside it.
  expect(line.closest(".dj-post-side")).not.toBeNull();
  expect(document.querySelector("[data-consent-line]")).toHaveTextContent(SITE_START_CONSENT_DESCRIBED_V11);
  expect(screen.getByRole("button", { name: "Post my job" })).toBeInTheDocument();
});

describe("the job's description invites detail", () => {
  it("asks to describe the job in a box that grows, says what helps one line away, and never asks for one sentence", async () => {
    await renderReady(<SiteCaptureStart />);
    const task = screen.getByLabelText("Describe the job") as HTMLTextAreaElement;
    expect(task).toBe(document.querySelector("#start-task"));
    expect(task.tagName).toBe("TEXTAREA");
    expect(Number(task.getAttribute("rows"))).toBe(3);
    expect(task).not.toHaveAttribute("maxlength");
    // A short placeholder; the realistic example is under "What helps ›".
    expect(task.placeholder).toBe("What should the robot do?");
    const more = screen.getByText("What helps", { selector: "summary span" }).closest("details")!;
    expect(more).not.toHaveAttribute("open");
    const helps = within(more).getByRole("list", { name: "What helps" });
    expect(helps).not.toBeVisible();
    fireEvent.click(within(more).getByText("What helps"));
    expect(more).toHaveAttribute("open");
    expect(within(more).getByText("The more you tell companies, the better they can answer.")).toBeInTheDocument();
    expect(within(helps).getAllByRole("listitem").map(item => item.textContent)).toEqual([
      "What the robot handles: its size, its weight and how it is packed",
      "Where it picks things up and where it puts them down",
      "How often, and for how long",
      "Anything unusual",
    ]);
    // The worked example is marked as one (owner, 2026-12-07): an "Example" caption over the words, quoted, a line a sentence.
    const example = more.querySelector(".dj-describe-example")!;
    expect(example.tagName).toBe("FIGURE");
    expect(example.querySelector("figcaption")).toHaveTextContent("Example");
    const quote = example.querySelector("blockquote")!;
    expect(quote.textContent).toBe(DESCRIBE_EXAMPLE);
    expect(quote.textContent!.split("\n")).toHaveLength(3);
    expect(quote.textContent).toMatch(/\b(?:lb|inches)\b/);
    expect(example.textContent).not.toMatch(/For example/);
    // No line under it asks to be agreed to (owner, 2026-12-01): the press under the one line confirms the description.
    expect(document.querySelector("#start-task-help")).toBeNull();
    expect(screen.queryByText(/Typing it confirms/)).toBeNull();
    expect(task).not.toHaveAttribute("aria-describedby");
    // No counter until the text nears the limit.
    expect(document.querySelector("#start-task-count")).toBeNull();
    expect(screen.getByRole("form").textContent).not.toMatch(/sentence|in one line/i);
  });

  it("shows a counter only once the description nears the limit, and the limit's line once it is over", async () => {
    await renderReady(<SiteCaptureStart />);
    const task = document.querySelector<HTMLTextAreaElement>("#start-task")!;
    describeTask("Stack each carton onto the pallet. ".repeat(270).slice(0, 8999));
    expect(document.querySelector("#start-task-count")).toBeNull();
    describeTask("Stack each carton onto the pallet. ".repeat(280).slice(0, 9200));
    expect(document.querySelector("#start-task-count")).toHaveTextContent("9,200 of 10,000 characters");
    expect(task.getAttribute("aria-describedby")!.split(" ")).toContain("start-task-count");
    describeTask("x".repeat(10000));
    expect(document.querySelector("#start-task-count")).toHaveTextContent("10,000 of 10,000 characters");
    expect(document.querySelector("#start-task-error")).toBeNull();
    describeTask("x".repeat(10001));
    expect(document.querySelector("#start-task-count")).toBeNull();
    expect(document.querySelector("#start-task-error")).toHaveTextContent("Your description is 10,001 characters. Shorten it to 10,000 characters or fewer.");
  });

  it("grows the box with the text, from three lines, and scrolls inside it past its tallest", async () => {
    await renderReady(<SiteCaptureStart />);
    const task = document.querySelector<HTMLTextAreaElement>("#start-task")!;
    // The browser's layout, which the test environment does not compute: a 24 px line and 12 px padding top and bottom.
    let content = 3 * 24;
    Object.defineProperty(task, "scrollHeight", { configurable: true, get: () => content + 24 });
    const style = window.getComputedStyle(task);
    vi.spyOn(window, "getComputedStyle").mockImplementation(element => element === task
      ? { ...style, lineHeight: "24px", paddingTop: "12px", paddingBottom: "12px", borderTopWidth: "1px", borderBottomWidth: "1px" } as CSSStyleDeclaration
      : style);
    content = 12 * 24;
    describeTask("Stack each carton onto the pallet.\n".repeat(12));
    expect(task.style.height).toBe(`${12 * 24 + 24 + 2}px`);
    expect(task.style.overflowY).toBe("hidden");
    content = 40 * 24;
    describeTask("Stack each carton onto the pallet.\n".repeat(40));
    expect(task.style.height).toBe(`${18 * 24 + 24 + 2}px`);
    expect(task.style.overflowY).toBe("auto");
    content = 2 * 24;
    describeTask("Stack cartons.");
    expect(task.style.height).toBe(`${3 * 24 + 24 + 2}px`);
    // Empty, it is three lines (S2-8), however long a placeholder is.
    content = 13 * 24;
    describeTask("");
    expect(task.style.height).toBe(`${3 * 24 + 24 + 2}px`);
    vi.mocked(window.getComputedStyle).mockRestore();
  });
});

it("starts the film-on-a-phone path with only a description, the place, a country and an email", async () => {
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
    json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/phone.signed" } : { features: [] } }));
  await renderReady(<SiteCaptureStart />);
  describeTask("Move sealed cartons to the dock");
  // The place is required (owner, 2026-11-30; S-7): typed, as a site types it.
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  const sent = JSON.parse(postsTo("/api/inbound-request")[0][1].body);
  expect(sent).toMatchObject({ taskStatement: "Move sealed cartons to the dock", captureMode: "self_capture", captureRegion: "us",
    descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-12-15.v11" }, consentAttestation: null,
    acceptedTerms: true, taskConfirmation: { granted: true, statementVersion: "2026-12-15.v11" } });
  // The confirmation is recorded under the line the site pressed under, the one shown under the button (owner, 2026-12-01).
  expect(TASK_CONFIRMATION_VERSION).toBe("2026-12-15.v11");
  expect(TASK_CONFIRMATION_STATEMENTS[TASK_CONFIRMATION_VERSION]).toBe(SITE_START_CONSENT_DESCRIBED_V11);
  expect(sent).not.toHaveProperty("publicTaskListing");
});

it("asks for the sentence under its field and sends nothing until it is given", async () => {
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
    json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/phone.signed" } : { features: [] } }));
  await renderReady(<SiteCaptureStart />);
  // The place is required (owner, 2026-11-30; S-7): typed, as a site types it.
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.submit(screen.getByRole("form"));
  const task = document.querySelector<HTMLTextAreaElement>("#start-task")!;
  expect(await screen.findByText("Say what the robot should do.")).toHaveAttribute("id", "start-task-error");
  expect(task).toHaveAttribute("aria-invalid", "true");
  await waitFor(() => expect(document.activeElement).toBe(task));
  expect(postsTo("/api/inbound-request")).toHaveLength(0);
  // Typing clears the ask; the next press sends the job.
  describeTask("Move sealed cartons to the dock");
  expect(screen.queryByText("Say what the robot should do.")).toBeNull();
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body).taskStatement).toBe("Move sealed cartons to the dock");
});

// A-13 (stress test 2026-11-29, owner-approved): "...!!!???" and "🧹🧽✨" were posted and, once proven, listed to every
// approved company with no word saying what the robot should do. A sentence with no letter in it is asked for like an empty one.
it("asks for the sentence when it has no letter in it, and sends nothing until it has", async () => {
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
    json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/phone.signed" } : { features: [] } }));
  await renderReady(<SiteCaptureStart />);
  // The place is required (owner, 2026-11-30; S-7): typed, as a site types it.
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  const task = document.querySelector<HTMLTextAreaElement>("#start-task")!;
  for (const words of ["...!!!???", "🧹🧽✨", "  12 / 34  "]) {
    describeTask(words);
    fireEvent.submit(screen.getByRole("form"));
    expect(await screen.findByText("Say what the robot should do.")).toHaveAttribute("id", "start-task-error");
    expect(task).toHaveAttribute("aria-invalid", "true");
  }
  expect(postsTo("/api/inbound-request")).toHaveLength(0);
  // A letter in any script is a sentence: it is sent as typed.
  describeTask("📦 Стопку коробок на поддон");
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body).taskStatement).toBe("📦 Стопку коробок на поддон");
});

// Stress test, 2026-11-24: one limit everywhere (`JOB_DESCRIPTION_MAX_LENGTH`), said under the box, never a silent cut;
// 5,000 characters since the owner's 2026-11-30 direction ("as descriptive as possible").
it("says a description over 10,000 characters is too long, keeps it whole and sends nothing until it is shorter", async () => {
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
    json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/phone.signed" } : { features: [] } }));
  await renderReady(<SiteCaptureStart />);
  const task = document.querySelector<HTMLTextAreaElement>("#start-task")!;
  expect(task).not.toHaveAttribute("maxlength");
  describeTask("x".repeat(10001));
  expect(screen.getByText("Your description is 10,001 characters. Shorten it to 10,000 characters or fewer.")).toHaveAttribute("id", "start-task-error");
  expect(task.value).toHaveLength(10001);
  // The place is required (owner, 2026-11-30; S-7): typed, as a site types it.
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.submit(screen.getByRole("form"));
  await waitFor(() => expect(document.activeElement).toBe(task));
  expect(postsTo("/api/inbound-request")).toHaveLength(0);
  describeTask("Move sealed cartons to the dock. ".repeat(100).trim());
  expect(screen.queryByText(/^Your description is/)).toBeNull();
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body).taskStatement).toHaveLength("Move sealed cartons to the dock. ".repeat(100).trim().length);
});

// The four optional details (owner, 2026-12-07) are fields of the form; the server still gets one description: the box's
// words, then each filled detail as "Label: answer" in the form's order, empty ones left out.
it("sends the box's words, then each filled detail as its own labelled paragraph, in order, leaving empty ones out", async () => {
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
    json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/phone.signed" } : { features: [] } }));
  await renderReady(<SiteCaptureStart />);
  describeTask(JOB_EXAMPLES[1].starter);
  const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
  await waitFor(() => expect(within(group).getByLabelText("What it folds")).toBeInTheDocument());
  // Typed out of order; sent in the form's order. The hint is never a value.
  fireEvent.change(within(group).getByLabelText("The fold, and anything unusual"), { target: { value: "stained pieces set aside" } });
  fireEvent.change(within(group).getByLabelText("What it folds"), { target: { value: "bath towels, all dry" } });
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  const sent = JSON.parse(postsTo("/api/inbound-request")[0][1].body);
  const expected = `${JOB_EXAMPLES[1].starter}\n\nWhat it folds: bath towels, all dry.\n\nThe fold, and anything unusual: stained pieces set aside.`;
  expect(sent.taskStatement).toBe(expected);
  expect(sent.taskDescription).toBe(expected);
  expect(expected).not.toContain("e.g.");
});

it("sends just the words when no detail is filled", async () => {
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
    json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/phone.signed" } : { features: [] } }));
  await renderReady(<SiteCaptureStart />);
  describeTask(JOB_EXAMPLES[2].starter);
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body).taskDescription).toBe(JOB_EXAMPLES[2].starter);
});

it("counts the limit on the combined text: the details push a description over it, with the error and the counter on the total", async () => {
  fetchMock.mockImplementation(async () => ({ ok: true, status: 201, json: async () => ({ captureUrl: "/capture-upload/phone.signed" }) }));
  await renderReady(<SiteCaptureStart />);
  describeTask("x".repeat(9990));
  const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
  expect(document.querySelector("#start-task-error")).toBeNull();
  // 9990 + "." + "\n\n" + "Anything unusual: " + 10 characters + "." = 9990 + 1 + 2 + 18 + 11.
  fireEvent.change(within(group).getByLabelText("Anything unusual"), { target: { value: "y".repeat(10) } });
  expect(document.querySelector("#start-task-error")).toHaveTextContent("Your description is 10,022 characters. Shorten it to 10,000 characters or fewer.");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.submit(screen.getByRole("form"));
  await waitFor(() => expect(document.activeElement).toBe(document.querySelector("#start-task")));
  expect(postsTo("/api/inbound-request")).toHaveLength(0);
  fireEvent.change(within(group).getByLabelText("Anything unusual"), { target: { value: "" } });
  expect(document.querySelector("#start-task-error")).toBeNull();
});

// Stress test 2026-11-29 (lane A, A-5): the form and the routes count the description trimmed, but the browser's draft
// counted the box as typed, so 2,000 characters with a space or a line break around them could not be saved or sent, and
// the site was told its browser could not save.
it("posts a 5,000-character description typed with spaces and a line break around it, and never blames the browser", async () => {
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
    json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/phone.signed" } : { features: [] } }));
  await renderReady(<SiteCaptureStart />);
  const sentence = "Stack each sealed carton onto the pallet. ".repeat(130).slice(0, 4999) + ".";
  expect(sentence).toHaveLength(5000);
  describeTask(`  ${sentence}\n`);
  expect(screen.queryByText(/^Your description is/)).toBeNull();
  // The place is required (owner, 2026-11-30; S-7): typed, as a site types it.
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(screen.queryByText(/This browser can't save/)).toBeNull();
  expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body).taskStatement).toBe(sentence);
});

// Stress test lane H, 2026-11-29: a sentence one character over the limit also said "This browser can't save your
// progress. Try another browser" (the draft over the limit fails its own check, read as a storage failure). The limit's
// own line is the one thing said; the last draft within the limit stays saved.
it("says only the limit's line while the description is over it, never that the browser cannot save", async () => {
  fetchMock.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ features: [] }) }));
  await renderReady(<SiteCaptureStart />);
  describeTask("Move sealed cartons to the dock.");
  await waitFor(() => expect(window.localStorage.length).toBeGreaterThan(0));
  describeTask("x".repeat(10001));
  expect(screen.getByText("Your description is 10,001 characters. Shorten it to 10,000 characters or fewer.")).toBeInTheDocument();
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
  expect(screen.queryByText(/This browser can't save your progress/)).toBeNull();
});

// Stress test 2026-11-29 (A-7; owner-approved): the browser's draft refused a description over the limit, so a reload
// brought back the last draft under it, not what was typed. The draft keeps it (up to the store's own bound): a reload
// shows it whole with only the limit's line, and nothing is posted until it is within the limit.
it("keeps a description over the limit through a reload, with only the limit's line, and posts it only once within the limit", async () => {
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
    json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/phone.signed" } : { features: [] } }));
  const view = await renderReady(<SiteCaptureStart />);
  const over = "Move sealed cartons to the dock. ".repeat(320).trim();
  expect(over.length).toBeGreaterThan(10000);
  describeTask(over);
  const key = siteCaptureDraftKey(null, "default");
  await waitFor(() => expect(durability.rows.get(key)?.value.draft.task).toBe(over));
  expect(screen.queryByText(/This browser can't save your progress/)).toBeNull();
  view.unmount();
  await renderReady(<SiteCaptureStart />);
  expect(document.querySelector("#start-task")).toHaveValue(over);
  expect(screen.getByText(`Your description is ${over.length.toLocaleString("en-US")} characters. Shorten it to 10,000 characters or fewer.`)).toBeInTheDocument();
  expect(screen.queryByText(/This browser can't save your progress/)).toBeNull();
  // The place is required (owner, 2026-11-30; S-7): typed, as a site types it.
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.submit(screen.getByRole("form"));
  await waitFor(() => expect(document.activeElement).toBe(document.querySelector("#start-task")));
  expect(postsTo("/api/inbound-request")).toHaveLength(0);
  describeTask("Move sealed cartons to the dock.");
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body).taskStatement).toBe("Move sealed cartons to the dock.");
});

it("says it will email the private job link when no job link comes back", async () => {
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
    json: async () => init?.method === "POST" ? { captureUrl: null } : { features: [] } }));
  await renderReady(<SiteCaptureStart />);
  expect(document.querySelector("#start-task")).toBeRequired();
  expect(document.querySelector("#start-location")).not.toBeRequired();
  describeTask("Move sealed cartons to the dock");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "100 Congress Ave, Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  // A job is posted from its description and a video is optional (owner, 2026-11-29): the email is the job's private
  // link ("Your Fullshift job link"), not a link to film (stress test 2026-11-29, lane J).
  expect(screen.getByText("We'll email your private job link to owner@example.test.")).toBeInTheDocument();
  expect(screen.queryByText(/film or upload your video/)).toBeNull();
  const sent = JSON.parse(postsTo("/api/inbound-request")[0][1].body);
  expect(sent).toMatchObject({ taskStatement: "Move sealed cartons to the dock", captureMode: "self_capture", descriptionOnly: true,
    consentAttestation: null, siteLocation: "100 Congress Ave, Austin, TX" });
});

// Owner, 2026-11-29: three fields and one button; the described-job statement v7 in one line under it, the rest one tap away.
it("asks for the job, the place and the email, and sets the consent in one line under the button, with the full statements one tap away", async () => {
  await renderReady(<SiteCaptureStart />);
  // The sentence is the one thing asked about the job itself: on the screen, required, never in the optional details.
  expect(document.querySelector("#start-task")!.closest("details")).toBeNull();
  expect(document.querySelector("#start-task")).toBeRequired();
  expect(screen.queryByText(/Film or upload a video/)).toBeNull();
  expect(document.querySelector("#start-footage")).toBeNull();
  expect(document.querySelector("#start-filmer")).toBeNull();
  expect(document.querySelector("#start-name")).toBeNull();
  expect(document.querySelector("#start-rights")).toBeNull();
  // Nothing about filming is agreed here: adding a video keeps its own agreement on the job page.
  expect(screen.queryByText(`“${RECORDING_RIGHTS_STATEMENT}”`)).toBeNull();
  // No box to tick: the robot tiles left the form (first-yes design, 3 and 11); a new job takes any robot.
  expect(document.querySelectorAll("input[type=checkbox]")).toHaveLength(0);
  expect(document.querySelector("#start-robots")).toBeNull();
  expect(screen.queryByRole("checkbox", { name: SHARE_LABEL })).toBeNull();
  const start = screen.getByRole("button", { name: "Post my job" });
  const line = document.querySelector("[data-consent-line]")!;
  expect(line).toHaveTextContent(SITE_START_CONSENT_DESCRIBED_V11);
  expect(start.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(start).toHaveAttribute("aria-describedby", line.parentElement!.id);
  const agreeing = document.querySelector<HTMLDetailsElement>("details[data-agreeing]")!;
  expect(line.parentElement).toContainElement(agreeing);
  fireEvent.click(within(agreeing).getByText("What you're agreeing to", { selector: "summary" }));
  expect(agreeing).toHaveAttribute("open");
  expect(agreeing).not.toHaveTextContent(SITE_START_CONSENT_DESCRIBED_V11);
  expect(within(agreeing).queryByText(FOOTAGE_UPLOAD_NOTICE)).toBeNull();
  expect(within(agreeing).getByText(/We share your name, address and contact details only with a company you agree to meet\./)).toBeVisible();
  expect(document.querySelector("#start-password")).toBeNull();
  describeTask("Pack cartons");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "fixture@example.invalid" } });
  expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0);
  expect(upload.send).not.toHaveBeenCalled();
  const key = siteCaptureDraftKey(null, "default");
  await waitFor(() => {
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ pending: null });
    expect(durability.rows.get(key)?.value).toMatchObject({ pending: null });
  });
});

it("offers no Fullshift filming visit and sends self-capture (visits retired 2026-11-11)", async () => {
  const [method, captureMode] = ["phone", "self_capture"];
  signedIn({ workspaceType: "site_operator" }, [{ ok: true, body: { captureUrl: null } }]);
  await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  expect(document.querySelector("#start-method-visit")).toBeNull();
  expect(screen.queryByText(/Have Fullshift film it|Austin metro only|sending someone to film/i)).toBeNull();
  { const toMethod = document.querySelector(`#start-method-${method}`); if (toMethod) fireEvent.click(toMethod); }
  describeTask("Pack cartons");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("link", { name: "Saved to your account" });
  const payload = JSON.parse(postsTo("/api/workspace/capture-start")[0][1].body);
  expect(payload.filmerContact).toBeUndefined();
  expect(payload.captureMode).toBe(captureMode);
  expect(payload.consentAttestation).toBeNull();
});

it("saves signed-in captures to the authenticated workspace and reuses the request on retry", async () => {
  signedIn({ workspaceType: "site_operator" }, [{ ok: false, body: { message: "Try again" } }, { ok: true, body: { captureUrl: null } }]);
  await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  await fillAndSubmit();
  await screen.findByRole("alert");
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("link", { name: "Saved to your account" });
  const calls = postsTo("/api/workspace/capture-start");
  expect(calls).toHaveLength(2);
  expect(calls[0][1].headers.Authorization).toBe("Bearer owner-token");
  expect(JSON.parse(calls[0][1].body).requestId).toBe(JSON.parse(calls[1][1].body).requestId);
  expect(JSON.parse(calls[0][1].body).retryToken).toMatch(/^[a-zA-Z0-9_-]{32,128}$/);
  expect(JSON.parse(calls[0][1].body).retryToken).toBe(JSON.parse(calls[1][1].body).retryToken);
  expect(JSON.parse(calls[0][1].body).consentAttestation).toBeNull();
  expect(postsTo("/api/inbound-request")).toHaveLength(0);
  expect(document.querySelector("#start-email")).toBeNull();
});

it("tells a robot-team account up front that the site goes to the emailed link, and never blocks it", async () => {
  signedIn({ workspaceType: "robot_team" }, [{ ok: true, body: { captureUrl: "https://example.test/capture" } }]);
  await renderReady(<SiteCaptureStart />);
  await screen.findByText("This account isn't set up for sites. We'll email you a private link to your job instead.");
  await fillAndSubmit();
  await screen.findByText(/we saved this job to the private link we emailed to owner@example\.com\. You can save it to a site account from that link\./);
  expect(screen.queryByRole("link", { name: "Saved to your account" })).toBeNull();
  expect(postsTo("/api/workspace/capture-start")).toHaveLength(0);
  expect(postsTo("/api/inbound-request")).toHaveLength(1);
});

it("lets a signed-in account with no workspace type yet post the job with the form, and sends no video", async () => {
  signedIn({ workspaceType: null, siteSetupAvailable: true }, [{ ok: true, body: { captureUrl: "https://tryblueprint.io/capture-upload/tok.signed" } }]);
  upload.send.mockResolvedValue({ status: "done" });
  await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  describeTask("Pack cartons");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByText("Your job is saved.", { selector: "h1" });
  expect(postsTo("/api/workspace/capture-start")).toHaveLength(1);
  expect(postsTo("/api/inbound-request")).toHaveLength(0);
  expect(upload.send).not.toHaveBeenCalled();
});

// A legacy-role account (a capturer, say) has no workspace type and is never set up as a site by the form: it posts
// through its private job link, and is offered no upload on the form (no one is, since 2026-11-29).
it("lets a legacy-role account post through its private job link, with no upload on the form", async () => {
  signedIn({ workspaceType: null, siteSetupAvailable: false }, [{ ok: true, body: { captureUrl: "https://example.test/capture" } }]);
  await renderReady(<SiteCaptureStart />);
  await screen.findByText("This account isn't set up for sites. We'll email you a private link to your job instead.");
  expect(document.querySelector("#start-footage")).toBeNull();
  expect(screen.queryByRole("note", { name: "Save this job to an account first" })).toBeNull();
});

it("falls back to the emailed link with the same answers when the workspace refuses the account", async () => {
  signedIn({ workspaceType: "site_operator" }, [{ ok: false, status: 403, body: { error: "This action requires a site account." } }, { ok: true, body: { captureUrl: null } }]);
  await renderReady(<SiteCaptureStart />);
  await fillAndSubmit();
  await screen.findByText(/we saved this job to the private link we emailed to owner@example\.com\. You can save it to a site account from that link\./);
  expect(screen.queryByRole("alert")).toBeNull();
  const refused = postsTo("/api/workspace/capture-start"), fallback = postsTo("/api/inbound-request");
  expect(refused).toHaveLength(1);
  expect(fallback).toHaveLength(1);
  expect(fallback[0][1].body).toBe(refused[0][1].body);
});

// Posted (owner, 2026-11-29): the job page opens on its quick taps; no QR code or filming handoff on the form any more.
it("opens the job page after posting, with no filming handoff on the form", async () => {
  const captureUrl = "https://tryblueprint.io/capture-upload/tok.signed";
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
    ? { ok: true, status: 200, json: async () => ({ captureUrl }) } : photon([]));
  await renderReady(<SiteCaptureStart />);
  describeTask("Pack cartons");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.com" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByText("Your job is saved.", { selector: "h1" });
  expect(screen.getByRole("link", { name: "Open my job" })).toHaveAttribute("href", `${captureUrl}?step=taps`);
  expect(screen.queryByText(/The recorder opens in your browser|Now film the job/)).toBeNull();
  expect(screen.queryByRole("img", { name: "Point your phone's camera at this code to film" })).toBeNull();
  expect(upload.send).not.toHaveBeenCalled();
});

/**
 * A video is added on the job page (owner, 2026-11-29: "the video is optional and on request"), under its own recording
 * agreement at that moment: the start form never takes one, for a guest or a signed-in site account. The upload itself
 * is tested where it now happens (`client/tests/pages/SelfCaptureUpload.test.tsx`).
 */
describe("SiteCaptureStart and a video that already exists", () => {
  const SITE_SETUP = { ok: true, json: async () => ({ workspaceType: "site_operator" }) };
  beforeEach(() => {
    account.user = { uid: "owner-1", email: "owner@example.com", getIdToken: async () => "owner-token" };
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => String(url) === "/api/workspace/setup" ? SITE_SETUP
      : init?.method === "POST" ? { ok: true, status: 201, json: async () => ({ captureUrl: "/capture-upload/tok.signed" }) } : photon([]));
  });
  it("posts a signed-in site's job with no video and no recording grant, and uploads nothing", async () => {
    await renderReady(<SiteCaptureStart />);
    await screen.findByText(/This job will be saved to your account\./);
    expect(document.querySelector("#start-footage")).toBeNull();
    describeTask("Pack cartons");
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    await pickPlace("us");
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByRole("heading", { name: "Your job is saved." });
    const sent = JSON.parse(postsTo("/api/workspace/capture-start")[0][1].body);
    expect(sent).toMatchObject({ hasExistingFootage: false, descriptionOnly: true, consentAttestation: null,
      descriptionAuthority: { granted: true, statementVersion: "2026-12-15.v11" } });
    expect(upload.send).not.toHaveBeenCalled();
    expect(screen.queryByText(/Upload the video|We have your video/)).toBeNull();
  });
  // The line under "Save my job" names that press (owner, 2026-11-30; finding A-15): v9, "By saving". v3 ("By continuing")
  // stays the record of the jobs saved under it.
  it("saves a site outside the US under v9, with the hold notice and no video field", async () => {
    await renderReady(<SiteCaptureStart />);
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "London" } });
    await pickPlace("non_us");
    expectInferredOutsideUnitedStates();
    expect(document.querySelector("#start-footage")).toBeNull();
    expect(screen.getByRole("button", { name: "Save my job" })).toBeVisible();
    expect(document.querySelector("[data-consent-line]")!.textContent).toBe(SITE_START_CONSENT_SAVED_V9);
    expect(document.querySelector("[data-consent-line]")).not.toHaveTextContent(/By continuing/);
  });
});

describe("SiteCaptureStart identity fields", () => {
  it("requires an email without a company or password ceremony", async () => {
    await renderReady(<SiteCaptureStart />);
    { const toUpload = document.querySelector("#start-method-upload"); if (toUpload) fireEvent.click(toUpload); };
    expect(document.querySelector("#start-name")).toBeNull();
    expect(document.querySelector("#start-email")).toBeRequired();
    expect(document.querySelector("#start-company")).toBeNull();
    expect(document.querySelector("#start-password")).toBeNull();
  });

  it("asks a signed-in account for neither, since the account has both", async () => {
    account.user = { uid: "owner-1", email: "owner@example.com", getIdToken: async () => "owner-token" };
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ workspaceType: "site_operator" }) });
    await renderReady(<SiteCaptureStart />);
    expect(document.querySelector("#start-name")).toBeNull();
    expect(document.querySelector("#start-company")).toBeNull();
  });
});


it("recovers the same intake identity and draft after a lost response and reload", async () => {
  signedIn({ workspaceType: "site_operator" }, [{ ok: false, body: { message: "Connection lost after save" } }, { ok: true, body: { captureUrl: "/capture-upload/tok.signed" } }]);
  const first = await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  await fillAndSubmit();
  await screen.findByRole("alert");
  const original = postsTo("/api/workspace/capture-start")[0][1].body;
  // A delayed autocomplete read can finish between the two submissions.
  await fetch("https://photon.komoot.io/api/?q=Austin");
  first.unmount();
  await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  expect(document.querySelector<HTMLTextAreaElement>("#start-task")!.value).toBe("Pack cartons");
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(postsTo("/api/workspace/capture-start")[1][1].body).toBe(original);
});


// Visits are retired (2026-11-11), so their ten cases are gone with the option.
const intakeCases = ["phone", "upload"].flatMap(method => ["Austin, TX", "London UK", "Berlin, Germany", "Toronto, Canada", "Austin TX 78701"]
  .flatMap(location => ["rejected", "saved"].map(outcome => ({ method, location, outcome }))))
  .map((parameters, index) => ({ caseId: `A-I-${String(index + 1).padStart(3, "0")}`, ...parameters }));
it.each(intakeCases)("$caseId $method intake $location $outcome", async ({ method, location, outcome }) => {
  signedIn({ workspaceType: "site_operator" }, [{ ok: outcome === "saved", status: outcome === "saved" ? 201 : 422,
    body: outcome === "saved" ? { captureUrl: "/capture-upload/tok.signed" } : { message: "Correct the task description" } }]);
  upload.send.mockResolvedValue({ status: "done" });
  await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  { const toMethod = document.querySelector(`#start-method-${method}`); if (toMethod) fireEvent.click(toMethod); }
  describeTask("Move sealed cartons");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: location } });
  // Typed text is never read for a country: the site chooses it.
  await pickPlace(location.startsWith("Austin") ? "us" : "non_us");
  const file = document.querySelector("#start-footage");
  if (file) fireEvent.change(file, { target: { files: [new File(["synthetic"], "original.mp4", { type: "video/mp4" })] } });
  fireEvent.submit(screen.getByRole("form"));
  if (outcome === "rejected") await screen.findByText("Correct the task description");
  else await screen.findByRole("link", { name: "Saved to your account" });
  const post = JSON.parse(postsTo("/api/workspace/capture-start")[0][1].body);
  expect(post.captureMode).toBe("self_capture");
  expect(post.captureRegion).toBe(location.startsWith("Austin") ? "us" : "non_us");
  if (!location.startsWith("Austin")) expect(upload.send).not.toHaveBeenCalled();
});

it("allows corrected fields after a proven validation rejection", async () => {
  signedIn({ workspaceType: "site_operator" }, [{ ok: false, status: 422, body: { message: "Correct task" } }, { ok: true, body: { captureUrl: null } }]);
  await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  await fillAndSubmit();
  await screen.findByText("Correct task");
  describeTask("Corrected task");
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("link", { name: "Saved to your account" });
  const posts = postsTo("/api/workspace/capture-start").map(call => JSON.parse(call[1].body));
  expect(posts[1].taskDescription).toBe("Corrected task");
  expect(posts[1].requestId).toBe(posts[0].requestId);
});


it("replays uncertain original answers, ignoring later edits", async () => {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.startsWith("/api/self-capture")) return { ok: true, json: async () => ({ captureReceived: false }) };
    const count = postsTo("/api/inbound-request").length;
    return count === 1 ? { ok: false, status: 503, json: async () => ({ message: "Uncertain save" }) }
      : { ok: true, status: 201, json: async () => ({ captureUrl: "/capture-upload/tok.signed" }) };
  });
  await renderReady(<SiteCaptureStart />);
  describeTask("Original task");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "original@example.invalid" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByText("Uncertain save");
  chooseUploadNow();
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "other@example.invalid" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  // The original answers replay as sent: no account is created and no file goes.
  expect(created.create).not.toHaveBeenCalled();
  expect(upload.send).not.toHaveBeenCalled();
  expect(screen.getByText(/emailed this private link to original@example.invalid/)).toBeInTheDocument();
  const posts = postsTo("/api/inbound-request");
  expect(posts[1][1].body).toBe(posts[0][1].body);
});

// Stress test 2026-11-29 (lane B): a refusal by a daily intake limit (`betaAbuseCaps.ts`, a 429 whose code ends in
// `_daily_limit`) saved nothing, as the server says. The form said "Your job may already be saved" and offered only
// "Recover saved job", which sent the refused request again, with every field locked.
for (const code of ["intake_email_daily_limit", "intake_ip_daily_limit", "intake_global_daily_limit"]) {
  it(`says what a daily limit refusal said, never that the job may be saved, and keeps the form open (${code})`, async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith("/api/self-capture")) return { ok: true, json: async () => ({ captureReceived: false }) };
      const count = postsTo("/api/inbound-request").length;
      return count === 1 ? { ok: false, status: 429, json: async () => ({ ok: false, code, message: "Please try again tomorrow." }) }
        : { ok: true, status: 201, json: async () => ({ captureUrl: "/capture-upload/tok.signed" }) };
    });
    await renderReady(<SiteCaptureStart />);
    describeTask("Original task");
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin TX" } });
    await pickPlace("us");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "first@example.invalid" } });
    fireEvent.submit(screen.getByRole("form"));
    // Finding B-09 (owner, 2026-11-29): it says the job was not saved, and keeps what the site typed.
    await screen.findByText("Your job was not saved. Please try again tomorrow.");
    expect(document.querySelector("#start-task")).toHaveValue("Original task");
    expect(screen.queryByText(/may already be saved/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Recover saved job" })).toBeNull();
    // The site may use another address: the form sends what it now holds, under the same job identity.
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "second@example.invalid" } });
    fireEvent.submit(screen.getByRole("form"));
    await vi.waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(2));
    const posts = postsTo("/api/inbound-request").map(call => JSON.parse(call[1].body));
    expect(posts[1].email).toBe("second@example.invalid");
    expect(posts[1].requestId).toBe(posts[0].requestId);
  });
}

it("isolates account drafts after an authenticated account switch", async () => {
  signedIn({ workspaceType: "site_operator" }, []);
  const view = await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  describeTask("Account A private task");
  account.user = { uid: "owner-2", email: "other@example.invalid", getIdToken: async () => "other-token" };
  view.rerender(<SiteCaptureStart />);
  // The other account's form opens fresh: its own (empty) draft, not account A's.
  await vi.waitFor(() => expect(document.querySelector<HTMLTextAreaElement>("#start-task")?.value).toBe(""));
  await screen.findByText(/This job will be saved to your account\./);
});


it("shows the form while auth resolves, and reads no private draft until it has", async () => {
  window.localStorage.setItem("bp-site-capture-draft-v1:anonymous", JSON.stringify({
    version: 1, createdAt: Date.now(), requestId: "capture-1234567890123456", retryToken: "12345678901234567890123456789012ab",
    fields: {}, method: "phone", region: "us", saved: { status: "done", email: "qa@example.invalid", regionApproved: true,
      hasFootage: false, selfRecording: true, uploaded: "none", processingRetryAvailable: false, linkOnlyNote: null, uploadMessage: null, captureUrl: "/capture-upload/private-synthetic", workspaceUrl: null },
  }));
  seedDraft(null, { task: "Anonymous private draft", email: "private@example.invalid" });
  account.loading = true;
  await renderReady(<SiteCaptureStart />);
  expect(screen.queryByText("Loading…")).toBeNull();
  expect(screen.getByLabelText("Describe the job")).toBeEnabled();
  expect(screen.getByLabelText("Describe the job")).toHaveValue("");
  expect(document.querySelector("#start-email")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Post my job" })).toBeDisabled();
  expect(screen.queryByRole("link", { name: "Open my job" })).not.toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();
});

/** A saved draft for this account (null: signed out) as an earlier visit left it, in both stores. */
function seedDraft(uid: string | null, draft: { task: string; location?: string; email?: string; details?: Record<string, string>; example?: string; kind?: string; kindByHand?: boolean;
  startDate?: string; endDate?: string; successDefinition?: string; robotKinds?: string[] }) {
  const key = siteCaptureDraftKey(uid, "default");
  const { task, location, email, ...rest } = draft;
  const value = { ...newSiteCaptureRecovery(), draft: { task, location: location ?? "", email: email ?? "",
    method: "phone" as const, region: "" as const, regionManuallySet: false, ...rest } };
  window.localStorage.setItem(key, JSON.stringify(value));
  durability.rows.set(key, { retired: false, value: JSON.parse(JSON.stringify(value)) });
  return key;
}

// F1: the form is typed in while the sign-in is checked. Its answer never redraws the form: what was typed stays, the
// account's saved draft is not put over it, and the account is applied as before (no email field; saved to the account).
it("keeps what was typed while auth resolved to a signed-in account, and saves it as that account's draft", async () => {
  const key = seedDraft("owner-1", { task: "An older draft of this account", location: "Old place" });
  account.loading = true;
  const view = await renderReady(<SiteCaptureStart />);
  describeTask("Stack sealed cartons on the pallet");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "12 Main St, Austin, TX" } });
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "typed@example.test" } });
  const typedBox = document.querySelector("#start-task");
  signedIn({ workspaceType: "site_operator" }, []);
  account.loading = false;
  await act(async () => { view.rerender(<SiteCaptureStart />); });
  await screen.findByText(/This job will be saved to your account\./);
  await waitFor(() => expect(screen.getByRole("button", { name: "Post my job" })).toBeEnabled());
  // The same box, never redrawn, still holding what was typed.
  expect(document.querySelector("#start-task")).toBe(typedBox);
  expect(document.querySelector("#start-task")).toHaveValue("Stack sealed cartons on the pallet");
  expect(document.querySelector("#start-location")).toHaveValue("12 Main St, Austin, TX");
  // The account has its own email: no field for one.
  expect(document.querySelector("#start-email")).toBeNull();
  await waitFor(() => expect(JSON.parse(window.localStorage.getItem(key)!).draft).toMatchObject({
    task: "Stack sealed cartons on the pallet", location: "12 Main St, Austin, TX" }));
  // Kept under the account's own saved identity: one job, however often the page is opened.
  expect(JSON.parse(window.localStorage.getItem(key)!).requestId).toBe(durability.rows.get(key)!.value.requestId);
});

it("puts a saved draft back when nothing was typed before the check finished", async () => {
  seedDraft(null, { task: "Move totes to the cart", location: "Austin, TX", email: "draft@example.test" });
  account.loading = true;
  const view = await renderReady(<SiteCaptureStart />);
  expect(document.querySelector("#start-task")).toHaveValue("");
  account.loading = false;
  await act(async () => { view.rerender(<SiteCaptureStart />); });
  await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Move totes to the cart"));
  expect(document.querySelector("#start-location")).toHaveValue("Austin, TX");
  expect(document.querySelector("#start-email")).toHaveValue("draft@example.test");
  expect(screen.getByRole("button", { name: "Post my job" })).toBeEnabled();
});

it("never puts a saved draft over what was typed before the check finished", async () => {
  const key = seedDraft(null, { task: "An older draft", location: "Old place", email: "old@example.test" });
  account.loading = true;
  const view = await renderReady(<SiteCaptureStart />);
  describeTask("Sort returned parcels onto the shelf");
  account.loading = false;
  await act(async () => { view.rerender(<SiteCaptureStart />); });
  await waitFor(() => expect(screen.getByRole("button", { name: "Post my job" })).toBeEnabled());
  expect(document.querySelector("#start-task")).toHaveValue("Sort returned parcels onto the shelf");
  expect(document.querySelector("#start-location")).toHaveValue("");
  expect(document.querySelector("#start-email")).toHaveValue("");
  await waitFor(() => expect(JSON.parse(window.localStorage.getItem(key)!).draft.task).toBe("Sort returned parcels onto the shelf"));
});

// A link that carries a description (`?job=`, owner 2026-12-05): the box opens holding it, said to be from the link. It
// never goes over a saved draft or over what was typed, and the person still presses "Post my job" themselves.
describe("a link that carries the job", () => {
  const openLink = (search: string) => window.history.replaceState(null, "", `/contact/site-operator${search}`);
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("fills the description box from the link, says so, and posts nothing", async () => {
    openLink("?job=Deburr+machined+aluminum+parts+by+hand%2C+two+shifts&ref=BP-000001");
    await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Deburr machined aluminum parts by hand, two shifts"));
    expect(screen.getByText(JOB_FROM_LINK_LINE)).toBeInTheDocument();
    // A job from a link is checked first: the quiet "Post a job" opens the posting section.
    await waitFor(() => expect(screen.getByRole("button", { name: "Post a job" })).toBeEnabled());
    // Kept as this browser's draft, like typed words; nothing is sent until the person presses the button.
    const key = siteCaptureDraftKey(null, "default");
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(key)!).draft.task).toBe("Deburr machined aluminum parts by hand, two shifts"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // The home page's job box hands its words over in the history state, not the address (`jobFromHandoff`, 2026-12-10).
  describe("words handed over by the home page's box", () => {
    const handOver = (words: unknown) => window.history.replaceState({ bpJob: words }, "", "/post");

    it("fills the box, keeps them as the draft across a reload, and posts nothing", async () => {
      // Posting is enabled in this suite. Reload just before the category lookup
      // and confirm unmount cancels it, even on a slow test runner.
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        handOver("We fold towels from a laundry cart and stack them by size.");
        const first = await renderReady(<SiteCaptureStart />);
        await act(async () => { await vi.advanceTimersByTimeAsync(JOB_OFFERS_PAUSE_MS - 1); });
        expect(document.querySelector("#start-task")).toHaveValue("We fold towels from a laundry cart and stack them by size.");
        // Our own home page's words are the person's own: "Filled in from your link" is only for a shared ?job= link.
        expect(screen.queryByText(JOB_FROM_LINK_LINE)).toBeNull();
        const key = siteCaptureDraftKey(null, "default");
        expect(JSON.parse(window.localStorage.getItem(key)!).draft.task).toBe("We fold towels from a laundry cart and stack them by size.");
        expect(window.location.search).toBe("");
        expect(fetchMock).not.toHaveBeenCalled();
        // A full reload: the address and history state are gone, the saved draft is not.
        first.unmount();
        window.history.replaceState(null, "", "/post");
        const reloaded = await renderReady(<SiteCaptureStart />);
        await act(async () => { await vi.advanceTimersByTimeAsync(1); });
        expect(fetchMock).not.toHaveBeenCalled();
        expect(document.querySelector("#start-task")).toHaveValue("We fold towels from a laundry cart and stack them by size.");
        reloaded.unmount();
      } finally { vi.useRealTimers(); }
    });

    // Owner, 2026-12-17: "but the user never wrote anything earlier so why are they seeing that button...like its a new tab
    // and incognito - that shouldnt be showing - why is this even a feature", then "Remove the link". The browser keeps one
    // unposted draft, the last thing checked: a new home check replaces an unposted draft with other words.
    const everyField = () => Array.from(document.querySelectorAll<HTMLInputElement>("form input, form textarea, form select"))
      .map(field => [field.id || field.name, field.value, field.type === "checkbox" || field.type === "radio" ? field.checked : null]);
    const stored = () => JSON.stringify([Object.entries(window.localStorage), Object.entries(window.sessionStorage), [...durability.rows.entries()]]);

    it("replaces an unposted draft with other words, from both stores, and opens as a first-ever check would", async () => {
      // A first-ever check with the same words, for comparison.
      handOver("Words from the home page");
      const first = await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Words from the home page"));
      await waitFor(() => expect(JSON.parse(window.localStorage.getItem(siteCaptureDraftKey(null, "default"))!).draft.task).toBe("Words from the home page"));
      const firstEver = everyField();
      first.unmount();
      window.localStorage.clear(); window.sessionStorage.clear(); durability.rows.clear();

      const key = seedDraft(null, { task: "My own words for the job", location: "Austin, TX", email: "earlier@example.test",
        kind: "sorting", kindByHand: true, details: { [JOB_DETAIL_FIELDS[0].key]: "About 200 a day" }, startDate: "2027-01-04" });
      const earlier = JSON.parse(window.localStorage.getItem(key)!);
      writeDescribedJob({ draftId: earlier.requestId, kind: "sorting", numbers: { people: 3, weekHours: 60, payAnHour: 31, perHour: 90 },
        touched: { people: true, weekHours: true, payAnHour: true, perHour: true }, atIso: new Date().toISOString() });
      expect(stored()).toContain("My own words");
      handOver("Words from the home page");
      await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Words from the home page"));
      await waitFor(() => expect(JSON.parse(window.localStorage.getItem(key)!).draft.task).toBe("Words from the home page"));
      expect(everyField()).toEqual(firstEver);
      expect(screen.queryByText(/earlier draft|previous job/i)).toBeNull();
      expect(screen.queryByText(RESTORED_DRAFT_LINE)).toBeNull();
      expect(screen.queryByText(JOB_FROM_LINK_LINE)).toBeNull();
      expect(screen.queryByRole("button", { name: "Use these words" })).toBeNull();
      expect(window.history.state?.bpCheck).toBeUndefined();
      // Gone from this browser's copy, its durable mirror and the estimate's numbers; no other slot holds them.
      await waitFor(() => expect(JSON.parse(window.localStorage.getItem(key)!).draft.task).toBe("Words from the home page"));
      await waitFor(() => expect(durability.rows.get(key)!.value.draft.task).toBe("Words from the home page"));
      expect(stored()).not.toMatch(/My own words|About 200|earlier@example|Austin|2027-01-04/);
      expect(stored()).not.toContain(earlier.requestId);
      expect(Object.keys(window.localStorage).filter(name => name.startsWith(`${key}:`))).toEqual([]);
      expect([...durability.rows.keys()]).toEqual([key]);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("keeps the draft, and its details, when the same words are handed over again", async () => {
      const key = seedDraft(null, { task: "Move totes to the cart", location: "Austin, TX", details: { [JOB_DETAIL_FIELDS[0].key]: "About 200 a day" } });
      const earlier = JSON.parse(window.localStorage.getItem(key)!);
      handOver("Move totes to the cart");
      await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Move totes to the cart"));
      expect(document.querySelector("#start-location")).toHaveValue("Austin, TX");
      const now = JSON.parse(window.localStorage.getItem(key)!);
      expect(now.requestId).toBe(earlier.requestId);
      expect(now.draft.details[JOB_DETAIL_FIELDS[0].key]).toBe("About 200 a day");
    });

    it("leaves a saved job untouched", async () => {
      const key = siteCaptureDraftKey(null, "default");
      const fresh = newSiteCaptureRecovery();
      const draft = { ...fresh.draft, task: "Move totes to the cart", location: "Austin, TX", region: "us" as const };
      const body = JSON.stringify({ requestId: fresh.requestId, retryToken: fresh.retryToken, buyerType: "site_operator",
        taskStatement: composeJobDescription(draft.task, null), siteLocation: draft.location, captureRegion: draft.region });
      const saved = { ...fresh, draft, pending: { body, endpoint: "/api/inbound-request", acknowledged: true } };
      window.localStorage.setItem(key, JSON.stringify(saved));
      durability.rows.set(key, { retired: false, value: JSON.parse(JSON.stringify(saved)) });
      handOver("Words from the home page");
      await renderReady(<SiteCaptureStart />);
      await screen.findByRole("button", { name: "Return to saved job" });
      expect(JSON.parse(window.localStorage.getItem(key)!)).toMatchObject({ requestId: fresh.requestId, pending: { body, acknowledged: true }, draft: { task: "Move totes to the cart" } });
      expect(durability.rows.get(key)!.value).toMatchObject({ requestId: fresh.requestId, pending: { body } });
      expect(window.history.state?.bpCheck).toBeUndefined();
      expect([...durability.rows.keys()]).toEqual([key]);
    });

    // The owner's first screenshot: each check used to go to its own slot, so the plain check screen kept the oldest words.
    it("shows the last thing checked when the check screen is opened plainly afterwards", async () => {
      const key = siteCaptureDraftKey(null, "default");
      for (const words of ["Fold cless asnd linens from a laundry cart.", "Pick items for each order and pack them into mailer bags."]) {
        handOver(words);
        const view = await renderReady(<SiteCaptureStart />);
        await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(words));
        await waitFor(() => expect(JSON.parse(window.localStorage.getItem(key)!).draft.task).toBe(words));
        view.unmount();
      }
      window.history.replaceState(null, "", "/post");
      await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Pick items for each order and pack them into mailer bags."));
      expect(screen.queryByText(/earlier draft|previous job/i)).toBeNull();
      expect(JSON.stringify([Object.entries(window.localStorage), [...durability.rows.entries()]])).not.toContain("Fold cless");
    });

    // Before 2026-12-17 each check had its own copy (`<key>:<id>`, the id in the tab's history as `bpCheck`).
    it("clears an old check's copy from both stores, keeps one holding a saved job, and an old tab still shows its words", async () => {
      const key = seedDraft(null, { task: "My own words for the job", location: "Austin, TX" });
      const slot = (id: string, task: string, pending = false) => {
        const fresh = newSiteCaptureRecovery();
        const draft = { ...fresh.draft, task, location: "Austin, TX", region: "us" as const };
        const body = JSON.stringify({ requestId: fresh.requestId, retryToken: fresh.retryToken, buyerType: "site_operator",
          taskStatement: composeJobDescription(task, null), siteLocation: draft.location, captureRegion: draft.region });
        const value = { ...fresh, draft, pending: pending ? { body, endpoint: "/api/inbound-request", acknowledged: true } : null };
        window.localStorage.setItem(`${key}:${id}`, JSON.stringify(value));
        durability.rows.set(`${key}:${id}`, { retired: false, value: JSON.parse(JSON.stringify(value)) });
        return value;
      };
      const oldId = "11111111-1111-4111-8111-111111111111", postedId = "22222222-2222-4222-8222-222222222222";
      slot(oldId, "Words of an old check, edited");
      const posted = slot(postedId, "A job posted from an old check", true);
      const view = await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("My own words for the job"));
      await waitFor(() => expect(window.localStorage.getItem(`${key}:${oldId}`)).toBeNull());
      expect(durability.rows.get(`${key}:${oldId}`)).toEqual({ value: null, retired: true });
      expect(JSON.parse(window.localStorage.getItem(`${key}:${postedId}`)!).requestId).toBe(posted.requestId);
      expect(durability.rows.get(`${key}:${postedId}`)!.value.requestId).toBe(posted.requestId);
      view.unmount();

      // A tab left open on an old check, reloaded: its words become the one draft, and the old copy goes.
      const tabId = "33333333-3333-4333-8333-333333333333";
      const tab = slot(tabId, "Words of the open tab, edited");
      window.history.replaceState({ bpJob: "Words of the open tab", bpCheck: tabId, bpExploring: true }, "", "/post");
      await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Words of the open tab, edited"));
      await waitFor(() => expect(JSON.parse(window.localStorage.getItem(key)!)).toMatchObject({ requestId: tab.requestId, draft: { task: "Words of the open tab, edited" } }));
      expect(window.localStorage.getItem(`${key}:${tabId}`)).toBeNull();
      expect(durability.rows.get(`${key}:${tabId}`)).toEqual({ value: null, retired: true });
      expect(window.history.state?.bpCheck).toBeUndefined();
      expect(JSON.stringify([Object.entries(window.localStorage), [...durability.rows.entries()]])).not.toContain("My own words");
    });

    it("ignores an empty, spaces-only, over-long or non-text hand-over", async () => {
      for (const value of ["", "   ", "x".repeat(JOB_DESCRIPTION_MAX_LENGTH + 1), 42, null]) {
        handOver(value);
        expect(jobFromHandoff()).toBeNull();
      }
      handOver("  Wrap pallets in film  ");
      expect(jobFromHandoff()).toBe("Wrap pallets in film");
    });
  });

  it("keeps a saved draft, never the link's words over it", async () => {
    seedDraft(null, { task: "My own words for the job", location: "Austin, TX" });
    openLink("?job=Words+from+the+link");
    await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("My own words for the job"));
    expect(screen.queryByText(JOB_FROM_LINK_LINE)).toBeNull();
  });

  it("keeps what was typed before the saved copy was checked", async () => {
    openLink("?job=Words+from+the+link");
    account.loading = true;
    const view = await renderReady(<SiteCaptureStart />);
    describeTask("Sort returned parcels onto the shelf");
    account.loading = false;
    await act(async () => { view.rerender(<SiteCaptureStart />); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Post my job" })).toBeEnabled());
    expect(document.querySelector("#start-task")).toHaveValue("Sort returned parcels onto the shelf");
    expect(screen.queryByText(JOB_FROM_LINK_LINE)).toBeNull();
  });

  it("stops saying so once another tab's draft takes the box", async () => {
    openLink("?job=Words+from+the+link");
    await renderReady(<SiteCaptureStart />);
    await screen.findByText(JOB_FROM_LINK_LINE);
    // Another tab of this browser starts a different draft: this form takes it up (the `storage` event).
    const key = seedDraft(null, { task: "Typed in the other tab" });
    await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key })); });
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Typed in the other tab"));
    expect(screen.queryByText(JOB_FROM_LINK_LINE)).toBeNull();
  });

  // The first example taken is saved as this browser's draft, like typed words; it must not block the next example link.
  describe("an example link over a saved draft", () => {
    const pack = JOB_EXAMPLES.find(example => example.key === "pack")!;
    const portion = JOB_EXAMPLES.find(example => example.key === "portion")!;
    const portionLink = () => openLink(`?${new URLSearchParams({ job: portion.starter, example: portion.key })}`);
    const savedDraft = () => JSON.parse(window.localStorage.getItem(siteCaptureDraftKey(null, "default"))!).draft;

    it("keeps the kind the site chose even if the starter words are unchanged", async () => {
      seedDraft(null, { task: pack.starter, example: "pack", kind: "sorting", kindByHand: true });
      portionLink();
      await renderReady(<SiteCaptureStart />);
      // Offered above the box, never put in without a press (no slot of its own since 2026-12-17, "Remove the link").
      await screen.findByRole("button", { name: "Use this example" });
      expect(document.querySelector("#start-task")).toHaveValue(pack.starter);
      expect(savedDraft()).toMatchObject({ task: pack.starter, kind: "sorting", kindByHand: true });
      expect(window.history.state?.bpCheck).toBeUndefined();
    });

    it("replaces a draft that holds an example's untouched starter, keeping place and email", async () => {
      seedDraft(null, { task: pack.starter, location: "Austin, TX", email: "keep@example.test", example: "pack", kind: "pick_place" });
      portionLink();
      await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(portion.starter));
      expect(document.querySelector("#start-location")).toHaveValue("Austin, TX");
      expect(document.querySelector("#start-email")).toHaveValue("keep@example.test");
      expect(screen.queryByRole("button", { name: "Use this example" })).toBeNull();
      await waitFor(() => expect(savedDraft()).toMatchObject({ task: portion.starter, example: "portion", kind: EXAMPLE_KIND.portion, location: "Austin, TX", email: "keep@example.test" }));
      expect(document.querySelector("#start-details-kind")).toHaveTextContent(jobKindLabel(EXAMPLE_KIND.portion));
    });

    // 2026-12-17: the home page hands over an example with what its site wants to improve; untouched, a link replaces it
    // as it replaces a starter. One word of the visitor's own makes it theirs, and the link is offered beside it instead.
    it("replaces a draft that holds an example's untouched fuller text, and keeps one with a word of the visitor's own", async () => {
      seedDraft(null, { task: fullerTypedExample(pack.starter), location: "Austin, TX", email: "keep@example.test" });
      portionLink();
      await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(portion.starter));
      expect(document.querySelector("#start-email")).toHaveValue("keep@example.test");
      await waitFor(() => expect(savedDraft()).toMatchObject({ task: portion.starter, example: "portion", email: "keep@example.test" }));
      cleanup();
      const own = `${fullerTypedExample(pack.starter)} Daily.`;
      seedDraft(null, { task: own, location: "Austin, TX", email: "keep@example.test" });
      portionLink();
      await renderReady(<SiteCaptureStart />);
      await screen.findByRole("button", { name: "Use this example" });
      expect(document.querySelector("#start-task")).toHaveValue(own);
      expect(document.querySelector("#start-email")).toHaveValue("keep@example.test");
      expect(savedDraft()).toMatchObject({ task: own, email: "keep@example.test" });
    });

    it("fills an empty draft", async () => {
      portionLink();
      await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(portion.starter));
      await waitFor(() => expect(savedDraft()).toMatchObject({ task: portion.starter, example: "portion", kind: EXAMPLE_KIND.portion }));
    });

    it("offers a new example over the visitor's own words, replacing nothing until it is pressed", async () => {
      const previous = { task: "Load boxes onto our own cart", location: "Austin, TX", email: "keep@example.test" };
      const key = seedDraft(null, previous);
      portionLink();
      await renderReady(<SiteCaptureStart />);
      const offer = await screen.findByRole("button", { name: "Use this example" });
      expect(document.querySelector("#start-task")).toHaveValue(previous.task);
      expect(savedDraft()).toMatchObject(previous);
      expect(durability.rows.get(key)!.value.draft).toMatchObject(previous);
      expect(Object.keys(window.localStorage).filter(name => name.startsWith(`${key}:`))).toEqual([]);
      expect(window.history.state?.bpCheck).toBeUndefined();
      // The press puts the example in; the place and email stay as typed.
      fireEvent.click(offer);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(portion.starter));
      expect(document.querySelector("#start-location")).toHaveValue("Austin, TX");
      await waitFor(() => expect(savedDraft()).toMatchObject({ task: portion.starter, example: "portion", location: "Austin, TX", email: "keep@example.test" }));
    });

    it("keeps a starter that has details typed under it", async () => {
      seedDraft(null, { task: pack.starter, example: "pack", kind: "pick_place", details: { [JOB_DETAIL_FIELDS[0].key]: "About 200 a day" } });
      portionLink();
      await renderReady(<SiteCaptureStart />);
      await screen.findByRole("button", { name: "Use this example" });
      expect(document.querySelector("#start-task")).toHaveValue(pack.starter);
      expect(savedDraft().details[JOB_DETAIL_FIELDS[0].key]).toBe("About 200 a day");
    });

    it("treats a link with words and no example key the same way", async () => {
      seedDraft(null, { task: pack.starter, location: "Austin, TX", example: "pack", kind: "pick_place" });
      openLink("?job=Wrap+pallets+in+film");
      await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Wrap pallets in film"));
      expect(document.querySelector("#start-location")).toHaveValue("Austin, TX");
      cleanup();
      seedDraft(null, { task: "Load boxes onto our own cart", location: "Austin, TX", email: "keep@example.test" });
      openLink("?job=Wrap+pallets+in+film");
      await renderReady(<SiteCaptureStart />);
      await screen.findByRole("button", { name: "Use these words" });
      expect(document.querySelector("#start-task")).toHaveValue("Load boxes onto our own cart");
      expect(document.querySelector("#start-email")).toHaveValue("keep@example.test");
      expect(savedDraft()).toMatchObject({ task: "Load boxes onto our own cart", email: "keep@example.test" });
    });
  });

  it("opens an empty box, with no line, when the link carries no words", async () => {
    openLink("?job=%20%20");
    await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Post my job" })).toBeEnabled());
    expect(document.querySelector("#start-task")).toHaveValue("");
    expect(screen.queryByText(JOB_FROM_LINK_LINE)).toBeNull();
  });
});

// Owner, 2026-12-17 (the same three questions, then "Build all three"): a draft this visit did not bring says it was
// written here earlier and is kept only in this browser, with "Start over", which clears it from both of this browser's
// stores, so a reload does not bring it back.
describe("a draft written here earlier", () => {
  const line = () => screen.queryByText(RESTORED_DRAFT_LINE);
  const startOver = () => screen.getByRole("button", { name: RESTORED_DRAFT_START_OVER });
  /** Every field of the form, as a browser shows it: by id, its value (and whether it is ticked). */
  const fields = () => Array.from(document.querySelectorAll<HTMLInputElement>("form input, form textarea, form select"))
    .map(field => [field.id || field.name, field.value, field.type === "checkbox" || field.type === "radio" ? field.checked : null]);
  const stored = () => JSON.stringify([Object.entries(window.localStorage), [...durability.rows.entries()]]);
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("is said with the words, and Start over leaves the form as a fresh browser sees it, cleared from both stores", async () => {
    // What a browser with nothing saved shows.
    const fresh = await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Post my job" })).toBeEnabled());
    expect(line()).toBeNull();
    const freshFields = fields();
    fresh.unmount();
    window.localStorage.clear(); window.sessionStorage.clear(); durability.rows.clear();

    const key = seedDraft(null, { task: "Fold cless asnd linens from a laundry cart and stack them by size.", location: "Austin, TX",
      email: "earlier@example.test", kind: "sorting", kindByHand: true, details: { [JOB_DETAIL_FIELDS[0].key]: "About 200 a day" }, startDate: "2027-01-04" });
    const earlier = JSON.parse(window.localStorage.getItem(key)!);
    writeDescribedJob({ draftId: earlier.requestId, kind: "sorting", numbers: { people: 3, weekHours: 60, payAnHour: 31, perHour: 90 },
      touched: { people: true, weekHours: true, payAnHour: true, perHour: true }, atIso: new Date().toISOString() });
    const view = await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Fold cless asnd linens from a laundry cart and stack them by size."));
    expect(line()).toBeInTheDocument();
    // Above the description box.
    expect(line()!.compareDocumentPosition(document.querySelector("#start-task")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(stored()).toContain("Fold cless");

    fireEvent.click(startOver());
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(""));
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveFocus());
    expect(line()).toBeNull();
    expect(screen.queryByRole("button", { name: RESTORED_DRAFT_START_OVER })).toBeNull();
    // The example chips of an empty box, no details, no kind, the example numbers.
    expect(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).toBeInTheDocument();
    expect(fields()).toEqual(freshFields);
    expect(screen.queryByText(/We read this as/)).toBeNull();
    // Gone from this browser's copy and its durable mirror, and the estimate's numbers with them.
    await waitFor(() => expect(stored()).not.toMatch(/Fold cless|About 200|earlier@example|Austin|2027-01-04/));
    const now = JSON.parse(window.localStorage.getItem(key)!);
    expect(now.requestId).not.toBe(earlier.requestId);
    expect(now.draft).toMatchObject({ task: "", location: "", email: "" });
    expect(durability.rows.get(key)!.value).toMatchObject({ requestId: now.requestId, draft: { task: "", location: "", email: "" } });
    expect(window.localStorage.getItem(DESCRIBED_JOB_KEY) ?? "").not.toContain(earlier.requestId);
    expect(fetchMock).not.toHaveBeenCalled();

    // A reload brings nothing back, and says nothing.
    view.unmount();
    await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Post my job" })).toBeEnabled());
    expect(document.querySelector("#start-task")).toHaveValue("");
    expect(line()).toBeNull();
    expect(fields()).toEqual(freshFields);
  });

  it("goes once anything in the form is edited, and the words stay", async () => {
    for (const edit of [
      () => describeTask("Move totes to the cart, daily"),
      () => fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Dallas" } }),
    ]) {
      seedDraft(null, { task: "Move totes to the cart", location: "Austin, TX" });
      const view = await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(line()).toBeInTheDocument());
      edit();
      expect(line()).toBeNull();
      expect((document.querySelector("#start-task") as HTMLTextAreaElement).value).toMatch(/^Move totes to the cart/);
      view.unmount();
      window.localStorage.clear(); durability.rows.clear();
    }
  });

  it("is said for details alone, but not for a place and an email alone, nor in a fresh browser", async () => {
    seedDraft(null, { task: "", details: { [JOB_DETAIL_FIELDS[0].key]: "About 200 a day" } });
    let view = await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(line()).toBeInTheDocument());
    view.unmount();
    window.localStorage.clear(); durability.rows.clear();
    seedDraft(null, { task: "", location: "Austin, TX", email: "kept@example.test" });
    view = await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(document.querySelector("#start-location")).toHaveValue("Austin, TX"));
    expect(line()).toBeNull();
    view.unmount();
    window.localStorage.clear(); durability.rows.clear();
    await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Post my job" })).toBeEnabled());
    expect(line()).toBeNull();
  });

  it("is not said for words this visit brought: the home page's, a link's, an example link's, or with a saved job", async () => {
    const visits: Array<[string, () => void, () => Promise<unknown>]> = [
      ["home words over a draft", () => window.history.replaceState({ bpJob: "Words from the home page" }, "", "/post"),
        () => waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Words from the home page"))],
      ["a link's words over a draft", () => window.history.replaceState(null, "", "/post?job=Words+from+the+link"),
        () => screen.findByRole("button", { name: "Use these words" })],
      ["an example link over a draft", () => window.history.replaceState(null, "", "/post?job=x&example=portion"),
        () => screen.findByRole("button", { name: "Use this example" })],
      ["the same words handed over again", () => window.history.replaceState({ bpJob: "Move totes to the cart" }, "", "/post"),
        () => waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Move totes to the cart"))],
    ];
    for (const [name, open, settled] of visits) {
      seedDraft(null, { task: "Move totes to the cart", location: "Austin, TX" });
      open();
      const view = await renderReady(<SiteCaptureStart />);
      await settled();
      expect(line(), name).toBeNull();
      view.unmount();
      window.localStorage.clear(); window.sessionStorage.clear(); durability.rows.clear();
      window.history.replaceState(null, "", "/");
    }
    // A saved job has its own buttons.
    const key = siteCaptureDraftKey(null, "default");
    const fresh = newSiteCaptureRecovery();
    const draft = { ...fresh.draft, task: "Move totes to the cart", location: "Austin, TX", region: "us" as const };
    const body = JSON.stringify({ requestId: fresh.requestId, retryToken: fresh.retryToken, buyerType: "site_operator",
      taskStatement: composeJobDescription(draft.task, null), siteLocation: draft.location, captureRegion: draft.region });
    const saved = { ...fresh, draft, pending: { body, endpoint: "/api/inbound-request", acknowledged: true } };
    window.localStorage.setItem(key, JSON.stringify(saved));
    durability.rows.set(key, { retired: false, value: JSON.parse(JSON.stringify(saved)) });
    await renderReady(<SiteCaptureStart />);
    await screen.findByRole("button", { name: "Return to saved job" });
    expect(line()).toBeNull();
    expect(screen.queryByRole("button", { name: RESTORED_DRAFT_START_OVER })).toBeNull();
  });

  it("keeps the words, and says nothing false, when this browser cannot save the reset", async () => {
    const key = seedDraft(null, { task: "Move totes to the cart", location: "Austin, TX" });
    await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(line()).toBeInTheDocument());
    vi.stubGlobal("navigator", { userAgent: navigator.userAgent, locks: { request: async () => { throw new Error("blocked"); } } });
    fireEvent.click(startOver());
    await screen.findByText(/This browser can't save your progress\./);
    expect(document.querySelector("#start-task")).toHaveValue("Move totes to the cart");
    expect(JSON.parse(window.localStorage.getItem(key)!).draft.task).toBe("Move totes to the cart");
    // "It is saved only in this browser" may no longer hold: the line goes, and the browser's own line says what is true.
    expect(line()).toBeNull();
  });
});

// A job this browser saved before is offered as always, never sent again under another identity; what was typed before
// it was found is kept for "Start a new job".
it("offers a saved job found after typing began, and starts the new job from what was typed", async () => {
  signedIn({ workspaceType: "site_operator" }, [{ ok: true, body: { captureUrl: "/capture-upload/saved-fixture" } }]);
  const first = await renderReady(<SiteCaptureStart />);
  await fillAndSubmit();
  await screen.findByRole("heading", { name: "Your job is saved." });
  first.unmount();
  account.loading = true;
  const view = await renderReady(<SiteCaptureStart />);
  describeTask("A second job typed before the check");
  account.loading = false;
  await act(async () => { view.rerender(<SiteCaptureStart />); });
  await screen.findByRole("button", { name: "Return to saved job" });
  expect(screen.queryByText(/was not sent/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Start a new job ›" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Return to saved job" })).toBeNull());
  expect(document.querySelector("#start-task")).toHaveValue("A second job typed before the check");
  expect(document.querySelector("#start-task")).toBeEnabled();
  expect(postsTo("/api/workspace/capture-start")).toHaveLength(1);
});


it("keeps a picked place's country across reload, and drops it once the address is edited", async () => {
  const first = await renderReady(<SiteCaptureStart />);
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin TX" } });
  await pickPlace("us");
  first.unmount();
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
    ? { ok: true, status: 201, json: async () => ({ captureUrl: null }) } : photon([]));
  const second = await renderReady(<SiteCaptureStart />);
  expect(region()).toBeNull();
  describeTask("Pack cartons");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  // Restored unedited, the place keeps its country: the press sends it without asking anything.
  fireEvent.submit(screen.getByRole("form"));
  await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
  expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body)).toMatchObject({ siteLocation: "Austin TX", captureRegion: "us",
    siteLocationMetadata: { source: "photon", country: "US" } });
  second.unmount();
  localStorage.clear(); durability.rows.clear();
  await renderReady(<SiteCaptureStart />);
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Berlin, Germany" } });
  // Editing the address drops it: nothing is read from the typed text, and nothing is held.
  expect(region()).toBeNull();
  expect(screen.queryByText(nonUsNotice)).toBeNull();
  const key = siteCaptureDraftKey(null, "default");
  await waitFor(() => expect(durability.rows.get(key)?.value.draft).toMatchObject({ location: "Berlin, Germany", region: "" }));
});

it("never keeps a country a restored draft did not choose in the select (an older draft may hold a guess)", async () => {
  const key = siteCaptureDraftKey(null, "default");
  const first = await renderReady(<SiteCaptureStart />);
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Perth, WA" } });
  await waitFor(() => expect(durability.rows.get(key)?.value.draft).toMatchObject({ location: "Perth, WA" }));
  first.unmount();
  // An older version saved a country guessed from the text.
  const stored = durability.rows.get(key)!.value;
  durability.rows.set(key, { ...durability.rows.get(key)!, value: { ...stored, draft: { ...stored.draft, region: "us", regionManuallySet: false } } });
  localStorage.setItem(key, JSON.stringify({ ...stored, draft: { ...stored.draft, region: "us", regionManuallySet: false } }));
  await renderReady(<SiteCaptureStart />);
  expect(region()).toBeNull();
  // The guess is not used: the restored text is looked up again on the press, and chosen from the list.
  describeTask("Pack cartons");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  answerPlaces([{ name: "Perth", type: "city", state: "Western Australia", countrycode: "AU" }]);
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByText(PLACE_CHOOSE_FROM_LIST);
  expect(postsTo("/api/inbound-request")).toHaveLength(0);
});


it("restores all anonymous required fields before the first create attempt", async () => {
  const first = await renderReady(<SiteCaptureStart />);
  for (const [id, value] of [["start-task", "Move sealed cartons"], ["start-location", "Austin TX"], ["start-email", "qa@example.invalid"]]) {
    fireEvent.change(document.querySelector(`#${id}`)!, { target: { value } });
  }
  first.unmount();
  await renderReady(<SiteCaptureStart />);
  for (const [id, value] of [["start-task", "Move sealed cartons"], ["start-location", "Austin TX"], ["start-email", "qa@example.invalid"]]) {
    expect(document.querySelector<HTMLInputElement>(`#${id}`)!.value).toBe(value);
  }
});

it("asks no frequency or buying-stage question and submits without either", async () => {
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true,
    json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/buying-context.signed" } : { features: [] } }));
  await renderReady(<SiteCaptureStart />);
  for (const [id, value] of [["start-task", "Move sealed cartons"], ["start-location", "Austin TX"],
    ["start-email", "qa@example.invalid"]]) {
    fireEvent.change(document.querySelector(`#${id}`)!, { target: { value } });
  }
  await pickPlace("us");
  expect(document.querySelector("#start-frequency")).toBeNull();
  expect(document.querySelector("#start-readiness")).toBeNull();
  expect(document.querySelector('[name*="Budget"]')).toBeNull();
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  const body = JSON.parse(postsTo("/api/inbound-request")[0][1].body);
  expect(body).toMatchObject({ siteTaskSpec: {}, descriptionOnly: true });
  expect(body.siteTaskSpec).not.toHaveProperty("jobFrequency");
  expect(body.siteTaskSpec).not.toHaveProperty("purchaseReadiness");
  expect(upload.send).not.toHaveBeenCalled();
});

it("A-R-033 v2 a pre-mounted tab replays the same uncertain request despite edited answers", async () => {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.startsWith("/api/self-capture")) return { ok: true, json: async () => ({ captureReceived: false }) };
    return postsTo("/api/inbound-request").length === 1
      ? { ok: false, status: 503, json: async () => ({ message: "Uncertain save" }) }
      : { ok: true, status: 201, json: async () => ({ captureUrl: "/capture-upload/tok.signed" }) };
  });
  const first = await renderReady(<SiteCaptureStart />);
  for (const [id, value] of [["start-task", "Original task"], ["start-location", "Austin TX"], ["start-email", "qa@example.invalid"]]) {
    fireEvent.change(first.container.querySelector(`#${id}`)!, { target: { value } });
  }
  await pickPlace("us", first.container);
  const second = await renderReady(<SiteCaptureStart />);
  fireEvent.change(second.container.querySelector("#start-task")!, { target: { value: "Other task in stale tab" } });
  fireEvent.submit(first.container.querySelector("form")!);
  await screen.findByText("Uncertain save");
  fireEvent.change(second.container.querySelector("#start-email")!, { target: { value: "another-edit@example.invalid" } });
  fireEvent.submit(second.container.querySelector("form")!);
  await screen.findByRole("heading", { name: "Your job is saved." });
  const posts = postsTo("/api/inbound-request");
  expect(posts).toHaveLength(2);
  expect(posts[1][1].body).toBe(posts[0][1].body);
});
it("RETURN-PERSISTED-RELOAD-001 keeps restored fields in both stores before submitting the same intake", async () => {
  fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ok: true, status: 201,
    json: async () => init?.method === "POST" ? {captureUrl: "/capture-upload/fixture.signed"} : {features: []}}));
  const first = await renderReady(<SiteCaptureStart />);
  for (const [id, value] of [["start-task", "Restored task"], ["start-location", "Austin TX"],
    ["start-email", "fixture@example.invalid"]]) {
    fireEvent.change(document.querySelector(`#${id}`)!, {target: {value}});
  }
  await pickPlace("us");
  await act(async () => {});
  const key = "bp-site-capture:v1:anonymous:default";
  const previous = JSON.parse(localStorage.getItem(key)!);
  expect(previous.draft.task).toBe("Restored task");
  first.unmount(); await renderReady(<SiteCaptureStart />);
  expect(document.querySelector("#start-task")).toHaveValue("Restored task");
  const restored = JSON.parse(localStorage.getItem(key)!);
  expect(restored.draft).toEqual(previous.draft);
  expect(durability.rows.get(key)?.value?.draft).toEqual(previous.draft);
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", {name: "Your job is saved."});
  expect(postsTo("/api/inbound-request")).toHaveLength(1);
  expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body)).toMatchObject({requestId: previous.requestId,
    retryToken: previous.retryToken, taskStatement: "Restored task"});
});

// Stress test 2026-11-29 (lane J, J-10): a site outside the United States is saved and never listed. Its saved screen
// said "We can only take videos from sites in the United States for now. Nothing has been shared." and "Please don't send
// a video yet: we would have to delete it unwatched.", naming only the video. It now says once that deployment companies
// can't see its job, and why, and says nothing of a video.
it("tells a site outside the US once that companies can't see its saved job, and why, with no video line", async () => {
  fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => init?.method === "POST"
    ? { ok: true, status: 201, json: async () => ({ captureUrl: null, claimUrl: "/claim/job.signed" }) } : photon([]));
  await renderReady(<SiteCaptureStart />);
  describeTask("Move totes from the shelf to the packing table");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Berlin, Germany" } });
  await pickPlace("non_us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(screen.getAllByText("Deployment companies can't see your job: for now we list only jobs from sites in the United States.")).toHaveLength(1);
  expect(document.body.textContent).not.toMatch(/video|Nothing has been shared/i);
});

// Sharing is the service (owner, 2026-11-12): no share box. A site in the United States posts under description
// authority v7 (owner, 2026-11-29), which shares the described job; one outside it saves under v3; never a card grant.
it("submits under v7 in the United States and v9 outside it, with no share box and no card grant", async () => {
  fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => init?.method === "POST"
    ? { ok: true, status: 201, json: async () => ({ captureUrl: "/capture-upload/tok.signed" }) }
    : String(url).includes("/status") ? { ok: true, json: async () => ({ captureReceived: false, uploadState: "not_received" }) } : photon([]));
  const first = await renderReady(<SiteCaptureStart />);
  const task = "Acme at 123 High Street slides dishwasher racks";
  describeTask(task);
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  openDetails();
  expect(screen.queryByRole("checkbox", { name: SHARE_LABEL })).toBeNull();
  expect(document.querySelector("[data-consent-line]")).toHaveTextContent(SITE_START_CONSENT_DESCRIBED_V11);
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByRole("heading", { name: "Your job is saved." });
  const posted = JSON.parse(postsTo("/api/inbound-request")[0][1].body);
  expect(posted).toMatchObject({ descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-12-15.v11" }, consentAttestation: null });
  expect(posted).not.toHaveProperty("publicTaskListing");
  first.unmount();
  localStorage.clear(); durability.rows.clear();
  window.history.replaceState(null, "", window.location.pathname);

  await renderReady(<SiteCaptureStart />);
  describeTask(task);
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Berlin, Germany" } });
  await pickPlace("non_us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  expect(document.querySelector("[data-consent-line]")!.textContent).toBe(SITE_START_CONSENT_SAVED_V9);
  fireEvent.submit(screen.getByRole("form"));
  await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(2));
  const saved = JSON.parse(postsTo("/api/inbound-request")[1][1].body);
  expect(saved).toMatchObject({ descriptionOnly: true, captureRegion: "non_us", descriptionAuthority: { granted: true, statementVersion: "2026-11-30.v9" },
    consentAttestation: null, taskConfirmation: { granted: true, statementVersion: "2026-11-30.v9" } });
  expect(saved).not.toHaveProperty("publicTaskListing");
});

it("offers account setup only after the site and job have been saved", async () => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ captureUrl: "/capture-upload/job.saved", claimUrl: "/claim/job.signed" }) });
  await renderReady(<SiteCaptureStart />);
  expect(screen.queryByRole("link", { name: "Save to my account ›" })).not.toBeInTheDocument();
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.com" } }); await fillAndSubmit();
  // The private link already supports this job; an account stays one optional, quiet link.
  const optional = await screen.findByRole("link", { name: "Save to my account ›" });
  expect(optional).toHaveAttribute("href", "/claim/job.signed");
  expect(screen.getByText(/We also emailed this private link to owner@example.com/)).toBeInTheDocument();
  expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
  expect(postsTo("/api/inbound-request")).toHaveLength(1);
});

describe("guest intake without account ceremony", () => {
  const captureUrl="https://tryblueprint.io/capture-upload/tok.signed";
  const video=()=>new File(["frames"],"cycle.mov",{type:"video/quicktime"});
  function answer() { fetchMock.mockImplementation(async (url:string, init?:{method?:string})=> {
    if(init?.method==="POST") return {ok:true,status:201,json:async()=>({captureUrl,claimUrl:"/claim/job.signed"})};
    if(url.includes("/status")) return {ok:true,json:async()=>({captureReceived:false,uploadState:"not_received"})};
    return photon([]);
  }); }
  // Owner, 2026-11-29: a guest posts with a description, the place and an email; a video is added on the job page.
  async function fillGuest() {
    void video;
    fireEvent.change(document.querySelector("#start-location")!,{target:{value:"Austin, TX"}});
    await pickPlace("us");
    fireEvent.change(document.querySelector("#start-email")!,{target:{value:"Owner@Example.com"}});
    describeTask("Pack cartons");
  }
  // The place is required (owner, 2026-11-30; S-7), picked from the suggestions (owner, 2026-12-01).
  it("posts with email and a picked place, sending its city, state and country and no video", async () => {
    answer(); upload.send.mockResolvedValue({ status: "done" });
    await renderReady(<SiteCaptureStart />);
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    await pickPlace("us");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.com" } });
    describeTask("Pack cartons");
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByRole("heading", { name: "Your job is saved." });
    const [[, request]] = postsTo("/api/inbound-request");
    expect(JSON.parse(request.body).siteLocationMetadata).toEqual({ source: "photon", country: "US" });
    expect(JSON.parse(request.body)).toMatchObject({ siteName: "Austin, TX", siteLocation: "Austin, TX", captureRegion: "us",
      email: "owner@example.com", taskStatement: "Pack cartons", accountSignup: false, descriptionOnly: true, hasExistingFootage: false });
    expect(created.create).not.toHaveBeenCalled();
    expect(upload.send).not.toHaveBeenCalled();
  });
  it("keeps the outside-US recording hold once a place outside the US is picked", async () => {
    await renderReady(<SiteCaptureStart />);
    chooseUploadNow();
    await pickPlace("non_us");
    expectInferredOutsideUnitedStates();
    expect(document.querySelector("#start-footage")).toBeNull();
    expect(upload.send).not.toHaveBeenCalled();
  });
  it("posts under the signed private job link without company or password",async()=>{
    answer(); upload.send.mockResolvedValue({status:"done"}); await renderReady(<SiteCaptureStart/>);await fillGuest();
    expect(document.querySelector("#start-password")).toBeNull();
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByRole("heading",{name:"Your job is saved."});
    expect(created.create).not.toHaveBeenCalled();expect(created.verify).not.toHaveBeenCalled();
    expect(postsTo("/api/workspace/capture-start")).toHaveLength(0);
    const [[,request]]=postsTo("/api/inbound-request");
    expect(JSON.parse(request.body)).toMatchObject({email:"owner@example.com",accountSignup:false});
    expect(JSON.parse(request.body)).not.toHaveProperty("company");
    expect(upload.send).not.toHaveBeenCalled();
  });
  it("does not require an existing email account holder to leave intake to sign in",async()=>{
    answer();created.create.mockRejectedValue({code:"auth/email-already-in-use"});upload.send.mockResolvedValue({status:"done"});
    await renderReady(<SiteCaptureStart/>);await fillGuest();fireEvent.submit(screen.getByRole("form"));
    await screen.findByRole("heading",{name:"Your job is saved."});
    expect(created.create).not.toHaveBeenCalled();expect(upload.send).not.toHaveBeenCalled();
  });
  it("recovers an uncertain guest save with the same private retry authority",async()=>{
    let saves=0;fetchMock.mockImplementation(async (_url:string,init?:{method?:string})=>init?.method==="POST"
      ?{ok:++saves>1,status:saves>1?201:503,json:async()=>saves>1?{captureUrl}:{message:"Uncertain save"}}:photon([]));
    await renderReady(<SiteCaptureStart/>);await fillGuest();fireEvent.submit(screen.getByRole("form"));
    await screen.findByText("Uncertain save");fireEvent.click(screen.getByRole("button",{name:"Recover saved job"}));
    // A recovered save opens the job page as it is (no taps step: the job was posted before).
    expect(await screen.findByRole("link",{name:"Open my job"})).toHaveAttribute("href", `${captureUrl}?step=taps`);
    const posts=postsTo("/api/inbound-request");expect(posts).toHaveLength(2);expect(posts[1][1].body).toBe(posts[0][1].body);
    expect(created.create).not.toHaveBeenCalled();expect(upload.send).not.toHaveBeenCalled();
  });
});

it("keeps the form to the fields it needs, and the reply time off it", async () => {
  await renderReady(<SiteCaptureStart />);
  expect(screen.queryByText(/reply within/i)).toBeNull();
  const start = screen.getByRole("button", { name: "Post my job" });
  expect(start.nextElementSibling).toHaveTextContent(SITE_START_CONSENT_DESCRIBED_V11);
});

// The off position (set START_FORM_SHORT_CONSENT to false to return to the long form): the recorded statements are
// quoted word for word under the button, and no request carries a 2026-11-11 version.
describe("with the one-line consent switched off", () => {
  beforeEach(() => { consentSwitch.short = false; });

  it("is on in the shipped module, since the Pipeline accepts recording-rights 2026-11-11.v3 (deployed 2026-11-11)", async () => {
    const actual = await vi.importActual<typeof import("@/lib/siteStartConsent")>("@/lib/siteStartConsent");
    expect(actual.START_FORM_SHORT_CONSENT).toBe(true);
  });

  // A video is added on the job page (owner, 2026-11-29): the form has only its no-video case.
  it.each([["post my job", false]])("quotes the recorded statements under the button and records today's versions (%s)", async (_label, withVideo) => {
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: true, status: 201, json: async () => ({ captureUrl: "/capture-upload/tok.signed" }) }
      : String(url).includes("/status") ? { ok: true, json: async () => ({ captureReceived: false, uploadState: "not_received" }) } : photon([]));
    upload.send.mockResolvedValue({ status: "done" });
    await renderReady(<SiteCaptureStart />);
    if (withVideo) {
      fireEvent.click(screen.getByRole("button", { name: "I have a video ›" }));
      fireEvent.change(document.querySelector("#start-footage")!, { target: { files: [new File(["frames"], "cycle.mov", { type: "video/quicktime" })] } });
    }
    const button = screen.getByRole("button", { name: withVideo ? "Send video" : "Post my job" });
    const block = document.querySelector("[data-consent-statements]")!;
    expect(button.nextElementSibling).toContainElement(block as HTMLElement);
    expect(block).toHaveTextContent(`By pressing ${withVideo ? "Send video" : "Post my job"}, you agree to our Terms and Privacy Policy and confirm:`);
    expect(block).toHaveTextContent("“I am authorized to share this job description with Blueprint on behalf of the site.”");
    if (withVideo) {
      expect(block).toHaveTextContent(`“${RECORDING_RIGHTS_STATEMENT}”`);
      expect(block).toHaveTextContent("Only upload a video you may share. People in it must know it goes to Fullshift and to deployment companies we approve. Avoid conversations: we remove the sound.");
    } else {
      expect(block).not.toHaveTextContent(RECORDING_RIGHTS_STATEMENT);
    }
    expect(document.querySelector("[data-consent-line]")).toBeNull();
    expect(document.querySelector("details[data-agreeing]")).toBeNull();
    describeTask("Move sealed cartons to the dock");
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    await pickPlace("us");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    const body = postsTo("/api/inbound-request")[0][1].body as string;
    expect(JSON.parse(body)).toMatchObject({
      descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" },
      consentAttestation: withVideo ? { granted: true, statementVersion: "2026-11-02.v2" } : null,
    });
    // The long statement does not post the description as the job (owner, 2026-12-01): no confirmation is sent, and the
    // site confirms the brief on its job page.
    expect(JSON.parse(body)).not.toHaveProperty("taskConfirmation");
    // No request of any kind carries a 2026-11-11 statement version while the switch is off.
    for (const [, init] of fetchMock.mock.calls) expect(String(init?.body ?? "")).not.toContain("2026-11-11");
  });

  it("says the same for a site outside the US, with no recording statement", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: true, status: 201, json: async () => ({ captureUrl: null }) } : photon([]));
    await renderReady(<SiteCaptureStart />);
    describeTask("Move sealed cartons to the dock");
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Berlin, Germany" } });
    await pickPlace("non_us");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    expect(document.querySelector("[data-consent-statements]")).toHaveTextContent("By pressing Save my job, you agree to our Terms and Privacy Policy and confirm:");
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body)).toMatchObject({
      captureRegion: "non_us", descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" }, consentAttestation: null });
    for (const [, init] of fetchMock.mock.calls) expect(String(init?.body ?? "")).not.toContain("2026-11-11");
  });
});

/**
 * Where the job is, not the country (owner, 2026-11-11). Every path that knows the country keeps it, so the country
 * select does not appear: a chosen suggestion, "Use my location", and a draft restored in the same browser whose
 * address was resolved that way and has not been edited since. Typed text still never resolves one.
 */
describe("the country a place gave is kept", () => {
  // "Use my location" fills the nearest street address (owner, 2026-12-01).
  const FILLED = "4201 West Parmer Lane, Austin, Texas, United States";
  function locate(properties: Record<string, unknown> = { housenumber: "4201", street: "West Parmer Lane", city: "Austin", state: "Texas", country: "United States", countrycode: "US" }) {
    vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition: (success: PositionCallback) => success({ coords: { latitude: 30.44, longitude: -97.72 } } as GeolocationPosition) } });
    return properties;
  }
  function serve(reverse: Record<string, unknown>, posts: Array<{ status: number; body: unknown }>) {
    const queue = [...posts];
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (init?.method === "POST") { const next = queue.shift() ?? { status: 200, body: { captureUrl: null } };
        return { ok: next.status < 400, status: next.status, json: async () => next.body }; }
      return String(url).includes("/reverse") ? photon([reverse]) : photon([]);
    });
  }
  async function useMyLocation() {
    fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
    await waitFor(() => expect(document.querySelector("#start-location")).toHaveValue(FILLED));
  }

  // The owner's screenshot: "Use my location", an email the server refused, and then the country select. Submitting
  // re-read the frozen draft, and a restored draft dropped any country it had not been given in the select.
  it("keeps it after the server refuses the submission (the reproduced fault)", async () => {
    serve(locate(), [{ status: 422, body: { message: "Correct task" } }]);
    await renderReady(<SiteCaptureStart />);
    describeTask("Move sealed cartons to the dock");
    await useMyLocation();
    expectInferredUnitedStates();
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByText("Correct task");
    expect(region()).toBeNull();
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(2));
    expect(JSON.parse(postsTo("/api/inbound-request")[1][1].body)).toMatchObject({ siteLocation: FILLED, captureRegion: "us" });
    // The place's structured parts go with both sends: its city, state and country, never its street, and never the
    // position the lookup was made from.
    for (const [, init] of postsTo("/api/inbound-request")) {
      expect(JSON.parse(init.body).siteLocationMetadata).toEqual({ source: "photon", city: "Austin", state: "Texas", country: "US" });
      expect(JSON.stringify(JSON.parse(init.body).siteLocationMetadata)).not.toMatch(/Parmer|4201/);
      expect(init.body).not.toMatch(/30\.44|97\.72/);
    }
  });

  it("keeps it from \"Use my location\" across a reload while the address is unedited", async () => {
    serve(locate(), []);
    const first = await renderReady(<SiteCaptureStart />);
    await useMyLocation();
    const key = siteCaptureDraftKey(null, "default");
    await waitFor(() => expect(JSON.parse(localStorage.getItem(key)!).draft).toMatchObject({ location: FILLED, region: "us", regionFromPlace: FILLED,
      placeParts: { source: "photon", city: "Austin", state: "Texas", country: "US" } }));
    // The position is used for the lookup only: never kept in the draft.
    expect(localStorage.getItem(key)).not.toMatch(/30\.44|97\.72|"(?:latitude|longitude|lat|lng)"/);
    expect(JSON.stringify(durability.rows.get(key))).not.toMatch(/30\.44|97\.72|"(?:latitude|longitude|lat|lng)"/);
    first.unmount();
    await renderReady(<SiteCaptureStart />);
    expect(document.querySelector("#start-location")).toHaveValue(FILLED);
    expectInferredUnitedStates();
    describeTask("Move sealed cartons to the dock");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body).siteLocationMetadata)
      .toEqual({ source: "photon", city: "Austin", state: "Texas", country: "US" });
  });

  it("keeps it from a chosen suggestion across a reload, and asks once the restored address is edited", async () => {
    fetchMock.mockResolvedValue(photon([{ name: "Munich", country: "Germany", countrycode: "DE" }]));
    const first = await renderReady(<SiteCaptureStart />);
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "munich" } });
    fireEvent.click(await screen.findByText("Munich, Germany"));
    await waitFor(expectInferredOutsideUnitedStates);
    const key = siteCaptureDraftKey(null, "default");
    await waitFor(() => expect(JSON.parse(localStorage.getItem(key)!).draft).toMatchObject({ location: "Munich, Germany", region: "non_us" }));
    first.unmount();
    await renderReady(<SiteCaptureStart />);
    expectInferredOutsideUnitedStates();
    expect(region()).toBeNull();
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Munich, Germany, Bavaria" } });
    expect(region()).toBeNull();
    expect(screen.queryByText(nonUsNotice)).toBeNull();
  });

  it("does not keep it for a restored draft whose address was edited after the place was chosen", async () => {
    serve(locate(), []);
    const first = await renderReady(<SiteCaptureStart />);
    await useMyLocation();
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Perth" } });
    const key = siteCaptureDraftKey(null, "default");
    await waitFor(() => expect(JSON.parse(localStorage.getItem(key)!).draft).toMatchObject({ location: "Perth", region: "" }));
    expect(JSON.parse(localStorage.getItem(key)!).draft.placeParts).toBeUndefined();
    first.unmount();
    await renderReady(<SiteCaptureStart />);
    expect(region()).toBeNull();
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByText("Say what the robot should do.");
    expect(postsTo("/api/inbound-request")).toHaveLength(0);
    // Typed over, the picked place's country and parts are gone. No provider answers for the typed text here, and it does
    // not end as a US address does (no state, no ZIP code), so it is not posted with the old place's country: the form
    // says it could not find the address (owner, 2026-12-01 and 2026-12-02).
    describeTask("Move sealed cartons to the dock");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByText(PLACE_NOT_FOUND);
    expect(postsTo("/api/inbound-request")).toHaveLength(0);
  });

  it("does not keep a stored country whose place label no longer matches the address (a stale write)", async () => {
    const key = siteCaptureDraftKey(null, "default");
    const first = await renderReady(<SiteCaptureStart />);
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Perth, WA" } });
    await waitFor(() => expect(JSON.parse(localStorage.getItem(key)!).draft).toMatchObject({ location: "Perth, WA" }));
    first.unmount();
    const stored = JSON.parse(localStorage.getItem(key)!);
    const draft = { ...stored.draft, region: "us", regionManuallySet: false, regionFromPlace: "Perth, Western Australia, Australia" };
    localStorage.setItem(key, JSON.stringify({ ...stored, draft }));
    durability.rows.set(key, { retired: false, value: { ...stored, draft } });
    await renderReady(<SiteCaptureStart />);
    expect(region()).toBeNull();
    describeTask("Move sealed cartons to the dock");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    answerPlaces([{ name: "Perth", type: "city", state: "Western Australia", countrycode: "AU" }]);
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByText(PLACE_CHOOSE_FROM_LIST);
    expect(postsTo("/api/inbound-request")).toHaveLength(0);
  });

  it("keeps it when the location preference is cleared after the address was filled", async () => {
    serve(locate(), []);
    await renderReady(<SiteCaptureStart />);
    await useMyLocation();
    fireEvent.click(screen.getByRole("button", { name: "Clear location preference" }));
    expect(document.querySelector("#start-location")).toHaveValue(FILLED);
    expectInferredUnitedStates();
  });

  it("sends no country when \"Use my location\" finds an address the provider gives no country for", async () => {
    serve(locate({ housenumber: "4201", street: "West Parmer Lane", city: "Austin", state: "Texas", country: "United States" }), []);
    await renderReady(<SiteCaptureStart />);
    await useMyLocation();
    describeTask("Move sealed cartons to the dock");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    const sent = JSON.parse(postsTo("/api/inbound-request")[0][1].body);
    expect(sent).toMatchObject({ siteLocation: FILLED, captureRegion: "" });
    expect(sent.siteLocationMetadata).toBeUndefined();
    expect(region()).toBeNull();
  });
});

/**
 * An email we cannot send to is said plainly, under the email field, and nothing is sent (owner's screenshot,
 * 2026-11-11: "Invalid email format" above the button, then a job reference).
 */
describe("an email we cannot send to", () => {
  async function fillWith(email: string) {
    describeTask("Move sealed cartons to the dock");
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    await pickPlace("us");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: email } });
  }
  function expectUnderEmail(sentence: string) {
    const input = document.querySelector("#start-email")!;
    const error = document.querySelector("#start-email-error")!;
    expect(error).toHaveTextContent(sentence);
    expect(error).toHaveClass("bare-field-error");
    expect(error.closest(".bare-field")).toBe(input.closest(".bare-field"));
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")).toContain("start-email-error");
    expect(screen.queryByText(/include this reference/)).toBeNull();
  }

  it.each([
    ["yeet@mailinator.com", "We can't send to a temporary email address. Use one you check."],
    ["owner@example", "Check your email address."],
  ])("checks %s in the browser before anything is sent", async (email, sentence) => {
    fetchMock.mockResolvedValue(photon([]));
    await renderReady(<SiteCaptureStart />);
    await fillWith(email);
    fireEvent.submit(screen.getByRole("form"));
    expectUnderEmail(sentence);
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector("#start-email")));
    expect(fetchMock.mock.calls.filter((call) => call[1]?.method === "POST")).toHaveLength(0);
    // Correcting the address clears the sentence and sends.
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "yeeter@gmail.com" } });
    expect(document.querySelector("#start-email-error")).toBeNull();
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: true, status: 201, json: async () => ({ captureUrl: null }) } : photon([]));
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body).email).toBe("yeeter@gmail.com");
  });

  // A Gmail name of an unusual length is likely a typo, not a known one: a hint in the helper's place, and the job is
  // created all the same (owner, 2026-11-11).
  it("hints about yeet@gmail.com under the field without blocking, and creates the job", async () => {
    const HINT = "Gmail names are usually 6 to 30 characters. Check it's right; we send your job link there.";
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: true, status: 201, json: async () => ({ captureUrl: null }) } : photon([]));
    await renderReady(<SiteCaptureStart />);
    await fillWith("yeet@gmail.com");
    fireEvent.blur(document.querySelector("#start-email")!);
    const help = document.querySelector("#start-email-help")!;
    expect(help).toHaveTextContent(HINT);
    expect(help).toHaveClass("bare-helper");
    expect(help).not.toHaveClass("bare-field-error");
    expect(document.querySelector("#start-email")!.getAttribute("aria-describedby")).toContain("start-email-help");
    expect(document.querySelector("#start-email")).not.toHaveAttribute("aria-invalid");
    expect(document.querySelector("#start-email-error")).toBeNull();
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body).email).toBe("yeet@gmail.com");
  });

  it("gives no hint for a.b.c.d.e.f@gmail.com: eleven characters, counted as Google counts them", async () => {
    await renderReady(<SiteCaptureStart />);
    await fillWith("a.b.c.d.e.f@gmail.com");
    fireEvent.blur(document.querySelector("#start-email")!);
    expect(document.querySelector("#start-email-help")).toHaveTextContent("We send your private job link here.");
  });

  it("puts the server's email refusal under the field, by its reason, with no job reference", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: false, status: 400, json: async () => ({ ok: false, field: "email", code: "temporary_address", message: "Something else" }) } : photon([]));
    await renderReady(<SiteCaptureStart />);
    await fillWith("owner@example.test");
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(document.querySelector("#start-email-error")).not.toBeNull());
    expectUnderEmail("We can't send to a temporary email address. Use one you check.");
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector("#start-email")));
    expect(screen.queryByRole("button", { name: /Recover saved job/ })).toBeNull();
    // The picked place stays picked: no select, nothing to choose again.
    expect(region()).toBeNull();
    expect(screen.queryByText(PLACE_CHOOSE_FROM_LIST)).toBeNull();
    expect(document.querySelector("#start-location")).toHaveValue("Austin, TX");
  });

  it("does every check itself: no browser bubble, a missing sentence said under its field", async () => {
    await renderReady(<SiteCaptureStart />);
    expect(screen.getByRole("form")).toHaveAttribute("novalidate");
    // Type and autocomplete stay, for the phone keyboard and autofill.
    expect(document.querySelector("#start-email")).toHaveAttribute("type", "email");
    expect(document.querySelector("#start-email")).toHaveAttribute("autocomplete", "email");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    await pickPlace("us");
    fireEvent.submit(screen.getByRole("form"));
    expect(document.querySelector("#start-task-error")).toHaveTextContent("Say what the robot should do.");
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector("#start-task")));
    expect(fetchMock.mock.calls.filter((call) => call[1]?.method === "POST")).toHaveLength(0);
  });

  it("keeps the job reference for a failure the site cannot fix", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: false, status: 400, json: async () => ({ ok: false, message: "Recording permission was not confirmed, so the request cannot be accepted" }) } : photon([]));
    await renderReady(<SiteCaptureStart />);
    await fillWith("owner@example.test");
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByText(/Recording permission was not confirmed/);
    expect(screen.getByText(/If this keeps happening, email hello@tryblueprint\.io and include this reference: capture-/)).toBeInTheDocument();
    expect(document.querySelector("#start-email-error")).toBeNull();
  });
});

/** The bot trap: invisible to people in every way, still caught when a script fills it. */
describe("the bot trap", () => {
  function trap() { return document.querySelector<HTMLInputElement>('input[name="honeypot"]')!; }

  it("gives people nothing to read, copy, reach or autofill", async () => {
    await renderReady(<SiteCaptureStart />);
    const form = screen.getByRole("form");
    expect(form.textContent).not.toMatch(/Leave this field|honeypot/i);
    expect(document.querySelector('label[for="' + trap().id + '"]')).toBeNull();
    // Rendered (a script that fills every rendered input still finds it) but off-screen and clipped, out of the
    // accessibility tree, and named for nothing a browser or password manager would autofill.
    const box = trap().closest("[data-bot-trap]") as HTMLElement;
    expect(box).toHaveAttribute("aria-hidden", "true");
    expect(box.style.display).not.toBe("none");
    expect(box.style.visibility).not.toBe("hidden");
    expect(box).not.toHaveAttribute("hidden");
    expect(box.style.position).toBe("absolute");
    expect(box.style.left).toBe("-9999px");
    expect(box.textContent).toBe("");
    expect(trap()).toHaveAttribute("data-lpignore", "true");
    expect(trap()).toHaveAttribute("data-1p-ignore");
    expect(trap()).toHaveAttribute("tabindex", "-1");
    expect(trap()).toHaveAttribute("autocomplete", "off");
    expect(trap().id).not.toMatch(/web|url|site|name|mail|phone|address|company/i);
    // Named for checkers only through an attribute, never a text node, with no word autofill reads as a field it knows.
    expect(trap()).toHaveAttribute("aria-label", "Leave empty");
    expect(trap().getAttribute("aria-label")).not.toMatch(/web|url|site|name|mail|phone|address|company/i);
  });

  it("still sends a filled trap to the server, which answers a script with a fake success", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: true, status: 201, json: async () => ({ captureUrl: null }) } : photon([]));
    await renderReady(<SiteCaptureStart />);
    describeTask("Move sealed cartons to the dock");
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    await pickPlace("us");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    fireEvent.change(trap(), { target: { value: "https://spam.example" } });
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body).honeypot).toBe("https://spam.example");
  });

  // Stress test 2026-11-29 (A-16): the bot trap's pretend success (the server's 202 with no job link, nothing saved) said
  // "We'll email the link to film or upload your video". It now reads exactly as a real post with no job link (the
  // words changed in 9705f704e; this pins the trap's own answer to them).
  it("shows the trap's pretend success exactly as a real post with no job link, with nothing about a video", async () => {
    const post = async (trapValue: string) => {
      describeTask("Move sealed cartons to the dock");
      fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
      await pickPlace("us");
      fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
      if (trapValue) fireEvent.change(trap(), { target: { value: trapValue } });
      fireEvent.submit(screen.getByRole("form"));
      await screen.findByRole("heading", { name: "Your job is saved." });
      return document.body.textContent;
    };
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: true, status: 202, json: async () => ({ ok: true, requestId: "fake-id", status: "submitted" }) } : photon([]));
    const trapped = await renderReady(<SiteCaptureStart />);
    const pretend = await post("https://spam.example");
    expect(screen.getByText("We'll email your private job link to owner@example.test.")).toBeInTheDocument();
    expect(pretend).not.toMatch(/film|upload|video/i);
    trapped.unmount();
    window.localStorage.clear();
    durability.rows.clear();
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: true, status: 201, json: async () => ({ captureUrl: null }) } : photon([]));
    await renderReady(<SiteCaptureStart />);
    expect(await post("")).toBe(pretend);
  });
});

/**
 * Owner, 2026-11-30 (friction audit S-7; docs/decisions/owner-decisions.md: "a description, ... the place, an email"): the place is required. The form
 * says so under its field, in page order after the sentence, and sends nothing; the server's refusal of a job with no place
 * lands under the same field.
 */
describe("the place", () => {
  const PLACE_REQUIRED = SITE_PLACE_REQUIRED;
  function fillAllButPlace() {
    describeTask("Move sealed cartons to the dock");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  }
  function expectUnderPlace() {
    const input = document.querySelector("#start-location")!;
    const error = document.querySelector("#start-location-error")!;
    expect(error).toHaveTextContent(PLACE_REQUIRED);
    expect(error.closest(".bare-field")).toBe(input.closest(".bare-field"));
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")).toContain("start-location-error");
  }

  it("is asked for under its field before anything is sent, and the sentence comes first", async () => {
    fetchMock.mockResolvedValue(photon([]));
    await renderReady(<SiteCaptureStart />);
    fillAllButPlace();
    fireEvent.submit(screen.getByRole("form"));
    expectUnderPlace();
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector("#start-location")));
    expect(fetchMock.mock.calls.filter((call) => call[1]?.method === "POST")).toHaveLength(0);
    // Typing a place clears the sentence, and the job is sent with it.
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    expect(document.querySelector("#start-location-error")).toBeNull();
    await pickPlace("us");
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: true, status: 201, json: async () => ({ captureUrl: null }) } : photon([]));
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body)).toMatchObject({ siteLocation: "Austin, TX" });
  });

  it("with no description either, focuses the description first and says both", async () => {
    await renderReady(<SiteCaptureStart />);
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    fireEvent.submit(screen.getByRole("form"));
    expect(document.querySelector("#start-task-error")).toHaveTextContent("Say what the robot should do.");
    expectUnderPlace();
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector("#start-task")));
  });

  it("puts the server's refusal of a job with no place under the field", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: false, status: 400, json: async () => ({ ok: false, field: "siteLocation", code: "site_location_required", message: PLACE_REQUIRED }) }
      : photon([]));
    await renderReady(<SiteCaptureStart />);
    fillAllButPlace();
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    await pickPlace("us");
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(document.querySelector("#start-location-error")).not.toBeNull());
    expectUnderPlace();
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector("#start-location")));
    expect(screen.queryByText(/include this reference/)).toBeNull();
  });
});

// The posting form, shorter (first-yes design, 3 and 11): Describe the job, Site address, Your email and Post my job. Once
// the box has words, one closed section, "Add more about the job", holds the kind line, the four optional boxes and the
// dates. "Add details", the success question and the robot tiles left the form; a new job takes any robot.
describe("Add more about the job", () => {
  const more = () => screen.getByText(JOB_DETAILS_TITLE, { selector: "summary *, summary" }).closest("details")!;
  const savedDraft = () => JSON.parse(window.localStorage.getItem(siteCaptureDraftKey(null, "default"))!).draft;

  it("appears closed once the box has words, holding the kind line, the four boxes and the dates", async () => {
    await renderReady(<SiteCaptureStart />);
    expect(screen.queryByRole("group", { name: JOB_DETAILS_TITLE })).toBeNull();
    describeTask("Move boxes");
    const section = more();
    expect(section.open).toBe(false);
    expect(section.querySelector("summary")).toHaveTextContent("Add more about the job");
    for (const id of ["#start-details-kind", ...JOB_DETAIL_FIELDS.map(field => `#start-detail-${field.key}`), "#start-dates-start", "#start-dates-end"])
      expect(section.contains(document.querySelector(id)), id).toBe(true);
    expect(within(section).getByRole("button", { name: "Change" })).toBeInTheDocument();
    // Gone: "Add details", the success question and the robot tiles. "What helps" stays.
    expect(screen.queryByText("Add details")).toBeNull();
    expect(screen.queryByText("Tell companies more")).toBeNull();
    expect(document.querySelector("#start-success")).toBeNull();
    expect(screen.queryByLabelText(/What counts as success/)).toBeNull();
    expect(document.querySelector("#start-robots")).toBeNull();
    expect(document.querySelectorAll("input[type=checkbox]")).toHaveLength(0);
    expect(screen.getByText("What helps", { selector: "summary *" })).toBeInTheDocument();
    // The first screen and its one button.
    for (const id of ["#start-task", "#start-location", "#start-email"]) expect(document.querySelector(id)!.closest("details")).toBeNull();
    expect(screen.getAllByRole("button", { name: /Post my job|Save my job|Send video/ }).map(button => button.textContent)).toEqual(["Post my job"]);
    fireEvent.click(section.querySelector("summary")!);
    expect(section.open).toBe(true);
  });

  it("opens by itself when a restored draft has an answer, a date or a kind picked by hand under it", async () => {
    for (const draft of [{ details: { unusual: "a ramp" } }, { startDate: "2027-01-05" }, { endDate: "2027-02-02" },
      { kind: "transport", kindByHand: true }]) {
      seedDraft(null, { task: "Move boxes", location: "Austin, TX", ...draft });
      await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Move boxes"));
      await waitFor(() => expect(more().open, JSON.stringify(draft)).toBe(true));
      cleanup();
      window.localStorage.clear(); durability.rows.clear();
    }
    seedDraft(null, { task: "Move boxes", location: "Austin, TX" });
    await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Move boxes"));
    expect(more().open).toBe(false);
  });

  it("opens by itself when a date needs fixing, and says so under the end date", async () => {
    signedIn({ workspaceType: "site_operator" }, [{ ok: true, body: { captureUrl: "/capture-upload/tok.signed" } }]);
    await renderReady(<SiteCaptureStart />);
    await screen.findByText(/This job will be saved to your account\./);
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    await pickPlace("us");
    describeTask("Pack cartons into the shipping box");
    fireEvent.change(document.querySelector("#start-dates-start")!, { target: { value: "2027-02-02" } });
    fireEvent.change(document.querySelector("#start-dates-end")!, { target: { value: "2027-01-05" } });
    expect(more().open).toBe(false);
    fireEvent.submit(screen.getByRole("form"));
    expect(await screen.findByText("Check the dates: the end date cannot be before the start date.")).toBeVisible();
    expect(more().open).toBe(true);
    expect(postsTo("/api/workspace/capture-start")).toHaveLength(0);
  });

  it("sends no success answer and no robot kinds: a new job takes any robot", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
      json: async () => init?.method === "POST" ? { captureUrl: null } : { features: [] } }));
    await renderReady(<SiteCaptureStart />);
    describeTask("Move sealed cartons to the dock");
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "100 Congress Ave, Austin, TX" } });
    await pickPlace("us");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByRole("heading", { name: "Your job is saved." });
    const sent = JSON.parse(postsTo("/api/inbound-request")[0][1].body);
    expect(sent).not.toHaveProperty("robotKinds");
    expect(sent).not.toHaveProperty("successCriteria");
  });

  it("drops a success answer and robot kinds an older saved draft holds, quietly", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
      json: async () => init?.method === "POST" ? { captureUrl: null } : { features: [] } }));
    seedDraft(null, { task: "Stack cartons", location: "100 Congress Ave, Austin, TX", email: "owner@example.test",
      successDefinition: "Every carton upright", robotKinds: ["mobile", "quadruped"] });
    await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue("Stack cartons"));
    expect(screen.queryByText(/Every carton upright/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    // The next save keeps neither.
    describeTask("Stack sealed cartons");
    await waitFor(() => expect(savedDraft().task).toBe("Stack sealed cartons"));
    expect(savedDraft()).not.toHaveProperty("successDefinition");
    expect(savedDraft()).not.toHaveProperty("robotKinds");
    await pickPlace("us");
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByRole("heading", { name: "Your job is saved." });
    const sent = JSON.parse(postsTo("/api/inbound-request")[0][1].body);
    expect(sent).not.toHaveProperty("robotKinds");
    expect(sent).not.toHaveProperty("successCriteria");
  });
});

// The 2026-12-06 redesign: the six example jobs are offered while the box is empty, each filling it to edit; no step is
// added and nothing is posted.
describe("example jobs on the posting form", () => {
  it("offers the six examples while the box is empty, fills the box from one, then steps aside", async () => {
    await renderReady(<SiteCaptureStart />);
    const examples = screen.getByRole("group", { name: JOB_EXAMPLES_TITLE });
    expect(within(examples).getAllByRole("button").map(button => button.textContent)).toEqual(JOB_EXAMPLES.map(example => example.title));
    // A slow DOM query can outlast the pause on the posting-enabled form. Check
    // the immediate edit and the later category-only GET on a controlled clock.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(within(examples).getByRole("button", { name: "Fold towels and linens" }));
      expect(document.querySelector("#start-task")).toHaveValue(JOB_EXAMPLES[1].starter);
      expect(document.activeElement).toBe(document.querySelector("#start-task"));
      expect(screen.queryByRole("group", { name: JOB_EXAMPLES_TITLE })).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(JOB_OFFERS_PAUSE_MS - 1); });
      expect(fetchMock).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith("/api/public/job-offers?kind=laundry_folding",
        { headers: { Accept: "application/json" }, credentials: "same-origin" });
      describeTask("");
      expect(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });

  it("sets only the job sentence in the box, with that job's hints in the fields under it", async () => {
    await renderReady(<SiteCaptureStart />);
    const box = () => document.querySelector<HTMLTextAreaElement>("#start-task")!;
    // Empty box: the chips, no details.
    expect(screen.queryByRole("group", { name: JOB_DETAILS_TITLE })).toBeNull();
    fireEvent.click(within(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).getByRole("button", { name: "Fold towels and linens" }));
    await waitFor(() => expect(box()).toHaveValue(JOB_EXAMPLES[1].starter));
    expect(box().value).not.toMatch(/[\[\]\n]|What the robot handles/);
    expect([box().selectionStart, box().selectionEnd]).toEqual([box().value.length, box().value.length]);
    expect(document.activeElement).toBe(box());
    const group = screen.getByRole("group", { name: JOB_DETAILS_TITLE });
    expect(group.tagName).toBe("FIELDSET");
    jobDetailFields("laundry_folding").forEach((field, index) => {
      const input = within(group).getByLabelText(field.label) as HTMLTextAreaElement;
      expect(input.value).toBe("");
      expect(input).toHaveAttribute("placeholder", JOB_EXAMPLES[1].hints[index]);
    });
    // Posting is never blocked by empty details.
    expect(screen.getByRole("button", { name: "Post my job" })).toBeEnabled();
    // The box emptied: the group steps aside and the chips come back.
    describeTask("");
    await waitFor(() => expect(screen.queryByRole("group", { name: JOB_DETAILS_TITLE })).toBeNull());
    expect(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).toBeInTheDocument();
  });

  it("switches cleanly from one chip's example to another's: the second one's words, kind and hints", async () => {
    await renderReady(<SiteCaptureStart />);
    const chip = (name: string) => within(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).getByRole("button", { name }) ;
    fireEvent.click(chip("Pack orders"));
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(JOB_EXAMPLES[0].starter));
    describeTask("");
    await waitFor(() => expect(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).toBeInTheDocument());
    fireEvent.click(chip("Portion food into trays"));
    const portion = JOB_EXAMPLES.find(example => example.key === "portion")!;
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(portion.starter));
    expect(document.querySelector("#start-details-kind")).toHaveTextContent(jobKindLabel(EXAMPLE_KIND.portion));
    const group = screen.getByRole("group", { name: JOB_DETAILS_TITLE });
    jobDetailFields(EXAMPLE_KIND.portion).forEach((field, index) => {
      expect(within(group).getByLabelText(field.label)).toHaveAttribute("placeholder", portion.hints[index]);
    });
  });

  it("shows the generic hints when the words were typed", async () => {
    await renderReady(<SiteCaptureStart />);
    describeTask("Move boxes");
    const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
    JOB_DETAIL_FIELDS.forEach((field, index) =>
      expect(within(group).getByLabelText(field.label)).toHaveAttribute("placeholder", GENERIC_DETAIL_HINTS[index]));
  });

  it("opens with the details group and that example's hints from a ?job=...&example= link, the box holding only the words", async () => {
    window.history.replaceState(null, "", `/post?job=${encodeURIComponent(JOB_EXAMPLES[1].starter)}&example=fold`);
    try {
      await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(JOB_EXAMPLES[1].starter));
      const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
      expect(within(group).getByLabelText("What it folds")).toHaveAttribute("placeholder", JOB_EXAMPLES[1].hints[0]);
    } finally { window.history.replaceState(null, "", "/"); }
  });

  it("ignores an example key it does not know", async () => {
    window.history.replaceState(null, "", `/post?job=${encodeURIComponent("Move boxes")}&example=nope`);
    try {
      await renderReady(<SiteCaptureStart />);
      const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
      expect(within(group).getByLabelText("What the robot handles")).toHaveAttribute("placeholder", GENERIC_DETAIL_HINTS[0]);
    } finally { window.history.replaceState(null, "", "/"); }
  });

  it("puts a saved draft's details back into their fields, not the box, with its example's hints", async () => {
    seedDraft(null, { task: JOB_EXAMPLES[1].starter, location: "Austin, TX", email: "draft@example.test",
      details: { handles: "bath towels", often: "300 an hour" }, example: "fold" });
    await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(JOB_EXAMPLES[1].starter));
    const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
    await waitFor(() => expect(within(group).getByLabelText("What it folds")).toHaveValue("bath towels"));
    expect(within(group).getByLabelText("How many, and for how long")).toHaveValue("300 an hour");
    expect(within(group).getByLabelText("From where to where")).toHaveValue("");
    expect(within(group).getByLabelText("From where to where")).toHaveAttribute("placeholder", JOB_EXAMPLES[1].hints[1]);
  });

  it("shows the questions of the kind the words say, with its own hints, and says which kind in one quiet line", async () => {
    await renderReady(<SiteCaptureStart />);
    describeTask("Bring clean linens from the laundry to each floor's supply closet");
    const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
    // Read about 400 ms after the last key, by plain code.
    await waitFor(() => expect(within(group).getByLabelText("What it carries")).toBeInTheDocument());
    for (const label of ["Where it starts and where it goes", "On the way (doors, elevators, ramps, people)", "How often, and for how long"])
      expect(within(group).getByLabelText(label)).toBeInTheDocument();
    expect(within(group).getByLabelText("What it carries")).toHaveAttribute("placeholder", "e.g. carts of linens, totes up to 30 lb");
    expect(within(group).getByLabelText("On the way (doors, elevators, ramps, people)")).toHaveAttribute("placeholder", "e.g. two doors, one elevator, busy halls at shift change");
    expect(group.querySelector("#start-details-kind")).toHaveTextContent("Questions for: Moving things between placesChange");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gives each chip its kind's questions", async () => {
    await renderReady(<SiteCaptureStart />);
    fireEvent.click(within(screen.getByRole("group", { name: JOB_EXAMPLES_TITLE })).getByRole("button", { name: "Move totes" }));
    const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
    expect(within(group).getByLabelText("What it carries")).toHaveAttribute("placeholder", JOB_EXAMPLES[4].hints[0]);
    expect(group.querySelector("#start-details-kind")).toHaveTextContent("Questions for: Moving things between places");
  });

  it("stops changing the kind once an answer is typed, and once the site picks it itself, keeping every answer in its place", async () => {
    await renderReady(<SiteCaptureStart />);
    describeTask("Mop the lobby and hallway floors every night");
    const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
    await waitFor(() => expect(within(group).getByLabelText("What it cleans")).toBeInTheDocument());
    fireEvent.change(within(group).getByLabelText("What it cleans"), { target: { value: "floors" } });
    // An answer is in: new words do not change the labels under it.
    describeTask("Bring clean linens from the laundry to each floor's supply closet");
    await new Promise(resolve => setTimeout(resolve, 600));
    expect(within(group).getByLabelText("What it cleans")).toHaveValue("floors");
    // "Change" opens a select of the kinds; the pick is for good and keeps the answer in its position.
    fireEvent.click(within(group).getByRole("button", { name: "Change" }));
    const pick = within(group).getByRole("combobox", { name: "Questions for" });
    expect(within(pick).getAllByRole("option").map(option => option.textContent)).toContain("Other hands-on jobs");
    fireEvent.change(pick, { target: { value: "transport" } });
    expect(within(group).getByLabelText("What it carries")).toHaveValue("floors");
    expect(group.querySelector("#start-details-kind")).toHaveTextContent("Questions for: Moving things between places");
    describeTask("Mop the lobby and hallway floors every night");
    await new Promise(resolve => setTimeout(resolve, 600));
    expect(within(group).getByLabelText("What it carries")).toBeInTheDocument();
    // The labels of the kind in force are the ones the description carries.
    const key = siteCaptureDraftKey(null, "default");
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(key)!).draft).toMatchObject({ kind: "transport", kindByHand: true, details: { handles: "floors" } }));
  });

  it("sends the labels of the kind in force", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => ({ ok: true, status: 201,
      json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/phone.signed" } : { features: [] } }));
    await renderReady(<SiteCaptureStart />);
    describeTask("Bring clean linens from the laundry to each floor's supply closet");
    const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
    await waitFor(() => expect(within(group).getByLabelText("What it carries")).toBeInTheDocument());
    fireEvent.change(within(group).getByLabelText("On the way (doors, elevators, ramps, people)"), { target: { value: "two doors and an elevator" } });
    fireEvent.change(within(group).getByLabelText("What it carries"), { target: { value: "linen carts" } });
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    await pickPlace("us");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    fireEvent.submit(screen.getByRole("form"));
    await screen.findByRole("heading", { name: "Your job is saved." });
    expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body).taskDescription).toBe(
      "Bring clean linens from the laundry to each floor's supply closet.\n\nWhat it carries: linen carts.\n\nOn the way (doors, elevators, ramps, people): two doors and an elevator.");
  });

  it("brings back the same labels when a saved draft is restored, by hand or read", async () => {
    seedDraft(null, { task: "Pick parts out of a bin", location: "Austin, TX", email: "draft@example.test", details: { handles: "brackets" }, kind: "machine_tending", kindByHand: true });
    await renderReady(<SiteCaptureStart />);
    const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
    await waitFor(() => expect(within(group).getByLabelText("The machine and the parts")).toHaveValue("brackets"));
    expect(group.querySelector("#start-details-kind")).toHaveTextContent("Questions for: Machine tending");
    expect(jobDetailHints("machine_tending", null)[0]).toBe(within(group).getByLabelText("The machine and the parts").getAttribute("placeholder"));
  });

  it("keeps the details in the saved draft as they are typed", async () => {
    await renderReady(<SiteCaptureStart />);
    describeTask("Move boxes");
    const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
    fireEvent.change(within(group).getByLabelText("Anything unusual"), { target: { value: "a ramp" } });
    const key = siteCaptureDraftKey(null, "default");
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(key)!).draft.details).toEqual({ unusual: "a ramp" }));
    expect(JSON.parse(window.localStorage.getItem(key)!).draft.task).toBe("Move boxes");
  });

  // CI 2026-12-07: the kind read ~400 ms after the last key kept the draft through the render it was typed in, so a place
  // picked inside that wait was lost from the draft and the job no longer matched it ("can't save your job").
  it("posts when the kind is read after the place was picked: the draft keeps the picked place", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: { method?: string }) => init?.method === "POST"
      ? { ok: true, status: 201, json: async () => ({ captureUrl: "/capture-upload/fixture.synthetic" }) } : photon([]));
    await renderReady(<SiteCaptureStart />);
    describeTask("Pick up each packed carton and place it at the end of the table");
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Chicago, Illinois" } });
    await pickPlace("us");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
    await waitFor(() => expect(group.querySelector("#start-details-kind")).toHaveTextContent("Questions for: Pick and place"));
    const key = siteCaptureDraftKey(null, "default");
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(key)!).draft).toMatchObject({ region: "us", kind: "pick_and_place" }));
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    expect(screen.queryByText(/can't save your job/)).toBeNull();
  });
});

// The post page's estimate and companies (owner, 2026-12-16; the approved mockup): the kind read from the words, the
// companies for it, one picked to ask to meet, and the pay, which never leaves the browser.
describe("describe, estimate, companies", () => {
  const COMPANY_A = { slug: "c-11111111111111111111", name: "Company A", robots: ["arm"], pastWorkOfKind: 0,
    offer: { kinds: ["packing_kitting"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
      terms: { weeks: 4, sitePays: { kind: "by_robot" }, siteProvides: [], afterPilot: "subscription",
        fleet: [{ kind: "arm", rates: { hour: 18 } }], itemsPerHour: 45 } } };
  function answerOffers(companies: unknown[]) {
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => String(url).startsWith("/api/public/job-offers")
      ? { ok: true, status: 200, json: async () => ({ companies }) }
      : { ok: true, status: 201, json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/abc.signed" } : { features: [] } });
  }

  it("reads the kind, shows the estimate and the companies for it, and a pick changes the panel and the button", async () => {
    answerOffers([COMPANY_A]);
    await renderReady(<SiteCaptureStart />);
    expect(screen.getByRole("list", { name: "Step 1 of 3" })).toHaveTextContent("DescribeEstimateCompanies");
    // The side note and one plain line under the button's recorded line, which is not part of it.
    expect(screen.getAllByText(/Pay entered only in the calculator stays in this browser\./)).toHaveLength(2);
    expect(document.querySelector("[data-consent-line]")).not.toHaveTextContent("pay");
    expect(screen.getByRole("heading", { name: "Post your job" })).toBeInTheDocument();
    describeTask("Pick the items for each order and pack them into a box.");
    await waitFor(() => expect(document.querySelector("#start-kind-read")).toHaveTextContent("We read this as Packing and kitting."));
    // Owner, 2026-12-16 ("BLS pay, empty pace"): packing and kitting's pay, and no pace until one is typed.
    await waitFor(() => expect(screen.getByLabelText("Pay an hour ($)")).toHaveValue(17));
    expect(screen.getByLabelText("Orders an hour")).toHaveValue(null);
    const ask = await screen.findByRole("button", { name: "Ask to meet Company A" }, { timeout: 3000 });
    expect(fetchMock.mock.calls.some(call => call[0] === "/api/public/job-offers?kind=packing_kitting")).toBe(true);
    fireEvent.click(ask);
    expect(screen.getByRole("heading", { name: "Ask to meet Company A" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Post my job and ask to meet" })).toBeInTheDocument();
    expect(document.querySelector("[data-meet-line]")).toHaveTextContent("Company A");
    // The recorded line under the button is unchanged.
    expect(document.querySelector("[data-consent-line]")).toHaveTextContent(SITE_START_CONSENT_DESCRIBED_V11);
    fireEvent.click(screen.getByRole("button", { name: "Picked: Company A" }));
    expect(screen.getByRole("button", { name: "Post my job" })).toBeInTheDocument();
  });

  it("an untouched pay follows the kind; a pay the person changed never moves", async () => {
    answerOffers([]);
    await renderReady(<SiteCaptureStart />);
    expect(screen.getByLabelText("Pay an hour ($)")).toHaveValue(25);
    expect(screen.getByLabelText("Times an hour")).toHaveValue(null);
    describeTask("Pick the items for each order and pack them into a box.");
    await waitFor(() => expect(screen.getByLabelText("Pay an hour ($)")).toHaveValue(17));
    fireEvent.click(screen.getByRole("button", { name: /Change the kind of job/ }));
    fireEvent.change(screen.getByLabelText("We read this as"), { target: { value: "machine_tending" } });
    await waitFor(() => expect(screen.getByLabelText("Pay an hour ($)")).toHaveValue(20));
    expect(screen.getByLabelText("People on the job")).toHaveValue(1);
    expect(screen.getByText(/Example numbers\. Change them to yours\./)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Pay an hour ($)"), { target: { value: "23" } });
    fireEvent.change(screen.getByLabelText("People on the job"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /Change the kind of job/ }));
    fireEvent.change(screen.getByLabelText("We read this as"), { target: { value: "cleaning" } });
    await waitFor(() => expect(document.querySelector("#start-kind-read")).toHaveTextContent("Cleaning"));
    expect(screen.getByLabelText("Pay an hour ($)")).toHaveValue(23);
    expect(screen.getByLabelText("People on the job")).toHaveValue(2);
    expect(screen.getByLabelText("Hours a week")).toHaveValue(40);
    // Hours a week is still the example's.
    expect(screen.getByText(/Example numbers\. Change them to yours\./)).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem("fs-described-job:v1")!)).toMatchObject({ kind: "cleaning",
      numbers: { people: 2, weekHours: 40, payAnHour: 23, perHour: null } });
  });

  it("a keyboard can step through the kinds, on both lists, and lands back on Change", async () => {
    answerOffers([]);
    await renderReady(<SiteCaptureStart />);
    describeTask("Pick the items for each order and pack them into a box.");
    for (const [name, label] of [[/Change the kind of job/, "We read this as"], ["Change", "Questions for"]] as const) {
      const within_ = label === "Questions for" ? within(document.querySelector<HTMLElement>("#start-details-kind")!) : screen;
      await waitFor(() => expect(within_.getByRole("button", { name })).toBeInTheDocument());
      fireEvent.click(within_.getByRole("button", { name }));
      const list = screen.getByLabelText(label);
      // On a closed list each arrow key is a change (Windows and Linux).
      for (const value of ["machine_tending", "cleaning"]) {
        fireEvent.keyDown(list, { key: "ArrowDown" });
        fireEvent.change(list, { target: { value } });
        expect(screen.getByLabelText(label)).toBe(list);
      }
      fireEvent.keyDown(list, { key: label === "Questions for" ? "Escape" : "Enter" });
      expect(screen.queryByLabelText(label)).toBeNull();
      expect(document.activeElement).toHaveTextContent("Change");
    }
  });

  it("never sends the pay, and keeps the pick in this tab for the job page", async () => {
    answerOffers([COMPANY_A]);
    await renderReady(<SiteCaptureStart />);
    describeTask("Pick the items for each order and pack them into a box.");
    fireEvent.click(await screen.findByRole("button", { name: "Ask to meet Company A" }, { timeout: 3000 }));
    fireEvent.change(screen.getByLabelText("Pay an hour ($)"), { target: { value: "31.5" } });
    fireEvent.change(screen.getByLabelText("People on the job"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Orders an hour"), { target: { value: "120" } });
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    await pickPlace("us");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    const body = postsTo("/api/inbound-request")[0][1].body as string;
    expect(body).not.toMatch(/payAnHour|31\.5|24\.75/);
    // Only the numbers the person changed go with the job (hours a week stayed the example's).
    expect(JSON.parse(body).jobNumbers).toEqual({ people: 3, perHour: 120 });
    await waitFor(() => expect(JSON.parse(window.sessionStorage.getItem("fs-picked-company:v1") ?? "null"))
      .toMatchObject({ slug: COMPANY_A.slug, name: "Company A", requestId: JSON.parse(body).requestId,
        // The version of the sentence shown beside the button, so the job page records only that one.
        statementVersion: "introduction-request-2026-11-24" }));
    // The pay stays in this browser only.
    expect(JSON.parse(window.localStorage.getItem("fs-described-job:v1")!).numbers.payAnHour).toBe(31.5);
  });
});

// Owner, 2026-12-16 ("Add all four"): people, hours a week and the pace read from the job's own words fill the boxes.
describe("the estimate's numbers read from the words", () => {
  function answerNoOffers() {
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => String(url).startsWith("/api/public/job-offers")
      ? { ok: true, status: 200, json: async () => ({ companies: [] }) }
      : { ok: true, status: 201, json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/abc.signed" } : { features: [] } });
  }
  const SENTENCE = "2 people pack about 200 orders an hour, 80 hours a week.";

  it("typing the sentence fills the boxes, and they are the person's own", async () => {
    answerNoOffers();
    await renderReady(<SiteCaptureStart />);
    describeTask(SENTENCE);
    await waitFor(() => expect(screen.getByLabelText("People on the job")).toHaveValue(2));
    expect(screen.getByLabelText("Hours a week")).toHaveValue(80);
    await waitFor(() => expect(screen.getByLabelText("Orders an hour")).toHaveValue(200));
    // The pay is never read; it is the kind's example, so the note still says so.
    expect(screen.getByLabelText("Pay an hour ($)")).toHaveValue(17);
    expect(JSON.parse(window.localStorage.getItem("fs-described-job:v1")!)).toMatchObject({
      numbers: { people: 2, weekHours: 80, perHour: 200 }, touched: { people: true, weekHours: true, perHour: true, payAnHour: false } });
    // No new sentence on the page: the boxes show the numbers.
    expect(document.body.textContent).not.toMatch(/read from your words|from your description/i);
  });

  it("reads the details typed under the box, never their hints", async () => {
    answerNoOffers();
    await renderReady(<SiteCaptureStart />);
    describeTask("Take cases off the end of the line and stack them on a pallet.");
    await waitFor(() => expect(document.querySelector("#start-kind-read")).toHaveTextContent("Palletizing"));
    openDetails();
    const group = await screen.findByRole("group", { name: JOB_DETAILS_TITLE });
    const often = within(group).getByLabelText("How many, and for how long");
    // Its hint says "about 12 cases a minute": not read.
    expect(often.getAttribute("placeholder")).toMatch(/12 cases a minute/);
    expect(screen.getByLabelText("Cases an hour")).toHaveValue(null);
    fireEvent.change(often, { target: { value: "about 12 cases a minute" } });
    await waitFor(() => expect(screen.getByLabelText("Cases an hour")).toHaveValue(720));
  });

  it("manual edits survive unrelated text changes and new explicit figures replace stale values", async () => {
    answerNoOffers();
    await renderReady(<SiteCaptureStart />);
    describeTask(SENTENCE);
    await waitFor(() => expect(screen.getByLabelText("Orders an hour")).toHaveValue(200));
    fireEvent.change(screen.getByLabelText("People on the job"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Orders an hour"), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText("Hours a week"), { target: { value: "10" } });
    describeTask("2 people pack about 250 orders an hour, 60 hours a week.");
    await waitFor(() => expect(screen.getByLabelText("Hours a week")).toHaveValue(60));
    await waitFor(() => expect(screen.getByLabelText("Orders an hour")).toHaveValue(250));
    expect(screen.getByLabelText("People on the job")).toHaveValue(5);
    describeTask("Pack orders into boxes.");
    await waitFor(() => expect(screen.getByLabelText("Orders an hour")).toHaveValue(null));
    expect(screen.getByLabelText("Hours a week")).toHaveValue(40);
    expect(screen.getByLabelText("People on the job")).toHaveValue(5);
    expect(JSON.parse(window.localStorage.getItem("fs-described-job:v1")!).touched).toEqual(
      { people: true, weekHours: false, payAnHour: false, perHour: false });
  });

  it("the posted job carries the numbers read from the words, and never the pay", async () => {
    answerNoOffers();
    await renderReady(<SiteCaptureStart />);
    describeTask(SENTENCE + " We pay $24.75 an hour.");
    await waitFor(() => expect(screen.getByLabelText("Orders an hour")).toHaveValue(200));
    fireEvent.change(screen.getByLabelText("Pay an hour ($)"), { target: { value: "31.5" } });
    fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
    await pickPlace("us");
    fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
    const body = postsTo("/api/inbound-request")[0][1].body as string;
    expect(body).not.toMatch(/payAnHour|31\.5|24\.75/);
    expect(JSON.parse(body).jobNumbers).toEqual({ people: 2, weekHours: 80, perHour: 200 });
  });

  it("a restored draft's words fill the boxes", async () => {
    answerNoOffers();
    seedDraft(null, { task: JOB_EXAMPLES[1].starter, location: "Austin, TX", email: "draft@example.test",
      details: { handles: "bath towels", often: "300 pieces an hour" }, example: "fold" });
    await renderReady(<SiteCaptureStart />);
    await waitFor(() => expect(screen.getByLabelText("Pieces an hour")).toHaveValue(300));
  });

  it("the home page's words fill the boxes", async () => {
    answerNoOffers();
    window.history.replaceState({ bpJob: SENTENCE }, "", "/post");
    try {
      await renderReady(<SiteCaptureStart />);
      await waitFor(() => expect(document.querySelector("#start-task")).toHaveValue(SENTENCE));
      await waitFor(() => expect(screen.getByLabelText("Orders an hour")).toHaveValue(200));
      expect(screen.getByLabelText("People on the job")).toHaveValue(2);
    } finally { window.history.replaceState(null, "", "/"); }
  });

  it("never reads money as the pace", async () => {
    answerNoOffers();
    await renderReady(<SiteCaptureStart />);
    describeTask("Pack orders into boxes. We pay $18 an hour, 18 dollars an hour with overtime.");
    await waitFor(() => expect(document.querySelector("#start-kind-read")).toHaveTextContent("Packing"));
    expect(screen.getByLabelText("Orders an hour")).toHaveValue(null);
    expect(screen.getByLabelText("Pay an hour ($)")).toHaveValue(18);
  });
});

it("sends no numbers when none was changed from the example", async () => {
  fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => String(url).startsWith("/api/public/job-offers")
    ? { ok: true, status: 200, json: async () => ({ companies: [] }) }
    : { ok: true, status: 201, json: async () => init?.method === "POST" ? { captureUrl: "/capture-upload/abc.signed" } : { features: [] } });
  await renderReady(<SiteCaptureStart />);
  describeTask("Pack orders into boxes.");
  fireEvent.change(document.querySelector("#start-location")!, { target: { value: "Austin, TX" } });
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, { target: { value: "owner@example.test" } });
  fireEvent.submit(screen.getByRole("form"));
  await waitFor(() => expect(postsTo("/api/inbound-request")).toHaveLength(1));
  expect(JSON.parse(postsTo("/api/inbound-request")[0][1].body)).not.toHaveProperty("jobNumbers");
  expect(window.sessionStorage.getItem("fs-picked-company:v1")).toBeNull();
});
