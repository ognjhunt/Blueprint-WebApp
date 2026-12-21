import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import YourJobs from "@/pages/YourJobs";
import { OPEN_JOB_FAILED, YOUR_JOBS_LINK_ENDED } from "@/lib/siteJobs";

vi.mock("wouter", () => ({ useParams: () => ({ token: "tok" }) }));
vi.mock("@/components/site/MinimalSiteLayout", () => ({ MinimalSiteLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/lib/helmet", () => ({ Helmet: () => null }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const jobs = ["a", "b"].map(id => ({ id, sentence: `Job ${id}`, place: "", status: { kind: "posted" } }));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const list = (open: () => Response | Promise<Response>) => vi.fn(async (_url: string, init?: RequestInit) =>
  init?.method === "POST" ? open() : json({ jobs }));
const buttons = () => screen.getAllByRole("button", { name: /^Open/ });

it("opens once on a double press, and works again when the browser restores the page", async () => {
  const fetcher = list(() => new Promise<Response>(() => undefined));
  vi.stubGlobal("fetch", fetcher);
  render(<YourJobs />);
  await screen.findByText("Job a");
  fireEvent.click(buttons()[0]);
  fireEvent.click(buttons()[0]);
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  await act(async () => { window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })); });
  for (const button of buttons()) expect(button).toBeEnabled();
  expect(screen.getByText("Job a")).toBeVisible();
});

it.each([[{ code: "poster_jobs_link_invalid" }, true], [{}, false]])("reads a 404 on Open by its code (%o)", async (body, ended) => {
  vi.stubGlobal("fetch", list(() => json(body, 404)));
  render(<YourJobs />);
  await screen.findByText("Job a");
  fireEvent.click(buttons()[0]);
  expect(await screen.findByText(ended ? YOUR_JOBS_LINK_ENDED : OPEN_JOB_FAILED)).toBeVisible();
  expect(screen.queryByText("Job b") === null).toBe(ended);
});
