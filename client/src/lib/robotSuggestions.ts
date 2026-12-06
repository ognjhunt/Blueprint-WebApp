/**
 * Robot names the offer form suggests as a company types (an option for the owner, 2026-12-06: "we dont need to reinvent
 * the wheel here - just copy the ui/ux of how robowork does it"; RoboWork's robot name searches its own database).
 * Blueprint has no robot database, so these are only names already in this repo: every model of the robot spec catalog
 * the first look checks (`contracts/pipeline/robot-spec-catalog.v1.json`, its body type read as a kind; Spot as the
 * four-legged robot it is), then the robots named in `docs/reference/ai-robot-deployment-companies.md`. A suggestion
 * fills the maker and the kind; any other name is always allowed. Names and makers only: no figure, no price.
 */
import type { RobotKind } from "./robotKinds";

export interface RobotSuggestion { name: string; maker: string; kind: RobotKind }

export const ROBOT_SUGGESTIONS: readonly RobotSuggestion[] = [
  // The robot spec catalog, in its order.
  { name: "UR5e", maker: "Universal Robots", kind: "arm" },
  { name: "UR10e", maker: "Universal Robots", kind: "arm" },
  { name: "UR20", maker: "Universal Robots", kind: "arm" },
  { name: "UR30", maker: "Universal Robots", kind: "arm" },
  { name: "CRX-10iA", maker: "FANUC", kind: "arm" },
  { name: "CRX-10iA/L", maker: "FANUC", kind: "arm" },
  { name: "M-710iC/45M", maker: "FANUC", kind: "arm" },
  { name: "GP12", maker: "Yaskawa", kind: "arm" },
  { name: "GP20", maker: "Yaskawa", kind: "arm" },
  { name: "HC20DTP", maker: "Yaskawa", kind: "arm" },
  { name: "LBR iiwa 14 R820", maker: "KUKA", kind: "arm" },
  { name: "GoFa CRB 15000-5/0.95", maker: "ABB", kind: "arm" },
  { name: "GoFa CRB 15000-12/1.27", maker: "ABB", kind: "arm" },
  { name: "Gen3 7-DoF", maker: "Kinova", kind: "arm" },
  { name: "xArm 7", maker: "UFactory", kind: "arm" },
  { name: "Franka Research 3 (FR3)", maker: "Franka Robotics", kind: "arm" },
  { name: "Panda (FER)", maker: "Franka Robotics", kind: "arm" },
  { name: "PiPER", maker: "AgileX", kind: "arm" },
  { name: "YAM", maker: "I2RT", kind: "arm" },
  { name: "RO1 (now sold as Core)", maker: "Standard Bots", kind: "arm" },
  { name: "G1", maker: "Unitree", kind: "humanoid" },
  { name: "Stretch 3", maker: "Hello Robot", kind: "mobile_arm" },
  { name: "Stretch 4", maker: "Hello Robot", kind: "mobile_arm" },
  { name: "TIAGo", maker: "PAL Robotics", kind: "mobile_arm" },
  { name: "RB-KAIROS+ with UR12e", maker: "Robotnik", kind: "mobile_arm" },
  { name: "Stretch", maker: "Boston Dynamics", kind: "mobile_arm" },
  { name: "Spot with Spot Arm", maker: "Boston Dynamics", kind: "quadruped" },
  { name: "G1", maker: "Galbot", kind: "humanoid_wheeled" },
  { name: "Vega 1 Pro", maker: "Dexmate", kind: "humanoid_wheeled" },
  { name: "R1 Pro", maker: "Galaxea Dynamics", kind: "humanoid_wheeled" },
  { name: "R-noid", maker: "Robot.com", kind: "humanoid_wheeled" },
  { name: "M-10iD/12", maker: "FANUC", kind: "arm" },
  { name: "Axol (dual-arm)", maker: "Almond", kind: "arm" },
  // Named in docs/reference/ai-robot-deployment-companies.md.
  { name: "Cassie", maker: "Tutor Intelligence", kind: "mobile_arm" },
  { name: "Sonny", maker: "Tutor Intelligence", kind: "mobile_arm" },
  { name: "Taku", maker: "Dyna Robotics", kind: "mobile_arm" },
  { name: "OP1", maker: "Ultra", kind: "arm" },
  { name: "Isaac 0", maker: "Weave Robotics", kind: "arm" },
  { name: "Isaac 1", maker: "Weave Robotics", kind: "mobile_arm" },
  { name: "Proxie", maker: "Collaborative Robotics", kind: "mobile_arm" },
  { name: "Mech", maker: "Dexterity", kind: "mobile_arm" },
  { name: "Theo", maker: "Theseus Robotics", kind: "humanoid_wheeled" },
  { name: "Digit", maker: "Agility Robotics", kind: "humanoid" },
  { name: "Figure 03", maker: "Figure AI", kind: "humanoid" },
  { name: "Apollo", maker: "Apptronik", kind: "humanoid" },
  { name: "Atlas", maker: "Boston Dynamics", kind: "humanoid" },
  { name: "HMND 01", maker: "Humanoid", kind: "humanoid_wheeled" },
  { name: "AEON", maker: "Hexagon Robotics", kind: "humanoid_wheeled" },
  { name: "Walker S2", maker: "UBTECH", kind: "humanoid" },
  { name: "L7", maker: "Robotera", kind: "humanoid" },
  { name: "Moxi", maker: "Diligent Robotics", kind: "mobile_arm" },
];

const folded = (text: string) => text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Up to `limit` suggestions for what is typed, best first: a name that starts with it, then a maker that does, then any
 * other word that does, then a name or maker that holds it.
 */
export function robotSuggestionsFor(typed: string, limit = 6): RobotSuggestion[] {
  const query = folded(typed);
  if (!query) return [];
  const rank = (row: RobotSuggestion) => {
    const name = folded(row.name), maker = folded(row.maker), words = `${name} ${maker}`;
    return name.startsWith(query) ? 0 : maker.startsWith(query) ? 1 : words.split(" ").some(word => word.startsWith(query)) ? 2
      : words.includes(query) ? 3 : 4;
  };
  return ROBOT_SUGGESTIONS.map((row, at) => ({ row, at, rank: rank(row) })).filter(entry => entry.rank < 4)
    .sort((a, b) => a.rank - b.rank || a.at - b.at).slice(0, limit).map(entry => entry.row);
}

/**
 * The suggestion a typed name is, exactly (letters and spaces aside), or null; with `maker`, the one of that maker (two
 * makers name a robot G1).
 */
export function robotSuggestionNamed(name: string, maker?: string): RobotSuggestion | null {
  const query = folded(name);
  return query ? ROBOT_SUGGESTIONS.find(row => folded(row.name) === query && (maker === undefined || row.maker === maker)) ?? null : null;
}
