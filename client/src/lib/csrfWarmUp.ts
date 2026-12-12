import { warmCsrfToken } from "./csrf";
import { schedulePostLoadIdleTask } from "./idleTask";

/**
 * Reads the CSRF token ahead of the first press (`warmCsrfToken`): on the
 * first focus of an editable control anywhere, and when the browser is idle on
 * a page that exists to be acted on (`isAppPage`), at load or after an in-page
 * navigation (wouter dispatches pushState/replaceState). `/api/csrf` sets a
 * cookie, so a plain view of any other page reads nothing.
 */
export function installCsrfWarmUp(isAppPage: (pathname: string) => boolean): void {
  const onFocus = (event: FocusEvent) => {
    const target = event.target as HTMLElement | null;
    if (!target?.isContentEditable && !target?.matches?.("input,textarea,select")) return;
    document.removeEventListener("focusin", onFocus);
    warmCsrfToken();
  };
  document.addEventListener("focusin", onFocus);

  const onAppPage = () => isAppPage(window.location.pathname);
  let scheduled = false;
  const warmOnAppPage = () => {
    if (scheduled || !onAppPage()) return;
    scheduled = true;
    schedulePostLoadIdleTask(() => {
      scheduled = false;
      // A signed-out visitor is sent on to /sign-in; then nothing is read here.
      if (onAppPage()) warmCsrfToken();
    });
  };
  warmOnAppPage();
  for (const type of ["popstate", "pushState", "replaceState"]) window.addEventListener(type, warmOnAppPage);
}
