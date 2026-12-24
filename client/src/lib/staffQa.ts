// Local safety switches only. The server independently verifies each signature
// and expiry before excluding a visit. Never copy a marker into an event.
function marked(name: string) {
  try {
    return typeof document !== "undefined" &&
      document.cookie.split(";").some(part => part.trim().startsWith(name + "="));
  } catch {
    return false;
  }
}
export function staffQaActive() {
  return marked("fs_staff_qa");
}
/** A staff test, or a browser where staff have signed in: isolated, and never sent to Meta. */
export function internalBrowser() {
  return staffQaActive() || marked("fs_staff_browser");
}
/** The browser says a script is driving it. */
export function automatedBrowser() {
  return typeof navigator !== "undefined" && navigator.webdriver === true;
}
/** The browser is preparing a page nobody has opened yet. */
export function prerendering() {
  return typeof document !== "undefined" && (document as Document & { prerendering?: boolean }).prerendering === true;
}
