import { ANNOUNCED_SUPERSEDED_VERSION, ARCHAIC_PRIVACY_VERSION, EXPIRED_PRIVACY_VERSION, EARLIER_PRIVACY_VERSION, OUTDATED_PRIVACY_VERSION, PAST_PRIVACY_VERSION,
  RETIRED_PRIVACY_VERSION, OUTMODED_PRIVACY_VERSION, PRIOR_PRIVACY_VERSION, DEFUNCT_PRIVACY_VERSION, LAPSED_PRIVACY_VERSION, FORMER_PRIVACY_VERSION,
  BYGONE_PRIVACY_VERSION, OLDER_PRIVACY_VERSION, REGISTERED_NAME_VERSION, PREVIOUS_PRIVACY_VERSION, PRIVACY_VERSION, OBSOLETE_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION } from "../../client/src/lib/legalAcceptance";
import type { AgentProvider, AgentTaskKind } from "./types";

/**
 * The data-class gate: which model provider may receive which kind of data,
 * under which Privacy Policy version. It is always on. Privacy is a hard stop:
 * a provider the policy does not name for every kind of data a lane sends is
 * never chosen for that lane, by any route (default order, fallback, a lane or
 * global setting, the shadow setting, a saved session, a profile, a caller's
 * pin), and no call is made to it.
 *
 * Three tables, each read by the gate and checked by tests:
 * 1. LANE_DATA_CLASSES and PROFILE_DATA_CLASSES: what each lane and each
 *    built-in agent profile sends, from its task definition and prompt builder.
 * 2. PROVIDER_DESTINATIONS: which company receives what a provider id sends.
 * 3. PRIVACY_POLICY_PROVIDER_ROWS: per Privacy Policy version, the provider
 *    rows of "AI, 3D processing and compute" and the kinds of data each row's
 *    words name. A drift test compares the words with the legal pages.
 */

/**
 * - `site_job_text`: a site's own words about its job (the description, the
 *   task statement, the site's answers).
 * - `job_records`: records of a site's job that Fullshift produced (preview
 *   runs, statuses, briefs, research notes matched to the job).
 * - `personal_info`: personal information (a person's name, email, phone, or
 *   their own words in a request or message).
 * - `staff_tools`: a staff member's messages to an agent whose tools read jobs
 *   and company history (records of companies and the people Fullshift wrote to).
 * - `site_frames`, `site_video`: frames or footage from a site's capture.
 * - `public_material`: material already public (a robot company's published
 *   pages), with no site data and no personal information about a user.
 * - `fixed_text`: text written in the code itself (the runtime smoke test),
 *   carrying no data from anyone.
 */
export type AgentDataClass =
  | "site_job_text"
  | "job_records"
  | "personal_info"
  | "staff_tools"
  | "site_frames"
  | "site_video"
  | "public_material"
  | "fixed_text";

export type DataClassRow = { classes: readonly AgentDataClass[]; source: string };

