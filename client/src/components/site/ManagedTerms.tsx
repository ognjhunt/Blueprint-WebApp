import { FIRST_ROBOT_VERSION } from "@/lib/firstRobot";
import { COMPANY } from "@/data/company";

// This supplement is versioned independently. It applies only to a new,
// affirmative first-robot request. Do not rewrite previous acceptances.
export function ManagedTerms({ document }: { document: "terms" | "privacy" }) {
  return <section id="first-robot" className="ms-legal ms-container" tabIndex={-1}>
    <h2>First robot {document === "terms" ? "service terms" : "privacy notice"}</h2>
    <p>Version {FIRST_ROBOT_VERSION} · Applies when you choose this service.</p>
    {document === "terms" ? <>
      <p>Your private job check and deployment review are free. Checking, saving a job or asking for a review places no order. Estimates depend on your inputs. A benchmark or video shows another run. It cannot establish safety, performance or savings at your site.</p>
      <p>You buy or finance equipment directly. Before you agree to a purchase, review the installed quote, what happens if the site test fails and what you could lose. Your purchase or financing agreement can continue even if managed service never starts.</p>
      <p>A separate written agreement covers Fullshift’s paid service. It specifies the work and acceptance shifts, active station time, any monthly management amount, support and cancellation. Recurring charges start only after both parties accept the required production shifts. Setup, waiting and downtime have no usage charge. Two arms working as one station count once.</p>
      <p>The provisions below about free introductions, posting and arrangements with deployment companies apply to the earlier marketplace. They do not authorize sharing a private review or set the terms of a managed deployment. Existing contracts keep their agreed terms.</p>
    </> : <>
      <p>We compare task categories, what changes, finish requirements and pace with Fullshift’s private benchmark records. Viewing a clip loads it through Fullshift. Following a source link visits the publisher’s website.</p>
      <p>We use your email to confirm a request. A review lets Fullshift staff use your job and answers to assess and contact you about this deployment. A separate choice includes the calculator details. Figures typed only in the calculator stay on your device unless you include them. The job description itself is covered by the job check notice below.</p>
      <p>Our deployment office receives only the reviewed job, work requirements, reference, permissions and any estimates you chose to include. Your email and video stay out of that handoff. We need separate permission to share your request with another company or use your media for training.</p>
      <p>A setup alert allows one email if an eligible setup covers your saved job. It does not authorize a deployment review. We keep confirmed requests for up to one year. Enter the stop code in your email at <a href="/post#stop-updates">Manage requests</a> to delete one sooner. The original job check, signed commitments and required financial records have separate retention rules. Contact <a href={"mailto:"+COMPANY.emails.privacy}>{COMPANY.emails.privacy}</a> for changes or deletion help.</p>
    </>}
  </section>;
}
