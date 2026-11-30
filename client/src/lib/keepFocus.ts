import { useCallback, useEffect, useRef, type RefObject } from "react";

/**
 * Keyboard focus through a press that saves (stress test 2026-11-29, H-22). A button that is `disabled` while it saves
 * drops the keyboard to the page's body (the browser's focus fix-up), and so does a button its result replaces. One
 * pattern for every such press:
 *
 * - `busyButton(busy)`: while busy the button is `aria-disabled`, never `disabled`, so focus stays on it. Its handler
 *   already ignores a press while busy; the styles that grey a disabled button grey this one too.
 * - `useFocusAfterPress(shown)`: `arm()` at the press that succeeded; once `shown` is truthy, the element on `target`
 *   (the line that replaces the button, with `tabIndex={-1}`) takes focus. A press that failed is never armed, so the
 *   keyboard stays on the button, which is still there.
 */
export function busyButton(busy: boolean): { "aria-disabled"?: true } {
  return busy ? { "aria-disabled": true } : {};
}

export function useFocusAfterPress<T extends HTMLElement>(shown: unknown, existing?: RefObject<T>) {
  const armed = useRef(false);
  const own = useRef<T>(null);
  const target: RefObject<T> = existing ?? own;
  useEffect(() => {
    if (!armed.current || !shown || !target.current) return;
    armed.current = false;
    target.current.focus();
  }, [shown, target]);
  const arm = useCallback(() => { armed.current = true; }, []);
  return { arm, target };
}
