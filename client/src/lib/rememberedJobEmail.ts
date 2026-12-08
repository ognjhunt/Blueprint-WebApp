/**
 * The email this browser posted a job with (owner, 2026-12-07: a second job from the same browser keeps the email, as a
 * remembered sign-in email does). Set when a job is posted; read to prefill the start form's email field, which stays
 * editable. Stored as JSON, like the browser's other job keys. A browser that never posted has none. Nothing here is sent anywhere.
 */
export const REMEMBERED_JOB_EMAIL_KEY = "bp-last-job-email";

export function readRememberedJobEmail(): string {
  try {
    const value = JSON.parse(window.localStorage.getItem(REMEMBERED_JOB_EMAIL_KEY) ?? "null")?.email;
    return typeof value === "string" && value.length <= 320 && /^\S+@\S+$/.test(value) ? value : "";
  } catch { return ""; }
}

export function rememberJobEmail(email: string): void {
  const value = email.trim().toLowerCase();
  if (!value || value.length > 320) return;
  try { window.localStorage.setItem(REMEMBERED_JOB_EMAIL_KEY, JSON.stringify({ email: value })); } catch { /* storage full or blocked: nothing to remember */ }
}
