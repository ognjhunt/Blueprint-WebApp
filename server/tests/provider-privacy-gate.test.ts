// @vitest-environment node
/**
 * The always-on data-class gate (provider-privacy.ts): its three tables, the
 * drift check against the Privacy Policy's own provider rows, and the gate at
 * every place a provider is chosen.
 */
import fs from "node:fs";
import { CITY_STATE_PRIVACY_VERSION, COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION,
  DEPLOYMENT_RECORD_VERSION, DESCRIBE_FIRST_VERSION, FULLSHIFT_NAME_VERSION, US_MEASUREMENT_PRIVACY_VERSION, MEET_WORDS_VERSION, NO_TESTED_ANSWER_VERSION, REGISTERED_NAME_VERSION, PERSONAL_LINKS_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION } from "../../client/src/lib/legalAcceptance";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LEGAL_PAGE_DIGESTS, PRIVACY_VERSION } from "../../client/src/lib/legalAcceptance";
import {
  LANE_DATA_CLASSES, NON_LANE_SENDS, PAGE_ROWS_WITHOUT_A_ROUTE, PRIVACY_POLICY_PROVIDER_ROWS, PROFILE_DATA_CLASSES, PROVIDER_DESTINATIONS,
  STRICTEST_PRIVACY_TABLE, assertPrivacyTableCoversVersion, privacyDecision, privacyDecisionForClasses, resolvePrivacyVersion,
} from "../agents/provider-privacy";
import { taskDefinitions } from "../agents/tasks";
import type { AgentProvider, AgentTaskKind } from "../agents/types";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const ALL_KINDS = Object.keys(taskDefinitions) as AgentTaskKind[];
const PROVIDERS = Object.keys(PROVIDER_DESTINATIONS) as AgentProvider[];

/** The provider rows of "AI, 3D processing and compute" as a legal page's source states them. */
function aiRowsOnPage(relativePath: string): Array<[string, string]> {
  const source = fs.readFileSync(path.join(repoRoot, relativePath), "utf8");
  const start = source.indexOf('category: "AI, 3D processing and compute"');
  expect(start, relativePath).toBeGreaterThan(-1);
  const end = source.indexOf("],\n  },", start);
  return [...source.slice(start, end).matchAll(/\["([^"]+)", "([^"]+)"\]/g)].map((match) => [match[1], match[2]]);
}

