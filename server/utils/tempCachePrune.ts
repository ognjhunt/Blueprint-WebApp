/**
 * A bound on the 3D views kept in the temporary folder, which the video uploads share: after a new scene is put in
 * place, the ones opened longest ago go until the folder is under the limit. A deleted scene is simply fetched again.
 */
import { readdir, rm, stat, utimes } from "node:fs/promises";
import path from "node:path";
import { logger } from "../logger";

export const TEMP_CACHE_MAX_BYTES = 1024 ** 3;
/** A scene touched this recently may be about to be opened. */
const KEEP_RECENT_MS = 10 * 60 * 1000;

/** A cache hit: the scene counts as opened now. */
export function touchCachedScene(file: string): void {
  const now = new Date();
  void utimes(file, now, now).catch(() => undefined);
}

/** Deletes finished scenes (each `.ply` with its settings file), oldest first, never `keepPath`. Never throws. */
export async function pruneTempCache(root: string, keepPath: string, maxBytes = TEMP_CACHE_MAX_BYTES): Promise<void> {
  try {
    const scenes: Array<{ file: string; size: number; atMs: number }> = [];
    let total = 0;
    for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".ply")) continue;
      const file = path.join(entry.parentPath, entry.name);
      const found = await stat(file).catch(() => null);
      if (!found) continue;
      total += found.size;
      scenes.push({ file, size: found.size, atMs: found.mtimeMs });
    }
    for (const scene of scenes.sort((a, b) => a.atMs - b.atMs)) {
      if (total <= maxBytes) return;
      if (scene.file === keepPath || Date.now() - scene.atMs < KEEP_RECENT_MS) continue;
      await rm(scene.file.replace(/\.ply$/, ".settings.json"), { force: true });
      await rm(scene.file, { force: true });
      total -= scene.size;
    }
  } catch (error) {
    logger.warn({ err: error, root }, "Could not clear old 3D views from the temporary folder");
  }
}
