// @vitest-environment node
import express from "express";
import fs from "fs/promises";
import http from "http";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import zlib from "zlib";

import { ROUTE_PRELOADS_FILE } from "../../client/src/app/routeMatch";
import { serveStatic } from "../vite";

const tmpRoots: string[] = [];
const servers: http.Server[] = [];

async function createStaticServer(routePatterns?: string[] | null) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "blueprint-static-"));
  tmpRoots.push(root);

  await fs.mkdir(path.join(root, "pricing"), { recursive: true });
  await fs.mkdir(path.join(root, "assets"), { recursive: true });
  await fs.mkdir(path.join(root, "brand"), { recursive: true });
  await fs.writeFile(path.join(root, "index.html"), "home shell", "utf8");
  await fs.writeFile(path.join(root, "assets", "index-abc123.js"), "export {};", "utf8");
  await fs.writeFile(path.join(root, "assets", "dm-sans-latin-wght-normal-Xz1IZZA0.woff2"), "wOF2", "utf8");
  await fs.writeFile(path.join(root, "brand", "mark.svg"), "<svg/>", "utf8");
  await fs.writeFile(path.join(root, "favicon.ico"), "ICO", "utf8");
  await fs.writeFile(path.join(root, "version.json"), '{"git_sha":"x"}', "utf8");
  await fs.writeFile(
    path.join(root, "pricing", "index.html"),
    "pricing shell",
    "utf8",
  );

  const app = express();
  serveStatic(app, root, { routePatterns: routePatterns === undefined ? null : routePatterns, routePreloads: null });

  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Static test server did not bind to a TCP address.");
  }

  return `http://127.0.0.1:${address.port}`;
}

const SHELL = [
  "<!doctype html>",
  "<html lang=\"en\">",
  "  <head>",
  "    <script type=\"module\" crossorigin src=\"/assets/index-abc123.js\"></script>",
  "    <link rel=\"modulepreload\" crossorigin href=\"/assets/vendor-react-abc123.js\">",
  "    <link rel=\"stylesheet\" crossorigin href=\"/assets/index-abc123.css\">",
  "  <title>Fullshift</title>",
  "</head>",
  "  <body><div id=\"root\"></div></body>",
  "</html>",
  "",
].join("\n");

// What the build lists for a signed-in page (`scripts/prerender.tsx`): the Firebase client's chunks, the page's own
// chunk and imports, then its stylesheets in the order its code adds them. Only signed-in pages are listed.
const APP_SCRIPTS = [
  '<link rel="modulepreload" crossorigin href="/assets/firebase-abc123.js">',
  '<link rel="modulepreload" crossorigin href="/assets/vendor-firebase-auth-abc123.js">',
  '<link rel="modulepreload" crossorigin href="/assets/Overview-abc123.js">',
  '<link rel="modulepreload" crossorigin href="/assets/AppShell-abc123.js">',
];
const APP_STYLESHEETS = [
  '<link rel="stylesheet" crossorigin href="/assets/styles-workspace-abc123.css">',
  '<link rel="stylesheet" crossorigin href="/assets/styles-app-shell-abc123.css">',
  '<link rel="stylesheet" crossorigin href="/assets/styles-company-home-abc123.css">',
];
const APP_TAGS = [...APP_SCRIPTS, ...APP_STYLESHEETS];
const SETTINGS_TAGS = [
  '<link rel="modulepreload" crossorigin href="/assets/firebase-abc123.js">',
  '<link rel="modulepreload" crossorigin href="/assets/Settings-abc123.js">',
];

/**
 * A build laid out as the real one is: `public` served, with the files the
 * shell preloads name (`built`), and the route patterns and the shell preloads
 * written beside it. `beside`: other files left next to `public`.
 */
