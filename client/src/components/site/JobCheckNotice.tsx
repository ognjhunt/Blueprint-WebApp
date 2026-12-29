import { useSyncExternalStore } from "react";
import { clearEmailLink, currentEmailLink } from "@/lib/emailLink";
import { linkRecording } from "@/lib/linkActivity";
import { CHOICES_CHANGED } from "@/lib/measurementConsent";

export { clearEmailLink, currentEmailLink };

function subscribe(refresh: () => void) {
  const left = (window.__jobEmailLink?.until ?? 0) - Date.now();
  if (left <= 0) return () => {};
  const timer = window.setTimeout(clearEmailLink, left);
  window.addEventListener("job-email-cleared", refresh);
  window.addEventListener(CHOICES_CHANGED, refresh);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("job-email-cleared", refresh);
    window.removeEventListener(CHOICES_CHANGED, refresh);
  };
}

// Which notice this visitor is owed. A recorded link says so beside the button (owner, 2026-12-28).
function linked() {
  if (!currentEmailLink()) return "";
  return linkRecording()
    ? "This is your personal link. We can see when it’s used, not what you type before you send it, and we can link this check to the original email invitation."
    : "We can link this check to the original email invitation.";
}

/** Empty for an ordinary visit: only a visitor from a link we emailed is told anything beside the button. */
export function useLinkNotice() {
  return useSyncExternalStore(subscribe, linked, () => "");
}

export function JobCheckNotice() {
  return <>{useLinkNotice()}</>;
}
