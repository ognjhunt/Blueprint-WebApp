import RobotTeamSignUpFlow from "./RobotTeamSignUpFlow";
import { MarketingRedirect } from "./MarketingRedirect";
import { isRobotTeamSignup, siteSignupDestination } from "@/lib/siteOnboarding";
import { SEO } from "@/components/SEO";
import { POSTING_OPEN } from "@/lib/client-env";
import { NO_ACCOUNT_TO_CHECK, SITE_ACTION } from "@/lib/publicCopy";
import { AuthLayout } from "@/components/auth/AuthLayout";

/** Sites submit their job first; robot accounts retain the invitation flow. */
export default function BusinessSignUpFlow() {
  const search = typeof window === "undefined" ? "" : window.location.search;
  if (isRobotTeamSignup(search)) return <RobotTeamSignUpFlow />;
  const destination = siteSignupDestination(search);
  return <AuthLayout>
    <SEO noIndex title={`${SITE_ACTION} | Fullshift`} description={NO_ACCOUNT_TO_CHECK} canonical="/signup/business" />
    <MarketingRedirect to={destination} preserveQuery={false} />
    <h1>{SITE_ACTION}</h1>
    {/* A job is posted from its description (owner, 2026-11-29); a video is optional (stress test C-9). The start form's
        own fields are not restated here (owner, 2026-12-01). */}
    <p className="auth-description">{POSTING_OPEN ? "You can save your job to an account after you post it." : NO_ACCOUNT_TO_CHECK}</p>
    <p><a className="auth-primary" href={destination}>{SITE_ACTION}</a></p>
  </AuthLayout>;
}
