import { useEffect, useRef, useState, type ReactNode } from "react";
import { workLabels, type PublicRun, type Work, type RunClip } from "@/lib/managedContract";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { installationFor, type setupForJob } from "@/data/deployableSetups";
import { RunComparison, FullshiftService, type Requirements } from "./RobotOffer";
import { usd, usdCents } from "@/lib/jobEstimate";

const amount = (value: number) => (value % 1 ? usdCents(value) : usd(value));
const longDate = (day: string) => new Date(day).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });

// Our own rough estimate of what a seller's page can't tell: sales tax, shipping, putting it together, small parts and
// wiring, and an installer. About 1,650 for the box and its buttons, 800 for the installer and up to 800 in tax, with room
// either way.
const EXTRA_USD = [2000, 5000] as const;

type Match = NonNullable<ReturnType<typeof setupForJob>>;
const sum = (items: Match["setup"]["equipment"]) =>
  items.reduce((total, item) => total + item.listUsd * (item.count ?? 1), 0);

// Only this reviewed station has installation allowances and operating limits.
// A future setup must supply its own before we show a starter budget.
export function installationRange(setup: Match["setup"]) {
  if (setup.id !== "setup-clear-table-to-tray") return;
  const total = sum(setup.equipment);
  return [total + EXTRA_USD[0], total + EXTRA_USD[1]] as const;
}

export function SetupVideo({
  match,
  compare,
  evidenceOnly = false,
  requirements = {},
}: {
  match: Match;
  evidenceOnly?: boolean;
  requirements?: Requirements;
  compare?: (range?: readonly [number, number]) => ReactNode;
}) {
  const { setup, tests } = match;
  const installation = installationFor(setup);
  const tray = setup.id === "setup-clear-table-to-tray";
  const range = installationRange(setup);
  return (
    <>
      <section className="dj-setup ro-evidence" aria-label="Demonstrated performance">
        {tests.slice(0, 3).map((test) => (
          <figure key={test.clip}>
            <video
              controls
              muted
              playsInline
              preload="none"
              poster={test.poster}
              src={test.clip}
              aria-label={`${setup.title}, filmed by ${test.by}`}
            />
            <figcaption>
              <strong>{setup.title}</strong>
              <a href={test.href} target="_blank" rel="noopener noreferrer">
                See the test at {test.by}
                <ArrowUpRight aria-hidden="true" size={15} />
              </a>
            </figcaption>
            <RunComparison requirements={requirements} right={test.right} tries={test.tries} rate={test.unitsPerHour} />
            <p className="ro-test-note">
              We counted{" "}
              <strong>
                {test.right} of {test.tries} successful attempts
              </strong>
              {tray && test.right === 24 && test.tries === 25 ? ". One cup was left behind." : "."}
              {requirements.goal && test.right * 100 === requirements.goal.target * test.tries &&
                " One more miss would have put the test below your target."}
              {tray && " The rate includes manual resets. Fullshift limits initial use to four hours a day with light items."}
              {" "}We’ll check the pace and help needed at your site.
            </p>
            {installation && <p className="ro-test-note">
              <strong>Benchmark match.</strong> This setup needs a {installation.requested.cameras.above} overhead
              and a {installation.requested.cameras.wrist} on each wrist. A supervised trial checks your installation.
              Production approval requires separate checks on each shift.
            </p>}
          </figure>
        ))}
      </section>
      {compare?.(range)}
      {compare && <FullshiftService />}
      {!compare && !evidenceOnly && <EquipmentDetails setup={setup} />}
    </>
  );
}

