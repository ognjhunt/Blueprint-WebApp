import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SampleVisual } from "@/components/site/SampleVisual";

const video = { kind: "youtube", id: "abc123XYZ_-", title: "A robot folds towels", thumbnail: "https://i.ytimg.com/vi/abc123XYZ_-/hqdefault.jpg", channel: "Example Robotics" } as const;

describe("SampleVisual", () => {
  it("loads no frame before the press and shows the thumbnail with alt text", () => {
    const { container } = render(<SampleVisual visual={video} />);
    expect(container.querySelector("iframe")).toBeNull();
    const thumb = screen.getByRole("img");
    expect(thumb).toHaveAttribute("src", video.thumbnail);
    expect(thumb).toHaveAttribute("alt", expect.stringContaining("A robot folds towels"));
    expect(screen.getByText("Video: Example Robotics on YouTube.")).toBeVisible();
  });

  it("swaps in YouTube's privacy-enhanced player on a press, with a title", () => {
    const { container } = render(<SampleVisual visual={video} />);
    fireEvent.click(screen.getByRole("button", { name: /Play video/ }));
    const frame = container.querySelector("iframe")!;
    expect(frame).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/abc123XYZ_-?autoplay=1&mute=1&rel=0");
    expect(frame).toHaveAttribute("title", "A robot folds towels");
    expect(frame.getAttribute("allow")).toBe("autoplay; encrypted-media; picture-in-picture; fullscreen");
  });

  it("plays from the keyboard", () => {
    const { container } = render(<SampleVisual visual={video} />);
    const play = screen.getByRole("button", { name: /Play video/ });
    play.focus();
    expect(play).toHaveFocus();
    expect(play.tagName).toBe("BUTTON");
    fireEvent.click(play);
    expect(container.querySelector("iframe")).not.toBeNull();
  });

  it("shows an openly licensed image with its attribution", () => {
    render(<SampleVisual visual={{ kind: "image", src: "/samples/x.jpg", alt: "A warehouse aisle", credit: "Photo: A. Person, CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" }} />);
    expect(screen.getByRole("img", { name: "A warehouse aisle" })).toHaveAttribute("src", "/samples/x.jpg");
    expect(screen.getByRole("link", { name: "Photo: A. Person, CC BY 4.0" })).toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0/");
  });
});
