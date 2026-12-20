import { useState } from "react";
import type { User } from "firebase/auth";
import { workspaceRequest, WorkspaceRequestError } from "@/lib/workspaceRequest";
import { STATION_FIELD_LIMIT, STATION_FIELDS, STATION_IMPORT_LIMIT, STATION_KEYS, stationConfigSchema, stationImport,
  type PrivateStation, type StationConfig, type StationField } from "@/lib/companyStation";
import { STATION_FOLDER_LABEL, STATION_FOLDER_URL } from "@/lib/stationFolder";
import { Field } from "./WorkspaceUI";

/** The station is optional. Nothing is fetched until its owner opens this section. */
export function PrivateStationSettings({ user }: { user: User }) {
  const [saved, setSaved] = useState<PrivateStation | null>(null);
  const [fields, setFields] = useState<Partial<StationConfig>>({});
  const [link, setLink] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [clearing, setClearing] = useState(false);
  const dismiss = () => { setError(""); setNotice(""); setClearing(false); };

  async function sync(input?: PrivateStation) {
    setPending(true);
    dismiss();
    try {
      const current = await workspaceRequest<PrivateStation>(user, "/station", input ? "PUT" : "GET", input, { timeoutMs: 15000 });
      setSaved(current);
      setFields(current.config ?? {});
      setLink(current.attachToReports);
      if (input) setNotice(current.config ? "Station saved." : "Station and previous versions removed.");
    } catch (err) {
      setError(err instanceof WorkspaceRequestError ? err.message : "Could not load your station. Please try again.");
    } finally { setPending(false); }
  }
  async function importFile(file: File) {
    setPending(true);
    dismiss();
    try {
      const result = file.size <= STATION_IMPORT_LIMIT ? stationImport(await file.text()) : null;
      if (!result) { setError("Choose a JSON file up to 64 KB with a robot model in the robot field."); return; }
      setFields(result.config);
      setExpanded(true);
      setNotice("Check the imported setup before saving. It will replace your current setup."
        + (result.omitted ? " Unsupported fields were left out." : ""));
    } catch { setError("Could not read that file. Try another file or enter the model."); }
    finally { setPending(false); }
  }
  function field(key: StationField) {
    return <Field label={STATION_FIELDS[key]} key={key}>
      <input type="text" value={fields[key] ?? ""} disabled={pending} autoComplete="off"
        maxLength={STATION_FIELD_LIMIT} required={key === "robot"}
        onChange={event => { dismiss(); setFields({ ...fields, [key]: event.target.value }); }} />
    </Field>;
  }
  return <details className="cw-fold" onToggle={event => {
    if (event.currentTarget.open && !saved && !pending) void sync();
  }}>
    <summary>Private station</summary>
    <div className="cw-reveal">
      <p>Save one setup for reuse. Only you and Fullshift can see it. Fullshift keeps up to 24 versions until you remove them.</p>
      {!saved && pending && <p role="status">Loading station…</p>}
      {saved && <form className="ws-form" aria-label="Private station" onSubmit={event => {
        event.preventDefault();
        if (pending) return;
        const parsed = stationConfigSchema.safeParse(Object.fromEntries(Object.entries(fields).filter(([, v]) => v?.trim())));
        if (!parsed.success) {
          const key = parsed.error.issues[0].path[0] as StationField;
          setExpanded(true);
          setError("Check " + STATION_FIELDS[key].toLowerCase() + ". Use just the model or version.");
          return;
        }
        void sync({ version: saved.version, config: parsed.data, attachToReports: link });
      }}>
        {saved.config && <p className="ws-muted">Saved version {saved.version} · {saved.config.robot}</p>}
        <Field label="Import setup (optional)" hint="The JSON file stays on this device. Save only model names and software versions. Leave out serial numbers, network addresses and credentials.">
          <input type="file" accept=".json,application/json" disabled={pending} style={{ maxWidth: "100%" }}
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importFile(file);
            }} />
        </Field>
        <p className="ws-note">Your own AI agent can write this file with the{" "}
          <a className="ws-link" href={STATION_FOLDER_URL} target="_blank" rel="noreferrer">{STATION_FOLDER_LABEL}</a>. Tell it: “Give me the station file for the Fullshift website.”</p>
        <details>
          <summary>JSON format</summary>
          <p>Use one object with a robot field. You can also include {STATION_KEYS.slice(1).join(", ")}. Use text for each value.</p>
          <code>{'{"robot":"Arm Model 5","sdk":"2.1"}'}</code>
        </details>
        {field("robot")}
        <details className="cw-fold" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
          <summary>Tool, cameras and software (optional)</summary>
          <div className="cw-reveal ws-fields">{STATION_KEYS.slice(1).map(field)}</div>
        </details>
        <label className="ws-check"><input type="checkbox" checked={link} disabled={pending}
          onChange={event => { dismiss(); setLink(event.target.checked); }} />
          Link this version privately to future shift reports I submit so Fullshift can match setups to results.
          Turn this off when using a different station.</label>
        {notice && <p role="status">{notice}</p>}
        <div className="ws-form-actions">
          <button className="ws-primary" type="submit" disabled={pending}>Save station</button>
          {saved.config && !clearing && <button type="button" className="ws-link" disabled={pending}
            onClick={() => setClearing(true)}>Remove station</button>}
        </div>
        {clearing && <div>
          <p>Remove every version of your station? Shift reports will remain.</p>
          <div className="ws-form-actions">
            <button type="button" className="ws-link" onClick={() => setClearing(false)}>Cancel</button>
            <button type="button" className="ws-link" onClick={() => void sync({ version: saved.version, config: null, attachToReports: false })}>
              Remove all versions
            </button>
          </div>
        </div>}
      </form>}
      {error && <div><p role="alert">{error}</p>
        <button className="ws-link" type="button" disabled={pending} onClick={() => void sync()}>Reload station</button></div>}
    </div>
  </details>;
}
