/**
 * On a phone the home box is often tapped before the page's scripts run, so React never hears that focus. What the press
 * needs is then fetched as the page wakes; without this only a visitor who waited had the faster press.
 */
import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HeroJobBox } from "@/components/site/HeroJobBox";

// A mocked file runs once in this file, so the two downloads are looked for in the first case that asks for them.
const loaded = vi.hoisted(() => ({ post: false, redaction: false, token: 0 }));
vi.mock("@/pages/PostJob", () => { loaded.post = true; return { default: () => null }; });
vi.mock("@/lib/contactRedaction", async original => { loaded.redaction = true; return original(); });
vi.mock("@/lib/visitMetrics", () => ({ measure: vi.fn(), measurementHeaders: () => ({}), measureResponse: vi.fn() }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (h: HeadersInit) => h, getCsrfToken: async () => "t", warmCsrfToken: () => { loaded.token += 1; } }));

let holder: HTMLElement, root: Root | undefined;
beforeEach(() => {
  loaded.token = 0;
  holder = document.createElement("div");
  document.body.append(holder);
  holder.innerHTML = renderToString(<HeroJobBox />);
});
afterEach(async () => { await act(async () => root?.unmount()); holder.remove(); });
const wake = () => act(async () => { root = hydrateRoot(holder, <HeroJobBox />); });

it("reads nothing ahead for a visitor who has not touched the box", async () => {
  await wake();
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(loaded).toEqual({ post: false, redaction: false, token: 0 });
});

it("fetches the form, the screen and the token as the page wakes when the visitor is already in the box", async () => {
  holder.querySelector("textarea")!.focus();
  await wake();
  await vi.waitFor(() => expect(loaded).toEqual({ post: true, redaction: true, token: 1 }));
});

it("does so too for a visitor who has typed and left the box", async () => {
  holder.querySelector("textarea")!.value = "Pack orders into mailers";
  await wake();
  expect(loaded.token).toBe(1);
});
