/**
 * Six kinds of job that companies deploying AI robots take today, offered as a place to start (2026-12-06 redesign):
 * on the home page as tiles that open the posting form with the box filled through the existing `?job=` link
 * (`jobLink.ts`), and on the posting form itself while the box is empty. The words are only put in the box; the site
 * edits them and presses "Post my job" itself.
 *
 * The starters are fill-in templates (owner, 2026-12-07): one sentence for the kind of job, then one line for each part
 * of a good description (what the robot handles, where, how often, anything unusual; the four `DESCRIBE_HELPS`), each
 * with `[ ]` blanks the site fills in. A site that only changes the first sentence leaves out most of what a company
 * needs to judge a visit, so each starter names every part and the site adds to it to fit its exact job. The form
 * selects the first blank when a starter fills the box and says, while any blank is left, to fill them in. That is a
 * nudge only: posting is never blocked by a blank left in the text.
 *
 * Each kind is one that companies in `docs/reference/ai-robot-deployment-companies.md` (checked 2026-12-06) name as
 * paid or trial work at a customer's site: packing (Ultra, Dyna, Avatar), folding towels and linens (Weave, Dyna),
 * palletizing (Tutor Intelligence, Standard Bots), portioning food into trays (Chef Robotics, Dyna), moving totes and
 * carts (Collaborative Robotics, Avatar) and sorting (Ultra, Avatar). Keep the list in step with that file.
 */
import { POST_PATH } from "./publicCopy";

export type JobExampleIcon = "package" | "shirt" | "layers" | "utensils" | "boxes" | "split";

export type JobExample = { key: string; title: string; starter: string; icon: JobExampleIcon };

export const JOB_EXAMPLES_TITLE = "Start from an example, then fill in the blanks";
export const JOB_EXAMPLES_LEAD = "Kinds of job that companies deploying AI robots take today. Pick one, fill in the blanks and add anything else about your site.";

export const JOB_EXAMPLES: readonly JobExample[] = [
  { key: "pack", title: "Pack orders", icon: "package",
    starter: [
      "Pick the items for each order from bins and pack them into a box or mailer bag.",
      "What the robot handles: [the items, their size and weight, and how they come]",
      "Where: from [where the items wait] to [where packed orders go]",
      "How often: about [number] orders an hour, [hours or shifts] a day",
      "Anything unusual: [fragile items, a slip in each box, anything else]",
    ].join("\n") },
  { key: "fold", title: "Fold towels and linens", icon: "shirt",
    starter: [
      "Fold clean towels and linens from a laundry cart and stack them by size.",
      "What the robot handles: [which pieces, their sizes, and whether they come tangled or damp]",
      "Where: from [the cart or bin] to [the table, shelf or cart for folded stacks]",
      "How often: about [number] pieces an hour, [hours or shifts] a day",
      "Anything unusual: [the fold you use, stained pieces to set aside, anything else]",
    ].join("\n") },
  { key: "palletize", title: "Stack cases on a pallet", icon: "layers",
    starter: [
      "Take cases off the end of the line and stack them on a pallet.",
      "What the robot handles: [the cases, their size and weight, and how many kinds]",
      "Where: from [the conveyor or table] to [the pallet, and where it stands]",
      "How often: about [number] cases an hour, [hours or shifts] a day",
      "Anything unusual: [the stacking pattern, labels facing out, anything else]",
    ].join("\n") },
  { key: "portion", title: "Portion food into trays", icon: "utensils",
    starter: [
      "Place a measured portion of each ingredient into trays moving on a conveyor.",
      "What the robot handles: [the ingredients, how much goes in each tray, and the tray size]",
      "Where: from [the pans or hoppers] to [the trays on the line]",
      "How often: about [number] trays a minute, [hours or shifts] a day",
      "Anything unusual: [sticky or delicate food, changeovers, a cold room, anything else]",
    ].join("\n") },
  { key: "totes", title: "Move totes", icon: "boxes",
    starter: [
      "Take totes off a cart or conveyor and put them on the right shelf or conveyor.",
      "What the robot handles: [the totes, their size, and how heavy they are when full]",
      "Where: from [where totes arrive] to [where each one goes]",
      "How often: about [number] totes an hour, [hours or shifts] a day",
      "Anything unusual: [doors, narrow aisles, ramps, anything else]",
    ].join("\n") },
  { key: "sort", title: "Sort items into bins", icon: "split",
    starter: [
      "Sort mixed items into the right bin or tote.",
      "What the robot handles: [the items, their size and weight, and how they arrive]",
      "Where: from [where the mixed items are] to [the bins, and how they are marked]",
      "How often: about [number] items an hour, [hours or shifts] a day",
      "Anything unusual: [damaged items, items that look alike, anything else]",
    ].join("\n") },
] as const;

/** A blank the site fills in: `[` to `]` on one line (the starters' own; a typed one counts the same). */
export const JOB_BLANK = /\[[^\]\n]*\]/;

/** Whether the words still hold a blank. */
export const hasJobBlank = (words: string): boolean => JOB_BLANK.test(words);

/** The first blank's place in the words, brackets included; null when there is none. */
export function firstJobBlank(words: string): { start: number; end: number } | null {
  const found = JOB_BLANK.exec(words);
  return found ? { start: found.index, end: found.index + found[0].length } : null;
}

/** The posting form's address with the example's words in its `?job=` (read by `jobFromLink`). */
export function jobExampleHref(example: Pick<JobExample, "starter">): string {
  return `${POST_PATH}?${new URLSearchParams({ job: example.starter })}`;
}
