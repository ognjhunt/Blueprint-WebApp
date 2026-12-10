/**
 * Words for one row of the "Your jobs" list (`TaskRows`): the place line and the title, from what the job already holds.
 */

const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * The grey line under the title: the site's name and its place, once when they are the same or one holds the other
 * ("Austin, TX · Austin, TX" is "Austin, TX"; "6801 Burnet Road, Austin, TX" with "Burnet Road" is the longer one).
 */
export function placeLine(siteName: string, location: string): string {
  const name = siteName.trim(), place = location.trim();
  if (!place) return name;
  if (!name) return place;
  const a = norm(name), b = norm(place);
  if (!a || !b || a === b) return place.length >= name.length ? place : name;
  if (a.includes(b)) return name;
  if (b.includes(a)) return place;
  return `${name} · ${place}`;
}

/** "5 Dec 2026", or "" when the job has no usable date. */
export function postedDate(createdAt: string | null | undefined): string {
  const time = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(time) ? new Date(time).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" }) : "";
}

/**
 * The row's title: the job's own words (the server gives its statement, else the first words of its description), else
 * "Untitled job, posted <date>". The server's old placeholder is never shown, even from an older reply.
 */
export function rowTitle(title: string, createdAt: string | null | undefined): string {
  const words = title.replace(/\s+/g, " ").trim();
  if (words && words.toLowerCase() !== "task statement pending") return words;
  const date = postedDate(createdAt);
  return date ? `Untitled job, posted ${date}` : "Untitled job";
}
