/**
 * Requests to the account's workspace API (`/api/workspace`), with the user's own token. Kept apart from `workspace.ts`,
 * whose hooks read through React Query, which re-exports these: the public pages that load them (sign-in, sign-up, the
 * claim page and a site's brief, some through `siteClaim.ts`) load this module alone, and neither download nor run React
 * Query.
 */
import { withFirebaseAuthHeaders } from "./firebaseAuthHeaders";
import { withCsrfHeader } from "./csrf";
import type { User as FirebaseUser } from "firebase/auth";

export class WorkspaceRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "WorkspaceRequestError";
  }
}
export function workspaceNeedsSetup(error: unknown) {
  return (
    error instanceof WorkspaceRequestError &&
    error.code === "workspace_setup_required"
  );
}
export async function workspaceRequest<T>(
  currentUser: FirebaseUser | null,
  path: string,
  method = "GET",
  body?: unknown,
  options: { timeoutMs?: number } = {},
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Include CSRF and Firebase token acquisition in the deadline. If either
  // settles late, never start the workspace request after the caller retries.
  const perform = async () => {
    const headers = await withFirebaseAuthHeaders(
      currentUser,
      method === "GET"
        ? {}
        : await withCsrfHeader({ "Content-Type": "application/json" }),
    );
    controller.signal.throwIfAborted();
    const response = await fetch(`/api/workspace${path}`, {
      method,
      credentials: "include",
      headers,
      signal: controller.signal,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new WorkspaceRequestError(
        value.error ||
          value.message ||
          "We could not load your account. Please try again.",
        response.status,
        value.code ||
          (response.status === 403 &&
          value.error === "A site or robot-team account is required."
            ? "workspace_setup_required"
            : undefined),
      );
    return value as T;
  };
  try {
    if (options.timeoutMs === undefined) return await perform();
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new WorkspaceRequestError(
          "The request took too long. Please try again.", 408, "request_timeout",
        );
        reject(error);
        controller.abort(error);
      }, options.timeoutMs);
    });
    return await Promise.race([perform(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