// This disclosure goes after the request form, outside its submission boundary.
export function EquipmentDetails({ setup }: { setup: Match["setup"] }) {
  const tray = setup.id === "setup-clear-table-to-tray";
  const total = sum(setup.equipment);
  // The oldest day an amount was seen, so the date is true of every line.
  const seen = setup.equipment.map((item) => item.seen).sort()[0];
  const of = (part?: "guard" | "spare") => setup.equipment.filter((item) => item.part === part);
  const list = (label: string, items: typeof setup.equipment) => (
    <ul className="dj-buy" aria-label={label}>
      {items.map(({ name, count = 1, href, listUsd, note }) => (
        <li key={name}>
          <a href={href} target="_blank" rel="noopener noreferrer">
            {count > 1 && `${count} × `}
            {name}
          </a>
          <strong>{amount(listUsd * count)}</strong>
          {(count > 1 || note) && (
            <small>{[count > 1 && `${amount(listUsd)} each.`, note].filter(Boolean).join(" ")}</small>
          )}
        </li>
      ))}
    </ul>
  );
  const folded = (label: string, items: typeof setup.equipment) => (
    <details>
      <summary>
        <span>
          {label}
          <small>{items.length} items</small>
        </span>
        <strong>
          {amount(sum(items))}
          <ChevronDown aria-hidden="true" />
        </strong>
      </summary>
      {list(label, items)}
    </details>
  );
  return (
    <details className="dj-setup ro-technical">
      <summary>
        Equipment and technical details
        <ChevronDown aria-hidden="true" />
      </summary>
      <p>For equipment, you pay the suppliers directly. Fullshift bills its service separately.</p>
      {tray && (
        <p>
          Plan for up to four hours a day with light items, about half a pound each. That’s our own starting limit. The
          maker warns against heavy daily use of these arms.
        </p>
      )}
      <h3>Equipment in the video</h3>
      {list("The equipment in the video", of())}
      {tray && (
        <>
          <h3>Safety and installation</h3>
          <p>
            Nobody should be able to reach the arms while they move, and they fall when their power is cut. Fullshift
            coordinates a site assessment and safety planning with qualified professionals before installation.
          </p>
          <p>
            One option to evaluate is a clear enclosure with a stop button and a door that stays locked until the arms
            are down. The parts below are an example. The installer must verify the safeguards at your site before
            operation.
          </p>
        </>
      )}
      <div className="dj-match-groups">
        {folded("A clear box you could use, with its lock and buttons", of("guard"))}
        {folded("Spare parts, so one broken piece doesn’t stop the work", of("spare"))}
      </div>
      <p className="dj-buy-total">
        <strong>Total with this box and the spare parts</strong> <strong>{amount(total)}</strong>
      </p>
      <p>Spread over 36 months, that’s about {usd(total / 36)} a month before interest.</p>
      {tray && (
        <>
          <p>
            Allow another {usd(EXTRA_USD[0])} to {usd(EXTRA_USD[1])} for sales tax, shipping, assembly, small parts,
            wiring and installation. This is our rough estimate.
          </p>
          <p>
            A computer and camera stand still need prices. The arms ship without the task software. We confirm the
            software and complete equipment list with you before you order.
          </p>
        </>
      )}
      <p className="dj-buy-notes">
        The amounts in the list are the sellers’ own, seen on {longDate(seen)}. They can change.
      </p>
      {tray && (
        <>
          <h3>What your site needs</h3>
          <ul>
            <li>A sturdy table of about 6 by 4 feet, or the space for one</li>
            <li>A power outlet and internet</li>
            <li>Someone to receive the deliveries</li>
          </ul>
        </>
      )}
    </details>
  );
}

type FetchClip = (id: string, poster: boolean, signal: AbortSignal) => Promise<Response>;

