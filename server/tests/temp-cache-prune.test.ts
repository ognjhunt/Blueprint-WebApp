// @vitest-environment node
import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { pruneTempCache } from "../utils/tempCachePrune";

let root: string;
beforeEach(async () => { root = await mkdtemp(path.join(tmpdir(), "prune-")); });
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

async function scene(name: string, ageMinutes: number) {
  const file = path.join(root, `${name}.ply`);
  await writeFile(file, Buffer.alloc(100));
  await writeFile(path.join(root, `${name}.settings.json`), "{}");
  const at = new Date(Date.now() - ageMinutes * 60_000);
  await utimes(file, at, at);
  return file;
}

it("deletes the oldest scenes until under the limit, sparing the new one, one just opened and one being written", async () => {
  await scene("oldest", 90);
  await scene("older", 60);
  const kept = await scene("written", 120);
  await scene("opened", 1);
  await writeFile(path.join(root, "x.ply.a1.partial"), Buffer.alloc(100));
  await pruneTempCache(root, kept, 200);
  expect((await readdir(root)).sort()).toEqual(["opened.ply", "opened.settings.json", "written.ply", "written.settings.json", "x.ply.a1.partial"]);
});

it("never fails the view it runs beside", async () => {
  await expect(pruneTempCache(path.join(root, "absent"), "", 1)).resolves.toBeUndefined();
});
