// @vitest-environment node
import express from "express";
import fs from "fs/promises";
import http from "http";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";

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
  "  <title>Blueprint</title>",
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
    // A chunk this instance lacks may exist on the next one mid-deploy.
    expect((await fetch(`${baseUrl}/assets/gone-abc123.js`)).headers.get("cache-control")).toBe("no-store");
  });
});