/** Table 1a. Every lane; the type makes a new lane add its row. */
export const LANE_DATA_CLASSES: Record<AgentTaskKind, DataClassRow> = {
  site_video_evidence: { classes: ["site_video", "site_job_text"],
    source: "tasks/site-video-evidence.ts: the footage with the job's description" },
  capture_video_privacy: { classes: ["site_video"],
    source: "tasks/capture-video-privacy.ts: the uploaded footage, for the privacy question only" },
  capture_coverage: { classes: ["site_video", "site_job_text"],
    source: "tasks/capture-coverage.ts: the footage with the job's description" },
  site_task_brief_reading: { classes: ["site_job_text"],
    source: "tasks/site-task-brief-reading.ts: the site's own task description" },
  robot_fit_ranking: { classes: ["site_job_text", "job_records", "public_material"],
    source: "tasks/robot-fit-ranking.ts: one site's job with Fullshift's research notes on robot teams" },
  site_task_follow_up: { classes: ["site_job_text"],
    source: "tasks/site-task-follow-up.ts: the site's task statement, its brief summary and item labels" },
  company_website_check: { classes: ["public_material"],
    source: "tasks/company-website-check.ts: a deployment company's own public home page and its host, nothing the applicant typed" },
  free_text_redaction: { classes: ["site_job_text", "personal_info"],
    source: "tasks/free-text-redaction.ts: one piece of a site's or a deployment company's own words, after the deterministic pass, to find the names and contact details left in it" },
  job_brief: { classes: ["site_job_text", "job_records"],
    source: "tasks/job-brief.ts: the site's sentence and success rule after the deterministic pass, its quick answers, and Fullshift's reading of its video as text (kind, object, estimates)" },
  job_brief_lesson: { classes: ["personal_info", "job_records"],
    source: "tasks/job-brief-lesson.ts: one deployment company's own words about its answer on a job, after the deterministic pass, with the job's kind and the lessons already kept for that kind" },
  job_summary_line: { classes: ["site_job_text"],
    source: "tasks/job-summary-line.ts: the site's sentence exactly as deployment companies already read it, after the name check" },
  // The summary line's check (owner, 2026-12-01): the same text the picker read and the chips plain code kept from it, so
  // the same kinds of data, on the same rows ("picking a short summary of a job from the site's words").
  job_summary_review: { classes: ["site_job_text"],
    source: "tasks/job-summary-review.ts: the site's sentence exactly as deployment companies already read it, after the name check, and the summary line's chips picked from it" },
  // Public material, as the company website check: a public home page and its host. The host is the domain of the site's
  // work email, and the job, the address and the site's own words are never sent. The Privacy Policy names it from
  // 2026-12-01.1 (OpenAI's and Anthropic's rows: "reading the public website of the company a site's work email names");
  // on by default (owner, 2026-12-01: "switch on by default"; `SITE_COMPANY_RESEARCH_ENABLED`, `siteCompanyResearch.ts`).
  site_company_research: { classes: ["public_material"],
    source: "tasks/site-company-research.ts: the public home page of the company a site's work email names, and its host; never the job, the site's email, name, address or anything the site typed" },
};

/**
 * Table 1b. Every built-in agent profile, by key: its lane's data plus what
 * its environment adds. A profile is gated on these classes.
 */
export const PROFILE_DATA_CLASSES: Record<string, DataClassRow> = {
  "ops-operator": { classes: ["staff_tools", "job_records", "personal_info", "site_job_text"],
    source: "operator_thread; tools: company-history search and fetch, growth-campaign drafts and queued sends" },
  "support-triage-specialist": { classes: ["personal_info", "job_records", "site_job_text"], source: "support_triage" },
  "preview-diagnosis-specialist": { classes: ["job_records"], source: "preview_diagnosis, with browser evidence of the preview" },
  "research-subagent": { classes: ["staff_tools", "job_records", "personal_info", "site_job_text", "public_material"],
    source: "operator_thread with web research" },
  "browser-research-subagent": { classes: ["staff_tools", "job_records", "personal_info", "site_job_text", "public_material"],
    source: "operator_thread with read-only browser research" },
  "implementation-subagent": { classes: ["staff_tools", "job_records", "personal_info", "site_job_text"],
    source: "external_harness_thread through the ACP harness" },
  "launch-qa-subagent": { classes: ["staff_tools", "job_records", "personal_info", "site_job_text"],
    source: "operator_thread with launch-surface browser checks" },
  "review-subagent": { classes: ["staff_tools", "job_records", "personal_info", "site_job_text"],
    source: "operator_thread reviewing earlier work" },
  "adp-run-operator": { classes: ["job_records", "site_job_text", "personal_info"], source: "adp_run_operator" },
};

/** The policy row that names a company, or null when the policy names none for it. */
export type ProviderDestination = { company: string; policy_row: string | null; how: string };

