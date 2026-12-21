/**
 * The kind of robot a site wants (owner, 2026-12-01, "lets go with your recs"; `client/src/lib/robotPreference.ts`):
 * picture tiles in the offer form's tile style (the robots by picture; `robot-preference.css`, loaded with the site's styles
 * from `main.tsx`, since the start form is prerendered), "Any kind of robot" chosen until
 * the site picks one or more kinds. Picking a kind clears "Any"; clearing the last kind, or pressing "Any", goes back to
 * any kind. Each tile is a plain checkbox named by its words, so keyboards and screen readers meet a list of checkboxes.
 *
 * Used under "Add details" on the start form (`SiteCaptureStart.tsx`), whose draft keeps the choice, and in Job settings
 * (`RobotPreferenceEditor`), where the site changes it after posting.
 */
import { useEffect, useRef, useState } from "react";
import { ROBOT_KINDS, ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS, type RobotKind } from "@/lib/robotKinds";
import { ROBOT_PREFERENCE_ANY, ROBOT_PREFERENCE_HINT, ROBOT_PREFERENCE_LEGEND, ROBOT_PREFERENCE_NOT_SAVED, ROBOT_PREFERENCE_SAVE,
  ROBOT_PREFERENCE_SAVED, parseRobotPreference } from "@/lib/robotPreference";
import { withCsrfHeader } from "@/lib/csrf";
import { AnyRobotIcon, RobotIcon } from "@/components/site/RobotDrawing";
import { messageOf } from "@/lib/messageOf";

/** The next choice after a press: "Any" clears every kind; a kind is added or taken off, in the form's order. */
export function nextRobotPreference(current: readonly RobotKind[], pressed: RobotKind | "any"): RobotKind[] {
  if (pressed === "any") return [];
  const next = current.includes(pressed) ? current.filter(kind => kind !== pressed) : [...current, pressed];
  return ROBOT_KINDS.filter(kind => next.includes(kind));
}

/**
 * The tiles. `name`: the kinds' checkboxes are sent under it when the tiles sit in a form (the start form reads them from
 * its own form data, as it reads its other fields); "Any" is never sent: no kind is any kind. `disabled` holds them
 * until the page's script runs (the start form is in the prerendered page): a tick made before then would be undone.
 */
export function RobotPreferenceTiles({ id, value, onChange, name, disabled }: { id: string; value: readonly RobotKind[];
  onChange: (kinds: RobotKind[]) => void; name?: string; disabled?: boolean }) {
  const any = value.length === 0;
  return <fieldset className="rp-tiles" id={id} aria-describedby={`${id}-hint`} disabled={disabled}>
    <legend className="rp-legend">{ROBOT_PREFERENCE_LEGEND}</legend>
    <p className="rp-hint" id={`${id}-hint`}>{ROBOT_PREFERENCE_HINT}</p>
    <div className="rp-grid">
      <label className="rp-tile rp-tile-any">
        <input type="checkbox" checked={any} onChange={() => onChange([])} data-kind="any" />
        <span className="rp-tile-picture" aria-hidden="true"><AnyRobotIcon /></span>
        <span className="rp-tile-label">{ROBOT_PREFERENCE_ANY}</span>
      </label>
      {ROBOT_KINDS_SHOWN.map(kind => <label key={kind} className="rp-tile">
        <input type="checkbox" name={name} value={kind} checked={value.includes(kind)}
          onChange={() => onChange(nextRobotPreference(value, kind))} />
        <span className="rp-tile-picture" aria-hidden="true"><RobotIcon kind={kind} /></span>
        <span className="rp-tile-label">{ROBOT_KIND_LABELS[kind]}</span>
      </label>)}
    </div>
  </fieldset>;
}

/**
 * Job settings' "Kind of robot": the same tiles and one Save, through the owner link (`POST /api/job-facts/:token/
 * robot-kinds`). The offers that fit the job follow the saved choice at once; nothing else about the job changes.
 */
export function RobotPreferenceEditor({ token, initial, onSaved }: { token: string; initial: readonly RobotKind[];
  onSaved?: (kinds: RobotKind[]) => void }) {
  const [kinds, setKinds] = useState<RobotKind[]>(() => [...initial]);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [error, setError] = useState("");
  const saving = useRef(false);
  // A newer read of the job (another tab, a refresh) shows its choice while nothing here is being changed: not while a
  // save is out, and not once the tiles differ from what was last stored.
  const lastStored = useRef(initial.join(","));
  const initialKey = initial.join(",");
  useEffect(() => {
    const was = lastStored.current;
    lastStored.current = initialKey;
    if (state !== "saving") setKinds(now => now.join(",") === was ? [...initial] : now);
  }, [initialKey]);
  async function save() {
    if (saving.current) return;
    saving.current = true;
    setState("saving"); setError("");
    try {
      const response = await fetch(`/api/job-facts/${encodeURIComponent(token)}/robot-kinds`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ robotKinds: kinds }),
      });
      const result = await response.json().catch(() => null);
      const stored = result?.ok === true ? parseRobotPreference(result.robotKinds) : null;
      if (!response.ok || !stored) throw new Error(typeof result?.error === "string" ? result.error : ROBOT_PREFERENCE_NOT_SAVED);
      lastStored.current = stored.join(",");
      setKinds(stored);
      setState("saved");
      onSaved?.(stored);
    } catch (cause) {
      setState("failed");
      setError(messageOf(cause, ROBOT_PREFERENCE_NOT_SAVED));
    } finally { saving.current = false; }
  }
  return <div className="rp-editor">
    <RobotPreferenceTiles id="job-robot-kinds" value={kinds} onChange={next => { setKinds(next); if (state !== "saving") setState("idle"); }} />
    <div className="rp-actions">
      <button type="button" className="bare-button rp-save" onClick={() => void save()} disabled={state === "saving"}>
        {state === "saving" ? "Saving…" : ROBOT_PREFERENCE_SAVE}</button>
      {state === "saved" && <p className="rp-note" role="status">{ROBOT_PREFERENCE_SAVED}</p>}
      {state === "failed" && <p className="rp-note rp-error" role="alert">{error}</p>}
    </div>
  </div>;
}
