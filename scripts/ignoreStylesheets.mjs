/**
 * Loaded before `scripts/prerender.tsx` (`npm run build`): the prerender runs the pages' code in Node, and some pages
 * import their stylesheets (`client/src/components/site/jobListStyles.ts`), which Node cannot load. Each `.css` import
 * loads here as an empty module; the prerender links the built stylesheets from the Vite manifest instead.
 */
import { register } from "node:module";
import { isMainThread } from "node:worker_threads";

export async function load(url, context, nextLoad) {
  if (new URL(url).pathname.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
  return nextLoad(url, context);
}

// Node runs module hooks on a thread of their own, where this file is loaded again for `load`.
if (isMainThread) register(import.meta.url);
