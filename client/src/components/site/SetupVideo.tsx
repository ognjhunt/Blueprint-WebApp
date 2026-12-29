import { ArrowUpRight } from "lucide-react";
import type { setupForJob } from "@/data/deployableSetups";

/**
 * A "yes" with the robot doing it (owner, 2026-12-29): the benchmark's own clip, who filmed it and how it did, then the
 * equipment in the clip. The email form that asks for it comes right after (`setup` on TaskUpdates). `preload="none"`: nothing is asked of the publisher until the visitor presses play.
 */
export function SetupVideo({ match }: { match: NonNullable<ReturnType<typeof setupForJob>> }) {
  const { setup, tests } = match;
  return <section className="dj-setup" aria-labelledby="setup-title">
    {tests.slice(0, 3).map(test => <figure key={test.clip}>
      <video controls muted loop playsInline preload="none" poster={test.poster} src={test.clip} aria-label={`${setup.title}, filmed by ${test.by}`} />
      <figcaption>
        <strong>{setup.title}</strong>
        <span>{test.by} tested this setup. It got {test.right} of {test.tries} right, at about {Math.floor(test.unitsPerHour).toLocaleString("en-US")} an hour. This isn’t your site.</span>
        <a href={test.href} target="_blank" rel="noopener noreferrer">See the test<ArrowUpRight aria-hidden="true" size={15} /></a>
      </figcaption>
    </figure>)}
    <h2 id="setup-title">Want this setup?</h2>
    <p>Here’s the equipment in the video, so you can automate this work.</p>
    <ul>{setup.equipment.map(({ name, count }) => <li key={name}>{count && count > 1 ? `${count} × ` : ""}{name}</li>)}</ul>
  </section>;
}
