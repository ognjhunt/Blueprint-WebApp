// @vitest-environment node
/**
 * The document registry (scripts/docs/docs.json): every markdown file in the repository has a role, and the guides
 * and runbooks name only paths, npm scripts and links that exist. A record may name things that are gone; a guide or
 * runbook may not, because someone follows it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

type Entry = string | { role: string; referencesChecked?: boolean; why?: string };
type Registry = {
  roles: Record<string, string>;
  files: Record<string, Entry>;
  /** Paths that live in another repository, by exact path or glob, and which repository. */
  otherRepositories: { pattern: string; repository: string }[];
  /** Paths a build writes; they are not tracked, so they are named but not looked for. */
  buildOutputs: string[];
  /** The most bytes the root guide, AGENTS.md, may hold. */
  rootGuideBudgetBytes: number;
};

const REGISTRY_PATH = "scripts/docs/docs.json";
const root = path.resolve(__dirname, "../..");
const registry = JSON.parse(readFileSync(path.join(root, REGISTRY_PATH), "utf8")) as Registry;
const roles = Object.keys(registry.roles);
const packageScripts = new Set(
  Object.keys((JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { scripts: Record<string, string> }).scripts),
);

/**
 * Tracked and new (not ignored) files that are still in the working tree. The test setup clears secret-looking
 * variables such as GIT_CONFIG_KEY_0 but not GIT_CONFIG_COUNT, which makes git refuse to start; ls-files needs none.
 */
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_CONFIG_")));
const repoFiles = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8", env: gitEnv })
  .split("\0")
  .filter(file => file && existsSync(path.join(root, file)));
const repoPaths = new Set(repoFiles.flatMap(file => file.split("/").map((_, i, parts) => parts.slice(0, i + 1).join("/"))));
const topLevel = new Set(repoFiles.map(file => file.split("/")[0]));
const markdownFiles = repoFiles.filter(file => file.endsWith(".md")).sort();

const entryOf = (entry: Entry) => (typeof entry === "string" ? { role: entry } : entry);
const prefixes = Object.keys(registry.files).filter(key => key.endsWith("/"));

function lookup(file: string) {
  if (Object.hasOwn(registry.files, file)) return entryOf(registry.files[file]);
  const prefix = prefixes.filter(p => file.startsWith(p)).sort((a, b) => b.length - a.length)[0];
  return prefix ? entryOf(registry.files[prefix]) : undefined;
}

function globRegExp(glob: string) {
  const body = glob
    .split(/(\*\*\/?|\*|\?)/)
    .map(part => (part.startsWith("**") ? ".*" : part === "*" ? "[^/]*" : part === "?" ? "[^/]" : part.replace(/[.+^${}()|[\]\\]/g, "\\$&")))
    .join("");
  return new RegExp(`^${body}/?$`);
}

const otherRepository = (token: string) =>
  registry.otherRepositories.find(({ pattern }) => (pattern.includes("*") ? globRegExp(pattern).test(token) : pattern === token));

const buildOutput = (token: string) => registry.buildOutputs.some(pattern => globRegExp(pattern).test(token));

