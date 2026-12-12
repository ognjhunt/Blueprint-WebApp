// @vitest-environment node
/**
 * Days since a public job was posted are counted in one place, `daysSincePosted` in `server/utils/publicJobPages.ts`,
 * so a filter on age and the page's "Posted N days ago" agree. This reads the file with the TypeScript parser and finds
 * every milliseconds-per-day figure: a literal 86,400,000 however it is written, or a product whose literal factors
 * come to it (`24 * 60 * 60 * 1000`, `24 * 3600 * 1000`), also times a count of days. Division chains
 * (`/ 1000 / 60 / 60 / 24`) are not read. Outside `daysSincePosted` each is a finding, unless it is listed in
 * KNOWN_TODAY (empty today).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const FILE = "server/utils/publicJobPages.ts";
const OWNER = "daysSincePosted";
const MS_PER_DAY = 86_400_000;
const HELP = "Count days with daysSincePosted so a filter and the 'Posted N days ago' label agree.";

/** Figures outside `daysSincePosted` that are there today, by the text of the expression. */
const KNOWN_TODAY: ReadonlyArray<string> = [];

const root = path.resolve(__dirname, "../..");
const source = ts.createSourceFile(FILE, readFileSync(path.join(root, FILE), "utf8"), ts.ScriptTarget.Latest, true);

const isProduct = (node: ts.Node): node is ts.BinaryExpression =>
  ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AsteriskToken;

/** The factors of a product (`a * (b * c)` gives a, b, c), or the node alone. */
function factors(node: ts.Node): ts.Node[] {
  if (ts.isParenthesizedExpression(node) && isProduct(node.expression)) return factors(node.expression);
  return isProduct(node) ? [...factors(node.left), ...factors(node.right)] : [node];
}

const literal = (node: ts.Node) => (ts.isNumericLiteral(node) ? Number(node.text.replace(/_/g, "")) : null);
const product = (values: number[]) => values.reduce((a, b) => a * b, 1);

/**
 * Whether a product carries a day in milliseconds: its literal factors multiply to 86,400,000, or do once a single
 * factor (a count of days, `7 * 86_400_000`) is left out.
 */
function carriesADay(node: ts.Node): boolean {
  const values = factors(node).map(literal).filter((value): value is number => value !== null);
  if (values.length === 0) return false;
  return product(values) === MS_PER_DAY || values.some((_, i) => product(values.filter((__, j) => j !== i)) === MS_PER_DAY);
}

/** The name of the function a node sits in, if it has one. */
function enclosingFunction(node: ts.Node): string | null {
  for (let at = node.parent; at; at = at.parent) {
    if (ts.isFunctionDeclaration(at) && at.name) return at.name.text;
    if ((ts.isArrowFunction(at) || ts.isFunctionExpression(at)) && ts.isVariableDeclaration(at.parent) && ts.isIdentifier(at.parent.name))
      return at.parent.name.text;
  }
  return null;
}

/** Every milliseconds-per-day figure, as the whole product it sits in, counted once. */
function dayFigures(): Array<{ text: string; line: number; inside: string | null }> {
  const found: Array<{ text: string; line: number; inside: string | null }> = [];
  const visit = (node: ts.Node) => {
    const parent = node.parent;
    const top = !parent || !(isProduct(parent) || (ts.isParenthesizedExpression(parent) && parent.parent && isProduct(parent.parent)));
    if ((isProduct(node) || ts.isNumericLiteral(node)) && top && carriesADay(node)) {
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      found.push({ text: node.getText(), line, inside: enclosingFunction(node) });
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("days since a public job was posted", () => {
  it("are counted only by daysSincePosted", () => {
    const figures = dayFigures();
    expect(figures.some(figure => figure.inside === OWNER), `${FILE} no longer counts days inside ${OWNER}; update this test.`).toBe(true);
    const outside = figures.filter(figure => figure.inside !== OWNER && !KNOWN_TODAY.includes(figure.text));
    expect(outside.map(figure => `${FILE}:${figure.line} \`${figure.text}\` (in ${figure.inside ?? "no function"})`), HELP).toEqual([]);
  });

  it("each figure on the known list is still there: once it goes, take it off KNOWN_TODAY", () => {
    const texts = dayFigures().map(figure => figure.text);
    for (const known of KNOWN_TODAY) expect(texts, `\`${known}\` is gone from ${FILE}; take it off KNOWN_TODAY`).toContain(known);
  });
});
