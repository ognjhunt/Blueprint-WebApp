// @vitest-environment node
/**
 * Client code reads environment values only through `client/src/lib/client-env.ts` (client guide: "use
 * `client/src/lib/client-env.ts` for allowed client env access"), so every value the browser build can see is named in
 * one place.
 *
 * This reads every `.ts` and `.tsx` file under `client/src` with the TypeScript parser and fails on a file other than
 * that module that reads `import.meta.env`, written plainly (`import.meta.env.DEV`) or through a cast or a `?.`
 * (`(import.meta as { env?: … }).env`). Comments and strings that mention it are not reads. Type declarations
 * (`*.d.ts`, such as a `vite-env.d.ts`) are left out by the reader. Files that read it today are listed by name in
 * KNOWN_TODAY with what they read, so they stay in sight until someone moves the read into the module.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { ROOT, sourceFiles } from "../../../scripts/qa/source-strings";

const THE_MODULE = "client/src/lib/client-env.ts";
const THIS_FILE = "client/tests/security/client-env-access.guard.test.ts";

/** Files that read `import.meta.env` today, with what each reads. Move the read into the module and take it off. */
const KNOWN_TODAY: ReadonlyArray<{ file: string; reads: string }> = [
  { file: "client/src/components/site/SiteCaptureStart.tsx", reads: "DEV (the development-only authoring entry)" },
  { file: "client/src/contexts/AuthContext.tsx", reads: "the whole env, passed to resolveOperatorQaAuth: DEV, MODE, VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH" },
  { file: "client/src/lib/arrivalSource.ts", reads: "VITE_ARRIVAL_SOURCE_TAB_STORAGE (through a cast)" },
  { file: "client/src/lib/errorTracking.ts", reads: "MODE, VITE_ENABLE_ERROR_TRACKING, VITE_ENABLE_ERROR_TRACKING_SMOKE_TEST" },
  { file: "client/src/lib/firebase.ts", reads: "DEV, VITE_FIREBASE_DEBUG, VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET, VITE_FIREBASE_MESSAGING_SENDER_ID, VITE_FIREBASE_APP_ID, VITE_FIREBASE_DATABASE_URL, VITE_FIREBASE_MEASUREMENT_ID" },
  { file: "client/src/utils/clientLogger.ts", reads: "DEV" },
];

type Finding = { file: string; line: number; code: string };

/** Each place in `text` that reads `.env` off `import.meta`, through any parentheses, casts, `!` or `?.`. */
export function envReads(file: string, text: string): Finding[] {
  if (!text.includes("import.meta")) return [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: Finding[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword && node.name.text === "meta") {
      let at: ts.Node = node;
      while (at.parent && (ts.isParenthesizedExpression(at.parent) || ts.isAsExpression(at.parent)
        || ts.isTypeAssertionExpression(at.parent) || ts.isNonNullExpression(at.parent) || ts.isSatisfiesExpression(at.parent))) at = at.parent;
      const parent = at.parent;
      const readsEnv = parent && ((ts.isPropertyAccessExpression(parent) && parent.expression === at && parent.name.text === "env")
        || (ts.isElementAccessExpression(parent) && parent.expression === at && ts.isStringLiteralLike(parent.argumentExpression) && parent.argumentExpression.text === "env"));
      if (readsEnv) {
        found.push({ file, line: source.getLineAndCharacterOfPosition(parent.getStart()).line + 1, code: parent.getText().replace(/\s+/g, " ") });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

export function instruction(found: Finding[]): string {
  return [
    `Client code reads environment values only through ${THE_MODULE}. Found:`,
    ...found.map(row => `  ${row.file}:${row.line} ${row.code}`),
    `Add a getter for the value to ${THE_MODULE} and call it here; do not read import.meta.env in this file.`,
  ].join("\n");
}

const isKnown = (finding: Finding) => KNOWN_TODAY.some(row => row.file === finding.file);

describe("client code reads environment values only through client-env.ts", () => {
  const findings = sourceFiles("client/src")
    .filter(file => file !== THE_MODULE)
    .flatMap(file => envReads(file, fs.readFileSync(path.join(ROOT, file), "utf8")));

  it("no file under client/src but the module reads import.meta.env, outside the known list", () => {
    const found = findings.filter(finding => !isKnown(finding));
    expect(found.length, instruction(found)).toBe(0);
  });

  it("each file on the known list still reads it: once it no longer does, take it off KNOWN_TODAY", () => {
    for (const row of KNOWN_TODAY) {
      expect(findings.some(finding => finding.file === row.file),
        `${row.file} no longer reads import.meta.env; take it off KNOWN_TODAY in ${THIS_FILE}`).toBe(true);
    }
  });

  it("the module itself still reads import.meta.env", () => {
    expect(envReads(THE_MODULE, fs.readFileSync(path.join(ROOT, THE_MODULE), "utf8")).length).toBeGreaterThan(0);
  });

  it("catches a plain read, a cast, an optional chain and an element access, and says what to do", () => {
    const probe = [
      "const a = import.meta.env.VITE_KEY;",
      "const b = (import.meta as unknown as { env: Record<string, string> }).env.VITE_KEY;",
      "const c = import.meta?.env?.MODE;",
      'const d = import.meta["env"];',
    ].join("\n");
    const found = envReads("client/src/lib/probe.ts", probe);
    expect(found.map(row => row.line)).toEqual([1, 2, 3, 4]);
    expect(instruction(found)).toContain(`Add a getter for the value to ${THE_MODULE}`);
  });

  it("does not count comments, strings, import.meta.url or a typeof check", () => {
    const probe = [
      "// Vite replaces `import.meta.env.DEV` with false.",
      'const note = "read import.meta.env here";',
      "const url = new URL(\"./a.svg\", import.meta.url);",
      'const hasMeta = typeof import.meta !== "undefined";',
    ].join("\n");
    expect(envReads("client/src/lib/probe.ts", probe)).toEqual([]);
  });
});
