/**
 * The upload limit for a site's video, shared by the start form, the job page and the upload route.
 *
 * 1,000,000,000 bytes (1 GB; owner, 2026-12-02): the largest video BlueprintCapture's `extractFrames` reads frames from
 * inline by default. The route took up to 2 GiB before, so a video between the two was saved ("Got it. Your video is
 * saved.") and its job was later ended asking for a shorter clip (`server/utils/websiteLargeVideoBlock.ts`, kept as the
 * backstop for a deployment whose own limit is lower). The upload route's `SELF_CAPTURE_MAX_UPLOAD_BYTES` defaults to
 * this and can still be set; the browser checks a file against this before any byte is sent.
 */
export const MAX_CAPTURE_VIDEO_BYTES = 1_000_000_000;

/** A byte limit as a site reads it, in decimal units: 1,000,000,000 bytes is "1 GB". */
function sizeLabel(bytes: number): string {
  for (const [unit, label] of [[1e9, "GB"], [1e6, "MB"], [1e3, "KB"]] as const) {
    if (bytes >= unit) return `${Number((bytes / unit).toFixed(1))} ${label}`;
  }
  return `${bytes} bytes`;
}

/** What the site reads when its video is over a limit: in the browser, and from the server (413, `video_too_large`). */
export function videoTooLargeMessage(limitBytes: number = MAX_CAPTURE_VIDEO_BYTES): string {
  const limit = Number.isSafeInteger(limitBytes) && limitBytes > 0 ? limitBytes : MAX_CAPTURE_VIDEO_BYTES;
  return `This video is over ${sizeLabel(limit)}. Trim it or record at 1080p, then add it again.`;
}

/** The sentence at the default limit, 1 GB. */
export const VIDEO_TOO_LARGE = videoTooLargeMessage();