/** Table 2. Every provider id and who receives what it sends, from the adapters. */
export const PROVIDER_DESTINATIONS: Record<AgentProvider, ProviderDestination> = {
  openai_responses: { company: "OpenAI", policy_row: "OpenAI",
    how: "adapters/openai-responses.ts: OpenAI's API at api.openai.com (pinned; utils/openaiApiHost.ts)" },
  openai_agents_api: { company: "OpenAI", policy_row: "OpenAI",
    how: "the Pipeline's admitted-task controller on OpenAI's agents API" },
  openai_agents_sdk: { company: "OpenAI", policy_row: "OpenAI", how: "OpenAI's agents SDK on OpenAI's API" },
  anthropic_agent_sdk: { company: "Anthropic", policy_row: "Anthropic",
    how: "adapters/anthropic-agent-sdk.ts: Anthropic's API at api.anthropic.com (pinned; provider-config.ts)" },
  gemini_video: { company: "Google", policy_row: "Google Gemini", how: "adapters/gemini-video.ts: Google's Gemini API" },
  // The Codex command-line tool on the machine that runs the server, signed in
  // with its own login (~/.codex/auth.json): it sends to OpenAI under that
  // login's terms, not under the API account the policy's OpenAI row covers.
  codex_local: { company: "OpenAI, through the local Codex login", policy_row: null,
    how: "adapters/codex-local.ts: runs the codex command on this machine" },
  // A service at ACP_HARNESS_URL that runs a coding harness (codex,
  // claude_code, claude_agent_sdk or custom); which company finally receives
  // the text depends on that service and harness. The policy names neither.
  acp_harness: { company: "whoever runs the service at ACP_HARNESS_URL, and its harness's model company", policy_row: null,
    how: "adapters/acp-harness.ts: POSTs the task to ACP_HARNESS_URL" },
  // A gateway at OPENCLAW_BASE_URL that runs browser actions and a model of
  // whichever company the gateway is set up with. The policy names neither.
  openclaw: { company: "whoever runs the gateway at OPENCLAW_BASE_URL, and its model company", policy_row: null,
    how: "runtime.ts startActionSession: sends the task to the OpenClaw gateway" },
};

export type PolicyRow = { words: string; classes: readonly AgentDataClass[] };

/**
 * The provider rows of "AI, 3D processing and compute" in one Privacy Policy
 * version, with the kinds of data each row's words name. A row for a company
 * that is not an agent provider here (Meta, World Labs, Vast.ai) names no
 * class; so does the DeepSeek row, whose provider the website no longer has.
 */
const AI_ROWS_2026_11: Record<string, PolicyRow> = {
  OpenAI: {
    words: "Reading the job description and frames from a site capture to draft the job brief and prepare the simulated scene, drafting replies, and sorting incoming requests",
    // "the job description" (site_job_text), "frames from a site capture"
    // (site_frames), "prepare the simulated scene" (the job's records, which
    // preview diagnosis and the ranking read), "drafting replies, and sorting
    // incoming requests" (personal_info). Public material and fixed text are
    // not information collected from anyone. Not "internal work": staff
    // messages with tools that read jobs and company history (staff_tools)
    // are named for no provider in this version (re-check, 2026-11-13).
    classes: ["site_job_text", "site_frames", "job_records", "personal_info", "public_material", "fixed_text"],
  },
  "Google Gemini": {
    words: "Watching site footage, with its sound removed, and frames from it to draft and check the job brief and to find what the simulated scene needs",
    classes: ["site_video", "site_frames", "site_job_text"],
  },
  Meta: { words: "Outlining objects and areas in site footage, with its sound removed, to prepare the simulated scene", classes: [] },
  Anthropic: {
    words: "Drafting the job brief from capture frames only when a site explicitly chooses that option, and drafting and sorting internal work where we configure it",
    // Frames only on a site's explicit choice: a consent of its own, not a
    // permission for any lane here. "Internal work" is read as work carrying
    // no site data and no one's personal information; staff_tools carries
    // both through its tools, so it is not named here either.
    classes: ["public_material", "fixed_text"],
  },
  DeepSeek: { words: "Drafting and sorting internal work, where we configure it", classes: [] },
  "World Labs": { words: "Rebuilding a work area as a 3D scene from site footage, with its sound removed", classes: [] },
  "Vast.ai": { words: "Cloud GPU servers that rebuild scenes and run simulated evaluations", classes: [] },
};

/**
 * The provider rows of version 2026-11-13.1 (owner decision 1 of 2026-11-13).
 * Anthropic's row reads like OpenAI's for jobs started and requests sent under
 * this version or a later one; for earlier data the gate applies the earlier
 * version's rows, which do not name Anthropic for it. Google Gemini's row
 * states the job description it receives with the footage. The DeepSeek row
 * stays word for word: see PAGE_ROWS_WITHOUT_A_ROUTE.
 */
