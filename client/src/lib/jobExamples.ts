/**
 * Six kinds of job that companies deploying AI robots take today, offered as a place to start (2026-12-06 redesign):
 * on the home page as tiles that open the posting form with the box filled through the existing `?job=` link
 * (`jobLink.ts`), and on the posting form itself while the box is empty. The words are only put in the box; the site
 * edits them and presses "Post my job" itself.
 *
 * Each kind is one that companies in `docs/reference/ai-robot-deployment-companies.md` (checked 2026-12-06) name as
 * paid or trial work at a customer's site: packing (Ultra, Dyna, Avatar), folding towels and linens (Weave, Dyna),
 * palletizing (Tutor Intelligence, Standard Bots), portioning food into trays (Chef Robotics, Dyna), moving totes and
 * carts (Collaborative Robotics, Avatar) and sorting (Ultra, Avatar). Keep the list in step with that file.
 */
import { POST_PATH } from "./publicCopy";

export type JobExampleIcon = "package" | "shirt" | "layers" | "utensils" | "boxes" | "split";

export type JobExample = { key: string; title: string; starter: string; icon: JobExampleIcon };

export const JOB_EXAMPLES_TITLE = "Start from an example";
export const JOB_EXAMPLES_LEAD = "Kinds of job that companies deploying AI robots take today. Pick one and change the words to fit your site.";

export const JOB_EXAMPLES: readonly JobExample[] = [
  { key: "pack", title: "Pack orders", icon: "package",
    starter: "Pick the items for each order from bins and pack them into a box or bag." },
  { key: "fold", title: "Fold towels and linens", icon: "shirt",
    starter: "Fold clean towels and linens from a cart and stack them by size." },
  { key: "palletize", title: "Stack cases on a pallet", icon: "layers",
    starter: "Take cases off the end of the line and stack them on a pallet." },
  { key: "portion", title: "Portion food into trays", icon: "utensils",
    starter: "Place a measured portion of each ingredient into trays moving on a conveyor." },
  { key: "totes", title: "Move totes", icon: "boxes",
    starter: "Take totes off a cart or conveyor and put them on the right shelf or conveyor." },
  { key: "sort", title: "Sort items into bins", icon: "split",
    starter: "Sort mixed items into the right bin or tote." },
] as const;

/** The posting form's address with the example's words in its `?job=` (read by `jobFromLink`). */
export function jobExampleHref(example: Pick<JobExample, "starter">): string {
  return `${POST_PATH}?${new URLSearchParams({ job: example.starter })}`;
}
