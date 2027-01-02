import { z } from "zod";
import { approvalRoles, interestChoices, interested, managementChoices, prefersOwnership, nextSteps, paymentChoices, preferenceKeys, retiredPayment, type Preferences } from "../../client/src/lib/deploymentPreferences";
import type { UpdateRequest } from "../../client/src/lib/taskUpdates";
import { amount } from "./jobEconomics";

const keys = <T extends Record<string, string>>(o: T) => z.enum(Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]);
const management = keys(managementChoices), interest = keys(interestChoices);
const payment = keys(paymentChoices), authority = keys(approvalRoles), nextStep = keys(nextSteps);
const budget = z.number().int().min(0).max(1000000);
const hours = z.number().positive().max(168);
export const preferencesSchema = z.strictObject({
  payment: payment.optional(), management: management.optional(), authority: authority.optional(), nextStep: nextStep.optional(),
  monthlyBudget: budget.optional(), robotHours: hours.optional(),
  hire: interest.optional(), hireMonthly: z.number().positive().max(1000000).optional(),
  outsideWork: interest.optional(), outsideHours: hours.optional(), outsideRate: z.number().positive().max(10000).optional(),
  fromDescription: z.array(z.enum(preferenceKeys)).max(preferenceKeys.length).optional(),
}).refine(p => !p.fromDescription || (new Set(p.fromDescription).size === p.fromDescription.length &&
  p.fromDescription.every(k => p[k] !== undefined)))
  // Only somebody who said they would own the robot is asked who manages it and whether it may work for others.
  .refine(p => (!p.management && !p.outsideWork) || (prefersOwnership(p.payment) && !p.fromDescription?.includes("payment")))
  .refine(p => p.hireMonthly === undefined || interested(p.hire))
  .refine(p => (p.outsideHours === undefined && p.outsideRate === undefined) || interested(p.outsideWork));

// The review selects evidence, never a dollar amount or an estimated runtime.
// Only source-backed suggestions from this response may seed the private form.
const choice = <T extends z.ZodType>(value: T) => z.strictObject({ value, quote: z.string() }).nullable();
export const deploymentReading = z.strictObject({
  payment: choice(payment), authority: choice(authority), nextStep: choice(nextStep),
  monthlyBudget: z.string().nullable(), robotHours: z.string().nullable(),
  items: z.array(z.string()), presentation: z.array(z.string()), acceptance: z.array(z.string()),
}).nullable();

