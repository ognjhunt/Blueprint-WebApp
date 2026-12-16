// @vitest-environment node
/**
 * The Render example files (`render.required.env.example`, `render.optional.env.example`) and the code agree on
 * which environment variables exist. `npm run render:import-env` pushes those files to Render, so a name there that
 * nothing reads is a dead setting, and a name the server or the site reads that is in neither file is a setting
 * nobody can find. What counts as a read is in `scripts/env/env-reads.ts`.
 *
 * The drift that exists today is listed in `KNOWN_TODAY`, so the test passes now and fails on any new drift. Taking
 * a line out of an example file is the owner's call (it changes what is pushed to Render); once one is fixed, take
 * it off `KNOWN_TODAY` too.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXAMPLE_FILES, ROOT, envReads, exampleNames, filesUnder, isShell, isSource } from "./env-reads";

/**
 * Per-lane settings that `server/agents/provider-config.ts` builds from `TASK_MODEL_SUFFIXES` (`OPENAI_${suffix}`,
 * `BLUEPRINT_${lane}_PROVIDER`, …), so no file names them whole. Each lane and each template is checked against that
 * file below, so this list cannot outlive the code.
 */
const LANE_SOURCE = "server/agents/provider-config.ts";
const LANES = [
  "SITE_VIDEO_EVIDENCE", "ROBOT_FIT_RANKING", "SITE_TASK_FOLLOW_UP", "COMPANY_WEBSITE_CHECK", "FREE_TEXT_REDACTION",
  "JOB_BRIEF", "JOB_BRIEF_LESSON", "JOB_SUMMARY_LINE", "JOB_SUMMARY_REVIEW", "SITE_COMPANY_RESEARCH",
];
const LANE_TEMPLATES: Array<{ name: (lane: string) => string; source: string }> = [
  { name: lane => `OPENAI_${lane}_MODEL`, source: "process.env[`OPENAI_${suffix}`]" },
  { name: lane => `OPENAI_${lane}_REASONING_EFFORT`, source: "process.env[`OPENAI_${suffix.replace(/_MODEL$/, \"\")}_REASONING_EFFORT`]" },
  { name: lane => `ANTHROPIC_${lane}_MODEL`, source: "process.env[`ANTHROPIC_${suffix}`]" },
  { name: lane => `ANTHROPIC_${lane}_EFFORT`, source: "process.env[`ANTHROPIC_${suffix.replace(/_MODEL$/, \"\")}_EFFORT`]" },
  { name: lane => `CODEX_${lane}_MODEL`, source: "process.env[`CODEX_${suffix}`]" },
  { name: lane => `OPENCLAW_${lane}_MODEL`, source: "process.env[`OPENCLAW_${suffix}`]" },
  { name: lane => `BLUEPRINT_${lane}_PROVIDER`, source: "`BLUEPRINT_${suffix.replace(/_MODEL$/, \"\")}_PROVIDER`" },
  { name: lane => `BLUEPRINT_${lane}_PROVIDERS`, source: "`BLUEPRINT_${suffix.replace(/_MODEL$/, \"\")}_PROVIDERS`" },
];
const LANE_NAMES = new Set(LANES.flatMap(lane => LANE_TEMPLATES.map(template => template.name(lane))));

/**
 * Other names built in the code from a template, so rule 2 cannot list them one by one. None is in an example file
 * today; each is checked against its source below.
 */
const BUILT_FAMILIES = [
  { pattern: /^BLUEPRINT_AGENT_COST_(WARN|STOP)_(15M|HOUR|DAY)_USD$/, file: "server/agents/runtime.ts", source: "readUsdThreshold(`BLUEPRINT_AGENT_COST_${kind}_15M_USD`)" },
  { pattern: /^BLUEPRINT_OPS_ALERT_THRESHOLD_[A-Z0-9_]+$/, file: "server/utils/ops-alerts.ts", source: "`BLUEPRINT_OPS_ALERT_THRESHOLD_${kind.toUpperCase()}`" },
];