/** Blank out fenced code blocks, keeping offsets, so inline spans and links are read outside them only. */
const withoutFences = (text: string) => text.replace(/^(\s*)(```|~~~)[\s\S]*?^\s*\2/gm, block => block.replace(/[^\n]/g, " "));

const lineAt = (text: string, index: number) => text.slice(0, index).split("\n").length;

/** A word from an inline code span, as a path in this repository, or null when it is not one. */
function asRepoPath(word: string): string | null {
  let token = word.replace(/^[("'[]+|[)"',;.\]]+$/g, "");
  if (!token || /[<>{}$|=\s]|:\/\/|^[~/@]|^-/.test(token)) return null;
  token = token.replace(/#.*$/, "").replace(/(:\d+)+(-\d+)?$/, "").replace(/^\.\//, "").replace(/^Blueprint-WebApp\//, "");
  if (!token) return null;
  const first = token.split("/")[0];
  const startsInRepo = topLevel.has(first) && (token.includes("/") || token === first);
  const looksLikePath = token.includes("/") && /\.[A-Za-z0-9]{1,8}$/.test(token);
  return startsInRepo || looksLikePath ? token : null;
}

function referenceProblems(file: string): string[] {
  const text = readFileSync(path.join(root, file), "utf8");
  const prose = withoutFences(text);
  const problems: string[] = [];
  const at = (index: number) => `${file}:${lineAt(text, index)}`;

  for (const span of prose.matchAll(/(`+)([^`]+?)\1/g)) {
    for (const word of span[2].trim().split(/\s+/)) {
      const token = asRepoPath(word);
      if (!token || otherRepository(token) || buildOutput(token)) continue;
      const exists = token.includes("*")
        ? [...repoPaths].some(p => globRegExp(token).test(p))
        : existsSync(path.join(root, token));
      if (!exists) problems.push(`${at(span.index!)} names \`${token}\`, which does not exist.`);
    }
  }
  for (const run of text.matchAll(/\bnpm run(?:\s+-s)?\s+([A-Za-z0-9][\w:.-]*)/g)) {
    if (!packageScripts.has(run[1])) problems.push(`${at(run.index!)} runs \`npm run ${run[1]}\`, which package.json does not have.`);
  }
  for (const link of prose.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = link[1];
    if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) continue;
    const resolved = path.join(path.dirname(file), decodeURIComponent(target.replace(/[#?].*$/, "")));
    if (!existsSync(path.join(root, resolved))) problems.push(`${at(link.index!)} links to \`${target}\`, which does not exist.`);
  }
  return problems;
}

const ROLE_HELP = `Roles: ${roles.join(", ")} (see "roles" in ${REGISTRY_PATH}). A guide or runbook gets its references checked.`;
const REFERENCE_HELP = [
  "A guide or runbook names something that is not there. Fix the reference to what exists now, or delete the sentence.",
  `A dated record of what was true then belongs under role \`record\` in ${REGISTRY_PATH}.`,
].join("\n");

describe("document registry", () => {
  it("gives every markdown file a role", () => {
    const missing = markdownFiles.filter(file => !lookup(file));
    expect(missing.map(file => `\`${file}\` has no role in ${REGISTRY_PATH}. ${ROLE_HELP}`)).toEqual([]);
  });

  it("names only files that exist and roles that are defined", () => {
    const problems = Object.entries(registry.files).flatMap(([key, raw]) => {
      const entry = entryOf(raw);
      const out: string[] = [];
      if (key.endsWith("/") ? !markdownFiles.some(file => file.startsWith(key)) : !markdownFiles.includes(key))
        out.push(`${REGISTRY_PATH} lists \`${key}\`, which matches no markdown file. Remove the entry, or change it to the file's new path.`);
      if (!roles.includes(entry.role)) out.push(`${REGISTRY_PATH} gives \`${key}\` role \`${entry.role}\`. ${ROLE_HELP}`);
      if (entry.referencesChecked === false && !entry.why?.trim())
        out.push(`${REGISTRY_PATH} leaves \`${key}\` unchecked without a \`why\`. Say why, or check it.`);
      return out;
    });
    expect(problems).toEqual([]);
  });

  it("keeps the other-repository list explicit", () => {
    const problems = registry.otherRepositories
      .filter(({ pattern, repository }) => !pattern?.trim() || !repository?.trim())
      .map(entry => `${REGISTRY_PATH} has an otherRepositories entry without a pattern or repository: ${JSON.stringify(entry)}.`);
    expect(problems).toEqual([]);
  });

  it("checks that guides and runbooks name only paths, npm scripts and links that exist", () => {
    const checked = markdownFiles.filter(file => {
      const entry = lookup(file);
      return entry && (entry.role === "guide" || entry.role === "runbook") && entry.referencesChecked !== false;
    });
    expect(checked.flatMap(referenceProblems), REFERENCE_HELP).toEqual([]);
  });

  it("keeps agent instructions aligned with the approved shared vision", () => {
    const read = (file: string) => readFileSync(path.join(root, file), "utf8");
    const pillars = read("VISION.md").split("\n\n").filter(p => p.startsWith("**"));
    expect(pillars).toHaveLength(4);
    for (const file of ["AGENTS.md", ".github/copilot-instructions.md"]) {
      expect(read(file)).toContain(pillars.join("\n\n"));
    }
    for (const file of ["CLAUDE.md", "GEMINI.md"]) {
      expect(read(file).split("\n")[0]).toBe("@AGENTS.md");
    }
  });

  it("keeps the root guide within its byte budget", () => {
    const budget = registry.rootGuideBudgetBytes;
    const bytes = readFileSync(path.join(root, "AGENTS.md")).byteLength;
    expect(Number.isInteger(budget) && budget > 0, `${REGISTRY_PATH} needs a positive whole rootGuideBudgetBytes.`).toBe(true);
    expect(
      bytes <= budget,
      `AGENTS.md is ${bytes} bytes; the budget is ${budget}. A rule a machine can check belongs in a guard test, a lint or a `
        + "type; a decision belongs in docs/decisions/owner-decisions.md. To raise the budget, change rootGuideBudgetBytes in "
        + `${REGISTRY_PATH} and show the added text earns it with scripts/agent-text-eval.`,
    ).toBe(true);
  });

  it("keeps model names out of the guides", () => {
    const modelName = /claude-|opus|sonnet|haiku|gpt-|gemini/gi;
    const problems = markdownFiles
      .filter(file => lookup(file)?.role === "guide")
      .flatMap(file => {
        const text = readFileSync(path.join(root, file), "utf8");
        return [...text.matchAll(modelName)].map(match => `${file}:${lineAt(text, match.index!)} says "${match[0]}".`);
      });
    expect(problems, "A guide names roles, not models.").toEqual([]);
  });
});
