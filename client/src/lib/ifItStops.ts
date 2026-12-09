/**
 * "If it stops" (spec 2026-12-09, "Shared lists"): what a deployment company says happens when its robot stops at the
 * site, in three optional parts, each a fixed choice with its own sentence. Read by the client and the server. Any part
 * may be left out; a part left out has no sentence, and an object with none is dropped. No form error for a part left
 * empty, and an unknown code is dropped, never refused.
 */

export const IF_IT_STOPS_ANSWER = [
  { code: "within_2_hours", sentence: "A person answers within 2 hours on working days." },
  { code: "same_working_day", sentence: "A person answers the same working day." },
  { code: "next_working_day", sentence: "A person answers by the next working day." },
] as const;
export const IF_IT_STOPS_ON_SITE = [
  { code: "same_working_day", sentence: "On site the same working day." },
  { code: "next_working_day", sentence: "On site by the next working day." },
  { code: "within_3_working_days", sentence: "On site within 3 working days." },
  { code: "remote_only", sentence: "Fixed remotely; no visit is promised." },
] as const;
export const IF_IT_STOPS_PAY = [
  { code: "not_for_stopped_days", sentence: "The site does not pay for days the robot is stopped." },
  { code: "unchanged", sentence: "What the site pays does not change while the robot is stopped." },
] as const;

export interface IfItStops {
  answer?: (typeof IF_IT_STOPS_ANSWER)[number]["code"];
  onSite?: (typeof IF_IT_STOPS_ON_SITE)[number]["code"];
  pay?: (typeof IF_IT_STOPS_PAY)[number]["code"];
}

export const IF_IT_STOPS_LABEL = "If it stops";

/** The three parts in the order their sentences are joined, each with its list. */
export const IF_IT_STOPS_PARTS = [
  { key: "answer", list: IF_IT_STOPS_ANSWER },
  { key: "onSite", list: IF_IT_STOPS_ON_SITE },
  { key: "pay", list: IF_IT_STOPS_PAY },
] as const;

/** Known codes only; `undefined` when none of the three is set. */
export function sanitizeIfItStops(value: unknown): IfItStops | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const { key, list } of IF_IT_STOPS_PARTS) {
    const code = raw[key];
    if (typeof code === "string" && list.some(item => item.code === code)) out[key] = code;
  }
  return Object.keys(out).length ? out as IfItStops : undefined;
}

/** The sentences of the parts that are set, in the order answer, onSite, pay. */
export function ifItStopsSentences(value: IfItStops): string[] {
  return IF_IT_STOPS_PARTS.flatMap(({ key, list }) => {
    const item = (list as ReadonlyArray<{ code: string; sentence: string }>).find(entry => entry.code === value[key]);
    return item ? [item.sentence] : [];
  });
}

/** `ifItStopsSentences` joined with one space. */
export function ifItStopsText(value: IfItStops): string {
  return ifItStopsSentences(value).join(" ");
}
