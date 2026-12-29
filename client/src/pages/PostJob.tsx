/**
 * The site's front door: Post a job (`/post`, and `/contact/site-operator` for the links already sent). The start form owns
 * its screens. A page of its own, apart from Find jobs (`Contact.tsx`): as one page with it, `/post` downloaded the job
 * board's code and the company workspace's styles too.
 */
import { useEffect, useState } from "react";
import { useLocation } from "wouter";

import type { ReviewedTask } from "@/lib/taskUpdates";
import { MatchReview } from "@/components/site/TaskUpdates";
import { ManageUpdates } from "@/components/site/ManageUpdates";
import { WaitlistEditor } from "@/components/site/WaitlistEditor";
import { SEO } from "@/components/SEO";
import { loadCaptureLiveStatus } from "@/components/site/CaptureLiveStatusLater";
import { SiteCaptureStart } from "@/components/site/SiteCaptureStart";
import { blankCheckVisit } from "@/lib/blankCheck";
import { schedulePostLoadIdleTask } from "@/lib/idleTask";
import { SITE_ACTION, POST_PATH, START_SEO_DESCRIPTION } from "@/lib/publicCopy";
import "@/components/site/jobPageStyles";

export default function PostJob() {
  // A link inside the app that opens this page with nothing to show; a page load is sent home before it gets here.
  const [blank] = useState(blankCheckVisit);
  const [, navigate] = useLocation();
  useEffect(() => { if (blank) navigate("/" + window.location.search, { replace: true }); }, [blank, navigate]);
  // The saved screen's live status line comes apart from the form's code; it is fetched at idle once the page has loaded,
  // so a saved job's screen draws it at once.
  useEffect(() => {
    if (window.__fullshiftPrivateEdit) return;
    return schedulePostLoadIdleTask(() => {
      if (!window.__fullshiftPrivateEdit) void loadCaptureLiveStatus();
    });
  }, []);
  const [token] = useState(() => typeof window !== "undefined" &&
    (window as Window & { __fullshiftReview?: string }).__fullshiftReview);
  const [editToken, setEditToken] = useState(() => typeof window === "undefined" ? undefined : window.__fullshiftEdit);
  const [reviewed, setReviewed] = useState<ReviewedTask>();
  // The tab says what the form's heading says ("Check your job" while a job is checked); a first load says "Post a job".
  const [heading, setHeading] = useState<string>(SITE_ACTION);
  useEffect(() => {
    delete (window as Window & { __fullshiftReview?: string }).__fullshiftReview;
    delete window.__fullshiftEdit;
  }, []);
  const [stop, setStop] = useState(() => typeof window !== "undefined" && window.location.hash === "#stop-updates");
  useEffect(() => {
    const read = () => {
      const { pathname, hash } = window.location;
      if (/^\/post\/?$/i.test(pathname) && hash.startsWith("#edit-updates=")) {
        const candidate = hash.slice("#edit-updates=".length);
        window.__fullshiftPrivateEdit = true;
        setEditToken(/^[a-f0-9]{40}\.[a-f0-9]{64}$/.test(candidate) ? candidate : "");
        window.history.replaceState(window.history.state, "", pathname);
      }
      if (hash === "#stop-updates") setEditToken(undefined);
      setStop(hash === "#stop-updates");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  // The screens an email link opens name themselves in the tab; the form names its own.
  const title = stop ? "Your saved request" : editToken !== undefined ? "Your saved answers"
    : token && !reviewed ? "A new offer for your task" : heading;
  if (blank) return null;
  return (
    <>
      <SEO title={`${title} | Fullshift`} description={START_SEO_DESCRIPTION} canonical={POST_PATH} />
      <div className="bare-page dj-post-page">
        {stop ? <div className="bare-screen"><ManageUpdates /></div> : editToken !== undefined
          ? <div className="bare-screen"><WaitlistEditor key={editToken} token={editToken} /></div> : token && !reviewed
          ? <div className="bare-screen"><MatchReview token={token} choose={setReviewed} /></div>
          : <SiteCaptureStart reviewed={reviewed} onHeadingChange={setHeading} />}
      </div>
    </>
  );
}
