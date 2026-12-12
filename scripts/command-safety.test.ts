// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  COMMAND_SAFETY_CLASSES,
  COMMAND_SAFETY_PATH,
  loadCommandSafetyRegistry,
  type CommandSafetyEntry,
} from "./command-safety";

const root = path.resolve(__dirname, "..");
const registry = loadCommandSafetyRegistry(root);
const packageScripts = Object.keys(
  (JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { scripts: Record<string, string> }).scripts,
);
const CLASS_HELP = "`live` means it can send, deploy, or write to a live system.";

function entryProblems(where: string, entry: CommandSafetyEntry, allowed: readonly string[]): string[] {
  const problems: string[] = [];
  const keys = Object.keys(entry ?? {}).sort();
  if (keys.join(",") !== "class,effect")
    problems.push(`${where} in ${COMMAND_SAFETY_PATH} has fields ${keys.join(", ") || "none"}. Give it exactly \`class\` and \`effect\`.`);
  if (!allowed.includes(entry?.class))
    problems.push(`${where} in ${COMMAND_SAFETY_PATH} has class \`${String(entry?.class)}\`. Use ${allowed.join(", ")}; ${CLASS_HELP}`);
  if (typeof entry?.effect !== "string" || !entry.effect.trim())
    problems.push(`${where} in ${COMMAND_SAFETY_PATH} has no effect. Add one sentence on what it reads, writes or sends.`);
  return problems;
}

describe("command safety registry", () => {
  it("has only the npm and files sections", () => {
    expect(Object.keys(registry).sort(), `${COMMAND_SAFETY_PATH} must hold exactly \`npm\` and \`files\`.`).toEqual(["files", "npm"]);
  });

  it("classifies every package.json script", () => {
    const missing = packageScripts.filter(name => !Object.hasOwn(registry.npm, name));
    expect(missing.map(name =>
      `package.json script \`${name}\` is not in ${COMMAND_SAFETY_PATH}. Add it with its class (local, local-heavy or live) and one sentence on what it touches. ${CLASS_HELP}`,
    )).toEqual([]);
  });

  it("names only scripts that exist in package.json", () => {
    const stale = Object.keys(registry.npm).filter(name => !packageScripts.includes(name));
    expect(stale.map(name =>
      `${COMMAND_SAFETY_PATH} lists npm script \`${name}\`, which package.json no longer has. Remove the entry, or rename it to the script that replaced it.`,
    )).toEqual([]);
  });

  it("names only files that exist", () => {
    const gone = Object.keys(registry.files).filter(file => !existsSync(path.join(root, file)));
    expect(gone.map(file =>
      `${COMMAND_SAFETY_PATH} lists \`${file}\`, which does not exist. Remove the entry, or change it to the file's new path.`,
    )).toEqual([]);
  });

  it("gives every entry a valid class and an effect", () => {
    const problems = [
      ...Object.entries(registry.npm).flatMap(([name, entry]) => entryProblems(`npm script \`${name}\``, entry, COMMAND_SAFETY_CLASSES)),
      ...Object.entries(registry.files).flatMap(([file, entry]) => entryProblems(`file \`${file}\``, entry, ["live"])),
    ];
    expect(problems).toEqual([]);
  });
});
