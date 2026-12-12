import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Which commands are safe local checks, which are heavy, and which can touch a
 * live system. The data is scripts/command-safety.json; its test
 * (scripts/command-safety.test.ts) keeps it in step with package.json.
 *
 * - local: reads, compiles or tests on this machine only (may write build or
 *   report output under ignored directories).
 * - local-heavy: local, but slow or starts servers, emulators or browsers.
 * - live: can send email or messages, deploy or roll back, change provider or
 *   Render configuration, or write to a real Firebase/Firestore/Storage project
 *   or another live system, including when that needs a flag or a non-local
 *   target. The effect says which guard, if any, the script has.
 */
export const COMMAND_SAFETY_CLASSES = ["local", "local-heavy", "live"] as const;
export type CommandSafetyClass = (typeof COMMAND_SAFETY_CLASSES)[number];

export type CommandSafetyEntry = {
  class: CommandSafetyClass;
  /** One short factual sentence: what it reads, writes or sends, and its guard. */
  effect: string;
};

export type CommandSafetyRegistry = {
  /** Keyed by package.json script name. */
  npm: Record<string, CommandSafetyEntry>;
  /** Keyed by repo-relative path; live entry points under scripts/ only. */
  files: Record<string, CommandSafetyEntry & { class: "live" }>;
};

export const COMMAND_SAFETY_PATH = "scripts/command-safety.json";

export function loadCommandSafetyRegistry(root = process.cwd()): CommandSafetyRegistry {
  return JSON.parse(readFileSync(path.join(root, COMMAND_SAFETY_PATH), "utf8")) as CommandSafetyRegistry;
}
