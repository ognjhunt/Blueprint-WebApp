/**
 * A press made on a built page before its scripts run (`client/index.html`'s second script, `app/earlyPresses.tsx`):
 * the browser used to send the form itself, which reloaded "/" without the typed words and the ad's tags, or posted
 * Sign in to an address that answers "Not Found".
 */
import { readFileSync } from "node:fs";
import { act } from "@testing-library/react";
import { lazy, Suspense, useState, useRef } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PageLive } from "@/app/earlyPresses";
import { useTypedBeforeReady } from "@/lib/useTypedBeforeReady";

const guard = [...readFileSync("client/index.html", "utf8").matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(match => match[1]).find(script => script.includes("__presses"))!;

const sent = vi.fn();
// The page is built on the server, where React warns of every layout effect.
const consoleError = console.error;
const example = vi.fn();

function Page() {
  const [words, setWords] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  useTypedBeforeReady(box, setWords);
  return (
    <>
      <form onSubmit={event => { event.preventDefault(); sent(words); }}>
        <textarea ref={box} value={words} onChange={event => setWords(event.target.value)} />
        <button type="button" onClick={example}>Example</button>
        <button type="submit">Check my job</button>
      </form>
      <a href="#elsewhere"><span>A link</span></a>
    </>
  );
}

let root: Root | undefined;
let listeners: [EventTarget, string, EventListenerOrEventListenerObject, unknown][] = [];

/** Puts the built page on screen and runs the guard, as the browser does before the app's script. */
function builtPage() {
  document.body.innerHTML = `<div id="root">${renderToString(<Suspense fallback="Loading"><Page /><PageLive /></Suspense>)}</div>`;
  for (const target of [document, window] as EventTarget[]) {
    const add = target.addEventListener.bind(target);
    vi.spyOn(target, "addEventListener").mockImplementation((type: string, listener: any, options?: any) => {
      listeners.push([target, type, listener, options]);
      add(type, listener, options);
    });
  }
  new Function(guard)();
  vi.mocked(document.addEventListener).mockRestore();
  vi.mocked(window.addEventListener).mockRestore();
}

/** The app arrives: the page's own code resolves after a moment, then React hydrates the markup on screen. */
async function appArrives() {
  const Lazy = lazy(async () => { await new Promise(resolve => setTimeout(resolve, 10)); return { default: Page }; });
  window.__presses!.clear();
  await act(async () => {
    root = hydrateRoot(document.getElementById("root")!, <Suspense fallback="Loading"><Lazy /><PageLive /></Suspense>);
  });
  // Twice: the page's effects run as the first wait ends, and the held press a tick after them.
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
}

const submitButton = () => document.querySelector<HTMLButtonElement>("button[type=submit]")!;

function type(words: string) {
  const box = document.querySelector("textarea")!;
  box.value = words;
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  document.documentElement.removeAttribute("data-own-page");
  sent.mockClear();
  example.mockClear();
  console.error = (...args: unknown[]) => { if (!String(args[0]).includes("useLayoutEffect does nothing on the server")) consoleError(...args); };
});
afterEach(() => {
  console.error = consoleError;
  act(() => root?.unmount());
  root = undefined;
  window.__presses?.clear();
  for (const [target, name, listener, options] of listeners) target.removeEventListener(name, listener, options as any);
  listeners = [];
  delete window.__presses;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("a press before the app is running", () => {
  it("is not sent by the browser, and is made once, with the words, when the page is live", async () => {
    builtPage();
    const native = vi.fn((event: Event) => event.defaultPrevented);
    document.body.addEventListener("submit", native);
    type("We pack mixed orders");
    submitButton().click();
    submitButton().click();
    expect(native.mock.results.map(result => result.value)).toEqual([true, true]);
    expect(sent).not.toHaveBeenCalled();

    await appArrives();
    expect(sent.mock.calls).toEqual([["We pack mixed orders"]]);
    expect(document.querySelector("textarea")!.value).toBe("We pack mixed orders");
    window.__presses!.replay();
    expect(sent).toHaveBeenCalledTimes(1);

    // Once live, a press is the app's alone.
    await act(async () => { submitButton().click(); });
    expect(sent).toHaveBeenCalledTimes(2);
    document.body.removeEventListener("submit", native);
  });

  it("makes the last button pressed, an example or a menu as well as a form's", async () => {
    builtPage();
    document.querySelector<HTMLButtonElement>("button[type=button]")!.click();
    await appArrives();
    expect(example).toHaveBeenCalledTimes(1);
    expect(sent).not.toHaveBeenCalled();
  });

  it("is dropped when they go on writing after it", async () => {
    builtPage();
    type("We pack");
    submitButton().click();
    type("We pack mixed orders");
    await appArrives();
    expect(sent).not.toHaveBeenCalled();
    expect(document.querySelector("textarea")!.value).toBe("We pack mixed orders");
  });

  it("is not made again when React took the element up during the press and answered it", async () => {
    builtPage();
    const button = document.querySelector<HTMLButtonElement>("button[type=button]")!;
    // As React's synchronous hydration on a press: the element is React's by the time the press bubbles past it.
    button.addEventListener("click", () => { (button as any).__reactProps$now = {}; }, { once: true });
    button.click();
    await appArrives();
    expect(example).not.toHaveBeenCalled();
  });

  it("leaves links to the browser", async () => {
    builtPage();
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    document.querySelector("a span")!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
    await appArrives();
    expect(sent).not.toHaveBeenCalled();
  });

  it("says the page did not load when its script fails, and keeps the words", () => {
    builtPage();
    type("We pack mixed orders");
    const script = document.createElement("script");
    script.type = "module";
    document.head.appendChild(script);
    script.dispatchEvent(new Event("error"));
    script.remove();
    expect(document.querySelector("[role=alert]")).toBeNull();
    const native = vi.fn((event: Event) => event.defaultPrevented);
    document.body.addEventListener("submit", native);
    submitButton().click();
    expect(native.mock.results[0].value).toBe(true);
    expect(document.querySelector("[role=alert]")!.textContent).toBe("This page did not finish loading. Reload it to try again.");
    expect(document.getElementById("root")!.contains(document.querySelector("[role=alert]"))).toBe(false);
    expect(document.querySelector("textarea")!.value).toBe("We pack mixed orders");
    document.body.removeEventListener("submit", native);
  });

  it("says so after half a minute of waiting, and still makes the press if the app arrives", async () => {
    vi.useFakeTimers();
    builtPage();
    submitButton().click();
    expect(document.querySelector("[role=alert]")).toBeNull();
    vi.advanceTimersByTime(30_000);
    expect(document.querySelector("[role=alert]")).not.toBeNull();
    vi.useRealTimers();
    await appArrives();
    expect(document.querySelector("[role=alert]")).toBeNull();
    expect(sent).toHaveBeenCalledTimes(1);
  });
});

describe("a link from an email to /post", () => {
  afterEach(() => { window.history.replaceState(null, "", "/"); delete (window as any).__fullshiftReview; });

  it("hides the built form until the page it opens is drawn", async () => {
    for (const set of [() => window.history.replaceState(null, "", "/post#stop-updates"),
      () => { (window as any).__fullshiftReview = "ab".repeat(32); }]) {
      set();
      builtPage();
      expect(document.documentElement.hasAttribute("data-own-page")).toBe(true);
      window.__presses!.replay();
      expect(document.documentElement.hasAttribute("data-own-page")).toBe(false);
      window.history.replaceState(null, "", "/");
      delete (window as any).__fullshiftReview;
    }
  });

  it("shows the page, and says it did not load, when its script fails", () => {
    window.history.replaceState(null, "", "/post#stop-updates");
    builtPage();
    window.__presses!.fail();
    expect(document.documentElement.hasAttribute("data-own-page")).toBe(false);
    expect(document.querySelector("[role=alert]")).not.toBeNull();
  });

  it("leaves the plain form alone", () => {
    for (const address of ["/post", "/post?job=packing", "/#stop-updates"]) {
      window.history.replaceState(null, "", address);
      builtPage();
      expect(document.documentElement.hasAttribute("data-own-page"), address).toBe(false);
    }
  });
});
