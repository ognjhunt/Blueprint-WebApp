/** Reads and saves for the staff pages, with the admin's sign-in (an address alone cannot carry it). */
import { useAuth } from "@/contexts/AuthContext";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";

/**
 * How long a saved file's object URL lives after the save starts. Revoking it at once can cancel the save in
 * Safari and older Firefox; FileSaver.js waits 40 seconds for the same reason.
 */
export const PACKAGE_URL_REVOKE_DELAY_MS = 40_000;

export function useAdminFetch() {
  const { currentUser } = useAuth();
  return {
    currentUser,
    post: async (path: string, body: object) => {
      const response = await fetch(path, {
        method: "POST", credentials: "include", cache: "no-store", referrerPolicy: "no-referrer",
        headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({ "Content-Type": "application/json" })),
        body: JSON.stringify(body),
      });
      return response.ok && (await response.json()).ok === true;
    },
    get: async <T,>(path: string): Promise<T> => {
      const response = await fetch(path, {
        credentials: "include",
        headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({})),
      });
      const value = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(value.error || `Request failed (${response.status})`));
      return value as T;
    },
  };
}

/** Saves a fetched file under `fileName`, keeping its object URL alive long enough for the save to start. */
export async function saveResponse(response: Response, fileName: string) {
  const objectUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), PACKAGE_URL_REVOKE_DELAY_MS);
}