const AI_ROWS_2026_11_13: Record<string, PolicyRow> = {
  OpenAI: AI_ROWS_2026_11.OpenAI,
  "Google Gemini": {
    words: "Watching site footage, with its sound removed, and frames from it, together with the job description, to draft and check the job brief and to find what the simulated scene needs",
    classes: ["site_video", "site_frames", "site_job_text"],
  },
  Meta: AI_ROWS_2026_11.Meta,
  Anthropic: {
    words: "For jobs started and requests sent under this version of the policy or a later one, may read the job description and frames from a site capture to draft the job brief and prepare the simulated scene, draft replies, and sort incoming requests; for earlier jobs, drafting the job brief from capture frames only when a site explicitly chooses that option; and drafting and sorting internal work where we configure it",
    // Like OpenAI's row for site data. Still not staff_tools: staff messages
    // with tools that read jobs and company history are named for no provider.
    classes: ["site_job_text", "site_frames", "job_records", "personal_info", "public_material", "fixed_text"],
  },
  DeepSeek: AI_ROWS_2026_11.DeepSeek,
  "World Labs": AI_ROWS_2026_11["World Labs"],
  "Vast.ai": AI_ROWS_2026_11["Vast.ai"],
};

/**
 * The provider rows of version 2026-11-17.1: those of 2026-11-13.1, with Anthropic's row naming the version it
 * refers to ("the version of this policy effective November 13, 2026, or a later one") instead of "this version",
 * so its meaning stays exactly what it was. It permits exactly what the 2026-11-13.1 row permits.
 */
const AI_ROWS_2026_11_17: Record<string, PolicyRow> = {
  ...AI_ROWS_2026_11_13,
  Anthropic: {
    words: "For jobs started and requests sent under the version of this policy effective November 13, 2026, or a later one, may read the job description and frames from a site capture to draft the job brief and prepare the simulated scene, draft replies, and sort incoming requests; for earlier jobs, drafting the job brief from capture frames only when a site explicitly chooses that option; and drafting and sorting internal work where we configure it",
    classes: AI_ROWS_2026_11_13.Anthropic.classes,
  },
};

/**
 * The provider rows of version 2026-11-21.1 (owner, 2026-11-21: the launch-copy legal edits). The words say "job
 * description", "video" and "simulation" for "job brief", "capture" and "simulated scene", the site's own words are
 * "what the site wrote about the job", and Anthropic's row is split into short sentences; Vast.ai's row no longer says
 * "simulated evaluations". Every row names the same kinds of data as in 2026-11-17.1 and 2026-11-19.1: it permits
 * exactly what they permit. (The rows that left the policy in this version, ElevenLabs and Twilio's phone line, are
 * in "Email and communication", which this table does not hold.)
 */
const AI_ROWS_2026_11_21: Record<string, PolicyRow> = {
  OpenAI: {
    words: "Reading what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, drafting replies, and sorting incoming requests",
    classes: AI_ROWS_2026_11_17.OpenAI.classes,
  },
  "Google Gemini": {
    words: "Watching site footage, with its sound removed, and frames from it, together with what the site wrote about the job, to draft and check the job description and to find what the simulation needs",
    classes: AI_ROWS_2026_11_17["Google Gemini"].classes,
  },
  Meta: { words: "Outlining objects and areas in site footage, with its sound removed, to prepare the simulation", classes: AI_ROWS_2026_11_17.Meta.classes },
  Anthropic: {
    words: "May read what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, draft replies, and sort incoming requests, for jobs started and requests sent under the version of this policy effective November 13, 2026, or a later one. For earlier jobs: only drafting the job description from video frames, when the site chose that option. Also drafting and sorting internal work where we configure it",
    classes: AI_ROWS_2026_11_17.Anthropic.classes,
  },
  DeepSeek: AI_ROWS_2026_11_17.DeepSeek,
  "World Labs": AI_ROWS_2026_11_17["World Labs"],
  "Vast.ai": { words: "Cloud GPU servers that build and check simulations", classes: AI_ROWS_2026_11_17["Vast.ai"].classes },
};

/**
 * The provider rows of version 2026-11-29.1 (owner, 2026-11-29: "update the terms and privacy to match what's live"):
 * those of 2026-11-21.1, with OpenAI's row also naming the steps that already run on OpenAI's API (the name check on what
 * sites and companies write, `free_text_redaction`; the job's summary line, `job_summary_line`; a company's question made
 * into one for sites, `job_brief_lesson`; the check of a company's website, `company_website_check`). Its kinds of data
 * are OpenAI's of 2026-11-21.1, unchanged: it permits exactly what 2026-11-21.1 to 2026-11-25.2 permit.
 */
