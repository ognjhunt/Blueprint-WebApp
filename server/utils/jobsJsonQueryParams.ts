/**
 * The query parameters `GET /jobs.json` reads (`server/routes/public-job-pages.ts`), by name. llms.txt and llms-full.txt
 * document the same set, and `client/tests/public/llmsTxt.test.ts` holds the two together.
 */
export const JOBS_JSON_QUERY_PARAMS = ["robot", "state", "kind", "page", "limit"] as const;
export type JobsJsonQueryParam = (typeof JOBS_JSON_QUERY_PARAMS)[number];
