import { SEO } from "@/components/SEO";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";
import { AssemblyPlate } from "@/components/site/BenchArt";
import { FIND_JOBS, FIND_JOBS_PATH } from "@/lib/publicCopy";

/** An address the site does not have (Bench's "missing" screen, 2026-12-11): the title, a line, home and Find jobs, the plate. */
export default function NotFound() {
  return <MinimalSiteLayout>
    <SEO title="Page not found | Fullshift" description="This page could not be found. Go back to Fullshift to start a job or request access as a deployment company." noIndex />
    <div className="ms-not-found">
      <section className="ms-not-found-intro" aria-labelledby="not-found-title">
        <div className="ms-not-found-copy">
          <h1 id="not-found-title">Page not found</h1>
          <p className="ms-not-found-lead">The address may have changed. Find open jobs or start again from the home page.</p>
          <div className="ms-not-found-actions">
            <a className="ms-button" href="/">Go home</a>
            <a className="ms-not-found-link" href={FIND_JOBS_PATH}>{FIND_JOBS}</a>
          </div>
        </div>
        <div className="ms-not-found-art"><AssemblyPlate /></div>
      </section>
    </div>
  </MinimalSiteLayout>;
}
