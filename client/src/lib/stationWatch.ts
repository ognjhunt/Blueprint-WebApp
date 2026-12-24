import { z } from "zod";

const count = z.number().int().min(0).max(10_000_000);
const time = z.number().int().positive().max(8640000000000000);

/** What a station says about once a minute: fixed words, counts and times only. */
export const watchReport = z
  .object({
    at: time,
    until: time.nullable(),
    state: z.enum(["running", "paused", "by hand", "fault", "unknown"]),
    incidents: z
      .array(
        z
          .object({
            id: z.string().regex(/^[A-Za-z0-9-]{1,60}$/),
            kind: z.string().regex(/^[a-z_]{1,40}$/),
            level: z.enum(["danger", "now", "today"]),
            opened: time,
            step: z.enum(["open", "owned", "checking", "release"]),
            again: z.number().int().min(0).max(1000),
            held: z.boolean(),
          })
          .strict(),
      )
      .max(20),
    held: count.nullable(),
    cameras: z
      .array(
        z
          .object({
            view: z.enum(["overhead", "side", "wrist", "other"]),
            state: z.enum(["fine", "trouble", "cannot tell"]),
          })
          .strict(),
      )
      .max(12),
    round: z.object({ at: time, passed: count, failed: count, unknown: count }).strict().nullable(),
  })
  .strict()
  .refine(
    (p) =>
      new Set(p.incidents.map((i) => i.id)).size === p.incidents.length &&
      p.incidents.every((i) => i.opened <= p.at),
  );
export type WatchReport = z.infer<typeof watchReport>;
export type Incident = WatchReport["incidents"][number];

/** The shift's own facts. Another part of Station counts them, so they are never checked against the other totals. */
export const watchFacts = z
  .object({
    needed: count.nullable(),
    alone: count.nullable(),
    by_person: count,
    held: count,
    help: z.object({ here: count, afar: count, unsaid: count, seconds: count }).strict().nullable(),
    time: z
      .object({
        working: count,
        site: count,
        idle: count,
        stopped: count,
        by_hand: count,
        planned: count,
        unknown: count,
      })
      .strict()
      .refine((t) => Object.values(t).reduce((sum, s) => sum + s, 0) <= 1560 * 60)
      .nullable(),
    back: z.object({ middle: count, longest: count, times: count }).strict().nullable(),
  })
  .strict();
export type WatchFacts = z.infer<typeof watchFacts>;

/** What the cameras and the last check say, in one word: nothing at all when they are fine. */
export function checksSay({ cameras, round }: Pick<WatchReport, "cameras" | "round">) {
  if (round?.failed || cameras.some((c) => c.state === "trouble")) return "trouble" as const;
  if (cameras.length && cameras.every((c) => c.state === "cannot tell")) return "unknown" as const;
}

/** What the server gives the page. `detail` is only there for the owner and a technician. A viewer gets `checks` in its
 * place, and only when they are not fine. `onSite` marks for a viewer what the site is told by name. */
export type WatchView = Pick<WatchReport, "at" | "until" | "state" | "held"> & {
  quiet: boolean;
  checks?: ReturnType<typeof checksSay>;
  incidents: (Pick<Incident, "level" | "opened" | "step" | "held"> & { title: string; again?: number; onSite?: true })[];
  detail?: Pick<WatchReport, "cameras" | "round">;
};

const levels: Incident["level"][] = ["danger", "now", "today"];
const steps: Incident["step"][] = ["open", "owned", "checking", "release"];
export const levelRank = (level: Incident["level"]) => levels.indexOf(level);
/** Within a level, what nobody has comes first, then the oldest. */
export const worstFirst = <T extends Pick<Incident, "level" | "step" | "opened">>(list: T[]) =>
  [...list].sort(
    (a, b) =>
      levelRank(a.level) - levelRank(b.level) || steps.indexOf(a.step) - steps.indexOf(b.step) || a.opened - b.opened,
  );

export const stepWords: Record<Incident["step"], string> = {
  open: "Nobody has it yet",
  owned: "Somebody has it",
  checking: "Reported fixed, Station is checking",
  release: "Waiting for a person to say work may count again",
};

/** `now` in seconds, as the page's clock is. An old report never counts as fine. */
export const watchStale = (watch: Pick<WatchReport, "at">, now: number) => now * 1000 - watch.at >= 180000;
/** No shift was on, or it has ended since: such a station may simply be switched off. */
export const watchOff = (watch: Pick<WatchReport, "until">, now: number) => watch.until === null || now * 1000 >= watch.until;
export const watchHeld = (watch: Pick<WatchView, "held" | "incidents">) =>
  !!watch.held || watch.incidents.some((i) => i.held);
/** A time on the page, on the reader's own clock. */
export const stationTime = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    month: "short",
    day: "numeric",
  });
