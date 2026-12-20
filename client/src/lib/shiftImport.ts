import { shiftFields, type ShiftFacts } from "./deploymentShifts";
import { isoDateMs } from "./finalTerms";

export const SHIFT_IMPORT_LIMIT = 32_768;
export const SHIFT_IMPORT_EXAMPLE = "date,shift,minutes,accepted,unit,rejects,downtime_minutes\n2026-12-10,1,480,720,orders,3,12";
export type ShiftImport = { facts: Partial<ShiftFacts>; date?: string; shift?: number; warnings: string[] };

// Only an explicit, bounded list of measurements can leave the parser. A receipt, a price or a
// column called "verified" cannot set the user's statements about payment, repeat work or proof.
type Key = Exclude<keyof ShiftFacts, "proof" | "repeat" | "paid"> | "date" | "shift";
type Pair = [string, string];
const labels = new Map<string, Key>();
function register(key: Key, aliases: string) {
  for (const alias of aliases.split("|")) labels.set(alias, key);
}
register("date", "date|shift date");
register("shift", "shift|shift number|shift no");
register("unit", "unit|unit type|unit of measure");
register("accepted", "accepted|accepted count|accepted units|units accepted|good units|good count|accepted output");
register("rejects", "rejects|rejected|rejected count|rejected units|units rejected|reject count");
register("manual", "manual|manual completions|manual units|completed by hand|completed manually");
register("interventions", "interventions|human interventions|intervention count");
register("crew", "crew|crew size|crew count");
register("testUnits", "test units|tested units|units tested");
register("testPassed", "test passed|tests passed|units passed");
register("service", "service|service type");
register("minutes", "duration|scheduled|scheduled shift|shift duration|shift length|scheduled duration");
register("assistanceMinutes", "assistance|human assistance|assist|human help|intervention time");
register("downtimeMinutes", "downtime|down time|equipment downtime");
register("setupMinutes", "setup|set up|installation|on site setup");
register("prepMinutes", "prep|preparation|off site prep|off site preparation");
register("crewMinutes", "crew time|labor");

const units = new Map<string, NonNullable<ShiftFacts["unit"]>>();
for (const unit of shiftFields.shape.unit.unwrap().options) {
  units.set(unit, unit);
  if (unit !== "other") units.set(unit + (unit === "box" ? "es" : "s"), unit);
}
const normalize = (value: string) => value.trim().replace(/(?<=[a-z])(?=[A-Z])/g, " ")
  .toLowerCase().replace(/[()_\s-]+/g, " ").trim();

// One physical row only. Reject broken quoting rather than shifting values between columns.
function row(line: string, separator: string) {
  const cells: string[] = [];
  let value = "", quoted = false, closed = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (line[i + 1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === separator) {
      cells.push(value.trim());
      value = "";
      closed = false;
    } else if (c === '"' && !value.trim() && !closed) quoted = true;
    else if (c === '"' || (closed && c.trim())) return null;
    else value += c;
  }
  return quoted ? null : [...cells, value.trim()];
}

