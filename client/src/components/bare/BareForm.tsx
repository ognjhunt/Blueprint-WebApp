/**
 * Bare bones, the parts the public pages and the start form need beside `Bare.tsx`: a submit button with its line,
 * a numbered steps strip, form fields, a file picker, a check box, the consent line, upload progress, and the public
 * site's header and footer. The start form's optional parts open in place (`.bare-disclosure` in bare-public.css).
 * Styles: ./bare-public.css (loaded once in main.tsx). Like Bare.tsx, these parts carry no words of their own;
 * every word is passed in by the screen.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, type ChangeEvent, type InputHTMLAttributes, type ReactNode,
  type TextareaHTMLAttributes } from "react";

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

/**
 * A textarea that grows with its text (owner, 2026-11-30: a site describes its job "as descriptive as possible"): never
 * shorter than `rows` lines, never taller than `maxRows`, after which it scrolls inside, so the fields under it stay a
 * short scroll away. It is measured after every render, on every keystroke, when the window resizes and when web fonts
 * finish loading; with no layout to read (no line height or scroll height), its height is left to `rows`. A person can
 * still drag it taller. Returns the ref for the textarea and its `onChange`, which measures first and then calls the given
 * one. A keystroke's re-render measures nothing again: a measurement is skipped when the text, the box's width, its line
 * height, padding, border and `rows`..`maxRows` and the height it was given are all what the last one was taken for.
 */
export function useGrowingTextarea<T extends HTMLTextAreaElement>(rows: number, maxRows: number,
  onChange?: (event: ChangeEvent<T>) => void) {
  const box = useRef<T | null>(null);
  const measured = useRef<{ element: T; key: string; width: number; height: string } | null>(null);
  const fit = useCallback((force = false) => {
    const element = box.current;
    if (!element || typeof window === "undefined") return;
    const style = window.getComputedStyle(element);
    const line = parseFloat(style.lineHeight);
    const padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    const border = (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
    if (!Number.isFinite(line) || line <= 0) return;
    // The width is read last and only for text: it decides the wrapping, and reading it can cost a layout.
    const key = `${rows}/${maxRows}/${line}/${padding}/${border}/${element.value}`, last = measured.current;
    if (!force && last?.element === element && last.key === key && last.height === element.style.height
      && (!element.value || last.width === element.offsetWidth)) return;
    // Empty, it is `rows` lines whatever its example says (a long placeholder does not stretch it).
    if (!element.value) {
      element.style.height = `${rows * line + padding + border}px`;
      element.style.overflowY = "hidden";
      measured.current = { element, key, width: -1, height: element.style.height };
      return;
    }
    // Measured at its natural height, keeping the page where it was (a shrinking box can move the page under the reader).
    const scrolledTo = window.scrollY;
    element.style.height = "auto";
    if (element.scrollHeight <= 0) { element.style.height = ""; measured.current = null; return; }
    const content = element.scrollHeight - padding, width = element.offsetWidth;
    const tallest = maxRows * line;
    element.style.height = `${Math.min(Math.max(content, rows * line), tallest) + padding + border}px`;
    element.style.overflowY = content > tallest ? "auto" : "hidden";
    measured.current = { element, key, width, height: element.style.height };
    if (window.scrollY !== scrolledTo) window.scrollTo({ top: scrolledTo });
  }, [rows, maxRows]);
  useLayoutEffect(() => fit());
  useEffect(() => {
    // A resize can change the font size without the width; a font swap can change the wrapping without either.
    const refit = () => fit(true), fonts = typeof document !== "undefined" ? document.fonts : undefined;
    window.addEventListener("resize", refit);
    fonts?.addEventListener?.("loadingdone", refit);
    return () => {
      window.removeEventListener("resize", refit);
      fonts?.removeEventListener?.("loadingdone", refit);
    };
  }, [fit]);
  return { ref: box, onChange: (event: ChangeEvent<T>) => { fit(); onChange?.(event); } };
}

/** `BareTextarea` that grows with its text (`useGrowingTextarea`), from `rows` lines (5) to `maxRows` (18). */
export function BareGrowingTextarea({ rows = 5, maxRows = 18, onChange, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  rows?: number; maxRows?: number;
}) {
  const grows = useGrowingTextarea<HTMLTextAreaElement>(rows, maxRows, onChange);
  return <textarea {...props} ref={grows.ref} rows={rows} onChange={grows.onChange}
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
