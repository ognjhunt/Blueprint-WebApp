// @vitest-environment node
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { JOB_KIND_TODAY } from "../../client/src/data/jobKindToday";
import { COMPANIES_NOT_JOINED } from "../../client/src/data/companiesNotJoined";
import {
  CHECKLIST, EXIT_CHANGED, EXIT_ERROR, EXIT_UNCHANGED, adminFilterLine, compare, httpsUrl, main, pageText, readPage,
  report, signalLines, snapshotOf, sourcesToWatch, suggest, type FetchLike, type SourceResult, type WatchSource,
} from "./capability-watch";

const root = path.resolve(__dirname, "../..");

const PAGE = `<!doctype html><html><head><title>Acme</title><style>.x{color:red}</style></head><body>
<nav><a href="/">Home</a><a href="/about">About</a></nav>
<h1>Robots that pack</h1>
<p>Our robot packs 600 units per hour. Rent it for $15 per robot-hour.</p>
<p>Now serving Texas and Ohio.</p>
<p>We love our team &amp; our dogs.</p>
<script>var secret = "$99 per hour";</script>
</body></html>`;

const htmlResponse = (html: string, init: ResponseInit = {}) =>
  new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, ...init });

describe("sourcesToWatch", () => {
  const sources = sourcesToWatch();

  it("lists every cited address, https only and once each", () => {
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) expect(source.url.startsWith("https://"), source.url).toBe(true);
    expect(new Set(sources.map(s => s.url)).size).toBe(sources.length);
    const cited = [
      ...Object.values(JOB_KIND_TODAY).flatMap(entry => entry.examples.map(example => httpsUrl(example.source))),
      ...COMPANIES_NOT_JOINED.map(company => httpsUrl(company.website)),
    ];
    expect(new Set(sources.map(s => s.url))).toEqual(new Set(cited));
  });

  it("normalises a bare host and carries every kind the address is listed for", () => {
    const agility = sources.find(s => s.company === "Agility Robotics");
    expect(agility?.url).toBe("https://agilityrobotics.com/");
    const tutor = sources.find(s => s.company === "Tutor Intelligence");
    expect(tutor?.kinds).toEqual(expect.arrayContaining(["pick_and_place", "palletizing"]));
  });

  it("refuses anything that is not https", () => {
    expect(httpsUrl("http://example.com")).toBeNull();
    expect(httpsUrl("ftp://example.com")).toBeNull();
    expect(httpsUrl("https://user:pw@example.com")).toBeNull();
    expect(httpsUrl("example.com/a")).toBe("https://example.com/a");
  });
});

describe("pageText and signalLines", () => {
  it("drops scripts, styles and tags, decodes entities and keeps blocks on their own lines", () => {
    const text = pageText(PAGE);
    expect(text).not.toMatch(/secret|color:red|<p>|Acme/);
    expect(text).toContain("We love our team & our dogs.");
    expect(text.split("\n")).toContain("Now serving Texas and Ohio.");
  });

  it("keeps lines about money, pace, states and availability, and nothing else", () => {
    const lines = signalLines(pageText(PAGE));
    expect(lines).toEqual([
      "Our robot packs 600 units per hour.",
      "Rent it for $15 per robot-hour.",
      "Now serving Texas and Ohio.",
    ]);
  });

  it("de-duplicates and caps line length and count", () => {
    const long = `${"Deploy ".repeat(80)}now.`;
    const many = Array.from({ length: 300 }, (_, i) => `Customer number ${i} is new.`).join("\n");
    const lines = signalLines(`${long}\n${long}\n${many}`);
    expect(lines[0].length).toBeLessThanOrEqual(300);
    expect(lines.length).toBe(200);
    expect(new Set(lines).size).toBe(lines.length);
  });
});

