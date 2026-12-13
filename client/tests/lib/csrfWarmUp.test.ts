import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const warmCsrfToken = vi.fn();
const idleTasks: Array<() => void> = [];
vi.mock("@/lib/csrf", () => ({ warmCsrfToken }));
vi.mock("@/lib/idleTask", () => ({
  schedulePostLoadIdleTask: (task: () => void) => { idleTasks.push(task); return () => {}; },
}));

const isAppPage = (pathname: string) => pathname.startsWith("/settings");
const runIdle = () => idleTasks.splice(0).forEach((task) => task());

beforeEach(async () => {
  vi.resetModules();
  warmCsrfToken.mockClear();
  idleTasks.length = 0;
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});
// Take back the listeners each install adds, so the tests stay apart.
const added: Array<[EventTarget, string, EventListenerOrEventListenerObject]> = [];
const record = (target: EventTarget) => {
  const add = target.addEventListener.bind(target);
  vi.spyOn(target, "addEventListener").mockImplementation((type, listener, options) => {
    added.push([target, type, listener!]);
    add(type, listener, options);
  });
};
beforeEach(() => { record(window); record(document); });
afterEach(() => {
  for (const [target, type, listener] of added.splice(0)) target.removeEventListener(type, listener);
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

async function install(path: string, predicate = isAppPage) {
  window.history.replaceState(null, "", path);
  const { installCsrfWarmUp } = await import("@/lib/csrfWarmUp");
  installCsrfWarmUp(predicate);
}

describe("CSRF warm-up wiring", () => {
  it("reads nothing on a plain view of a public page, or on focus of a non-editable control", async () => {
    await install("/");
    document.body.innerHTML = `<button>Post</button><a href="/jobs">Jobs</a>`;
    document.querySelector("button")!.focus();
    document.querySelector("a")!.focus();
    runIdle();
    expect(idleTasks).toHaveLength(0);
    expect(warmCsrfToken).not.toHaveBeenCalled();
  });

  it("warms once, on the first focus of an editable control", async () => {
    await install("/post");
    document.body.innerHTML = `<input id="a"><textarea id="b"></textarea>`;
    document.getElementById("a")!.focus();
    document.getElementById("b")!.focus();
    expect(warmCsrfToken).toHaveBeenCalledTimes(1);
  });

  it("warms when idle after load on an app page", async () => {
    await install("/settings");
    expect(warmCsrfToken).not.toHaveBeenCalled();
    runIdle();
    expect(warmCsrfToken).toHaveBeenCalledTimes(1);
  });

  it("warms after an in-page navigation to an app page, and not after one to a public page", async () => {
    await install("/");
    window.history.pushState(null, "", "/jobs");
    window.dispatchEvent(new Event("pushState"));
    runIdle();
    expect(warmCsrfToken).not.toHaveBeenCalled();
    window.history.pushState(null, "", "/settings/deployment-offer");
    window.dispatchEvent(new Event("pushState"));
    runIdle();
    expect(warmCsrfToken).toHaveBeenCalledTimes(1);
  });

  it("skips the idle read when the visitor has already left the app page (a signed-out redirect)", async () => {
    await install("/settings");
    window.history.replaceState(null, "", "/sign-in");
    window.dispatchEvent(new Event("replaceState"));
    runIdle();
    expect(warmCsrfToken).not.toHaveBeenCalled();
  });
});

// What main.tsx passes: the route table's `warmsCsrfWhenIdle`.
describe("CSRF warm-up with the route table's pages", () => {
  const installAt = async (path: string) => {
    const { warmsCsrfWhenIdle } = await import("@/app/routes");
    await install(path, warmsCsrfWhenIdle);
  };

  it("warms when idle after load on the site's job page, whose presses are buttons", async () => {
    await installAt("/capture-upload/owner-token");
    document.body.innerHTML = `<button>Accept</button>`;
    document.querySelector("button")!.focus();
    expect(warmCsrfToken).not.toHaveBeenCalled();
    runIdle();
    expect(warmCsrfToken).toHaveBeenCalledTimes(1);
  });

  it.each(["/", "/jobs", "/post", "/companies", "/your-jobs/owner-token", "/sign-in"])(
    "reads nothing on a plain view of another public page: %s",
    async (path) => {
      await installAt(path);
      expect(idleTasks).toHaveLength(0);
      runIdle();
      expect(warmCsrfToken).not.toHaveBeenCalled();
    },
  );

  it.each(["/app", "/settings", "/settings/deployment-offer"])(
    "still warms when idle after load on a signed-in page: %s",
    async (path) => {
      await installAt(path);
      runIdle();
      expect(warmCsrfToken).toHaveBeenCalledTimes(1);
    },
  );
});
