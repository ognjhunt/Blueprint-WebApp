import '@testing-library/jest-dom';
import { afterEach, beforeEach, vi } from "vitest";
import type { ReactNode } from "react";
import { clearLiveWebhooks } from "./liveWebhooks";
import { clearLiveCredentials } from "./liveCredentials";
import { forgetSharedReads } from "../../server/utils/sharedRead";

// No unit test may start a live Firebase client from a shell that holds credentials: this setup runs before
// every test file loads, so a test that imports the Firebase Admin module without a mock finds none. A test that
// needs one sets its own value. BLUEPRINT_TEST_ALLOW_LIVE_FIREBASE=1 keeps the shell's on purpose.
if (process.env.BLUEPRINT_TEST_ALLOW_LIVE_FIREBASE !== "1") {
  delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
}

// Nor post to a live webhook: every Slack variable and every *_WEBHOOK_URL the shell holds is cleared the same way
// (`liveWebhooks.ts`). A test that needs one sets its own value. BLUEPRINT_TEST_ALLOW_LIVE_WEBHOOKS=1 keeps the shell's.
clearLiveWebhooks(process.env);

// Nor read any other live credential or live-service address the shell holds: API keys, tokens, secrets, passwords,
// service-account paths and provider base URLs (`liveCredentials.ts`; decision 9, owner 2026-11-29). A test that needs
// one sets its own value. BLUEPRINT_TEST_ALLOW_LIVE_CREDENTIALS=1 keeps the shell's.
clearLiveCredentials(process.env);

// react-helmet-async's <Helmet> requires a <HelmetProvider> ancestor; without one its
// context default is `{}`, so HelmetDispatcher.init() crashes on `helmetInstances.add()`.
// Page/component tests render pages standalone (no app-level provider). Mock the shared
// @/lib/helmet shim (not just @/components/SEO) since several pages import Helmet directly.
// Real SEO/meta output is covered separately by build-output.test.ts against the actual
// prerendered HTML.
vi.mock("@/lib/helmet", () => ({
  Helmet: () => null,
  HelmetProvider: ({ children }: { children?: ReactNode }) => children,
}));

const DEFAULT_LAYOUT_WIDTH = 800;
const DEFAULT_LAYOUT_HEIGHT = 400;

function resolveLayoutSize(element: HTMLElement, dimension: "width" | "height") {
  const computed = window.getComputedStyle(element)[dimension];
  const computedValue = Number.parseFloat(computed);
  if (Number.isFinite(computedValue) && computedValue > 0) {
    return computedValue;
  }

  const inlineValue = Number.parseFloat(element.style[dimension] || "");
  if (Number.isFinite(inlineValue) && inlineValue > 0) {
    return inlineValue;
  }

  return dimension === "width" ? DEFAULT_LAYOUT_WIDTH : DEFAULT_LAYOUT_HEIGHT;
}

class ResizeObserverMock {
  private readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }

  observe(target: Element) {
    const element = target as HTMLElement;
    const width = resolveLayoutSize(element, "width");
    const height = resolveLayoutSize(element, "height");
    const entry = {
      target,
      contentRect: {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        bottom: height,
        right: width,
        width,
        height,
        toJSON: () => ({}),
      },
    } as ResizeObserverEntry;

    this.callback([entry], this as unknown as ResizeObserver);
  }

  unobserve() {}

  disconnect() {}
}

if (typeof HTMLElement !== "undefined") {
  Object.defineProperties(HTMLElement.prototype, {
    offsetWidth: {
      configurable: true,
      get() {
        return resolveLayoutSize(this as HTMLElement, "width");
      },
    },
    offsetHeight: {
      configurable: true,
      get() {
        return resolveLayoutSize(this as HTMLElement, "height");
      },
    },
    clientWidth: {
      configurable: true,
      get() {
        return resolveLayoutSize(this as HTMLElement, "width");
      },
    },
    clientHeight: {
      configurable: true,
      get() {
        return resolveLayoutSize(this as HTMLElement, "height");
      },
    },
  });

  vi.stubGlobal("ResizeObserver", ResizeObserverMock);

  // happy-dom says yes to every `CSS.supports` question but lays nothing out, so a box it claimed to size to its text
  // (`field-sizing`, `useGrowingTextarea`) would never grow here: it says no to that one. A test that wants the browser's
  // sizing says so itself (`vi.spyOn(CSS, "supports")`). Its `CSS` is a new object on each read, so one is kept.
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    const css = CSS, supports = css.supports.bind(css) as (...question: string[]) => boolean;
    css.supports = ((...question: string[]) => !question[0]?.includes("field-sizing") && supports(...question)) as typeof CSS.supports;
    Object.defineProperty(globalThis, "CSS", { configurable: true, writable: true, value: css });
  }

  window.HTMLElement.prototype.getBoundingClientRect = function (
    this: HTMLElement,
  ) {
    const width = resolveLayoutSize(this, "width");
    const height = resolveLayoutSize(this, "height");
    return {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      bottom: height,
      right: width,
      width,
      height,
      toJSON: () => ({}),
    } as DOMRect;
  };
}

function buildDefaultResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

function normalizeRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

async function defaultFetch(input: RequestInfo | URL): Promise<Response> {
  const rawUrl = normalizeRequestUrl(input);
  const resolvedUrl =
    rawUrl.startsWith("http://") || rawUrl.startsWith("https://")
      ? new URL(rawUrl)
      : new URL(rawUrl, "http://localhost:3000");

  const isLocalAppRequest =
    resolvedUrl.origin === "http://localhost:3000" ||
    resolvedUrl.origin === "http://127.0.0.1:3000";

  if (!isLocalAppRequest) {
    throw new Error(`Unexpected outbound fetch in test: ${resolvedUrl.toString()}`);
  }

  if (resolvedUrl.pathname === "/api/csrf") {
    return buildDefaultResponse({ csrfToken: "test-csrf-token" });
  }

  if (resolvedUrl.pathname.startsWith("/api/")) {
    return buildDefaultResponse({});
  }

  return new Response("", { status: 200 });
}

// A server read kept for a minute and shared by every page (`server/utils/sharedRead.ts`) never outlives the test that made
// it: each test starts from its own store.
beforeEach(() => forgetSharedReads());

beforeEach(() => {
  if (typeof window === "undefined") {
    return;
  }
  window.scrollTo = vi.fn();
  global.fetch = vi.fn(defaultFetch) as typeof fetch;
});

afterEach(() => {
  if (typeof window === "undefined") {
    return;
  }
  vi.clearAllMocks();
});
