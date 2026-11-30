import { useEffect, useState, type ReactNode } from "react";
import { pilotJobTypeOf } from "@/lib/pilotOfferFit";
import type { OfferJobType } from "@/lib/pilotOffers";

/** The kinds a job's illustration is drawn for: the offer form's kinds of job, and inspection (an existing fallback). */
export type JobIllustrationKind = OfferJobType | "inspection";

/**
 * Which drawing a job without a picture gets: the kind the offer form names, read from the job's keyword type
 * (`pilotJobTypeOf`), else from words in its title and type, else "other". Never a photo, so never mistaken for one.
 */
export function jobIllustrationKind(title: string, taskFamily: string): JobIllustrationKind {
  const words = `${title} ${taskFamily}`;
  const typed = pilotJobTypeOf(null, taskFamily);
  if (typed && typed !== "other") return typed;
  // The existing fallbacks, as before: a pallet or a stack, then inspection.
  if (/pallet|stack/i.test(words)) return "palletizing";
  if (/inspect|scan/i.test(words)) return "inspection";
  if (/unload|truck|trailer|container/i.test(words)) return "unloading";
  if (/clean|wipe|sweep|wash/i.test(words)) return "cleaning";
  if (/tend|machine|cnc|press|lathe/i.test(words)) return "machine_tending";
  if (/move|carry|transport|deliver|tote|cart/i.test(words)) return "transport";
  if (/pick|place|pack|sort|kit|load/i.test(words)) return "pick_and_place";
  return "other";
}

/* The page's greens: a pale ground, a dark green line, two light fills. One clean line drawing per kind of job. */
const GROUND = "#edf1e8";
const LINE = "#3f6b52";
const FILL = "#d3e0cc";
const FILL_DARK = "#b9cdb2";
const FLOOR = "#a9bcab";

const DRAWINGS: Readonly<Record<JobIllustrationKind, ReactNode>> = {
  // An arm lifts a box from one table to another.
  pick_and_place: <>
    <path d="M24 98H84M30 98V118M78 98V118M156 98H216M162 98V118M210 98V118" />
    <path d="M40 98V84H62V98Z" fill={FILL} />
    <path d="M108 118H132V108H108Z" fill={FILL_DARK} />
    <path d="M120 108L112 68L150 50" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M120 108L112 68L150 50" />
    <circle cx="112" cy="68" r="4.5" fill={GROUND} />
    <circle cx="150" cy="50" r="4" fill={GROUND} />
    <path d="M150 54V62M142 62H158M144 62V70M156 62V70" />
    <path d="M140 72H160V88H140Z" fill={FILL} />
    <path d="M174 98V84H196V98Z" fill={FILL} strokeDasharray="3 3" />
  </>,
  // Cartons stacked on a pallet at the end of a conveyor.
  palletizing: <>
    <path d="M18 80H96M24 80V118M90 80V118" />
    <circle cx="34" cy="85" r="3" /><circle cx="57" cy="85" r="3" /><circle cx="80" cy="85" r="3" />
    <path d="M54 80V62H80V80Z" fill={FILL} />
    <path d="M102 70H124M118 65L125 70L118 75" />
    <path d="M136 112H220M136 118H220M142 112V118M178 112V118M214 112V118" />
    <path d="M140 112V90H162V112ZM162 112V90H184V112ZM184 112V90H206V112Z" fill={FILL} />
    <path d="M150 90V68H172V90ZM172 90V68H194V90Z" fill={FILL_DARK} />
  </>,
  // An arm reaches into a machine through its open door.
  machine_tending: <>
    <path d="M128 118V40H214V118Z" fill={FILL} />
    <path d="M140 54H186V96H140Z" fill={GROUND} />
    <path d="M196 54H206M196 64H206M196 74H206" />
    <circle cx="201" cy="92" r="5" fill={FILL_DARK} />
    <path d="M44 118H72V106H44Z" fill={FILL_DARK} />
    <path d="M58 106L66 66L120 74" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M58 106L66 66L120 74" />
    <circle cx="66" cy="66" r="4.5" fill={GROUND} />
    <path d="M120 74L150 76M150 70V82" />
    <path d="M152 70H166V82H152Z" fill={FILL_DARK} />
  </>,
  // A mobile robot carries a tote along a marked route.
  transport: <>
    <path d="M20 118H220" />
    <path d="M24 108H64M160 108H212" strokeDasharray="4 5" stroke={FLOOR} />
    <path d="M84 104V86H156V104Z" fill={FILL} />
    <path d="M96 86V64H144V86" fill={FILL_DARK} />
    <path d="M96 64H144" />
    <circle cx="98" cy="110" r="7" fill={GROUND} /><circle cx="142" cy="110" r="7" fill={GROUND} />
    <path d="M148 95H150" />
    <path d="M50 80H70M44 90H66M56 70H72" stroke={FLOOR} />
  </>,
  // Boxes come out of an open trailer onto the floor.
  unloading: <>
    <path d="M20 40H112V104H20Z" fill={FILL} />
    <path d="M30 52H102V104H30Z" fill={GROUND} />
    <path d="M36 104V86H56V104ZM56 104V86H76V104ZM46 86V68H66V86Z" fill={FILL_DARK} />
    <circle cx="44" cy="110" r="7" fill={GROUND} /><circle cx="90" cy="110" r="7" fill={GROUND} />
    <path d="M112 104H124" />
    <path d="M126 70H150M144 65L151 70L144 75" />
    <path d="M160 118V98H184V118ZM184 118V98H208V118ZM172 98V78H196V98Z" fill={FILL} />
    <path d="M124 118H220" />
  </>,
  // A floor-cleaning robot leaves a clean track behind it.
  cleaning: <>
    <path d="M20 118H220" />
    <path d="M24 112H104" strokeWidth="6" stroke={FILL} />
    <path d="M110 112C110 92 124 80 150 80C176 80 190 92 190 112Z" fill={FILL} />
    <path d="M128 92H172" />
    <circle cx="164" cy="98" r="3" fill={LINE} />
    <path d="M108 116H122M178 116H192" strokeWidth="3" />
    <path d="M58 76L62 66L66 76L76 80L66 84L62 94L58 84L48 80Z" fill={FILL_DARK} />
    <path d="M90 62L92 57L94 62L99 64L94 66L92 71L90 66L85 64Z" fill={FILL_DARK} />
  </>,
  // The general job: a box moved from one place to another.
  other: <>
    <path d="M18 115H222M35 95V115M96 95V115M32 95H100" />
    <path d="M38 87H94L105 96H28Z" fill={FILL_DARK} />
    <path d="M42 87V63L68 51L91 64V87M42 63L65 76L91 64M65 76V91" fill={FILL} />
    <path d="M111 63H150M143 57L151 63L143 69" />
    <path d="M159 75L196 62L221 77L185 93ZM159 75V103L185 117L221 101V77M185 93V117" fill={FILL_DARK} />
    <path d="M174 68V52L192 45L207 54V69M174 52L190 61L207 54M190 61V77" fill={FILL} />
  </>,
  // Inspection: a camera over an item on a table.
  inspection: <>
    <path d="M18 115H222M35 95V115M96 95V115M32 95H100" />
    <path d="M38 87H94L105 96H28Z" fill={FILL_DARK} />
    <path d="M42 87V63L68 51L91 64V87M42 63L65 76L91 64M65 76V91" fill={FILL} />
    <path d="M111 63H150M143 57L151 63L143 69" />
    <path d="M172 99H212V76H172ZM187 31V55M174 32H203V46H174Z" fill={FILL_DARK} />
    <path d="M181 54L168 70M197 54L211 70" strokeDasharray="3 3" />
  </>,
};

