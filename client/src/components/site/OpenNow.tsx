import { useEffect, useState } from "react";
import { PublicSection } from "./PublicParts";
import { JobDrawing } from "./TaskThumbnail";
import { liveJobDrawingKind } from "./LiveJobs";

/** "Open now" on Find jobs (owner-approved, 2026-12-07): the work listed to companies, as counts only. */
export const OPEN_NOW_LABEL = "Open now";
export const OPEN_NOW_TITLE = "Work listed to deployment companies right now.";
export const OPEN_NOW_LEAD = "Every job listed to companies, counted by kind. Jobs with a public page are listed below.";
export const OPEN_NOW_ELSEWHERE = "Elsewhere in the US";
export const OPEN_NOW_NOTE = "A state is named when a kind of job has at least 3 jobs in it. The rest are counted under elsewhere in the US.";
export const openNowJobs = (count: number) => `${count} ${count === 1 ? "job" : "jobs"}`;

export interface OpenNowKindRead {
  kind: string;
  kindKey: string;
  count: number;
  states: Array<{ code: string; name: string; count: number }>;
  elsewhere: number;
}

/** The counts as the server sent them, kept only when the shape is right and there is at least one job; else null. */
export function openNowRead(data: unknown): OpenNowKindRead[] | null {
  const kinds = (data as { kinds?: unknown } | null)?.kinds;
  if (!Array.isArray(kinds)) return null;
  const whole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
  const read = kinds.filter((item): item is OpenNowKindRead => Boolean(item) && typeof item.kind === "string" && typeof item.kindKey === "string"
    && whole(item.count) && item.count > 0 && whole(item.elsewhere) && Array.isArray(item.states)
    && item.states.every((state: Record<string, unknown>) => typeof state?.name === "string" && typeof state?.code === "string" && whole(state?.count)));
  return read.length ? read : null;
}

/** The counts, read once: null until read, when it cannot be read, and when no job is listed. */
export function useOpenNow(): OpenNowKindRead[] | null {
  const [kinds, setKinds] = useState<OpenNowKindRead[] | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/public/open-now").then(response => response.ok ? response.json() : null)
      .then(data => { if (active) setKinds(openNowRead(data)); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  return kinds;
}

/** With no listed job nothing is shown at all: never a zero. */
export function OpenNow({ kinds: given }: { kinds?: OpenNowKindRead[] | null } = {}) {
  const read = useOpenNow();
  const kinds = given === undefined ? read : given;
  if (!kinds || !kinds.length) return null;
  return <PublicSection id="open-now" className="open-now" label={OPEN_NOW_LABEL} title={OPEN_NOW_TITLE} lead={OPEN_NOW_LEAD}>
    <ul className="open-now-list">
      {kinds.map(item => <li key={item.kind} className="open-now-kind">
        <span className="open-now-picture" aria-hidden="true">
          <JobDrawing kind={liveJobDrawingKind({ kind: item.kind, kindKey: item.kindKey })} />
        </span>
        <div className="open-now-text">
          <p className="open-now-head"><strong>{item.kind}</strong><span>{openNowJobs(item.count)}</span></p>
          <ul className="open-now-places" aria-label={`${item.kind}, by state`}>
            {item.states.map(state => <li key={state.code}>{state.name} <span>{state.count}</span></li>)}
            {item.elsewhere > 0 && <li>{OPEN_NOW_ELSEWHERE} <span>{item.elsewhere}</span></li>}
          </ul>
        </div>
      </li>)}
    </ul>
    <p className="pp-note pp-note-quiet">{OPEN_NOW_NOTE}</p>
  </PublicSection>;
}
