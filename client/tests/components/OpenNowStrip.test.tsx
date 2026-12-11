import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { OPEN_NOW_LABEL, OpenNowStrip, openNowMeta } from "@/components/site/OpenNowStrip";
import { robotsInLine } from "@/lib/publicJobs";

const slug = `j-${"1".padStart(32, "0")}`;
const job = { slug, title: "Move a capsule into a container", kind: "Move materials", kindKey: "pick_and_place", robot: "Any kind of robot", robotKinds: [],
  state: "Maryland", stateCode: "MD", summary: "Move a capsule from one side of the table into a small container.", facts: [{ label: "Weight", value: "Under 10 g" }],
  postedOn: "2026-12-09", postedAgo: "Posted 2 days ago" };
const list = (jobs: unknown[]) => ({ total: jobs.length, page: 1, pages: 1, jobs, moreForApprovedCompanies: 0, filters: { robots: [], states: [] } });

/** The browser's idle callback, held until the test lets it run. */
function holdIdle() {
  const queued: Array<() => void> = [];
  vi.stubGlobal("requestIdleCallback", (work: () => void) => { queued.push(work); return queued.length; });
  vi.stubGlobal("cancelIdleCallback", () => undefined);
  return { run: () => act(async () => { for (const work of queued.splice(0)) work(); await new Promise(resolve => setTimeout(resolve, 0)); }) };
}

describe("the home page's Open now strip", () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("asks for nothing until the page is idle, then shows the newest public job as Find jobs words it, and nothing else of it", async () => {
    const idle = holdIdle();
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify(list([job])), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<OpenNowStrip />);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "See open jobs" })).toHaveAttribute("href", "/jobs");
    expect(container).not.toHaveTextContent(OPEN_NOW_LABEL);
    await idle.run();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new URL(fetchMock.mock.calls[0][0], "http://x").pathname).toBe("/jobs.json");
    expect(await screen.findByRole("link", { name: "Move a capsule into a container" })).toHaveAttribute("href", `/jobs/${slug}`);
    expect(screen.getByRole("region", { name: OPEN_NOW_LABEL })).toHaveTextContent("Any kind of robot, Maryland, posted 2 days ago");
    // Only the title, kind of robot, state and age: not the site's words or its answers, no price, never "pilot".
    expect(container).not.toHaveTextContent(/capsule from one side|Under 10 g|\$|pilot/i);
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("keeps only See open jobs when no job has a public page or the read fails", async () => {
    for (const respond of [async () => new Response(JSON.stringify(list([])), { status: 200 }), async () => new Response("", { status: 500 }),
      async () => { throw new Error("offline"); }]) {
      const idle = holdIdle();
      vi.stubGlobal("fetch", vi.fn(respond));
      const { container } = render(<OpenNowStrip />);
      await idle.run();
      expect(screen.getAllByRole("link").map(link => link.textContent)).toEqual(["See open jobs"]);
      expect(container).not.toHaveTextContent(OPEN_NOW_LABEL);
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it("words the meta line as the Find jobs card does, leaving out what is missing", () => {
    expect(openNowMeta({ robot: "Fixed arm", state: "Ohio", postedAgo: "Posted today" })).toBe("Fixed arm, Ohio, posted today");
    expect(openNowMeta({ robot: "Fixed arm", state: "Ohio", postedAgo: "" })).toBe("Fixed arm, Ohio");
  });

  it("reads several kinds of robot as alternatives, so their commas do not run into the line's", () => {
    expect(robotsInLine("Any kind of robot")).toBe("Any kind of robot");
    expect(robotsInLine("Fixed robot arm, Humanoid")).toBe("Fixed robot arm or humanoid");
    expect(robotsInLine("Fixed robot arm, Collaborative arm (cobot), Humanoid on wheels"))
      .toBe("Fixed robot arm, collaborative arm (cobot) or humanoid on wheels");
    expect(openNowMeta({ robot: "Fixed robot arm, Humanoid", state: "Texas", postedAgo: "Posted 3 days ago" }))
      .toBe("Fixed robot arm or humanoid, Texas, posted 3 days ago");
  });
});
