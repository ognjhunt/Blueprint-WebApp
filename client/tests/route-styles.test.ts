/**
 * Which stylesheets every page gets, and which come with the pages that use them (2026-12-12).
 *
 * `main.tsx` imports the styles every page may use. The job lists', a job's and the company workspace's come in three
 * sets, each holding the one before it (`jobListStyles.ts` < `jobPageStyles.ts` < `workspaceStyles.ts`), imported by the
 * pages that use them. Their rules break ties with each other by order, so the sets keep the order the files had in
 * `main.tsx`, and a page's own stylesheet that came after all of them still comes after its set. The built order is
 * checked in `build-output.test.ts`.
 *
 * The last check reads every page's code for class names: a page that names a class only a set's stylesheets style
 * must load that set, or it would be drawn without those rules (or with them only after another page brought them).
 */
import fs from "node:fs";
import path from "node:path";
import postcss from "postcss";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const isFile = (rel: string) => fs.existsSync(path.join(ROOT, rel)) && fs.statSync(path.join(ROOT, rel)).isFile();

const MAIN = "client/src/main.tsx";
const JOB_LISTS = "client/src/components/site/jobListStyles.ts";
const JOB_PAGE = "client/src/components/site/jobPageStyles.ts";
const WORKSPACE = "client/src/components/workspace/workspaceStyles.ts";
const SETS = [JOB_LISTS, JOB_PAGE, WORKSPACE];

/** Every page's stylesheets, in this order (the order they had before, without the sets' files). */
const GLOBAL = [
  "client/src/index.css",
  "client/src/components/site/minimal-site.css",
  "client/src/components/site/partners.css",
  "client/src/components/site/job-workspace.css",
  "client/src/components/bare/bare.css",
  "client/src/components/bare/bare-public.css",
  "client/src/components/site/example-clips.css",
  "client/src/components/auth/auth.css",
];

/** The sets' files, in the order they had in `main.tsx` (between `bare-public.css` and `auth.css`). */
const SET_FILES: Record<string, string[]> = {
  [JOB_LISTS]: [
    "client/src/components/site/marketplace-jobs.css",
    "client/src/components/site/company-profiles.css",
    "client/src/components/site/record-blocks.css",
  ],
  [JOB_PAGE]: [
    "client/src/components/site/text-alerts.css",
    "client/src/components/site/described-job.css",
    "client/src/components/site/public-job.css",
    "client/src/components/site/job-page.css",
    "client/src/components/site/summary-line.css",
    "client/src/components/site/robot-preference.css",
  ],
  [WORKSPACE]: ["client/src/components/workspace/company-workspace.css"],
};
const ALL_SET_FILES = SETS.flatMap((set) => SET_FILES[set]);

