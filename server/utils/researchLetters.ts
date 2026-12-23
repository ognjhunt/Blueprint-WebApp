import { observations, type Finding, type DispatchChoice } from "../../client/src/lib/researchDesk";
import type { UpdateRequest } from "../../client/src/lib/taskUpdates";
import { edition, findings, type Watch } from "./weeklyResearch";
import { appOrigin } from "./appOrigin";
import { welcomeIntro, welcomeAsk, replyPrompt, stillLooking, type Note, type Story } from "./fieldNoteEmail";

export const privateButton = "[Open private answers]";
export const welcomeSubject = "You’re on the Fullshift waitlist";
export const welcomeText = welcomeIntro + "\n\n" + welcomeAsk + " " + replyPrompt;

const sentence = (s: string) => s[0].toUpperCase() + s.slice(1);
function story(f: Finding, r?: UpdateRequest): Story {
  const [topic, action, why, test] = observations[f.kind][f.action];
  const image = f.kind === "packing_kitting" ? "packing" : f.kind === "palletizing" ? "stacking"
    : f.kind === "pick_and_place" && f.action === 0 ? "picking" : "research";
  const heading = topic === "packing mixed orders" ? "Different items, one carton" :
    topic === "stacking mixed cases" ? "One pallet, different case sizes" : sentence(topic);
  const finding = topic === "packing mixed orders" && f.decision === "demo"
    ? "In a demo from " + f.company + ", a robot packed several kinds of products into one box."
    : topic === "stacking mixed cases" && f.decision === "trial"
    ? f.company + " says its robot stacked cases of different sizes in a customer trial."
    : f.decision === "trial"
    ? f.company + " reports that a robot was able to " + action + " in a customer trial."
    : f.company + " demonstrated how a robot can " + action + ".";
  const busy = r?.details?.priority === "staffing" && topic === "packing mixed orders" && (!r.criterion || ["pace", "exploring", "step", "other"].includes(r.criterion.barrier));
  return { heading: busy ? "Can it pack fast enough?" : heading, finding: busy ? "We can’t tell yet. " + finding : finding, image, grade:f.decision, company:f.company, url:f.url,
    date: new Date(f.published).toLocaleDateString("en-US",{timeZone:"UTC",month:"short",day:"numeric",year:"numeric"}),
    why: busy ? "Run a peak hour with the same crew." : sentence(why) + ".", question: r ? question(r, f) : test };
}

// Use the task to rank findings, never as email copy. The private page can show
// the actual numbers. No address, pay, free text or target rate in the inbox.
export function question(r: UpdateRequest, f: Finding) {
  const barrier = r.criterion?.barrier;
  if (barrier === "price" || r.details?.priority === "cost") return "What would a finished unit cost once setup, supervision and rework are included?";
  if (barrier === "minimum") return "Would the provider’s minimum hours fit the shifts you need to cover?";
  if (barrier === "coverage") return "Can a team install and support the robot in your area?";
  if (barrier === "timing") return "When could a team actually run a trial at your facility?";
  if (barrier === "reliability" || r.details?.priority === "quality") return "How often does a person have to step in to prevent a mistake?";
  if (r.details?.priority === "staffing" || r.details?.priority === "redeploy")
    return r.kind === "packing_kitting" && f.action === 0
      ? "Count finished orders, including time lost switching grips and fixing missed picks."
      : "Could the same crew keep up during a rush, including stops and rework?";
  if (barrier === "pace" || r.details?.priority === "output") return "How many finished units make it through a whole shift once you count errors and stops?";
  if (r.details?.priority === "safety") return "How are people kept safe when a jam or a missed grip needs attention?";
  return observations[f.kind][f.action][3];
}

export function progressFits(r: UpdateRequest, f: Finding, joined: number) {
  if (f.kind !== r.kind || Date.parse(f.published) <= joined) return false;
  const words = [r.task, r.context, r.details?.keyRequirement, r.criterion?.barrier === "step" && r.criterion.step].join(" ");
  if (r.kind === "pick_and_place" && f.action === 0) return /bag|pouch|poly|flexible/i.test(words);
  if (r.kind === "packing_kitting" && f.action === 1) return /box|carton|case size/i.test(words);
  if (r.kind === "palletizing" && f.action === 1) return /damage|dent|crush|uneven/i.test(words);
  return true;
}

export function composeResearch(choice: DispatchChoice, watch: Watch, r: UpdateRequest, joined: number, now: number) {
  const all = findings(watch, now);
  if (choice.channel === "progress") {
    const f = all.find(f => f.id === choice.finding);
    if (!f || !progressFits(r, f, joined)) return;
    const item = story(f, r);
    const note: Note = {type:"progress", story:item};
    return { subject: item.heading, note, text: [
      item.finding, "Read the source (" + item.date + ")\n" + item.url,
      "What to test next\n" + item.why + " " + item.question, stillLooking,
      "Review saved answers:\n" + privateButton,
    ].join("\n\n"), ids: [f.id] };
  }
  const { month, items } = edition(all, now);
  if (month !== choice.month || !items.length) return;
  const label = new Date(month + "-01").toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
  const note: Note = {type:"roundup",month:label,items:items.map(i=>story(i))};
  return { subject: "Robots at work · " + label, note, text: [
    ...note.items.map(s => s.heading + "\n" + s.finding + "\n" + s.url + " (" + s.date + ")\nBefore a trial\n" + s.question),
    "Ask about full shifts and local support before you plan a trial.",
    "Check a job for free:\n" + appOrigin() + "/post",
    "You can leave the monthly roundup and keep your job alerts.",
  ].join("\n\n"), ids: items.map(f => f.id) };
}
