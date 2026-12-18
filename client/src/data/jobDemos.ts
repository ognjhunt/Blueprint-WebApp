// Reviewed public videos. The scope names the demonstrated operation, never
// provider availability. The model sees only IDs and scopes. Posters are
// publisher-provided link previews, served via the fixed catalog on our host.
export type JobDemo = {
  id: string;
  scope: string;
  title: string;
  source: string;
  href: `https://${string}`;
  checked: string;
  thumbnail: `https://${string}`;
};

// https://www.dyna.co/research/dyna-1 publishes both clips and the link card.
const dynaPreview = "https://www.dyna.co/assets/research/dyna-1-model-card.png";
export const jobDemos: readonly JobDemo[] = [
  { id: "dyna-shirts", scope: "Pick up and lay shirts of different fabrics and sizes flat on a table before folding",
    title: "Laying out shirts before folding", source: "Dyna Robotics",
    href: "https://www.dyna.co/videos/dyna1/Kkujcoa83yflyyrjhjizsxkejo.mp4",
    checked: "2026-12-17", thumbnail: dynaPreview },
  { id: "isaac", scope: "Fold T-shirts with remote human help as needed",
    title: "Folding laundry with help", source: "Weave Robotics",
    href: "https://www.weaverobotics.com/isaac-0", checked: "2026-12-17",
    thumbnail: "https://weaveassets.com/isaac-0-thumbnail.jpg" },
  { id: "dyna-one", scope: "Separate and fold cloth napkins from a stack",
    title: "Folding cloth napkins", source: "Dyna Robotics",
    href: "https://www.dyna.co/videos/dyna1/I7s3vWNmpaAX9Qh1X7FGME7wU.mp4",
    checked: "2026-12-17", thumbnail: dynaPreview },
  { id: "cassie", scope: "Stack closed cases onto a pallet",
    title: "Stacking cases on pallets", source: "Tutor Intelligence",
    href: "https://tutorintelligence.com/palletizing", checked: "2026-12-17",
    thumbnail: "https://cdn.prod.website-files.com/68fa203de60162c631624d70/6aaf8f1769ada2c8252f5916_pal-hero-poster.jpg" },
  { id: "curry", scope: "Scoop chunky curry into meal trays",
    title: "Portioning curry into trays", source: "Chef Robotics",
    href: "https://www.chefrobotics.ai/post/chef-robots-can-now-serve-curries", checked: "2026-12-17",
    thumbnail: "https://cdn.prod.website-files.com/661e0fb119c647c1b081ba05/683653ed9dcb8906243a6adb_2025-05-28%20curries%20blog%20thumbnail.avif" },
];

export function currentDemos(now = Date.now()) {
  return jobDemos.filter(demo => {
    const age = now - Date.parse(demo.checked);
    return age >= 0 && age <= 180 * 86400000;
  });
}
