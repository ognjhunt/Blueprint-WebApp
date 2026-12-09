import { createHash } from 'node:crypto';
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, val]) => [key, canonical(val)]));
  return value;
}
// Version, opaque identity, seed, and repeated execution are deliberately absent.
export function semanticHash(testCase) {
  return createHash('sha256').update(JSON.stringify(canonical({ kind: testCase.kind ?? 'infrastructure', family: testCase.family, parameters: testCase.parameters, expectedTransitions: testCase.expectedTransitions, sourceId: testCase.sourceId ?? null, split: testCase.split ?? null }))).digest('hex');
}
