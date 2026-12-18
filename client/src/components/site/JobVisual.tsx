import type { productionLimit } from "../../lib/jobAssessment";
import { currentDemos } from "@/data/jobDemos";
import { ArrowUpRight, Play, AlignCenter, Combine, ListOrdered, Pause, Paperclip, Ruler, Scale, Scissors, Tags, ArrowRight, Boxes, Cog, Forklift, Hand, HandHelping, Layers, PackageOpen,
  ScanBarcode, ScanSearch, Shirt, Soup, Sparkles, UserRoundCheck, type LucideIcon } from "lucide-react";
import type { JobAdvice, JobMeasure, WorkflowStep } from "@/lib/jobAdvice";
import type { OfferJobType } from "@/lib/pilotOffers";
import type { Check } from "@/lib/jobCheck";
import type { JobKindTodayExample } from "@/data/jobKindToday";

const icons: Record<WorkflowStep["activity"], LucideIcon | null> = {
  receive: PackageOpen, pick: Hand, pack: Boxes, inspect: ScanSearch, scan: ScanBarcode, sort: Layers,
  move: Forklift, place: HandHelping, fold: Shirt, stack: Boxes, clean: Sparkles, portion: Soup, machine: Cog, review: UserRoundCheck,
  count: ListOrdered, fasten: Paperclip, label: Tags, measure: Ruler, weigh: Scale, cut: Scissors,
  assemble: Combine, align: AlignCenter, wait: Pause, other: null,
};

// No remote media requests or generated URLs. Reviewed clips must cover the
// same step, and a report about a broader task never replaces a specific example.
const posters: Partial<Record<OfferJobType, string>> = {
  packing_kitting: "pack-orders", transport: "move-totes", laundry_folding: "fold-towels",
  sorting: "sort-parcels", palletizing: "palletize", food_portioning: "portion-food",
};
export function StarterVisual({ kind }: { kind: OfferJobType | null }) {
  const poster = kind && posters[kind];
  return poster ? <figure className="dj-job-visual">
    <img src={"/example-clip-posters/" + poster + ".webp"} alt="" />
    <figcaption>Illustration of the example job</figcaption>
  </figure> : null;
}

export function RelatedDemo({ review }: { review: JobAdvice }) {
  if (!review.demoId || review.uncertain) return null;
  const demo = currentDemos().find(d => d.id === review.demoId);
  if (!demo) return null;
  return <a className="dj-demo" href={demo.href} target="_blank" rel="noopener noreferrer">
    <span className="dj-demo-preview" aria-hidden="true">
      <img key={demo.id} src={"/api/public/job-demo-preview/" + demo.id} alt="" width="128" height="72"
        loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.hidden = true; }} />
      <span><Play size={17} fill="currentColor" /></span>
    </span>
    <span><strong>{demo.title}</strong><small>{demo.source} · Video</small></span>
    <ArrowUpRight aria-hidden="true" size={17} />
  </a>;
}

export function JobVisual({ review, example }: { review: JobAdvice; example?: JobKindTodayExample }) {
  const video = review.related && !review.uncertain && example?.video;
  const steps = review.workflow ?? [];
  if (video && steps.some(step => step.activity === video.activity) && !review.illustration) {
    return <figure className="dj-job-visual">
      <video controls playsInline preload="none" poster={video.poster} src={video.path} aria-label={video.caption}>
        <track kind="captions" srcLang="en" src={video.captions} />
      </video>
      <figcaption>{video.caption} · <a href={example.source} target="_blank" rel="noreferrer">{example.company}</a></figcaption>
    </figure>;
  }
  if (review.illustration === "shoe_sizes") return <figure className="dj-job-visual">
    <img width="360" height="169" src="/job-examples/shoe-sizes.svg" alt="Example of a mismatched pair. Left shoe US size 9, right shoe US size 10." />
    <figcaption>Different sizes → Send to staff for review</figcaption>
  </figure>;
  if (steps.length < 2) return null;
  if (review.split) {
    if (steps.length !== 3) return null;
    const CheckIcon = icons[steps[0].activity];
    return <figure className="dj-job-visual dj-fork">
      <figcaption>Possible workflow</figcaption>
      <div className="dj-fork-paths">
        <div className="dj-fork-check">{CheckIcon && <CheckIcon aria-hidden="true" strokeWidth={1.7} />}{steps[0].label}</div>
        <dl>{[review.split.normal, review.split.exception].map((condition, index) =>
          <div key={index}>
            <dt>{condition}</dt>
            <dd>{steps[index + 1].label}</dd>
          </div>)}
        </dl>
      </div>
    </figure>;
  }
  // One coherent numbered sequence is clearer than identical or guessed pictures.
  const symbols = steps.map(step => icons[step.activity]);
  const numbered = symbols.some(icon => !icon) || new Set(symbols).size !== steps.length;
  return <figure className="dj-job-visual dj-process">
    <figcaption>Example workflow</figcaption>
    <ol>{steps.map(({ label }, index) => {
      const Icon = symbols[index];
      return <li key={index}>
        {index > 0 && <ArrowRight aria-hidden="true" className="dj-flow-arrow" />}
        {numbered || !Icon ? <span className="dj-step-number" aria-hidden="true" data-step={index + 1} /> :
          <Icon aria-hidden="true" strokeWidth={1.6} />}
        <span>{label}</span>
      </li>;
    })}</ol>
  </figure>;
}

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });

