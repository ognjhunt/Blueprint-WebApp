import { useEffect, useState } from "react";
import { deploymentEmbodimentCatalog as catalog } from "@/lib/deploymentEmbodimentSupport";
import photographs from "@/data/deploymentEmbodimentImages.json";

type ProductImage = { src: string; source_url: string; credit: string; visual_kind: string; portrayal: string; license_note: string; notice_url?: string; alt: string };
export const deploymentRobotImages = photographs as Record<string, ProductImage>;

/** The site's palette (`--site-*` in index.css), for the schematic's parts. */
const C = { paper: "var(--site-paper)", panel: "var(--site-panel)", panelStrong: "var(--site-panel-strong)", line: "var(--site-line)",
  control: "var(--site-control)", ink: "var(--site-ink)", green: "var(--site-action)", greenMid: "var(--site-action-mid)",
  greenPale: "var(--site-action-pale)", amber: "var(--site-accent)" };

const configurations: Record<string, { shell: string; joint: string; family: "industrial" | "cobot" | "tabletop" | "torso" }> = {
  universal_robots_ur5e: { shell: C.greenPale, joint: C.greenMid, family: "cobot" },
  universal_robots_ur5e_bimanual: { shell: C.greenPale, joint: C.greenMid, family: "cobot" },
  trlc_dk1_bimanual: { shell: C.panel, joint: C.green, family: "tabletop" },
  almond_axol: { shell: C.greenMid, joint: C.ink, family: "torso" },
  fanuc_crx_10ia_l: { shell: C.paper, joint: C.greenMid, family: "cobot" },
  fanuc_m710ic_45m: { shell: C.amber, joint: C.ink, family: "industrial" },
  yaskawa_gp12: { shell: C.greenMid, joint: C.green, family: "industrial" },
  yaskawa_gp20: { shell: C.greenMid, joint: C.green, family: "industrial" },
  i2rt_yam_bimanual: { shell: C.panelStrong, joint: C.greenMid, family: "tabletop" },
  agilex_piper_bimanual: { shell: C.line, joint: C.green, family: "tabletop" },
  standard_bots_ro1: { shell: C.panelStrong, joint: C.ink, family: "industrial" },
  standard_bots_core: { shell: C.panelStrong, joint: C.ink, family: "industrial" },
  franka_research_3_bimanual: { shell: C.paper, joint: C.green, family: "cobot" },
  kinova_gen3_bimanual: { shell: C.control, joint: C.ink, family: "cobot" },
  ufactory_xarm7_bimanual: { shell: C.panel, joint: C.greenMid, family: "cobot" },
  kuka_lbr_iiwa_14: { shell: C.paper, joint: C.amber, family: "cobot" },
};

function SchematicArm({ x, paired, index, shell, joint, family }: {
  x: number; paired: boolean; index: number; shell: string; joint: string; family: string;
}) {
  const direction = paired && index === 1 ? -1 : 1;
  const points = family === "industrial" ? [[0, 2], [0, -43], [28, -82], [67, -63], [76, -45]]
    : family === "torso" ? [[0, -26], [direction * 24, -42], [direction * 38, -4], [direction * 69, -25], [direction * 80, -18]]
      : [[0, 0], [direction * -9, -38], [direction * 21, -73], [direction * 55, -54], [direction * 65, -37]];
  const path = points.map(point => point.join(",")).join(" ");
  const last = points[points.length - 1];
  return <g transform={`translate(${x} 135)`}>
    <ellipse cx="0" cy="7" rx="23" ry="5" style={{ fill: C.line }} opacity=".6" />
    <rect x="-18" y="-3" width="36" height="10" rx="3" style={{ fill: joint }} />
    <polyline points={path} fill="none" style={{ stroke: C.ink }} strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" />
    <polyline points={path} fill="none" style={{ stroke: shell }} strokeWidth={family === "industrial" ? "17" : "14"} strokeLinecap="round" strokeLinejoin="round" />
    {points.slice(0, -1).map(([cx, cy], i) => <g key={i}><circle cx={cx} cy={cy} r={i === 0 ? 10 : 8} style={{ fill: joint }} /><circle cx={cx} cy={cy} r="3.3" style={{ fill: C.paper }} opacity=".8" /></g>)}
    <g transform={`translate(${last[0]} ${last[1]}) rotate(${direction * -12})`}>
      <rect x="-9" y="-5" width="18" height="10" rx="2" style={{ fill: joint }} />
      <path d="M-6 4v13h4M6 4v13H2" fill="none" style={{ stroke: joint }} strokeWidth="4" strokeLinejoin="round" />
    </g>
  </g>;
}

export function RobotConfigurationVisual({ embodimentId }: { embodimentId: string }) {
  const [failed, setFailed] = useState(false);
  const robot = catalog.embodiments.find(row => row.embodiment_id === embodimentId);
  const photo = deploymentRobotImages[embodimentId];
  useEffect(() => setFailed(false), [embodimentId, photo?.src]);
  if (!robot) return null;
  const trait = configurations[embodimentId] || configurations.universal_robots_ur5e;
  const paired = robot.arm_count === 2;
  return <div className="embodiment-artwork">
    {photo && !failed ? <img className="embodiment-product-image" src={photo.src} width="480" height="320" loading="lazy" decoding="async"
      alt={`${robot.display_name}: ${photo.alt}`} onError={() => setFailed(true)} />
      : <svg className="embodiment-configuration-svg" viewBox="0 0 320 180" role="img" aria-label={`${robot.display_name}: schematic ${paired ? "two-arm" : "single-arm"} configuration, not exact model geometry`}>
        <ellipse cx="165" cy="147" rx="117" ry="13" style={{ fill: C.line }} opacity=".5" />
        <path d="M39 144H285M62 154H266" style={{ stroke: C.line }} strokeWidth="1.5" />
        {trait.family === "torso" && <g><path d="M135 140V81Q160 65 185 81V140" style={{ fill: trait.shell, stroke: C.ink, strokeWidth: 3 }} /><rect x="149" y="53" width="22" height="20" rx="5" style={{ fill: trait.joint }} /><circle cx="160" cy="61" r="3" style={{ fill: C.greenPale }} /></g>}
        {paired ? <><SchematicArm x={trait.family === "torso" ? 137 : 96} paired index={0} {...trait} /><SchematicArm x={trait.family === "torso" ? 183 : 230} paired index={1} {...trait} /></>
          : <SchematicArm x={120} paired={false} index={0} {...trait} />}
      </svg>}
    <span className="embodiment-artwork-caption">{photo && !failed ? photo.visual_kind === "simulator_asset_render" ? "Simulator render" : photo.visual_kind.includes("render") ? "Manufacturer render" : "Product image" : "Configuration illustration"}</span>
  </div>;
}
