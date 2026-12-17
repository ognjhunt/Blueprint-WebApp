import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import zlib from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { BRAND } from "../src/data/brand";

function currentSitemapDate() {
  const sourceDateEpoch = process.env.SOURCE_DATE_EPOCH;
  if (sourceDateEpoch && Number.isFinite(Number(sourceDateEpoch))) {
    return new Date(Number(sourceDateEpoch) * 1000).toISOString().slice(0, 10);
  }

  if (process.env.SITEMAP_LASTMOD_DATE?.trim()) {
    return new Date(`${process.env.SITEMAP_LASTMOD_DATE.trim()}T00:00:00.000Z`)
      .toISOString()
      .slice(0, 10);
  }

  return new Date().toISOString().slice(0, 10);
}

function distPath(...segments: string[]) {
  return path.resolve(process.cwd(), "dist/public", ...segments);
}

function ensureBuildOutput() {
  const sitemapPath = distPath("sitemap.xml");
  if (
    fs.existsSync(sitemapPath)
    && fs.readFileSync(sitemapPath, "utf8").includes(`<lastmod>${currentSitemapDate()}</lastmod>`)
  ) {
    return;
  }
  execFileSync("npm", ["run", "build"], {
    cwd: process.cwd(),
    stdio: "inherit",
    // Compile-only: this build is read off disk to assert on prerendered
    // output and is never served, so it needs no Firebase client config.
    // NODE_ENV is production because that is what ships: under vitest it is
    // "test", which makes Vite build in development mode (import.meta.env.DEV,
    // jsxDEV) and puts development-only screens in the bundle being checked.
    env: { ...process.env, NODE_ENV: "production", BLUEPRINT_ALLOW_UNCONFIGURED_CLIENT_BUILD: "1" },
  });
}

