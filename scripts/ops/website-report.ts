/** Read-only. Print aggregate results for the two most recent completed UTC days.
 * Run from the repository root with node --import tsx scripts/ops/website-report.ts.
 * A projection excludes playback, coordinates, contact data and job details. Campaign tags are used for grouping and QA exclusions only.
 * Counts are of likely human visits; `traffic` says what was left out and why.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { GoogleAuth } from "google-auth-library";
import { Firestore } from "firebase-admin/firestore";
import { readAdEntries } from "../../server/utils/adEntries";
import { applyStaffClassifications } from "../../server/utils/measurementQa";
import type { MeasurementEvent } from "../../client/src/lib/measurementContract";
import type { AdEntry } from "../../client/src/types/measurementReport";
import { buildMeasurementReport } from "../../server/utils/measurementReport";

const day = 86_400_000;
const limit = 10_000;
const fields = ["id", "visitor", "session", "returning", "analytics", "at", "name", "page", "device",
  "depth", "activeMs", "target", "cityProvided", "internalTest", "internalReason", "origin", "place.country", "place.region", "place.city", "tags.medium", "tags.source", "tags.placement", "tags.revision", "tags.asset", "tags.ad", "tags.adset", "tags.campaign"];

type Field = { integerValue?: string; stringValue?: string; booleanValue?: boolean; mapValue?: { fields?: Record<string, Field> } };
type Row = { document?: { fields?: Record<string, Field> } };

export function queryForDay(start: number) {
  return {
    select: { fields: fields.map(fieldPath => ({ fieldPath })) },
    from: [{ collectionId: "websiteMeasurements" }],
    where: { compositeFilter: { op: "AND", filters: [
      { fieldFilter: { field: { fieldPath: "at" }, op: "GREATER_THAN_OR_EQUAL", value: { integerValue: String(start) } } },
      { fieldFilter: { field: { fieldPath: "at" }, op: "LESS_THAN", value: { integerValue: String(start + day) } } },
    ] } },
    orderBy: [{ field: { fieldPath: "at" }, direction: "DESCENDING" }], limit: limit + 1,
  };
}

function readRows(rows: Row[]) {
  const records = rows.flatMap(row => row.document?.fields ? [row.document.fields] : []);
  const events = records.slice(0, limit).map(record => {
    const tags = record.tags?.mapValue?.fields;
    const place = record.place?.mapValue?.fields;
    return {
      ...Object.fromEntries(Object.entries(record).map(([k,v]) => [
        k, v.integerValue !== undefined ? Number(v.integerValue) : v.stringValue ?? v.booleanValue,
      ])),
      place: place && { country: place.country?.stringValue, region: place.region?.stringValue, city: place.city?.stringValue },
      tags: { source: tags?.source?.stringValue, medium: tags?.medium?.stringValue, placement: tags?.placement?.stringValue, revision: tags?.revision?.stringValue, asset: tags?.asset?.stringValue, ad: tags?.ad?.stringValue, adset: tags?.adset?.stringValue,
        campaign: tags?.campaign?.stringValue }, replay: false, marketing: false,
    } as MeasurementEvent;
  });
  return { events, truncated: records.length > limit };
}

export function dailySummary(rows: Row[], start: number) {
  return summarize(readRows(rows), start);
}

function summarize(sample: { events: MeasurementEvent[]; truncated: boolean }, start: number, results: readonly AdEntry[] | null = []) {
  const { from, truncated, analysis, totals, pages, clicks, interactions, funnel, typingFunnel, metaAds, devices, findings,
    traffic, paid, places, placesKnown } = buildMeasurementReport({ ...sample, days: 1, now: start + day - 1, results: results ?? [] });
  const sessions = traffic.human + traffic.internal.sessions + traffic.automated.sessions;
  if (sample.events.length && !sessions) throw new Error("Unrecognized measurement schema");
  const [waitlist] = analysis.waitlistSignup;
  const verification = analysis.signup[2];
  const automated = traffic.automated.sessions;
  const guidance = truncated ? "Partial day sample. Do not compare conversion rates."
    : automated && automated >= traffic.human ? "At least half of the visits that were not ours are suspected automated. Conversion rates for this day are not a baseline."
    : waitlist.eligible > waitlist.reached ? "Review waitlist completion. Missing joins can reflect consent, timing or a visit that ended before signup."
    : verification.eligible > verification.reached ? "Review historical verification. Missing confirmations can reflect delivery, consent, timing or a visit that ended before verification."
    : !totals.waitlistJoined && !totals.verified ? "No measured waitlist signup or verification."
    : "Review the signup paths and unknown sources before comparing ads.";
  return { dateUTC: from, truncated, excluded: analysis.excluded, traffic, paid,
    ...(results ? {} : { paidNote: "Meta's results on file could not be read, so no visit is confirmed for this day." }),
    places, placesKnown,
    // The licence of the place data asks for this wherever places are shown.
    ...(placesKnown ? { placeSource: "IP Geolocation by DB-IP (https://db-ip.com)" } : {}),
    ...(traffic.human ? {} : { status: "No likely human visits observed. Real visitor traffic and tracking status unknown." }),
    ...(sessions ? { analysis, guidance, totals, pages, clicks, interactions, funnel, typingFunnel, metaAds, devices,
      limitations: findings.slice(1) } : {}) };
}

export function compareDays(latest: ReturnType<typeof dailySummary>, previous: ReturnType<typeof dailySummary>) {
  if (!latest.totals || !previous.totals || latest.truncated || previous.truncated) return null;
  return { sessions: latest.totals.sessions - previous.totals.sessions, checks: latest.totals.checks - previous.totals.checks,
    waitlistJoined: latest.totals.waitlistJoined - previous.totals.waitlistJoined,
    verified: latest.totals.verified - previous.totals.verified,
    unknownSource: latest.analysis!.attribution.unknown.sessions - previous.analysis!.attribution.unknown.sessions,
    suspectedAutomated: latest.traffic.automated.sessions - previous.traffic.automated.sessions,
    internal: latest.traffic.internal.sessions - previous.traffic.internal.sessions };
}

export async function completedDays(now: number, read: (query: ReturnType<typeof queryForDay>) => Promise<Row[]>,
  classify: (events: MeasurementEvent[]) => Promise<MeasurementEvent[]> = async events => events,
  adResults: (start: number) => Promise<AdEntry[]> = async () => []) {
  const today = Math.floor(now / day) * day;
  const results = [];
  for (const start of [today - day, today - 2 * day]) {
    const sample = readRows(await read(queryForDay(start)));
    results.push(summarize({ ...sample, events: await classify(sample.events) }, start,
      // Without them the day still counts; only the paid visits stay unconfirmed.
      await adResults(start).catch(() => null)));
  }
  const [latest, previous] = results;
  return [{ ...latest, changeVsPriorDay: compareDays(latest, previous) }, previous] as const;
}

/** Meta's results as staff entered them for exactly this UTC day, if they did. */
export const adResultsFor = (db: Firestore) => async (start: number) =>
  (await readAdEntries(db, { start, end: start + day, from: "", until: "", zone: "UTC" })).entries;

