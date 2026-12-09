/**
 * Running a screened site task against the registry.
 *
 * ## Only for a site that cleared the screen
 *
 * Matching a blocked site is work with no consumer: the reply it gets names the
 * failed condition and does not mention teams, and running the matcher anyway
 * would put a list of candidates on a record that must not imply one. So this
 * returns null for anything but `qualified`.
 *
 * ## Quotable figures only
 *
 * Candidates are built with `toMatchCandidate`, which strips every field graded
 * `inferred` before the matcher sees it. A team whose payload we only guessed
 * at therefore reads as `provisional` rather than as a confirmed match, and
 * cannot be counted in an email. That is the whole provenance rule expressed in
 * one call, and it is why the email can say "clears" and mean it.
 *
 * ## Fit counts are not supply counts
 *
 * `matchedCount` counts registry rows whose robot clears the site's
 * constraints, prospects included. It is internal ops data. Anything a site
 * reads uses `supplyMatchedCount`: matched teams that have also agreed, on
 * record, to evaluate and pilot (`robotTeamSupply`).
 */
import {
  matchRobotTeam,
  summariseMatches,
  type MatchSummary,
  type SiteRequirement,
} from "../../client/src/lib/robotMatch";
import { logger } from "../logger";
import type { InboundRequest } from "../types/inbound-request";
import { storedCityOf } from "./typedPlaceState";
import { listMatchableRobotTeams, toMatchCandidate } from "./robotTeamRegistry";
import { gateAnswersOnFile } from "./gateAnswersOnFile";
import { sceneScreenGateEnded } from "./sceneScreenGate";

/** A compact, storable record of a match run, for a reviewer and for the email. */
export interface SiteMatchSummaryRecord {
  /** Capability fit only, prospects included. Internal; never shown to a site. */
  matchedCount: number;
  /** Matched teams with a complete supply agreement. The only count a site may see. */
  supplyMatchedCount: number;
  supplyMatchedTeamIds: string[];
  provisionalCount: number;
  ruledOutCount: number;
  matchedTeamIds: string[];
  provisionalTeamIds: string[];
  commonBlockers: { scaleId: string; label: string; count: number }[];
  evaluatedAt: string;
}

export function toSiteRequirement(request: InboundRequest): SiteRequirement {
  return {
    spec: (request.request.siteTaskSpec || {}) as Record<string, string>,
    serviceArea: gateAnswersOnFile(request).serviceArea ?? null,
    location: {
      // A stored record holds the location encrypted; read that as unknown
      // rather than handing the matcher an object it would try to split.
      label: typeof request.request.siteLocation === "string" ? request.request.siteLocation || null : null,
      city: storedCityOf(request.request.siteLocationMetadata),
      state: request.request.siteLocationMetadata?.state ?? null,
      country: request.request.siteLocationMetadata?.country
        || (request.request.capture_region === "us" ? "US" : null),
    },
    // The site intake has no task-family dropdown, only prose, so this stays
    // null rather than being inferred. `compareTaskFamily` treats it as unknown
    // and ranks on it only when both sides have actually answered.
    taskFamily: null,
  };
}

export function summariseForStorage(summary: MatchSummary): SiteMatchSummaryRecord {
  return {
    matchedCount: summary.matched.length,
    supplyMatchedCount: summary.supply.length,
    supplyMatchedTeamIds: summary.supply.map((result) => result.robotTeamId),
    provisionalCount: summary.provisional.length,
    ruledOutCount: summary.ruledOut.length,
    matchedTeamIds: summary.matched.map((result) => result.robotTeamId),
    provisionalTeamIds: summary.provisional.map((result) => result.robotTeamId),
    commonBlockers: [...summary.commonBlockers],
    evaluatedAt: new Date().toISOString(),
  };
}

/**
 * Match one screened request against every team we would put in front of a site.
 *
 * Returns null when there is nothing to match — a site that did not clear the
 * screen, or an empty registry. An empty registry deliberately does not produce
 * a "nobody matched" result: that sentence would be true and useless, and it
 * would read to a site as a judgement about their task rather than about our
 * list being empty.
 */
export async function runSiteMatch(
  request: InboundRequest,
): Promise<MatchSummary | null> {
  // A robot team's own submission is not a site, however well it screened.
  // Without this the registry was matched against a robot team's spec answers
  // and the team received a reply counting how many robot teams clear its
  // constraints -- nonsense, sent to the wrong audience, and produced purely
  // because both buyer types share one intake and one triage function.
  if (request.request?.buyerType === "robot_team") return null;

  // The screen gates nothing for a job uploaded after the owner's decision of
  // 2026-11-11; older jobs still need `qualified`.
  if (request.site_task_triage?.disposition !== "qualified"
    && !sceneScreenGateEnded(request as unknown as Record<string, any>, request.requestId)) return null;

  const teams = await listMatchableRobotTeams();
  if (!teams.length) {
    logger.info(
      { requestId: request.requestId },
      "Site cleared the screen but the robot-team registry is empty; no match run",
    );
    return null;
  }

  const site = toSiteRequirement(request);
  const results = teams.map((team) => matchRobotTeam(site, toMatchCandidate(team)));
  const summary = summariseMatches(results);

  logger.info(
    {
      requestId: request.requestId,
      matched: summary.matched.length,
      supply: summary.supply.length,
      provisional: summary.provisional.length,
      ruledOut: summary.ruledOut.length,
    },
    "Site match run completed",
  );

  return summary;
}
