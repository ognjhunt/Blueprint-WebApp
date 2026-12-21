/**
 * A video file's length in seconds as this browser reads it, or null when the browser cannot open it (a phone's own
 * format on another machine, say) or takes too long. Only the file's header is read, from the device: nothing is sent.
 * The server measures every video again, so null means "let the server say".
 */
export function videoSeconds(file: File, timeoutMs = 4000): Promise<number | null> {
  return new Promise(resolve => {
    if (typeof document === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return resolve(null);
    const url = URL.createObjectURL(file);
    const probe = document.createElement("video");
    let settled = false;
    const finish = (seconds: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      probe.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(seconds);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    probe.preload = "metadata";
    probe.muted = true;
    probe.onloadedmetadata = () => finish(Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : null);
    probe.onerror = () => finish(null);
    probe.src = url;
  });
}