describe("build output", () => {
  beforeAll(() => {
    ensureBuildOutput();
  }, 300000);

  it("ships prerendered pages for the simplified public IA and direct access flows", () => {
    [
      "index.html",
      // The 2026-12-06 redesign: /post and /questions are the addresses a person reads; /beta and /contact/site-operator
      // still render for every link already sent; /partners lands on /jobs, so no page is prerendered for it.
      "post/index.html",
      "questions/index.html",
      "beta/index.html",
      "jobs/index.html",
      "contact/robot-team/index.html",
      "contact/site-operator/index.html",
      "sign-in/index.html",
      "signup/index.html",
      "signup/business/index.html",
      "forgot-password/index.html",
      "privacy/index.html",
      "terms/index.html",
      // Spec 10: the list of deployment companies (each company's own page renders on the client).
      "companies/index.html",
    ].forEach((file) => {
      expect(fs.existsSync(distPath(file))).toBe(true);
    });
    // Terms 2026-11-21.1 (owner, 2026-11-21: no outside customer bought a pre-beta balance): the refunds page is gone and
    // /refunds redirects to /terms, so no page is prerendered for it.
    expect(fs.existsSync(distPath("refunds/index.html"))).toBe(false);
    expect(fs.existsSync(distPath("partners/index.html"))).toBe(false);
    // How it works is part of the home page (2026-11-23); /how-it-works redirects there.
    expect(fs.existsSync(distPath("how-it-works/index.html"))).toBe(false);
  });

  it("ships the retired capture-app pages no more, and the current brand's icons and share image", () => {
    for (const file of ["capture/index.html", "capture-app/index.html", "capture-app/launch-access/index.html", "signup/capturer/index.html"]) {
      expect(fs.existsSync(distPath(file))).toBe(false);
    }
    for (const file of ["favicon.ico", "favicon.svg", "apple-touch-icon.png", "brand/mark.svg", "brand/logo-512.png", "brand/og-card-2026-12-14f.png", "brand/og-card-2026-12-10b.png", "brand/og-card-2026-12-10.png", "brand/og-default.png"]) {
      expect(fs.existsSync(distPath(file))).toBe(true);
    }
    const home = fs.readFileSync(distPath("index.html"), "utf8");
    // The built page keeps each icon's content version (scripts/brand/icon-addresses.test.ts checks the source page).
    for (const file of ["favicon.ico", "favicon.svg", "apple-touch-icon.png"]) {
      const version = createHash("sha256").update(fs.readFileSync(distPath(file))).digest("hex").slice(0, 8);
      expect(home, file).toContain(`href="/${file}?v=${version}"`);
    }
    expect(home).toContain('content="https://tryblueprint.io/brand/og-card-2026-12-14f.png"');
    expect(home).not.toContain("blueprint-og-hosted-review");
    expect(home).not.toMatch(/og:image" content="[^"]+\.webp"/);
  });

  // The frame of 2026-11-12: How it works says what is in a job packet and where it goes; "Jobs we support" and
  // "About" are not pages any more.
  it("prerenders How it works with the job packet, and no page for the folded addresses", () => {
    const html = fs.readFileSync(distPath("index.html"), "utf8");
    // Describe and post (owner, 2026-11-29): a video is optional, said as a small aside under the three steps.
    // The site's three steps (owner, 2026-12-16: describe, estimate, browse), each still what the code does (publicCopy.ts, HOW_STEPS).
    expect(html).toContain("Your own words. No account, no email.");
    expect(html).toContain("Compare available offers or ask for a private email when a company could help.");
    expect(html).toContain("Add a video any time.");
    // The privacy promise stays on the home page: "Your identity stays private" (TRUST_CARDS).
    expect(html).toContain("Your identity stays private");
    expect(html).toContain("Your name and contact details go only to companies you agree to meet.");
    expect(html).not.toContain("Film one full round on your phone");
    expect(html).not.toContain("can see a summary");
    expect(html).not.toMatch(/top AI robots|which did best|Find a company to set it up/);
    expect(html).not.toContain("Warehouse walkthrough contents");
    expect(fs.existsSync(distPath("jobs-we-support/index.html"))).toBe(false);
    expect(fs.existsSync(distPath("about/index.html"))).toBe(false);
  });

  it("prerenders the real auth forms in the shared minimal shell", () => {
    // The capturer sign-up is retired (it redirects to the site intake), so it
    // is not prerendered.
    expect(fs.existsSync(distPath("signup/capturer/index.html"))).toBe(false);
    for (const route of ["sign-in", "signup/business", "forgot-password"]) {
      const html = fs.readFileSync(distPath(route, "index.html"), "utf8");
      expect(html).toContain("auth-shell");
      // Bench's Sign in (2026-12-11): the public header and footer around one centred column, no illustration.
      expect(html).toContain('class="auth-content"');
      expect(html).toContain('class="bare-site-head"');
      expect(html).toContain('class="bare-site-foot"');
      expect(html).not.toContain('class="robot-scene"');
      expect((html.match(/id="main-content"/g) || []).length).toBe(1);
      expect(html).not.toContain("Access Control Suite");
      expect(html).not.toContain("Why Exact-Site Context Matters");
    }
    for (const route of ["sign-in", "forgot-password"]) {
      expect(fs.readFileSync(distPath(route, "index.html"), "utf8")).toContain('method="post"');
    }
    // Sign in: the emailed-link box first, Google outlined, the password in Bench's "Use a password" row.
    const signIn = fs.readFileSync(distPath("sign-in", "index.html"), "utf8");
    expect(signIn).toMatch(/<details class="site-accordion auth-password-fold"><summary>Use a password<\/summary>/);
    expect(signIn.indexOf("Email me a link")).toBeLessThan(signIn.indexOf("Continue with Google"));
    expect(signIn.indexOf("Continue with Google")).toBeLessThan(signIn.indexOf("Use a password"));
    const signup = fs.readFileSync(distPath("signup/business/index.html"), "utf8");
    // In the page's own column: the public header has its own "Post a job".
    expect(signup.slice(signup.indexOf('class="auth-content"'))).toContain('href="/post"');
    expect(signup).not.toContain('type="password"');
    expect(signup).not.toContain('id="email"');
  });

  // Owner rule: development-only consent boxes never render in production. They exist only behind
  // `import.meta.env.DEV` (SiteCaptureStart.tsx), so their recorded words are not in any shipped script.
  it("ships no development consent box in the client bundle, whatever link opens the start form", () => {
    const assets = distPath("assets");
    for (const file of fs.readdirSync(assets).filter(name => name.endsWith(".js"))) {
      const source = fs.readFileSync(path.join(assets, file), "utf8");
      expect(source, file).not.toContain("For this development test");
      expect(source, file).not.toContain("managed-agent 3D authoring");
      expect(source, file).not.toMatch(/start-[a-z0-9-]+-authoring/);
    }
  });

  // The server sends these to a client that takes brotli (`serveStatic`), and Cloudflare passes them on as they are.
  it("writes a brotli copy beside every built script and stylesheet that brotli shrinks, which decompresses to the file", () => {
    const assets = distPath("assets");
    const files = fs.readdirSync(assets).filter((name) => /\.(?:js|css)$/.test(name));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = fs.readFileSync(path.join(assets, file));
      const copy = path.join(assets, `${file}.br`);
      if (fs.existsSync(copy)) {
        expect(zlib.brotliDecompressSync(fs.readFileSync(copy)).equals(source), file).toBe(true);
        continue;
      }
      // As `scripts/compress-assets.mjs` compresses it.
      const smallest = zlib.brotliCompressSync(source, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
          [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
          [zlib.constants.BROTLI_PARAM_SIZE_HINT]: source.length,
        },
      });
      expect(smallest.length, `${file} has no brotli copy`).toBeGreaterThanOrEqual(source.length);
    }
  });

  it("makes the one company application inspectable without JavaScript, and the job library's page point to it", () => {
    const html = fs.readFileSync(distPath("contact/robot-team/index.html"), "utf8");
    expect(html).toContain('href="/jobs#partner-application"');
    expect(html).not.toContain('aria-label="Early access application"');
    expect(html).not.toContain('aria-label="Early access"');
    expect(html).not.toContain('role="status">Loading…');
    const partners = fs.readFileSync(distPath("jobs/index.html"), "utf8");
    expect(partners).toContain('aria-label="Deployment company access request"');
    // Static markup is replaced on mount; accepting input beforehand loses it.
    expect(partners).toMatch(/<fieldset disabled=""/);
    for (const name of ["name", "email", "company", "website"]) expect(partners).toContain(`name="${name}"`);
    expect(partners).toContain("mailto:hello@tryblueprint.io");
  });

  it("does not prerender retired aliases or protected operations routes", () => {
    [
      "pricing/index.html",
      "proof/index.html",
      "for-robot-teams/index.html",
      "for-site-operators/index.html",
      "faq/index.html",
      "governance/index.html",
      "capture-visit/index.html",
      "site-task/index.html",
      "robot-intake/index.html",
      "vision/index.html",
      "product/index.html",
      "robot-team/eval/index.html",
      "readiness/index.html",
      "world-models/index.html",
      "contact/index.html",
      "agents/index.html",
      "sample-deliverables/index.html",
      "launch-map/index.html",
      "updates/index.html",
      "careers/index.html",
      "help/index.html",
      "admin/leads/index.html",
      "admin/submissions/index.html",
      "admin/city-launch/austin/index.html",
      "world-models/sw-chi-01/index.html",
      "world-models/siteworld-f5fd54898cfb/index.html",
      "help/article/choose-the-right-path/index.html",
    ].forEach((file) => {
      expect(fs.existsSync(distPath(file))).toBe(false);
    });

  });

  it("keeps raw sample and proof assets reachable without making them primary pages", () => {
    [
      "samples/sample-site-package-manifest.json",
      "samples/sample-rights-sheet.md",
      "samples/sample-export-bundle.json",
      "samples/sample-hosted-review-report.md",
      "illustrations/site-package-diagram.svg",
      "illustrations/hosted-evaluation-loop.svg",
      "illustrations/export-bundle-diagram.svg",
      "proof/blueprint-proof-reel.mp4",
      "illustrations/sw-chi-01-runtime-proof.svg",
      "illustrations/sw-chi-01-buyer-review.svg",
    ].forEach((file) => {
      expect(fs.existsSync(distPath(file))).toBe(true);
    });
  });

  it("includes core public routes without fixture site detail pages in the sitemap", () => {
    const sitemap = fs.readFileSync(distPath("sitemap.xml"), "utf8");

    ["/", "/questions", "/jobs", "/companies", "/post", "/contact/robot-team", "/privacy", "/terms"].forEach((route) => {
      expect(sitemap).toContain(`<loc>https://tryblueprint.io${route}</loc>`);
    });
    // Spec 10 added /companies.
    expect((sitemap.match(/<loc>/g) || []).length).toBe(8);
    // How it works is part of the home page and /how-it-works redirects there (owner, 2026-11-23): a sitemap lists no redirect.
    expect(sitemap).not.toContain("<loc>https://tryblueprint.io/how-it-works</loc>");
    // Refunds left the product copy (launch copy, 2026-11-20), and the page itself left with Terms 2026-11-21.1.
    expect(sitemap).not.toContain("<loc>https://tryblueprint.io/refunds</loc>");
    expect(sitemap).not.toContain("<loc>https://tryblueprint.io/jobs-we-support</loc>");
    expect(sitemap).not.toContain("<loc>https://tryblueprint.io/about</loc>");

    [
      "https://tryblueprint.io/product",
      "https://tryblueprint.io/readiness",
      "https://tryblueprint.io/world-models",
      "https://tryblueprint.io/agents",
      "https://tryblueprint.io/sample-deliverables",
      "https://tryblueprint.io/launch-map",
      "https://tryblueprint.io/updates",
      "https://tryblueprint.io/careers",
      "https://tryblueprint.io/help",
      "https://tryblueprint.io/policy-shortlist",
      "https://tryblueprint.io/robot-match",
      "https://tryblueprint.io/policy-improvement-run",
      "https://tryblueprint.io/post-training-data-package",
      "https://tryblueprint.io/data-packages",
      "<loc>https://tryblueprint.io/contact</loc>",
      "<loc>https://tryblueprint.io/world-models/sw-chi-01/start</loc>",
      "<loc>https://tryblueprint.io/world-models/sw-chi-01</loc>",
      "<loc>https://tryblueprint.io/sites</loc>",
      "<loc>https://tryblueprint.io/sites/siteworld-f5fd54898cfb</loc>",
      "<loc>https://tryblueprint.io/partners/deployment</loc>",
      "<loc>https://tryblueprint.io/partners/technology</loc>",
      "<loc>https://tryblueprint.io/partners</loc>",
      "<loc>https://tryblueprint.io/beta</loc>",
      "<loc>https://tryblueprint.io/contact/site-operator</loc>",
    ].forEach((url) => {
      expect(sitemap).not.toContain(url);
    });

    expect(sitemap).toContain(`<lastmod>${currentSitemapDate()}</lastmod>`);
  });

  it("ships answer-ready crawl artifacts for the current public-site map", () => {
    const robots = fs.readFileSync(distPath("robots.txt"), "utf8");
    const llms = fs.readFileSync(distPath("llms.txt"), "utf8");
    const llmsFull = fs.readFileSync(distPath("llms-full.txt"), "utf8");

    expect(robots).toContain("User-agent: *");
    expect(robots).toContain("Allow: /");
    expect(robots).toContain("Disallow: /world-models/*/workspace");
    expect(llms).toContain("## Public pages");
    expect(llms).toContain("- [Post a job (sites)](https://tryblueprint.io/post)");
    expect(llms).toContain("- [For robot providers (deployment companies): request access to jobs](https://tryblueprint.io/jobs)");
    expect(llms).toContain("Deployment companies request access at https://tryblueprint.io/jobs. Fullshift approves each company before it sees jobs.");
    // Internal style notes and the retired run name are not published (launch copy, 2026-11-20).
    for (const text of [llms, llmsFull]) expect(text).not.toMatch(/Evidence boundary|Task Evaluation Run|Pipeline|abstention/);
    // The agent API and its section went on 2026-11-12: nothing in the published text points an agent at it.
    for (const text of [llms, llmsFull]) expect(text).not.toMatch(/agent-access|agent-team|Agent interfaces|paid_evaluations_disabled/);
    expect(llmsFull).toContain("A simulation is a bounded estimate and never certifies physical performance or safety.");
    // Sharing is the service (2026-11-12): the job packet goes to approved companies; contact details only by introduction.
    for (const text of [llms, llmsFull]) {
      expect(text).toContain("Fullshift adds a first look at which robots could fit when there is enough detail,");
      // The simulation is built when a deployment company asks for it, and a company can publish a deployment offer (owner, 2026-11-28).
      // A video is optional (owner, 2026-11-29): the packet holds any video the site added.
      expect(text).toContain("The job packet gives the site's description and what counts as done when known. The packet includes any video the site added, without sound, and a simulation when a deployment company asks for one.");
      expect(text).not.toMatch(/required video|films one job/);
      expect(text).toContain("A deployment company can publish a deployment offer: the kinds of job it takes and its own terms. A site whose job fits an offer on paper can ask for it; when the company confirms, they have agreed to meet, and Fullshift emails each side the other's contact details.");
      expect(text).not.toMatch(/pilot offer/i);
      expect(text).not.toMatch(/simulation when it is ready|while the simulation is being built/);
    }
    expect(llmsFull).not.toMatch(/early trial/i);
    // The answers the company form offers, as the site sees them, and what agreeing to meet gives each side (review, 2026-11-12).
    expect(llmsFull).toContain("Fullshift sends each job automatically to the deployment companies it has approved.");
    expect(llmsFull).toContain("A company answers \"Apply\", \"Not a fit\" or \"Need more details\". Fullshift can't promise any will say yes.");
    // No company can give a tested answer (owner, 2026-11-25), and the first look is the site's own: companies are not promised one.
    for (const text of [llms, llmsFull]) {
      expect(text).not.toMatch(/Tested it/);
      // A video is optional (owner, 2026-11-29): what is shared names the answers and the place, and any video.
      expect(text).toContain("Fullshift shares the description, the answers, the city and state, and any video and simulation with the deployment companies it approves");
    }
    expect(llmsFull).not.toMatch(/so they can test it/);
    expect(llmsFull).toContain("Once a site and a company agree to meet, the company gets the site's name, address and contact details, and the site gets the company's name and contact details.");
    expect(llmsFull).not.toMatch(/approves by hand\. Each job|Some jobs are held/);
    expect(llmsFull).not.toMatch(/only the summary the site approved|never sees the video/);
    expect(llms).toContain("https://tryblueprint.io/questions");
    // The home page's words (owner, 2026-11-12 ~19:15Z: the outcome, not "job packet"). No early trial is described (dropped 2026-11-14).
    expect(llms).toContain("Post a job for robots.");
    expect(llms).not.toMatch(/early trial|openly available robot software/i);
    expect(llms).toContain("Free for everyone.");
    expect(llms).not.toMatch(/top AI robots|which did best|Which robot could do your job/);
    expect(llms).not.toMatch(/compare delivery proposals|full scoring|join by invitation|invited evaluation/);
    expect(llms).not.toMatch(/\$99\b|top-ups remain|\bmatch(?:ed|es|ing)?\b/);
    expect(llms).not.toContain("$2,500");
    expect(llms).not.toMatch(/5% fee|capped at \$5,000|authorized buyer/);

  });

  it("prerenders the approved homepage and both inquiry personas in the shared theme", () => {
    const homeHtml = fs.readFileSync(distPath("index.html"), "utf8");
    const siteHtml = fs.readFileSync(distPath("post/index.html"), "utf8");
    const robotHtml = fs.readFileSync(distPath("contact/robot-team/index.html"), "utf8");
    expect(homeHtml).toContain("Could a robot do your job?");
    expect(homeHtml).toContain("Describe the repetitive work at your business. See what companies have tried, what still needs testing and whether anyone offers it here.");
    expect(homeHtml).toContain("What do you do, and what would you like to improve?");
    expect(homeHtml).toContain("Find a company or get notified");
    expect(homeHtml).toContain("Free for sites and for deployment companies.");
    // The hero's six example buttons and the "How it works" switch (2026-12-10): the site's three steps and a company's three.
    expect(homeHtml).toContain("Start from an example");
    expect(homeHtml).toContain("For deployment companies");
    expect(homeHtml).toContain("Respond to a job");
    expect(homeHtml).not.toContain("For now, jobs are shown to deployment companies only from sites in the United States.");
    // The fine line is gone (owner, 2026-11-12: "why do we have this???: We take pick-up-and-put-down jobs best.
    // Nothing here is a test at your site or a safety check. is this just outdated?"); the Terms keep their own sentence.
    expect(homeHtml).not.toContain("We take pick-up-and-put-down jobs best.");
    // The example card is back (owner, 2026-11-12), marked as an example; the old invented results are not.
    expect(homeHtml).toContain("Example job");
    expect(homeHtml).not.toMatch(/Did best on your job|The names, jobs and results are made up|top AI robots|which did best|How sure are we|Free during the beta/);
    expect(homeHtml).not.toContain("cycle time");
    expect(homeHtml).not.toContain("One job. A clear pilot plan.");
    expect(homeHtml).not.toContain("Review comparable proposals");
    // Organization and WebSite structured data ride on the homepage.
    expect(homeHtml).toContain('"@type":"Organization"');
    expect(homeHtml).toContain('"@type":"WebSite"');
    expect(homeHtml).not.toContain("Join the robot-team beta");
    expect(homeHtml).not.toContain("/illustrations/task-evaluation/02-arm-evaluation.webp");
    expect(homeHtml).not.toContain("No pilot, no fee.");
    expect(homeHtml).toContain('rel="canonical" href="https://tryblueprint.io/"');
    expect(homeHtml).toContain('type="application/ld+json"');
    expect(homeHtml).not.toContain("The site pays nothing");
    for (const file of ["index.html", "contact/robot-team/index.html", "post/index.html", "contact/site-operator/index.html"]) {
      expect(fs.readFileSync(distPath(file), "utf8")).not.toMatch(/two (?:compatible|frozen|candidates|policies)/i);
    }
    // The start form is in the prerendered page, ready to type in (walk finding F1, 2026-12-02: a slow phone saw only
    // "Loading…" for about 5 s). Static HTML still cannot submit anything: its button is held until the page's script
    // runs, and the device's saved copy is taken up before anything is sent (SiteCaptureStart.tsx).
    expect(siteHtml).toContain("Post a job");
    expect(siteHtml).not.toContain("Loading…");
    expect(siteHtml).toContain('aria-label="Post a job"');
    expect(siteHtml).toMatch(/<form [^>]*method="post"[^>]*aria-label="Post a job"/);
    expect(siteHtml).toContain('rel="canonical" href="https://tryblueprint.io/post"');
    expect(siteHtml).toContain('id="start-task"');
    expect(siteHtml).toContain(">Describe the job</label>");
    expect(siteHtml).toMatch(/<button type="submit" class="bare-button" disabled=""[^>]*>Post my job<\/button>/);
    expect(siteHtml).not.toMatch(/<fieldset class="contents"[^>]*disabled/);
    expect(siteHtml).not.toContain("How this works");
    // The country comes from the address; its select opens only to correct it.
    expect(siteHtml).not.toContain('id="start-region"');
    expect(siteHtml).not.toContain('id="start-name"');
    expect(siteHtml).not.toContain('id="start-description-authority"');
    expect(siteHtml).not.toContain('id="gate-sceneStability"');
    expect(siteHtml).not.toContain('id="gate-serviceArea"');
    expect(robotHtml).toContain("Request access");
    expect(robotHtml).toContain("Approved deployment companies can see jobs and respond.");
    // The application is public; tasks and executable plans still wait for
    // server access approval.
    expect(robotHtml).not.toContain("Already have a robot policy to evaluate?");
    expect(robotHtml).not.toContain("See what we would run");
    expect(robotHtml).not.toContain('id="capture-mode"');
    expect(robotHtml).not.toContain('id="gate-serviceArea"');
    expect(robotHtml).not.toContain('id="gate-hardwareMaturity"');
    for (const route of ["index.html", "contact/site-operator/index.html", "contact/robot-team/index.html", "privacy/index.html", "terms/index.html"]) {
      const html = fs.readFileSync(distPath(route), "utf8");
      expect(html).toContain('class="minimal-site"');
      expect(html).toContain('class="bare-site-foot"');
    }
  });

  it("keeps fictional supply and provider credentials out of the browser bundle", () => {
    const assetsDir = distPath("assets");
    const browserJavaScript = fs
      .readdirSync(assetsDir)
      .filter((file) => file.endsWith(".js"))
      .map((file) => fs.readFileSync(path.join(assetsDir, file), "utf8"))
      .join("\n");

    [
      "Harborview Grocery Distribution Annex",
      "Peachtree Parcel Exchange South",
      "1847 W Fulton St",
      "2550 Lakewood Ave",
      "api.lindy",
    ].forEach((forbiddenText) => {
      expect(browserJavaScript).not.toContain(forbiddenText);
    });
    expect(browserJavaScript).not.toMatch(/pplx-[A-Za-z0-9_-]{12,}/);
    expect(browserJavaScript).not.toMatch(/fc-[A-Za-z0-9_-]{12,}/);
    // The retired product name left the last page that shipped it (the old header's "Request another Task Evaluation
    // Run", launch copy 2026-11-20); the positive sentinels below prove the scan reads the real bundle.
    expect(browserJavaScript).not.toContain("Task Evaluation Run");
    // Sentinels that the current public message actually shipped to the browser.
    // Replaced rather than dropped: the point of these is to prove the scan
    // above is reading the real public bundle, so removing one because the copy
    // moved would quietly make the whole check vacuous. "Site-funded Task
    // Evaluation Run" left the site page when it stopped leading with a screen.
    expect(browserJavaScript).toContain("Describe the repetitive work at your business. See what companies have tried, what still needs testing and whether anyone offers it here.");
    // The start form asks for the job on its first screen (owner, 2026-11-20), as detailed as the site likes (2026-11-30).
    expect(browserJavaScript).toContain("The more you tell companies, the better they can answer.");
  });

  // The Terms and Privacy pages are frozen and still pass a title ending in the name they were written under; the built
  // title ends in the current name (`pageTitle` in client/src/components/SEO.tsx).
  it("titles the frozen Terms and Privacy pages with the current name", () => {
    for (const route of ["terms/index.html", "privacy/index.html"]) {
      const html = fs.readFileSync(distPath(route), "utf8");
      expect(html, route).toMatch(new RegExp(`<title[^>]*>[^<]* \\| ${BRAND.name}</title>`));
      for (const name of BRAND.previousNames) expect(html, route).not.toMatch(new RegExp(`<title[^>]*>[^<]*${name}[^<]*</title>`));
    }
  });

  // Spec 10: the list of deployment companies, prerendered in the shared shell with a plain title and description, and
  // no company's terms or contact detail in what ships for it.
  it("prerenders the list of deployment companies with its own title and description", () => {
    const html = fs.readFileSync(distPath("companies/index.html"), "utf8");
    expect(html).toMatch(/<title[^>]*>Robot companies \| Fullshift<\/title>/);
    // Owner, 2026-12-16: the page also lists companies not on Fullshift yet, so its description no longer says every
    // company here is approved; that section is static, so it is in the prerendered page.
    expect(html).toContain("Robot deployment companies that put robots to work at sites");
    expect(html).toContain("Not on Fullshift yet");
    expect(html).toContain('rel="canonical" href="https://tryblueprint.io/companies"');
    expect(html).toContain('class="minimal-site"');
    expect(html).not.toMatch(/\bpilot\b/i);
    // Owner, 2026-12-16: the header links the list ("Companies") and the footer always does (it is never empty now, since
    // it also shows the companies not on Fullshift yet), so the prerendered home carries the link; Find jobs is in every
    // footer.
    const homeHtml = fs.readFileSync(distPath("index.html"), "utf8");
    expect(homeHtml).toMatch(/<header[^>]*>[\s\S]*href="\/companies"[\s\S]*<\/header>/);
    expect(homeHtml).toMatch(/<footer[^>]*>[\s\S]*href="\/companies"[\s\S]*<\/footer>/);
    expect(homeHtml).toMatch(/<footer[^>]*>[\s\S]*href="\/jobs"[\s\S]*<\/footer>/);
    const { patterns } = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "dist", "app-route-patterns.json"), "utf8")) as { patterns: string[] };
    expect(patterns).toEqual(expect.arrayContaining(["/companies", "/companies/:slug"]));
  });

  // The start form needs no Firebase to be drawn or typed in: the sign-in is checked only for a browser holding a session.
  it("keeps Firebase out of what the start form preloads", () => {
    const html = fs.readFileSync(distPath("post/index.html"), "utf8");
    const preloaded = [...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map((match) => match[1]);
    expect(preloaded.length).toBeGreaterThan(0);
    for (const file of preloaded) expect(file).not.toMatch(/firebase/);
  });

  it("keeps charting, Firebase and Sentry out of what a marketing page preloads", () => {
    for (const page of ["index.html", "questions/index.html", "jobs/index.html"]) {
      const html = fs.readFileSync(distPath(page), "utf8");
      const preloaded = [...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map((match) => match[1]);
      expect(preloaded.length, page).toBeGreaterThan(0);
      for (const file of preloaded) {
        expect(file, `${page} preloads ${file}`).not.toMatch(/recharts|firebase|sentry|radix/);
      }
    }
  });

  it("writes the client route patterns outside the served directory for real 404s", () => {
    const file = path.resolve(process.cwd(), "dist", "app-route-patterns.json");
    const { patterns } = JSON.parse(fs.readFileSync(file, "utf8")) as { patterns: string[] };
    expect(patterns).toEqual(expect.arrayContaining(["/", "/post", "/questions", "/beta", "/partners", "/capture-upload/:token"]));
    expect(fs.existsSync(distPath("app-route-patterns.json"))).toBe(false);
  });

  // The server names a signed-in page's own files and the Firebase client in the shell for its address (`serveStatic`).
  // Only the company's signed-in pages, which draw nothing but a loading frame until the sign-in is in: not the site's
  // job page, which paints before any sign-in and painted later with its chunk named up front, nor a public page.
  it("writes the signed-in pages' files and the Firebase client outside the served directory, as the client loads them", () => {
    const file = path.resolve(process.cwd(), "dist", "app-signed-in-preloads.json");
    const { preloads } = JSON.parse(fs.readFileSync(file, "utf8")) as { preloads: Record<string, string[]> };
    expect(fs.existsSync(distPath("app-signed-in-preloads.json"))).toBe(false);
    expect(Object.keys(preloads)).toEqual(["/settings", "/settings/deployment-offer", "/settings/past-deployments", "/app"]);
    // The shell every other path gets names none of them.
    const shell = fs.readFileSync(distPath("app-shell.html"), "utf8");
    expect(shell).not.toMatch(/firebase|Overview|styles-/);

    // What the client's own dynamic imports fetch (Vite's preload helper): each chunk's files, by chunk name.
    const deps = new Map<string, string[]>();
    for (const entry of fs.readdirSync(distPath("assets")).filter((name) => name.endsWith(".js"))) {
      const code = fs.readFileSync(distPath("assets", entry), "utf8");
      const table = code.match(/m\.f=\[([^\]]*)\]/);
      if (!table) continue;
      const files = [...table[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
      for (const match of code.matchAll(/import\("\.\/([^"]+?)-[\w-]{8}\.js"\)(?:\.then\([^)]*\))?,__vite__mapDeps\(\[([\d,]*)\]\)/g)) {
        deps.set(match[1], match[2] ? match[2].split(",").map((index) => files[Number(index)]) : []);
      }
    }
    const name = (href: string) => href.replace(/^assets\//, "").replace(/-[\w-]{8}\.(?:js|css)$/, "");
    const pages: Array<[string, string, string[]]> = [
      // Settings' job preferences (`JobPreferencesSettings`) are drawn with the offer form's tiles, so it gets that sheet too.
      ["/settings", "Settings", ["styles-job-lists", "styles-job", "styles-workspace", "styles-app-shell", "styles-offer-form"]],
      // The offer form draws its one past-deployments row from its own sheet, not the past deployments page's.
      ["/settings/deployment-offer", "PilotOfferSettings", ["styles-job-lists", "styles-job", "styles-workspace", "styles-app-shell", "styles-offer-form"]],
      // Past deployments (owner, 2026-12-16): the offer form's sheet and its own, whose classes (`pd-`) no other sheet styles.
      ["/settings/past-deployments", "PastDeploymentsSettings", ["styles-job-lists", "styles-job", "styles-workspace", "styles-app-shell", "PastDeploymentsSettings", "styles-offer-form"]],
      ["/app", "Overview", ["styles-job-lists", "styles-job", "styles-workspace", "styles-app-shell", "styles-company-home"]],
    ];
    for (const [pattern, page, stylesheets] of pages) {
      const hrefs = preloads[pattern].map((tag) => {
        const href = tag.match(/^<link rel="(?:modulepreload|stylesheet)" crossorigin href="\/(assets\/[^"]+)">$/)?.[1];
        expect(href, `${pattern}: ${tag}`).toBeTruthy();
        expect(fs.existsSync(distPath(href!)), `${pattern}: ${href}`).toBe(true);
        expect(shell, `${pattern}: the shell names ${href} already`).not.toContain(`/${href}"`);
        return href!;
      });
      const scripts = hrefs.filter((href) => href.endsWith(".js")).map(name);
      const styles = hrefs.filter((href) => href.endsWith(".css")).map(name);
      // Every script before every stylesheet in the table; `injectRoutePreloads` puts each kind in its place.
      expect(hrefs.findIndex((href) => href.endsWith(".css")), pattern).toBe(scripts.length);
      // The Firebase client first: the sign-in waits for it, and the page only after the sign-in.
      expect(scripts.slice(0, 2), pattern).toEqual(["firebase", "vendor-firebase"]);
      expect(scripts.indexOf("vendor-firebase-auth"), pattern).toBeLessThan(scripts.indexOf(page));
      expect(scripts.indexOf("vendor-firebase-firestore"), pattern).toBeLessThan(scripts.indexOf(page));
      // The page's stylesheets in the order its code adds them, as after a client navigation.
      expect(styles, pattern).toEqual(stylesheets);
      // Exactly the files the client's imports of the Firebase client and the page fetch, less those the shell names.
      const client = [...new Set([...(deps.get("firebase") ?? []), ...(deps.get(page) ?? [])])].filter((href) => !shell.includes(`/${href}"`));
      expect([...hrefs].sort(), pattern).toEqual([...client].sort());
      expect(hrefs.filter((href) => href.endsWith(".css")), pattern).toEqual(client.filter((href) => href.endsWith(".css")));
    }
  });

  // React Query is for the pages that read through it (`queryRoute` in `client/src/app/routes.tsx`): the company
  // workspace, Settings and the staff consoles. In `vendor-react` it was on every page's first load. It has a chunk of
  // its own (`vite.config.ts`), which no prerendered page, the boot shell or the entry loads, nor any page the app loads
  // later (the site's job page, a job's later sections); `/app` and `/settings` name it with their own files.
  it("keeps React Query off every page but the ones that read through it", () => {
    const scripts = fs.readdirSync(distPath("assets")).filter((file) => file.endsWith(".js"));
    const code = new Map(scripts.map((file) => [file, fs.readFileSync(distPath("assets", file), "utf8")]));
    const name = (file: string) => file.replace(/-[\w-]{8}\.js$/, "");
    // React Query's provider and the query core, by messages of theirs.
    const holders = scripts.filter((file) => /No QueryClient set|Missing queryFn/.test(code.get(file)!));
    expect(holders.map(name)).toEqual(["vendor-react-query"]);
    const [chunk] = holders;
    /** `file` and every chunk it imports statically. */
    const loads = (file: string) => {
      const seen = new Set<string>();
      const stack = [file];
      while (stack.length) {
        const next = stack.pop()!;
        if (seen.has(next) || !code.has(next)) continue;
        seen.add(next);
        for (const match of code.get(next)!.matchAll(/(?:from|import)"\.\/([^"]+\.js)"/g)) stack.push(match[1]);
      }
      return seen;
    };

    const pages = (fs.readdirSync(distPath(), { recursive: true }) as string[]).filter((file) => file.endsWith(".html"));
    expect(pages).toEqual(expect.arrayContaining(["index.html", "app-shell.html", path.join("post", "index.html")]));
    for (const page of pages) {
      const named = [...fs.readFileSync(distPath(page), "utf8").matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map((match) => match[1]);
      expect(named.filter((file) => loads(file).has(chunk)), page).toEqual([]);
    }
    // What the app loads later: only the pages that read through queries, and the workspace hooks with the page's one
    // client (`AuthProvider`'s early workspace read, `queryRoute`), bring React Query.
    const later = new Set(scripts.flatMap((file) => [...code.get(file)!.matchAll(/import\("\.\/([^"]+\.js)"\)/g)].map((match) => match[1])));
    expect([...later].map(name)).toEqual(expect.arrayContaining(["SelfCaptureUpload", "Home", "Overview", "AdminJobConsole"]));
    const withQueries = [...later].filter((file) => loads(file).has(chunk)).map(name).sort();
    expect(withQueries).toEqual(["AdminJobConsole", "AdminNumbers", "AdminRobotTeamAccess", "Overview", "Settings", "workspace"]);

    const { preloads } = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "dist", "app-signed-in-preloads.json"), "utf8")) as { preloads: Record<string, string[]> };
    for (const [pattern, tags] of Object.entries(preloads)) {
      expect(tags.some((tag) => tag.includes(`/assets/${chunk}"`)), pattern).toBe(!["/settings/deployment-offer", "/settings/past-deployments"].includes(pattern));
    }
  });

  // A prerendered page paints from its own inline CSS, names its page's chunks up front and is hydrated, not redrawn:
  // its first paint is its largest, and nothing waits on the whole stylesheet or a second round of downloads.
  it("ships each prerendered page ready to paint at once and to hydrate", () => {
    const pages: Array<[string, string]> = [
      ["index.html", "Home"],
      ["post/index.html", "PostJob"],
      ["contact/site-operator/index.html", "PostJob"],
      ["contact/robot-team/index.html", "Contact"],
      ["jobs/index.html", "Partners"],
      ["questions/index.html", "Beta"],
      ["beta/index.html", "Beta"],
      ["companies/index.html", "Companies"],
      ["sign-in/index.html", "Login"],
    ];
    for (const [file, pageChunk] of pages) {
      const html = fs.readFileSync(distPath(file), "utf8");
      expect(html, file).toContain('<div id="root" data-hydrate>');
      expect(html, file).toMatch(/<style data-critical-css>[^<]{1000,}<\/style>/);
      expect(html, file).toMatch(/<link rel="stylesheet" crossorigin href="\/assets\/index-[^"]+\.css" media="print" onload="this\.media='all'">/);
      // The only render-blocking link to the whole stylesheet is the one for browsers without JavaScript.
      const plainLinks = html.match(/(?:<noscript>)?<link rel="stylesheet" crossorigin href="\/assets\/[^"]+\.css">/g) ?? [];
      expect(plainLinks.length, file).toBeGreaterThan(0);
      expect(plainLinks.every((tag) => tag.startsWith("<noscript>")), file).toBe(true);
      expect(html, file).toMatch(new RegExp(`<link rel="modulepreload" crossorigin href="/assets/${pageChunk}-[^"]+\\.js">`));
      // A suspended boundary would put the loading screen in the page instead of the page.
      expect(html, file).not.toContain("<!--$!-->");
    }
    // The hero card's first poster is asked for from the head. No video has sources or `autoplay` in the page: a video
    // download there would slow the scripts that wake it (the clips are given their sources once the card is seen).
    const home = fs.readFileSync(distPath("index.html"), "utf8");
    expect(home).toMatch(/<link[^>]*rel="preload"[^>]*href="\/example-clip-posters\/pack-orders\.webp"[^>]*>/);
    expect(home).toMatch(/<link[^>]*href="\/example-clip-posters\/pack-orders\.webp"[^>]*fetchpriority="high"/);
    expect(home.match(/<video\b/g)).toHaveLength(6);
    expect(home).toContain('poster="/example-clip-posters/pack-orders.webp"');
    expect(home).not.toMatch(/<video\b[^>]*autoplay/i);
    expect(home).not.toMatch(/<video\b[^>]*preload="auto"/);
    expect(home).not.toContain("<source");
    expect(home).not.toContain("/example-clips/");
    // Find jobs' clip is nearly three screens down on a phone: no poster in the page (it is given one near the screen), so
    // the poster does not share the link with the scripts that show the open jobs.
    const jobs = fs.readFileSync(distPath("jobs/index.html"), "utf8");
    expect(jobs.match(/<video\b/g)).toHaveLength(1);
    expect(jobs).not.toMatch(/<video\b[^>]*poster/);
    expect(jobs).not.toContain("/example-clip-posters/");
    // A path the client answers with a redirect keeps a snapshot the client replaces.
    expect(fs.readFileSync(distPath("signup/robot-team/index.html"), "utf8")).toContain('<div id="root">');
    // The Vite manifest is read by the prerender step and not published.
    expect(fs.existsSync(distPath(".vite"))).toBe(false);
  });

  // The job lists', a job's and the company workspace's styles come with the pages that use them, in sets
  // (`client/src/components/site/jobListStyles.ts`, `client/tests/route-styles.test.ts`). A prerendered page links its
  // sets after the site's stylesheet, as the client would add them, none blocking, and its inline rules come from all of
  // them; a page that uses no set links only the site's.
  it("links each prerendered page's own stylesheets after the site's, without blocking", () => {
    const pages: Array<[string, string[]]> = [
      ["index.html", []],
      ["jobs/index.html", []],
      ["questions/index.html", []],
      ["sign-in/index.html", []],
      ["signup/business/index.html", []],
      ["privacy/index.html", []],
      ["terms/index.html", []],
      ["companies/index.html", ["styles-job-lists"]],
      // Post a job draws the job page's form styles, not the company workspace's (Find jobs, a page of its own).
      ["post/index.html", ["styles-job-lists", "styles-job"]],
      ["contact/site-operator/index.html", ["styles-job-lists", "styles-job"]],
      ["contact/robot-team/index.html", ["styles-job-lists", "styles-job", "styles-workspace"]],
    ];
    for (const [file, sets] of pages) {
      const html = fs.readFileSync(distPath(file), "utf8");
      const applied = [...html.matchAll(/<link rel="stylesheet" crossorigin href="\/assets\/([^"]+)-[\w-]{8}\.css" media="print" onload="this\.media='all'">/g)];
      expect(applied.map((match) => match[1]), file).toEqual(["index", ...sets]);
      for (const set of sets) expect(html, file).toMatch(new RegExp(`<noscript><link rel="stylesheet" crossorigin href="/assets/${set}-[\\w-]{8}\\.css"></noscript>`));
    }
    // The list of companies is drawn from its set's rules (company-profiles.css) before any stylesheet has loaded.
    const companies = fs.readFileSync(distPath("companies/index.html"), "utf8").match(/<style data-critical-css>([^<]*)<\/style>/)?.[1] ?? "";
    // Its "Loading…" line is the status line under the filters (`.cd-count`, 2026-12-17), so that rule is the one inlined.
    expect(companies.includes(".cd-intro{") && companies.includes(".cd-count{"), "the companies page's inline rules").toBe(true);
  });

  // Every `import()` goes through the preload helper. `vite.config.ts` resolves Vite's helper to
  // `client/src/app/preloadInSlices.ts`, which appends the links in slices, yielding between them: one chunk, the
  // entry, holds that helper, and Vite's own, which appended all of a call's links in one loop, is in none.
  it("preloads a page's files with the helper that appends them in slices, not Vite's", () => {
    const assets = distPath("assets");
    const scripts = fs.readdirSync(assets)
      .filter((file) => file.endsWith(".js"))
      .map((file) => [file, fs.readFileSync(path.join(assets, file), "utf8")] as const);
    const helpers = scripts.filter(([, code]) => code.includes('"vite:preloadError"'));
    expect(helpers.map(([file]) => file.replace(/-[\w-]{8}\.js$/, ""))).toEqual(["index"]);
    const [, entry] = helpers[0];
    expect(entry).toContain("Unable to preload CSS for ");
    expect(entry).toMatch(/\.scheduler\b/);
    expect(entry).toContain(".yield()");
    expect(entry).toContain("performance.now()");
    for (const [file, code] of scripts) {
      // Vite's helper: `document.getElementsByTagName("link")`, then `Promise.allSettled(deps.map((dep) => { dep =
      // assetsURL(dep); if (dep in seen) return; ...`, minified.
      expect(code, file).not.toContain('getElementsByTagName("link")');
      expect(code, file).not.toMatch(/Promise\.allSettled\(\w+\.map\(\(?\w+\)?=>\{if\(\w+=\w+\(\w+\),\w+ in \w+\)return;/);
    }
    // The routes call it with each page's files, as they called Vite's.
    expect(entry).toMatch(/import\("\.\/SelfCaptureUpload-[\w-]{8}\.js"\),__vite__mapDeps\(\[\d+(?:,\d+)+\]\)/);
  });

  // The preload helper adds a page's stylesheets in the order of its chunk's imports: each set and each page
  // stylesheet that follows the sets has a chunk of its own (`vite.config.ts`), so wherever a later set loads, the
  // sets before it load first and a page's own stylesheet comes last, whichever page is opened first.
  it("adds the stylesheet sets to every page in order", () => {
    const assets = distPath("assets");
    const order = ["styles-job-lists", "styles-job", "styles-workspace", "styles-app-shell"];
    const last = ["styles-company-home", "styles-offer-form"];
    const name = (file: string) => file.replace(/^assets\//, "").replace(/-[\w-]{8}\.css$/, "");
    const loads = new Map<string, string[]>();
    for (const file of fs.readdirSync(assets).filter((entry) => entry.endsWith(".js"))) {
      const code = fs.readFileSync(path.join(assets, file), "utf8");
      const table = code.match(/m\.f=\[([^\]]*)\]/);
      if (!table) continue;
      const deps = [...table[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
      for (const match of code.matchAll(/import\("\.\/([^"]+?)-[\w-]{8}\.js"\)(?:\.then\([^)]*\))?,__vite__mapDeps\(\[([\d,]*)\]\)/g)) {
        const sheets = match[2] ? match[2].split(",").map((index) => deps[Number(index)]).filter((dep) => dep.endsWith(".css")).map(name) : [];
        loads.set(match[1], sheets.filter((sheet) => sheet.startsWith("styles-")));
      }
    }
    expect(loads.get("Companies")).toEqual(["styles-job-lists"]);
    expect(loads.get("SelfCaptureUpload")).toEqual(["styles-job-lists", "styles-job"]);
    expect(loads.get("CompanyJob")).toEqual(["styles-job-lists", "styles-job", "styles-workspace"]);
    expect(loads.get("Overview")).toEqual([...order, "styles-company-home"]);
    expect(loads.get("PilotOfferSettings")).toEqual([...order, "styles-offer-form"]);
    for (const page of ["Home", "Partners", "Beta", "Login", "BusinessSignUpFlow", "ForgotPassword", "Privacy", "Terms", "AdminJobConsole"]) {
      expect(loads.get(page), page).toEqual([]);
    }
    for (const [page, sheets] of loads) {
      const sets = sheets.filter((sheet) => !last.includes(sheet));
      expect(sets, `${page} gets the sets in order, each with the ones before it`).toEqual(order.slice(0, sets.length));
      for (const sheet of sheets.filter((entry) => last.includes(entry))) {
        expect(sheets.indexOf(sheet), `${page}: ${sheet} after the sets`).toBe(sheets.length - 1);
        expect(sets, `${page}: ${sheet} with the workspace's sets`).toEqual(order);
      }
    }
  });
});
