/**
 * The two asks a job's status brings once the simulation has them, "How success is judged" (`SuccessThresholds`) and where
 * the object goes (`TaskDestinationChoice`, `TaskDestinationAnswered`): the job page downloads them as one later section
 * (`jobPageLaterSections.ts`), since it shows them together. Apart, each was small enough that the build merged code the
 * page needs at once into one of them (`experimentalMinChunkSize`), and the page's first download fetched it anyway.
 */
export { SuccessThresholds } from "./SuccessThresholds";
export { TaskDestinationAnswered, TaskDestinationChoice } from "./TaskDestinationChoice";