const suffix = { percent: "%", minutes: " min", seconds: " s", hours: " h", count: "" };
const first = { quality: "Quality first", output: "Output first", staffing: "Staffing first", nights: "Night coverage first", cost: "Cost first" };

export function JobGoals({ review, limit, check, pace, target, goal = review?.goal, stakes }: {
  limit?: ReturnType<typeof productionLimit>; review?: JobAdvice; check: Check; pace: number | null; target?: number; goal?: JobAdvice["goal"] | null;
  /** One sentence on what the manager's own figures bound. See jobStakes. */
  stakes?: string | null;
}) {
  const unit = check.targetNoun || review?.baseline?.unit || "units";
  const noun = unit[0].toUpperCase() + unit.slice(1);
  type Row = { label: string; now?: string; goal: string; priority: JobMeasure["goal"] };
  const values: Row[] = (review?.metrics ?? []).map(m => ({
    label: m.label, priority: m.goal, now: m.current === undefined ? undefined : fmt(m.current) + suffix[m.unit],
    goal: m.bound + fmt(m.target) + suffix[m.unit],
  }));
  // Clients can also receive a review made before the metrics field shipped.
  const errors = review?.errors;
  if (!values.length && errors) values.push({ label: errors.loss ? "Loss rate" : "Error rate", priority: "quality",
    now: fmt(errors.current) + "%", goal: (errors.below ? "<" : "") + fmt(errors.target) + "%" });
  const hasMeasures = values.length > 0;
  if (target && pace && !check.conflict) {
    if ((!hasMeasures || limit) && check.targetPeriod === "day" && check.dailyHours && check.target)
      values.push({ priority: "output", label: noun + " per day", now: fmt(pace * check.dailyHours), goal: fmt(check.target) });
    else if ((!hasMeasures || limit) && check.hours && check.perShift && check.target)
      values.push({ priority: "output", label: limit ? noun + " per shift" : "Per shift (" + check.hours + " h)", now: fmt(pace * check.hours), goal: fmt(check.target) });
    if (!limit || (limit.period !== "shift" && limit.period !== "day") || !hasMeasures) values.push({ priority: "output", label: noun + " per hour", now: fmt(pace), goal: fmt(target) });
  } else if (!check.conflict && check.target && check.targetPeriod && (target || goal === "output" || review?.target)) {
    // Comparable per-period totals are useful even without operating hours.
    const period = check.targetPeriod;
    const base = review?.baseline;
    const current = base?.period === period ? base.value : period === "shift" ? check.volume : undefined;
    values.push({ priority: "output", label: noun + " per " + period, now: current ? fmt(current) : undefined, goal: fmt(check.target) });
  }
  if (!values.length) {
    // A manager may know the workload without having a growth target.
    const base = review?.baseline;
    const keepUp = !(!base?.unit || base.period === "hour" || !pace || pace !== check.figures.perHour || check.conflict);
    if (!keepUp && !stakes) return null;
    return <section className="dj-goals-summary" aria-label="What your numbers mean">
      {stakes && <p className="dj-stakes">{stakes}</p>}
      {keepUp && <p>To keep up with {fmt(base!.value)} {base!.unit} per {base!.period}, the team needs to average{" "}
        <strong>{fmt(pace!)} {base!.unit} per hour</strong>, including stops.</p>}
    </section>;
  }
  values.sort((a, b) => Number(b.priority === goal) - Number(a.priority === goal));
  // If both columns describe the same output, show the size of the change.
  // With competing measures, name the owner's priority and put it first.
  const ranked = review?.priorityQuote && goal && goal === review.goal ? first[goal] : null;
  const base = review?.baseline;
  const samePeriod = !check.conflict && base && base.period === check.targetPeriod;
  const from = target ? pace : samePeriod ? base.value : undefined;
  const to = target ?? (samePeriod ? check.target : undefined);
  const detail = !hasMeasures && to && from && to > from && (!ranked || goal === "output")
    ? ((to / from - 1) * 100).toFixed(1) + "% more" : ranked;
  return <section className="dj-goals-summary" aria-label="Performance goals">
    <h2>{values.some(v => v.now) ? "Today → Your goal" : "Your goal"}
      {detail && <small> · {detail}</small>}</h2>
    {stakes && <p className="dj-stakes">{stakes}</p>}
    <dl>{values.map(({ label, now, goal }, i) => <div key={i}>
      <dt>{label}</dt><dd>{now && <>{now} <span>→</span> </>}{goal}</dd>
    </div>)}</dl>
    {limit && <p className="dj-capacity">
      {limit.stage.mode === "fixed_cycle" ? <>
        With {limit.stage.parallel} {limit.stage.parallel === 1 ? "station" : "stations"} completing {limit.stage.batch} {limit.stage.batch === 1 ? "unit" : "units"} each
        every {limit.stage.seconds === 1 ? "second" : limit.stage.seconds === 60 ? "minute" :
          limit.stage.seconds % 60 ? fmt(limit.stage.seconds) + " seconds" : fmt(limit.stage.seconds / 60) + " minutes"},
        the theoretical limit{limit.period === "shift" || limit.period === "day" ? " starting empty" : ""} is{" "}
      </> : <>The line can handle at most </>}
      <strong>{fmt(limit.maximum)} {limit.unit} per {limit.period}</strong>.
      {limit.exceeds ? <> Even with no delays, that’s {fmt(limit.gap)} short of your goal. Faster handling alone can’t close the gap.</>
        : <> Stops and rejects can reduce actual output.</>}
    </p>}
  </section>;
}
