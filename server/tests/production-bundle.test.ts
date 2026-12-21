// @vitest-environment node
// The server runs as an esbuild bundle in native Node, which gives a CommonJS package fewer names than vitest and tsx
// do: `import * as x from "firebase-admin"` has `x.firestore` here and nothing but `x.default` in production. These
// tests build with the flags of `npm run build` and run the result in plain Node, so that difference shows before deploy.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const cache = path.join(root, "node_modules/.cache");
let out = "";

beforeAll(() => {
  fs.mkdirSync(cache, { recursive: true });
  // Inside node_modules, so the bundle's external imports resolve as they do from dist/.
  out = fs.mkdtempSync(path.join(cache, "production-bundle-"));
});
afterAll(() => fs.rmSync(out, { recursive: true, force: true }));

/** The server bundle flags, read from the build script so this cannot drift from what is deployed. */
function productionBuild() {
  const script: string = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).scripts.build;
  const args = script.split("npx esbuild ")[1].split("&&")[0].trim().split(/\s+/);
  return {
    entries: args.filter((arg) => !arg.startsWith("--")),
    flags: args.filter((arg) => arg.startsWith("--") && !arg.startsWith("--outdir")),
  };
}

function esbuild(args: string[]) {
  execFileSync(path.join(root, "node_modules/.bin/esbuild"), [...args, "--log-level=error"], { cwd: root });
}

function nativeNode(code: string, ...args: string[]): string {
  return execFileSync(process.execPath, ["--input-type=module", "-e", code, ...args], {
    cwd: root,
    encoding: "utf8",
  });
}

/** Every `import * as name from "package"` in a source file, with the names read off it at run time. */
function namespaceUses(file: string) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const imports = new Map<string, string>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || statement.importClause?.isTypeOnly) continue;
    const bindings = statement.importClause?.namedBindings;
    const specifier = (statement.moduleSpecifier as ts.StringLiteral).text;
    // Our own files are bundled; only a package is left for Node to import.
    if (!bindings || !ts.isNamespaceImport(bindings) || /^(\.|@\/|@shared\/)/.test(specifier)) continue;
    imports.set(bindings.name.text, specifier);
  }
  const uses: Array<{ file: string; specifier: string; name: string }> = [];
  const visit = (node: ts.Node) => {
    if (ts.isTypeNode(node)) return;
    const target = ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)
      || ts.isCallExpression(node) || ts.isNewExpression(node) ? node.expression : null;
    const specifier = target && ts.isIdentifier(target) ? imports.get(target.text) : undefined;
    if (specifier) {
      // A namespace object can never be called, and a computed key cannot be checked: both are reported.
      const name = ts.isPropertyAccessExpression(node) ? node.name.text
        : ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression)
          ? node.argumentExpression.text : "(called or computed)";
      uses.push({ file: path.relative(root, file), specifier, name });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return uses;
}

describe("the production server bundle", () => {
  it("runs a Pipeline state transition in native Node", () => {
    const bundle = path.join(out, "state-machine.mjs");
    esbuild(["server/utils/pipelineStateMachine.ts", ...productionBuild().flags, `--outfile=${bundle}`]);
    const stdout = nativeNode(
      `const m = await import(process.argv[1]);
       const t = m.computePipelineStateTransition({ artifacts: {}, authoritativeStateUpdate: false });
       process.stdout.write(t.recommendedAction);`,
      bundle,
    );
    expect(stdout).toBe("await_initial_sync");
  });

  it("reads no name off a package namespace that Node does not give it", () => {
    const { entries, flags } = productionBuild();
    const metafile = path.join(out, "meta.json");
    esbuild([...entries, ...flags, `--outdir=${path.join(out, "server")}`, `--metafile=${metafile}`]);
    const files = Object.keys(JSON.parse(fs.readFileSync(metafile, "utf8")).inputs)
      .filter((file) => !file.includes("node_modules") && /\.tsx?$/.test(file));
    const uses = files.flatMap((file) => namespaceUses(path.join(root, file)));
    const exported: Record<string, string[]> = JSON.parse(nativeNode(
      `const names = {};
       for (const specifier of process.argv.slice(1)) names[specifier] = Object.keys(await import(specifier));
       process.stdout.write(JSON.stringify(names));
       process.exit(0);`,
      ...new Set(uses.map((use) => use.specifier)),
    ));
    const missing = uses
      .filter((use) => !exported[use.specifier].includes(use.name))
      .map((use) => `${use.file}: ${use.name} of "${use.specifier}" is undefined in production; use a named or default import`);
    expect([...new Set(missing)]).toEqual([]);
  });
});
