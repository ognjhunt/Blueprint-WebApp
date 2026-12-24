/**
 * A poster in the served markup is downloaded at once at every width, beside the scripts, though on a phone the example card
 * is below the fold. The frame draws it from the stylesheet on a wide screen; the video takes it once the page is running.
 */
import { renderToString } from "react-dom/server";
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Home from "@/pages/Home";

// The head's tags drawn where a test can read them.
vi.mock("@/lib/helmet", () => ({ Helmet: ({ children }: { children?: React.ReactNode }) => <div data-head>{children}</div> }));

const served = () => new DOMParser().parseFromString(renderToString(<Home />), "text/html");

it("serves no poster attribute, only the frame's name for the picture", () => {
  const markup = served();
  expect(markup.querySelectorAll("video")).toHaveLength(6);
  expect(markup.querySelectorAll("video[poster]")).toHaveLength(0);
  expect(markup.querySelector(".clip-postered")?.getAttribute("style")).toContain("--poster:url(/example-clip-posters/pack-orders.webp)");
});

it("asks for the picture from the head on a wide screen only, and gives it to the video once the page runs", () => {
  expect(served().querySelector('link[rel="preload"][as="image"]')?.getAttribute("media")).toBe("(min-width: 801px)");
  const { container } = render(<Home />);
  expect(container.querySelector("video")).toHaveAttribute("poster", "/example-clip-posters/pack-orders.webp");
});
