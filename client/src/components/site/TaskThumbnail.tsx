import { useEffect, useState, type ReactNode } from "react";
import { simulationOn } from "@/lib/simulationRequest";
import { JOB_DRAWING_LABELS, jobDrawingFor, type JobDrawingKind } from "@/lib/jobDrawings";

export { jobIllustrationKind, type JobIllustrationKind } from "@/lib/jobDrawings";

/*
 * Coloured as the Fullshift concept screen's illustration (2026-12-14): a peach ground (`--site-action-pale`), an ink line
 * (`--site-ink`), cream bodies (`--site-panel`) and the orange (`--site-accent`) for the one bold shape. One clean line
 * drawing per kind of job
 * (`JOB_DRAWING_KINDS`; owner, 2026-12-01: "add more drawings for common kinds"), each with one bold shape that still
 * reads as a 48px list icon. No photo, no person, no face: a drawing of the kind of job, never of the site.
 */
const GROUND = "#FDC6AA";
const LINE = "#181A19";
const FILL = "#F8F6EE";
const FILL_DARK = "#FF572E";
const FLOOR = "#5B5E5A";

const DRAWINGS: Readonly<Record<JobDrawingKind, ReactNode>> = {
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
  // An arm reaches into a bin of loose parts and lifts one out.
  bin_picking: <>
    <path d="M40 78L47 62L63 68L56 84Z" fill={FILL_DARK} />
    <circle cx="80" cy="72" r="9" fill={FILL_DARK} />
    <path d="M94 80L98 60L111 63L107 83Z" fill={FILL_DARK} />
    <path d="M116 82L124 67L140 74L132 89Z" fill={FILL_DARK} />
    <path d="M38 118L28 76H146L136 118Z" fill={FILL} />
    <path d="M20 118H220" />
    <path d="M176 118H200V108H176Z" fill={FILL_DARK} />
    <path d="M188 108L194 66L152 42" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M188 108L194 66L152 42" />
    <circle cx="194" cy="66" r="4.5" fill={GROUND} />
    <circle cx="152" cy="42" r="4" fill={GROUND} />
    <path d="M152 46V52M145 52H159" />
    <path d="M144 55L148 52H156L160 55L157 67L145 66Z" fill={FILL_DARK} />
  </>,
  // An arm lifts the top carton off a pallet's stack; a conveyor takes the cartons away.
  depalletizing: <>
    <path d="M20 112H104M20 118H104M26 112V118M62 112V118M98 112V118" />
    <path d="M24 112V90H50V112ZM50 112V90H76V112ZM76 112V90H102V112Z" fill={FILL} />
    <path d="M24 90V68H50V90Z" fill={FILL_DARK} />
    <path d="M50 90V68H76V90Z" strokeDasharray="3 3" />
    <path d="M108 118H132V108H108Z" fill={FILL_DARK} />
    <path d="M120 108L128 66L86 40" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M120 108L128 66L86 40" />
    <circle cx="128" cy="66" r="4.5" fill={GROUND} />
    <circle cx="86" cy="40" r="4" fill={GROUND} />
    <path d="M86 44V48M78 48H94" />
    <path d="M74 50H98V68H74Z" fill={FILL_DARK} />
    <path d="M148 92H222M154 92V118M216 92V118" />
    <circle cx="166" cy="97" r="3" /><circle cx="186" cy="97" r="3" /><circle cx="206" cy="97" r="3" />
    <path d="M178 92V72H202V92Z" fill={FILL} />
  </>,
  // An arm sets an item into an open carton; a sealed carton waits beside it.
  case_packing: <>
    <path d="M20 118H220" />
    <path d="M50 86L58 70H98L106 86Z" fill={FILL_DARK} />
    <path d="M44 118V86H112V118Z" fill={FILL} />
    <path d="M44 86L30 74M112 86L126 74" />
    <path d="M140 118H164V108H140Z" fill={FILL_DARK} />
    <path d="M152 108L146 64L98 48" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M152 108L146 64L98 48" />
    <circle cx="146" cy="64" r="4.5" fill={GROUND} />
    <circle cx="98" cy="48" r="4" fill={GROUND} />
    <path d="M98 52V58M90 58H106M92 58V64M104 58V64" />
    <path d="M92 64H104V80H92Z" fill={FILL_DARK} />
    <path d="M176 118V88H216V118Z" fill={FILL_DARK} />
    <path d="M192 88V100H200V88" fill={FILL} />
  </>,
  // Mixed items on a belt go down into three bins, one kind in each.
  sorting: <>
    <path d="M24 56H216" />
    <circle cx="50" cy="48" r="7" fill={FILL_DARK} />
    <path d="M86 56L95 40L104 56Z" fill={FILL_DARK} />
    <path d="M130 56V42H144V56Z" fill={FILL_DARK} />
    <circle cx="182" cy="48" r="7" fill={FILL_DARK} />
    <path d="M50 64V76M45 71L50 77L55 71M120 64V76M115 71L120 77L125 71M190 64V76M185 71L190 77L195 71" />
    <circle cx="42" cy="92" r="6" fill={FILL_DARK} /><circle cx="58" cy="92" r="6" fill={FILL_DARK} />
    <path d="M106 96L113 84L120 96ZM120 96L127 84L134 96Z" fill={FILL_DARK} />
    <path d="M176 96V86H188V96ZM192 96V86H204V96Z" fill={FILL_DARK} />
    <path d="M24 118V96H76V118ZM94 118V96H146V118ZM164 118V96H216V118Z" fill={FILL} />
    <path d="M18 118H222" />
  </>,
  // A kit tray on a bench, one part to each pocket; the last part goes into the empty pocket.
  kitting: <>
    <path d="M20 104H220M28 104V118M212 104V118" />
    <circle cx="57" cy="74" r="12" fill={FILL_DARK} />
    <circle cx="57" cy="74" r="4" fill={GROUND} />
    <path d="M99 60V84" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M99 60V84" />
    <path d="M88 52H110V60H88Z" fill={FILL_DARK} />
    <path d="M128 84V60H154V84Z" fill={FILL_DARK} />
    <path d="M36 104V84H204V104Z" fill={FILL} />
    <path d="M78 84V74M120 84V74M162 84V74" />
    <circle cx="183" cy="46" r="9" fill={FILL_DARK} />
    <circle cx="183" cy="46" r="3.5" fill={GROUND} />
    <path d="M183 61V74M178 69L183 75L188 69" />
  </>,
  // A carton on a conveyor with a label on it, beside the roll of labels.
  labeling: <>
    <path d="M18 100H222M26 100V118M214 100V118" />
    <circle cx="40" cy="105" r="3" /><circle cx="80" cy="105" r="3" /><circle cx="120" cy="105" r="3" /><circle cx="160" cy="105" r="3" />
    <path d="M60 100V54H136V100Z" fill={FILL} />
    <path d="M74 64H122V90H74Z" fill={GROUND} />
    <path d="M81 70V84M87 70V84M91 70V84M98 70V84M103 70V84M110 70V84M115 70V84" strokeWidth="2" />
    <circle cx="180" cy="56" r="16" fill={FILL_DARK} />
    <circle cx="180" cy="56" r="5" fill={GROUND} />
    <path d="M166 64L146 74L146 92" />
    <path d="M180 72V100" />
  </>,
  // A nutrunner on an arm drives a screw into a bracket on a plate.
  assembly: <>
    <path d="M20 104H176M28 104V118M168 104V118" />
    <path d="M32 104V90H150V104Z" fill={FILL_DARK} />
    <path d="M52 90V76H130V90Z" fill={FILL} />
    <path d="M83 66H97M90 66V76" />
    <path d="M80 28H100V58H80Z" fill={FILL_DARK} />
    <path d="M90 58V63" />
    <path d="M66 46A24 8 0 0 0 114 46M107 40L114 46L107 52" strokeWidth="3" />
    <path d="M100 40H134" />
    <path d="M18 118H222" />
    <path d="M184 118H208V108H184Z" fill={FILL_DARK} />
    <path d="M196 108L186 62L136 40" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M196 108L186 62L136 40" />
    <circle cx="186" cy="62" r="4.5" fill={GROUND} />
    <circle cx="136" cy="40" r="4" fill={GROUND} />
  </>,
  // A torch on an arm welds an upright plate onto a base plate; sparks fly from the joint.
  welding: <>
    <path d="M20 104H170M28 104V118M162 104V118" />
    <path d="M30 104V92H150V104Z" fill={FILL} />
    <path d="M94 92V40H108V92Z" fill={FILL_DARK} />
    <path d="M18 118H222" />
    <path d="M180 118H204V108H180Z" fill={FILL_DARK} />
    <path d="M192 108L198 66L162 40" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M192 108L198 66L162 40" />
    <path d="M162 40L130 70" strokeWidth="6" stroke={FILL_DARK} />
    <path d="M162 40L130 70" />
    <circle cx="198" cy="66" r="4.5" fill={GROUND} />
    <circle cx="162" cy="40" r="4" fill={GROUND} />
    <path d="M120 55L123 70L136 61L127 74L142 77L127 80L136 93L123 84L120 99L117 84L104 93L113 80L98 77L113 74L104 61L117 70Z" fill={FILL_DARK} />
    <circle cx="146" cy="60" r="2.6" fill={LINE} /><circle cx="150" cy="90" r="2.6" fill={LINE} /><circle cx="84" cy="66" r="2.6" fill={LINE} />
  </>,
  // A spray gun on an arm coats a panel; half of it is painted.
  painting: <>
    <path d="M20 118H220" />
    <path d="M118 72L96 42V102Z" fill={FILL} stroke="none" />
    <path d="M118 72L96 42M118 72L96 102" strokeDasharray="3 4" />
    <path d="M38 34H94V108H38Z" fill={GROUND} />
    <path d="M38 34H66V108H38Z" fill={FILL_DARK} />
    <path d="M66 108V118M50 118H82" />
    <path d="M122 64H146V80H122Z" fill={FILL_DARK} />
    <path d="M116 72H122" />
    <path d="M176 118H200V108H176Z" fill={FILL_DARK} />
    <path d="M188 108L194 70L146 72" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M188 108L194 70L146 72" />
    <circle cx="194" cy="70" r="4.5" fill={GROUND} />
  </>,
  // A sanding pad on an arm passes over a board; the sanded part is lighter, with dust at its edge.
  finishing: <>
    <path d="M20 104H176M28 104V118M168 104V118" />
    <path d="M30 104V86H164V104Z" fill={FILL_DARK} />
    <path d="M30 104V86H114V104Z" fill={FILL} />
    <path d="M114 86V78H158V86Z" fill={FILL_DARK} />
    <path d="M124 78V54H148V78Z" fill={FILL} />
    <path d="M136 54V46" />
    <path d="M66 64H104M72 58L66 64L72 70M98 58L104 64L98 70" />
    <circle cx="166" cy="78" r="3" fill={LINE} /><circle cx="173" cy="69" r="3" fill={LINE} /><circle cx="177" cy="81" r="3" fill={LINE} />
    <path d="M176 118H222" />
    <path d="M186 118H210V108H186Z" fill={FILL_DARK} />
    <path d="M198 108L192 62L136 46" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M198 108L192 62L136 46" />
    <circle cx="192" cy="62" r="4.5" fill={GROUND} />
    <circle cx="136" cy="46" r="4" fill={GROUND} />
  </>,
  // A mobile robot rides the lift to another floor with a box on top.
  floor_delivery: <>
    <path d="M20 118H220" />
    <path d="M28 118V24H212V118" />
    <path d="M28 72H140M176 72H212" strokeWidth="4" />
    <path d="M140 24V118M176 24V118" />
    <path d="M144 70V40H172V70Z" fill={FILL_DARK} />
    <path d="M158 82V108M153 87L158 81L163 87M153 103L158 109L163 103" />
    <path d="M48 65V51H118V65Z" fill={FILL} />
    <path d="M66 51V33H100V51Z" fill={FILL_DARK} />
    <circle cx="60" cy="66" r="4.5" fill={GROUND} /><circle cx="106" cy="66" r="4.5" fill={GROUND} />
    <path d="M188 72V50H202V72" />
    <path d="M44 110H128" strokeDasharray="4 5" stroke={FLOOR} />
  </>,
  // A mobile arm fills the gap on a store shelf.
  shelf_stocking: <>
    <path d="M40 118V32M140 118V32M40 58H140M40 88H140" />
    <path d="M46 58V40H60V58ZM76 58V40H90V58ZM122 58V44H136V58Z" fill={FILL} />
    <path d="M62 58V44H74V58ZM108 58V42H120V58Z" fill={FILL_DARK} />
    <path d="M92 58V42H106V58Z" strokeDasharray="3 3" />
    <path d="M48 88V72H58V88ZM64 88V72H74V88ZM80 88V72H90V88ZM96 88V72H106V88ZM112 88V72H122V88ZM128 88V72H136V88Z" fill={FILL_DARK} />
    <path d="M51 72V66H55V72ZM67 72V66H71V72ZM83 72V66H87V72ZM99 72V66H103V72ZM115 72V66H119V72Z" />
    <path d="M46 118V100H76V118ZM80 118V104H110V118ZM114 118V100H136V118Z" fill={FILL} />
    <path d="M20 118H220" />
    <path d="M158 110V96H208V110Z" fill={FILL} />
    <circle cx="168" cy="112" r="5" fill={GROUND} /><circle cx="198" cy="112" r="5" fill={GROUND} />
    <path d="M184 96L190 58L152 30" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M184 96L190 58L152 30" />
    <circle cx="190" cy="58" r="4.5" fill={GROUND} />
    <circle cx="152" cy="30" r="3.5" fill={GROUND} />
    <path d="M152 33V36M146 36H158" />
    <path d="M146 38H158V54H146Z" fill={FILL_DARK} />
  </>,
  // An arm with soft fingers takes a bun from a tray of baked goods.
  food_handling: <>
    <path d="M18 102H168M26 102V118M160 102V118" />
    <path d="M24 102V96H164V102Z" fill={FILL_DARK} />
    <path d="M28 96C28 80 58 80 58 96ZM62 96C62 80 92 80 92 96ZM96 96C96 80 126 80 126 96Z" fill={FILL} />
    <path d="M38 89L45 85M72 89L79 85M106 89L113 85" />
    <path d="M130 96C130 80 160 80 160 96" strokeDasharray="3 3" />
    <path d="M168 118H222" />
    <path d="M180 118H204V108H180Z" fill={FILL_DARK} />
    <path d="M192 108L198 66L145 44" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M192 108L198 66L145 44" />
    <circle cx="198" cy="66" r="4.5" fill={GROUND} />
    <circle cx="145" cy="44" r="4" fill={GROUND} />
    <path d="M130 74C130 58 160 58 160 74Z" fill={FILL} />
    <path d="M145 48V52M133 52H157M133 52C126 58 126 68 131 76M157 52C164 58 164 68 159 76" />
  </>,
  // Plates stand in a dish rack; a stack of plates and a cup beside it.
  dish_handling: <>
    <path d="M18 118H222" />
    <circle cx="52" cy="78" r="22" fill={FILL} /><circle cx="52" cy="78" r="13" />
    <circle cx="76" cy="78" r="22" fill={FILL} /><circle cx="76" cy="78" r="13" />
    <circle cx="100" cy="78" r="22" fill={FILL} /><circle cx="100" cy="78" r="13" />
    <circle cx="124" cy="78" r="22" fill={FILL} /><circle cx="124" cy="78" r="13" />
    <path d="M26 100H150V110H26Z" fill={FILL_DARK} />
    <path d="M32 110V118M144 110V118" />
    <path d="M160 112H212M162 106H210M164 100H208M166 94H206" />
    <path d="M158 112C158 118 214 118 214 112" />
    <path d="M176 94V76H196V94Z" fill={FILL_DARK} />
    <path d="M196 80C204 80 204 90 196 90" />
  </>,
  // An arm picks fruit from a plant; a crate of picked fruit stands on the ground.
  harvesting: <>
    <path d="M18 118H222" />
    <path d="M60 118V42M108 118V58" />
    <path d="M60 100C46 96 40 86 42 78C52 80 60 88 60 100ZM60 82C74 78 80 68 78 60C68 62 60 70 60 82ZM60 62C50 58 46 50 48 44C56 46 60 54 60 62Z" fill={FILL} />
    <path d="M108 104C96 100 90 92 92 86C100 88 108 94 108 104ZM108 84C120 80 124 72 122 66C114 68 108 74 108 84Z" fill={FILL} />
    <path d="M48 66V72M72 90V96M96 70V76" />
    <circle cx="48" cy="78" r="6.5" fill={FILL_DARK} /><circle cx="72" cy="102" r="6.5" fill={FILL_DARK} /><circle cx="96" cy="82" r="6.5" fill={FILL_DARK} />
    <path d="M142 118V98H172V118Z" fill={FILL} />
    <path d="M142 106H172M142 112H172" />
    <circle cx="150" cy="94" r="5" fill={FILL_DARK} /><circle cx="162" cy="94" r="5" fill={FILL_DARK} />
    <path d="M182 118H206V108H182Z" fill={FILL_DARK} />
    <path d="M194 108L196 66L136 56" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M194 108L196 66L136 56" />
    <circle cx="196" cy="66" r="4.5" fill={GROUND} />
    <circle cx="136" cy="56" r="4" fill={GROUND} />
    <path d="M132 58L126 62M132 54L126 50" />
    <circle cx="120" cy="56" r="6.5" fill={FILL_DARK} />
  </>,
  // A shirt laid out flat, and a stack of folded towels beside it.
  laundry_folding: <>
    <path d="M18 108H222M26 108V118M214 108V118" />
    <path d="M64 34L44 44L32 64L48 72L56 60V102H112V60L120 72L136 64L124 44L104 34C98 44 70 44 64 34Z" fill={FILL} />
    <path d="M70 36C76 44 92 44 98 36" />
    <path d="M154 108V96H208V108ZM158 96V84H204V96ZM154 84V72H208V84Z" fill={FILL_DARK} />
    <path d="M154 102H160M158 90H164M154 78H160" />
    <path d="M140 44C156 36 172 40 180 56M174 52L181 57L184 49" />
  </>,
  // An arm sets a sample tube into a rack of tubes on a bench.
  lab_samples: <>
    <path d="M18 104H222M30 104V118M210 104V118" />
    <path d="M50 98V56H58V98ZM66 98V56H74V98ZM82 98V56H90V98ZM98 98V56H106V98ZM114 98V56H122V98Z" fill={GROUND} />
    <path d="M50 98V78H58V98ZM66 98V70H74V98ZM82 98V82H90V98ZM98 98V74H106V98ZM114 98V80H122V98Z" fill={FILL_DARK} />
    <path d="M48 56V51H60V56ZM64 56V51H76V56ZM80 56V51H92V56ZM96 56V51H108V56ZM112 56V51H124V56Z" fill={FILL} />
    <path d="M42 104V86H150V104Z" fill={FILL} />
    <path d="M50 86H58M66 86H74M82 86H90M98 86H106M114 86H122M130 86H138" strokeWidth="3" />
    <path d="M170 104H194V96H170Z" fill={FILL_DARK} />
    <path d="M182 96L188 58L140 38" strokeWidth="7" stroke={FILL_DARK} />
    <path d="M182 96L188 58L140 38" />
    <circle cx="188" cy="58" r="4.5" fill={GROUND} />
    <circle cx="140" cy="38" r="4" fill={GROUND} />
    <path d="M140 42V46M132 46H148M134 46V52M146 46V52" />
    <path d="M136 50V80H144V50Z" fill={GROUND} />
    <path d="M136 80V66H144V80Z" fill={FILL_DARK} />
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
 * an illustration ("Job illustration · not a site photo"): the drawing its job brief chose (`drawing`, kept by the code's
 * check in `client/src/lib/jobDrawings.ts`), else the one today's rules give for its title and type.
 */
export function TaskThumbnail({ src: given, title, taskFamily, source, drawing }: { src?: string | null; title: string; taskFamily: string;
  source?: "simulation_render" | "company_clip_frame" | null;
  /** The drawing the job's brief chose, from the server; anything not in the list is ignored. */
  drawing?: string | null }) {
  const rendered = source === "simulation_render";
  // A render of a simulation is not shown while simulation is switched off (owner, 2026-12-24).
  const src = rendered && !simulationOn() ? null : given;
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const kind = jobDrawingFor({ drawing, title, taskFamily });
  return <figure className="ms-task-thumbnail">
    {src && !failed ? <img src={src} alt={`${rendered ? "The simulation of the site" : "A frame of the site's video"}: ${title}`} width={480} height={300} loading="lazy" onError={() => setFailed(true)} /> :
      <svg viewBox="0 0 240 150" role="img" aria-label={`Job illustration: ${JOB_DRAWING_LABELS[kind]}`} data-kind={kind}>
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
export function JobDrawing({ kind }: { kind: JobDrawingKind }) {
  return <svg className="job-drawing" viewBox="0 0 240 150" aria-hidden="true" focusable="false" data-kind={kind}>
    <rect width="240" height="150" fill={GROUND} />
    <g fill="none" stroke={LINE} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">{DRAWINGS[kind]}</g>
  </svg>;
}
