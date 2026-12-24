import { withCsrfHeader } from "@/lib/csrf";

/**
 * A write sent with the token the page already holds, so it leaves at once. Refused with a 403 (the cookie was cleared, or
 * two tabs raced their first read), it reads a new token and sends the same request once more. Only for routes where
 * `csrfProtection` runs before anything is counted or spent (`server/routes.ts`).
 */
export async function fetchRetryingCsrf(url: string, init: RequestInit & { headers: Record<string, string> }): Promise<Response> {
  const response = await fetch(url, init);
  if (response.status !== 403 || init.signal?.aborted) return response;
  return fetch(url, { ...init, headers: await withCsrfHeader(init.headers, { refresh: true }) });
}
