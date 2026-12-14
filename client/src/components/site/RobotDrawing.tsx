import type { ReactNode } from "react";
import { ROBOT_KIND_LABELS, type RobotKind } from "@/lib/robotKinds";

/* The job illustrations' colours (`TaskThumbnail`): a light ground, an ink line, cream bodies and orange solids. */
const GROUND = "#F8F6EE";
const LINE = "#181A19";
const FILL = "#FFFFFF";
const FILL_DARK = "#FF572E";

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
  // A collaborative arm: rounded links and big round joints on a small base.
  cobot: <>
    <path d="M16 42H34" />
    <path d="M20 42V38H30V42Z" fill={FILL_DARK} />
    <path d="M25 38V21L42 17" strokeWidth="6" stroke={FILL} />
    <path d="M25 38V21L42 17" />
    <circle cx="25" cy="33" r="3" fill={FILL_DARK} />
    <circle cx="25" cy="21" r="3.6" fill={FILL_DARK} />
    <circle cx="42" cy="17" r="3" fill={FILL_DARK} />
    <path d="M42 20V24M39 24H45M39.5 24V28M44.5 24V28" />
  </>,
  // An autonomous forklift: a body with a sensor and no seat, a mast, and a box on its forks.
  forklift: <>
    <path d="M4 43H60" />
    <path d="M22 38V22H46V38Z" fill={FILL} />
    <path d="M36 22V17H42V22" fill={FILL_DARK} />
    <path d="M38.5 14.5C38.5 13 40.5 13 40.5 14.5" />
    <path d="M19 41V8M22 8V22" />
    <path d="M19 40H6" strokeWidth="2.4" />
    <path d="M7 37V27H18V37Z" fill={FILL_DARK} />
    <circle cx="28" cy="40" r="3" fill={GROUND} /><circle cx="41" cy="40" r="3" fill={GROUND} />
  </>,
  // A humanoid on a wheeled base.
  humanoid_wheeled: <>
    <circle cx="32" cy="9" r="4.5" fill={FILL} />
    <path d="M25 16H39V29H25Z" fill={FILL_DARK} />
    <path d="M25 18L19 28M39 18L45 28" />
    <path d="M30 29V34M34 29V34" />
    <path d="M21 34H43V40H21Z" fill={FILL} />
    <circle cx="25" cy="42" r="2.6" fill={GROUND} /><circle cx="39" cy="42" r="2.6" fill={GROUND} />
    <path d="M30 9H34" />
  </>,
  // A four-legged robot, standing.
  quadruped: <>
    <path d="M6 44H58" />
    <rect x="16" y="17" width="28" height="11" rx="4" fill={FILL} />
    <path d="M44 19H51V26H44Z" fill={FILL_DARK} />
    <path d="M48 22.5H49" />
    <path d="M20 28L17 35.5L20 43M26 28L23 35.5L26 43M36 28L33 35.5L36 43M42 28L39 35.5L42 43" />
  </>,
  // A gantry: two posts, a beam, and a carriage lowering a gripper to a box.
  gantry: <>
    <path d="M4 43H60" />
    <path d="M12 43V12M52 43V12" />
    <path d="M9 7H55V12H9Z" fill={FILL} />
    <path d="M26 12V17H38V12" fill={FILL_DARK} />
    <path d="M32 17V29" strokeWidth="4" stroke={FILL_DARK} />
    <path d="M32 17V29" />
    <path d="M27 29H37M28 29V33M36 29V33" />
    <path d="M26 43V35H38V43Z" fill={FILL} />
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
    <RobotIcon kind={kind} />
    {label && <span>{ROBOT_KIND_LABELS[kind]}</span>}
  </span>;
}

/** The drawing alone, for a tile or a row of icons whose words say the kind elsewhere. Decoration only. */
export function RobotIcon({ kind, className }: { kind: RobotKind; className?: string }) {
  return <svg viewBox="0 0 64 48" aria-hidden="true" focusable="false" className={className} data-kind={kind}>
    <rect width="64" height="48" rx="6" fill={GROUND} />
    <g fill="none" stroke={LINE} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{DRAWINGS[kind]}</g>
  </svg>;
}

/**
 * "Any kind of robot" (owner, 2026-12-01: the site's robot preference, `RobotPreferenceTiles`): four small tiles, every kind
 * at once, in the same greens. Decoration only; its words say it.
 */
export function AnyRobotIcon({ className }: { className?: string }) {
  return <svg viewBox="0 0 64 48" aria-hidden="true" focusable="false" className={className} data-kind="any">
    <rect width="64" height="48" rx="6" fill={GROUND} />
    <g fill="none" stroke={LINE} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="15" y="8" width="15" height="13" rx="3" fill={FILL} />
      <rect x="34" y="8" width="15" height="13" rx="3" fill={FILL_DARK} />
      <rect x="15" y="27" width="15" height="13" rx="3" fill={FILL_DARK} />
      <rect x="34" y="27" width="15" height="13" rx="3" fill={FILL} />
    </g>
  </svg>;
}

export default RobotDrawing;
