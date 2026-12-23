import { BRAND } from "../data/brand";

/**
 * Address prefixes followed by a signed link as the next segment. Anyone holding the link can act as its holder. The
 * server's log redaction uses this same list (`blueprintWorkLogPrivacy.ts`), and a test holds it to the registered routes.
 */
export const PRIVATE_LINK_PREFIXES = [
  "/capture-upload/", "/claim/", "/your-jobs/", "/partners/application/",
  "/api/your-jobs/", "/api/self-capture/uploads/", "/api/site-task-brief/", "/api/site-claim/", "/api/task-listings/owner/",
  "/api/job-facts/", "/api/job-outcomes/", "/api/job-workflow/owner/", "/api/site-visit/",
  "/api/company-application/status/", "/api/company-application/decide/",
];
const PRIVATE_LINK_PATH = new RegExp(`(${PRIVATE_LINK_PREFIXES.join("|")})[^/?#\\s"'<>]+`, "gi");

/** A signed token by its shape, in two or three dot-joined parts: for a link at an address nobody listed. */
function looksSigned(part: string, next: string) {
  return (/eyJ[A-Za-z0-9_-]{8}/.test(part) && next.length >= 8) // a JSON payload and its signature
    || (part.length >= 20 && next.length === 43) // any payload and its HMAC-SHA256
    || (part.endsWith("yj1") && next.length >= 20) // a sealed jobs-list link
    || (part.length >= 8 && /^[a-f0-9]{64}$/.test(next)); // an id and a random secret
}

/** Replace anything shaped like a signed token. Whole runs are read once, so a long string costs no more than its length. */
export function redactSignedTokens(value: string, marker: string): string {
  return value.replace(/[A-Za-z0-9_.-]+/g, (run) => {
    const parts = run.split(".");
    return parts.some((part, i) => i + 1 < parts.length && looksSigned(part, parts[i + 1])) ? marker : run;
  });
}

const redactPrivatePath = (value: string) => redactSignedTokens(value.replace(PRIVATE_LINK_PATH, "$1[redacted]"), "[redacted]");

/** Strip URL credentials, every query/fragment, and bearer-link path tokens from telemetry only. */
export function redactInvitationUrl(value: string): string {
  if (!/^(?:https?:\/\/|\/)/i.test(value)) return value;
  try {
    const url = new URL(value, BRAND.origin);
    const pathname = redactPrivatePath(url.pathname);
    // Construct the safe string rather than serializing the URL so no encoded
    // fragment/query can accidentally survive and bracket markers stay legible.
    return value.startsWith("/") ? pathname : `${url.protocol}//${url.host}${pathname}`;
  } catch {
    return redactPrivatePath(value.split(/[?#]/, 1)[0]);
  }
}

export function redactTelemetryText(value: string): string {
  if (/^(?:https?:\/\/|\/)\S*$/i.test(value)) return redactInvitationUrl(value);
  const text = value
    .replace(/https?:\/\/[^\s"'<>]+/gi, (url) => redactInvitationUrl(url))
    .replace(PRIVATE_LINK_PATH, "$1[redacted]")
    .replace(/([?&])[^\s"'<>]*/g, "$1[redacted]")
    .replace(/#[A-Za-z_-]+=[^\s"'<>]+/g, "#[redacted]")
    .replace(/\bfb\.1\.\d{13}\.[A-Za-z0-9_-]+/g, "[redacted-click]")
    .replace(/Bearer\s+[^\s"'<>]+/gi, "Bearer [redacted]")
    // Read as whole runs, for the same reason as above.
    .replace(/[A-Z0-9._%+@-]+/gi, (run) => (/@[^@]*\.[A-Z]{2}/i.test(run) ? "[redacted-email]" : run));
  return redactSignedTokens(text, "[redacted]");
}

/** Used by both Sentry hooks and first-party diagnostics before serialization. */
export function sanitizeTelemetry<T>(value: T, seen = new WeakSet<object>(), depth = 0): T {
  if (depth > 12) return "[redacted-depth]" as T;
  if (typeof value === "string") return redactTelemetryText(value) as T;
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]" as T;
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => sanitizeTelemetry(item, seen, depth + 1)) as T;
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    const normalized = key.replace(/[^a-z]/gi, "").toLowerCase();
    result[key] = /(?:token|secret|password|authorization|cookie|apikey|email|requestbody)$/.test(normalized)
      ? "[redacted]"
      : sanitizeTelemetry(item, seen, depth + 1);
  }
  // Sentry request bodies can contain form fields or signed upload metadata.
  if (result.request && typeof result.request === "object") {
    const request = result.request as Record<string, unknown>;
    if ("data" in request) request.data = "[redacted]";
    if ("headers" in request) request.headers = "[redacted]";
  }
  return result as T;
}
