import { RobotReviews } from "./RobotReviews";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight, CalendarDays, ClipboardCheck, Factory, ListPlus, MailCheck } from "lucide-react";
import type { ActivityPeriod, JobActivity } from "@/types/jobActivity";
import { AdName } from "./AdName";
import { OwnershipDemand } from "./OwnershipDemand";
import { JobCheckArchive } from "./JobCheckArchive";
import { PrivateRequestReview } from "./PrivateRequestReview";
import { useStaffRecords } from "./useStaffRecords";
import "./jobDashboard.css";

const views = ["Deployment reviews", "Job checks", "Ownership and pilots", "Waitlist and requests", "Ad performance", "Posted jobs"] as const;
const metrics = [
  ["checks", "Job checks", ClipboardCheck],
  ["waitlisted", "Waitlist joins", ListPlus],
  ["verified", "Historical verified requests", MailCheck],
  ["qualified", "Qualified facilities", Factory],
] as const;

export function JobDashboard({ posted, children }: { posted: boolean; children: ReactNode }) {
  // Reading deployment reviews loads private requests. Keep the general Jobs link
  // on the checks index and let operators bookmark the review queue explicitly.
  const [view, setView] = useState<typeof views[number]>(() => {
    if (posted) return "Posted jobs";
    const tab = new URLSearchParams(window.location.search).get("view");
    if (tab === "reviews") return "Deployment reviews";
    return tab === "demand" ? "Ownership and pilots" : "Job checks";
  });
  function show(label: typeof views[number]) {
    setView(label);
    const url = new URL(window.location.href);
    if (label === "Ownership and pilots") url.searchParams.set("view", "demand");
    else if (label === "Deployment reviews") url.searchParams.set("view", "reviews");
    else if (["demand", "reviews"].includes(url.searchParams.get("view") ?? "")) url.searchParams.delete("view");
    window.history.replaceState(window.history.state, "", url);
  }
  const [days, setDays] = useState<ActivityPeriod>(7);
  const [data, setData] = useState<JobActivity>();
  const [version, refresh] = useState(0);
  const [error, setError] = useState(false);
  const includeAds = view === "Ad performance";
  const reviews = view === "Deployment reviews";
  const post = useStaffRecords();
  useEffect(() => {
    let active = true;
    setError(false);
    setData(undefined);
    if (reviews) return;
    post("activity", { days, includeAds }).then(result => {
      if (active) setData(result);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [days, includeAds, reviews, version]);

  return <div className="job-dashboard ph-no-capture" data-sentry-block="" data-measure-ignore="">
    <div className="activity-title">
      <h1>Jobs</h1>
      {!reviews && <label><CalendarDays size={16} /><select aria-label="Period for totals and ad performance" value={days}
        onChange={e => setDays(Number(e.target.value) as ActivityPeriod)}>
        {[7, 14, 30].map(d => <option key={d} value={d}>Last {d} days</option>)}
      </select></label>}
    </div>
    {!reviews && <dl className="activity-stats" aria-label={`Last ${days} days, excluding internal tests`}>
      {metrics.map(([key, label, Icon]) => <div key={key}>
        <dt><Icon size={18} aria-hidden="true" />{label}</dt>
        <dd>{data?.[key]?.toLocaleString() ?? "—"}</dd>
      </div>)}
    </dl>}
    {!reviews && error && <p role="alert">Totals unavailable. <button type="button" className="bare-inline-link" onClick={() => refresh(v => v + 1)}>Try again</button></p>}
    <nav className="activity-views" aria-label="Job views">{views.map(label =>
      <button type="button" key={label} aria-pressed={view === label} onClick={() => show(label)}>{label}</button>)}</nav>
    {reviews && <RobotReviews />}
    {view === "Job checks" && <JobCheckArchive onRefresh={() => refresh(v => v + 1)} />}
    {view === "Ownership and pilots" && <OwnershipDemand key={days} days={days} onRefresh={() => refresh(v => v + 1)} />}
    {view === "Waitlist and requests" && <PrivateRequestReview onReview={() => refresh(v => v + 1)} />}
    {includeAds && <AdPerformance data={data} days={days} />}
    {view === "Posted jobs" && children}
  </div>;
}

function AdPerformance({ data, days }: { data?: JobActivity; days: number }) {
  const linked = data?.ads?.reduce((sum, item) => sum + item.checks, 0) ?? 0;
  const max = Math.max(1, ...(data?.ads?.map(item => item.checks) ?? []));
  return <section>
    <div className="activity-tools"><h2>Meta ads</h2><a href="/admin/numbers">All numbers <ArrowUpRight size={16} /></a></div>
    {data?.ads === null && <p role="alert">Ad sources are temporarily unavailable.</p>}
    {data?.ads && <>
      <p className="activity-caption"><strong>{linked} of {data.checks}</strong> checks had a recorded Meta ad in the last {days} days.</p>
      <div className="activity-table">
        <div className="activity-ad activity-head"><span>Ad</span><span>Job checks</span><span>Waitlist joins</span><span>Historical verified requests</span><span>Qualified facilities</span></div>
        {data.ads.map(row => <div className="activity-ad" key={row.ad}>
          <span><AdName ad={row.ad} /></span>
          <span aria-label={`Job checks: ${row.checks}`}><small>Job checks</small><i aria-hidden="true"><b style={{ width: 100 * row.checks / max + "%" }} /></i>{row.checks}</span>
          <span aria-label={`Waitlist joins: ${row.waitlisted ?? "Unavailable"}`}><small>Waitlist joins</small>{row.waitlisted ?? "—"}</span>
          <span aria-label={`Historical verified requests: ${row.verified ?? "Unavailable"}`}><small>Historical verified requests</small>{row.verified ?? "—"}</span>
          <span aria-label={`Qualified facilities: ${row.qualified ?? "Unavailable"}`}><small>Qualified facilities</small>{row.qualified ?? "—"}</span>
        </div>)}
      </div>
      <p className="activity-hint">Each submitted check counts, even without signup. Waitlist joins count when saved. Historical requests count first email verifications. Ad credit uses the first recorded ad with analytics consent.</p>
      <p className="activity-hint">Staff count each qualified facility once. Linking it to an ad requires separate permission. Totals exclude marked tests and automatic video follow-ups. A dash means data is unavailable.</p>
    </>}
  </section>;
}
