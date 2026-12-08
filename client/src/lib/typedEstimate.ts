import { ESTIMATE_UNITS, isApplicationEstimate, type ApplicationEstimate, type ChargeModel } from "./companyResponses";

/**
 * An amount as typed: a dollar sign, spaces and thousands commas are allowed ("$1,200", "$45.00"), and cents up to two
 * decimals ("0.35", ".35"). A comma that does not group thousands ("0,35", "1,2") is refused, never read as something else.
 */
const TYPED_AMOUNT = /^(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{0,2})?|\.\d{1,2})$/;

/** The typed estimate in dollars and cents, null when left empty, or "invalid". Needs a way of charging that has a unit. */
export function typedEstimate(model: ChargeModel | undefined, low: string, high: string): ApplicationEstimate | null | "invalid" {
  // Full-width digits and signs (typed on some keyboards) read as their plain forms.
  const read = (value: string) => value.normalize("NFKC").replace(/[$\s]/g, "");
  const [a, b] = [read(low), read(high)];
  if (!a && !b) return null;
  if (!model || !ESTIMATE_UNITS[model]) return "invalid";
  if (![a || b, b || a].every(value => TYPED_AMOUNT.test(value))) return "invalid";
  const amount = (value: string) => Number(value.replace(/,/g, ""));
  const estimate = { lowUsd: amount(a || b), highUsd: amount(b || a) };
  return isApplicationEstimate(estimate, model) ? estimate : "invalid";
}

