/*
 * The job lists' and the company profiles' styles, for the pages that show them (`/companies`, a company's page, Your
 * jobs). Not in `main.tsx`: the home page, the forms and the legal pages never use them. A prerendered page inlines what
 * it uses of them and links the rest (`scripts/prerender.tsx`); any other page gets them with its chunk, before it is
 * drawn.
 *
 * These files and the ones after them (`jobPageStyles.ts`, then `workspaceStyles.ts`) break ties with each other by
 * order, so each set imports the one before it and keeps the order the files had in `main.tsx`. `vite.config.ts` gives
 * each set's files a stylesheet of their own, so a page that needs a later set always gets the earlier ones first.
 * Pinned in `client/tests/route-styles.test.ts` and `client/tests/build-output.test.ts`.
 */
import "./marketplace-jobs.css";
import "./company-profiles.css";
import "./record-blocks.css";