function pairs(text: string): Pair[] | null {
  if (/^[{\[]/.test(text.trimStart())) {
    try {
      const raw = JSON.parse(text);
      if (Array.isArray(raw)) return null;
      const entries = Object.entries(raw);
      // JSON.parse keeps only the last occurrence of a duplicate property. In a flat object
      // there must be exactly one colon outside strings per key, even when a name is escaped.
      const syntax = text.replace(/"(?:[^"\\]|\\.)*"/g, "");
      if (syntax.split(":").length !== entries.length + 1 ||
        entries.some(([, v]) => v !== null && typeof v === "object")) return null;
      return entries.map(([label, value]) => [label, String(value ?? "")]);
    } catch { return null; }
  }
  const lines = text.split(/[\n\r]+/).filter(line => line.trim());
  const first = lines[0] ?? "";
  const separator = ["\t", ",", ";"].find(delimiter => first.includes(delimiter));
  if (separator && !/[:=\d]/.test(first)) {
    if (lines.length !== 2) return null;
    const keys = row(first, separator), values = row(lines[1], separator);
    if (!keys || !values || keys.length !== values.length) return null;
    return keys.map((key, i) => [key, values[i]]);
  }
  const result: Pair[] = [];
  for (const line of lines) {
    // Leave grouped counts intact. A second count after a comma needs its own label.
    for (const part of line.split(/;|,(?=\s*[a-z]|\s+\d[\d.,]*\s+[a-z])/i)) {
      const phrase = part.trim().replace(/\.$/, "");
      if (!phrase) continue;
      if (phrase.length > 160) { result.push(["", ""]); continue; }
      const named = phrase.match(/^([^:=]+?)\s*[:=]\s*(.*)$/) || phrase.match(/^([a-z][a-z _-]*?)\s+(\d.*)$/i);
      if (named) result.push([named[1], named[2]]);
      else {
        // "720 accepted orders" or "8 hours scheduled shift".
        const reversed = phrase.match(/^([\d.,]+)(?:\s+|-(?=hour|minute))([a-z][a-z _-]+)$/i);
        result.push(reversed ? [reversed[2], reversed[1]] : ["", ""]);
      }
    }
  }
  return result;
}

const timeUnit = /^(h|hrs?|hours?|m|mins?|minutes?)$/;
const scale = (word?: string) => word ? (word.startsWith("h") ? 60 : 1) : undefined;
const isDuration = (key: Key) => key === "minutes" || key.endsWith("Minutes");

/** A local draft for review. No logging, storage, network access or echo of unrecognized text. */
export function parseShiftImport(input: string): ShiftImport {
  const fail = (warning: string): ShiftImport => ({ facts: {}, warnings: [warning] });
  if (input.length > SHIFT_IMPORT_LIMIT) return fail("Use one shift summary under 32,768 characters.");
  const fields = pairs(input.replace(/^\uFEFF/, ""));
  if (!fields) return fail("Use one shift only. Check the headings, date and row format.");
  const values = new Map<Key, number | string>();
  const invalid = new Set<Key>();
  let ignored = false;
  const put = (key: Key, value: string | number | undefined) => {
    if (value === undefined || (values.has(key) && values.get(key) !== value)) invalid.add(key);
    else values.set(key, value);
  };
  for (const [label, value] of fields) {
    const raw = value.trim();
    if (!raw && label) continue;
    const words = normalize(label).split(" ");
    const time = words.findIndex(w => timeUnit.test(w));
    const labelScale = time < 0 ? undefined : scale(words.splice(time, 1)[0]);
    const name = words.join(" ");
    const count = name.match(/^(accepted|rejected|manual) (?:robot completed )?(\w+)$/);
    const unitFirst = name.match(/^(?:additional )?(\w+) (accepted|rejected|completed manually|completed by hand)$/);
    const countedUnit = units.get(count?.[2] ?? unitFirst?.[1] ?? "");
    const kind = count?.[1] ?? unitFirst?.[2];
    let key = labels.get(name);
    if (countedUnit) key = kind === "accepted" ? "accepted" : kind === "rejected" ? "rejects" : "manual";
    if (labelScale && (!name || name === "shift")) key = "minutes";
    if (labelScale && name === "crew") key = "crewMinutes";
    if (!key || (labelScale && !isDuration(key))) { ignored = true; continue; }
    if ((key === "date" || key === "shift") && values.has(key)) return fail("Use just one shift at a time.");
    if (key === "date") { put(key, isoDateMs(raw) !== null ? raw : undefined); continue; }
    if (key === "unit") { put(key, units.get(normalize(raw))); continue; }
    if (key === "service") { put(key, /^(none|onsite|remote)$/i.test(raw) ? raw.toLowerCase() : undefined); continue; }
    const match = raw.toLowerCase().match(/^((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?)\s*([a-z]*)$/);
    if (!match) { invalid.add(key); continue; }
    const suffix = match[2], valueScale = timeUnit.test(suffix) ? scale(suffix) : undefined;
    if (isDuration(key)) {
      if ((!labelScale && !valueScale) || (suffix && !valueScale) || (labelScale && valueScale && labelScale !== valueScale)) {
        invalid.add(key); continue;
      }
    } else if (suffix && !((key === "accepted" || key === "rejects" || key === "manual") && (units.has(suffix) || suffix === "units"))) {
      invalid.add(key); continue;
    }
    const n = Number(match[1].replace(/,/g, "")) * (labelScale ?? valueScale ?? 1);
    if (key === "shift" ? !Number.isInteger(n) || n < 1 || n > 6 : !shiftFields.shape[key].safeParse(n).success) {
      invalid.add(key); continue;
    }
    put(key, n);
    if (countedUnit) put("unit", countedUnit);
    if (units.has(suffix)) put("unit", units.get(suffix));
  }
  if (invalid.has("date") || invalid.has("shift")) return fail("Use a single date in YYYY-MM-DD and a shift number from 1 to 6.");
  if (invalid.has("unit")) {
    invalid.add("accepted"); invalid.add("manual"); invalid.add("rejects");
  }
  if (values.has("testPassed") && (invalid.has("testUnits") || !values.has("testUnits") || values.get("testPassed")! > values.get("testUnits")!))
    invalid.add("testPassed");
  for (const key of ["assistanceMinutes", "downtimeMinutes"] as const)
    if (values.has(key) && values.has("minutes") && values.get(key)! > values.get("minutes")!) invalid.add(key);
  for (const key of invalid) values.delete(key);
  if (!values.size) return fail("No usable shift figures found. Try a labeled summary or a single row with headings.");
  const { date, shift, ...facts } = Object.fromEntries(values);
  const warnings: string[] = [];
  if (invalid.size) warnings.push("Some figures conflict or are outside the allowed range. Check the blank fields.");
  if (ignored) warnings.push("Unrecognized fields were skipped.");
  if (facts.manual && facts.accepted !== undefined) warnings.push("Check that accepted units exclude work completed by hand.");
  return { facts, ...(date ? { date: String(date) } : {}), ...(shift ? { shift: Number(shift) } : {}), warnings };
}
