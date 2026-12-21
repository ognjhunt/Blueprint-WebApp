// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "render-import-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

/** Runs the script on `text` with a fetch that only writes down what would have been sent. */
function importFile(name: string, text: string, ...args: string[]) {
  const file = path.join(dir, name), sent = path.join(dir, "sent"), stub = path.join(dir, "stub.mjs");
  fs.writeFileSync(file, text); fs.writeFileSync(sent, "");
  fs.writeFileSync(stub, `import fs from "node:fs";
globalThis.fetch = async (url, init) => { fs.appendFileSync(${JSON.stringify(sent)}, new URL(url).pathname.split("/").pop() + "=" + JSON.parse(init.body).value + "\\n"); return new Response("{}"); };`);
  const result = spawnSync(process.execPath, ["--import", stub, path.resolve("scripts/render/import-render-env.mjs"), file, ...args],
    { encoding: "utf8", env: { PATH: process.env.PATH, RENDER_API_KEY: "k", RENDER_SERVICE_ID: "srv-test" } });
  return { status: result.status, output: result.stdout + result.stderr, sent: fs.readFileSync(sent, "utf8").split("\n").filter(Boolean) };
}

describe("importing settings into Render", () => {
  it("sends nothing at all when any value is blank, whatever the file is called", () => {
    for (const name of ["render.required.env.example", "render.required.env", "render.optional.env.example", "mine.env"]) {
      const result = importFile(name, "APP_URL=https://a.example\nPIPELINE_TOKEN=\nMASTER_KEY=\"\"\n");
      expect(result, name).toMatchObject({ status: 1, sent: [] });
      expect(result.output).toContain("PIPELINE_TOKEN, MASTER_KEY");
    }
  });

  it("says so in a dry run too", () => {
    expect(importFile("mine.env", "A=1\nB=\n", "--dry-run")).toMatchObject({ status: 1, sent: [] });
  });

  it("sends a blank only for a setting named as one to empty", () => {
    expect(importFile("mine.env", "A=1\nB=\n", "--allow-empty", "B")).toMatchObject({ status: 0, sent: ["A=1", "B="] });
    expect(importFile("mine.env", "A=\nB=\n", "--allow-empty", "B")).toMatchObject({ status: 1, sent: [] });
    expect(importFile("mine.env", "A=1\n", "--allow-empty")).toMatchObject({ status: 1, sent: [] });
  });

  it("sends a filled file, leaving out the lines commented away", () => {
    expect(importFile("mine.env", "A=1\n# B=\nC='two'\n")).toMatchObject({ status: 0, sent: ["A=1", "C=two"] });
  });
});

it("keeps a filled copy out of git and the examples in it", () => {
  const ignored = spawnSync("git", ["check-ignore", "--no-index", "render.required.env", "render.optional.env", "render.required.env.example",
    "render.optional.env.example"], { encoding: "utf8" }).stdout.split("\n").filter(Boolean);
  expect(ignored).toEqual(["render.required.env", "render.optional.env"]);
  expect(execFileSync("git", ["ls-files", "render.*.example"], { encoding: "utf8" }).split("\n").filter(Boolean)).toHaveLength(2);
});
