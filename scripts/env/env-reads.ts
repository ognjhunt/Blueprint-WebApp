/**
 * Which environment variables the code reads, and which the Render example files name, for the parity test
 * (`scripts/env/env-parity.test.ts`). It reads the source with the TypeScript parser, so a name in a comment or in
 * prose does not count. A read is one of:
 *
 * - `process.env.NAME`, `process.env["NAME"]`, `import.meta.env.NAME`, and the same on any object whose name ends
 *   in `env` (`env.NAME`, `runtimeEnv["NAME"]`: a `NodeJS.ProcessEnv` passed in);
 * - `process.env[X]` or `env[X]` where `X` is a constant holding the name (`const KMS_KEY_ENV = "…"`);
 * - a name given as a string to one of the repo's env helpers, directly, through such a constant, or in an array.
 *   A helper is found, not listed: a named function whose body reads the environment with a key it does not know
 *   (`process.env[key]`, `env[name]`), or passes one of its own parameters to another helper (`envHelpers`);
 * - `const { NAME } = process.env`;
 * - in shell scripts, `$NAME` or `${NAME…}`.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export const ROOT = path.resolve(import.meta.dirname, "../..");

export const EXAMPLE_FILES = ["render.required.env.example", "render.optional.env.example"] as const;

const SOURCE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const TEST = /\.(test|spec)\.[cm]?[jt]sx?$/;
const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;

/** Files under `dir` (relative to the repository) that `want` accepts, skipping node_modules and test folders. */
export function filesUnder(dir: string, want: (rel: string) => boolean): string[] {
  const out: string[] = [];
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  if (fs.statSync(abs).isFile()) return want(dir) ? [dir] : [];
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "tests" || entry.name === "__tests__") continue;
      out.push(...filesUnder(rel, want));
    } else if (want(rel)) {
      out.push(rel);
    }
  }
  return out;
}

export const isSource = (rel: string) => SOURCE.test(rel) && !TEST.test(rel) && !rel.endsWith(".d.ts");
export const isShell = (rel: string) => rel.endsWith(".sh");

const receiverIsEnv = (expr: ts.Expression): boolean => {
  const text = expr.getText().replace(/\?\./g, ".").replace(/\s+/g, "");
  return text === "process.env" || text === "import.meta.env" || /(^|\.)\w*[eE]nv$/.test(text)
    || /\)\.env$/.test(text); // (import.meta as …).env
};

const stringValue = (node: ts.Node): string | null =>
  ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : null;

