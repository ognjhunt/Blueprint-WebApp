/**
 * The site's front door: Post a job (`/post`, and `/contact/site-operator` for the links already sent). The start form owns
 * its screens. A page of its own, apart from Find jobs (`Contact.tsx`): as one page with it, `/post` downloaded the job
 * board's code and the company workspace's styles too.
 */
import { useEffect } from "react";

import { SEO } from "@/components/SEO";
import { loadCaptureLiveStatus } from "@/components/site/CaptureLiveStatusLater";
import { SiteCaptureStart } from "@/components/site/SiteCaptureStart";
import { schedulePostLoadIdleTask } from "@/lib/idleTask";
import { POST_JOB, POST_PATH, START_SEO_DESCRIPTION } from "@/lib/publicCopy";
import "@/components/site/jobPageStyles";

export default function PostJob() {
  // The saved screen's live status line comes apart from the form's code; it is fetched at idle once the page has loaded,
  // so a saved job's screen draws it at once.
  useEffect(() => schedulePostLoadIdleTask(() => void loadCaptureLiveStatus()), []);
  return (
    <>
      <SEO title={`${POST_JOB} | Blueprint`} description={START_SEO_DESCRIPTION} canonical={POST_PATH} />
      <div className="bare-page dj-post-page">
        <SiteCaptureStart />
      </div>
    </>
  );
}
