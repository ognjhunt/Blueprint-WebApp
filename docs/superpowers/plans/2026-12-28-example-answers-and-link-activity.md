# Example answers and outreach link activity: plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The home card shows the answer a visitor gets, and staff see who opened, typed or pressed on an outreach link.

**Architecture:** One data file holds the example jobs and answers; the card and the untouched-example result both read it.
Link steps go from a small browser module to one endpoint, which writes first times on the link's own record. The policy that
describes it is in the same release.

**Tech stack:** React, wouter, Express, Firestore, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-example-answers-and-link-activity-design.md`

## Global constraints

- Plain words, short sentences, curly apostrophes in page copy. No model names in code, commits or docs.
- An untouched example never reaches `/api/job-check` and never counts as a completed check.
- The link token and the recipient never go into a URL, a log, website analytics, a vendor or the AI input. Nothing typed is sent.
- Nothing is recorded before Privacy Policy 2026-12-28.1 is in force.
- Do not run a command `scripts/command-safety.json` marks `live`. Do not call the live site.

## Review focus

1. A visitor who turned analytics off, sends Global Privacy Control, or is outside the US opens a link: no request at all.
2. The link is reloaded, forwarded or opened twice: first times stay, only "last used" moves.
3. An email scanner opens the link from a hosting network and does nothing: shown as a possible scanner, never as a person.
4. "Check my own job" pressed after an example reached from an outreach link: the link still counts for the real check.
5. The card on a 320 px phone and with the longest answer: nothing cut off, and the card keeps one height as it rotates.

---

### Task 1: Example answers on the card and on an example's result

**Files:** create `client/src/lib/sampleAnswers.ts`, `client/tests/lib/sampleAnswers.test.ts`; modify
`client/src/lib/exampleClips.ts`, `client/src/components/site/ExampleClips.tsx`, `client/src/pages/Home.tsx`,
`client/src/lib/adLanding.ts`, `client/src/lib/starterPreview.ts`, `client/src/components/site/SiteCaptureStart.tsx`,
`client/src/components/bare/bare-public.css`, `client/src/components/site/described-job.css`; tests that pin the old card
(`client/tests/pages/Home.test.tsx`, `e2e/home.spec.ts`, `SiteCaptureStart.handover.test.tsx`, `e2e/private-task-updates.spec.ts`,
`scripts/qa/campaign-paths.mjs`).

**Produces:**

```ts
export type SampleKey = "pack" | "fold" | "palletize" | "portion" | "totes" | "sort" | "pick" | "parcels";
export type SampleAnswer = {
  /** The job in a site's own words: what, how often, what changes. The ad pages show the same three. */
  work: string; volume: string; exceptions: string;
  advice: { verdict: JobVerdict; scope: string; approach: string; limitation: string };
};
export const SAMPLE_ANSWERS: Readonly<Record<SampleKey, SampleAnswer>>;
export const sampleJob: (sample: SampleAnswer) => string;       // the three sentences joined
export const sampleHeadline: (sample: SampleAnswer) => string;  // jobHeadline(advice)
export const sampleText: (sample: SampleAnswer) => string;      // approach + " " + limitation
export function sampleForClip(slug: string): SampleAnswer | undefined;   // by example clip
export function sampleForExample(words: string): SampleAnswer | undefined; // by an untouched example's words
export const SAMPLE_LABEL = "What you’d get back (example)";
export const CHECK_MY_OWN_JOB = "Check my own job";
```

- [ ] Tests first: every home and ad clip has an answer; every untouched example that `isUntouchedExample` accepts has one;
      each headline equals what `jobHeadline` makes; no answer holds a dollar sign, a company name or a digit that is not in
      its own job; `noContactShapes` and `enoughToCheck` accept every job.
- [ ] Card: title, the job in quotes, `SAMPLE_LABEL`, headline, text. Remove the estimate rows, `clip.checks`, their types,
      data, styles and tests. All panels still share one grid cell.
- [ ] Ad pages: `adLanding.cards` reads `work`, `volume`, `exceptions` from the sample. No sentence is written twice.
- [ ] Example result: "Example" label, the job in quotes, the headline as the `h1`, the text, the picture, then the solid
      button "Check my own job" (empties the box, returns to the editor, focuses it, keeps the outreach link), then the quiet
      "Email me when there’s a match". No availability heading. An example without a sample (the Tab-only ones) keeps its own
      heading and question and gets the same two buttons.
- [ ] `npm run check`, the touched Vitest files, `e2e/home.spec.ts`, `node scripts/qa/campaign-paths.mjs` pass.

### Task 2: Record the steps of a private link and list them for staff

**Files:** create `client/src/lib/emailLink.ts` (moves `currentEmailLink` and `clearEmailLink` out of `JobCheckNotice.tsx`,
which re-exports them), `client/src/lib/linkActivityContract.ts`, `client/src/lib/linkActivity.ts`,
`server/utils/linkActivity.ts`, `server/routes/link-activity.ts`, and a test for each; modify `client/src/main.tsx`,
`client/src/lib/visitMetrics.ts` (`measure` only), `client/src/components/site/TaskUpdates.tsx`, `JobCheckNotice.tsx`,
`client/src/components/admin/JobEmailLinks.tsx`, `useStaffRecords.ts`, `JobCheckArchive.tsx`, `server/routes.ts`,
`server/routes/task-updates.ts`, `server/utils/measurement.ts` (export `internalReason`), `docs/legal/private-task-updates.md`.

**Produces:**

```ts
// linkActivityContract.ts (shared)
export const LINK_STEPS = ["opened", "typed", "pressed", "result", "joined"] as const;
export type LinkStep = typeof LINK_STEPS[number];
/** On from the day the Privacy Policy that says so takes effect (`PERSONAL_LINKS_PRIVACY_VERSION`). */
export function linkActivityOn(now?: number): boolean;
// linkActivity.ts (browser)
export function installLinkActivity(): (() => void) | undefined;
export function linkStep(step: LinkStep): void;
// server/utils/linkActivity.ts
export async function recordLinkStep(req: Request): Promise<"ignored" | "invalid" | "accepted">;
export async function listLinks(cursor?: { id: string; createdAt: number }): Promise<{ rows: LinkRow[]; next: ... | null; on: boolean }>;
export async function deleteLink(id: string): Promise<boolean>;
```

- [ ] Browser: at most one request a step a page load. `opened` after the page has been visible for one second, or with the
      first later step. Sent only when `linkActivityOn()`, `currentEmailLink()`, `currentChoices().analytics`, and not
      `automatedBrowser()` or `prerendering()`. A staff browser sends too: the server files it as ours. A pending choice waits for `CHOICES_CHANGED`.
      `measure()` maps `job_typing`, `check_clicked`, `result_visible`; a 202 from the waitlist sends `joined`.
      Website analytics stays off on these pages, exactly as today.
- [ ] Server: `POST /api/link-activity` with `{ link, step }`, CSRF, its own limit of 60 a minute, always 204 for a
      well-formed body so it never says whether a link exists. A transaction sets each first time once, fills `opened` from a
      later step, moves `lastAt`, never creates a record, never revives an expired one. `cloudOpen: true` when the open came
      from a hosting network; cleared by any step from elsewhere.
- [ ] Staff: `POST /api/task-updates/staff/links` and `/staff/link-delete`, behind the existing staff check. The panel shows
      totals per message, then recipient, message, made, last step, last used, delete with a confirm.
- [ ] The line beside the button, only while recording is on for this visitor: “This is your personal link. We can see when
      it’s used, not what you type before you send it, and we can link this check to the original email invitation.”

### Task 3: Privacy Policy 2026-12-28.1, in the same release

**Files:** as in commit `d519736`, where an announced version was replaced before it took effect.

- [ ] 2027-01-02.2 is frozen at `PrivacyAnnouncedVideo.tsx` (not routed) and still counts. 2026-12-23.2 stays the previous
      version. No other page moves. The Terms stay.
- [ ] The new sentences exactly as written in `docs/legal/privacy-2026-12-28-changes.md`, before and after.
- [ ] Questions: the answer about an email invitation says what is recorded.
- [ ] `docs/decisions/owner-decisions.md` gets the entry; the pinned tests move with the version.
