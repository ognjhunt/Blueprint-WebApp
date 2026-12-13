// @vitest-environment jsdom
/**
 * The build's preload helper (`preloadInSlices.ts`, which `vite.config.ts` puts in place of Vite's): the same links as
 * Vite's helper, in the same order, appended from one queue in slices of `PRELOAD_SLICE_BUDGET_MS`. The build is
 * checked to use it in `build-output.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Helper = typeof import("@/app/preloadInSlices");

// The helper keeps its queue and the addresses it has seen for the page's life: each test loads it afresh.
async function freshHelper(): Promise<Helper> {
  vi.resetModules();
  return import("@/app/preloadInSlices");
}

/** What each append costs on the fake clock `performance.now()` reads. */
let appendCost = 0;
let clock = 0;
/** The yields the helper is waiting on, oldest first: a test resumes each in turn. */
let yields: Array<() => void> = [];
let schedulerYield: ReturnType<typeof vi.fn<() => Promise<void>>>;

const hrefs = () => [...document.head.querySelectorAll("link")].map((link) => link.getAttribute("href"));
const linkTo = (href: string, rel = "stylesheet") => document.head.querySelector<HTMLLinkElement>(`link[href="${href}"][rel="${rel}"]`)!;
/** Runs every pending promise callback: a task of its own comes after them. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function resumeAfterYield() {
  const resume = yields.shift();
  expect(resume, "the helper is waiting on a yield").toBeDefined();
  resume!();
  await settle();
}

async function resumeEveryYield() {
  while (yields.length > 0) await resumeAfterYield();
}

beforeEach(() => {
  document.head.innerHTML = "";
  appendCost = 0;
  clock = 0;
  yields = [];
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  const append = Node.prototype.appendChild;
  vi.spyOn(document.head, "appendChild").mockImplementation(function appendAndTakeTime<T extends Node>(this: HTMLHeadElement, node: T): T {
    clock += appendCost;
    return append.call(this, node) as T;
  });
  schedulerYield = vi.fn(() => new Promise<void>((resolve) => yields.push(resolve)));
  vi.stubGlobal("scheduler", { yield: schedulerYield });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(performance, "getEntriesByName");
  document.head.innerHTML = "";
});

/**
 * The helper's own module, which the build puts in the entry chunk: the file it reads Resource Timing for. Through a
 * variable: Vite rewrites `new URL("…", import.meta.url)` into an asset's address on the test page.
 */
const thisFile = import.meta.url;
const helperUrl = new URL("../../src/app/preloadInSlices.ts", thisFile).href;

/**
 * Gives `performance` the Resource Timing a browser would report for the helper's module (jsdom has none, as a page
 * without the API): `null` for no entry.
 */
function stubHelperTiming(timing: { transferSize: number; encodedBodySize: number; decodedBodySize: number } | null) {
  const getEntriesByName = vi.fn((name: string, type?: string) =>
    timing && name === helperUrl && (type === undefined || type === "resource") ? [{ name, entryType: "resource", ...timing }] : [],
  );
  Object.defineProperty(performance, "getEntriesByName", { configurable: true, value: getEntriesByName });
  return getEntriesByName;
}

