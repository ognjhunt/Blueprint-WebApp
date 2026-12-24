/** Addresses answered with `X-Robots-Tag: noindex, nofollow`. */
const noIndexPathPatterns = [
  /^\/admin(?:\/|$)/,
  /^\/dashboard(?:\/|$)/,
  /^\/onboarding(?:\/|$)/,
  /^\/settings(?:\/|$)/,
  /^\/requests(?:\/|$)/,
  /^\/portal(?:\/|$)/,
  /^\/sign-in(?:\/|$)/,
  /^\/login(?:\/|$)/,
  /^\/forgot-password(?:\/|$)/,
  /^\/signup(?:\/|$)/,
  /^\/off-waitlist-signup(?:\/|$)/,
  /^\/capture-app\/?$/,
  /^\/world-models\/[^/]+\/(?:start|workspace)(?:\/|$)/,
  // Private links and signed-in surfaces: a site's claim and capture links,
  // shared result pages, the workspace, and ops/internal tooling.
  /^\/claim(?:\/|$)/,
  /^\/capture-upload(?:\/|$)/,
  /^\/your-jobs(?:\/|$)/,
  /^\/partners\/application(?:\/|$)/,
  /^\/readiness-brief(?:\/|$)/,
  // A company's page for one job, signed-in only. Not the public job pages (`j-…`, `public-job-pages.ts`), which are
  // indexed while open and say noindex themselves once closed.
  /^\/jobs\/(?!j-)[^/]+\/?$/,
  /^\/app(?:\/|$)/,
  /^\/ops(?:\/|$)/,
  /^\/internal(?:\/|$)/,
  /^\/beta\/capturer-guide(?:\/|$)/,
];

export function shouldNoIndexPath(pathname: string) {
  return noIndexPathPatterns.some((pattern) => pattern.test(pathname));
}