/** Read by the server or the site, and deliberately not a Render setting. */
const NOT_RENDER_SETTINGS: Record<string, string> = {
  DEV: "Vite sets it at build time",
  MODE: "Vite sets it at build time",
  VITEST: "vitest sets it",
  RENDER_GIT_COMMIT: "Render sets it",
  RENDER_INSTANCE_ID: "Render sets it",
  RENDER_SERVICE_ID: "Render sets it",
  RENDER_SERVICE_NAME: "Render sets it",
  IS_PULL_REQUEST: "Render sets it on preview services",
  K_SERVICE: "Google Cloud sets it; read only to tell where the code runs",
  FUNCTION_TARGET: "Google Cloud sets it; read only to tell where the code runs",
  GOOGLE_CLOUD_PROJECT: "Google Cloud sets it; read only to tell where the code runs",
  FIREBASE_AUTH_EMULATOR_HOST: "Loopback Auth emulator required for the synthetic task update harness",
  TASK_UPDATE_REVIEWER_UIDS: "Dedicated synthetic staff accounts in the local emulator harness only",
  FIRESTORE_EMULATOR_HOST: "Firebase emulator, local runs and e2e",
  FIREBASE_STORAGE_EMULATOR_HOST: "Firebase emulator, local runs and e2e",
  SOURCE_DATE_EPOCH: "reproducible builds set it",
  BLUEPRINT_E2E: "Playwright runs only",
  BLUEPRINT_E2E_STATIC: "Playwright runs only",
  BLUEPRINT_E2E_STATIC_DIR: "Playwright runs only",
  BLUEPRINT_E2E_ALLOW_LIVE_FIREBASE: "Playwright runs only",
  BLUEPRINT_LOCAL_LAUNCH_SMOKE: "local launch smoke only; honoured only on a loopback BASE_URL",
  BASE_URL: "local launch smoke only (server/utils/launch-readiness.ts)",
  BLUEPRINT_LOCAL_WEBAPP_ROUTE_PROOF_AUTH_TOKEN: "local route proof; ignored when NODE_ENV is production",
  VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH: "local operator QA only",
  BLUEPRINT_ENV_FILE: "local .env bootstrap (server/config/bootstrap-env.ts)",
  PAPERCLIP_ENV_FILE: "local .env bootstrap (server/config/bootstrap-env.ts)",
  BLUEPRINT_DISABLE_LOCAL_ENV_BOOTSTRAP: "local .env bootstrap (server/config/bootstrap-env.ts)",
};