describe("the gate's tables", () => {
  it("has a data row for every lane in the task registry", () => {
    expect(Object.keys(LANE_DATA_CLASSES).sort()).toEqual([...ALL_KINDS].sort());
    for (const kind of ALL_KINDS) expect(LANE_DATA_CLASSES[kind].classes.length, kind).toBeGreaterThan(0);
  });

  it("names a receiving company for every provider id, and a policy row only for the named ones", () => {
    for (const provider of PROVIDERS) expect(PROVIDER_DESTINATIONS[provider].company.length, provider).toBeGreaterThan(0);
    expect(PROVIDERS.filter((provider) => PROVIDER_DESTINATIONS[provider].policy_row === null).sort())
      .toEqual(["acp_harness", "codex_local", "openclaw"]);
  });

  it("matches, word for word, the provider rows of every Privacy Policy version data can be held under", () => {
    for (const [version, entry] of Object.entries(PRIVACY_POLICY_PROVIDER_ROWS)) {
      const onPage = aiRowsOnPage(entry.page);
      expect(onPage.length, entry.page).toBeGreaterThan(0);
      expect(Object.fromEntries(onPage), `${version} ${entry.page}`)
        .toEqual(Object.fromEntries(Object.entries(entry.rows).map(([row, value]) => [row, value.words])));
      expect((LEGAL_PAGE_DIGESTS as Record<string, { version: string }>)[entry.page].version, entry.page).toBe(entry.same_text_as ?? version);
    }
    expect(PRIVACY_POLICY_PROVIDER_ROWS[PRIVACY_VERSION].page).toBe("client/src/pages/Privacy.tsx");
    // A provider's policy row exists on the page of every version.
    for (const provider of PROVIDERS) {
      const row = PROVIDER_DESTINATIONS[provider].policy_row;
      if (!row) continue;
      for (const entry of Object.values(PRIVACY_POLICY_PROVIDER_ROWS)) expect(entry.rows[row], `${provider} ${entry.page}`).toBeDefined();
    }
  });

  it("keeps a page row no website provider routes to only by a named exception, and it permits nothing", () => {
    const routed = new Set(PROVIDERS.map((provider) => PROVIDER_DESTINATIONS[provider].policy_row).filter(Boolean));
    for (const [version, entry] of Object.entries(PRIVACY_POLICY_PROVIDER_ROWS)) {
      for (const [row, value] of Object.entries(entry.rows)) {
        if (routed.has(row)) continue;
        expect(PAGE_ROWS_WITHOUT_A_ROUTE[row], `${version} ${row}: a row with no route needs a named exception`).toBeDefined();
        expect(value.classes, `${version} ${row}`).toEqual([]);
      }
    }
    // The DeepSeek row of 2026-11-13.1 is the row of 2026-11-12.2, word for word.
    expect(PRIVACY_POLICY_PROVIDER_ROWS[PRIVACY_VERSION].rows.DeepSeek)
      .toEqual(PRIVACY_POLICY_PROVIDER_ROWS["2026-11-12.2"].rows.DeepSeek);
    for (const provider of PROVIDERS) expect(PROVIDER_DESTINATIONS[provider].policy_row, provider).not.toBe("DeepSeek");
  });

  it("applies the version recorded on the data when known, and the strictest table when it is absent or unknown", () => {
    expect(resolvePrivacyVersion("2026-11-02.1")).toBe("2026-11-02.1");
    expect(resolvePrivacyVersion(NO_FACE_BLUR_VERSION)).toBe(NO_FACE_BLUR_VERSION);
    expect(resolvePrivacyVersion(NO_EARLY_TRIAL_VERSION)).toBe(NO_EARLY_TRIAL_VERSION);
    expect(resolvePrivacyVersion(LAUNCH_COPY_VERSION)).toBe(LAUNCH_COPY_VERSION);
    expect(resolvePrivacyVersion(CITY_STATE_PRIVACY_VERSION)).toBe(CITY_STATE_PRIVACY_VERSION);
    expect(resolvePrivacyVersion(COMPANY_APPLICATION_VERSION)).toBe(COMPANY_APPLICATION_VERSION);
    expect(resolvePrivacyVersion(NO_TESTED_ANSWER_VERSION)).toBe(NO_TESTED_ANSWER_VERSION);
    expect(resolvePrivacyVersion(DESCRIBE_FIRST_VERSION)).toBe(DESCRIBE_FIRST_VERSION);
    expect(resolvePrivacyVersion(MEET_WORDS_VERSION)).toBe(MEET_WORDS_VERSION);
    expect(resolvePrivacyVersion("not-a-version")).toBe(STRICTEST_PRIVACY_TABLE);
    expect(resolvePrivacyVersion(undefined)).toBe(STRICTEST_PRIVACY_TABLE);
    // The strictest table permits nothing that any known version refuses.
    for (const kind of ALL_KINDS) {
      for (const provider of PROVIDERS) {
        if (privacyDecision(provider, kind, STRICTEST_PRIVACY_TABLE).permitted) {
          for (const version of Object.keys(PRIVACY_POLICY_PROVIDER_ROWS)) {
            expect(privacyDecision(provider, kind, version).permitted, `${kind} ${provider} ${version}`).toBe(true);
          }
        }
      }
    }
  });

  it("fails at start-up, never per request, when the current Privacy version has no rows", () => {
    expect(() => assertPrivacyTableCoversVersion(PRIVACY_POLICY_PROVIDER_ROWS, PRIVACY_VERSION)).not.toThrow();
    expect(() => assertPrivacyTableCoversVersion({ [PRIVACY_VERSION]: {} }, "2099-01-01.1")).toThrow("privacy_table_missing_version: 2099-01-01.1");
  });
});