const AI_ROWS_2026_11_29: Record<string, PolicyRow> = {
  ...AI_ROWS_2026_11_21,
  OpenAI: {
    words: "Reading what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, taking names and contact details out of what sites and deployment companies write, picking a short summary of a job from the site's words, turning a company's question into one we ask sites with similar jobs, reading a deployment company's website when it applies, drafting replies, and sorting incoming requests",
    classes: AI_ROWS_2026_11_21.OpenAI.classes,
  },
};

/**
 * The provider rows of version 2026-12-01.1 (owner, 2026-12-01: "go with recs"): those of 2026-11-29.1, with OpenAI's
 * and Anthropic's rows also naming the reading of the public website of the company a site's work email names (the
 * site company research lane, `site_company_research`; owner, 2026-12-01: on by default, on OpenAI, and on Anthropic
 * when OpenAI is not configured). A public page and its host are `public_material`, which both rows already name under
 * every version, so the kinds of data are those of 2026-11-29.1, unchanged: it permits exactly what 2026-11-21.1 to
 * 2026-11-29.1 permit, and no earlier version's row changes.
 */
const AI_ROWS_2026_12_01: Record<string, PolicyRow> = {
  ...AI_ROWS_2026_11_29,
  OpenAI: {
    words: "Reading what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, taking names and contact details out of what sites and deployment companies write, picking a short summary of a job from the site's words, turning a company's question into one we ask sites with similar jobs, reading a deployment company's website when it applies, reading the public website of the company a site's work email names, drafting replies, and sorting incoming requests",
    classes: AI_ROWS_2026_11_29.OpenAI.classes,
  },
  Anthropic: {
    words: "May read what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, draft replies, and sort incoming requests, for jobs started and requests sent under the version of this policy effective November 13, 2026, or a later one. For earlier jobs: only drafting the job description from video frames, when the site chose that option. Also reading the public website of the company a site's work email names, and drafting and sorting internal work where we configure it",
    classes: AI_ROWS_2026_11_29.Anthropic.classes,
  },
};

/**
 * The provider rows of version 2026-12-09.1 (owner, 2026-12-09): those of 2026-12-01.1, with OpenAI's row also naming
 * the reading of a deployment company's website when it asks us to draft its offer. A company's public website is a kind
 * of data OpenAI's row already names under 2026-12-01.1, so the kinds of data are those of 2026-12-01.1, unchanged: it
 * permits exactly what 2026-11-21.1 to 2026-12-01.1 permit, and no earlier version's row changes. No other row changes.
 */
const AI_ROWS_2026_12_09: Record<string, PolicyRow> = {
  ...AI_ROWS_2026_12_01,
  OpenAI: {
    words: "Reading what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, taking names and contact details out of what sites and deployment companies write, picking a short summary of a job from the site's words, turning a company's question into one we ask sites with similar jobs, reading a deployment company's website when it applies or asks us to draft its offer, reading the public website of the company a site's work email names, drafting replies, and sorting incoming requests",
    classes: AI_ROWS_2026_12_01.OpenAI.classes,
  },
};

/**
 * The provider rows of versions 2027-01-02.1, 2027-01-02.2 and 2026-12-28.1 (owner, 2026-12-24: "Switch simulation off"): those of 2026-12-09.1, with the
 * simulation taken out of what OpenAI, Google Gemini and Anthropic do, and Meta, World Labs and Vast.ai named only for
 * simulations started before January 2, 2027. "See which robots could fit" says what the ranking and the first look already
 * read. Every row names the same kinds of data as before: it permits exactly what 2026-12-09.1 to 2026-12-23.2 permit, and no
 * earlier version's row changes. OpenAI's and Anthropic's rows keep "frames from its video": no lane here sends them frames,
 * and whether the Pipeline does outside a simulation is not confirmed.
 */