/** The drift found on 2026-12-12. A finding for the owner, not a decision: shrink it, never grow it. */
const KNOWN_TODAY = {
  /** In an example file, read by no code (the zod schema in server/config/env.ts and pass-through lists do not count). */
  inExampleFilesButReadNowhere: [
    "BLUEPRINT_CREATOR_TELEMETRY_RETENTION_DAYS", // named only in a comment of scripts/apply_firestore_ttl_policies.sh
    "NOTION_API_KEY", // server/config/env.ts schema and the smoke pass-through list only
    "NOTION_API_TOKEN", // as above
    "OPENAI_INBOUND_QUALIFICATION_REASONING_EFFORT", // no inbound_qualification lane in TASK_MODEL_SUFFIXES
    "VITE_GOOGLE_APP_ID",
    "VITE_GOOGLE_CLIENT_ID",
    "VITE_PUBLIC_POSTHOG_PROJECT_TOKEN", // scripts/verify-client-env.mjs allowlist only
  ],
  /** Read by server/ or client/src/, in neither example file. */
  readButInNeitherFile: [
    "ALLOWED_ORIGINS", "ANTHROPIC_BASE_URL", "ANTHROPIC_CUSTOM_HEADERS", "ANTHROPIC_EFFORT", "ANTHROPIC_TIMEOUT_MS",
    "API_BODY_LIMIT", "APP_URL", "BLUEPRINT_5XX_ALERT_MIN_RATIO", "BLUEPRINT_5XX_ALERT_THRESHOLD",
    "BLUEPRINT_5XX_ALERT_WINDOW_MS", "BLUEPRINT_ADMIN_EMAIL_ALLOWLIST", "BLUEPRINT_ADMIN_ROLE_DOC_FALLBACK",
    "BLUEPRINT_AGENT_EXECUTION_TTL_MS", "BLUEPRINT_AGENT_HEARTBEAT_TTL_MS", "BLUEPRINT_AGENT_RESERVATION_TTL_MS",
    "BLUEPRINT_ALL_AUTOMATION_ENABLED", "BLUEPRINT_ANTHROPIC_AGENT_MAX_OUTPUT_TOKENS",
    "BLUEPRINT_APPROVED_COMPANY_REMINDER", "BLUEPRINT_APPROVED_COMPANY_REMINDER_FROM",
    "BLUEPRINT_AUTOAGENT_SHADOW_PROVIDER", "BLUEPRINT_BETA_OPS_MONITOR_ENABLED", "BLUEPRINT_BETA_OPS_MONITOR_INTERVAL_MS",
    "BLUEPRINT_CALENDLY_URL", "BLUEPRINT_CAPTURE_BUCKET", "BLUEPRINT_CAPTURE_STORAGE_BUCKET",
    "BLUEPRINT_CITY_LAUNCH_FROM_EMAIL", "BLUEPRINT_CITY_LAUNCH_FROM_NAME", "BLUEPRINT_CITY_LAUNCH_REPLY_TO",
    "BLUEPRINT_CITY_LAUNCH_SENDER_VERIFICATION", "BLUEPRINT_DESCRIBED_JOB_NAME_CHECK",
    "BLUEPRINT_DISABLE_OPS_AUTOMATION_SCHEDULER", "BLUEPRINT_EMAIL_DELIVERY_REQUIRED", "BLUEPRINT_FIRESTORE_PREFER_REST",
    "BLUEPRINT_FOUNDER_EMAIL", "BLUEPRINT_FOUNDER_SLACK_USER_ID", "BLUEPRINT_HOSTED_SESSION_LIVE_PREFIX",
    "BLUEPRINT_HOSTED_SESSION_LIVE_TTL_SECONDS", "BLUEPRINT_HUMAN_BLOCKER_SLACK_USER_ID",
    "BLUEPRINT_INTAKE_OPS_NOTICE_ESCALATE_AFTER_MS", "BLUEPRINT_INTAKE_OPS_NOTICE_MAX_ATTEMPTS",
    "BLUEPRINT_INTAKE_OPS_NOTICE_RETRY_AFTER_MS", "BLUEPRINT_JOB_BRIEF_AT_POSTING",
    "BLUEPRINT_JOB_BRIEF_UNPROVEN_DAILY_LIMIT", "BLUEPRINT_JOB_SUMMARY_LINE", "BLUEPRINT_JOB_SUMMARY_REVIEW",
    "BLUEPRINT_OPENAI_AGENT_MAX_INFERENCE_COST_USD", "BLUEPRINT_OPENAI_AGENT_MAX_INPUT_TOKENS",
    "BLUEPRINT_OPS_EMAIL_ALLOWLIST", "BLUEPRINT_OUTBOX_BACKLOG_ALERT_AGE_MS", "BLUEPRINT_OUTBOX_BACKLOG_ALERT_COUNT",
    "BLUEPRINT_OUTBOX_HEALTH_STALLED_AGE_MS", "BLUEPRINT_PIPELINE_SYNC_REQUIRED", "BLUEPRINT_POSTER_KEY_SECRET",
    "BLUEPRINT_READINESS_REDIS_WAIVED", "BLUEPRINT_SESSION_UI_TOKEN_SECRET", "BLUEPRINT_SITE_TASK_BRIEF_READING_ENABLED",
    "BLUEPRINT_TRUST_CF_CONNECTING_IP", "BLUEPRINT_TRUST_PROXY_HOPS", "BLUEPRINT_WEBSITE_AGENTS_API_POLICY_JSON",
    "BLUEPRINT_WEBSITE_AGENTS_API_TASK_DIGESTS", "BLUEPRINT_WEBSITE_DEVELOPMENT_TEST_SITE_TASK_DIGESTS",
    "BLUEPRINT_WEBSITE_DEVELOPMENT_TEST_TASK_DIGESTS", "BLUEPRINT_WEBSITE_PREPARATION_FIRST_STATUS_ALERT_MS",
    "BLUEPRINT_WEBSITE_PREPARATION_STUCK_ALERT_MS", "BLUEPRINT_WORKER_HEARTBEAT_CHECK_ENABLED",
    "BLUEPRINT_WORKER_HEARTBEAT_ENABLED", "BLUEPRINT_WORKER_HEARTBEAT_STALE_AFTER_MS",
    "CAPTURE_LIFECYCLE_FORWARD_TIMEOUT_MS", "CAPTURE_UPLOAD_INTAKE_FORWARD_CLIENT_ID",
    "CAPTURE_UPLOAD_INTAKE_FORWARD_REQUIRED", "CAPTURE_UPLOAD_INTAKE_FORWARD_TIMEOUT_MS", "CODEX_AUTH_FILE",
    "CODEX_LOCAL_AVAILABLE", "CODEX_LOCAL_COMMAND", "COMPANY_MEDIA_DEADLINE_MS", "COMPANY_MEDIA_IDLE_TIMEOUT_MS",
    "CONTACT_TO", "FIREBASE_PROJECT_ID", "GEMINI_API_KEY", "GEMINI_VIDEO_MODEL", "GOOGLE_AI_STUDIO_API_KEY",
    "GOOGLE_APPLICATION_CREDENTIALS", "GOOGLE_GENAI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "GOOGLE_PLACES_API_KEY",
    "HEALTH_STATUS_TOKEN", "JOB_EVIDENCE_PIPELINE_URL", "LOG_LEVEL", "OPENAI_BASE_URL", "OPENCLAW_BASE_URL",
    "OPENCLAW_DEFAULT_MODEL", "PIPELINE_SYNC_ALLOWED_GCS_PREFIXES", "PIPELINE_SYNC_ALLOW_LEGACY_BEARER",
    "PIPELINE_SYNC_ALLOW_PLACEHOLDER_REQUESTS", "PIPELINE_SYNC_GCS_BUCKET", "PIPELINE_SYNC_MAX_CLOCK_SKEW_MS",
    "PIPELINE_SYNC_RATE_LIMIT_MAX", "PIPELINE_SYNC_RATE_LIMIT_WINDOW_MS", "RATE_LIMIT_AUTH_MAX",
    "RATE_LIMIT_AUTH_WINDOW_MS", "RATE_LIMIT_MAX", "RATE_LIMIT_PUBLIC_JOBS_MAX", "RATE_LIMIT_PUBLIC_JOBS_WINDOW_MS",
    "RATE_LIMIT_REDIS_COMMAND_TIMEOUT_MS", "RATE_LIMIT_WINDOW_MS", "RECONSTRUCTION_FORWARD_CLIENT_ID",
    "RECONSTRUCTION_FORWARD_TIMEOUT_MS", "RECONSTRUCTION_FORWARD_TOKEN", "RECONSTRUCTION_PIPELINE_BASE_URL",
    "RESEND_API_KEY_FILE", "ROBOT_EVAL_JOB_REQUEST_FORWARD_CLIENT_ID", "SELF_CAPTURE_BUNDLE_PLAN_BODY_LIMIT",
    "SELF_CAPTURE_MAX_BUNDLE_BYTES", "SELF_CAPTURE_MAX_BUNDLE_FILES", "SELF_CAPTURE_MAX_BUNDLE_SIDECAR_BYTES",
    "SELF_CAPTURE_MAX_PART_BYTES", "SELF_CAPTURE_MAX_UPLOAD_BYTES", "SITEMAP_LASTMOD_DATE",
    "SITE_COMPANY_RESEARCH_ENABLED", "SLACK_BOT_TOKEN", "SLACK_INBOUND_WEBHOOK_URL", "SOLUTIONS_OWNER_EMAIL",
    "TASK_EVALUATION_LAUNCH_FORWARD_RETRY_BASE_MS", "TASK_EVALUATION_LAUNCH_FORWARD_WORKER_INTERVAL_MS",
    "TASK_EVALUATION_LAUNCH_STORE_READINESS_CACHE_MS", "TASK_EVALUATION_RUN_FORWARD_TIMEOUT_MS",
    "TASK_EVALUATION_RUN_PLAN_URL", "VITE_ARRIVAL_SOURCE_TAB_STORAGE", "VITE_ENABLE_ERROR_TRACKING",
    "VITE_FIREBASE_DEBUG",
  ],
};