/** `const NAME_ENV = "SOME_VAR"` across the files, name → values (a name may be declared in more than one file). */
function stringConstants(sources: ts.SourceFile[]): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  for (const source of sources) {
    const visit = (node: ts.Node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        let init: ts.Node = node.initializer;
        while (ts.isAsExpression(init) || ts.isParenthesizedExpression(init) || ts.isSatisfiesExpression(init)) init = init.expression;
        const value = stringValue(init);
        if (value && ENV_NAME.test(value)) {
          if (!found.has(node.name.text)) found.set(node.name.text, new Set());
          found.get(node.name.text)!.add(value);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

function parse(rel: string): ts.SourceFile {
  const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
  const kind = /\.[jt]sx$/.test(rel) ? ts.ScriptKind.TSX : /\.[cm]?js$/.test(rel) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  return ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, kind);
}

type Fn = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction | ts.MethodDeclaration;

const functionName = (fn: Fn): string | null => {
  if ((ts.isFunctionDeclaration(fn) || ts.isMethodDeclaration(fn)) && fn.name && ts.isIdentifier(fn.name)) return fn.name.text;
  if (ts.isVariableDeclaration(fn.parent) && ts.isIdentifier(fn.parent.name)) return fn.parent.name.text;
  return null;
};

const calleeName = (call: ts.CallExpression): string =>
  ts.isIdentifier(call.expression) ? call.expression.text
    : ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : "";

const isEnvIndex = (node: ts.Node): node is ts.ElementAccessExpression =>
  ts.isElementAccessExpression(node) && receiverIsEnv(node.expression);

/**
 * The names of the functions that read an env var whose name they are given: their body indexes the environment
 * with something other than a fixed name, or hands such a name (a variable, not a constant) to such a function.
 * Repeated until nothing new is found, so a wrapper of a wrapper counts.
 */
export function envHelpers(sources: ts.SourceFile[], constants: Map<string, Set<string>>): Set<string> {
  const fns: Fn[] = [];
  for (const source of sources) {
    const visit = (node: ts.Node) => {
      if ((ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node))
        && node.body && functionName(node)) fns.push(node);
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  const helpers = new Set<string>();
  const fixedKey = (node: ts.Expression) => Boolean(stringValue(node)) || (ts.isIdentifier(node) && constants.has(node.text));
  for (let changed = true; changed;) {
    changed = false;
    for (const fn of fns) {
      const name = functionName(fn)!;
      if (helpers.has(name)) continue;
      let found = false;
      const visit = (node: ts.Node) => {
        if (found) return;
        if (isEnvIndex(node) && !fixedKey(node.argumentExpression)) found = true;
        else if (ts.isCallExpression(node) && helpers.has(calleeName(node))
          && node.arguments.some(arg => {
            const value = ts.isSpreadElement(arg) ? arg.expression : arg;
            return ts.isIdentifier(value) && !fixedKey(value);
          })) found = true;
        else ts.forEachChild(node, visit);
      };
      visit(fn.body!);
      if (found) { helpers.add(name); changed = true; }
    }
  }
  return helpers;
}

/** Every env var name the given source and shell files read, with the first file that reads it. */
export function envReads(files: string[]): { reads: Map<string, string>; helpers: Set<string> } {
  const reads = new Map<string, string>();
  const add = (name: string | null | undefined, rel: string) => {
    if (name && ENV_NAME.test(name) && !reads.has(name)) reads.set(name, rel);
  };
  const sources = files.filter(isSource).map(parse);
  const constants = stringConstants(sources);
  const helpers = envHelpers(sources, constants);

  const namesIn = (node: ts.Node): string[] => {
    const direct = stringValue(node);
    if (direct) return [direct];
    if (ts.isIdentifier(node)) return [...(constants.get(node.text) ?? [])];
    if (ts.isPropertyAccessExpression(node)) return [...(constants.get(node.name.text) ?? [])];
    if (ts.isArrayLiteralExpression(node) || ts.isSpreadElement(node)) {
      const inner = ts.isSpreadElement(node) ? [node.expression] : node.elements;
      return inner.flatMap(element => namesIn(element));
    }
    return [];
  };

  for (const source of sources) {
    const rel = source.fileName;
    const visit = (node: ts.Node) => {
      if (ts.isPropertyAccessExpression(node) && receiverIsEnv(node.expression)) {
        add(node.name.text, rel);
      } else if (isEnvIndex(node)) {
        for (const name of namesIn(node.argumentExpression)) add(name, rel);
      } else if (ts.isCallExpression(node) && helpers.has(calleeName(node))) {
        for (const arg of node.arguments) for (const name of namesIn(arg)) add(name, rel);
      } else if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer
        && receiverIsEnv(node.initializer)) {
        for (const element of node.name.elements) {
          const key = element.propertyName ?? element.name;
          if (ts.isIdentifier(key)) add(key.text, rel);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }

  for (const rel of files.filter(isShell)) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8").split("\n").filter(line => !line.trim().startsWith("#")).join("\n");
    for (const match of text.matchAll(/\$\{?([A-Z][A-Z0-9_]*)/g)) add(match[1], rel);
  }
  return { reads, helpers };
}

/**
 * The names in a Render example file. `active` are the lines `render:import-env` pushes (the parser in
 * `scripts/render/import-render-env.mjs` skips every line starting with `#`); `commented` are `# NAME=value` lines,
 * named for the reader but not pushed.
 */
export function exampleNames(file: string): { active: string[]; commented: string[] } {
  const active: string[] = [];
  const commented: string[] = [];
  for (const line of fs.readFileSync(path.join(ROOT, file), "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    const on = /^([A-Z][A-Z0-9_]*)=/.exec(trimmed);
    if (on) active.push(on[1]);
    const off = /^#\s*([A-Z][A-Z0-9_]*)=\S*$/.exec(trimmed); // not a usage line such as "# KEY=... npm run …"
    if (off) commented.push(off[1]);
  }
  return { active, commented };
}