describe("snapshot and compare", () => {
  it("stores hashes only", () => {
    const snap = snapshotOf(["Rent it for $15 per robot-hour."]);
    expect(snap.lines).toHaveLength(1);
    expect(snap.lines[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(snap.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(snap)).not.toMatch(/robot-hour|\$15/);
  });

  it("reports a first reading, then added lines and a count of lines gone", () => {
    expect(compare(undefined, ["a $1 line"])).toEqual({ first: true, added: [], removed: 0 });
    const before = snapshotOf(["Rent it for $15 per robot-hour.", "Now serving Texas."]);
    expect(compare(before, ["Rent it for $12 per robot-hour.", "Now serving Texas."]))
      .toEqual({ first: false, added: ["Rent it for $12 per robot-hour."], removed: 1 });
    expect(compare(before, ["Rent it for $15 per robot-hour.", "Now serving Texas."]))
      .toEqual({ first: false, added: [], removed: 0 });
  });
});

describe("suggest", () => {
  it.each([
    ["Now from $12 per robot-hour.", ["price"]],
    ["Packs 900 units per hour.", ["pace"]],
    ["Minimum 40 hours a month.", ["minimum"]],
    ["Now serving Arizona.", ["coverage"]],
    ["99.5% uptime across every site.", ["reliability"]],
    ["Available starting March 2027.", ["timing"]],
    ["It now unloads trailers.", ["step"]],
    ["Meet our team.", ["other"]],
  ] as const)("%s → %j", (line, expected) => {
    expect(suggest(line)).toEqual(expected);
  });

  it("can name several conditions for one line", () => {
    expect(suggest("Now serving California from $10 an hour.")).toEqual(expect.arrayContaining(["price", "coverage"]));
  });
});

const source: WatchSource = { url: "https://acme.example/", company: "Acme Robots", kinds: ["packing_kitting"] };

describe("report", () => {
  const changed: SourceResult = {
    source, ok: true, read: "2026-12-21", lines: [],
    comparison: { first: false, added: ["Now from $12 per robot-hour.", "Click [here](https://x.example) <img src=x>"], removed: 2 },
  };
  const unreachable: SourceResult = { source: { ...source, url: "https://gone.example/", company: "Gone" }, ok: false, read: "2026-12-21", reason: "timed out" };
  const text = report([changed, unreachable], "2026-12-21");

  it("names the source, the date read, the kinds, the quotes and the lines gone", () => {
    expect(text).toContain("### Acme Robots");
    expect(text).toContain("- Address: https://acme.example/");
    expect(text).toContain("- Date read: 2026-12-21");
    expect(text).toContain("- Listed for: Packing and kitting");
    expect(text).toContain("> Now from $12 per robot\\-hour.");
    expect(text).toContain("- Lines gone since the last reading: 2");
  });

  it("gives the exact Admin filter for each suggestion", () => {
    expect(adminFilterLine("packing_kitting", "price"))
      .toBe("Admin → Jobs → Private requests: Work = Packing and kitting, Condition = Lower price");
    expect(text).toContain(`- ${adminFilterLine("packing_kitting", "price")}`);
  });

  it("escapes page text so it cannot become a link or HTML", () => {
    expect(text).not.toContain("[here](https://x.example)");
    expect(text).not.toContain("<img");
  });

  it("ends with the fixed checklist, word for word", () => {
    for (const item of CHECKLIST) expect(text).toContain(`- ${item}`);
    expect(CHECKLIST).toEqual([
      "Record for each change: source date, service area, task, units, run length, staffing, price basis, and what changed.",
      "A demonstration is not a local opening. Only say a company serves a state when its own page says so.",
      "Before any price message: verify the terms yourself and compare a full total for the customer's hours, not a rate alone.",
      "Update docs/reference/ai-robot-deployment-companies.md first, then the data files that are checked against it.",
      "Every email is previewed and approved one at a time in Admin. Nothing in this report sends anything.",
    ]);
  });

  it("lists unreachable sources apart, never as a change", () => {
    const [beforeSection, couldNot] = text.split("## Could not read");
    expect(couldNot).toContain("Gone: https://gone.example/ (timed out)");
    expect(beforeSection).not.toContain("Gone");
  });
});

describe("readPage", () => {
  it("follows https redirects and refuses one to http", async () => {
    const calls: string[] = [];
    const fetchImpl: FetchLike = async url => {
      calls.push(url);
      if (url === "https://a.example/") return new Response(null, { status: 301, headers: { location: "/b" } });
      if (url === "https://a.example/b") return htmlResponse("<p>ok</p>");
      return new Response(null, { status: 302, headers: { location: "http://c.example/" } });
    };
    expect(await readPage("https://a.example/", fetchImpl)).toEqual({ ok: true, html: "<p>ok</p>" });
    expect(await readPage("https://z.example/", fetchImpl)).toEqual({ ok: false, reason: "redirected to an address that is not https" });
    expect(calls).toEqual(["https://a.example/", "https://a.example/b", "https://z.example/"]);
  });

  it("sends the generic user agent and never throws", async () => {
    let agent = "";
    const ok = await readPage("https://a.example/", async (_url, init) => {
      agent = new Headers(init?.headers).get("user-agent") ?? "";
      return htmlResponse("x");
    });
    expect(ok.ok).toBe(true);
    expect(agent).toBe("capability-watch");
    expect(await readPage("https://a.example/", async () => { throw new TypeError("fetch failed"); }))
      .toEqual({ ok: false, reason: "could not connect" });
    expect(await readPage("https://a.example/", async () => new Response("no", { status: 503 })))
      .toEqual({ ok: false, reason: "HTTP 503" });
  });

  it("stops reading at the size ceiling", async () => {
    const big = "a".repeat(2_000_000);
    const result = await readPage("https://a.example/", async () => htmlResponse(big));
    expect(result.ok && result.html.length).toBe(1_500_000);
  });
});

describe("main", () => {
  const other = "https://other.example/";
  const sources: WatchSource[] = [source, { url: other, company: "Other", kinds: ["sorting"] }];
  const setup = () => {
    const dir = mkdtempSync(path.join(tmpdir(), "capability-watch-"));
    return { dir, snapshot: path.join(dir, "snap.json"), reportFile: path.join(dir, "out", "report.md") };
  };
  const quiet = { log: () => undefined, error: () => undefined, sleep: async () => undefined, now: () => new Date("2026-12-21T07:00:00Z") };
  const pages = (byUrl: Record<string, string | null>): FetchLike => async url => {
    const html = byUrl[url];
    if (html === null || html === undefined) throw new TypeError("fetch failed");
    return htmlResponse(html);
  };
  const both = { [source.url]: PAGE, [other]: "<p>Now serving Ohio.</p>" };

  it("treats a first reading as no change (exit 0) and writes a hash-only snapshot", async () => {
    const { dir, snapshot, reportFile } = setup();
    writeFileSync(snapshot, readFileSync(path.join(root, "docs/reference/capability-watch.json")));
    const code = await main(["--snapshot", snapshot, "--report", reportFile, "--write"], { ...quiet, cwd: dir, sources, fetch: pages(both) });
    expect(code).toBe(EXIT_UNCHANGED);
    const saved = readFileSync(snapshot, "utf8");
    expect(JSON.parse(saved)).toMatchObject({ version: 1, read: "2026-12-21" });
    expect(Object.keys(JSON.parse(saved).sources)).toEqual([source.url, other]);
    expect(saved).not.toMatch(/serving|Ohio|units|robot-hour|\$15/);
    expect(readFileSync(reportFile, "utf8")).toContain("## First reading");
  });

  it("exits 2 when a source changed, and reports the new line", async () => {
    const { dir, snapshot, reportFile } = setup();
    await main(["--snapshot", snapshot, "--report", reportFile, "--write"], { ...quiet, cwd: dir, sources, fetch: pages(both) });
    const lines: string[] = [];
    const code = await main(["--snapshot", snapshot, "--report", reportFile, "--json"],
      { ...quiet, log: line => lines.push(line), cwd: dir, sources, fetch: pages({ ...both, [source.url]: PAGE.replace("$15", "$12") }) });
    expect(code).toBe(EXIT_CHANGED);
    expect(JSON.parse(lines[0]).changed).toEqual([{ url: source.url, company: "Acme Robots", added: 1, removed: 1 }]);
    expect(lines[0]).not.toContain("$12");
    const text = readFileSync(reportFile, "utf8");
    expect(text).toContain("> Rent it for $12 per robot\\-hour.");
    expect(text).toContain(adminFilterLine("packing_kitting", "price"));
  });

  it("does not count an unreachable source as a change, and keeps its last reading", async () => {
    const { dir, snapshot, reportFile } = setup();
    await main(["--snapshot", snapshot, "--report", reportFile, "--write"], { ...quiet, cwd: dir, sources, fetch: pages(both) });
    const before = JSON.parse(readFileSync(snapshot, "utf8")).sources[other];
    const code = await main(["--snapshot", snapshot, "--report", reportFile, "--write"],
      { ...quiet, cwd: dir, sources, fetch: pages({ [source.url]: PAGE, [other]: null }) });
    expect(code).toBe(EXIT_UNCHANGED);
    expect(JSON.parse(readFileSync(snapshot, "utf8")).sources[other]).toEqual(before);
    expect(readFileSync(reportFile, "utf8")).toContain("## Could not read");
  });

  it("exits 1 when every source is unreachable, on bad arguments and on a broken snapshot", async () => {
    const { dir, snapshot, reportFile } = setup();
    expect(await main(["--snapshot", snapshot, "--report", reportFile, "--write"], { ...quiet, cwd: dir, sources, fetch: pages({}) })).toBe(EXIT_ERROR);
    expect(existsSync(snapshot)).toBe(false);
    expect(await main(["--nope"], { ...quiet, cwd: dir, sources, fetch: pages({}) })).toBe(EXIT_ERROR);
    expect(await main(["--report"], { ...quiet, cwd: dir, sources, fetch: pages({}) })).toBe(EXIT_ERROR);
    writeFileSync(snapshot, "{not json");
    expect(await main(["--snapshot", snapshot], { ...quiet, cwd: dir, sources, fetch: pages(both) })).toBe(EXIT_ERROR);
  });

  it("does not write the snapshot without --write", async () => {
    const { dir, snapshot, reportFile } = setup();
    await main(["--snapshot", snapshot, "--report", reportFile], { ...quiet, cwd: dir, sources, fetch: pages(both) });
    expect(existsSync(snapshot)).toBe(false);
  });
});

describe("seed snapshot", () => {
  it("is committed empty", () => {
    expect(JSON.parse(readFileSync(path.join(root, "docs/reference/capability-watch.json"), "utf8")))
      .toEqual({ version: 1, read: null, sources: {} });
  });
});
