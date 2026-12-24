import { useEffect, useState } from "react";
import { adRegistry, pilotAdSet, pilotCampaign } from "@/lib/paidSource";
import { staffQaActive } from "@/lib/staffQa";

export function StaffVisitTest({ post }: { post: (path: string, value: object) => Promise<boolean> }) {
  const [present, setPresent] = useState(staffQaActive);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    function refresh() {
      const exists = staffQaActive();
      setPresent(exists);
      if (!exists) setConfirmed(false);
    }
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  async function toggle(enabled: boolean) {
    setBusy(true);
    setError(false);
    try {
      const accepted = await post("/api/admin/measurement/qa", { enabled });
      if (!accepted || staffQaActive() !== enabled) throw new Error();
      setPresent(enabled);
      setConfirmed(enabled);
    } catch {
      setError(true);
      setConfirmed(false);
      setPresent(staffQaActive());
    } finally { setBusy(false); }
  }
  return <details className="visit-panel">
    <summary>Staff test mode{present ? confirmed ? " · On" : " · Marker present" : ""}</summary>
    <div>
      <p>Use this browser for up to 30 minutes. All tabs on this site share the setting. Test visits, checks and waitlist signups stay out of acquisition totals. Job checks still cost money. Meta tracking stays off.</p>
      <div className="visit-heading">
        <button type="button" className="staff-button-second" disabled={busy} onClick={() => void toggle(true)}>
          {present ? "Renew for 30 minutes" : "Start 30-minute test"}</button>
        {present && <button type="button" className="staff-button-second" disabled={busy} onClick={() => void toggle(false)}>End test</button>}
      </div>
      {error && <p role="alert">Couldn’t confirm test mode. Check your staff access and cookie settings before testing.</p>}
      {present && !confirmed && <p>Renew the test before opening any links here.</p>}
      {confirmed && present && <>
        <p>Use website analytics consent to check attribution. These links simulate a Facebook feed click. Close test tabs before ending the test or letting it expire. This browser stays out of the numbers afterwards, because staff signed in here.</p>
        <div className="visit-heading">{adRegistry.map(ad => {
          const query = new URLSearchParams({ utm_source: "fb", utm_medium: "paid_social", utm_campaign: pilotCampaign,
            utm_content: ad.id, utm_term: pilotAdSet, utm_placement: "facebook_feed" });
          return <a key={ad.id} target="_blank" rel="noopener noreferrer" href={"/?" + query}
            onClick={event => { if (!staffQaActive()) { event.preventDefault(); setConfirmed(false); setPresent(false); } }}>
            {ad.label}</a>;
        })}</div>
      </>}
    </div>
  </details>;
}
