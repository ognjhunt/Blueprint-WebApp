import { openCookieSettings } from "@/components/CookieConsent";
import { META_NOTICE } from "@/lib/measurementConsent";

/** A separate, optional choice alongside the policy. No account or job agreement grants it. */
export function MeasurementNotice() {
  return <aside className="ms-legal" data-measure-ignore="" data-notice={META_NOTICE} aria-label="Website measurement">
    <details className="ms-legal-versions">
      <summary>Optional website analytics and Meta advertising notice</summary>
      <p>Effective December 23, 2026. Each choice starts off. You can use the site with both off.
        Accepting the Privacy Policy or choosing website analytics does not turn on Meta advertising.</p>
      <p><strong>Meta advertising.</strong> If you opt in, the Meta Pixel and server events can tell Meta when you visit a public page,
        complete a job check, join the waitlist, verify your email for updates or post a job. This helps us see which ads work.
        We send the event name, time, event ID, a fixed measurement page address, your IP address
        and browser information. If your landing link includes a Meta click identifier and you opt in,
        we can hold it in memory on this page for up to 30 minutes and include it in server events to match the ad click. We leave out form entries, email addresses, verification codes, video and private links.</p>
      <p>Meta may use its own identifiers to match events to ads or accounts. This may count as sharing
        for cross-context behavioral advertising. Meta describes its use and retention of data in the{" "}
        <a href="https://www.facebook.com/privacy/policy/" rel="noreferrer">Meta Privacy Policy</a>.</p>
      <p><strong>Website analytics.</strong> With this separate choice we count visits, active time, scroll depth,
        selected actions and outcomes. This includes whether you started entering a code and whether a waitlist or verified signup
        included a city. The code, city name and job role stay out of analytics. We use random browser and session IDs, screen size categories and campaign
        labels or ad IDs. For up to 30 days, Fullshift staff can see the first paid ad recorded for your visit
        alongside your private job check, even if you never sign up. Your description and assessment stay out of analytics.
        We schedule our event records for deletion after 30 days. Deletion can take longer.
        This schedule does not cover data Meta has already received.</p>
      <p><strong>Ad results at Fullshift.</strong> With website analytics on, you can separately let us count whether a signup
        qualifies for a robot at your facility. For up to 30 days after signup, we can connect its staff review
        to the ad that brought you here. We count a facility once per report. We never send this review or its facility code to advertisers.
        Leave the box unchecked to get the same updates. Deleting your request with its stop code removes it from future review counts.</p>
      <p>We save your choices and, if allowed, our analytics browser ID for up to 180 days. A detected Global Privacy
        Control or Do Not Track signal keeps optional measurement off. To stop new sharing, clear Meta advertising
        and save your preferences in{" "}
        <button type="button" className="ms-inline-link" onClick={openCookieSettings}>Cookie settings</button>.
        For privacy requests, email <a href="mailto:privacy@tryblueprint.io">privacy@tryblueprint.io</a>.</p>
    </details>
  </aside>;
}
