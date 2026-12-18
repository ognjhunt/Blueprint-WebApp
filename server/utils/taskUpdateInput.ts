import { z } from "zod";
import { containsContactDetails, identifyingDetailsRemoved } from "../../client/src/lib/contactRedaction";
import { checkEmail } from "../../client/src/lib/emailAddress";
import { PILOT_OFFER_JOB_TYPES, US_STATE_CODES } from "../../client/src/lib/pilotOffers";
import { JOB_DESCRIPTION_MAX_LENGTH } from "../../client/src/lib/jobDescriptionLimit";
import { hasMoney } from "../../client/src/lib/jobMoney";
import { goalValues } from "../../client/src/lib/jobAdvice";
import { ROUNDUP_VERSION, UPDATE_VERSION } from "../../client/src/lib/taskUpdates";

const brief = (max: number) => z.string().trim().min(1).max(max).refine(s => /[a-z]/i.test(s)
  && !/[\x00-\x1f$]/.test(s) && !containsContactDetails(s)
  && !identifyingDetailsRemoved(s, { names: [], contacts: [], addresses: [] }));
const amount = z.number().finite().positive().max(1_000_000);
export const stateCode = z.string().refine(code => US_STATE_CODES.includes(code));
const quotes = z.array(z.string().trim().min(2).max(240)).max(12);
const requirements = z.strictObject({
  primary: z.enum(goalValues).optional(), secondary: z.array(z.enum(goalValues)).max(goalValues.length),
  steps: quotes, constraints: quotes, bottlenecks: quotes, exceptions: quotes, quantities: quotes, future: quotes,
  retained: z.string().trim().min(2).max(240).nullable(),
});
const minimum = z.strictObject({ value: amount, unit: z.literal("good_units_hour") }).optional();
export const storedRequest = z.object({
  email: z.string().trim().toLowerCase().max(320).refine(s => !s.includes("/") && checkEmail(s).ok),
  task: brief(JOB_DESCRIPTION_MAX_LENGTH), kind: z.enum(PILOT_OFFER_JOB_TYPES), state: stateCode.optional(),
  context: brief(512).optional(), requirements: requirements.optional(),
  source: z.enum(["accepted", "edited", "self"]), consent: z.literal(UPDATE_VERSION),
  roundup: z.literal(ROUNDUP_VERSION).optional(),
  criterion: z.discriminatedUnion("barrier", [
    z.object({ barrier: z.literal("price"), setupMaximum: amount.optional(), minimum, maximum: z.object({ value: amount, unit: z.enum(["usd_robot_hour", "usd_item"]) }).strict().optional() }).strict(),
    z.object({ barrier: z.literal("pace"), minimum }).strict(),
    z.object({ barrier: z.literal("step"), step: brief(100).optional() }).strict(),
    z.object({ barrier: z.enum(["minimum", "coverage", "reliability", "timing", "other", "exploring"]) }).strict(),
  ]).optional(),
}).strict();

// Older requests without a state remain readable and deletable.
export const requestSchema = storedRequest.refine(r => r.criterion?.barrier !== "coverage" || !!r.state)
  // New requests share the review's amount check. Keep older records readable.
  .refine(({ task, context, criterion }) => !hasMoney([task, context].filter(Boolean).join(" "))
    && (criterion?.barrier !== "step" || !hasMoney(criterion.step ?? "")))
  .refine(({ task, context, requirements: facts }) => {
    if (!facts) return true;
    const original = [task, context].filter(Boolean).join(" ");
    return [...facts.steps, ...facts.bottlenecks, ...facts.constraints, ...facts.exceptions, ...facts.quantities,
      ...facts.future, facts.retained].every(quote => !quote || original.includes(quote));
  });
