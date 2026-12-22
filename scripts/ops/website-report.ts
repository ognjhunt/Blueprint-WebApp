/** Read-only. Print aggregate results for the two most recent completed UTC days.
 * Run from the repository root with node --import tsx scripts/ops/website-report.ts.
 * A projection excludes playback, coordinates, contact data and free-form campaign fields.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { GoogleAuth } from "google-auth-library";
import type { MeasurementEvent } from "../../client/src/lib/measurementContract";
import { buildMeasurementReport } from "../../server/utils/measurementReport";

const day = 86_400_000;
const limit = 10_000;
const fields = ["id", "visitor", "session", "returning", "analytics", "at", "name", "page", "device",
  "depth", "activeMs", "target", "tags.source", "tags.ad"];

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

export function dailySummary(rows: Row[], start: number) {
  const records = rows.flatMap(row => row.document?.fields ? [row.document.fields] : []);
  const events = records.slice(0, limit).map(record => {
    const tags = record.tags?.mapValue?.fields;
    return {
      ...Object.fromEntries(Object.entries(record).map(([k,v]) => [
        k, v.integerValue !== undefined ? Number(v.integerValue) : v.stringValue ?? v.booleanValue,
      ])),
      tags: { source: tags?.source?.stringValue, ad: tags?.ad?.stringValue }, replay: false, marketing: false,
    } as MeasurementEvent;
  });
  const { from, truncated, totals, pages, clicks, interactions, funnel, typingFunnel, metaAds, devices, findings } =
    buildMeasurementReport({ events, truncated: records.length > limit, days: 1, now: start + day - 1 });
  if (records.length && !totals.sessions) throw new Error("Unrecognized measurement schema");
  if (!totals.sessions) return { dateUTC: from, status: "No consenting visits observed. Traffic and tracking status unknown." };
  return { dateUTC: from, truncated, totals, pages, clicks, interactions, funnel, typingFunnel, metaAds, devices,
    limitations: findings.slice(1) };
}

async function main() {
  const project = JSON.parse(readFileSync(".firebaserc", "utf8")).projects.default;
  const credentials = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "{}");
  if (project !== "blueprint-8c1ca" || credentials.project_id !== project ||
    !credentials.private_key || !credentials.client_email) throw new Error("Missing or mismatched credentials");
  const auth = new GoogleAuth({ credentials, scopes: ["https://www.googleapis.com/auth/datastore"] });
  const client = await auth.getClient();
  const url = "https://firestore.googleapis.com/v1/projects/" + project + "/databases/(default)/documents:runQuery";
  const today = Math.floor(Date.now() / day) * day;
  const results = [];
  for (const start of [today - day, today - 2 * day]) {
    const { data } = await client.request<Row[]>({ url, method: "POST", data: { structuredQuery: queryForDay(start) },
      retry: false, timeout: 25000 });
    results.push(dailySummary(data, start));
  }
  console.log(JSON.stringify(results, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    // Auth errors can contain a complete request including credentials.
    console.error("Website report unavailable. Check the project, read permission and network access.");
    process.exitCode = 1;
  });
}
