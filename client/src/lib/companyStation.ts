import { z } from "zod";

// These are model names and software releases, never serial numbers, paths or connection details.
export const STATION_FIELDS = {
  robot: "Robot model",
  tool: "Tool or gripper",
  overheadCamera: "Overhead camera",
  sideCamera: "Side camera",
  wristCamera: "Wrist camera",
  controller: "Controller",
  computer: "Computer",
  firmware: "Firmware version",
  sdk: "SDK and version",
  policy: "Policy and version",
} as const;
export type StationField = keyof typeof STATION_FIELDS;
export const STATION_KEYS = Object.keys(STATION_FIELDS) as StationField[];
export const STATION_IMPORT_LIMIT = 64 * 1024;
export const STATION_FIELD_LIMIT = 56;

const identifier = /\b(?:serial(?:number)?|s-?n|ip|password|token|secret|key|id|uuid|host|credential)(?:\b|_|\d)|\d{7}|[a-z0-9]{22}/i;
const address = /\d+\.\d+\.\d+\.\d+|[a-z]{2,}\.[a-z]{2,}|\b(?:[a-f0-9]{2}[-. ]){5}[a-f0-9]{2}\b/i;
const label = z.string().trim().min(1).max(STATION_FIELD_LIMIT)
  .regex(/^[a-z0-9][a-z0-9 ._+()-]*$/i)
  .refine(value => !identifier.test(value) && !address.test(value));
const model = label.refine(value => /[a-z]/i.test(value));
export const stationConfigSchema = z.object({
  robot: model,
  tool: model.optional(),
  overheadCamera: model.optional(),
  sideCamera: model.optional(),
  wristCamera: model.optional(),
  controller: model.optional(),
  computer: model.optional(),
  firmware: label.optional(),
  sdk: label.optional(),
  policy: label.optional(),
}).strict();

export const stationSaveSchema = z.object({
  version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1),
  config: stationConfigSchema.nullable(),
  attachToReports: z.boolean(),
}).strict().refine(input => input.config || !input.attachToReports);
export type StationConfig = z.infer<typeof stationConfigSchema>;
export type PrivateStation = z.infer<typeof stationSaveSchema>;

/** Parse one flat JSON object locally, discarding everything outside the visible fields. */
export function stationImport(text: string): { config: StationConfig; omitted: number } | null {
  if (text.length > STATION_IMPORT_LIMIT) return null;
  let source: unknown;
  try { source = JSON.parse(text); } catch { return null; }
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  const input = source as Record<string, unknown>;
  const fields: Partial<StationConfig> = {};
  for (const key of STATION_KEYS) {
    if (!Object.hasOwn(input, key)) continue;
    const parsed = stationConfigSchema.shape[key].safeParse(input[key]);
    if (parsed.success) fields[key] = parsed.data;
  }
  const result = stationConfigSchema.safeParse(fields);
  return result.success ? { config: result.data, omitted: Object.keys(input).length - Object.keys(result.data).length } : null;
}
