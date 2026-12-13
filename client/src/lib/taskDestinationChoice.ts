/**
 * Where the job moves the object, as the status read carries the question, and the check the job page reads it with. The
 * job page reads every status with this check, so it is here: the section that asks it (`TaskDestinationChoice.tsx`) is
 * downloaded only when the page first shows it (`jobPageLaterSections.ts`).
 */

/** Which place a candidate is (the server maps the Pipeline's fixed label to one of these); not shown as words. */
export type PlaceKind = "named_place" | "words_place" | "surface_end" | "farthest_spot" | "site_choice" | "other";
export type TaskDestinationChoiceView = {
  questionDigest: string;
  objectLabel: string;
  guessedCandidateId: string;
  /** In the order the Pipeline draws them on the picture, lettered A, B, C, D. */
  candidates: Array<{ id: string; place: PlaceKind }>;
  /** The private picture through a 15-minute ticket for this job only. Without one the question is not shown. */
  pictureUrl: string | null;
};

export function isDestinationChoice(value: unknown): value is TaskDestinationChoiceView {
  const item = value as Partial<TaskDestinationChoiceView> | null;
  return Boolean(item) && typeof item!.questionDigest === "string" && /^sha256:[a-f0-9]{64}$/.test(item!.questionDigest)
    && typeof item!.objectLabel === "string" && typeof item!.guessedCandidateId === "string"
    && Array.isArray(item!.candidates) && item!.candidates.length >= 2 && item!.candidates.length <= 4
    && item!.candidates.some(row => row?.id === item!.guessedCandidateId)
    && item!.candidates.every(row => typeof row?.id === "string" && typeof row.place === "string")
    // The question cannot be answered blind: only with its picture, from the ticketed route.
    && typeof item!.pictureUrl === "string" && item!.pictureUrl.startsWith("/api/website-destination-pictures/");
}
