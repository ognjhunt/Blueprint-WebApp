/**
 * The built files a prerendered page's own modules load, read from the Vite manifest (`scripts/prerender.tsx`).
 */
import path from "path";

export type ManifestChunk = { file: string; imports?: string[]; css?: string[]; name?: string; isDynamicEntry?: boolean };
export type Manifest = Record<string, ManifestChunk>;

/**
 * The manifest key of a page's own chunk. Usually the module's path; but when
 * Rollup folds a small shared chunk into the page's chunk
 * (`experimentalMinChunkSize`), Vite keys it as a shared chunk
 * (`_Companies-<hash>.js`) without the path. It is then the one lazy-loaded
 * chunk named after the module.
 */
export function manifestKeyOf(manifest: Manifest, module: string): string | undefined {
  if (manifest[module]) return module;
  const name = path.basename(module).replace(/\.[^.]+$/, "");
  const keys = Object.keys(manifest).filter((key) => key.startsWith("_") && manifest[key].isDynamicEntry && manifest[key].name === name);
  return keys.length === 1 ? keys[0] : undefined;
}

/**
 * The chunks `modules` load and their stylesheets. Scripts: each module's own chunk, then what it imports. Stylesheets:
 * in the order Vite's preload helper adds them when the client loads the route, a chunk's imports' before its own, so
 * a page links them in the order it gets them after a navigation (`client/src/components/site/jobListStyles.ts`).
 */
export function routeAssets(manifest: Manifest, modules: string[]): { scripts: string[]; styles: string[] } {
  const scripts = new Set<string>();
  const styles = new Set<string>();
  const seen = new Set<string>();
  const visit = (key: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    const chunk = manifest[key];
    if (!chunk) return;
    scripts.add(chunk.file);
    for (const imported of chunk.imports ?? []) visit(imported);
    for (const css of chunk.css ?? []) styles.add(css);
  };
  for (const module of modules) {
    const key = manifestKeyOf(manifest, module);
    if (!key) throw new Error(`The Vite manifest has no chunk for ${module}; update its route in scripts/prerender.tsx.`);
    visit(key);
  }
  return { scripts: [...scripts], styles: [...styles] };
}