describe("the build's preload helper", () => {
  it("adds the links Vite's helper adds", async () => {
    const { __vitePreload } = await freshHelper();
    document.head.innerHTML = '<meta property="csp-nonce" nonce="n-1">';
    const loading = __vitePreload(() => Promise.resolve("page"), ["assets/Page-a1.js", "assets/styles-job-b2.css"]);
    const script = linkTo("/assets/Page-a1.js", "modulepreload");
    expect(script.as).toBe("script");
    expect(script.crossOrigin).toBe("");
    expect(script.getAttribute("nonce")).toBe("n-1");
    const sheet = linkTo("/assets/styles-job-b2.css");
    expect(sheet.as).toBeFalsy();
    expect(sheet.crossOrigin).toBe("");
    expect(sheet.getAttribute("nonce")).toBe("n-1");
    sheet.dispatchEvent(new Event("load"));
    await expect(loading).resolves.toBe("page");
  });

  it("appends every call's links from one queue: the calls in order, each call's files in order", async () => {
    const { __vitePreload, PRELOAD_SLICE_BUDGET_MS } = await freshHelper();
    appendCost = PRELOAD_SLICE_BUDGET_MS; // one link per slice
    const first = __vitePreload(() => Promise.resolve("first"), ["assets/A-a1.js", "assets/styles-job-lists-a2.css", "assets/shared-a3.js"]);
    const second = __vitePreload(() => Promise.resolve("second"), ["assets/B-b1.js", "assets/shared-a3.js", "assets/styles-job-b2.css"]);
    expect(hrefs()).toEqual(["/assets/A-a1.js"]);
    await resumeEveryYield();
    expect(hrefs()).toEqual([
      "/assets/A-a1.js",
      "/assets/styles-job-lists-a2.css",
      "/assets/shared-a3.js",
      "/assets/B-b1.js",
      "/assets/styles-job-b2.css",
    ]);
    expect(schedulerYield).toHaveBeenCalledTimes(4);
    linkTo("/assets/styles-job-lists-a2.css").dispatchEvent(new Event("load"));
    linkTo("/assets/styles-job-b2.css").dispatchEvent(new Event("load"));
    await expect(first).resolves.toBe("first");
    await expect(second).resolves.toBe("second");
  });

  it("appends in slices of its budget, yielding between them, when each append takes time", async () => {
    const { __vitePreload, PRELOAD_SLICE_BUDGET_MS } = await freshHelper();
    appendCost = PRELOAD_SLICE_BUDGET_MS / 2; // two links per slice
    const deps = ["assets/p1-x.js", "assets/p2-x.js", "assets/p3-x.js", "assets/p4-x.js", "assets/p5-x.js", "assets/p6-x.js"];
    const baseModule = vi.fn(() => Promise.resolve("page"));
    const loading = __vitePreload(baseModule, deps);
    // The first slice runs inside the call.
    expect(hrefs()).toEqual(["/assets/p1-x.js", "/assets/p2-x.js"]);
    expect(schedulerYield).toHaveBeenCalledTimes(1);
    await resumeAfterYield();
    expect(hrefs()).toHaveLength(4);
    expect(baseModule).not.toHaveBeenCalled();
    await resumeAfterYield();
    expect(hrefs()).toEqual(deps.map((dep) => `/${dep}`));
    expect(yields).toHaveLength(0);
    expect(schedulerYield).toHaveBeenCalledTimes(2);
    await expect(loading).resolves.toBe("page");
    expect(baseModule).toHaveBeenCalledTimes(1);
  });

  it("appends every link in the call, with no yield, when the appends are cheap", async () => {
    const { __vitePreload } = await freshHelper();
    const deps = ["assets/p1-x.js", "assets/p2-x.js", "assets/p3-x.js", "assets/p4-x.js", "assets/p5-x.js", "assets/p6-x.js"];
    const order: string[] = [];
    setTimeout(() => order.push("next task"), 0);
    const loading = __vitePreload(() => {
      order.push("module");
      return Promise.resolve("page");
    }, deps);
    expect(hrefs()).toEqual(deps.map((dep) => `/${dep}`));
    await expect(loading).resolves.toBe("page");
    expect(order).toEqual(["module"]);
    expect(schedulerYield).not.toHaveBeenCalled();
  });

  it("yields with a task of its own where the browser has no scheduler.yield", async () => {
    const { __vitePreload, PRELOAD_SLICE_BUDGET_MS } = await freshHelper();
    vi.stubGlobal("scheduler", undefined);
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    appendCost = PRELOAD_SLICE_BUDGET_MS;
    const loading = __vitePreload(() => Promise.resolve("page"), ["assets/p1-x.js", "assets/p2-x.js", "assets/p3-x.js"]);
    expect(hrefs()).toEqual(["/assets/p1-x.js"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(hrefs()).toEqual(["/assets/p1-x.js", "/assets/p2-x.js"]);
    await vi.runAllTimersAsync();
    expect(hrefs()).toEqual(["/assets/p1-x.js", "/assets/p2-x.js", "/assets/p3-x.js"]);
    await expect(loading).resolves.toBe("page");
  });

  it("imports a module only once every link it needs is in, including links an earlier call queued", async () => {
    const { __vitePreload, PRELOAD_SLICE_BUDGET_MS } = await freshHelper();
    appendCost = PRELOAD_SLICE_BUDGET_MS; // one link per slice
    const linksSeenBy: Record<string, Array<string | null>> = {};
    const page = (name: string) =>
      vi.fn(() => {
        linksSeenBy[name] = hrefs();
        return Promise.resolve(name);
      });
    const first = page("first");
    const second = page("second");
    const third = page("third");
    const firstLoading = __vitePreload(first, ["assets/a1-x.js", "assets/a2-x.js", "assets/a3-x.js"]);
    // Every file of the second is the first's last one, queued and not in yet: marked seen, it still waits for it.
    const secondLoading = __vitePreload(second, ["assets/a3-x.js"]);
    // The third's file is in already: it does not wait for the rest of the queue.
    const thirdLoading = __vitePreload(third, ["assets/a1-x.js"]);
    await settle();
    expect(hrefs()).toEqual(["/assets/a1-x.js"]);
    expect(third).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    await resumeAfterYield();
    expect(hrefs()).toEqual(["/assets/a1-x.js", "/assets/a2-x.js"]);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    await resumeAfterYield();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(linksSeenBy.first).toEqual(["/assets/a1-x.js", "/assets/a2-x.js", "/assets/a3-x.js"]);
    expect(linksSeenBy.second).toContain("/assets/a3-x.js");
    await expect(Promise.all([firstLoading, secondLoading, thirdLoading])).resolves.toEqual(["first", "second", "third"]);
  });

  it("waits for its own stylesheets to load before importing, as Vite's helper does", async () => {
    const { __vitePreload } = await freshHelper();
    const baseModule = vi.fn(() => Promise.resolve("page"));
    const loading = __vitePreload(baseModule, ["assets/Page-x.js", "assets/styles-job-x.css"]);
    await settle();
    expect(baseModule).not.toHaveBeenCalled();
    linkTo("/assets/styles-job-x.css").dispatchEvent(new Event("load"));
    await expect(loading).resolves.toBe("page");
  });

  it("adds no link twice: not one it has added, nor one already in the page", async () => {
    const { __vitePreload } = await freshHelper();
    document.head.innerHTML = [
      '<link rel="modulepreload" crossorigin href="/assets/InPage-x.js">',
      // A stylesheet counts only as a stylesheet link: a preload of it is not one.
      '<link rel="preload" as="style" href="/assets/preloaded-x.css">',
      '<link rel="stylesheet" crossorigin href="/assets/styles-in-page-x.css">',
    ].join("");
    const deps = ["assets/InPage-x.js", "assets/preloaded-x.css", "assets/styles-in-page-x.css", "assets/New-x.js"];
    const first = __vitePreload(() => Promise.resolve("first"), deps);
    expect(hrefs()).toEqual([
      "/assets/InPage-x.js",
      "/assets/preloaded-x.css",
      "/assets/styles-in-page-x.css",
      "/assets/preloaded-x.css",
      "/assets/New-x.js",
    ]);
    linkTo("/assets/preloaded-x.css").dispatchEvent(new Event("load"));
    await expect(first).resolves.toBe("first");
    // Everything is seen: nothing is added, nothing waited for, no yield.
    const order: string[] = [];
    setTimeout(() => order.push("next task"), 0);
    const second = __vitePreload(() => {
      order.push("module");
      return Promise.resolve("second");
    }, deps);
    await expect(second).resolves.toBe("second");
    expect(order).toEqual(["module"]);
    expect(hrefs()).toHaveLength(5);
    expect(schedulerYield).not.toHaveBeenCalled();
  });

  it("reports a stylesheet that fails as vite:preloadError, and throws unless the event is prevented", async () => {
    const { __vitePreload } = await freshHelper();
    const reported: Array<Event & { payload?: unknown }> = [];
    const listener = (event: Event) => reported.push(event);
    window.addEventListener("vite:preloadError", listener);
    try {
      const baseModule = vi.fn(() => Promise.resolve("page"));
      const failing = __vitePreload(baseModule, ["assets/Page-x.js", "assets/broken-x.css"]);
      linkTo("/assets/broken-x.css").dispatchEvent(new Event("error"));
      await expect(failing).rejects.toThrow("Unable to preload CSS for /assets/broken-x.css");
      expect(baseModule).not.toHaveBeenCalled();
      expect(reported).toHaveLength(1);
      expect(reported[0].cancelable).toBe(true);
      expect((reported[0].payload as Error).message).toBe("Unable to preload CSS for /assets/broken-x.css");

      window.addEventListener("vite:preloadError", (event) => event.preventDefault(), { once: true });
      const prevented = __vitePreload(baseModule, ["assets/broken-y.css"]);
      linkTo("/assets/broken-y.css").dispatchEvent(new Event("error"));
      await expect(prevented).resolves.toBe("page");
      expect(baseModule).toHaveBeenCalledTimes(1);
      expect(reported).toHaveLength(2);
    } finally {
      window.removeEventListener("vite:preloadError", listener);
    }
  });

  it("reports a module that fails to import the same way", async () => {
    const { __vitePreload } = await freshHelper();
    const reported: Event[] = [];
    const listener = (event: Event) => reported.push(event);
    window.addEventListener("vite:preloadError", listener);
    try {
      const failure = new Error("Failed to fetch dynamically imported module");
      await expect(__vitePreload(() => Promise.reject(failure), ["assets/Page-x.js"])).rejects.toBe(failure);
      expect(reported).toHaveLength(1);
    } finally {
      window.removeEventListener("vite:preloadError", listener);
    }
  });

  it("with no files to add, imports at once, with no yield", async () => {
    const { __vitePreload } = await freshHelper();
    const order: string[] = [];
    setTimeout(() => order.push("next task"), 0);
    const module = (name: string) => () => {
      order.push(name);
      return Promise.resolve(name);
    };
    await expect(__vitePreload(module("empty"), [])).resolves.toBe("empty");
    await expect(__vitePreload(module("none"))).resolves.toBe("none");
    expect(order).toEqual(["empty", "none"]);
    expect(hrefs()).toEqual([]);
    expect(schedulerYield).not.toHaveBeenCalled();
  });
});

// From the cache, each append compiles its module in the call's task (main.tsx calls it while the entry module runs),
// so the first slice waits for a yield; opened cold, an append only starts a request, so it runs inside the call.
describe("the build's preload helper, by where the page's files come from", () => {
  it("from the cache, appends no link inside the call: the links go in after a yield, in the same order, before the import", async () => {
    const getEntriesByName = stubHelperTiming({ transferSize: 0, encodedBodySize: 5_000, decodedBodySize: 12_000 });
    const { __vitePreload, PRELOAD_SLICE_BUDGET_MS } = await freshHelper();
    appendCost = PRELOAD_SLICE_BUDGET_MS; // one link per slice
    const linksSeenBy: Record<string, Array<string | null>> = {};
    const page = (name: string) =>
      vi.fn(() => {
        linksSeenBy[name] = hrefs();
        return Promise.resolve(name);
      });
    const first = page("first");
    const second = page("second");
    const firstLoading = __vitePreload(first, ["assets/A-a1.js", "assets/styles-job-a2.css", "assets/shared-a3.js"]);
    const secondLoading = __vitePreload(second, ["assets/B-b1.js", "assets/shared-a3.js"]);
    expect(getEntriesByName).toHaveBeenCalledWith(helperUrl, "resource");
    expect(hrefs()).toEqual([]);
    expect(schedulerYield).toHaveBeenCalledTimes(1);
    await settle();
    expect(hrefs()).toEqual([]);
    await resumeAfterYield();
    expect(hrefs()).toEqual(["/assets/A-a1.js"]);
    await resumeEveryYield();
    const all = ["/assets/A-a1.js", "/assets/styles-job-a2.css", "/assets/shared-a3.js", "/assets/B-b1.js"];
    expect(hrefs()).toEqual(all);
    expect(schedulerYield).toHaveBeenCalledTimes(4);
    // The second's files are all in; the first still waits for its stylesheet.
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    linkTo("/assets/styles-job-a2.css").dispatchEvent(new Event("load"));
    await expect(Promise.all([firstLoading, secondLoading])).resolves.toEqual(["first", "second"]);
    expect(linksSeenBy).toEqual({ first: all, second: all });
  });

  it.each([
    ["fetched over the network", { transferSize: 5_300, encodedBodySize: 5_000, decodedBodySize: 12_000 }],
    ["with no timing for it", null],
    ["timed with no sizes, as a file from another origin is", { transferSize: 0, encodedBodySize: 0, decodedBodySize: 0 }],
  ])("with the helper's module %s, runs the first slice inside the call", async (_, timing) => {
    stubHelperTiming(timing);
    const { __vitePreload, PRELOAD_SLICE_BUDGET_MS } = await freshHelper();
    appendCost = PRELOAD_SLICE_BUDGET_MS / 2; // two links per slice
    const deps = ["assets/p1-x.js", "assets/p2-x.js", "assets/p3-x.js", "assets/p4-x.js"];
    const loading = __vitePreload(() => Promise.resolve("page"), deps);
    expect(hrefs()).toEqual(["/assets/p1-x.js", "/assets/p2-x.js"]);
    expect(schedulerYield).toHaveBeenCalledTimes(1);
    await resumeEveryYield();
    expect(hrefs()).toEqual(deps.map((dep) => `/${dep}`));
    await expect(loading).resolves.toBe("page");
  });

  it("decides once per page, at the first call that appends", async () => {
    const getEntriesByName = stubHelperTiming({ transferSize: 0, encodedBodySize: 5_000, decodedBodySize: 12_000 });
    const { __vitePreload } = await freshHelper();
    expect(getEntriesByName).not.toHaveBeenCalled();
    const first = __vitePreload(() => Promise.resolve("first"), ["assets/A-x.js"]);
    expect(hrefs()).toEqual([]);
    await resumeEveryYield();
    await expect(first).resolves.toBe("first");
    const second = __vitePreload(() => Promise.resolve("second"), ["assets/B-x.js"]);
    expect(hrefs()).toEqual(["/assets/A-x.js"]);
    await resumeEveryYield();
    await expect(second).resolves.toBe("second");
    expect(hrefs()).toEqual(["/assets/A-x.js", "/assets/B-x.js"]);
    expect(getEntriesByName).toHaveBeenCalledTimes(1);
  });
});
