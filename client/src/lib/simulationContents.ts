/**
 * What a delivered simulation package really holds, said to the site in the same facts a deployment company reads
 * (outreach audit, 2026-11-27: 7 of the 9 packages built were the room only, and the site's page said "ready" alone).
 *
 * From the stored package (`website_company_simulation.v1`): `object_included` when the Pipeline sent it, else whether
 * the package's files hold the object part, which the Pipeline writes at the package's top level as `object.*`
 * (its `website_company_simulation.py`: "the parts (scene/room.*, scene/room_collision.*, object.*)"); and whether
 * `success_rule.json` is in it. A flag, never a gate: the job stays posted and nothing is asked of the site.
 */
export interface SimulationContents {
  /** The job's object is in the simulation. */
  objectIncluded: boolean;
  /** The simulation carries the success rule (`success_rule.json`). */
  successRuleIncluded: boolean;
  /**
   * A package of `website_company_simulation.v2` (owner, 2026-12-16: built with SpAItial Proxima-1): every object the
   * video shows is a separate body in it, whether or not the job's object is marked among them (`objectIncluded` is
   * false for it, as the Pipeline says, because none is marked). Absent for a version 1 package.
   */
  separateObjects?: true;
  /** The Pipeline's `flags` for a version 2 package, as it sent them. Absent for a version 1 package. */
  flags?: string[];
}

const OBJECT_PART = /^object\.[A-Za-z0-9]+$/;
export const SUCCESS_RULE_FILE = "success_rule.json";

export function simulationContentsOf(pkg: { object_included?: boolean; files: readonly string[]; schema_version?: string;
  flags?: readonly string[] }): SimulationContents {
  const version2 = pkg.schema_version === "website_company_simulation.v2";
  return {
    objectIncluded: typeof pkg.object_included === "boolean" ? pkg.object_included : pkg.files.some(name => OBJECT_PART.test(name)),
    successRuleIncluded: pkg.files.includes(SUCCESS_RULE_FILE),
    ...(version2 ? { separateObjects: true as const, flags: [...(pkg.flags ?? [])] } : {}),
  };
}

/** A strict reader of the status route's field: anything else is "not known", and the page says only "ready". */
export function readSimulationContents(value: unknown): SimulationContents | null {
  if (!value || typeof value !== "object") return null;
  const { objectIncluded, successRuleIncluded, separateObjects, flags } = value as Record<string, unknown>;
  if (typeof objectIncluded !== "boolean" || typeof successRuleIncluded !== "boolean") return null;
  return { objectIncluded, successRuleIncluded,
    ...(separateObjects === true ? { separateObjects: true as const } : {}),
    ...(Array.isArray(flags) && flags.every(flag => typeof flag === "string") ? { flags: flags as string[] } : {}) };
}

/**
 * Under "The simulation of your site is ready." for a room package (the company's SIMULATION_WITHOUT_OBJECT). True for
 * each kind of room package the Pipeline ships, which the stored record cannot tell apart (review, 2026-11-27): the
 * job's objects taken out of the room scan, the job's objects left as part of the scan (the geometry-only route:
 * "The job's objects are part of the room scan; they are not separate files."), and a job with no object of its own
 * (walking or driving to a place). In none of them is anything a separate object, so the room may still show it.
 */
export const SIMULATION_ROOM_ONLY = "It shows your room. Nothing in it is set up as a separate object a robot can move, and it has no rule for what counts as done.";
/** The same, when the package does carry a success rule of its own (a navigation job's goal region). */
export const SIMULATION_ROOM_ONLY_WITH_RULE = "It shows your room. Nothing in it is set up as a separate object a robot can move.";
/** The object is in it, but the package has no success rule. */
export const SIMULATION_NO_RULE = "It does not check what counts as done.";

/** A version 2 package, for the site: each object the video shows is its own body. */
export const SIMULATION_SEPARATE_OBJECTS = "Every object in your video is a separate body in it.";
/** The same, for a deployment company reading the job. */
export const SIMULATION_SEPARATE_OBJECTS_COMPANY = "Every object the site filmed is a separate body in it.";
/** The job's object is among the bodies of a version 2 package, which does not say which one it is. */
export const SIMULATION_JOB_OBJECT_NOT_MARKED = "The job's object is among them, but not marked.";

/**
 * What a version 2 package says of itself in its `flags`, in words, one line each; the flags that are not known here
 * say nothing. `job_object_not_identified` is said by `SIMULATION_JOB_OBJECT_NOT_MARKED`, beside the line it belongs to.
 */
export function simulationFlagLines(flags: readonly string[] | null | undefined): string[] {
  const said: Record<string, string> = {
    intrinsics_estimated: "The camera settings behind it were estimated; the video did not carry them.",
    isaac_sim_dropped_for_size: "The Isaac Sim files (isaac_sim/) are not in this package: it was over the size limit.",
    urdf_dropped_for_size: "The URDF files (urdf/) are not in this package: it was over the size limit.",
    viewer_too_large: "The 3D view is not available: its file was over the size limit.",
  };
  return (flags ?? []).flatMap(flag => (Object.hasOwn(said, flag) ? [said[flag]] : []));
}

/** The lines under a version 2 package's buttons for what it holds: the bodies, the job's object, then its flags. */
export function simulationPackageLines(contents: Pick<SimulationContents, "separateObjects" | "flags"> | null | undefined,
  audience: "site" | "company"): string[] {
  if (!contents?.separateObjects) return [];
  return [audience === "site" ? SIMULATION_SEPARATE_OBJECTS : SIMULATION_SEPARATE_OBJECTS_COMPANY,
    ...(contents.flags?.includes("job_object_not_identified") ? [SIMULATION_JOB_OBJECT_NOT_MARKED] : []),
    ...simulationFlagLines(contents.flags)];
}

/** The line under "ready" for what the package holds, or null for a full package. */
export function simulationContentsLine(contents: SimulationContents | null | undefined): string | null {
  if (!contents) return null;
  // A version 2 package is not a room without objects: `simulationPackageLines` says what it holds.
  if (contents.separateObjects) return contents.successRuleIncluded ? null : SIMULATION_NO_RULE;
  if (!contents.objectIncluded) return contents.successRuleIncluded ? SIMULATION_ROOM_ONLY_WITH_RULE : SIMULATION_ROOM_ONLY;
  return contents.successRuleIncluded ? null : SIMULATION_NO_RULE;
}

/** The site's own success rule, said as its own words when the simulation does not check it. */
export const youSaidDoneMeans = (rule: string) => `You said done means: ${rule.trim().replace(/[.!?]+$/, "")}.`;
