import { useAuth } from "@/contexts/AuthContext";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";

export function useStaffRecords() {
  const { currentUser } = useAuth();
  // No decrypted records in navigation state, persistent caches or URLs.
  return async function post(action: "robot-reviews" | "robot-decision" | "check" | "checks" | "check-links" | "check-test" | "activity" | "demand" | "links" | "link-delete", body: object) {
    if (!currentUser) throw new Error("Sign in required");
    const response = await fetch("/api/task-updates/staff/" + action, {
      method: "POST", cache: "no-store", referrerPolicy: "no-referrer",
      headers: await withAppCheckHeader(await withFirebaseAuthHeaders(currentUser,
        await withCsrfHeader({ "Content-Type": "application/json" }, { refresh: true }))),
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error("Staff request failed");
    return response.json();
  };
}