/** The modules that import a set, the set, and the page stylesheet each imports after it. */
const IMPORTERS: Array<{ module: string; set: string; then?: string }> = [
  { module: "client/src/pages/Companies.tsx", set: JOB_LISTS },
  { module: "client/src/pages/CompanyPublicPage.tsx", set: JOB_LISTS },
  { module: "client/src/pages/YourJobs.tsx", set: JOB_LISTS },
  { module: "client/src/pages/SelfCaptureUpload.tsx", set: JOB_PAGE },
  { module: "client/src/pages/PublicJob.tsx", set: JOB_PAGE },
  // Post a job draws the job page's form styles (`described-job.css`); Find jobs is the company workspace's.
  { module: "client/src/pages/PostJob.tsx", set: JOB_PAGE },
  { module: "client/src/pages/Contact.tsx", set: WORKSPACE },
  { module: "client/src/pages/CompanyJob.tsx", set: WORKSPACE },
  { module: "client/src/pages/workspace/Overview.tsx", set: WORKSPACE },
  { module: "client/src/pages/workspace/Settings.tsx", set: WORKSPACE },
  { module: "client/src/pages/PilotOfferSettings.tsx", set: WORKSPACE, then: "client/src/components/workspace/offer-form.css" },
  // Past deployments (owner, 2026-12-16): the offer form's vocabulary, then its own sheet.
  { module: "client/src/pages/PastDeploymentsSettings.tsx", set: WORKSPACE, then: "client/src/components/workspace/offer-form.css" },
  { module: "client/src/components/blueprint/app/AppShell.tsx", set: WORKSPACE, then: "client/src/components/workspace/workspace.css" },
  { module: "client/src/components/workspace/CompanyHome.tsx", set: WORKSPACE, then: "client/src/components/workspace/company-home.css" },
  // Find jobs' job-preferences card, downloaded on its own for a signed-in company (`TaskBrowse`); Settings imports it too.
  { module: "client/src/components/workspace/JobPreferences.tsx", set: WORKSPACE, then: "client/src/components/workspace/offer-form.css" },
  // The job page's later sections, each downloaded on its own when the page first shows it (`jobPageLaterSections.ts`).
  { module: "client/src/components/site/TaskBriefReview.tsx", set: JOB_PAGE },
  { module: "client/src/components/site/TextAlertsRow.tsx", set: JOB_PAGE },
  { module: "client/src/components/site/LostLinkByPhone.tsx", set: JOB_PAGE },
  { module: "client/src/components/site/ProofCode.tsx", set: JOB_PAGE },
  { module: "client/src/components/site/SiteVisit.tsx", set: JOB_LISTS },
  { module: "client/src/components/site/FinalTerms.tsx", set: JOB_LISTS },
  { module: "client/src/components/site/DeploymentRecord.tsx", set: JOB_LISTS },
  { module: "client/src/components/site/CompanyProfile.tsx", set: JOB_LISTS },
  // The company job page's 3D view of the simulation, downloaded on its own when a company opens it.
  { module: "client/src/components/site/SimulationViewer.tsx", set: WORKSPACE },
];

function resolveImport(from: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = path.posix.join("client/src", specifier.slice(2));
  else if (specifier.startsWith(".")) base = path.posix.join(path.posix.dirname(from), specifier);
  else return null;
  return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find(isFile) ?? null;
}

type Parsed = { imports: string[]; lazy: string[]; words: Set<string> };
const parsedFiles = new Map<string, Parsed>();

/** A module's static imports (not `import type`), the modules it loads with `import()`, and the words of its strings. */
function parse(file: string): Parsed {
  const known = parsedFiles.get(file);
  if (known) return known;
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const parsed: Parsed = { imports: [], lazy: [], words: new Set() };
  const addWords = (text: string) => text.split(/\s+/).filter(Boolean).forEach((word) => parsed.words.add(word));
  const visit = (node: ts.Node) => {
    if (
      (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly)
      || (ts.isExportDeclaration(node) && node.moduleSpecifier && !node.isTypeOnly)
    ) {
      const target = resolveImport(file, (node.moduleSpecifier as ts.StringLiteral).text);
      if (target) parsed.imports.push(target);
      return;
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      const target = resolveImport(file, node.arguments[0].text);
      if (target) parsed.lazy.push(target);
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) addWords(node.text);
    if (ts.isTemplateExpression(node)) [node.head, ...node.templateSpans.map((span) => span.literal)].forEach((part) => addWords(part.text));
    ts.forEachChild(node, visit);
  };
  visit(source);
  parsedFiles.set(file, parsed);
  return parsed;
}

/** `file` and everything it imports statically. */
function staticClosure(file: string): Set<string> {
  const seen = new Set<string>();
  const stack = [file];
  while (stack.length) {
    const next = stack.pop()!;
    if (seen.has(next)) continue;
    seen.add(next);
    if (/\.tsx?$/.test(next)) stack.push(...parse(next).imports);
  }
  return seen;
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(rel);
    return /\.(tsx?|css)$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) ? [rel] : [];
  });
}

const stylesheetsOf = (file: string) => parse(file).imports.filter((target) => target.endsWith(".css"));

