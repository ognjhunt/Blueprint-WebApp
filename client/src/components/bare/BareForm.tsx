/**
 * Bare bones, the parts the public pages and the start form need beside `Bare.tsx`: a submit button with its line,
 * a numbered steps strip, form fields, a file picker, a check box, the consent line, upload progress, and the public
 * site's header and footer. The start form's optional parts open in place (`.bare-disclosure` in bare-public.css).
 * Styles: ./bare-public.css (loaded once in main.tsx). Like Bare.tsx, these parts carry no words of their own;
 * every word is passed in by the screen.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, type ChangeEvent, type CSSProperties, type InputHTMLAttributes,
  type ReactNode, type TextareaHTMLAttributes } from "react";

/** The screen's one filled button as a form submit, with its busy label and the line directly under it. */
export function BareSubmit({ children, busy = false, busyLabel, disabled, helper, quiet = false }: {
  children: ReactNode; busy?: boolean; busyLabel?: ReactNode; disabled?: boolean; helper?: ReactNode; quiet?: boolean;
}) {
  const helperId = useId();
  return <div className="bare-action">
    <button type="submit" className={quiet ? "bare-quiet-button" : "bare-button"} disabled={disabled || busy} aria-busy={busy || undefined}
      aria-describedby={helper ? helperId : undefined}>{busy && busyLabel ? busyLabel : children}</button>
    {helper && <div className="bare-helper bare-consent" id={helperId}>{helper}</div>}
  </div>;
}

/** A numbered strip of short steps, each a title and at most one small line. The number is the list's own order. */
export function BareSteps({ steps, id, label }: { steps: Array<{ key: string; title: ReactNode; line?: ReactNode }>; id?: string; label?: string }) {
  return <ol className="bare-steps" id={id} aria-label={label}>
    {steps.map(step => <li key={step.key} className="bare-step">
      <span className="bare-step-title">{step.title}</span>
      {step.line && <span className="bare-step-line">{step.line}</span>}
    </li>)}
  </ol>;
}

/** A label, the control, an optional helper line and an optional error, wired for assistive technology. */
export function BareField({ label, htmlFor, helper, error, children, as: Tag = "div" }: {
  label: ReactNode; htmlFor?: string; helper?: ReactNode; error?: ReactNode | null; children: ReactNode; as?: "div" | "fieldset";
}) {
  return <Tag className="bare-field">
    {Tag === "fieldset" ? <legend className="bare-label">{label}</legend> : <label className="bare-label" htmlFor={htmlFor}>{label}</label>}
    {children}
    {helper && <p className="bare-helper" id={htmlFor ? `${htmlFor}-help` : undefined}>{helper}</p>}
    {error && <p className="bare-field-error" role="alert" id={htmlFor ? `${htmlFor}-error` : undefined}>{error}</p>}
  </Tag>;
}

/** Ids for a field's helper and error, for `aria-describedby` on its control. */
export function describedBy(id: string, parts: { helper?: unknown; error?: unknown }): string | undefined {
  const ids = [parts.helper ? `${id}-help` : null, parts.error ? `${id}-error` : null].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

export function BareInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={props.className ? `bare-input ${props.className}` : "bare-input"} />;
}

export function BareTextarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={props.className ? `bare-textarea ${props.className}` : "bare-textarea"} />;
}

/** Whether the browser sizes this box to its text itself: a `BareGrowingTextarea` (its class carries the rule), where
 * `field-sizing: content` is supported. The test environment lays nothing out, so it says no (client/tests/setup.ts). */
function sizedByBrowser(element: HTMLTextAreaElement) {
  return element.classList.contains("bare-textarea-grows") && typeof CSS !== "undefined" && typeof CSS.supports === "function"
    && CSS.supports("field-sizing", "content");
}

