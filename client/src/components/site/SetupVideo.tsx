import { useEffect, useRef, useState, type ReactNode } from "react";
import { workLabels, type PublicRun, type Work, type RunClip } from "@/lib/managedContract";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import type { setupForJob } from "@/data/deployableSetups";
import { usd, usdCents } from "@/lib/jobEstimate";

const amount = (value: number) => value % 1 ? usdCents(value) : usd(value);
const longDate = (day: string) => new Date(day).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });

// Our own rough estimate of what a seller's page can't tell: sales tax, shipping, putting it together, small parts and
// wiring, and an installer. About 1,650 for the box and its buttons, 800 for the installer and up to 800 in tax, with room
// either way.
const EXTRA_USD = [2000, 5000] as const;

/**
 * A "yes" with the robot doing it (owner, 2026-12-29): the benchmark's own clip, who filmed it and how it did, then what to
 * buy, from whom, and what the place needs. The site buys from the makers itself. The email form that asks about it comes
 * right after (`setup` on TaskUpdates). The words around the list are true of the one setup listed today: a setup with other
 * arms or another box needs its own. `preload="none"`: nothing is asked of the publisher until the visitor presses play.
 */
export function SetupVideo({ match, compare }: {
  match: NonNullable<ReturnType<typeof setupForJob>>;
  compare?: (range: readonly [number, number]) => ReactNode;
}) {
  const { setup, tests } = match;
  const sum = (items: typeof setup.equipment) => items.reduce((total, item) => total + item.listUsd * (item.count ?? 1), 0);
  const total = sum(setup.equipment);
  // The oldest day an amount was seen, so the date is true of every line.
  const seen = setup.equipment.map(item => item.seen).sort()[0];
  const of = (part?: "guard" | "spare") => setup.equipment.filter(item => item.part === part);
  const list = (label: string, items: typeof setup.equipment) => <ul className="dj-buy" aria-label={label}>
    {items.map(({ name, count = 1, href, listUsd, note }) => <li key={name}>
      <a href={href} target="_blank" rel="noopener noreferrer">{count > 1 && `${count} × `}{name}</a>
      <strong>{amount(listUsd * count)}</strong>
      {(count > 1 || note) && <small>{[count > 1 && `${amount(listUsd)} each.`, note].filter(Boolean).join(" ")}</small>}
    </li>)}
  </ul>;
  const folded = (label: string, items: typeof setup.equipment) => <details>
    <summary><span>{label}<small>{items.length} items</small></span><strong>{amount(sum(items))}<ChevronDown aria-hidden="true" /></strong></summary>
    {list(label, items)}
  </details>;
  return <section className="dj-setup" aria-labelledby="setup-title">
    {tests.slice(0, 3).map(test => <figure key={test.clip}>
      <video controls muted loop playsInline preload="none" poster={test.poster} src={test.clip} aria-label={`${setup.title}, filmed by ${test.by}`} />
      <figcaption>
        <strong>{setup.title}</strong>
        <span>{test.by} tested this setup. It got {test.right} of {test.tries} right, at about {Math.floor(test.unitsPerHour).toLocaleString("en-US")} an hour. This isn’t your site.</span>
        <a href={test.href} target="_blank" rel="noopener noreferrer">See the test<ArrowUpRight aria-hidden="true" size={15} /></a>
      </figcaption>
    </figure>)}
    {setup.id === "setup-clear-table-to-tray" && <p>Someone reset the table between attempts. Include that time in the labor you’ll still need.</p>}
    {compare?.([total + EXTRA_USD[0], total + EXTRA_USD[1]])}
    <h2 id="setup-title">Want this setup?</h2>
    <p>For equipment, you pay the suppliers directly. Fullshift bills its service separately.</p>
    <p>Plan for up to four hours a day with light items, about half a pound each. That’s our own starting limit. The maker warns against heavy daily use of these arms.</p>
    <h3>What to buy</h3>
    <p>The equipment in the video:</p>
    {list("The equipment in the video", of())}
    <p>Nobody should be able to reach the arms while they move, and they fall when their power is cut. How you keep people away is up to you. One way is a closed clear box with a stop button and a door that stays locked until the arms are down, like the one linked here. You’d buy it from the shops yourself.</p>
    <div className="dj-match-groups">
      {folded("A clear box you could use, with its lock and buttons", of("guard"))}
      {folded("Spare parts, so one broken piece doesn’t stop the work", of("spare"))}
    </div>
    <p className="dj-buy-total"><strong>Total with this box and the spare parts</strong> <strong>{amount(total)}</strong></p>
    <p>Spread over 36 months, that’s about {usd(total / 36)} a month before interest.</p>
    <p><strong>Not in this total:</strong> sales tax, shipping, putting it together, small parts and wiring, and an installer. Our own rough estimate for these is {usd(EXTRA_USD[0])} to {usd(EXTRA_USD[1])} more.</p>
    <p>You also need a small computer and a stand for the top camera. We have no confirmed amount for them. The arms don’t come with the software that does this job, so ask us about it before you order.</p>
    <p className="dj-buy-notes">The amounts in the list are the sellers’ own, seen on {longDate(seen)}. They can change.</p>
    <h3>What your place needs</h3>
    <ul>
      <li>A sturdy table of about 6 by 4 feet, or the space for one</li>
      <li>A power outlet</li>
      <li>Internet</li>
      <li>Someone to receive the deliveries</li>
    </ul>
  </section>;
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
  const arms = run.arms.length === 2 && run.arms[0] === run.arms[1] ? ["2 × " + run.arms[0]] : run.arms;
  const pace = Math.floor((run.successes * 36000) / run.elapsedSeconds) / 10;
  return (
    <section className="dj-setup fr-evidence" aria-labelledby="fr-setup-title">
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
      <p>
        {run.successes} of {run.attempts} attempts succeeded independently, averaging {pace} good{" "}
        {work.unit && workLabels.unit[work.unit].toLowerCase()} per hour including misses.{" "}
        <a href={run.href} target="_blank" rel="noopener noreferrer">
          See the test at {run.source}
        </a>
      </p>
      <h2 id="fr-setup-title">Want this setup?</h2>
      <p>
        Here’s the equipment in {clip ? "this run" : "the benchmark"}. Fullshift coordinates installation and manages
        the AI.
      </p>
      <ul>
        {[...arms, run.gripper, run.cameras].map((label, i) => (
          <li key={i}>{label}</li>
        ))}
      </ul>
      <small>Your first normal shifts determine acceptance at your site.</small>
    </section>
  );
}
