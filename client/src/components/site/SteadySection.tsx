import { Component, createRef, type ComponentProps } from "react";

interface Place { top: number; offset: number }

/**
 * A section that keeps its place on the screen while a person is in one of its fields, however much is drawn above it.
 *
 * On the job post form the offers load above the panel the address is typed in, and above the box for email updates, and
 * pushed them down by hundreds of pixels, off a phone's screen, mid-word (2026-12-21). A browser cannot be left to hold
 * the page itself: not every one does, and those that do hold whatever is at the top of the screen, which may be the
 * content that grew.
 *
 * Only for a field that is in use and on the screen: a person reading further up is not pulled along.
 */
export class SteadySection extends Component<ComponentProps<"section">> {
  private section = createRef<HTMLElement>();

  /** Where the section stands on the screen and on the page; null while it is not drawn. */
  private place(): Place | null {
    const { top, height } = this.section.current?.getBoundingClientRect() ?? { top: 0, height: 0 };
    return height ? { top, offset: top + window.scrollY } : null;
  }

  /** Read before the page changes. */
  getSnapshotBeforeUpdate(): Place | null {
    const field = document.activeElement;
    if (!field || !this.section.current?.contains(field)) return null;
    const { top, bottom } = field.getBoundingClientRect();
    return bottom > 0 && top < window.innerHeight ? this.place() : null;
  }

  componentDidUpdate(_props: unknown, _state: unknown, before: Place | null) {
    const now = before && this.place();
    // Not where it is on the page: a scroll, such as the address suggestions bringing themselves into view.
    if (!now || Math.abs(now.offset - before.offset) < 1) return;
    const moved = now.top - before.top;
    if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: "instant" });
  }

  render() {
    return <section {...this.props} ref={this.section} />;
  }
}
