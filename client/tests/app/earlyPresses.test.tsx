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

/** The forms the browser is about to send, seen before the guard. */
function watchForms() {
  const forms: Event[] = [], watch = (event: Event) => { forms.push(event); };
  window.addEventListener("submit", watch, true);
  return { forms, stop: () => window.removeEventListener("submit", watch, true) };
}

/** Presses a link, which must stay the browser's own to follow. */
function pressLink(selector: string) {
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  const stay = (event: Event) => { expect(event.defaultPrevented).toBe(false); event.preventDefault(); };
  window.addEventListener("click", stay, { once: true });
  document.querySelector(selector)!.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
}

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
    const { forms, stop } = watchForms();
    type("We pack mixed orders");
    submitButton().click();
    submitButton().click();
    expect(forms.map(event => event.defaultPrevented)).toEqual([true, true]);
    expect(sent).not.toHaveBeenCalled();

    await appArrives();
    expect(sent.mock.calls).toEqual([["We pack mixed orders"]]);
    expect(document.querySelector("textarea")!.value).toBe("We pack mixed orders");
    window.__presses!.replay();
    expect(sent).toHaveBeenCalledTimes(1);

    // Once live, a press is the app's alone.
    await act(async () => { submitButton().click(); });
    expect(sent).toHaveBeenCalledTimes(2);
    stop();
  });

  // The page's own listeners (the visit's click count) start with the entry script, before the page is live.
  it("reaches the page's own listeners once, when it is made", async () => {
    builtPage();
    const counted = vi.fn();
    document.addEventListener("click", counted, true);
    document.querySelector<HTMLButtonElement>("button[type=button]")!.click();
    expect(counted).not.toHaveBeenCalled();
    await appArrives();
    expect(counted).toHaveBeenCalledTimes(1);
    expect(example).toHaveBeenCalledTimes(1);
    document.removeEventListener("click", counted, true);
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

  it("is left to React once React has taken the element up, and an earlier press is not made after it", async () => {
    builtPage();
    submitButton().click();
    const button = document.querySelector<HTMLButtonElement>("button[type=button]")!;
    (button as any).__reactProps$now = {};
    const answered = vi.fn();
    button.addEventListener("click", answered, { once: true });
    button.click();
    expect(answered).toHaveBeenCalledTimes(1);
    await appArrives();
    expect(example).not.toHaveBeenCalled();
    expect(sent).not.toHaveBeenCalled();
  });

  it("is made with the button pressed where the browser does not name it (Safari before 15.4)", async () => {
    const pressed = vi.fn();
    builtPage();
    window.addEventListener("submit", event => { Object.defineProperty(event, "submitter", { value: undefined }); }, { capture: true, once: true });
    submitButton().click();
    submitButton().addEventListener("click", pressed);
    await appArrives();
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("leaves links to the browser, and drops the press when they follow one or leave the page", async () => {
    for (const go of [() => pressLink("a span"), () => { window.dispatchEvent(new Event("pagehide")); }]) {
      builtPage();
      submitButton().click();
      go();
      await appArrives();
      expect(sent).not.toHaveBeenCalled();
      act(() => root?.unmount());
      root = undefined;
    }
  });

  it("carries the ad's tags on a link pressed before the app can add them, and nothing else of the address", () => {
    window.history.replaceState(null, "", "/?utm_source=facebook&utm_content=123&fs_rev=r1&ref=x&utm_term=dana%40example.test&job=private&fbclid=abc");
    try {
      builtPage();
      document.getElementById("root")!.insertAdjacentHTML("beforeend",
        '<a id="own" href="/questions">Q</a><a id="has" href="/jobs?page=2">J</a><a id="else" href="https://other.example/x">O</a><a id="here" href="#main">M</a>');
      const search = (id: string) => { pressLink(id); return document.querySelector<HTMLAnchorElement>(id)!.getAttribute("href"); };
      expect(new URL(search("#own")!, location.origin).search).toBe("?utm_source=facebook&utm_content=123&fs_rev=r1&ref=x");
      expect(search("#has")).toBe("/jobs?page=2");
      expect(search("#else")).toBe("https://other.example/x");
      expect(search("#here")).toBe("#main");
    } finally { window.history.replaceState(null, "", "/"); }
  });

  /** The app's own script could not be loaded. */
  function scriptFails() {
    const script = document.createElement("script");
    script.type = "module";
    document.head.appendChild(script);
    script.dispatchEvent(new Event("error"));
    script.remove();
  }
  const alert = () => document.querySelector("[role=alert]");

  it("says the page did not load when its script fails, and keeps the words", () => {
    builtPage();
    scriptFails();
    // Nothing is said to someone who is only reading: the page is readable as it is.
    expect(alert()).toBeNull();
    const { forms, stop } = watchForms();
    submitButton().click();
    expect(forms.map(event => event.defaultPrevented)).toEqual([true]);
    expect(alert()!.textContent).toBe("This page did not finish loading. Reload it to try again.");
    expect(document.getElementById("root")!.contains(alert())).toBe(false);
    stop();
  });

  // /post's own button is off until the app runs, so there may be no press to answer. A reload empties the box.
  it.each([["before", [() => type("We pack mixed orders"), scriptFails]], ["after", [scriptFails, () => submitButton().click(), () => type("We pack mixed orders")]]] as const)(
    "says so to someone who has only typed, %s the failure, and to copy the words first", (_when, steps) => {
      builtPage();
      for (const step of steps) step();
      expect(document.querySelectorAll("[role=alert]")).toHaveLength(1);
      expect(alert()!.textContent).toBe("This page did not finish loading. Copy what you typed, then reload it.");
      expect(document.querySelector("textarea")!.value).toBe("We pack mixed orders");
    });

  it("says nothing of a script that fails once the page is live", async () => {
    builtPage();
    type("We pack mixed orders");
    await appArrives();
    scriptFails();
    expect(alert()).toBeNull();
  });

  it("says so after half a minute of waiting, and still makes the press if the app arrives", async () => {
    vi.useFakeTimers();
    builtPage();
    submitButton().click();
    expect(document.querySelector("[role=alert]")).toBeNull();
    vi.advanceTimersByTime(30_000);
    expect(document.querySelector("[role=alert]")!.textContent).toBe("This page did not finish loading. Reload it to try again.");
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
