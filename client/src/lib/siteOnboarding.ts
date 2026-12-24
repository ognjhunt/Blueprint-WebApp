/**
 * Whether a sign-up address is a deployment company's: its invitation, or the robot-team persona. Read by the page
 * (`BusinessSignUpFlow`) and by the server, which answers the two apart.
 */
export function isRobotTeamSignup(search: string): boolean {
  const params = new URLSearchParams(search);
  return params.has("invitation") || (params.get("buyerType") || params.get("persona") || "").replaceAll("-", "_") === "robot_team";
}

/** Legacy signup links start with a job; a signed claim resumes an existing job. */
export function siteSignupDestination(search: string): string {
  const params = new URLSearchParams(search);
  const returnTo = params.get("returnTo");
  if (returnTo && /^\/claim\/[A-Za-z0-9_.-]+(?:\?(?:auto=1|mode=signin))?$/.test(returnTo)) return returnTo;
  const context = new URLSearchParams();
  // Never "authoring": the development consent boxes are not reachable from a public link (owner rule, 2026-11-20).
  for (const key of ["ref", "source", "intent", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) {
    const value = params.get(key);
    if (value && value.length <= 200) context.set(key, value);
  }
  return `/post${context.size ? `?${context}` : ""}`;
}
