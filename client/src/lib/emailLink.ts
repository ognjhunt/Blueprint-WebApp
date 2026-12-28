// The private outreach link this page was opened with. Held in memory only: the inline handoff in index.html puts it
// there and takes it out of the address before analytics runs. Nothing is stored in the browser. Opening a link sends
// nothing unless its steps may be recorded (`linkActivity.ts`).
declare global {
  interface Window { __jobEmailLink?: { token: string; until: number } }
}

export function currentEmailLink() {
  const entry = typeof window === "undefined" ? undefined : window.__jobEmailLink;
  if (entry && entry.until > Date.now()) return entry.token;
}

export function clearEmailLink() {
  delete window.__jobEmailLink;
  window.dispatchEvent(new Event("job-email-cleared"));
}