const anySource = (rel: string) => isSource(rel) || isShell(rel);
const configFiles = fs.readdirSync(ROOT).filter(file => /\.config\.[cm]?[jt]s$/.test(file));
/** Product code: what rule 1 searches for a read. */
const productReads = envReads([
  ...filesUnder("server", anySource), ...filesUnder("client/src", anySource), ...filesUnder("scripts", anySource), ...configFiles,
]).reads;
/** What the running server and site read: what rule 2 checks. */
const runtimeReads = envReads([...filesUnder("server", isSource), ...filesUnder("client/src", isSource)]).reads;

const examples = EXAMPLE_FILES.map(file => ({ file, ...exampleNames(file) }));
const named = new Set(examples.flatMap(example => [...example.active, ...example.commented]));
const isRead = (name: string) => productReads.has(name) || LANE_NAMES.has(name) || BUILT_FAMILIES.some(family => family.pattern.test(name));

const FIX_UNREAD = "Delete the line from the example file if the setting is dead (render:import-env pushes these files, "
  + "so ask the owner first), or read it in the code. A read the test cannot see goes in scripts/env/env-reads.ts.";
const FIX_UNNAMED = "Add it to render.optional.env.example (render.required.env.example if the service cannot run "
  + "without it) with a comment line, or, if Render never sets it, to NOT_RENDER_SETTINGS in this test with a few words why.";

