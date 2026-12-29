import { preferencesSchema } from "./deploymentPreferences";
import { z } from "zod";
import { PAY_PERMISSION, jobRoles, periods, priorities, timelines } from "../../client/src/lib/matchDetails";
import { containsContactDetails, identifyingDetailsRemoved } from "../../client/src/lib/contactRedaction";
import { checkEmail } from "../../client/src/lib/emailAddress";
import { PILOT_OFFER_JOB_TYPES, US_STATE_CODES } from "../../client/src/lib/pilotOffers";
import { JOB_DESCRIPTION_MAX_LENGTH } from "../../client/src/lib/jobDescriptionLimit";
import { hasMoney } from "../../client/src/lib/jobMoney";
import { goalValues } from "../../client/src/lib/jobAdvice";
import { CITY_MAX, cleanCity, validCity, DESTINATION_PERMISSION, PROGRESS_VERSION, ROUNDUP_VERSION, WAITLIST_VERSION, UPDATE_VERSION, WAITLIST_VERSIONS } from "../../client/src/lib/taskUpdates";
import { FIRST_ROBOT_VERSION, outside } from "../../client/src/lib/firstRobot";
import { robotWork } from "./managedOffice";

// A record is read by its shape alone. The rules on its words apply when a person writes them: a rule
// tightened later must not make a saved request unreadable to staff, the roundup or its owner.
type Words = (max: number) => z.ZodType<string, string>;
const shape: Words = max => z.string().trim().min(1).max(max);
const brief: Words = max => z.string().trim().min(1).max(max).refine(s => /[a-z]/i.test(s)
  && !/[\x00-\x1f$]/.test(s) && !containsContactDetails(s)
  && !identifyingDetailsRemoved(s, { names: [], contacts: [], addresses: [] }));
const amount = z.number().finite().positive().max(1_000_000);
export const stateCode = z.string().refine(code => US_STATE_CODES.includes(code));
const cityName = z.string().max(CITY_MAX).transform(cleanCity).refine(validCity);
// A quote and the words it is from are compared with every run of space as one: a page may quote across a double space.
const oneSpaced = (words: string) => words.replace(/\s+/g, " ");
const quote = z.string().transform(oneSpaced).pipe(z.string().trim().min(2).max(240));
const quotes = z.array(quote).max(12);
const requirements = z.strictObject({
  primary: z.enum(goalValues).optional(), secondary: z.array(z.enum(goalValues)).max(goalValues.length),
  items: quotes.optional(), presentation: quotes.optional(), acceptance: quotes.optional(),
  steps: quotes, constraints: quotes, bottlenecks: quotes, exceptions: quotes, quantities: quotes, future: quotes,
  retained: quote.nullable(),
});
const minimum = z.strictObject({ value: amount, unit: z.literal("good_units_hour") }).optional();
const text: Words = max => z.string().trim().min(1).max(max).refine(s =>
  !/[\x00-\x1f$]/.test(s) && !hasMoney(s) && !containsContactDetails(s) &&
  !identifyingDetailsRemoved(s, { names: [], contacts: [], addresses: [] }));
const keys = <T extends object>(labels: T) => z.enum(Object.keys(labels) as [keyof T & string, ...(keyof T & string)[]]);

/** One saved request: `task` is the job's own words, `answer` every other written answer. */
function fields(task: Words, answer: Words) {
  const volume = z.strictObject({ value: amount, unit: answer(60).optional(), period: keys(periods) });
  const details = z.strictObject({
    estimate: z.strictObject({
      dailyHours: amount.max(24).optional(), daysPerWeek: amount.int().max(7).optional(),
      weeklyHours: amount.max(168).optional(), additional: volume.optional(),
      objective: z.enum(["reduce", "capacity", "redeploy"]).optional(),
      attended: z.boolean().optional(), paidSupport: z.boolean().optional(),
    }).optional(),
    preferences: preferencesSchema.optional(),
    role: keys(jobRoles).optional(),
    followUp: z.strictObject({ question: answer(512), answer: answer(300) }).optional(),
    volume: volume.optional(),
    people: amount.int().optional(), teamHours: amount.optional(),
    wage: z.strictObject({ hourly: amount, permission: z.literal(PAY_PERMISSION) }).optional(),
    keyRequirement: answer(100).optional(),
    priority: keys(priorities).optional(), timeline: keys(timelines).optional(), notes: answer(512).optional(),
  }).refine(d => !(d.teamHours && d.people && d.teamHours > 168 * d.people));
  return {
    details: details.optional(), city: shape(CITY_MAX).optional(),
    email: z.string().trim().toLowerCase().max(320).refine(s => !s.includes("/")),
    task: task(JOB_DESCRIPTION_MAX_LENGTH), kind: z.enum(PILOT_OFFER_JOB_TYPES), state: stateCode.optional(),
    context: task(512).optional(), requirements: requirements.optional(),
    source: z.enum(["accepted", "edited", "self"]), consent: z.enum([UPDATE_VERSION, ...WAITLIST_VERSIONS]),
    progress: z.literal(PROGRESS_VERSION).optional(),
    roundup: z.literal(ROUNDUP_VERSION).optional(),
    // Only its form is checked: a setup can leave the list while a page is open, or while a request is kept.
    setup: z.string().max(80).regex(/^setup-[a-z0-9]+(-[a-z0-9]+)*$/).optional(),
    criterion: z.discriminatedUnion("barrier", [
      z.object({ barrier: z.literal("price"), setupMaximum: amount.optional(), minimum, maximum: z.object({ value: amount, unit: z.enum(["usd_robot_hour", "usd_item"]) }).strict().optional() }).strict(),
      z.object({ barrier: z.literal("pace"), minimum }).strict(),
      z.object({ barrier: z.literal("step"), step: task(100).optional() }).strict(),
      z.object({ barrier: z.enum(["minimum", "coverage", "reliability", "timing", "other", "exploring"]) }).strict(),
    ]).optional(),
  };
}

