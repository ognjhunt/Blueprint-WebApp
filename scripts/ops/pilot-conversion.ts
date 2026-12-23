// Offline comparison with ads_get_customconversions filtered to this account and dataset.
// This module has no transport and never changes the shared ad set.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { META_EVENTS } from "../../client/src/lib/metaMeasurement";
import { numericAd, pilotAdSet, pilotCampaign } from "../../client/src/lib/paidSource";

export const pilot = {
  ad_account_id: "1507364114099301", dataset_id: "2179545846025358",
  campaign: pilotCampaign, adSet: pilotAdSet, event: META_EVENTS.check_completed,
} as const;
const snapshot = z.object({
  ad_account_id: z.literal(pilot.ad_account_id),
  dataset_id: z.literal(pilot.dataset_id),
  page_info: z.object({ has_next_page: z.literal(false), total_count: z.number().int().nonnegative() }),
  custom_conversions: z.array(z.object({
    id: z.string().regex(numericAd), is_archived: z.boolean().optional(),
    pixel_rule: z.string().nullish(), last_fired_time: z.string().nullish(),
  })),
});
const event = z.strictObject({ event: z.strictObject({ eq: z.literal(pilot.event) }) });
const exact = z.union([event, z.strictObject({ and: z.tuple([event]) }), z.strictObject({ or: z.tuple([event]) })]);

export function checkConversion(input: unknown, selectableId?: string) {
  const pending = (reason: string) => ({ ...pilot, reason, proposal: null });
  const parsed = snapshot.safeParse(input);
  if (!parsed.success || parsed.data.custom_conversions.length !== parsed.data.page_info.total_count)
    return pending("Check the account, dataset and complete conversion list.");
  const matches = parsed.data.custom_conversions.filter(row => {
    if (row.is_archived !== false || !row.pixel_rule) return false;
    try { return exact.safeParse(JSON.parse(row.pixel_rule)).success; } catch { return false; }
  });
  if (!matches.length) return pending("No confirmed active rule for the exact completed-check event. Review in Events Manager.");
  const match = matches.find(row => row.id === selectableId);
  if (!match) return pending("Confirm the exact conversion ID appears in the Website leads selector.");
  if (!match.last_fired_time || !Number.isFinite(Date.parse(match.last_fired_time)))
    return pending("Confirm a real event receipt in Events Manager.");
  return { ...pilot, lastFired: match.last_fired_time, proposal: {
    optimization_goal: "OFFSITE_CONVERSIONS", promoted_object: { custom_conversion_id: match.id },
  }};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = checkConversion(JSON.parse(readFileSync(0, "utf8")), process.argv[2]);
    console.log(JSON.stringify(result, null, 2));
    if (!result.proposal) process.exitCode = 2;
  } catch {
    console.error("Provide a local dataset-filtered conversion snapshot as JSON on stdin.");
    process.exitCode = 1;
  }
}
