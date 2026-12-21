/**
 * What the site would be open to if a company looks like a good fit (design 2026-12-14; `client/src/lib/openTo.ts`): a
 * list of checkboxes, several at once, "Just exploring for now" alone. Each change is saved at once through the owner link
 * (`POST /api/job-facts/:token/open-to`), the latest change winning, as a tap on a quick question is. Asked on the quick
 * questions' second screen after posting (`QuickTaps`) and shown, to change, on the job page.
 */
import { useEffect, useRef, useState } from "react";
import { withCsrfHeader } from "@/lib/csrf";
import { singleFlightSaves } from "@/lib/singleFlightSaves";
import { OPEN_TO_CHOICES, OPEN_TO_NOT_SAVED, OPEN_TO_QUESTION, OPEN_TO_SAVED, nextOpenTo, parseOpenTo, type OpenToCode } from "@/lib/openTo";
import { messageOf } from "@/lib/messageOf";

export function OpenToChoices({ id, token, initial, onSaved }: { id: string; token: string; initial: readonly OpenToCode[];
  onSaved?: (openTo: OpenToCode[]) => void }) {
  const [chosen, setChosen] = useState<OpenToCode[]>(() => [...initial]);
  const [state, setState] = useState<"idle" | "saved" | "failed">("idle");
  const [error, setError] = useState("");
  const line = useRef(singleFlightSaves());
  const changing = useRef(false);
  // A newer read of the job shows its answer while nothing here is being saved.
  const initialKey = initial.join(",");
  useEffect(() => { if (!changing.current) setChosen([...initial]); }, [initialKey]);
  async function save(next: OpenToCode[]) {
    try {
      const response = await fetch(`/api/job-facts/${encodeURIComponent(token)}/open-to`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ openTo: next }),
      });
      const result = await response.json().catch(() => null);
      const stored = result?.ok === true ? parseOpenTo(result.openTo) : null;
      if (!response.ok || !stored) throw new Error(typeof result?.error === "string" ? result.error : OPEN_TO_NOT_SAVED);
      setState("saved"); setError("");
      onSaved?.(stored);
    } catch (cause) {
      setState("failed");
      setError(messageOf(cause, OPEN_TO_NOT_SAVED));
    }
  }
  function press(code: OpenToCode) {
    const next = nextOpenTo(chosen, code);
    setChosen(next); setState("idle");
    changing.current = true;
    void line.current.push("openTo", () => save(next)).finally(() => { changing.current = false; });
  }
  return <fieldset className="dj-open-to" id={id}>
    <legend className="dj-taps-business-question">{OPEN_TO_QUESTION}</legend>
    <div className="dj-chips">
      {OPEN_TO_CHOICES.map(choice => <label key={choice.code} className="dj-chip">
        <input type="checkbox" checked={chosen.includes(choice.code)} onChange={() => press(choice.code)} />
        <span>{choice.label}</span>
      </label>)}
    </div>
    {state === "saved" && <p className="dj-taps-why" role="status">{OPEN_TO_SAVED}</p>}
    {state === "failed" && <p className="dj-error" role="alert">{error}</p>}
  </fieldset>;
}