async function main() {
  const project = JSON.parse(readFileSync(".firebaserc", "utf8")).projects.default;
  const credentials = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "{}");
  if (project !== "blueprint-8c1ca" || credentials.project_id !== project ||
    !credentials.private_key || !credentials.client_email) throw new Error("Missing or mismatched credentials");
  const auth = new GoogleAuth({ credentials, scopes: ["https://www.googleapis.com/auth/datastore"] });
  const client = await auth.getClient();
  const url = "https://firestore.googleapis.com/v1/projects/" + project + "/databases/(default)/documents:runQuery";
  const db = new Firestore({ projectId: project, credentials, preferRest: true });
  const now = Date.now();
  // The read-only CLI runs outside the server. Resolve historical outcome IDs with
  // production signing rules, even when the caller's NODE_ENV is development.
  const env = { ...process.env, NODE_ENV: "production" };
  const results = await completedDays(now, async structuredQuery => {
    const { data } = await client.request<Row[]>({ url, method: "POST", data: { structuredQuery },
      retry: false, timeout: 25000 });
    return data;
  }, events => applyStaffClassifications(db, events, now, env),
  adResultsFor(db));
  console.log(JSON.stringify(results, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    // Auth errors can contain a complete request including credentials.
    console.error("Website report unavailable. Check the project, read permission and network access.");
    process.exitCode = 1;
  });
}
