import { useEffect, useState } from "react";
import { businessCase, missingWork, workLabels } from "@/lib/managedContract";
import { outcomeText, type ReviewItem } from "@/lib/firstRobot";
import { useStaffRecords } from "./useStaffRecords";

const status = {
  transferred: "In Office",
  test: "Internal test",
  notified: "Alert sent",
  review: "Review",
  watch: "Saved for later",
  paused: "Check delivery",
};
const dollars = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
function suggestion(item: ReviewItem) {
  const { request: r } = item;
  if (item.stage === "paused") return "Check the email record before considering any further contact.";
  if (item.stage === "transferred") return "Continue in Office. Check permission before contact.";
  if (item.stage === "notified") return "One-time alert completed. Wait for a separate review request.";
  if (item.stage === "test") return "Test only. No outbound actions.";
  const missing = missingWork(r.work);
  if (missing.length) return "Clarify " + missing[0] + (item.stage === "watch" ? ". Alert permission only." : ".");
  if (!item.ready) return outcomeText[item.outcome];
  if (item.stage === "watch") return "A setup now fits. Review the evidence before sending the one-time alert.";
  const estimate = r.economics && businessCase(r.economics);
  if (estimate?.monthly == null) return "Confirm avoidable paid hours, activity and upkeep in the review.";
  return estimate.monthly <= 0
    ? "No net operating benefit. Check the baseline before quoting."
    : "Estimated monthly benefit before equipment is " +
        dollars(estimate.monthly) +
        (estimate.ceiling !== null ? ". Installed target up to " + dollars(estimate.ceiling) : "") +
        ".";
}