describe("the gate's decisions under every version", () => {
  const versions = Object.keys(PRIVACY_POLICY_PROVIDER_ROWS);
  const restricted = ["site_job_text", "job_records", "personal_info", "staff_tools", "site_frames", "site_video"] as const;

  it("never lets a provider whose destination the policy does not name receive restricted data, nor Anthropic under an older version", () => {
    for (const version of [...versions, STRICTEST_PRIVACY_TABLE]) {
      for (const kind of ALL_KINDS) {
        const sendsRestricted = LANE_DATA_CLASSES[kind].classes.some((dataClass) => (restricted as readonly string[]).includes(dataClass));
        // 2026-11-13.1, 2026-11-17.1, 2026-11-19.1, 2026-11-21.1, 2026-11-23.1, 2026-11-23.2, 2026-11-25.2, 2026-11-29.1,
        // 2026-12-01.1, 2026-12-09.1, 2026-12-15.1, 2026-12-23.1, 2026-12-23.2, 2027-01-02.1, 2027-01-02.2 and 2026-12-28.1 (none changes what a provider row permits) let Anthropic receive what OpenAI may.
        const providers = [PRIVACY_VERSION, PERSONAL_LINKS_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION, REGISTERED_NAME_VERSION, US_MEASUREMENT_PRIVACY_VERSION, FULLSHIFT_NAME_VERSION, DEPLOYMENT_RECORD_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-13.1"].includes(version) ? ["acp_harness", "openclaw", "codex_local"] as const
          : ["anthropic_agent_sdk", "acp_harness", "openclaw", "codex_local"] as const;
        for (const provider of providers) {
          if (sendsRestricted) expect(privacyDecision(provider, kind, version).permitted, `${version} ${kind} ${provider}`).toBe(false);
        }
      }
    }
  });

  it("under 2026-11-13.1, Anthropic may receive what OpenAI may for site data, and still not the staff thread or footage", () => {
    // 2026-11-17.1 (owner, 2026-11-17: only the face blurring leaves) permits what 2026-11-13.1 does, and 2026-11-19.1
    // (no early trial) has the rows of 2026-11-17.1 word for word. 2026-11-21.1 (launch copy, owner approval of
    // 2026-11-21) rewords the rows in plain words, and every row names the same kinds of data: it permits the same.
    // 2026-11-23.1 (a company sees the city, state and country of a job) has the rows of 2026-11-21.1 word for word, and
    // so do 2026-11-23.2 (a company applies; a site sees its name and website) and 2026-11-25.2 (our first look stays with
    // the site; a company answers Apply, Not a fit or Need more details). 2026-11-29.1 (the policy says what is live)
    // rewords OpenAI's row only, to name the steps that already run on OpenAI's API; every row names the same kinds of data.
    // 2026-12-01.1 (owner, 2026-12-01: "go with recs") rewords OpenAI's and Anthropic's rows only, to name reading the
    // public website of the company a site's work email names (`public_material`, which both rows name under every
    // version); every row names the same kinds of data, so it permits exactly what 2026-11-29.1 does.
    // 2026-12-09.1 (owner, 2026-12-09) rewords OpenAI's row only, to name reading a company's website when it asks us to
    // draft its offer; every row names the same kinds of data, so it permits exactly what 2026-12-01.1 does.
    // 2026-12-15.1 (owner, 2026-12-15: the documents call the company Fullshift) changes no row at all: its rows are those of
    // 2026-12-09.1, the same words and the same kinds of data, so it permits exactly what 2026-12-09.1 does.
    // 2026-12-23.1 (owner, 2026-12-22: website measurement starts on in the United States) changes no AI row either.
    // Neither does 2026-12-23.2 (owner, 2026-12-23: the company's new registered name). 2027-01-02.1 (approximate location of
    // a website visit; owner, 2026-12-24) takes the simulation out of the rows (owner, 2026-12-24: "Switch simulation off"),
    // and every row names the same kinds of data: it permits exactly what 2026-12-23.2 does. 2027-01-02.2 (one sentence about a
    // video; owner, 2026-12-24) changes no row. Neither does 2026-12-28.1 (what a personal link and a job check record; owner,
    // 2026-12-28).
    expect(PRIVACY_VERSION).toBe("2026-12-29.1");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[PRIVACY_VERSION].rows).toEqual(PRIVACY_POLICY_PROVIDER_ROWS[PERSONAL_LINKS_PRIVACY_VERSION].rows);
    expect(PRIVACY_POLICY_PROVIDER_ROWS[PERSONAL_LINKS_PRIVACY_VERSION].rows).toEqual(PRIVACY_POLICY_PROVIDER_ROWS[POSTED_VIDEO_PRIVACY_VERSION].rows);
    expect(PRIVACY_POLICY_PROVIDER_ROWS[POSTED_VIDEO_PRIVACY_VERSION].rows).toEqual(PRIVACY_POLICY_PROVIDER_ROWS[VISIT_LOCATION_PRIVACY_VERSION].rows);
    const noSimulation = PRIVACY_POLICY_PROVIDER_ROWS[VISIT_LOCATION_PRIVACY_VERSION].rows, registered = PRIVACY_POLICY_PROVIDER_ROWS[REGISTERED_NAME_VERSION].rows;
    expect(Object.keys(noSimulation)).toEqual(Object.keys(registered));
    for (const row of Object.keys(registered)) expect(noSimulation[row].classes, row).toEqual(registered[row].classes);
    expect(Object.keys(noSimulation).filter(row => noSimulation[row].words !== registered[row].words))
      .toEqual(["OpenAI", "Google Gemini", "Meta", "Anthropic", "World Labs", "Vast.ai"]);
    for (const row of ["OpenAI", "Google Gemini", "Anthropic"]) expect(noSimulation[row].words, row).not.toMatch(/simulation/i);
    for (const row of ["Meta", "World Labs", "Vast.ai"])
      expect(noSimulation[row].words, row).toMatch(/^Only for simulations started before January 2, 2027: /);
    for (const kind of ALL_KINDS) for (const provider of Object.keys(PROVIDER_DESTINATIONS))
      expect(privacyDecision(provider, kind, VISIT_LOCATION_PRIVACY_VERSION).permitted, `${kind} ${provider}`)
        .toBe(privacyDecision(provider, kind, REGISTERED_NAME_VERSION).permitted);
    expect(PRIVACY_POLICY_PROVIDER_ROWS[REGISTERED_NAME_VERSION].rows).toEqual(PRIVACY_POLICY_PROVIDER_ROWS[US_MEASUREMENT_PRIVACY_VERSION].rows);
    expect(PRIVACY_POLICY_PROVIDER_ROWS[US_MEASUREMENT_PRIVACY_VERSION].rows).toEqual(PRIVACY_POLICY_PROVIDER_ROWS[FULLSHIFT_NAME_VERSION].rows);
    expect(PRIVACY_POLICY_PROVIDER_ROWS[FULLSHIFT_NAME_VERSION].rows).toEqual(PRIVACY_POLICY_PROVIDER_ROWS[DEPLOYMENT_RECORD_VERSION].rows);
    for (const kind of ALL_KINDS) for (const provider of Object.keys(PROVIDER_DESTINATIONS))
      expect(privacyDecision(provider, kind, FULLSHIFT_NAME_VERSION).permitted, `${kind} ${provider}`)
        .toBe(privacyDecision(provider, kind, DEPLOYMENT_RECORD_VERSION).permitted);
    const record = PRIVACY_POLICY_PROVIDER_ROWS[DEPLOYMENT_RECORD_VERSION].rows, meetRows = PRIVACY_POLICY_PROVIDER_ROWS[MEET_WORDS_VERSION].rows;
    expect(Object.keys(record)).toEqual(Object.keys(meetRows));
    for (const row of Object.keys(meetRows)) expect(record[row].classes, row).toEqual(meetRows[row].classes);
    expect(Object.keys(record).filter(row => record[row].words !== meetRows[row].words)).toEqual(["OpenAI"]);
    expect(record.OpenAI.words).toBe(meetRows.OpenAI.words.replace(
      "with similar jobs, reading a deployment company's website when it applies,",
      "with similar jobs, reading a deployment company's website when it applies or asks us to draft its offer,"));
    for (const kind of ALL_KINDS) for (const provider of Object.keys(PROVIDER_DESTINATIONS))
      expect(privacyDecision(provider, kind, DEPLOYMENT_RECORD_VERSION).permitted, `${kind} ${provider}`)
        .toBe(privacyDecision(provider, kind, MEET_WORDS_VERSION).permitted);
    const meet = PRIVACY_POLICY_PROVIDER_ROWS[MEET_WORDS_VERSION].rows, described = PRIVACY_POLICY_PROVIDER_ROWS[DESCRIBE_FIRST_VERSION].rows;
    expect(Object.keys(meet)).toEqual(Object.keys(described));
    for (const row of Object.keys(described)) expect(meet[row].classes, row).toEqual(described[row].classes);
    expect(Object.keys(meet).filter(row => meet[row].words !== described[row].words)).toEqual(["OpenAI", "Anthropic"]);
    const SITE_WEBSITE = "reading the public website of the company a site's work email names";
    expect(meet.OpenAI.words).toBe(described.OpenAI.words.replace("when it applies, drafting replies", `when it applies, ${SITE_WEBSITE}, drafting replies`));
    expect(meet.Anthropic.words).toBe(described.Anthropic.words.replace("Also drafting and sorting internal work",
      `Also ${SITE_WEBSITE}, and drafting and sorting internal work`));
    for (const row of ["OpenAI", "Anthropic"]) expect(meet[row].classes, row).toContain("public_material");
    for (const kind of ALL_KINDS) for (const provider of Object.keys(PROVIDER_DESTINATIONS))
      expect(privacyDecision(provider, kind, MEET_WORDS_VERSION).permitted, `${kind} ${provider}`)
        .toBe(privacyDecision(provider, kind, DESCRIBE_FIRST_VERSION).permitted);
    expect(PRIVACY_POLICY_PROVIDER_ROWS[NO_TESTED_ANSWER_VERSION].rows).toEqual(PRIVACY_POLICY_PROVIDER_ROWS[LAUNCH_COPY_VERSION].rows);
    const live = PRIVACY_POLICY_PROVIDER_ROWS[DESCRIBE_FIRST_VERSION].rows, last = PRIVACY_POLICY_PROVIDER_ROWS[NO_TESTED_ANSWER_VERSION].rows;
    expect(Object.keys(live)).toEqual(Object.keys(last));
    for (const row of Object.keys(last)) expect(live[row].classes, row).toEqual(last[row].classes);
    expect(Object.keys(live).filter(row => live[row].words !== last[row].words)).toEqual(["OpenAI"]);
    // The name check and the summary line run for a job under 2026-11-29.1 exactly as under 2026-11-25.2, and no
    // provider is permitted anything under 2026-11-29.1 that it was not under 2026-11-25.2.
    for (const kind of ALL_KINDS) for (const provider of Object.keys(PROVIDER_DESTINATIONS))
      expect(privacyDecision(provider, kind, DESCRIBE_FIRST_VERSION).permitted, `${kind} ${provider}`)
        .toBe(privacyDecision(provider, kind, NO_TESTED_ANSWER_VERSION).permitted);
    for (const kind of ["free_text_redaction", "job_summary_line"] as const)
      for (const version of [DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION])
        expect(privacyDecision("openai_responses", kind, version).permitted, `${kind} ${version}`).toBe(true);
    expect(PRIVACY_POLICY_PROVIDER_ROWS[COMPANY_APPLICATION_VERSION].rows).toEqual(PRIVACY_POLICY_PROVIDER_ROWS[LAUNCH_COPY_VERSION].rows);
    expect(PRIVACY_POLICY_PROVIDER_ROWS[CITY_STATE_PRIVACY_VERSION].rows).toEqual(PRIVACY_POLICY_PROVIDER_ROWS[LAUNCH_COPY_VERSION].rows);
    expect(PRIVACY_POLICY_PROVIDER_ROWS[NO_EARLY_TRIAL_VERSION].rows).toEqual(PRIVACY_POLICY_PROVIDER_ROWS[NO_FACE_BLUR_VERSION].rows);
    const launch = PRIVACY_POLICY_PROVIDER_ROWS[LAUNCH_COPY_VERSION].rows, before = PRIVACY_POLICY_PROVIDER_ROWS[NO_EARLY_TRIAL_VERSION].rows;
    expect(Object.keys(launch)).toEqual(Object.keys(before));
    for (const row of Object.keys(before)) expect(launch[row].classes, row).toEqual(before[row].classes);
    expect(Object.keys(launch).filter(row => launch[row].words !== before[row].words))
      .toEqual(["OpenAI", "Google Gemini", "Meta", "Anthropic", "Vast.ai"]);
    // Every row permits the same; only Anthropic's words name the version they mean instead of "this version".
    const current = PRIVACY_POLICY_PROVIDER_ROWS[NO_FACE_BLUR_VERSION].rows, earlier = PRIVACY_POLICY_PROVIDER_ROWS["2026-11-13.1"].rows;
    expect(Object.keys(current)).toEqual(Object.keys(earlier));
    for (const row of Object.keys(earlier)) {
      expect(current[row].classes, row).toEqual(earlier[row].classes);
      expect(current[row].words, row).toBe(row === "Anthropic" ? earlier[row].words.replace("under this version of the policy or a later one",
        "under the version of this policy effective November 13, 2026, or a later one") : earlier[row].words);
    }
    expect(PRIVACY_POLICY_PROVIDER_ROWS[PERSONAL_LINKS_PRIVACY_VERSION].page).toBe("client/src/pages/PrivacyPrevious.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[POSTED_VIDEO_PRIVACY_VERSION].page).toBe("client/src/pages/PrivacyAnnouncedVideo.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[VISIT_LOCATION_PRIVACY_VERSION].page).toBe("client/src/pages/PrivacyAnnouncedLocation.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[REGISTERED_NAME_VERSION].page).toBe("client/src/pages/PrivacyRegistered.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[US_MEASUREMENT_PRIVACY_VERSION].page).toBe("client/src/pages/PrivacyOlder.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[FULLSHIFT_NAME_VERSION].page).toBe("client/src/pages/PrivacyFormer.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[DEPLOYMENT_RECORD_VERSION].page).toBe("client/src/pages/PrivacyPrior.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[MEET_WORDS_VERSION].page).toBe("client/src/pages/PrivacyPast.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[DESCRIBE_FIRST_VERSION].page).toBe("client/src/pages/PrivacyBygone.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[NO_TESTED_ANSWER_VERSION].page).toBe("client/src/pages/PrivacyLapsed.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[COMPANY_APPLICATION_VERSION].page).toBe("client/src/pages/PrivacyExpired.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[CITY_STATE_PRIVACY_VERSION].page).toBe("client/src/pages/PrivacyRetired.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[LAUNCH_COPY_VERSION].page).toBe("client/src/pages/PrivacyOutdated.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[NO_EARLY_TRIAL_VERSION].page).toBe("client/src/pages/PrivacyObsolete.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS[NO_FACE_BLUR_VERSION].page).toBe("client/src/pages/PrivacyDefunct.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS["2026-11-13.1"].page).toBe("client/src/pages/PrivacyOutmoded.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS["2026-11-12.2"].page).toBe("client/src/pages/PrivacyArchaic.tsx");
    expect(PRIVACY_POLICY_PROVIDER_ROWS["2026-11-12.1"].page).toBe("client/src/pages/PrivacyArchaic.tsx");
    for (const kind of ALL_KINDS) {
      const openAi = privacyDecision("openai_responses", kind, PRIVACY_VERSION).permitted;
      expect(privacyDecision("anthropic_agent_sdk", kind, PRIVACY_VERSION).permitted, kind).toBe(openAi);
    }
    expect(privacyDecision("anthropic_agent_sdk", "operator_thread", PRIVACY_VERSION).permitted).toBe(false);
    expect(privacyDecision("anthropic_agent_sdk", "site_video_evidence", PRIVACY_VERSION).permitted).toBe(false);
    // Lane resolution and failover run on the strictest table: Anthropic is not chosen for site data by a setting.
    expect(privacyDecision("anthropic_agent_sdk", "site_task_brief_reading").permitted).toBe(false);
  });

  it("does not break a lane whose provider today is one the policy permits for its data", () => {
    const today: Partial<Record<AgentTaskKind, AgentProvider>> = {
      robot_fit_ranking: "openai_responses", site_task_brief_reading: "openai_responses", site_task_follow_up: "openai_responses",
      site_video_evidence: "gemini_video", capture_video_privacy: "gemini_video", capture_coverage: "gemini_video",
    };
    for (const version of versions) {
      for (const [kind, provider] of Object.entries(today) as Array<[AgentTaskKind, AgentProvider]>) {
        expect(privacyDecision(provider, kind, version).permitted, `${version} ${kind} ${provider}`).toBe(true);
      }
    }
  });


  it("refuses the document reading through the OpenClaw gateway under every version", () => {
    for (const version of versions) {
      const send = NON_LANE_SENDS.ops_document_extraction;
      expect(privacyDecisionForClasses(send.provider, send.classes, version).permitted, version).toBe(false);
    }
  });

});

