// Reviewed public demo pages. Each entry documents a single observable
// operation. No commercial availability, results or rights to copy footage
// are implied. Only the ID and scope are included in the model prompt.
export type JobDemo = {
  id: string;
  scope: string;
  title: string;
  source: string;
  href: `https://${string}`;
  checked: string;
  icon: "shirt" | "layers" | "cases" | "meal";
  /** Optional rights-cleared local still. Never fetch a third-party preview. */
  thumbnail?: `/job-examples/${string}`;
};
export const jobDemos: readonly JobDemo[] = [
  { id: "speedfolding", scope: "Spread and smooth a crumpled T-shirt on a flat surface",
    title: "Watch a robot smooth a T-shirt", source: "UC Berkeley & KIT · Research demo",
    href: "https://pantor.github.io/speedfolding/", checked: "2026-12-17", icon: "shirt" },
  { id: "isaac", scope: "Fold T-shirts with occasional remote human help",
    title: "Watch a robot fold T-shirts", source: "Weave Robotics · Assisted demo",
    href: "https://www.weaverobotics.com/stories/laundry-folding", checked: "2026-12-17", icon: "shirt" },
  { id: "dyna-one", scope: "Separate and fold cloth napkins from a stack",
    title: "Watch a robot fold napkins", source: "Dyna Robotics · Company demo",
    href: "https://www.dyna.co/research/dyna-1", checked: "2026-12-17", icon: "layers" },
  { id: "cassie", scope: "Stack closed cases onto a pallet",
    title: "Watch a robot stack cases", source: "Tutor Intelligence · Company demo",
    href: "https://tutorintelligence.com/palletizing", checked: "2026-12-17", icon: "cases" },
  { id: "curry", scope: "Scoop chunky curry into meal trays",
    title: "Watch a robot portion curry", source: "Chef Robotics · Company demo",
    href: "https://www.chefrobotics.ai/post/chef-robots-can-now-serve-curries", checked: "2026-12-17", icon: "meal" },
];

export function currentDemos(now = Date.now()) {
  return jobDemos.filter(demo => {
    const age = now - Date.parse(demo.checked);
    return age >= 0 && age <= 180 * 86400000;
  });
}
