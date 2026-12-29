import { ArrowUpRight } from "lucide-react";
import type { setupForJob } from "@/data/deployableSetups";

/**
 * A "yes" with the robot doing it (owner, 2026-12-29): the benchmark's own clip, who filmed it and how it did, then the
 * equipment in the clip. The email form that asks for it comes right after (`setup` on TaskUpdates). `preload="none"`: nothing is asked of the publisher until the visitor presses play.
 */
export function SetupVideo({ match }: { match: NonNullable<ReturnType<typeof setupForJob>> }) {
  const { setup, tests } = match;
  return (
    <section className="dj-setup" aria-labelledby="setup-title">
      {tests.slice(0, 3).map((test) => (
        <figure key={test.clip}>
          <video
            controls
            muted
            loop
            playsInline
            preload="none"
            poster={test.poster}
            src={test.clip}
            aria-label={`${setup.title}, filmed by ${test.by}`}
          />
          <figcaption>
            <strong>{setup.title}</strong>
            <span>
              {test.by} tested this setup. It got {test.right} of {test.tries} right, at about{" "}
              {Math.floor(test.unitsPerHour).toLocaleString("en-US")} an hour. This isn’t your site.
            </span>
            <a href={test.href} target="_blank" rel="noopener noreferrer">
              See the test
              <ArrowUpRight aria-hidden="true" size={15} />
            </a>
          </figcaption>
        </figure>
      ))}
      <h2 id="setup-title">Want this setup?</h2>
      <p>Here’s the equipment in the video, so you can automate this work.</p>
      <ul>
        {setup.equipment.map(({ name, count }) => (
          <li key={name}>
            {count && count > 1 ? `${count} × ` : ""}
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { workLabels, type PublicRun, type Work, type RunClip } from "@/lib/managedContract";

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