const AI_ROWS_2027_01_02: Record<string, PolicyRow> = {
  ...AI_ROWS_2026_12_09,
  OpenAI: {
    words: "Reading what the site wrote about the job and frames from its video to draft the job description and see which robots could fit, taking names and contact details out of what sites and deployment companies write, picking a short summary of a job from the site's words, turning a company's question into one we ask sites with similar jobs, reading a deployment company's website when it applies or asks us to draft its offer, reading the public website of the company a site's work email names, drafting replies, and sorting incoming requests",
    classes: AI_ROWS_2026_12_09.OpenAI.classes,
  },
  "Google Gemini": {
    words: "Watching site footage, with its sound removed, and frames from it, together with what the site wrote about the job, to check the footage, to draft and check the job description and to see which robots could fit",
    classes: AI_ROWS_2026_12_09["Google Gemini"].classes,
  },
  Meta: { words: "Only for simulations started before January 2, 2027: outlining objects and areas in site footage, with its sound removed",
    classes: AI_ROWS_2026_12_09.Meta.classes },
  Anthropic: {
    words: "May read what the site wrote about the job and frames from its video to draft the job description and see which robots could fit, draft replies, and sort incoming requests, for jobs started and requests sent under the version of this policy effective November 13, 2026, or a later one. For earlier jobs: only drafting the job description from video frames, when the site chose that option. Also reading the public website of the company a site's work email names, and drafting and sorting internal work where we configure it",
    classes: AI_ROWS_2026_12_09.Anthropic.classes,
  },
  "World Labs": { words: "Only for simulations started before January 2, 2027: rebuilding a work area as a 3D scene from site footage, with its sound removed",
    classes: AI_ROWS_2026_12_09["World Labs"].classes },
  "Vast.ai": { words: "Only for simulations started before January 2, 2027: cloud GPU servers that build and check them", classes: AI_ROWS_2026_12_09["Vast.ai"].classes },
};

/**
 * Rows the Privacy Policy states for a company no lane of this website's agent
 * runtime can route to: no provider id here names the row, so it permits
 * nothing (its classes are empty). Each is named with the reason the page keeps
 * it. DeepSeek: the website runtime no longer has it, but the Paperclip
 * operations agents in this repository still default to it and read the
 * inbound, contact and waitlist queues, so the row stays until that is shown
 * not to be used.
 */
export const PAGE_ROWS_WITHOUT_A_ROUTE: Record<string, string> = {
  Meta: "used by the Pipeline to outline objects, not an agent provider of this website",
  DeepSeek: "default model of the Paperclip operations agents in this repository, not a provider of the website runtime",
  "World Labs": "used by the Pipeline to rebuild scenes, not an agent provider of this website",
  "Vast.ai": "GPU servers for the Pipeline, not an agent provider of this website",
};

/**
 * Table 3, keyed by Privacy Policy version: the versions data can have been
 * received under. Data received under a version keeps that version's
 * promises, so a new version is added here, never edited into an old one.
 * Group D adds the next version as one more entry.
 */
