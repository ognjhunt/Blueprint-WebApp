import { useSyncExternalStore } from "react";
import { ADVICE_NOTICE } from "@/lib/jobAdvice";

declare global {
  interface Window { __jobEmailLink?: { token: string; until: number } }
}

// The inline handoff runs before analytics. No storage, cookies, referrer
// dependence or automatic network requests when opening an outreach link.
export function currentEmailLink() {
  const entry = typeof window === "undefined" ? undefined : window.__jobEmailLink;
  if (entry && entry.until > Date.now()) return entry.token;
}

export function clearEmailLink() {
  delete window.__jobEmailLink;
  window.dispatchEvent(new Event("job-email-cleared"));
}

function subscribe(refresh: () => void) {
  const left = (window.__jobEmailLink?.until ?? 0) - Date.now();
  if (left <= 0) return () => {};
  const timer = window.setTimeout(clearEmailLink, left);
  window.addEventListener("job-email-cleared", refresh);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("job-email-cleared", refresh);
  };
}

export function JobCheckNotice() {
  const linked = useSyncExternalStore(subscribe, () => !!currentEmailLink(), () => false);
  return <>{ADVICE_NOTICE}{linked && " We can link this check to the original email invitation."}</>;
}