async function createBuiltServer(files: {
  patterns?: string[];
  preloads?: unknown | string;
  built?: string[];
  beside?: Record<string, string>;
} = {}) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "blueprint-static-build-"));
  tmpRoots.push(base);
  const root = path.join(base, "public");
  await fs.mkdir(path.join(root, "pricing"), { recursive: true });
  await fs.mkdir(path.join(root, "assets"), { recursive: true });
  await fs.writeFile(path.join(root, "index.html"), "home page", "utf8");
  await fs.writeFile(path.join(root, "app-shell.html"), SHELL, "utf8");
  await fs.writeFile(path.join(root, "pricing", "index.html"), "pricing page", "utf8");
  const built = files.built ?? [...APP_TAGS, ...SETTINGS_TAGS].map((tag) => tag.match(/href="\/(assets\/[^"]+)"/)![1]);
  for (const file of built) await fs.writeFile(path.join(root, file), "/* built */", "utf8");
  if (files.patterns) {
    await fs.writeFile(path.join(base, "app-route-patterns.json"), JSON.stringify({ patterns: files.patterns }), "utf8");
  }
  if (files.preloads !== undefined) {
    const body = typeof files.preloads === "string" ? files.preloads : JSON.stringify({ preloads: files.preloads });
    await fs.writeFile(path.join(base, ROUTE_PRELOADS_FILE), body, "utf8");
  }
  for (const [name, body] of Object.entries(files.beside ?? {})) await fs.writeFile(path.join(base, name), body, "utf8");

  const app = express();
  serveStatic(app, root);
  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Static test server did not bind to a TCP address.");
  }
  return `http://127.0.0.1:${address.port}`;
}

const SCRIPT = `export const rows = [${Array.from({ length: 200 }, (_, index) => `"row ${index}"`).join(", ")}];\n`;
const STYLES = `${Array.from({ length: 100 }, (_, index) => `.row-${index}{margin:${index}px;color:#333}`).join("\n")}\n`;
const brotli = (text: string) => zlib.brotliCompressSync(Buffer.from(text), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } });

/**
 * A build with the brotli copies `scripts/compress-assets.mjs` writes: a script and a stylesheet with one, a script
 * without (brotli did not shrink it), and a script with a copy beside `public`, outside what is served.
 */
async function createBrotliServer() {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "blueprint-static-br-"));
  tmpRoots.push(base);
  const root = path.join(base, "public");
  await fs.mkdir(path.join(root, "assets"), { recursive: true });
  await fs.writeFile(path.join(root, "index.html"), "home shell", "utf8");
  await fs.writeFile(path.join(root, "assets", "index-abc123.js"), SCRIPT, "utf8");
  await fs.writeFile(path.join(root, "assets", "index-abc123.js.br"), brotli(SCRIPT));
  await fs.writeFile(path.join(root, "assets", "index-abc123.css"), STYLES, "utf8");
  await fs.writeFile(path.join(root, "assets", "index-abc123.css.br"), brotli(STYLES));
  await fs.writeFile(path.join(root, "assets", "tiny-abc123.js"), "export {};", "utf8");
  await fs.writeFile(path.join(base, "secret.js"), "secret", "utf8");
  await fs.writeFile(path.join(base, "secret.js.br"), brotli("secret"));

  const app = express();
  serveStatic(app, root, { routePatterns: ["/"], routePreloads: null });
  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Static test server did not bind to a TCP address.");
  }
  return { port: address.port, root };
}

/** One request with the path sent as written (fetch would resolve `..`) and the body as it came, still encoded. */
function rawRequest(port: number, pathname: string, headers: Record<string, string> = {}, method = "GET") {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const request = http.request({ host: "127.0.0.1", port, path: pathname, method, headers }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) }));
      response.on("error", reject);
    });
    request.on("error", reject);
    request.end();
  });
}

const BR = { "accept-encoding": "gzip, deflate, br" };

const stamped = (html: string) => html.replace("<html lang=\"en\">", "<html lang=\"en\" data-surface=\"light\">");

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );

  await Promise.all(
    tmpRoots.splice(0).map((root) =>
      fs.rm(root, { recursive: true, force: true }),
    ),
  );
});

