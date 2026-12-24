import type { ReactNode } from "react";
import { Bell, BellRing } from "lucide-react";

/** Each person's own email switch for one station. `children` says what they will hear about. */
export function FleetAlerts({
  name,
  enabled,
  busy,
  change,
  children,
}: {
  name: string;
  enabled: boolean;
  busy: boolean;
  change: (email?: string) => void;
  children: ReactNode;
}) {
  return (
    <details key={String(enabled)} className="camera-alerts">
      <summary>
        {enabled ? <BellRing size={16} aria-hidden /> : <Bell size={16} aria-hidden />} Alerts · Email{" "}
        {enabled ? "on" : "off"}
        <span className="sr-only"> for {name}</span>
      </summary>
      <p>{children}</p>
      {enabled ? (
        <button className="textlink" disabled={busy} onClick={() => change()}>
          Turn off email alerts
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            change(String(new FormData(e.currentTarget).get("email")).trim());
          }}
        >
          <label>
            Fleet sign-in email
            <input required type="email" name="email" maxLength={254} autoComplete="email" />
          </label>
          <button disabled={busy} className="ms-button">
            Turn on email alerts
          </button>
        </form>
      )}
    </details>
  );
}
