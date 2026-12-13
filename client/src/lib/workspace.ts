import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { queryClient } from "./queryClient";
import { WorkspaceRequestError, workspaceNeedsSetup, workspaceRequest } from "./workspaceRequest";
import type { User as FirebaseUser } from "firebase/auth";
import type {
  WorkspaceAccountSetup,
  WorkspaceSnapshot,
} from "@/types/workspace";

// For the signed-in pages, which import everything from here. A public page imports `./workspaceRequest` itself, which
// loads no React Query.
export { WorkspaceRequestError, workspaceNeedsSetup, workspaceRequest };

/** `useWorkspace`'s query key, for one account. */
const workspaceQueryKey = (uid: string | undefined) => ["workspace", uid];
/** How long `useWorkspace`'s answer stays fresh. */
const WORKSPACE_STALE_MS = 15000;
/** `useWorkspace`'s retry: once after a server failure, never after a refusal. */
const retryWorkspace = (count: number, error: Error) =>
  !(error instanceof WorkspaceRequestError && error.status < 500) && count < 1;

/**
 * Starts `useWorkspace`'s own query for this signed-in user, with the user's own token, before the page that reads it is
 * drawn (AuthProvider, on `/app` and `/settings`), in the page's one query client, which the page is drawn with
 * (`queryRoute`). The page's query, mounted once the account's record is in, picks up this answer, or this request while
 * it runs. Never rejects: a failure is left in the query, which the page reports and asks again, as before.
 */
export function prefetchWorkspace(user: FirebaseUser) {
  return queryClient.prefetchQuery({
    queryKey: workspaceQueryKey(user.uid),
    queryFn: () => workspaceRequest<WorkspaceSnapshot>(user, "/"),
    staleTime: WORKSPACE_STALE_MS,
    // A page that mounts while this request runs joins it, and with it this retry rule: the page's own.
    retry: retryWorkspace,
  });
}

export function useWorkspace() {
  const { currentUser, loading } = useAuth(),
    client = useQueryClient();
  const request = <T>(path: string, method = "GET", body?: unknown, options?: { timeoutMs?: number }) =>
    workspaceRequest<T>(currentUser, path, method, body, options);
  const query = useQuery({
    queryKey: workspaceQueryKey(currentUser?.uid),
    queryFn: () => request<WorkspaceSnapshot>("/"),
    enabled: Boolean(currentUser && !loading),
    staleTime: WORKSPACE_STALE_MS,
    refetchInterval: (query) =>
      query.state.error instanceof WorkspaceRequestError &&
      query.state.error.status < 500
        ? false
        : 30000,
    retry: retryWorkspace,
  });
  return {
    ...query,
    isLoading: loading || query.isLoading,
    request,
    needsSetup: workspaceNeedsSetup(query.error),
    refresh: () =>
      client.invalidateQueries({ queryKey: workspaceQueryKey(currentUser?.uid) }),
  };
}
export function useWorkspaceAccountSetup() {
  const { currentUser, loading } = useAuth();
  const query = useQuery({
    queryKey: ["workspace-account-setup", currentUser?.uid],
    queryFn: () =>
      workspaceRequest<WorkspaceAccountSetup>(currentUser, "/setup"),
    enabled: Boolean(currentUser && !loading),
    retry: (count, error) =>
      !(error instanceof WorkspaceRequestError && error.status < 500) &&
      count < 1,
  });
  return {
    ...query,
    isLoading: loading || query.isLoading,
    save: (body: {
      name: string;
      organization: string;
      workspaceType: string;
      acceptedTerms: boolean;
    }) => workspaceRequest(currentUser, "/setup", "POST", body),
  };
}
