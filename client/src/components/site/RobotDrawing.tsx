import type { ReactNode } from "react";
import { ROBOT_KIND_LABELS, type RobotKind } from "@/lib/companyProfiles";

/* The job illustrations' greens (`TaskThumbnail`): a pale ground, a dark green line, two light fills. */
const GROUND = "#edf1e8";
const LINE = "#3f6b52";
const FILL = "#d3e0cc";
const FILL_DARK = "#b9cdb2";

/** One small clean line drawing per kind of robot, on a 64 by 48 grid. */
const DRAWINGS: Readonly<Record<RobotKind, ReactNode>> = {
  // A fixed arm on its base, its gripper open.
  arm: <>
    <path d="M14 42H34" />
    <path d="M18 42V36H30V42Z" fill={FILL_DARK} />
    <path d="M24 36L20 20L40 12" strokeWidth="4.5" stroke={FILL} />
    <path d="M24 36L20 20L40 12" />
    <circle cx="20" cy="20" r="2.6" fill={GROUND} />
    <path d="M40 12L46 14M46 14L47 9M46 14L50 17" />
  </>,
  // A mobile robot with a tote on top.
  mobile: <>
    <path d="M8 43H56" />
    <path d="M14 38V28H50V38Z" fill={FILL} />
    <path d="M20 28V20H44V28" fill={FILL_DARK} />
    <circle cx="20" cy="40" r="3" fill={GROUND} /><circle cx="44" cy="40" r="3" fill={GROUND} />
    <path d="M45 33H46" />
  </>,
  // An arm on a mobile base.
  mobile_arm: <>
    <path d="M8 43H56" />
    <path d="M12 38V30H40V38Z" fill={FILL} />
    <circle cx="18" cy="40" r="3" fill={GROUND} /><circle cx="34" cy="40" r="3" fill={GROUND} />
    <path d="M26 30L30 16L46 12" strokeWidth="4.5" stroke={FILL_DARK} />
    <path d="M26 30L30 16L46 12" />
    <circle cx="30" cy="16" r="2.4" fill={GROUND} />
    <path d="M46 12L51 15M51 15L52 10" />
  </>,
  // A humanoid, standing.
  humanoid: <>
    <circle cx="32" cy="9" r="4.5" fill={FILL} />
    <path d="M25 16H39V31H25Z" fill={FILL_DARK} />
    <path d="M25 18L19 29M39 18L45 29" />
    <path d="M28 31V44M36 31V44" />
    <path d="M30 9H34" />
  </>,
  // A floor cleaner leaving a clean track.
  cleaning: <>
    <path d="M6 43H58" />
    <path d="M8 40H26" strokeWidth="4" stroke={FILL} />
    <path d="M28 40C28 31 34 26 42 26C50 26 56 31 56 40Z" fill={FILL} />
    <path d="M35 32H49" />
    <path d="M14 26L15.5 22L17 26L21 27.5L17 29L15.5 33L14 29L10 27.5Z" fill={FILL_DARK} />
  </>,
  // Any other robot: a cog.
  other: <>
    <circle cx="32" cy="24" r="10" fill={FILL} />
    <circle cx="32" cy="24" r="4" fill={GROUND} />
    <path d="M32 9V13M32 35V39M17 24H21M43 24H47M21.4 13.4L24.2 16.2M39.8 31.8L42.6 34.6M21.4 34.6L24.2 31.8M39.8 16.2L42.6 13.4" />
  </>,
};

/**
 * A kind of robot as a small labelled line drawing (spec 10), in the style of the job illustrations. The drawing is
 * decoration; the label beside it says the kind in words.
 */
export function RobotDrawing({ kind, label = true }: { kind: RobotKind; label?: boolean }) {
  return <span className="robot-drawing" data-kind={kind}>
    <svg viewBox="0 0 64 48" aria-hidden="true" focusable="false">
      <rect width="64" height="48" rx="6" fill={GROUND} />
      <g fill="none" stroke={LINE} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{DRAWINGS[kind]}</g>
    </svg>
    {label && <span>{ROBOT_KIND_LABELS[kind]}</span>}
  </span>;
}

export default RobotDrawing;
