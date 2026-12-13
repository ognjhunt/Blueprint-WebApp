import { useId, useLayoutEffect, useRef, useState } from "react";

/** The press under a folded description, and the same press once it is open. */
export const SHOW_WHOLE_DESCRIPTION = "Show the whole description";
export const SHOW_LESS_DESCRIPTION = "Show less";
/** About how many lines show while folded (`.company-job-description-folded`). */
export const DESCRIPTION_FOLD_LINES = 6;
/**
 * Before the page is laid out (and in a test, which lays nothing out), a description is taken as longer than the fold
 * when it is longer than six full lines could be at the widest the page shows it, or has more than six lines of its own.
 */
const MAY_PASS_FOLD_CHARACTERS = 480;
const mayPassFold = (text: string) => text.length > MAY_PASS_FOLD_CHARACTERS || text.split("\n").length > DESCRIPTION_FOLD_LINES;

/**
 * A site's own description of its job, as a deployment company reads it on the job's page and as the site reads what
 * companies read (owner, 2026-11-30: "as descriptive as possible", up to 5,000 characters). Shown whole, its line breaks
 * kept, folded after about six lines with "Show the whole description", never cut silently: the fold is drawn by the
 * browser only, so every word is in the page (a screen reader and find in page read all of it), the cut ends in an
 * ellipsis, and the button says whether it is open (`aria-expanded`) and which text it opens (`aria-controls`). Once the
 * page is laid out, the button shows only when the text really runs past the fold, and is measured again on resize.
 */
export function FoldedDescription({ text, as: Tag = "blockquote", className }: { text: string; as?: "blockquote" | "p";
  className?: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [passesFold, setPassesFold] = useState(() => mayPassFold(text));
  const words = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const element = words.current;
    if (!element || open || typeof window === "undefined") return;
    let measured: boolean | undefined;
    const measure = () => {
      // Not laid out (no height, or no height of its text): keep the estimate.
      if (!element.clientHeight || !element.scrollHeight) return;
      const passes = element.scrollHeight > element.clientHeight + 1;
      // Set only when the answer changes: the observer below calls back each time the box changes size.
      if (passes !== measured) setPassesFold(measured = passes);
    };
    // Read here, inside React's commit, the sizes made the browser style and lay out all of the new content at once: on the
    // phone profile, 124 ms of forced layout in one 148 ms task when the job's content arrived. A ResizeObserver calls back
    // after the browser's own layout, where the read costs nothing more, and again whenever the box changes size (a new
    // width rewraps the text), so it also does the resize listener's work.
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => observer.disconnect();
    }
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [text, open]);
  // Closed, it is always drawn folded (a text shorter than the fold loses nothing), so the browser can say whether it passes it.
  const folded = !open;
  return <>
    <Tag id={id} ref={words as never} className={["company-job-description", folded ? "company-job-description-folded" : "", className ?? ""]
      .filter(Boolean).join(" ")}>{text}</Tag>
    {(passesFold || open) && <button type="button" className="company-job-description-toggle" aria-expanded={open} aria-controls={id}
      onClick={() => setOpen(value => !value)}>{open ? SHOW_LESS_DESCRIPTION : SHOW_WHOLE_DESCRIPTION}</button>}
  </>;
}
