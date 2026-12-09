/**
 * Reading a company's own public pages: the home page of the website on its record, then a few pages of the same
 * registrable domain that the home page links to. One home for it, so every reader of a company's own pages follows the
 * same rules. Today its one reader is the offer draft (`offerDraft.ts`, spec 2026-12-09, part C).
 *
 * Plain code decides which pages are read: every fetch goes through the SSRF guard (`fetchPinnedPublicText`) with a byte
 * ceiling, a deadline and a redirect limit; the home page must still be on the website's registrable domain after its
 * redirects, or nothing is read; a link to another registrable domain is never fetched, and a further page that ends on one
 * is skipped. Only the website on the company's own record is passed in, never an address from a request.
 */
import { pageText, registrableDomain, websiteHost } from "./companyCheck";
import { fetchPinnedPublicText } from "./publicFetchGuard";

export type OwnSiteFailure = "no_website" | "fetch_failed" | "not_own_site";
export interface OwnSitePage { url: string; text: string }

const FETCH_OPTIONS = { maxBytes: 1024 * 1024, timeoutMs: 10_000, maxRedirects: 3 } as const;
const HREF = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+))/gi;
const ENTITIES: Record<string, string> = { amp: "&", quot: "\"", apos: "'", "#39": "'" };
const decoded = (value: string) => value.replace(/&(#?\w+);/g, (match, name: string) => ENTITIES[name.toLowerCase()] ?? match);

/** The website's home page in https, and its registrable domain; null for anything that is not a public web address. */
function homeOf(website: unknown): { url: string; organization: string } | null {
  if (typeof website !== "string" || !website.trim()) return null;
  const host = websiteHost(website.trim());
  if (!host) return null;
  let url: URL;
  try { url = new URL(/^[a-z]+:\/\//i.test(website.trim()) ? website.trim() : `https://${website.trim()}`); } catch { return null; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const organization = registrableDomain(host);
  return organization ? { url: `https://${url.host}/`, organization } : null;
}

/** The links of a page that stay on the registrable domain and whose path matches, each once, in link order. */
function ownLinks(html: string, pageUrl: string, organization: string, pathPattern: RegExp): string[] {
  const markup = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const seen = new Set<string>([pageUrl]);
  const links: string[] = [];
  for (const match of markup.matchAll(HREF)) {
    let url: URL;
    try { url = new URL(decoded(match[1] ?? match[2] ?? match[3] ?? "").trim(), pageUrl); } catch { continue; }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    if (registrableDomain(url.hostname) !== organization) continue;
    url.hash = "";
    if (!pathPattern.test(url.pathname) || seen.has(url.href)) continue;
    seen.add(url.href);
    links.push(url.href);
  }
  return links;
}

type FetchText = typeof fetchPinnedPublicText;
const ok = (status: number) => status >= 200 && status < 300;

/**
 * The home page of `website`, then up to `maxPages - 1` pages of the same registrable domain that the home page links to
 * and whose path matches `pathPattern`, in link order. `text` is each page's `pageText`; the pages together hold at most
 * `maxChars` characters.
 */
export async function readOwnSitePages(website: unknown, opts: { maxPages: number; pathPattern: RegExp; maxChars: number },
  deps: { fetchText?: FetchText } = {}): Promise<{ ok: true; pages: OwnSitePage[] } | { ok: false; reason: OwnSiteFailure }> {
  const home = homeOf(website);
  if (!home) return { ok: false, reason: "no_website" };
  const fetchText = deps.fetchText ?? fetchPinnedPublicText;
  let first: Awaited<ReturnType<FetchText>>;
  try { first = await fetchText(home.url, { ...FETCH_OPTIONS }); } catch { return { ok: false, reason: "fetch_failed" }; }
  // Still the company's own after its redirects, checked before the status, as the company check does.
  if (registrableDomain(websiteHost(first.finalUrl)) !== home.organization) return { ok: false, reason: "not_own_site" };
  if (!ok(first.status)) return { ok: false, reason: "fetch_failed" };
  const read: OwnSitePage[] = [{ url: first.finalUrl, text: pageText(first.text) }];
  for (const link of ownLinks(first.text, first.finalUrl, home.organization, opts.pathPattern).slice(0, Math.max(0, opts.maxPages - 1))) {
    try {
      const page = await fetchText(link, { ...FETCH_OPTIONS });
      if (registrableDomain(websiteHost(page.finalUrl)) !== home.organization || !ok(page.status)) continue;
      read.push({ url: page.finalUrl, text: pageText(page.text) });
    } catch { /* a further page that cannot be read is skipped */ }
  }
  // The pages together, cut at `maxChars`.
  let left = Math.max(0, opts.maxChars);
  const pages: OwnSitePage[] = [];
  for (const page of read) {
    if (left <= 0) break;
    const text = page.text.slice(0, left);
    left -= text.length;
    pages.push({ url: page.url, text });
  }
  return { ok: true, pages };
}