describe("serveStatic", () => {
  it("serves route-specific prerendered HTML for extensionless routes", async () => {
    const baseUrl = await createStaticServer();

    const response = await fetch(`${baseUrl}/pricing`);

    await expect(response.text()).resolves.toBe("pricing shell");
    expect(response.status).toBe(200);
  });

  it("handles HEAD requests for extensionless prerendered routes", async () => {
    const baseUrl = await createStaticServer();

    const response = await fetch(`${baseUrl}/pricing`, { method: "HEAD" });

    expect(response.status).toBe(200);
  });

  it("answers a path no client route renders with a real 404, still booting the app", async () => {
    const baseUrl = await createStaticServer(["/", "/pricing", "/sites/:slug"]);

    const missing = await fetch(`${baseUrl}/no-such-page`);
    expect(missing.status).toBe(404);
    await expect(missing.text()).resolves.toBe("home shell");

    expect((await fetch(`${baseUrl}/sites/any-site`)).status).toBe(200);
    expect((await fetch(`${baseUrl}/Pricing/`)).status).toBe(200);
    expect((await fetch(`${baseUrl}/sites/a/b`)).status).toBe(404);
  });

  it("does not answer a missing file with the HTML shell", async () => {
    const baseUrl = await createStaticServer(["/"]);

    const response = await fetch(`${baseUrl}/assets/gone-abc123.js`);
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type") ?? "").not.toMatch(/html/);
  });

  it("keeps serving 200 when the build did not write route patterns", async () => {
    const baseUrl = await createStaticServer(null);

    expect((await fetch(`${baseUrl}/no-such-page`)).status).toBe(200);
  });

  it("names a signed-in page's own files and the Firebase client in its shell: scripts after the template's, stylesheets after the site's", async () => {
    const baseUrl = await createBuiltServer({
      patterns: ["/", "/pricing", "/capture-upload/:token", "/settings", "/app"],
      preloads: { "/settings": SETTINGS_TAGS, "/app": APP_TAGS },
    });

    const app = await fetch(`${baseUrl}/app`);
    expect(app.status).toBe(200);
    expect(app.headers.get("cache-control")).toBe("no-cache");
    const appHtml = await app.text();
    // The page's stylesheets after the site's, in its code's order, so they win ties as after a client navigation.
    expect(appHtml).toBe(stamped(SHELL
      .replace(
        '<link rel="modulepreload" crossorigin href="/assets/vendor-react-abc123.js">\n',
        `<link rel="modulepreload" crossorigin href="/assets/vendor-react-abc123.js">\n${APP_SCRIPTS.map((tag) => `    ${tag}\n`).join("")}`,
      )
      .replace(
        '<link rel="stylesheet" crossorigin href="/assets/index-abc123.css">\n',
        `<link rel="stylesheet" crossorigin href="/assets/index-abc123.css">\n${APP_STYLESHEETS.map((tag) => `    ${tag}\n`).join("")}`,
      )));
    // The same document again, from the cache, and at the address with a trailing slash.
    expect(await (await fetch(`${baseUrl}/app/`)).text()).toBe(appHtml);
    expect(await (await fetch(`${baseUrl}/app`)).text()).toBe(appHtml);
    const head = await fetch(`${baseUrl}/app`, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.headers.get("cache-control")).toBe("no-cache");

    const settingsHtml = await (await fetch(`${baseUrl}/settings`)).text();
    for (const tag of SETTINGS_TAGS) expect(settingsHtml.split(tag)).toHaveLength(2);
    expect(settingsHtml).not.toContain("Overview");
  });

  // The site's job page paints its "checking" line before any sign-in: named up front, its chunk took the link from
  // React and that line came later (measured 1216 -> 1920 ms on a phone). The build lists only signed-in pages.
  it("serves the site's job page, a public page and an unlisted signed-in page the plain shell, and a prerendered page as it is", async () => {
    const baseUrl = await createBuiltServer({
      patterns: ["/", "/pricing", "/companies/:slug", "/capture-upload/:token", "/settings", "/app"],
      preloads: { "/app": APP_TAGS },
    });

    const jobPage = await fetch(`${baseUrl}/capture-upload/some-token`);
    expect(jobPage.status).toBe(200);
    expect(jobPage.headers.get("cache-control")).toBe("no-cache");
    await expect(jobPage.text()).resolves.toBe(stamped(SHELL));
    await expect((await fetch(`${baseUrl}/companies/acme-robotics`)).text()).resolves.toBe(stamped(SHELL));
    await expect((await fetch(`${baseUrl}/settings`)).text()).resolves.toBe(stamped(SHELL));
    await expect((await fetch(`${baseUrl}/pricing`)).text()).resolves.toBe("pricing page");
    await expect((await fetch(`${baseUrl}/`)).text()).resolves.toBe("home page");
    // Not /app: one segment more, a path no route renders.
    const deeper = await fetch(`${baseUrl}/app/more`);
    expect(deeper.status).toBe(404);
    await expect(deeper.text()).resolves.toBe(stamped(SHELL));
  });

  it("keeps the real 404 and its plain shell beside the listed pages", async () => {
    const baseUrl = await createBuiltServer({
      patterns: ["/", "/app"],
      preloads: { "/app": APP_TAGS },
    });

    const missing = await fetch(`${baseUrl}/no-such-page`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-cache");
    await expect(missing.text()).resolves.toBe(stamped(SHELL));
    const missingFile = await fetch(`${baseUrl}/assets/gone-abc123.js`);
    expect(missingFile.status).toBe(404);
    expect(missingFile.headers.get("cache-control")).toBe("no-store");
  });

  it("serves the shell as before when the build wrote no preloads, or an unreadable file", async () => {
    for (const preloads of [undefined, "not json", JSON.stringify({ preloads: { "/app": "one" } })]) {
      const baseUrl = await createBuiltServer({ patterns: ["/", "/app"], preloads });
      const response = await fetch(`${baseUrl}/app`);
      expect(response.status).toBe(200);
      await expect(response.text()).resolves.toBe(stamped(SHELL));
    }
  });

  // Builds made while the earlier version (every shell-served page, the site's job page too) was in left its table,
  // `app-route-preloads.json`, in `dist`, and copies of those builds keep it.
  it("serves the shell as before beside a table from another build: the earlier file, or one naming files this build lacks", async () => {
    const earlier = await createBuiltServer({
      patterns: ["/", "/capture-upload/:token", "/app"],
      beside: {
        "app-route-preloads.json": JSON.stringify({ preloads: {
          "/capture-upload/:token": ['<link rel="modulepreload" crossorigin href="/assets/SelfCaptureUpload-abc123.js">'],
          "/app": APP_TAGS,
        } }),
      },
    });
    await expect((await fetch(`${earlier}/capture-upload/some-token`)).text()).resolves.toBe(stamped(SHELL));
    await expect((await fetch(`${earlier}/app`)).text()).resolves.toBe(stamped(SHELL));

    const otherBuild = await createBuiltServer({
      patterns: ["/", "/app"],
      preloads: { "/app": APP_TAGS },
      built: APP_TAGS.slice(1).map((tag) => tag.match(/href="\/(assets\/[^"]+)"/)![1]),
    });
    const response = await fetch(`${otherBuild}/app`);
    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe(stamped(SHELL));
  });

  it("follows the route table's order: a path an earlier route renders gets no listed files", async () => {
    const baseUrl = await createBuiltServer({
      patterns: ["/", "/settings/deployment-offer", "/settings/:section"],
      preloads: { "/settings/:section": SETTINGS_TAGS },
    });

    await expect((await fetch(`${baseUrl}/settings/deployment-offer`)).text()).resolves.toBe(stamped(SHELL));
    await expect((await fetch(`${baseUrl}/settings/alerts`)).text()).resolves.toContain(SETTINGS_TAGS[1]);
  });

  it("keeps hashed build files for a year and revalidates every page and version.json", async () => {
    const baseUrl = await createStaticServer(["/", "/pricing", "/sites/:slug"]);

    const asset = await fetch(`${baseUrl}/assets/index-abc123.js`);
    expect(asset.status).toBe(200);
    expect(asset.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");

    // The self-hosted web fonts are hashed under /assets/, so they cache for a year too.
    const font = await fetch(`${baseUrl}/assets/dm-sans-latin-wght-normal-Xz1IZZA0.woff2`);
    expect(font.status).toBe(200);
    expect(font.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");

    for (const page of ["/", "/pricing", "/sites/any-site", "/no-such-page"]) {
      expect((await fetch(`${baseUrl}${page}`)).headers.get("cache-control"), page).toBe("no-cache");
    }
    expect((await fetch(`${baseUrl}/version.json`)).headers.get("cache-control")).toBe("no-cache");
    expect((await fetch(`${baseUrl}/brand/mark.svg`)).headers.get("cache-control")).toBe("public, max-age=3600");
    // An icon linked with its content version: the query names no other file and keeps the hour.
    const icon = await fetch(`${baseUrl}/favicon.ico?v=80e81ceb`);
    expect(icon.status).toBe(200);
    expect(icon.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(Buffer.from(await icon.arrayBuffer()).toString("utf8")).toBe("ICO");
    // A chunk this instance lacks may exist on the next one mid-deploy.
    expect((await fetch(`${baseUrl}/assets/gone-abc123.js`)).headers.get("cache-control")).toBe("no-store");
  });
});

// Cloudflare asks the origin for brotli and passes an origin's brotli on as it is, so the build's quality-11 copies
// reach a visitor some 15% smaller than the edge's own on-the-fly brotli.
describe("serveStatic: hashed scripts and stylesheets as their brotli copies", () => {
  it("sends a client that takes brotli the copy, with the file's own type, a year's cache and its own ETag", async () => {
    const { port } = await createBrotliServer();

    for (const [file, text] of [["index-abc123.js", SCRIPT], ["index-abc123.css", STYLES]] as const) {
      const response = await rawRequest(port, `/assets/${file}`, BR);
      expect(response.status, file).toBe(200);
      expect(response.headers["content-encoding"], file).toBe("br");
      expect(response.headers.vary, file).toMatch(/accept-encoding/i);
      expect(response.headers["cache-control"], file).toBe("public, max-age=31536000, immutable");
      expect(response.body.length, file).toBeLessThan(Buffer.byteLength(text));
      expect(response.headers["content-length"], file).toBe(String(response.body.length));
      expect(response.headers.etag, file).toMatch(/^"[\w-]+"$/);
      expect(zlib.brotliDecompressSync(response.body).toString("utf8"), file).toBe(text);

      // The same type express.static sends the file with to a client without brotli.
      const identity = await rawRequest(port, `/assets/${file}`, { "accept-encoding": "gzip" });
      expect(identity.status, file).toBe(200);
      expect(identity.headers["content-encoding"], file).toBeUndefined();
      expect(identity.body.toString("utf8"), file).toBe(text);
      expect(response.headers["content-type"], file).toBe(identity.headers["content-type"]);
      expect(identity.headers.etag, file).not.toBe(response.headers.etag);
    }
    expect((await rawRequest(port, "/assets/index-abc123.js", BR)).headers["content-type"]).toMatch(/javascript/);
    expect((await rawRequest(port, "/assets/index-abc123.css", BR)).headers["content-type"]).toMatch(/^text\/css/);
  });

  it("sends the file as it is, still varying by Accept-Encoding, to a client that does not take brotli", async () => {
    const { port } = await createBrotliServer();

    for (const headers of [{}, { "accept-encoding": "gzip, deflate" }, { "accept-encoding": "br;q=0, gzip" }, { "accept-encoding": "identity" }]) {
      const response = await rawRequest(port, "/assets/index-abc123.js", headers);
      const label = JSON.stringify(headers);
      expect(response.status, label).toBe(200);
      expect(response.headers["content-encoding"], label).toBeUndefined();
      expect(response.headers.vary, label).toMatch(/accept-encoding/i);
      expect(response.headers["cache-control"], label).toBe("public, max-age=31536000, immutable");
      expect(response.body.toString("utf8"), label).toBe(SCRIPT);
    }
  });

  it("sends a file with no copy as it is, and remembers that it has none", async () => {
    const { port, root } = await createBrotliServer();

    const response = await rawRequest(port, "/assets/tiny-abc123.js", BR);
    expect(response.status).toBe(200);
    expect(response.headers["content-encoding"]).toBeUndefined();
    expect(response.headers.vary ?? "").not.toMatch(/accept-encoding/i);
    expect(response.body.toString("utf8")).toBe("export {};");

    // Looked for once: a copy written later is not read by this process.
    await fs.writeFile(path.join(root, "assets", "tiny-abc123.js.br"), brotli("export {};"));
    expect((await rawRequest(port, "/assets/tiny-abc123.js", BR)).headers["content-encoding"]).toBeUndefined();
  });

  it("keeps a copy in memory once read", async () => {
    const { port, root } = await createBrotliServer();

    const first = await rawRequest(port, "/assets/index-abc123.js", BR);
    await fs.rm(path.join(root, "assets", "index-abc123.js.br"));
    const second = await rawRequest(port, "/assets/index-abc123.js", BR);
    expect(second.headers["content-encoding"]).toBe("br");
    expect(second.body.equals(first.body)).toBe(true);
  });

  it("answers HEAD with the copy's headers and no body", async () => {
    const { port } = await createBrotliServer();

    const get = await rawRequest(port, "/assets/index-abc123.js", BR);
    const head = await rawRequest(port, "/assets/index-abc123.js", BR, "HEAD");
    expect(head.status).toBe(200);
    expect(head.body.length).toBe(0);
    for (const header of ["content-encoding", "content-type", "content-length", "etag", "cache-control", "vary"]) {
      expect(head.headers[header], header).toBe(get.headers[header]);
    }
  });

  it("answers a matching If-None-Match with 304, and a Range with the whole copy", async () => {
    const { port } = await createBrotliServer();

    const { headers, body } = await rawRequest(port, "/assets/index-abc123.js", BR);
    const etag = headers.etag!;
    for (const ifNoneMatch of [etag, `W/${etag}`, `"other", ${etag}`]) {
      const notModified = await rawRequest(port, "/assets/index-abc123.js", { ...BR, "if-none-match": ifNoneMatch });
      expect(notModified.status, ifNoneMatch).toBe(304);
      expect(notModified.body.length, ifNoneMatch).toBe(0);
      expect(notModified.headers.etag, ifNoneMatch).toBe(etag);
      expect(notModified.headers["cache-control"], ifNoneMatch).toBe("public, max-age=31536000, immutable");
    }
    const changed = await rawRequest(port, "/assets/index-abc123.js", { ...BR, "if-none-match": '"other"' });
    expect(changed.status).toBe(200);
    expect(changed.body.equals(body)).toBe(true);

    const ranged = await rawRequest(port, "/assets/index-abc123.js", { ...BR, range: "bytes=0-9" });
    expect(ranged.status).toBe(200);
    expect(ranged.headers["content-range"]).toBeUndefined();
    expect(ranged.body.equals(body)).toBe(true);
  });

  it("does not serve the copies at an address of their own", async () => {
    const { port } = await createBrotliServer();

    for (const file of [
      "/assets/index-abc123.js.br",
      "/assets/index-abc123.css.br",
      "/assets/index-abc123.js.BR",
      "/assets/index-abc123.js%2Ebr",
      "/%61ssets/index-abc123.js.br",
      "//assets/index-abc123.js.br",
    ]) {
      for (const headers of [BR, {}]) {
        const response = await rawRequest(port, file, headers);
        expect(response.status, file).toBe(404);
        expect(response.headers["cache-control"], file).toBe("no-store");
        expect(response.headers["content-encoding"], file).toBeUndefined();
      }
    }
    // A missing file is still a 404, brotli or not.
    const missing = await rawRequest(port, "/assets/gone-abc123.js", BR);
    expect(missing.status).toBe(404);
    expect(missing.headers["cache-control"]).toBe("no-store");
  });

  it("reads nothing outside the served directory", async () => {
    const { port } = await createBrotliServer();

    for (const pathname of ["/assets/../../secret.js", "/assets/%2e%2e/%2e%2e/secret.js", "/assets/..%2f..%2fsecret.js", "/assets/./../../secret.js"]) {
      const response = await rawRequest(port, pathname, BR);
      expect(response.status, pathname).toBe(404);
      expect(response.headers["content-encoding"], pathname).toBeUndefined();
      expect(response.body.toString("utf8"), pathname).not.toContain("secret");
    }
  });
});

describe("an address with no page", () => {
  it("is not remembered, so made-up addresses cannot fill the memory", async () => {
    const base = await createStaticServer(["/", "/pricing", "/later"]);
    const root = tmpRoots.at(-1)!;
    expect(await (await fetch(`${base}/later`)).text()).not.toContain("later page");
    // Kept in memory once read; the miss above must not have been kept.
    await fs.mkdir(path.join(root, "later"));
    await fs.writeFile(path.join(root, "later", "index.html"), "later page", "utf8");
    expect(await (await fetch(`${base}/later`)).text()).toBe("later page");
    await fs.rm(path.join(root, "later"), { recursive: true });
    expect(await (await fetch(`${base}/later`)).text()).toBe("later page");
  });
});

it("selects the matching home HTML before the client loads, without exposing the templates", async () => {
  const site = await createBuiltServer({ patterns: ["/"], beside: {
    "home-pack.html": "packing", "home-pick.html": "picking", "home-palletize.html": "stacking",
  } });
  const base = "/?utm_source=ig&utm_medium=paid_social&utm_campaign=120252725030740564&utm_content=";
  for (const [id, text] of [["120252725164200564", "packing"], ["120252725030760564", "stacking"], ["6789123456&fs_example=pick", "picking"]]) {
    const response = await fetch(site + base + id);
    // Kept by no shared cache, checked again on each load, and not `no-store`, which stops Back bringing the page back.
    expect(response.headers.get("cache-control")).toBe("private, no-cache");
    expect(await response.text()).toBe(text);
  }
  for (const path of ["/", base + "6789123456", base + "6789123456&fs_example=../../private", "/?fs_example=pick"]) {
    expect(await (await fetch(site + path)).text()).toBe("home page");
  }
  expect((await fetch(site + "/home-pick.html")).status).toBe(404);
  const older = await createBuiltServer();
  expect(await (await fetch(older + base + "120252725164200564")).text()).toBe("home page");
});

// A browser with scripts off, or one that never ran the page's early guard, sends a page's form itself. It used to get a
// bare "Not Found". Nothing of what was sent goes into the address it is sent back to.
describe("a form posted to a built page's own address", () => {
  it("answers 303 back to the page, and 404 for every other write", async () => {
    const baseUrl = await createStaticServer(["/", "/pricing"]);
    const post = (address: string) => fetch(`${baseUrl}${address}`, {
      method: "POST", redirect: "manual", body: new URLSearchParams({ email: "dana@example.test" }),
    });

    const back = await post("/pricing?utm_source=mail");
    expect(back.status).toBe(303);
    expect(back.headers.get("location")).toBe("/pricing?utm_source=mail");
    expect((await post("/pricing/")).headers.get("location")).toBe("/pricing");
    for (const address of ["/api/anything", "/no-such-page", "/assets/index-abc123.js", "//evil.test/pricing"]) {
      expect((await post(address)).status).toBe(404);
    }
    expect((await fetch(`${baseUrl}/pricing`, { method: "PUT" })).status).toBe(404);
    // Sent raw: a browser reads "/\\evil.test" as another site's address.
    const raw = await new Promise<http.IncomingMessage>((resolve, reject) => {
      http.request(baseUrl, { method: "POST", path: "/\\evil.test/../pricing" }, resolve).on("error", reject).end();
    });
    raw.resume();
    expect([raw.statusCode, raw.headers.location]).toEqual([404, undefined]);
  });
});

describe("a deployment company's sign-up address", () => {
  it("gets the empty shell with the page's scripts, not the page built for sites", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "blueprint-invited-"));
    tmpRoots.push(root);
    const distPath = path.join(root, "public");
    await fs.mkdir(path.join(distPath, "signup", "business"), { recursive: true });
    await fs.writeFile(path.join(distPath, "index.html"), "home shell", "utf8");
    await fs.writeFile(path.join(distPath, "app-shell.html"), SHELL, "utf8");
    const own = '<link rel="modulepreload" crossorigin href="/assets/BusinessSignUpFlow-abc123.js">';
    await fs.writeFile(path.join(distPath, "signup", "business", "index.html"),
      `<head><link rel="modulepreload" crossorigin href="/assets/vendor-react-abc123.js">${own}</head>sites' page`, "utf8");
    const app = express();
    serveStatic(app, distPath, { routePatterns: null, routePreloads: null });
    const server = http.createServer(app);
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    for (const address of ["/signup/business?invitation=abc", "/signup?buyerType=robot-team", "/signup/business/?persona=robot_team",
      "/signup/robot-team", "/signup/robot-team?utm_source=mail"]) {
      const response = await fetch(`${baseUrl}${address}`);
      expect(response.headers.get("cache-control")).toBe("no-cache");
      const html = await response.text();
      expect(html, address).toContain('<div id="root"></div>');
      expect(html.split(own), address).toHaveLength(2);
      expect(html.split("vendor-react-abc123.js"), address).toHaveLength(2);
    }
    expect(await (await fetch(`${baseUrl}/signup/business/`)).text()).toContain("sites' page");
    expect(await (await fetch(`${baseUrl}/signup/business?buyerType=site_operator`)).text()).toContain("sites' page");
  });
});

it("serves the rules for fetching pages ahead as Chrome reads them, naming no page with anything private or withdrawable", async () => {
  const site = await createBuiltServer();
  const rules = await fs.readFile("client/public/speculation-rules.json", "utf8");
  await fs.writeFile(path.join(tmpRoots.at(-1)!, "public", "speculation-rules.json"), rules, "utf8");
  const response = await fetch(`${site}/speculation-rules.json`);
  expect(response.headers.get("content-type")).toBe("application/speculationrules+json");
  const parsed = JSON.parse(await response.text());
  expect(Object.keys(parsed)).toEqual(["prefetch"]);
  expect(parsed.prefetch[0].where.href_matches).toEqual(["/post", "/questions", "/companies", "/privacy", "/terms"]);
});
