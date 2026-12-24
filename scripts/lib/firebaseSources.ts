/**
 * The site's own Firebase sources for a command that loads them only when it needs them. A dynamic import of
 * `firebaseAdmin.ts` itself loses these names under tsx (`scripts/firebase-sources.test.ts`).
 */
export { authAdmin, dbAdmin } from "../../client/src/lib/firebaseAdmin";
