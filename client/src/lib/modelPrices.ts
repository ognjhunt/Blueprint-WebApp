/**
 * What the models a job check calls cost, in USD per million tokens at the standard tier. The staff Numbers page fills
 * these in; a model with no row there shows no cost until someone types its price.
 */
export type Rates = { input: number; cached: number; written: number; output: number };
export const PRICES_CHECKED = "December 23, 2026";
export const MODEL_PRICES: Readonly<Record<string, Rates>> = {
  // https://developers.openai.com/api/docs/pricing (`written` is the default 30-minute cache write)
  "gpt-6.2-sol": { input: 2, cached: 0.1, written: 2.5, output: 10 },
  // https://ai.google.dev/gemini-api/docs/pricing (output includes thinking; a cache write has no price of its own)
  "gemini-4-neon": { input: 3, cached: 0.15, written: 3, output: 15 },
};