export const PRIVACY_POLICY_PROVIDER_ROWS: Record<string, { page: string; rows: Record<string, PolicyRow>; same_text_as?: string }> = {
  [EARLIER_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyEarlier.tsx", rows: AI_ROWS_2026_11 },
  // 2026-11-12.1 and 2026-11-12.2 are the same words; acceptances were recorded under both.
  "2026-11-12.1": { page: "client/src/pages/PrivacyArchaic.tsx", rows: AI_ROWS_2026_11, same_text_as: ARCHAIC_PRIVACY_VERSION },
  [ARCHAIC_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyArchaic.tsx", rows: AI_ROWS_2026_11 },
  [ANNOUNCED_SUPERSEDED_VERSION]: { page: "client/src/pages/PrivacyAnnounced.tsx", rows: AI_ROWS_2026_11 },
  [OUTMODED_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyOutmoded.tsx", rows: AI_ROWS_2026_11_13 },
  // 2026-11-17.1 permits what 2026-11-13.1 does (owner, 2026-11-17: only the face blurring leaves); Anthropic's row
  // names the version it means instead of "this version".
  [DEFUNCT_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyDefunct.tsx", rows: AI_ROWS_2026_11_17 },
  // 2026-11-19.1 (no early trial) changes no provider row: it permits exactly what 2026-11-17.1 does.
  [OBSOLETE_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyObsolete.tsx", rows: AI_ROWS_2026_11_17 },
  // 2026-11-21.1 (launch copy) rewords the rows in plain words and permits exactly what 2026-11-19.1 does.
  [OUTDATED_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyOutdated.tsx", rows: AI_ROWS_2026_11_21 },
  // 2026-11-23.1 (a company sees the city and state) changes no provider row: it permits exactly what 2026-11-21.1 does.
  [RETIRED_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyRetired.tsx", rows: AI_ROWS_2026_11_21 },
  // 2026-11-23.2 (a company applies; a site sees its name and website) changes no provider row: it permits exactly what
  // 2026-11-21.1 and 2026-11-23.1 do.
  [EXPIRED_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyExpired.tsx", rows: AI_ROWS_2026_11_21 },
  // 2026-11-25.2 (our first look stays with the site; a company answers Apply, Not a fit or Need more details) changes no
  // provider row: it permits exactly what 2026-11-21.1, 2026-11-23.1 and 2026-11-23.2 do.
  [LAPSED_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyLapsed.tsx", rows: AI_ROWS_2026_11_21 },
  // 2026-11-29.1 (the documents say what is live) rewords OpenAI's row only, with the same kinds of data: it permits
  // exactly what 2026-11-21.1 to 2026-11-25.2 do, so the name check and the summary line run for a job under it as
  // under 2026-11-25.2, and no earlier version's row changes.
  [BYGONE_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyBygone.tsx", rows: AI_ROWS_2026_11_29 },
  // 2026-12-01.1 ("meet", never "introduction", and reading the public website of the company a site's work email names)
  // rewords OpenAI's and Anthropic's rows only, with the same kinds of data: it permits exactly what 2026-11-21.1 to
  // 2026-11-29.1 do, and no earlier version's row changes.
  [PAST_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyPast.tsx", rows: AI_ROWS_2026_12_01 },
  // 2026-12-09.1 (a company's record and statements, a deployment followed on Fullshift, an offer drafted from a company's
  // website) rewords OpenAI's row only, with the same kinds of data: it permits exactly what 2026-11-21.1 to 2026-12-01.1 do, and no earlier version's row
  // changes.
  [PRIOR_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyPrior.tsx", rows: AI_ROWS_2026_12_09 },
  // 2026-12-15.1 (the documents call the company Fullshift) changes no provider row: it permits exactly what 2026-12-09.1
  // does, with the same rows (`AI_ROWS_2026_12_09`).
  [FORMER_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyFormer.tsx", rows: AI_ROWS_2026_12_09 },
  // 2026-12-23.1 (website analytics and Meta advertising measurement start on in the United States) changes no AI provider
  // row: it permits exactly what 2026-12-15.1 does, with the same rows (`AI_ROWS_2026_12_09`).
  [OLDER_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyOlder.tsx", rows: AI_ROWS_2026_12_09 },
  // 2026-12-23.2 (the company's new registered name) changes no provider row: it permits exactly what 2026-12-23.1 does, with
  // the same rows (`AI_ROWS_2026_12_09`).
  [REGISTERED_NAME_VERSION]: { page: "client/src/pages/PrivacyRegistered.tsx", rows: AI_ROWS_2026_12_09 },
  // 2027-01-02.1 (approximate location of a website visit; no more simulations) takes the simulation out of the rows, with the
  // same kinds of data: it permits exactly what 2026-12-23.2 does, and no earlier version's row changes.
  [VISIT_LOCATION_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyAnnouncedLocation.tsx", rows: AI_ROWS_2027_01_02 },
  // 2027-01-02.2 (one sentence: the video companies look at is one on a posted job) changes no provider row: it permits exactly
  // what 2027-01-02.1 does, with the same rows (`AI_ROWS_2027_01_02`).
  [POSTED_VIDEO_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyAnnouncedVideo.tsx", rows: AI_ROWS_2027_01_02 },
  // 2026-12-28.1 (what a personal link and a job check record) changes no provider row: it permits exactly what 2027-01-02.2
  // does, with the same rows (`AI_ROWS_2027_01_02`).
  [PREVIOUS_PRIVACY_VERSION]: { page: "client/src/pages/PrivacyPrevious.tsx", rows: AI_ROWS_2027_01_02 },
  // Changing the contact addresses does not add a provider or change what can be shared.
  [PRIVACY_VERSION]: { page: "client/src/pages/Privacy.tsx", rows: AI_ROWS_2027_01_02 },
};

/**
 * The strictest table: a row permits a class only where every known version
 * permits it. It applies whenever the version of the data is absent or
 * unknown here.
 *
 * The runtime reads the version from the stored request a task names (the
 * acceptance recorded when the job was started), never from the caller's
 * task metadata (`server/agents/runtime.ts` storedPrivacyVersionForTask).
 * An absent or unknown version can only make the gate stricter, never looser.
 */
export const STRICTEST_PRIVACY_TABLE = "strictest_of_known_versions";

function strictestRows(): Record<string, PolicyRow> {
  const versions = Object.values(PRIVACY_POLICY_PROVIDER_ROWS);
  const names = new Set(versions.flatMap((entry) => Object.keys(entry.rows)));
  return Object.fromEntries([...names].map((name) => {
    const rows = versions.map((entry) => entry.rows[name]);
    const classes = rows.every(Boolean) ? rows[0].classes.filter((dataClass) => rows.every((row) => row.classes.includes(dataClass))) : [];
    return [name, { words: rows[0]?.words ?? "", classes }];
  }));
}

function rowsFor(version: string): Record<string, PolicyRow> {
  return version === STRICTEST_PRIVACY_TABLE ? strictestRows() : PRIVACY_POLICY_PROVIDER_ROWS[version].rows;
}

/** The table that applies: the version recorded on the data when known here, otherwise the strictest table. */
export function resolvePrivacyVersion(recorded?: unknown): string {
  const value = typeof recorded === "string" ? recorded.trim() : "";
  return value && PRIVACY_POLICY_PROVIDER_ROWS[value] ? value : STRICTEST_PRIVACY_TABLE;
}

/**
 * Checked when this module loads (the web service and the worker at boot, and
 * CI): the current Privacy Policy version must have its rows here, so a
 * missing version fails at start-up, never on a request.
 */
export function assertPrivacyTableCoversVersion(table: Record<string, unknown>, version: string) {
  if (!table[version]) throw new Error(`privacy_table_missing_version: ${version}`);
}
assertPrivacyTableCoversVersion(PRIVACY_POLICY_PROVIDER_ROWS, PRIVACY_VERSION);


export type PrivacyDecision = {
  permitted: boolean;
  version: string;
  data_classes: readonly AgentDataClass[];
  /** The kinds of data the provider's policy row does not name. */
  blocked_by: AgentDataClass[];
  policy_row: string | null;
};

export function privacyDecisionForClasses(provider: AgentProvider | string, classes: readonly AgentDataClass[],
  version: string = STRICTEST_PRIVACY_TABLE): PrivacyDecision {
  const resolved = resolvePrivacyVersion(version);
  const rowName = PROVIDER_DESTINATIONS[provider as AgentProvider]?.policy_row ?? null;
  const row = rowName ? rowsFor(resolved)[rowName] : undefined;
  const blocked = classes.filter((dataClass) => !row?.classes.includes(dataClass));
  return { permitted: blocked.length === 0, version: resolved, data_classes: classes, blocked_by: blocked, policy_row: rowName };
}

/** Whether a provider may receive a lane's data (a lane with no row is treated as sending everything). */
export function privacyDecision(provider: AgentProvider | string, taskKind: AgentTaskKind,
  version: string = STRICTEST_PRIVACY_TABLE): PrivacyDecision {
  const classes = LANE_DATA_CLASSES[taskKind]?.classes ?? ["site_job_text", "job_records", "personal_info", "staff_tools"];
  return privacyDecisionForClasses(provider, classes, version);
}

/**
 * What would let a lane that fails closed run: the class its data needs a
 * provider for, in words, for the connectivity view.
 */
export const ENABLED_BY: Partial<Record<AgentDataClass, string>> = {
  staff_tools: "a Privacy Policy version that names a provider for internal staff work",
};

/**
 * Sends that are not agent lanes, gated the same way. Each says what it sends
 * and where; the caller checks it before anything leaves.
 */
export const NON_LANE_SENDS = {
  retrieval_embeddings: {
    classes: ["site_job_text", "job_records", "personal_info"] as readonly AgentDataClass[],
    provider: "openai_responses" as AgentProvider,
    source: "retrieval/embeddings.ts embedTexts: venue knowledge, site search text, ops-document chunks and company history, "
      + "sent to OpenAI's embeddings endpoint (OpenAI only; no other provider here offers embeddings)",
  },
  ops_document_extraction: {
    classes: ["site_job_text", "job_records", "personal_info"] as readonly AgentDataClass[],
    provider: "openclaw" as AgentProvider,
    source: "ops-documents.ts extractOpsDocument: the location of a staff-uploaded document, which may contain site or personal "
      + "data, sent to the OpenClaw gateway (integrations/openclaw/client.ts extractPdf) on an admin action",
  },
} as const;

/** The typed failure when no provider the policy names for a lane's data is configured. */
export const NO_PERMITTED_PROVIDER = "no_permitted_provider";
/** The typed failure when the chosen or pinned provider is not named for the lane's data. */
export const PRIVACY_NOT_PERMITTED = "privacy_not_permitted";
