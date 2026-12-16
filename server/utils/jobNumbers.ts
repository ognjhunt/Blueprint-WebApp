/**
 * `job_numbers` on a site's job (owner, 2026-12-16): the people, hours a week and times an hour a site typed for its
 * estimate, never the pay. The parser, the field name and the bands live in `client/src/lib/jobNumbers.ts` so both
 * sides read the same ones; the server reads them from here.
 */
export {
  JOB_NUMBER_BOUNDS, JOB_NUMBERS_FIELD, jobNumberBands, jobNumbersOf, parseJobNumbers, type JobNumbers,
} from "../../client/src/lib/jobNumbers";
