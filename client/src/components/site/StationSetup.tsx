import { useState } from "react";
import { STATION_FOLDER_GUIDE_URL, STATION_FOLDER_LABEL, STATION_FOLDER_URL, STATION_SETUP_HEADING, STATION_SETUP_SENTENCE } from "@/lib/stationFolder";

/**
 * "Set up your station" on the company's deployment record (owner, 2026-12-20): what its own AI agent can do with the
 * Fullshift Station folder, the one sentence that starts it, and the guide for someone new to agents. Optional. It sends
 * nothing: Copy is the only press, and it is never the screen's primary button. Open until the robot is doing the job,
 * then folded like the shift summaries under it.
 */
export function StationSetup({ open }: { open: boolean }) {
  const [copied, setCopied] = useState("");
  async function copy() {
    setCopied("");
    try {
      await navigator.clipboard.writeText(STATION_SETUP_SENTENCE);
      setCopied("Copied.");
    } catch { setCopied("Select the sentence and copy it."); }
  }
  return <details className="rb-shifts" open={open}>
    <summary>{STATION_SETUP_HEADING} <span>Optional</span></summary>
    <div className="rb-shift-body">
      <p>Your own AI agent can get your station ready for this job and check each attempt from your cameras: delivered, not
        delivered, or cannot tell. It keeps the count for your shift reports. It checks the work. It does not teach or drive
        your robot.</p>
      <p>It uses the <a href={STATION_FOLDER_URL} target="_blank" rel="noreferrer">{STATION_FOLDER_LABEL}</a>, on the computer
        next to your robot. Say this to it:</p>
      <p className="rb-station-ask">“{STATION_SETUP_SENTENCE}”</p>
      <button type="button" className="site-job-progress-mark" onClick={() => void copy()}>Copy the sentence</button>
      {copied && <p role="status">{copied}</p>}
      <p>Never used an AI agent? <a href={STATION_FOLDER_GUIDE_URL} target="_blank" rel="noreferrer">Start here</a>.</p>
    </div>
  </details>;
}
