import { PRIVATE_LINK_PREFIXES, redactSignedTokens } from "../../client/src/lib/invitationPrivacy";

/**
 * Routes whose address carries a signed view or download ticket in its query (expiry, signature, the viewer it is
 * bound to). Anyone holding the address can use the ticket until it expires, so the query never enters a log.
 */
const TICKET_QUERY_ROUTES = ["/api/website-atlas-preview-views/", "/api/website-atlas-preview-downloads/",
  "/api/website-destination-pictures/", "/api/company-media/"];

/** OAuth material, signed tickets and links, and private address searches must not enter request logs. */
export function privateWorkLogPath(url: string): string {
  // Whatever the address, anything in it or in its query that is shaped like a signed token goes too.
  return redactSignedTokens(privateRoutePath(url), "[link]");
}

/**
 * The address for a request line, a warning or an alert: no query at all, which can hold a street address, an email or
 * search words. Read it from `req.originalUrl`: inside a mounted router `req.path` has lost its prefix.
 */
export const loggedRequestPath = (url: string) => privateWorkLogPath(url).split("?", 1)[0];

function privateRoutePath(url: string): string {
  const path = url.split("?", 1)[0];
  const lowered = path.toLowerCase();
  // A job check's video is reached by its id alone, so the id never enters a log (review, 2026-12-20).
  if (/^\/api\/job-check\/video\/[^/]+\/?$/.test(lowered)) return "/api/job-check/video/[id]";
  if (/^\/(?:post|contact\/site-operator)\/?$/.test(lowered) || lowered.startsWith("/api/job-check") || lowered.startsWith("/api/task-updates")) return path;
  // Express matches routes without regard to case, so neither does this. The rest of the address stays, so the log still
  // says which step was asked for.
  const linkRoute = PRIVATE_LINK_PREFIXES.find(prefix => lowered.startsWith(prefix) && lowered.length > prefix.length);
  if (linkRoute) return `${linkRoute}[link]${path.slice(linkRoute.length).replace(/^[^/]*/, "")}`;
  // An invitation or an emailed sign-in link (`/sign-in?link=`) is a credential: never logged.
  if (/[?&](?:invitation|link)=/.test(url)) return url.split("?", 1)[0];
  if (url.split("?", 1)[0].startsWith("/api/location-autocomplete")) return url.split("?", 1)[0];
  if (TICKET_QUERY_ROUTES.some(prefix => url.startsWith(prefix))) return url.split("?", 1)[0];
  // An unsubscribe link's query: its token, or the address itself in a link sent before tokens.
  if (lowered.startsWith("/api/growth/email/")) return path;
  if (!url.startsWith("/api/blueprint-work/") && !url.startsWith("/app/connect/chatgpt")
    && !url.startsWith("/api/communications/gmail/oauth")) return url;
  return url.split("?", 1)[0].replace(/(\/consent\/)[^/]+/, "$1[flow]");
}
