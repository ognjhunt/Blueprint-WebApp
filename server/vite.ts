import express, { type Express } from "express";
import { createHash } from "node:crypto";
import fs from "fs";
import path, { dirname } from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
import { type Server } from "http";
import viteConfig from "../vite.config";
import { landingExample } from "../client/src/lib/campaignTags";
import { isRobotTeamSignup } from "../client/src/lib/siteOnboarding";
import { stampCanvasSurface } from "../client/src/app/canvasSurface";
import { ROUTE_PATTERNS_FILE, ROUTE_PRELOADS_FILE, routePatternMatches } from "../client/src/app/routeMatch";
import { injectRoutePreloads } from "../client/src/app/routePreloads";
import { logger } from "./logger";
import { setShellProvider } from "./utils/publicShell";

export async function setupVite(app: Express, server: Server) {
  const vite = await createViteServer({
    ...viteConfig,
    configFile: false,
    server: {
      middlewareMode: true,
      // Middleware mode has no standalone Vite listener from which to infer a
      // browser port. Pin the client to the Express listener used by local and
      // CI Playwright runs so the injected HMR URL is never `:undefined`.
      hmr: {
        server,
        port: Number(process.env.PORT || 5000),
        clientPort: Number(process.env.PORT || 5000),
      },
    },
    appType: "custom",
  });

  app.use(vite.middlewares);
  // The pages the server renders itself (`routes/public-job-pages.ts`) start from the same document the app boots in.
  setShellProvider(async (pathname, url) => {
    const template = await fs.promises.readFile(path.resolve(__dirname, "..", "client", "index.html"), "utf-8");
    return stampCanvasSurface(await vite.transformIndexHtml(url, template), pathname);
  });
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;

    try {
      const clientTemplate = path.resolve(
        __dirname,
        "..",
        "client",
        "index.html"
      );

      // always reload the index.html file from disk incase it changes
      const template = await fs.promises.readFile(clientTemplate, "utf-8");
      const page = await vite.transformIndexHtml(url, template);
      res
        .status(200)
        .set({ "Content-Type": "text/html" })
        .end(stampCanvasSurface(page, url));
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

/**
 * The client's route patterns, written by the build next to `public`. Without
 * them every unknown path is served with 200, which is how this used to work.
 */
function loadRoutePatterns(distPath: string): string[] | null {
  const file = path.resolve(distPath, "..", ROUTE_PATTERNS_FILE);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { patterns?: unknown };
    if (Array.isArray(parsed.patterns) && parsed.patterns.every((item) => typeof item === "string")) {
      return parsed.patterns as string[];
    }
  } catch {
    // Missing or unreadable: fall through to the warning.
  }
  logger.warn({ file }, "Client route patterns not found; unknown paths will be served with status 200");
  return null;
}

/**
 * The tags naming the own files and the Firebase client of the signed-in pages
 * served the shell, by route pattern, written by the build next to `public`
 * (`scripts/prerender.tsx`). Missing or unreadable, the shell is served as it
 * is, as it was before; so it is when the table names a file this build does
 * not have (a table left beside another build): every such tag would cost the
 * page a request that fails.
 */
function loadRoutePreloads(distPath: string): Record<string, string[]> | null {
  const file = path.resolve(distPath, "..", ROUTE_PRELOADS_FILE);
  let entries: [string, unknown][];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { preloads?: unknown };
    const preloads = parsed.preloads;
    if (!preloads || typeof preloads !== "object" || Array.isArray(preloads)) return null;
    entries = Object.entries(preloads as Record<string, unknown>);
  } catch {
    return null;
  }
  if (!entries.every(([, tags]) => Array.isArray(tags) && tags.every((tag) => typeof tag === "string"))) return null;
  const builtFile = (tag: string) => {
    const href = tag.match(/\shref="\/(assets\/[^"]+)"/)?.[1];
    return Boolean(href) && fs.existsSync(path.join(distPath, href!));
  };
  if (!entries.every(([, tags]) => (tags as string[]).every(builtFile))) {
    logger.warn({ file }, "Signed-in page preloads name files this build does not have; the shell is served without them");
    return null;
  }
  return Object.fromEntries(entries) as Record<string, string[]>;
}

