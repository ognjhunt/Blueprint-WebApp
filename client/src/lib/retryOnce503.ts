/** How long a company's answer waits before the one automatic second try (stress test, 2026-12-08). */
export const RETRY_AFTER_503_MS = 1000;

/**
 * `send`, and once more after about a second when the server says it could not save just now (503): the cause is store
 * contention, which a second try almost always clears, so the company sees no error the system could have absorbed. Any
 * other answer, or the second 503, is returned as it is.
 */
export async function sendRetryingOnce503(send: () => Promise<Response>, waitMs = RETRY_AFTER_503_MS): Promise<Response> {
  const first = await send();
  if (first.status !== 503) return first;
  await new Promise(resolve => setTimeout(resolve, waitMs));
  return send();
}