const KEYS = ["OPENAI_API_KEY", "OPENAI_BASE_URL", "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "ACP_HARNESS_URL", "OPENCLAW_BASE_URL",
  "DEEPSEEK_API_KEY", "ZAI_API_KEY", "OPENROUTER_API_KEY"];

describe("the gate wherever a provider is chosen for a lane", () => {
  let settingKeys: string[] = [];
  beforeEach(async () => {
    vi.resetModules();
    settingKeys = (await import("../agents/provider-config")).listProviderSettingKeys();
    for (const key of [...KEYS, ...settingKeys]) vi.stubEnv(key, "");
    vi.stubEnv("CODEX_LOCAL_AVAILABLE", "0");
    vi.resetModules();
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  async function lanes(env: Record<string, string>) {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    vi.resetModules();
    const config = await import("../agents/provider-config");
    return { config, resolved: Object.fromEntries((Object.keys(LANE_DATA_CLASSES) as AgentTaskKind[])
      .filter((kind) => !(kind in config.PINNED_TASK_PROVIDERS))
      .map((kind) => [kind, config.describeStructuredAutomationProvider(kind)])) };
  }

  it("a left-over removed key, Anthropic and no OpenAI key: no lane carrying site or personal data resolves to Anthropic", async () => {
    for (const leftOver of ["ZAI_API_KEY", "DEEPSEEK_API_KEY"]) {
      vi.unstubAllEnvs();
      for (const key of [...KEYS, ...settingKeys]) vi.stubEnv(key, "");
      vi.stubEnv("CODEX_LOCAL_AVAILABLE", "0");
      const { resolved } = await lanes({ ANTHROPIC_API_KEY: "x", [leftOver]: "x" });
      for (const [kind, resolution] of Object.entries(resolved)) {
        // Lanes of public material only (a company's own home page among them, and a site's company's) may go to Anthropic.
        if (kind === "robot_capability_extraction" || kind === "runtime_smoke_test" || kind === "company_website_check"
          || kind === "site_company_research") {
          expect(resolution.provider, kind).toBe("anthropic_agent_sdk"); continue;
        }
        if (kind === "operator_thread") { expect(resolution.fails_closed, kind).toBe("no_permitted_provider"); continue; }
        expect(resolution, `${leftOver} ${kind}`).toMatchObject({ provider: "openai_responses",
          fails_closed: "permitted_provider_not_configured" });
      }
    }
  });

  it("refuses every setting that names a provider the lane's data may not go to, and says why", async () => {
    const { resolved } = await lanes({ OPENAI_API_KEY: "x", ANTHROPIC_API_KEY: "x", ACP_HARNESS_URL: "http://harness.invalid",
      BLUEPRINT_STRUCTURED_AUTOMATION_PROVIDER: "acp_harness",
      BLUEPRINT_STRUCTURED_AUTOMATION_FALLBACK_PROVIDER: "anthropic_agent_sdk" });
    // The site's own task text: both global settings are refused and it stays on OpenAI.
    expect(resolved.site_task_brief_reading).toMatchObject({ provider: "openai_responses", reason: "global_selection" });
    expect(resolved.site_task_brief_reading.refused_settings).toHaveLength(2);
  });

  it("the pre-existing order (local Codex and the ACP harness ahead of OpenAI) can no longer take a site's job text", async () => {
    const { resolved } = await lanes({ OPENAI_API_KEY: "x", ACP_HARNESS_URL: "http://harness.invalid", CODEX_LOCAL_AVAILABLE: "1" });
    for (const kind of ["site_task_brief_reading", "robot_fit_ranking"]) {
      expect(resolved[kind].provider, kind).toBe("openai_responses");
    }
  });

});
