/**
 * The qualifying-environment standard: the four conditions Blueprint screens a
 * site on. They are **Blueprint's screening criteria**, a specification of what
 * we test, not a discovered law of robotics; they carry no evidence grade
 * because they are not a claim about the world. They are our own standard, and
 * we are accountable for them.
 */

/* ------------------------------------------------------------- the gates */

export interface QualifyingCondition {
  id: string;
  /** Short name, used as a matrix column header. */
  name: string;
  /** The question Blueprint actually asks about the site. */
  test: string;
  /** What goes wrong when the condition does not hold. */
  failure: string;
}

/**
 * Four gates, in the order they are cheapest to check. A site that fails any
 * one of them is not disqualified forever — it is disqualified until that
 * condition is engineered into place, which is itself a piece of work someone
 * can decide to fund.
 */
export const qualifyingConditions: readonly QualifyingCondition[] = [
  {
    id: "fixed-scene",
    name: "Fixed scene",
    test: "Does the work area stay put between shifts?",
    failure:
      "A layout that changes faster than the model of it means every re-map is a new deployment.",
  },
  {
    id: "bounded-task",
    name: "Bounded job",
    test: "Is this one repeated job rather than a category of jobs?",
    failure:
      "When the exceptions become most of the cycles, the acceptance test stops describing the work.",
  },
  {
    id: "known-objects",
    name: "Known objects",
    test: "Can the things being handled be listed in advance?",
    failure:
      "The long tail nobody listed is where grasp success quietly stops being the number you measured.",
  },
  {
    id: "clear-window",
    name: "Clear window",
    test: "Is there a period when no untrained people are in the space?",
    failure:
      "Safety review that has to cover the general public is a different and much longer project.",
  },
];