describe("route styles", () => {
  it("gives every page the site's styles from main.tsx, and only those", () => {
    expect(stylesheetsOf(MAIN), "main.tsx's stylesheets").toEqual(GLOBAL);
  });

  it("keeps the sets' files in the order they had, each set holding the one before it", () => {
    expect(parse(JOB_LISTS).imports).toEqual(SET_FILES[JOB_LISTS]);
    expect(parse(JOB_PAGE).imports).toEqual([JOB_LISTS, ...SET_FILES[JOB_PAGE]]);
    expect(parse(WORKSPACE).imports).toEqual([JOB_PAGE, ...SET_FILES[WORKSPACE]]);
  });

  it("imports each set from the pages that use it, before a page's own stylesheet", () => {
    for (const { module, set, then } of IMPORTERS) {
      const imports = parse(module).imports;
      expect(imports.filter((target) => SETS.includes(target)), module).toEqual([set]);
      if (then) expect(imports.indexOf(set), `${module} imports ${set} before ${then}`).toBeLessThan(imports.indexOf(then));
    }
  });

  // A set or one of its files imported anywhere else lands in another chunk and loses its order.
  it("imports the sets and their files nowhere else", () => {
    const importers = new Map<string, string[]>();
    for (const file of sourceFiles("client/src").filter((file) => /\.tsx?$/.test(file))) {
      for (const target of parse(file).imports) {
        if (SETS.includes(target) || ALL_SET_FILES.includes(target)) importers.set(target, [...(importers.get(target) ?? []), file]);
      }
    }
    for (const set of SETS) {
      const expected = [...IMPORTERS.filter((entry) => entry.set === set).map((entry) => entry.module), ...SETS.filter((other) => parse(other).imports.includes(set))];
      expect([...(importers.get(set) ?? [])].sort(), `the modules that import ${set}`).toEqual(expected.sort());
      for (const file of SET_FILES[set]) expect(importers.get(file), `the modules that import ${file}`).toEqual([set]);
    }
  });

  it("loads no set with the app: every module that imports one is reached only through a lazy route", () => {
    const eager = staticClosure(MAIN);
    for (const file of [...SETS, ...ALL_SET_FILES]) expect(eager.has(file), `${file} is reached from main.tsx`).toBe(false);
  });

  it("brings a set to every page that names a class only that set styles", () => {
    const definedIn = new Map<string, Set<string>>();
    for (const file of sourceFiles("client/src").filter((file) => file.endsWith(".css"))) {
      postcss.parse(read(file)).walkRules((rule) => {
        if (rule.parent?.type === "atrule" && /keyframes$/i.test((rule.parent as postcss.AtRule).name)) return;
        for (const match of rule.selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
          definedIn.set(match[1], (definedIn.get(match[1]) ?? new Set()).add(file));
        }
      });
    }
    // Classes some set's files style and no stylesheet every page has.
    const setOnly = new Map([...definedIn].filter(([, files]) => [...files].some((file) => ALL_SET_FILES.includes(file)) && ![...files].some((file) => GLOBAL.includes(file))));
    const eager = staticClosure(MAIN);
    // Every module the client loads with `import()`: the routes' pages and what they load later.
    const lazyModules = new Set(sourceFiles("client/src").filter((file) => /\.tsx?$/.test(file)).flatMap((file) => parse(file).lazy));
    expect(lazyModules.size).toBeGreaterThan(20);
    const missing: string[] = [];
    for (const lazyModule of lazyModules) {
      const loaded = new Set([...eager, ...staticClosure(lazyModule)]);
      for (const file of [...loaded].filter((file) => /\.tsx?$/.test(file))) {
        for (const word of parse(file).words) {
          const styledBy = setOnly.get(word);
          if (styledBy && ![...styledBy].some((sheet) => loaded.has(sheet))) {
            missing.push(`${lazyModule}: "${word}" (${file}) is styled only by ${[...styledBy].join(", ")}`);
          }
        }
      }
    }
    expect(missing, "Import the set that holds the stylesheet (jobListStyles.ts, jobPageStyles.ts or workspaceStyles.ts) in the page, and list it in IMPORTERS here").toEqual([]);
  });
});
