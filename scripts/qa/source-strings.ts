/**
 * The strings in a source file, one by one, with where they are and the name they are declared under, for the word
 * guards (`client/tests/meetWords.guard.test.ts`, `client/tests/pageWords.guard.test.ts`,
 * `client/tests/pagePhrases.guard.test.ts`). Each guard decides which of
 * them are words a person reads; this only reads them with the TypeScript parser: string literals, template text and
 * JSX text. Strings passed straight to `logger.*` or `console.*` are log lines and are not returned.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export const ROOT = path.resolve(import.meta.dirname, "../..");

/** The `.ts` and `.tsx` files under `dir` (relative to the repository), without tests, type declarations and `server/tests`. */
export function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (rel === "server/tests" || entry.name === "node_modules") continue;
      out.push(...sourceFiles(rel));
    } else if (/\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      out.push(rel);
    }
  }
  return out;
}

/** The name of the variable a string is declared under (`export const PILOT_OFFER_STATEMENT = "…"`), if any. */
export const declaredName = (node: ts.Node): string | null => {
  for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
    if (ts.isVariableDeclaration(at) && ts.isIdentifier(at.name)) return at.name.text;
    if (ts.isSourceFile(at)) return null;
  }
  return null;
};

/** A string passed straight to `logger.*` or `console.*`: a log line, read by no site or company. */
export const isLogLine = (node: ts.Node): boolean => {
  let at: ts.Node = node;
  while (at.parent && (ts.isBinaryExpression(at.parent) || ts.isParenthesizedExpression(at.parent)
    || ts.isTemplateSpan(at.parent) || ts.isTemplateExpression(at.parent))) at = at.parent;
  const call = at.parent;
  return Boolean(call && ts.isCallExpression(call) && /^(logger|console)\.\w+$/.test(call.expression.getText()));
};

/** CSS class names ("pilot-offer-introduced", "company-response-status company-response-introduced"): never read. */
export const isClassNames = (text: string) => text.trim().split(/\s+/).every(token => /^[a-z0-9]+(?:[-_][a-z0-9]+)+$/.test(token));

export type SourceString = { node: ts.Node; value: string; line: number; name: string | null };

/**
 * Every string literal, piece of template text and JSX text in `text` that is not a log line, in source order.
 * `include` is asked first, on the raw value, so a guard can skip the rest of the work for strings it does not want.
 */
export function sourceStrings(file: string, text: string, include: (value: string, node: ts.Node) => boolean): SourceString[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: SourceString[] = [];
  const visit = (node: ts.Node) => {
    let value: string | null = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node)
      || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node)) value = node.text;
    if (value !== null && include(value, node) && !isLogLine(node)) {
      found.push({ node, value, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, name: declaredName(node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}
