// @vitest-environment node
/**
 * A command run by tsx that reads the real accounts must see them. `client/src/lib/firebaseAdmin.ts` has the whole
 * firebase-admin package as its default export, and tsx hands a dynamic import of such a file that package alone, without
 * `dbAdmin` and `authAdmin`: the command then says Firebase is not configured (found 2026-12-24, on the account notice).
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const files = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? files(`${dir}/${entry.name}`) : /(?<!\.test)\.m?ts$/.test(entry.name) ? [`${dir}/${entry.name}`] : []);

it("no command, nor the account notice it runs, imports firebaseAdmin dynamically", () => {
  const dynamic = [...files("scripts"), "server/utils/accountNotice.ts"]
    .filter(file => /(?<!typeof )import\(\s*["'][^"']*\/firebaseAdmin["']\s*\)/.test(readFileSync(join(root, file), "utf8")));
  expect(dynamic, "use scripts/lib/firebaseSources.ts, or a static import").toEqual([]);
});

it("gives a command both sources by name", () => {
  const { FIREBASE_SERVICE_ACCOUNT_JSON: _key, GOOGLE_APPLICATION_CREDENTIALS: _file, ...env } = process.env;
  const out = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e",
    `const sources = await import("./scripts/lib/firebaseSources.ts"); console.log("names:" + ["authAdmin", "dbAdmin"].filter(name => name in sources));`],
  { cwd: root, env: { ...env, NODE_ENV: "test" }, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  expect(out).toContain("names:authAdmin,dbAdmin");
});
