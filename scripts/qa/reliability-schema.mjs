import { createHash } from 'node:crypto';
export const SCHEMA_VERSION = 'blueprint_reliability.v1';
export const FAMILIES = { 1: 'intake', 2: 'upload', 3: 'return', 4: 'ordering', 5: 'storage-index', 6: 'access-consent', 7: 'provider', 8: 'worker', 9: 'status-assessment', 10: 'notification-accounting' };
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, val]) => [key, canonical(val)]));
  return value;
}
// Version, opaque identity, seed, and repeated execution are deliberately absent.
export function semanticHash(testCase) {
  return createHash('sha256').update(JSON.stringify(canonical({ kind: testCase.kind ?? 'infrastructure', family: testCase.family, parameters: testCase.parameters, expectedTransitions: testCase.expectedTransitions, sourceId: testCase.sourceId ?? null, split: testCase.split ?? null }))).digest('hex');
}
