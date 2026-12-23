// A local safety switch only. The server independently verifies the signature
// and expiry before excluding a visit. Never copy the marker into an event.
export function staffQaActive() {
  try {
    return typeof document !== "undefined" &&
      document.cookie.split(";").some(part => part.trim().startsWith("fs_staff_qa="));
  } catch {
    return false;
  }
}
