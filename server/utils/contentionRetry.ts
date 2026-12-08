/**
 * Firestore contention on one job document (stress test, 2026-12-08: six companies applying to one job in the same instant,
 * five refused; two tabs tapping answers, most refused after 15 seconds). A transaction the store gave up on (gRPC ABORTED,
 * code 10, or a message that says "contention") is tried again, a small jittered pause apart, before the person sees anything.
 */
export function isContentionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (code === 10 || code === "10" || (typeof code === "string" && /^aborted$/i.test(code))) return true;
  return typeof message === "string" && /contention|\bABORTED\b/i.test(message);
}

/** What a log line may say about an error: its kind, never its text (a message can carry a path, an address or a name). */
export function errorForLog(error: unknown): { name: string | null; code: string | number | null; contention: boolean } {
  const { name, code } = (error && typeof error === "object" ? error : {}) as { name?: unknown; code?: unknown };
  return { name: typeof name === "string" ? name : null, code: typeof code === "string" || typeof code === "number" ? code : null,
    contention: isContentionError(error) };
}

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** `run`, and again up to `retries` more times after contention; any other error, or the last one, is thrown. */
export async function retryOnContention<T>(run: () => Promise<T>, options: { retries?: number; sleep?: (ms: number) => Promise<void>;
  random?: () => number } = {}): Promise<T> {
  const { retries = 2, sleep = pause, random = Math.random } = options;
  for (let attempt = 0; ; attempt += 1) {
    try { return await run(); } catch (error) {
      if (attempt >= retries || !isContentionError(error)) throw error;
      await sleep(Math.round(100 * 2 ** attempt * (0.5 + random())));
    }
  }
}
