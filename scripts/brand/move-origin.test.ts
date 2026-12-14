// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error A plain .mjs command; its exports are checked here.
import { KEEP, planMove } from "./move-origin.mjs";

const SCRIPT = path.resolve(__dirname, "move-origin.mjs");

const FIXTURE: Record<string, string> = {
  "client/src/data/brand.ts": [
    "export const BRAND = {",
    "  /** The site is moving to `https://next-address.example`; this stays on the old address for now. */",
    '  origin: "https://tryblueprint.io",',
    '  hosts: ["tryblueprint.io", "www.tryblueprint.io", "next-address.example", "www.next-address.example"],',
    "} as const;",
  ].join("\n"),
  "client/src/data/company.ts":
    'export const COMPANY = { website: "https://tryblueprint.io", emails: { hello: "hello@tryblueprint.io" } };',
  "client/public/robots.txt": "Sitemap: https://tryblueprint.io/sitemap.xml\n",
  "client/public/llms.txt": "A public page at tryblueprint.io/jobs, from tryblueprint.io. Write to hello@tryblueprint.io.\n",
  "render.yaml": [
    "      - key: UPTIME_BASE_URL",
    "        value: https://tryblueprint.io",
    "      - key: UPTIME_CONTROL_PLANE_HEALTH_URL",
    "        value: https://paperclip.tryblueprint.io/api/healthz",
  ].join("\n"),
  "render.required.env.example": "VITE_PUBLIC_APP_URL=https://www.tryblueprint.io\n",
  "server/tests/links.test.ts": [
    'expect(link).toBe("https://tryblueprint.io/jobs/abc");',
    'expect(bad).not.toBe("https://tryblueprint.io.evil.example/");',
    'expect(cors).toEqual(["https://tryblueprint.io", "https://next-address.example"]);',
    "expect(url).toMatch(/^https:\\/\\/tryblueprint\\.io\\/signup/);",
  ].join("\n"),
  "server/tests/only-escaped.test.ts": "expect(url).toMatch(/https:\\/\\/www\\.tryblueprint\\.io\\/x/);\n",
  "client/src/pages/Terms.tsx": "They apply to https://tryblueprint.io and tryblueprint.io/terms.\n",
  "client/src/pages/PrivacyPrior.tsx": "On https://tryblueprint.io.\n",
  "contracts/pipeline/x.schema.json": '{ "$id": "https://tryblueprint.io/contracts/x.schema.json" }\n',
  "server/utils/schema.ts": 'const ID = { "$id": "https://tryblueprint.io/contracts/y.json" };\n',
  "docs/decisions/owner-decisions.md": "The owner looked at https://tryblueprint.io.\n",
  "docs/notes/record.md": "We checked https://tryblueprint.io/version.json.\n",
  "docs/runbooks/steps.md": "Open https://tryblueprint.io/health.\n",
  "cors.json": '["https://tryblueprint.io", "https://www.tryblueprint.io", "https://next-address.example"]\n',
  "scripts/docs/docs.json": JSON.stringify({ files: { "docs/notes/": "record", "docs/runbooks/steps.md": "runbook",
    "docs/decisions/owner-decisions.md": "record" } }),
};

// The test runner may set GIT_CONFIG_* for its own checkout; the fixture's git must not read them.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_CONFIG_")));
let root = "";
function fixture() {
  root = mkdtempSync(path.join(tmpdir(), "move-origin-"));
  for (const [file, text] of Object.entries(FIXTURE)) {
    mkdirSync(path.join(root, path.dirname(file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  execFileSync("git", ["init", "-q"], { cwd: root, env });
  execFileSync("git", ["add", "-A"], { cwd: root, env });
  return root;
}
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const run = (...args: string[]) => {
  try {
    return { code: 0, out: execFileSync("node", [SCRIPT, "--root", root, ...args], { encoding: "utf8", env }) };
  } catch (error) {
    const failed = error as { status: number; stdout: string; stderr: string };
    return { code: failed.status, out: failed.stdout + failed.stderr };
  }
};

afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = ""; });

describe("move-origin: the switch to a new address", () => {
  it("gives every rule a reason", () => {
    for (const rule of KEEP) expect(rule.why, JSON.stringify(rule)).toMatch(/\w{3,}.*\./);
  });

  it("--check lists what would move, changes nothing and exits 1", () => {
    fixture();
    const { code, out } = run("--to", "https://next-address.example", "--check");
    expect(code).toBe(1);
    expect(out).toContain("Would change client/src/data/brand.ts (1)");
    expect(read("client/src/data/brand.ts")).toBe(FIXTURE["client/src/data/brand.ts"]);
  });

  it("--write moves the origin and its copies, and leaves what the rules keep", () => {
    fixture();
    expect(run("--to", "https://next-address.example", "--write").code).toBe(0);
    // brand.ts: only the origin line; the hosts list and the comment that names the new host stay.
    expect(read("client/src/data/brand.ts")).toBe(FIXTURE["client/src/data/brand.ts"]
      .replace('origin: "https://tryblueprint.io"', 'origin: "https://next-address.example"'));
    expect(read("client/src/data/company.ts"))
      .toBe('export const COMPANY = { website: "https://next-address.example", emails: { hello: "hello@tryblueprint.io" } };');
    expect(read("client/public/robots.txt")).toBe("Sitemap: https://next-address.example/sitemap.xml\n");
    expect(read("client/public/llms.txt"))
      .toBe("A public page at next-address.example/jobs, from tryblueprint.io. Write to hello@tryblueprint.io.\n");
    expect(read("render.yaml")).toContain("value: https://next-address.example\n");
    expect(read("render.yaml")).toContain("https://paperclip.tryblueprint.io/api/healthz");
    expect(read("render.required.env.example")).toBe("VITE_PUBLIC_APP_URL=https://www.next-address.example\n");
    expect(read("server/tests/links.test.ts")).toBe([
      'expect(link).toBe("https://next-address.example/jobs/abc");',
      'expect(bad).not.toBe("https://tryblueprint.io.evil.example/");',
      'expect(cors).toEqual(["https://tryblueprint.io", "https://next-address.example"]);',
      "expect(url).toMatch(/^https:\\/\\/next-address\\.example\\/signup/);",
    ].join("\n"));
    expect(read("server/tests/only-escaped.test.ts")).toBe("expect(url).toMatch(/https:\\/\\/www\\.next-address\\.example\\/x/);\n");
    expect(read("docs/runbooks/steps.md")).toBe("Open https://next-address.example/health.\n");
    for (const kept of ["client/src/pages/Terms.tsx", "client/src/pages/PrivacyPrior.tsx", "contracts/pipeline/x.schema.json",
      "server/utils/schema.ts", "docs/decisions/owner-decisions.md", "docs/notes/record.md", "cors.json"])
      expect(read(kept), kept).toBe(FIXTURE[kept]);
    // A second run has nothing left to do.
    expect(run("--to", "https://next-address.example", "--check").code).toBe(0);
  });

  it("refuses a new host the site does not answer on, or an address with a path", () => {
    fixture();
    expect(() => planMove({ root, to: "https://example.com", files: [] })).toThrow(/not in BRAND\.hosts[\s\S]*step 1 of docs\/runbooks\/move-the-site-address\.md/);
    expect(() => planMove({ root, to: "https://next-address.example/app", files: [] })).toThrow(/https origin/);
    expect(() => planMove({ root, to: "http://next-address.example", files: [] })).toThrow(/https origin/);
    expect(run("--to", "https://example.com", "--write").code).toBe(2);
    expect(read("client/src/data/brand.ts")).toBe(FIXTURE["client/src/data/brand.ts"]);
  });
});