// Who receives a setup and where it goes. The checks on every other written answer turn away the very phone and address
// this asks for, so these have their own: one line each, and nothing but these fields. No signup can carry them.
const destination = (line: Words, contact: Words) => z.strictObject({
  name: line(100), contact: contact(120), address: line(300), hours: line(200), spot: line(300),
  doorInches: z.number().finite().positive().max(500).optional(), power: z.boolean().optional(), internet: z.boolean().optional(),
  permission: z.literal(DESTINATION_PERMISSION),
});
const singleLine = (max: number) => z.string().trim().min(1).max(max).refine(s => !/[\p{Cc}\u2028\u2029]/u.test(s));
const reachable: Words = max => singleLine(max).refine(s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || s.replace(/\D/g, "").length >= 7);

export const storedRequest = z.object({ ...fields(shape, shape), destination: destination(shape, shape).optional() }).strict();

// A line break typed in the description box is a space, as it is in every other box. Also here, for a page
// that was already open when the box began to do it.
const oneLine: Words = max => z.string().transform(s => s.replace(/\s+/g, " ")).pipe(brief(max));
const writtenRequest = z.object({
  ...fields(brief, text),
  city: cityName.optional(),
  email: z.string().trim().toLowerCase().max(320).refine(s => !s.includes("/") && checkEmail(s).ok),
  task: oneLine(JOB_DESCRIPTION_MAX_LENGTH),
}).strict();

// Older requests without a state remain readable and deletable.
const screenedRequest = writtenRequest.extend({ consent:z.union([writtenRequest.shape.consent, z.literal(FIRST_ROBOT_VERSION)]) }).refine(r => r.criterion?.barrier !== "coverage" || !!r.state)
  // New requests share the review's amount check. Keep older records readable.
  .refine(({ task, context, criterion }) => !hasMoney([task, context].filter(Boolean).join(" "))
    && (criterion?.barrier !== "step" || !hasMoney(criterion.step ?? "")))
  .refine(({ task, context, requirements: facts }) => {
    if (!facts) return true;
    const original = oneSpaced([task, context].filter(Boolean).join(" "));
    return [...(facts.items ?? []), ...(facts.presentation ?? []), ...(facts.acceptance ?? []), ...facts.steps, ...facts.bottlenecks, ...facts.constraints, ...facts.exceptions, ...facts.quantities,
      ...facts.future, facts.retained].every(quote => !quote || original.includes(quote));
  });

// A saved request must never acquire wider consent by going through the other endpoint.
export const requestSchema = screenedRequest.safeExtend({ consent: z.literal(UPDATE_VERSION), progress: z.never().optional() });
// A page opened before the notice changed is saved under the words it showed.
export const waitlistSchema = screenedRequest.safeExtend({ consent: z.enum(WAITLIST_VERSIONS) })
  .refine(r => !r.progress || r.consent === WAITLIST_VERSION);

// A short-lived edit can replace only matching preferences. It cannot change
// the mailbox, original job, verification, expiry or newsletter permission.
const editToken = z.string().regex(/^[a-f0-9]{40}\.[a-f0-9]{64}$/);
export const destinationSchema = z.strictObject({ token: editToken, destination: destination(singleLine, reachable) });
export const editSchema = writtenRequest.pick({ details: true, state: true, criterion: true }).extend({
  city: cityName.nullable().optional(),
  token: editToken,
}).strict().refine(({ criterion }) => criterion?.barrier !== "step" || !hasMoney(criterion.step ?? ""));

// A sequence is scoped to the original signup lease. Only the private
// answers can be revised, never an address, setup id or consent.
export const estimateSchema = editSchema.safeExtend({
  sequence: z.number().int().positive().max(1_000_000),
  details: writtenRequest.shape.details.unwrap(),
  city: cityName.nullable(),
});

// First-robot reviews reuse the existing contact, amount and exact-quote screens.
// They carry their own narrow consent and cannot join the old matching audience.
const cost = z.number().finite().nonnegative().max(1e9);
const firstCosts = z.strictObject({
  monthlyLaborHours:cost.nullable(),hourlyCost:cost.positive().nullable(),avoidedHours:cost.nullable(),
  activeHours:cost.max(744).nullable(),management:z.union([z.literal(0),cost.min(100).max(500)]).nullable(),
  upkeep:cost.nullable(),months:cost.positive().int().max(600).nullable(),extraContribution:cost.nullable(),
}).refine(e=>e.monthlyLaborHours===null || e.avoidedHours===null || e.avoidedHours<=e.monthlyLaborHours);
const never=z.never().optional();
export const firstRequest = screenedRequest.safeExtend({
  consent:z.literal(FIRST_ROBOT_VERSION),intent:z.enum(["review","watch"]),firstRobot:z.literal(true),
  setup:never,details:never,criterion:never,city:cityName.optional(),state:never,progress:never,roundup:never,
  shownSetup:z.string().regex(/^run-[0-9a-f]{16}$/).optional(),
  work:robotWork,payment:z.enum(["buy","finance","unknown"]),
  economics:firstCosts.optional(),shareNumbers:z.literal(true).optional(),
}).refine(r=>!!r.shareNumbers===!!r.economics && !outside(r.task) &&
  (r.intent==="review" || (!r.economics && !r.shownSetup && r.payment==="unknown")));
