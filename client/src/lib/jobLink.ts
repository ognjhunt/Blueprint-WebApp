/**
 * A link that carries a job's description (owner, 2026-12-05): `/post?job=<words>` (and the older `/contact/site-operator?job=`) opens the start
 * form with the words in the description box, so a site that was sent its job in words does not retype them. The words
 * are only put in the box: nothing is posted until the person presses the button themselves.
 */
import { JOB_DESCRIPTION_MAX_LENGTH } from "./jobDescriptionLimit";

/** The words a link's query carries in `job`, trimmed; null when it carries none, or more than a description may hold. */
export function jobFromLink(search: string): string | null {
  const words = (new URLSearchParams(search).get("job") ?? "").trim();
  return words && words.length <= JOB_DESCRIPTION_MAX_LENGTH ? words : null;
}
