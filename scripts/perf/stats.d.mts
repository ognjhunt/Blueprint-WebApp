/** Types for stats.mjs (shared by run-core-flow.mjs and compare.ts). */
export declare const HEADLINE: string[];
export declare function flatten(record: Record<string, unknown>, prefix?: string, out?: Record<string, number>): Record<string, number>;
export declare function median(values: number[]): number | null;
export declare function summarize(passes: unknown[]): Record<string, unknown>;
export declare function tables(profile: string, summary: Record<string, unknown>): string;
export declare function readPasses(dir: string): unknown[];