/**
 * How long a browser (and Render's edge) may keep each built file.
 *
 * - `/assets/*` is named by its content hash, so a changed file gets a new
 *   name: it is kept for a year and never revalidated. Before this every
 *   repeat visit asked again for each script and stylesheet (19 requests on
 *   the home page) just to hear "not modified".
 * - Images, icons and media in `public` keep their names across deploys, so
 *   they are kept for an hour only. The site icons are linked with a content
 *   version in a query (`/favicon.ico?v=...`, scripts/brand/render-assets.mjs),
 *   for browsers that keep icons by address; the rule reads the path only.
 * - Everything else (HTML, version.json, robots.txt, llms.txt) is always
 *   revalidated: `no-cache` still lets the browser keep it and get a cheap
 *   304. HTML names the hashed files, and the deploy workflow polls
 *   version.json until the new commit is live.
 */
export const IMMUTABLE_ASSET_CACHE_CONTROL = "public, max-age=31536000, immutable";
export const REVALIDATE_CACHE_CONTROL = "no-cache";
export const PUBLIC_MEDIA_CACHE_CONTROL = "public, max-age=3600";
/**
 * Which pages a browser may fetch as a person reaches their link (`Speculation-Rules`, set in `server/index.ts`):
 * prefetch only, so no script runs and no visit is counted. Only pages with nothing private in them and nothing that
 * must leave at once: not `/jobs`, whose HTML lists the open jobs, so a withdrawn one could show from the fetch.
 */
export const SPECULATION_RULES_PATH = "/speculation-rules.json";

const PUBLIC_MEDIA_EXTENSIONS = new Set([
  ".avif", ".gif", ".ico", ".jpeg", ".jpg", ".mp4", ".png", ".svg", ".webm", ".webp", ".woff2",
]);

export function cacheControlForStaticPath(urlPath: string): string {
  if (urlPath.startsWith("/assets/")) return IMMUTABLE_ASSET_CACHE_CONTROL;
  if (PUBLIC_MEDIA_EXTENSIONS.has(path.extname(urlPath).toLowerCase())) return PUBLIC_MEDIA_CACHE_CONTROL;
  return REVALIDATE_CACHE_CONTROL;
}

/** A URL path as express.static reads it, or as it came when its escapes are invalid (express.static refuses it). */
function decodedPath(urlPath: string) {
  try {
    return decodeURIComponent(urlPath);
  } catch {
    return urlPath;
  }
}

