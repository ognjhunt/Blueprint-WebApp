import { useEffect, useRef } from "react";
import type { JobPageSection } from "@/lib/jobPageSections";

/**
 * On load, a page opened at one of its sections (`#responses`, `#offers`, `#your-response`) scrolls to that section once
 * it is on the page and puts focus on its heading. Job pages draw their sections after their first read, after the
 * browser has already looked for the fragment, so this waits for the section. Once only: a later read never moves the
 * page. `resolve` may name another element for a section (the company's Confirm, when the site asked for its offer).
 */
export function useLandOnSection(sections: readonly JobPageSection[], ready: boolean,
  resolve?: (section: JobPageSection) => HTMLElement | null) {
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current || !ready || typeof window === "undefined") return;
    let id = "";
    try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { id = ""; }
    if (!(sections as readonly string[]).includes(id)) { landed.current = true; return; }
    const target = resolve?.(id as JobPageSection) ?? document.getElementById(id);
    if (!target) return;
    landed.current = true;
    const heading = target.matches("h1, h2, h3") ? target : target.querySelector<HTMLElement>("h1, h2, h3") ?? target;
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    target.scrollIntoView?.({ block: "start" });
    heading.focus({ preventScroll: true });
  });
}