/**
 * A textarea that grows with its text (owner, 2026-11-30: a site describes its job "as descriptive as possible"): never
 * shorter than `rows` lines, never taller than `maxRows`, after which it scrolls inside, so the fields under it stay a
 * short scroll away. It is measured after every render, on every keystroke, when the window resizes and when web fonts
 * finish loading; with no layout to read (no line height or scroll height), its height is left to `rows`. A person can
 * still drag it taller. Returns the ref for the textarea and its `onChange`, which measures first and then calls the given
 * one.
 *
 * Typing stays cheap (a phone profile of the post form, 2026-12-12, had this the largest cost of each typed letter):
 * - A keystroke uses the line height, padding and border read at the last render, resize or font load; it reads no style.
 * - Text added at the end can only keep the box's height or grow it, so a keystroke that only appends (same box, same
 *   width, not empty before) reads `scrollHeight` once as the box stands and writes a height only when the text no
 *   longer fits. Any other edit, or a new width, is measured whole at `height: auto`, as before.
 * - A render skips its measurement when the text, the box's width, its line height, padding, border, `rows`..`maxRows`
 *   and the height it was given are what the last one was taken for; the re-render of a keystroke that left the box as
 *   it was does not read the width again (a new width is caught by the next keystroke, resize or render).
 *
 * Where the browser can size a box to its text (`field-sizing: content`, Chromium 123+), a `BareGrowingTextarea` is sized
 * by its stylesheet (`.bare-textarea-grows`, bare-public.css) and this measures nothing, on render, keystroke, resize or
 * font load: on a phone, measuring it was ~20 ms of the post form's hydration, which a first typed letter waits for.
 * Any other box, or any other browser, is measured as above.
 */
export function useGrowingTextarea<T extends HTMLTextAreaElement>(rows: number, maxRows: number,
  onChange?: (event: ChangeEvent<T>) => void) {
  const box = useRef<T | null>(null);
  const metrics = useRef<{ element: T; line: number; padding: number; border: number } | null>(null);
  // `inner`: the content height the box was given; `typed`: a keystroke measured this text and left the box as it was.
  const measured = useRef<{ element: T; key: string; value: string; width: number; height: string; inner: number;
    typed: boolean } | null>(null);
  const fit = useCallback((when: "render" | "typed" | "forced" = "render") => {
    const element = box.current;
    if (!element || typeof window === "undefined" || sizedByBrowser(element)) return;
    // A render, resize or font load reads the style (a border can change with the text's validity); a keystroke does not.
    if (when !== "typed" || metrics.current?.element !== element) {
      const style = window.getComputedStyle(element);
      metrics.current = { element, line: parseFloat(style.lineHeight),
        padding: (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0),
        border: (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0) };
    }
    const { line, padding, border } = metrics.current;
    if (!Number.isFinite(line) || line <= 0) { metrics.current = null; return; }
    const value = element.value, key = `${rows}/${maxRows}/${line}/${padding}/${border}`, last = measured.current;
    const kept = when !== "forced" && last?.element === element && last.key === key && last.height === element.style.height
      ? last : null;
    if (kept && kept.value === value) {
      // The width is read last and only for text: it decides the wrapping, and reading it can cost a layout.
      const typed = kept.typed;
      kept.typed = false;
      if (!value || typed || kept.width === element.offsetWidth) return;
    }
    const tallest = maxRows * line;
    const size = (content: number, width: number, scrolledTo: number) => {
      const inner = Math.min(Math.max(content, rows * line), tallest);
      element.style.height = `${inner + padding + border}px`;
      element.style.overflowY = content > tallest ? "auto" : "hidden";
      measured.current = { element, key, value, width, height: element.style.height, inner, typed: false };
      if (window.scrollY !== scrolledTo) window.scrollTo({ top: scrolledTo });
    };
    // Empty, it is `rows` lines whatever its example says (a long placeholder does not stretch it).
    if (!value) {
      element.style.height = `${rows * line + padding + border}px`;
      element.style.overflowY = "hidden";
      measured.current = { element, key, value, width: -1, height: element.style.height, inner: rows * line, typed: false };
      return;
    }
    // Typed at the end: the text fills the box as it stands (one layout, no `height: auto`), so it can only keep or grow.
    if (when === "typed" && kept?.value && value.startsWith(kept.value)) {
      const width = element.offsetWidth;
      const scroll = width === kept.width ? element.scrollHeight : 0;
      if (scroll > 0) {
        // It still fits, or it already scrolls inside at its tallest: nothing to write.
        if (scroll - padding <= kept.inner || (kept.inner >= tallest && element.style.overflowY === "auto")) {
          const still = { ...kept, value, width, typed: true };
          measured.current = still;
          // Only the re-render this keystroke causes may skip the width; a later one reads it.
          queueMicrotask(() => { still.typed = false; });
          return;
        }
        size(scroll - padding, width, window.scrollY);
        return;
      }
    }
    // Measured at its natural height, keeping the page where it was (a shrinking box can move the page under the reader).
    const scrolledTo = window.scrollY;
    element.style.height = "auto";
    const scroll = element.scrollHeight;
    if (scroll <= 0) { element.style.height = ""; measured.current = null; return; }
    size(scroll - padding, element.offsetWidth, scrolledTo);
  }, [rows, maxRows]);
  useLayoutEffect(() => fit());
  useEffect(() => {
    // A resize can change the font size without the width; a font swap can change the wrapping without either. The
    // browser follows both itself in a box it sizes.
    if (box.current && sizedByBrowser(box.current)) return;
    const refit = () => fit("forced"), fonts = typeof document !== "undefined" ? document.fonts : undefined;
    window.addEventListener("resize", refit);
    fonts?.addEventListener?.("loadingdone", refit);
    return () => {
      window.removeEventListener("resize", refit);
      fonts?.removeEventListener?.("loadingdone", refit);
    };
  }, [fit]);
  return { ref: box, onChange: (event: ChangeEvent<T>) => { fit("typed"); onChange?.(event); } };
}