// Keep only a single still and a chosen attempt in memory. The browser never
// receives a publisher video URL or a private access key.
function Attempt({ clip, fetchClip }: { clip: RunClip; fetchClip: FetchClip }) {
  const [frame, setFrame] = useState("");
  const [media, setMedia] = useState("");
  const [requested, play] = useState(false);
  const [problem, fail] = useState(false);
  const [retry, again] = useState(0);
  const load = useRef(fetchClip);
  load.current = fetchClip;
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let still = "",
      film = "";
    const get = async (poster: boolean) => {
      const res = await load.current(clip.id, poster, signal);
      if (!res.ok) throw Error();
      const blob = await res.blob();
      if (blob.type !== (poster ? "image/jpeg" : clip.format)) throw Error();
      if (signal.aborted) return;
      if (poster) {
        still = URL.createObjectURL(blob);
        setFrame(still);
      } else {
        film = URL.createObjectURL(blob);
        setMedia(film);
      }
    };
    void get(true).catch(() => {
      if (!signal.aborted) fail(true);
    });
    const start = () =>
      void get(false).catch(() => {
        if (!signal.aborted) fail(true);
      });
    startMedia.current = start;
    return () => {
      controller.abort();
      if (still) URL.revokeObjectURL(still);
      if (film) URL.revokeObjectURL(film);
    };
  }, [clip.id, clip.format, retry]);
  const startMedia = useRef<() => void>(() => {});
  useEffect(() => {
    if (media && requested && video.current)
      void video.current.play()?.catch(() => {
        /* Native controls remain available. */
      });
  }, [media, requested]);
  if (problem)
    return (
      <p role="status">
        The clip is unavailable.{" "}
        <button
          type="button"
          className="bare-inline-link"
          onClick={() => {
            setFrame("");
            setMedia("");
            play(false);
            fail(false);
            again((n) => n + 1);
          }}
        >
          Try again
        </button>
      </p>
    );
  if (!frame)
    return (
      <p className="fr-preview" role="status">
        Loading a still from the benchmark…
      </p>
    );
  if (!requested)
    return (
      <button
        className="fr-play"
        aria-label="Watch a successful run"
        type="button"
        onClick={() => {
          play(true);
          if (!media) startMedia.current();
        }}
      >
        <img src={frame} alt={clip.title} onError={() => fail(true)} />
        <span>▶ &nbsp; Watch a successful run</span>
      </button>
    );
  if (!media)
    return (
      <div className="fr-play" role="status">
        <img src={frame} alt={clip.title} />
        <span>Loading the run…</span>
      </div>
    );
  if (clip.format === "image/gif")
    return (
      <>
        <img className="fr-media" src={media} alt={clip.title} onError={() => fail(true)} />
        <button type="button" className="bare-inline-link" onClick={() => play(false)}>
          Stop animation
        </button>
      </>
    );
  return (
    <video
      ref={video}
      aria-label={clip.title}
      poster={frame}
      className="fr-media"
      controls
      playsInline
      muted
      preload="none"
      src={media}
      onError={() => fail(true)}
    />
  );
}

export function ReviewedSetup({ run, work, fetchClip }: { run: PublicRun; work: Work; fetchClip: FetchClip }) {
  const [index, select] = useState(0);
  const clip = run.clips[index] ?? run.clips[0];
  const pace = (run.successes * 3600) / run.elapsedSeconds;
  return (
    <section className="dj-setup fr-evidence" aria-label="Demonstrated performance">
      {clip && (
        <figure>
          {run.clips.length > 1 && (
            <div className="fr-chips">
              {run.clips.map((c, i) => (
                <button key={c.id} type="button" aria-pressed={i === index} onClick={() => select(i)}>
                  Run {i + 1}
                </button>
              ))}
            </div>
          )}
          <Attempt key={clip.id} clip={clip} fetchClip={fetchClip} />
          <figcaption>
            <strong>{clip.title}</strong>
            <span>What may differ at your site · {clip.difference}</span>
            <a href={clip.href} target="_blank" rel="noopener noreferrer">
              Filmed by {clip.source} <ArrowUpRight size={15} aria-hidden />
            </a>
          </figcaption>
        </figure>
      )}
      <RunComparison
        requirements={{
          pace: work.units && work.windowHours ? work.units / work.windowHours : null,
          unit: work.unit ? workLabels.unit[work.unit].toLowerCase() : undefined,
          goal: work.minimumSuccess ? { target: work.minimumSuccess, strict: false } : null,
        }}
        right={run.successes}
        tries={run.attempts}
        rate={pace}
      />
      <p className="ro-test-note">
        {run.successes} of {run.attempts} attempts succeeded independently. The hourly rate includes misses. Your first
        normal shifts determine acceptance at your site.{" "}
        <a href={run.href} target="_blank" rel="noopener noreferrer">
          See the test at {run.source}
        </a>
      </p>
    </section>
  );
}

export function ReviewedEquipment({ run }: { run: PublicRun }) {
  const arms = run.arms.length === 2 && run.arms[0] === run.arms[1] ? ["2 × " + run.arms[0]] : run.arms;
  return (
    <details className="dj-setup ro-technical">
      <summary>
        Equipment and technical details
        <ChevronDown aria-hidden="true" />
      </summary>
      <ul>
        {[...arms, run.gripper, run.cameras].map((label, i) => (
          <li key={i}>{label}</li>
        ))}
      </ul>
      <p>We’ll check the installation requirements and safeguards with qualified professionals at your site.</p>
    </details>
  );
}