/**
 * The job's thumbnail: a render of its simulation, or a frame of the site's own video (`server/utils/jobThumbnail.ts`). No
 * stock photos: a job without one yet, or whose video was withdrawn, shows a line drawing of its kind of job, labelled as
 * an illustration ("Job illustration · not a site photo").
 */
export function TaskThumbnail({ src, title, taskFamily, source }: { src?: string | null; title: string; taskFamily: string;
  source?: "simulation_render" | "company_clip_frame" | null }) {
  const rendered = source === "simulation_render";
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const kind = jobIllustrationKind(title, taskFamily);
  return <figure className="ms-task-thumbnail">
    {src && !failed ? <img src={src} alt={`${rendered ? "The simulation of the site" : "A frame of the site's video"}: ${title}`} width={480} height={300} loading="lazy" onError={() => setFailed(true)} /> :
      <svg viewBox="0 0 240 150" role="img" aria-label={`Illustration of ${taskFamily || "a job"}, not a site photo`} data-kind={kind}>
        <rect width="240" height="150" fill={GROUND} />
        <g fill="none" stroke={LINE} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">{DRAWINGS[kind]}</g>
      </svg>}
    <figcaption>{src && !failed ? rendered ? "Simulation of the site" : "From the site's video" : "Job illustration · not a site photo"}</figcaption>
  </figure>;
}

/**
 * One kind of job's line drawing on its own (spec 10: a company's page shows the jobs it takes as these drawings, each
 * with its name beside it). Decoration: the label says it in words.
 */
export function JobDrawing({ kind }: { kind: JobIllustrationKind }) {
  return <svg className="job-drawing" viewBox="0 0 240 150" aria-hidden="true" focusable="false" data-kind={kind}>
    <rect width="240" height="150" fill={GROUND} />
    <g fill="none" stroke={LINE} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">{DRAWINGS[kind]}</g>
  </svg>;
}