const negative = /\b(?:no|never|not|without|instead of|rather than|used to|previously|rejected|cannot|won['’]t|can['’]t|don['’]t|doesn['’]t|isn['’]t)\b/i;
function evidence(task: string, quote?: string | null, conflict?: RegExp) {
  if (!quote || quote.length > 240 || quote.trim().length < 2) return;
  const q = quote.toLowerCase().trim(), at = task.indexOf(q);
  if (at < 0 || task.lastIndexOf(q) !== at) return;
  // Check the surrounding clause too, in case a selected span drops a negation.
  const before = task.slice(0, at).split(/[.!?;\n]/).pop()!;
  const after = task.slice(at + q.length).split(/[.!?;\n]/)[0];
  if (conflict?.test(before + q + after)) return;
  if (/\b(?:if|unless|hypothetically)\b/i.test(before + q)) return;
  if (negative.test(before.slice(-60) + q) || /^\s*(?:isn't|is not|won't|doesn't|was rejected|is too much)\b/i.test(after)) return;
  return q;
}
export function readPreferences(text: string, reading?: z.infer<typeof deploymentReading>): Preferences | undefined {
  if (!reading) return;
  const task = text.toLowerCase();
  const { payment, authority, nextStep, monthlyBudget, robotHours } = reading;
  const p: Preferences = {};
  const how = evidence(task, payment?.quote);
  if (payment && how && !retiredPayment(payment.value) && ({
    buy: /\b(buy|purchase|outright|upfront|cash)\b/, finance: /\b(financ\w*|loan|installments?)\b/,
    service: /\b(rent\w*|raas|service.only|subscription)\b/, flexible: /\b(cheape\w*|costs? less|either|flexible)\b/,
    exploring: /\b(explor\w*|research\w*)\b/,
  })[payment.value].test(how)) p.payment = payment.value;
  const who = evidence(task, authority?.quote);
  if (authority && who && ({
    decide: /\bi (?:can |will |am authorized to |personally )?(?:approve|authorize|sign off|decide|have (?:the )?final say|make (?:the )?final decision)\b/,
    help: /\b(help|share|joint|committee|part of)\b/,
    approval: /\b(approval|approves?|signs? off|permission)\b/, research: /\bresearch\w*\b/,
  })[authority.value].test(who)) p.authority = authority.value;
  const next = evidence(task, nextStep?.quote);
  if (nextStep && next && ({
    proof: /\b(proof|example\w*|demo\w*|video|see it)\b/, trial: /\b(pilot|trial|try|test)\b/,
    proposal: /\b(quote|proposal|pricing|estimate|price)\b/, discuss: /\b(talk|call|discuss|speak)\b/,
    alerts: /\b(notify|alert|updates?|let me know)\b/,
  })[nextStep.value].test(next)) p.nextStep = nextStep.value;
  // "Budget is $4k/month" may be cut out of "labor budget is $4k/month".
  const limit = evidence(task, monthlyBudget, /\b(payroll|salar\w*|wages?|labou?r|staff|employees?|lease|loan|financing|installation|maintenance|repairs?)\b/);
  if (limit && /\b(month(?:ly)?|mo)\b/.test(limit) && /\b(budget|limit|can spend|could spend|afford|up to|max(?:imum)?|cap|ceiling|under)\b/.test(limit)
    && !/\b(rent|current\w*|between|from|per hour|each|per item|alone|only)\b/.test(limit)) {
    const money = limit.match(/\$\s*\d[\d,]*(?:\.\d+)?k?\b/g);
    if (money?.length === 1 && !/\d\s*(?:[-–—]|to)\s*\$?\d/.test(limit)) {
      const value = amount(task, limit, "month");
      if (value && budget.safeParse(value).success) p.monthlyBudget = value;
    }
  }
  const window = evidence(task, robotHours, /\b(staff|people|team|labou?r|combined|workers?|overtime|shift length)\b/);
  if (window && /\b(robot\w*|machine|automation|cell)\b/.test(window) &&
    /\b(?:hours?|hrs?)\s*(?:(?:a|per|each|every)\s+|\/\s*)?(?:week(?:ly)?|wk)\b/.test(window)) {
    // "One robot could run 40 hours a week" has one duration, not two.
    const duration = window.replace(/^.*?\b(?:one|1) (?:robot|machine|cell)\b/, "");
    const value = amount(task, duration);
    if (value && hours.safeParse(value).success) p.robotHours = value;
  }
  const source = preferenceKeys.filter(k => p[k] !== undefined);
  if (source.length) return { ...p, fromDescription: source };
}

// A shortlist for staff to assess. Never substitute this for the evidence,
// price, permission and suppression checks at preview and send time.
export const demandFilters = z.strictObject({
  payment: payment.optional(), management: management.optional(), authority: authority.optional(), nextStep: nextStep.optional(),
  minimumBudget: budget.optional(), minimumHours: hours.optional(),
  availablePace: z.number().positive().max(1000000).optional(),
  handling: z.string().trim().min(1).max(100).optional(),
  answeredOnly: z.boolean().optional(),
});
export type DemandFilters = z.infer<typeof demandFilters>;
export function fitsDemand(r: UpdateRequest, f: DemandFilters) {
  const p = r.details?.preferences;
  if (f.management && f.management !== p?.management) return false;
  if (f.payment && f.payment !== p?.payment) return false;
  if (f.authority && f.authority !== p?.authority) return false;
  if (f.nextStep && f.nextStep !== p?.nextStep) return false;
  if (f.minimumBudget !== undefined && (p?.monthlyBudget == null || p.monthlyBudget < f.minimumBudget)) return false;
  if (f.minimumHours !== undefined && (p?.robotHours == null || p.robotHours < f.minimumHours)) return false;
  if (f.answeredOnly && p?.fromDescription?.some(k => k === "monthlyBudget" ? f.minimumBudget != null :
    k === "robotHours" ? f.minimumHours != null : f[k] != null)) return false;
  if (f.availablePace !== undefined) {
    const c = r.criterion;
    if (!(c?.barrier === "price" || c?.barrier === "pace") || !c.minimum || c.minimum.value > f.availablePace) return false;
  }
  if (f.handling) {
    const d = r.details, q = r.requirements;
    const text = [r.task, r.context, d?.notes, d?.keyRequirement, d?.followUp?.answer, d?.volume?.unit,
      r.criterion?.barrier === "step" && r.criterion.step, q?.items, q?.presentation, q?.acceptance,
      q?.steps, q?.exceptions, q?.constraints, q?.bottlenecks].flat().filter(Boolean).join(" ").toLowerCase();
    if (!f.handling.toLowerCase().split(/\s+/).every(word => text.includes(word))) return false;
  }
  return true;
}
