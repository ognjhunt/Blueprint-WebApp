// Private matching preferences. Never an order, credit application, consent to
// contact, or a substitute for a verified service price or pace criterion.
export const paymentChoices = {
  buy: "Buy equipment outright", finance: "Finance the equipment monthly",
  service: "Pay for service without owning equipment", flexible: "Whichever costs less overall",
  exploring: "Just exploring",
};
// Not offered (owner, 2026-12-29): the business owns the robot. The two labels above stay so that an answer someone
// already saved can still be read, filtered and edited. Never offer or suggest them.
export const retiredPayment = (payment?: string) => payment === "service" || payment === "flexible";
/** A check kept in the browser may still hold a suggestion of one. It was never the person's own answer, so it goes. */
export function withoutRetiredSuggestion(p?: Preferences): Preferences | undefined {
  if (!p?.fromDescription?.includes("payment") || !retiredPayment(p.payment)) return p;
  const { payment: _retired, ...rest } = p;
  return { ...rest, fromDescription: p.fromDescription.filter(k => k !== "payment") };
}
// This follow-up can only be answered by the requester. Never infer it from payment or job text.
export const managementChoices = { fullshift: "Fullshift", team: "Our team", unsure: "Not sure yet" };
export const prefersOwnership = (payment?: string) => payment === "buy" || payment === "finance";
export const approvalRoles = {
  decide: "I can approve it", help: "I help decide", approval: "Someone else approves it", research: "I'm researching",
};
export const nextSteps = {
  proof: "See proof on work like mine", trial: "Try it on my job before buying",
  proposal: "See a deployment plan with estimated costs", discuss: "Talk through the options", alerts: "Hear when there’s a match",
};
export const preferenceLabels = {
  nextStep: "Preferred next step", payment: "Equipment preference",
  monthlyBudget: "Monthly limit including equipment and service", robotHours: "Available robot hours per week",
  authority: "Purchase approval",
};
export type PreferenceKey = keyof typeof preferenceLabels;
export type Preferences = {
  payment?: keyof typeof paymentChoices;
  management?: keyof typeof managementChoices;
  authority?: keyof typeof approvalRoles;
  nextStep?: keyof typeof nextSteps;
  monthlyBudget?: number;
  robotHours?: number;
  fromDescription?: PreferenceKey[];
};
export const preferenceKeys = Object.keys(preferenceLabels) as PreferenceKey[];

export function preferenceLines(p?: Preferences): string[][] {
  if (!p) return [];
  const values = {
    payment: p.payment && paymentChoices[p.payment], authority: p.authority && approvalRoles[p.authority],
    nextStep: p.nextStep && nextSteps[p.nextStep],
    monthlyBudget: p.monthlyBudget != null ? "$" + p.monthlyBudget.toLocaleString("en-US") : undefined,
    robotHours: p.robotHours?.toString(),
  };
  const lines = preferenceKeys.flatMap(key => values[key] == null ? [] :
    [[preferenceLabels[key], values[key] + (p.fromDescription?.includes(key) ? " (from description, check first)" : "")]]);
  if (p.management) lines.push(["Robot management", managementChoices[p.management]]);
  return lines;
}
