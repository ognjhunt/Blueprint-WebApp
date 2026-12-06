/**
 * The AI-robot reference list (`docs/reference/ai-robot-deployment-companies.md`, checked 2026-12-06) as data: each
 * company's group (A to E) and its website's host, from the list's "Details and sources" entries
 * (`**Name** — domain.tld. …`). Eden Robotics has no company site in the list; its Y Combinator page stands for it.
 *
 * Information for the owner's outreach page only: a plain tag on a research record whose website is on the list. It
 * never decides who may apply or be approved, and the page never hides a row by it unless the owner asks.
 * `server/tests/ai-robot-reference-list.test.ts` fails when this and the markdown list disagree.
 */
export type AiRobotReferenceGroup = "A" | "B" | "C" | "D" | "E";

/** One word for each group, and the list's own heading for it. */
export const AI_ROBOT_REFERENCE_GROUPS: Readonly<Record<AiRobotReferenceGroup, { word: string; heading: string }>> = {
  A: { word: "Direct", heading: "Rents or sells single-job AI robots directly to sites" },
  B: { word: "Integrator", heading: "Deploys other companies' robots or models at sites" },
  C: { word: "Maker", heading: "Makes its own humanoid or general-purpose robot and deploys it, mostly to large customers" },
  D: { word: "Model", heading: "Makes the model and reaches sites through partners" },
  E: { word: "Borderline", heading: "Near the line, kept for contrast" },
};

/** `site`: the website's host without `www.`, or for Eden Robotics a host and path. */
export const AI_ROBOT_REFERENCE_LIST: ReadonlyArray<{ group: AiRobotReferenceGroup; name: string; site: string }> = [
  { group: "A", name: "Tutor Intelligence", site: "tutorintelligence.com" },
  { group: "A", name: "Dyna Robotics", site: "dyna.co" },
  { group: "A", name: "Ultra", site: "ultra.tech" },
  { group: "A", name: "Weave Robotics", site: "weaverobotics.com" },
  { group: "A", name: "Chef Robotics", site: "chefrobotics.ai" },
  { group: "A", name: "Collaborative Robotics (Cobot)", site: "co.bot" },
  { group: "A", name: "Standard Bots", site: "standardbots.com" },
  { group: "A", name: "Avatar Robotics", site: "avatarrobotics.com" },
  { group: "A", name: "Dexterity", site: "dexterity.ai" },
  { group: "A", name: "Robot.com", site: "robot.com" },
  { group: "A", name: "CloudChef", site: "cloudchef.co" },
  { group: "A", name: "Theseus Robotics", site: "theseus.bot" },
  { group: "A", name: "Eden Robotics", site: "ycombinator.com/companies/eden-robotics" },
  { group: "B", name: "Mecka AI", site: "mecka.ai" },
  { group: "B", name: "Formic", site: "formic.co" },
  { group: "B", name: "Humanoid as a Service", site: "humanoidasaservice.com" },
  { group: "B", name: "Asylon Robotics", site: "asylonrobotics.com" },
  { group: "C", name: "Agility Robotics", site: "agilityrobotics.com" },
  { group: "C", name: "Figure AI", site: "figure.ai" },
  { group: "C", name: "Apptronik", site: "apptronik.com" },
  { group: "C", name: "Boston Dynamics (Atlas)", site: "bostondynamics.com" },
  { group: "C", name: "Humanoid (UK)", site: "thehumanoid.ai" },
  { group: "C", name: "Reflex Robotics", site: "reflexrobotics.com" },
  { group: "C", name: "Hexagon Robotics", site: "robotics.hexagon.com" },
  { group: "C", name: "Walden Robotics", site: "waldenrobotics.com" },
  { group: "C", name: "AgiBot", site: "agibot.com" },
  { group: "C", name: "UBTECH", site: "ubtrobot.com" },
  { group: "C", name: "Galbot", site: "galbot.com" },
  { group: "C", name: "Robotera", site: "robotera.com" },
  { group: "D", name: "Physical Intelligence", site: "pi.website" },
  { group: "D", name: "Skild AI", site: "skild.ai" },
  { group: "D", name: "Generalist AI", site: "generalistai.com" },
  { group: "D", name: "Google DeepMind Gemini Robotics", site: "deepmind.google" },
  { group: "D", name: "NVIDIA Isaac GR00T", site: "nvidia.com" },
  { group: "D", name: "Field AI", site: "fieldai.com" },
  { group: "D", name: "Sanctuary AI", site: "sanctuary.ai" },
  { group: "D", name: "RLWRLD", site: "rlwrld.ai" },
  { group: "D", name: "Mimic", site: "mimicrobotics.com" },
  { group: "E", name: "Ambi Robotics", site: "ambirobotics.com" },
  { group: "E", name: "Pickle Robot", site: "picklerobot.com" },
  { group: "E", name: "Path Robotics", site: "path-robotics.com" },
  { group: "E", name: "GrayMatter Robotics", site: "graymatter-robotics.com" },
  { group: "E", name: "Mowito", site: "mowito.ai" },
  { group: "E", name: "Diligent Robotics (Moxi)", site: "diligentrobots.com" },
  { group: "E", name: "Extend Robotics", site: "extendrobotics.com" },
  { group: "E", name: "RoboStore / Robo Inc.", site: "robostore.com" },
];

/** A website's host and path, lower case, without scheme, `www.` or a trailing slash; null when it does not read. */
export function referenceSiteOf(website: string | null | undefined): string | null {
  const raw = String(website ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    const host = url.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
    if (!host.includes(".")) return null;
    const path = url.pathname.replace(/\/+$/, "").toLowerCase();
    return `${host}${path}`;
  } catch {
    return null;
  }
}

/**
 * The list entry a website belongs to: its host is an entry's host or under it (`www.`, `shop.`), or, for an entry with a
 * path, the website is that page or under it. Null when the website is not on the list.
 */
export function aiRobotReferenceEntry(website: string | null | undefined) {
  const site = referenceSiteOf(website);
  if (!site) return null;
  const host = site.split("/")[0];
  return AI_ROBOT_REFERENCE_LIST.find(entry => entry.site.includes("/")
    ? site === entry.site || site.startsWith(`${entry.site}/`)
    : host === entry.site || host.endsWith(`.${entry.site}`)) ?? null;
}