export function RobotReviews() {
  const post = useStaffRecords();
  const [items, list] = useState<ReviewItem[]>([]);
  const [busy, loading] = useState(true);
  const [available, setAvailable] = useState(false);
  const [notice, say] = useState("");
  const [pendingStops, setPendingStops] = useState(false);
  const [focus, select] = useState("action");
  const [version, refresh] = useState(0);
  const [decision, review] = useState("");
  const [group, identify] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    loading(true);
    setAvailable(false);
    identify({});
    async function read() {
      const all: ReviewItem[] = [];
      let cursor: string | undefined;
      do {
        const next: { items: ReviewItem[]; pendingStops?: boolean; cursor?: string } = await post(
          "robot-reviews",
          cursor ? { cursor } : {},
        );
        if (!active) return;
        if (!cursor) setPendingStops(!!next.pendingStops);
        all.push(...next.items);
        cursor = next.cursor;
      } while (cursor);
      if (active) {
        list(all.sort((a, b) => Number(b.ready) - Number(a.ready) || a.at - b.at));
        setAvailable(true);
      }
    }
    void read()
      .catch(() => {
        if (active) {
          list([]);
          say("Private reviews unavailable. Try again.");
        }
      })
      .finally(() => {
        if (active) loading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);
  async function act({ id, revision, stage }: ReviewItem) {
    const correct = stage === "transferred";
    if (busy || (correct ? !group[id] : decision !== id)) return;
    loading(true);
    say("");
    try {
      await post("robot-decision", {
        id,
        revision,
        op: correct ? "identify" : stage === "watch" ? "notify" : "transfer",
        reviewed: true,
        ...(stage !== "watch" && group[id] ? { business: group[id] } : {}),
      });
      say(
        correct ? "Business count updated." : stage === "watch" ? "Alert sent." : "Office received the private review.",
      );
    } catch {
      say("Action unconfirmed. Check the refreshed record, permissions and connection before retrying.");
    } finally {
      review("");
      refresh((n) => n + 1);
    }
  }
  const companies = new Map<string, ReviewItem>();
  for (const entry of items)
    if (entry.confirmedBusiness && entry.stage === "transferred") companies.set(entry.confirmedBusiness, entry);
  const contacts = new Set(
    items.filter((i) => i.stage === "transferred" || (i.ready && i.stage === "review")).map((i) => i.business),
  );
  const alerts = items.filter((i) => i.ready && i.stage === "watch").length;
  const shown = items.filter(
    (i) =>
      focus === "all" ||
      (focus === "action" ? i.ready || i.stage === "review" || i.stage === "paused" : i.stage === focus),
  );
  return (
    <section className="fr-desk" aria-labelledby="fr-desk-title">
      <div>
        <h2 id="fr-desk-title">Deployment reviews</h2>
        {available && !busy && pendingStops && (
          <p role="status">
            Some withdrawn requests are waiting for Office to confirm removal. Recheck setups to retry.
          </p>
        )}
        {available && !busy && (
          <>
            <p className="fr-primary-count">
              {companies.size} qualified {companies.size === 1 ? "business" : "businesses"} requesting reviews
            </p>
            <p>
              {contacts.size} eligible {contacts.size === 1 ? "contact" : "contacts"} ·{" "}
              {alerts} newly eligible {alerts === 1 ? "alert" : "alerts"} ·{" "}
              {items.filter((i) => i.stage === "transferred").length} handed off
            </p>
            <small>
              Each business counts once after staff confirm it and send a review to Office. Contacts count verified
              inboxes with a current match or handoff.
            </small>
          </>
        )}
      </div>
      <div className="fr-commands">
        <select
          aria-label="Review filter"
          value={focus}
          onChange={(e) => {
            select(e.target.value);
            review("");
          }}
        >
          <option value="action">Needs attention</option>
          <option value="watch">Saved jobs</option>
          <option value="transferred">Handed off</option>
          <option value="all">All active</option>
        </select>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            say("");
            review("");
            refresh((n) => n + 1);
          }}
        >
          Recheck setups
        </button>
      </div>
      <p role="status">
        {busy ? "Checking permissions and benchmarks…" : notice || (!shown.length ? "No matching requests." : "")}
      </p>
      {!busy &&
        shown.map((item) => {
          const { request: r, id, stage } = item,
            w = r.work;
          const ready = item.ready && (stage === "review" || stage === "watch");
          return (
            <details key={id + "-" + item.revision}>
              <summary>
                <strong>
                  {status[stage]} · {workLabels.task[w.task ?? "other"]}
                </strong>{" "}
                · {new Date(item.at).toLocaleDateString()} · {suggestion(item)}
              </summary>
              <p>
                {r.task} {r.context}
              </p>
              <p>
                {w.item && workLabels.item[w.item]} · {w.feed && workLabels.feed[w.feed]} ·{" "}
                {w.variation.map((k) => workLabels.variation[k]).join(", ")}
              </p>
              <p>
                {w.finish.map((k) => workLabels.finish[k]).join(", ")} · {w.units ?? "?"}{" "}
                {w.unit ? workLabels.unit[w.unit] : "units"} / {w.windowHours ?? "?"} h · {w.minimumSuccess ?? 95}%
                minimum
              </p>
              <p>{outcomeText[item.outcome]}</p>
              {item.run && (
                <p>
                  <a href={item.run.href} target="_blank" rel="noreferrer">
                    {item.run.source}
                  </a>{" "}
                  · {item.run.successes}/{item.run.attempts} independent ·{" "}
                  {Math.floor((item.run.successes * 36000) / item.run.elapsedSeconds) / 10} good units/h ·{" "}
                  {item.run.arms.join(" + ")} · {item.run.gripper} · {item.run.cameras}
                </p>
              )}
              {item.caseId && <p>Office record · {item.caseId}</p>}
              <p>
                Reference FR-{id} · Revision {item.revision} · Equipment {r.payment}
              </p>
              {r.economics && (
                <details>
                  <summary>Shared estimates</summary>
                  <dl>
                    {Object.entries(r.economics).map(([key, value]) => (
                      <div key={key}>
                        <dt>{key.replace(/([A-Z])/g, " $1")}</dt>
                        <dd>{value ?? "Unknown"}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
              {r.intent === "review" && (
                <p>
                  Private reply address · {r.email}
                  {r.city ? " · " + r.city : ""}
                </p>
              )}
              {(stage === "transferred" || (stage === "review" && ready)) && (
                <>
                  <label>
                    {item.confirmedBusiness
                      ? "Business confirmed · " + item.confirmedBusiness.slice(0, 8)
                      : "Confirm the business when known"}{" "}
                    <select
                      aria-label="Business for this review"
                      value={group[id] ?? ""}
                      disabled={busy}
                      onChange={(e) => identify({ ...group, [id]: e.target.value })}
                    >
                      <option value="">{stage === "transferred" ? "Keep current count" : "Identify later"}</option>
                      <option value="new">Confirmed distinct business</option>
                      {[...companies]
                        .filter(([key]) => key !== item.confirmedBusiness)
                        .map(([key, peer]) => (
                          <option key={key} value={peer.id}>
                            Same as {peer.request.email} · {key.slice(0, 8)}
                          </option>
                        ))}
                      {item.confirmedBusiness && <option value="later">Remove from confirmed count</option>}
                    </select>
                  </label>
                  {stage === "transferred" && (
                    <button type="button" disabled={busy || !group[id]} onClick={() => void act(item)}>
                      Update business count
                    </button>
                  )}
                </>
              )}
              {ready && (
                <>
                  <p>
                    {stage === "review"
                      ? "Office receives the reviewed wording, requirements, source reference and permitted estimates. Email and videos stay here."
                      : "One email tells this contact that a setup now fits and invites a new check. No review is opened."}
                  </p>
                  <label className="fr-confirm">
                    <input
                      type="checkbox"
                      checked={decision === id}
                      onChange={(e) => review(e.target.checked ? id : "")}
                    />
                    <span>
                      I verified the task, material, finish and measured pace. The wording contains no contact details
                      or private site identifiers.
                    </span>
                  </label>
                  <button type="button" disabled={decision !== id} onClick={() => void act(item)}>
                    {stage === "watch" ? "Send one setup alert" : "Send reviewed job to Office"}
                  </button>
                </>
              )}
            </details>
          );
        })}
    </section>
  );
}
