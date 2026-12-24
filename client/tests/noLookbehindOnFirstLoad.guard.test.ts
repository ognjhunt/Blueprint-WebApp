/**
 * `/` and `/post` must load on iPhones older than iOS 16.4 (2026-12-16).
 *
 * Safari before 16.4 has no regular-expression lookbehind: a pattern with `(?<=` or `(?<!` throws a SyntaxError (a
 * regex literal fails the whole file at parse time; `new RegExp(...)` throws when the module runs). A file that builds
 * one at load, loaded with a page's first code, leaves that page blank there. iPhone 7 and older cannot update past
 * iOS 15, so this is not a matter of waiting for updates.
 *
 * `contactRedaction.ts` builds many such patterns at load, and it must keep them (it is the privacy rule). So the
 * pages a site starts on must not reach it, or any other file with lookbehind, through static imports: the shared
 * shell (`main.tsx`, which every page loads, with the router and the header) and the pages for `/` and `/post`
 * (`routes.tsx` loads each with `import()`, so each is its own chunk). On 2026-12-16 `/post` reached it through
 * `describedJob.ts -> companyProfiles.ts` for one small constant (`COMPANY_SLUG`, now in `companySlug.ts`).
 *
 * Only static value imports count: `import type` and type-only names are erased by the build, and an `import()` loads
 * its file only when called. To fix a failure, take what the page needs from a small file of its own (as
 * `companySlug.ts` and `robotKinds.ts` are), not from the file that pulls in the lookbehind.
 *
 * `/companies` is not checked here: it loaded `contactRedaction.ts` before 2026-12-16, and fixing it means rewriting
 * the redaction patterns without lookbehind.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SRC = path.join(ROOT, "client/src");

/** The shared shell every page loads, and the pages `routes.tsx` maps `/` and `/post` to. */
const ENTRIES = {
  "shared shell (main.tsx)": "client/src/main.tsx",
  "/": "client/src/pages/Home.tsx",
  "/post": "client/src/pages/PostJob.tsx",
};

const LOOKBEHIND = /\(\?<[=!]/;

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null; // a package: checked on the built output, not here
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** The files `file` imports for values, statically (not `import type`, not names all marked `type`, not `import()`). */
function staticValueImports(file: string): string[] {
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false);
  const specs: string[] = [];
  for (const node of source.statements) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const typeOnly = clause && (clause.isTypeOnly || (!clause.name && clause.namedBindings
        && ts.isNamedImports(clause.namedBindings) && clause.namedBindings.elements.length > 0
        && clause.namedBindings.elements.every((element) => element.isTypeOnly)));
      if (!typeOnly) specs.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && !node.isTypeOnly) {
      specs.push(node.moduleSpecifier.text);
    }
  }
  return specs.flatMap((spec) => {
    const resolved = resolveImport(file, spec);
    return resolved && /\.[cm]?[jt]sx?$/.test(resolved) ? [resolved] : [];
  });
}

const lookbehindChains = (entry: string) => importChains(entry, (file) => LOOKBEHIND.test(fs.readFileSync(file, "utf8")));

/** Each wanted file (by default, one with lookbehind) that `entry` loads statically, with the chain of imports that reaches it. */
function importChains(entry: string, wanted: (file: string) => boolean): string[] {
  const start = path.join(ROOT, entry);
  const cameFrom = new Map<string, string | null>([[start, null]]);
  const queue = [start];
  const chains: string[] = [];
  while (queue.length) {
    const file = queue.shift()!;
    if (wanted(file)) {
      const chain: string[] = [];
      for (let at: string | null = file; at; at = cameFrom.get(at) ?? null) chain.unshift(path.relative(ROOT, at));
      chains.push(chain.join(" -> "));
    }
    for (const next of staticValueImports(file)) {
      if (!cameFrom.has(next)) {
        cameFrom.set(next, file);
        queue.push(next);
      }
    }
  }
  return chains;
}

describe("no lookbehind in the first code of / and /post (Safari before 16.4 throws on it)", () => {
  for (const [name, entry] of Object.entries(ENTRIES)) {
    it(`${name} loads no file with (?<= or (?<! through static imports`, () => {
      const chains = lookbehindChains(entry);
      expect(chains, `${name} loads lookbehind, which leaves the page blank on Safari before 16.4 (iPhone 7 and older stay on iOS 15). `
        + `Take the value from a small file of its own instead. Import chains:\n${chains.join("\n")}`).toEqual([]);
    });
  }

  it("finds the lookbehind in contactRedaction.ts (so the walk above is looking)", () => {
    expect(lookbehindChains("client/src/lib/contactRedaction.ts")[0]).toBe("client/src/lib/contactRedaction.ts");
    expect(lookbehindChains("client/src/lib/companyProfiles.ts")).toContain("client/src/lib/companyProfiles.ts -> client/src/lib/contactRedaction.ts");
  });
});

// Every page runs the shared shell's script before anything on it can be pressed. The visit counter took two short lists
// from the offer-terms code, which put all of that code in the script (about 15 kB compressed, on every page).
it("the shared shell loads no offer-terms code", () => {
  const chains = importChains(ENTRIES["shared shell (main.tsx)"], (file) => /pilotOffers|finalTerms|jobFacts|standsBehind/.test(file));
  expect(chains, `Take the constant from a small file of its own (as offerKinds.ts is). Import chains:\n${chains.join("\n")}`).toEqual([]);
});