describe("environment variable parity", () => {
  it("reads every variable the Render example files name", () => {
    const known = new Set(KNOWN_TODAY.inExampleFilesButReadNowhere);
    const problems = examples.flatMap(({ file, active, commented }) =>
      [...new Set([...active, ...commented])].filter(name => !isRead(name) && !known.has(name))
        .map(name => `${file} names ${name}, which no code in server/, client/src/ or scripts/ reads. ${FIX_UNREAD}`));
    expect(problems).toEqual([]);
  });

  it("names every variable the server and the site read in an example file", () => {
    const known = new Set(KNOWN_TODAY.readButInNeitherFile);
    const problems = [...runtimeReads].filter(([name]) => !named.has(name) && !(name in NOT_RENDER_SETTINGS) && !known.has(name))
      .map(([name, file]) => `${file} reads ${name}, which is in neither render.required.env.example nor render.optional.env.example. ${FIX_UNNAMED}`);
    expect(problems).toEqual([]);
  });

  it("lists in KNOWN_TODAY only drift that still exists", () => {
    const fixed = [
      ...KNOWN_TODAY.inExampleFilesButReadNowhere.filter(name => !named.has(name) || isRead(name)),
      ...KNOWN_TODAY.readButInNeitherFile.filter(name => named.has(name) || !runtimeReads.has(name)),
      ...Object.keys(NOT_RENDER_SETTINGS).filter(name => !runtimeReads.has(name)),
    ];
    expect(fixed.map(name => `${name} no longer drifts (or is no longer read). Take it off its list in scripts/env/env-parity.test.ts.`))
      .toEqual([]);
  });

  it("builds the per-lane and other templated names the way this test declares them", () => {
    const source = fs.readFileSync(path.join(ROOT, LANE_SOURCE), "utf8");
    const table = /const TASK_MODEL_SUFFIXES[^{]*\{([^}]*)\}/.exec(source)?.[1] ?? "";
    const declared = [...table.matchAll(/"([A-Z0-9_]+)_MODEL"/g)].map(match => match[1]);
    const problems = [
      ...LANE_TEMPLATES.filter(template => !source.includes(template.source))
        .map(template => `${LANE_SOURCE} no longer reads ${template.name("<LANE>")} as \`${template.source}\`. Update LANE_TEMPLATES here.`),
      ...(declared.join(",") === LANES.join(",") ? [] : [`TASK_MODEL_SUFFIXES in ${LANE_SOURCE} has lanes ${declared.join(", ")}; LANES here has ${LANES.join(", ")}. Make LANES match.`]),
      ...BUILT_FAMILIES.filter(family => !fs.readFileSync(path.join(ROOT, family.file), "utf8").includes(family.source))
        .map(family => `${family.file} no longer builds ${family.pattern} as \`${family.source}\`. Update BUILT_FAMILIES here.`),
    ];
    expect(problems).toEqual([]);
  });

  it("pins the same Node version in .nvmrc and package.json engines.node", () => {
    const nvmrc = fs.readFileSync(path.join(ROOT, ".nvmrc"), "utf8").trim().replace(/^v/, "");
    const engines = (JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as { engines?: { node?: string } }).engines?.node ?? "";
    const major = /^(\d+)(?:\.x)?$/.exec(engines)?.[1];
    expect(major, `package.json engines.node is "${engines}"; this test understands only "N" or "N.x". Pin one major, or teach the test the range.`).toBeDefined();
    expect(nvmrc.split(".")[0], `.nvmrc says ${nvmrc} but package.json engines.node allows ${engines}. Change one so they agree; CI reads .nvmrc (node-version-file).`)
      .toBe(major);
  });
});