export function serveStatic(
  app: Express,
  distPathOverride?: string,
  options: { routePatterns?: string[] | null; routePreloads?: Record<string, string[]> | null } = {},
) {
  const distPath =
    distPathOverride ?? path.resolve(__dirname, "..", "dist", "public");
  const indexPath = path.resolve(distPath, "index.html");
  const htmlCache = new Map<string, string>();

  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }

  // Only files that exist are kept: the path comes from the visitor's address, so remembering a miss would let made-up
  // addresses grow the map without end.
  const readCachedHtml = (filePath: string) => {
    const cached = htmlCache.get(filePath);
    if (cached !== undefined) return cached;
    try {
      const html = fs.readFileSync(filePath, "utf8");
      htmlCache.set(filePath, html);
      return html;
    } catch {
      return null;
    }
  };

  const indexHtml = readCachedHtml(indexPath);
  if (!indexHtml) {
    throw new Error(`Could not read the built client index: ${indexPath}`);
  }

  // Minimal SPA boot shell (empty root, no homepage markup/images).
  // Used as the catch-all fallback for client-rendered routes that have no dedicated
  // prerendered document, so they parse a ~3KB shell instead of the ~39KB homepage.
  const shellHtml = readCachedHtml(path.resolve(distPath, "app-shell.html")) ?? indexHtml;

  // A hashed script or stylesheet goes to a client that takes brotli as the
  // build's own brotli copy (`scripts/compress-assets.mjs`, quality 11), held
  // in memory. Cloudflare asks for brotli and passes an origin's brotli on as
  // it is, so a visitor gets these, some 15% smaller than the edge's own; and
  // each file is read once, not stat'd, opened and read on every request.
  // Anything else, and a client without brotli, gets express.static as before.
  type BrotliCopy = { body: Buffer; etag: string; type: string };
  const brotliCopies = new Map<string, BrotliCopy | null>();
  const brotliCopy = (urlPath: string) => {
    if (brotliCopies.has(urlPath)) return brotliCopies.get(urlPath) ?? null;
    // Only the plain addresses the build writes: an escaped, `..` or `.` path
    // is left to express.static, so nothing outside `distPath` is read here
    // and one file has one entry.
    if (/[%\\]/.test(urlPath) || path.posix.normalize(urlPath) !== urlPath) return null;
    const file = path.resolve(distPath, `.${urlPath}`);
    if (path.relative(distPath, file).startsWith("..")) return null;
    // A made-up address is never remembered, so it cannot grow the map; a
    // built file without a copy (brotli did not shrink it) is, so it is not
    // looked for again.
    if (!fs.existsSync(file)) return null;
    let copy: BrotliCopy | null = null;
    try {
      const body = fs.readFileSync(`${file}.br`);
      // The type as express.static (send) writes it, so both encodings carry the same one.
      const type = express.static.mime.lookup(file);
      const charset = express.static.mime.charsets.lookup(type, "");
      copy = {
        body,
        etag: `"${createHash("sha256").update(body).digest("base64url").slice(0, 27)}"`,
        type: charset ? `${type}; charset=${charset}` : type,
      };
    } catch {
      // No copy: express.static sends the file.
    }
    brotliCopies.set(urlPath, copy);
    return copy;
  };

  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    // The copies are not a second address for the files, however the address
    // is spelled: read as express.static reads it, escapes and all.
    if (/\.br$/i.test(decodedPath(req.path))) {
      res.set("Cache-Control", "no-store").sendStatus(404);
      return;
    }
    const copy = /^\/assets\/.+\.(?:js|css)$/.test(req.path) ? brotliCopy(req.path) : null;
    if (!copy) return next();
    // Both encodings share the address, so no cache may hand one to a client that asked for the other.
    res.vary("Accept-Encoding");
    if (!req.acceptsEncodings("br")) return next();
    res.set({ "Cache-Control": cacheControlForStaticPath(req.path), ETag: copy.etag });
    if (req.fresh) {
      res.status(304).end();
      return;
    }
    // The whole file, whatever `Range` asks: a range of the copy's bytes is no range of the file.
    res.set({ "Content-Type": copy.type, "Content-Encoding": "br", "Content-Length": String(copy.body.length) });
    res.status(200).end(req.method === "HEAD" ? undefined : copy.body);
  });

  // Before express.static serves the ordinary index, send the matching first
  // frame. An older build without these optional files still works client-side.
  app.get("/", (req, res, next) => {
    const query = req.url.indexOf("?");
    if (query < 0) return next();
    const example = landingExample(req.url.slice(query));
    if (!example || example === "generic") return next();
    const html = readCachedHtml(path.resolve(distPath, "..", `home-${example}.html`));
    if (!html) return next();
    // Not `no-store`: the browser would then load the landing again on Back instead of showing it as it was left.
    res.type("html").set("Cache-Control", "private, no-cache").send(html);
  });

  // A deployment company's sign-up (its invitation, the robot-team persona, or the address that leads to it) is another
  // page than the one built there, which is the sites'. It gets the empty shell, naming the built page's own scripts, so
  // it never sees the sites' page first.
  let invitedShell: string | undefined;
  app.get(["/signup", "/signup/business", "/signup/robot-team"], (req, res, next) => {
    const query = req.url.indexOf("?");
    if (!/robot-team/i.test(req.path) && (query < 0 || !isRobotTeamSignup(req.url.slice(query)))) return next();
    if (invitedShell === undefined) {
      const built = readCachedHtml(path.resolve(distPath, "signup", "business", "index.html")) ?? "";
      const own = (built.match(/<link rel="modulepreload"[^>]*>/g) ?? []).filter((tag) => !shellHtml.includes(tag));
      invitedShell = stampCanvasSurface(injectRoutePreloads(shellHtml, own), "/signup/business");
    }
    res.type("html").set("Cache-Control", REVALIDATE_CACHE_CONTROL).send(invitedShell);
  });

  app.use(
    express.static(distPath, {
      redirect: false,
      setHeaders: (res, filePath) => {
        const urlPath = `/${path.relative(distPath, filePath).split(path.sep).join("/")}`;
        res.setHeader("Cache-Control", cacheControlForStaticPath(urlPath));
        // Chrome ignores a rules file sent as plain JSON.
        if (urlPath === SPECULATION_RULES_PATH) res.setHeader("Content-Type", "application/speculationrules+json");
      },
    }),
  );

  setShellProvider(async (pathname) => {
    const cleaned = pathname.replace(/\/+$/, "") || "/";
    const candidate = path.resolve(distPath, cleaned === "/" ? "index.html" : path.join(cleaned.slice(1), "index.html"));
    const within = !path.relative(distPath, candidate).startsWith("..");
    return (within ? readCachedHtml(candidate) : null) ?? stampCanvasSurface(shellHtml, pathname);
  });

  const routePatterns = options.routePatterns !== undefined ? options.routePatterns : loadRoutePatterns(distPath);
  // Case-insensitive so a path the router might still render is never
  // reported missing; the error only ever goes toward serving 200.
  const knownRoute = (pathname: string) =>
    !routePatterns ||
    routePatterns.some((pattern) => routePatternMatches(pattern.toLowerCase(), pathname.toLowerCase()));

  const routePreloads = options.routePreloads !== undefined ? options.routePreloads : loadRoutePreloads(distPath);
  const preloadedShells = new Map<string, string>();
  // The shell for a path, naming the page's own files and the Firebase client
  // when the route the client renders there (the first match, as the router
  // picks it) has them listed: only the signed-in pages, which draw nothing but
  // a loading frame until the sign-in is in. Any other path gets the shell as
  // it is.
  const shellForPath = (pathname: string) => {
    if (!routePreloads) return shellHtml;
    const pattern = (routePatterns ?? Object.keys(routePreloads)).find((candidate) => routePatternMatches(candidate, pathname));
    const tags = pattern ? routePreloads[pattern] : undefined;
    if (!pattern || !tags?.length) return shellHtml;
    let html = preloadedShells.get(pattern);
    if (html === undefined) {
      html = injectRoutePreloads(shellHtml, tags);
      preloadedShells.set(pattern, html);
    }
    return html;
  };

  /** The built page at this address, if the build prerendered one. */
  const prerenderedPage = (urlPath: string) => {
    if (path.extname(urlPath) !== "") return null;
    const cleanedPath = urlPath.replace(/\/+$/, "") || "/";
    const candidateHtmlPath =
      cleanedPath === "/"
        ? indexPath
        : path.resolve(distPath, cleanedPath.slice(1), "index.html");

    const relativeToDist = path.relative(distPath, candidateHtmlPath);
    const isWithinDist =
      relativeToDist === "index.html" ||
      (!relativeToDist.startsWith("..") && !path.isAbsolute(relativeToDist));

    const html = isWithinDist ? readCachedHtml(candidateHtmlPath) : null;
    return html ? { html, path: cleanedPath } : null;
  };

  // fall through to route-specific HTML first, then the SPA shell.
  app.use((req, res) => {
    const page = prerenderedPage(req.path);
    if (req.method !== "GET" && req.method !== "HEAD") {
      // A page's form sent by the browser itself (no scripts): back to the page, with nothing of what was sent. Not to a
      // path with a backslash, which a browser reads as another site's address.
      if (req.method === "POST" && page && !page.path.includes("\\")) {
        const query = req.originalUrl.indexOf("?");
        res.redirect(303, `${page.path}${query < 0 ? "" : req.originalUrl.slice(query)}`);
        return;
      }
      res.sendStatus(404);
      return;
    }

    if (page) {
      res.status(200).type("html").set("Cache-Control", REVALIDATE_CACHE_CONTROL).send(page.html);
      return;
    }
    const hasExtension = path.extname(req.path) !== "";

    const known = knownRoute(req.path);
    if (hasExtension && !known) {
      // A missing file (an old chunk, a mistyped icon) is not a page. Never
      // kept: mid-deploy, a chunk this instance lacks is on the next one.
      res.set("Cache-Control", "no-store").sendStatus(404);
      return;
    }

    // The shell still boots the app, which renders the not-found page; only
    // the status changes, so crawlers and link checkers see a real 404.
    res
      .status(known ? 200 : 404)
      .type("html")
      .set("Cache-Control", REVALIDATE_CACHE_CONTROL)
      .send(stampCanvasSurface(known ? shellForPath(req.path) : shellHtml, req.path));
  });
}
