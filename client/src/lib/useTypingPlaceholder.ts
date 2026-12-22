import { useCallback, useEffect, useRef, type RefObject } from "react";

/**
 * A placeholder that types itself out, like a prompt box on a landing page (owner, 2026-12-11, "steady"). "e.g. " stays
 * fixed; the rest of a sentence is typed one character at a time, held, erased and followed, after a short gap, by the next
 * sentence, in order and for ever. The hook writes the textarea's `placeholder` attribute itself, so the element must be
 * given no `placeholder` from React: a re-render can then never overwrite what is typed.
 *
 * - While the box has text nothing runs; when it is emptied again the NEXT sentence types from empty.
 * - While the box has focus (and is empty) it stops and shows the current sentence whole and held, so a screen reader
 *   reads a sentence, not a fragment; on blur it erases and goes on.
 * - While the tab is hidden it pauses; when visible it goes on.
 * - Under reduced motion nothing is typed: whole sentences swap every `TYPING_REDUCED_SWAP_MS`.
 *
 * It returns a getter for the sentence it is on, without "e.g. " (2026-12-17): while the box has focus and is empty that is
 * the sentence shown whole, which Tab in the home box takes as the visitor's words (`HeroJobBox`). A new list of the same
 * length (the home box's fuller examples where it has room) goes on at the same place in it.
 */
export const TYPING_PREFIX = "e.g. ";
export const TYPING_TYPE_MS = 40;
export const TYPING_JITTER_MS = 15;
export const TYPING_HOLD_MS = 2000;
export const TYPING_ERASE_MS = 15;
export const TYPING_GAP_MS = 400;
export const TYPING_REDUCED_SWAP_MS = 4000;

export function useTypingPlaceholder(box: RefObject<HTMLTextAreaElement | null>, sentences: readonly string[], hasText: boolean) {
  // Where the sentences have got to, kept across the box being filled and emptied.
  const index = useRef(0);
  const began = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el || sentences.length === 0) return;
    const count = sentences.length;
    if (count === 1) {
      // Keep a campaign prompt legible even if the visitor pauses to read.
      index.current = 0;
      el.setAttribute("placeholder", TYPING_PREFIX + sentences[0]);
      return;
    }
    if (hasText) {
      // The words hide the placeholder; when they go, the next sentence is the one to type.
      if (began.current) { index.current = (index.current + 1) % count; began.current = false; }
      return;
    }
    began.current = true;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let phase: "typing" | "erasing" = "typing";
    let shown = 0; // characters of the current sentence on show
    const write = () => { el.setAttribute("placeholder", TYPING_PREFIX + sentences[index.current].slice(0, shown)); };
    const stop = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; };
    const later = (fn: () => void, ms: number) => { stop(); timer = setTimeout(fn, ms); };
    const focused = () => document.activeElement === el;
    const hidden = () => document.visibilityState === "hidden";

    function swap() {
      index.current = (index.current + 1) % count;
      shown = sentences[index.current].length;
      write();
      later(swap, TYPING_REDUCED_SWAP_MS);
    }
    function step() {
      const sentence = sentences[index.current];
      if (phase === "typing") {
        shown += 1;
        write();
        if (shown >= sentence.length) { phase = "erasing"; later(step, TYPING_HOLD_MS); }
        else later(step, TYPING_TYPE_MS + (Math.random() * 2 - 1) * TYPING_JITTER_MS);
      } else {
        shown -= 1;
        write();
        if (shown <= 0) { phase = "typing"; index.current = (index.current + 1) % count; later(step, TYPING_GAP_MS); }
        else later(step, TYPING_ERASE_MS);
      }
    }
    // Go on from where things stand: after a pause for focus or a hidden tab.
    function resume() {
      if (reduced) later(swap, TYPING_REDUCED_SWAP_MS);
      else later(step, phase === "typing" ? TYPING_TYPE_MS : TYPING_ERASE_MS);
    }
    function onFocus() {
      stop();
      // The current sentence in full, held.
      shown = sentences[index.current].length;
      phase = "erasing";
      write();
    }
    function onBlur() { if (!hidden()) resume(); }
    function onVisibility() {
      if (hidden()) stop();
      else if (!focused()) resume();
    }

    // Before the first tick the box shows only the fixed start, never the old constant.
    write();
    if (reduced) {
      shown = sentences[index.current].length;
      write();
    }
    if (focused()) onFocus();
    else if (!hidden()) { if (reduced) later(swap, TYPING_REDUCED_SWAP_MS); else later(step, TYPING_TYPE_MS); }
    el.addEventListener("focus", onFocus);
    el.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      el.removeEventListener("focus", onFocus);
      el.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [box, sentences, hasText]);
  return useCallback(() => sentences[index.current] ?? "", [sentences]);
}