/** `BareTextarea` that grows with its text (`useGrowingTextarea`), from `rows` lines (5) to `maxRows` (18). */
export function BareGrowingTextarea({ rows = 5, maxRows = 18, onChange, style, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  rows?: number; maxRows?: number;
}) {
  const grows = useGrowingTextarea<HTMLTextAreaElement>(rows, maxRows, onChange);
  // Its least and most lines, for the browser to size it by where it can (bare-public.css), in the prerendered page too.
  const lines = { ...style, "--bare-rows": rows, "--bare-max-rows": maxRows } as CSSProperties;
  return <textarea {...props} ref={grows.ref} rows={rows} style={lines} onChange={grows.onChange}
    className={props.className ? `bare-textarea bare-textarea-grows ${props.className}` : "bare-textarea bare-textarea-grows"} />;
}

/**
 * A file picker that reads as an outlined control, never a second filled button. A real file input sits inside the
 * label, so it is keyboard reachable and the label names it. After a choice it shows what was chosen.
 */
export function BareFile({ id, name, accept, required, label, hint, chosen, onChange, describedBy: describedById }: {
  id: string; name?: string; accept?: string; required?: boolean; label: ReactNode; hint?: ReactNode; chosen?: ReactNode;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void; describedBy?: string;
}) {
  return <label className={chosen ? "bare-file bare-file-chosen" : "bare-file"} htmlFor={id}>
    <input id={id} name={name} type="file" accept={accept} required={required} onChange={onChange} aria-describedby={describedById} />
    <span className="bare-file-label">{chosen ?? label}</span>
    {hint && !chosen && <small>{hint}</small>}
  </label>;
}

/** A check box row whose label is the exact sentence the person ticks. */
export function BareCheck({ id, name, checked, onChange, children }: {
  id: string; name?: string; checked: boolean; onChange: (checked: boolean) => void; children: ReactNode;
}) {
  return <label className="bare-check" htmlFor={id}>
    <input id={id} name={name} type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />
    <span>{children}</span>
  </label>;
}

/** Upload progress with its label and the line that says what to do meanwhile. */
export function BareProgress({ percent, label, note }: { percent: number; label: string; note?: ReactNode }) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return <div className="bare-progress-wrap">
    <div className="bare-progress" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div style={{ width: `${value}%` }} />
    </div>
    {note && <p className="bare-helper">{note}</p>}
  </div>;
}
