import { getGeminiVideoModel, SITE_ASSESSMENT_MODEL } from "../provider-config";

type Call = { provider: "openai" | "gemini"; model: string; reserved_usd: number;
  usage: unknown; response: unknown; cost_usd: number | null; input_tokens: number | null; output_tokens: number | null; priced_at_ms?: number; input_ceiling:number; output_ceiling:number | null; output_estimate:number; usage_pricing_status?:string; above_estimate?:boolean };
const counter = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
/** Provider totals can bound unattributed tokens, but do not establish that they were thoughts. */
export function normalizeSiteAssessmentUsage(provider:"openai"|"gemini",usage:any) {
  const input=counter(provider==="openai"?usage?.input_tokens:usage?.promptTokenCount);
  const visible=counter(provider==="openai"?usage?.output_tokens:usage?.candidatesTokenCount);
  const thoughts=provider==="openai"?0:counter(usage?.thoughtsTokenCount);
  const totalValue=provider==="openai"?usage?.total_tokens:usage?.totalTokenCount;
  const total=counter(totalValue), totalPresent=totalValue!==undefined;
  const unknown={input_tokens:null,output_tokens:null,status:"unknown" as const};
  if(input===null||visible===null||(totalPresent&&total===null))return unknown;
  const reported=input+visible+(thoughts??0);
  if(!Number.isSafeInteger(reported)||(total!==null&&total<reported))return unknown;
  if(provider==="gemini"&&thoughts===null&&total===null)return unknown;
  if(provider==="gemini"&&usage?.thoughtsTokenCount!==undefined&&thoughts===null)return unknown;
  const output=total!==null?total-input:visible+(thoughts??0);
  if(!Number.isSafeInteger(output)||output<0)return unknown;
  return {input_tokens:input,output_tokens:output,status:total!==null&&(thoughts===null||total>reported)
    ?"unattributed_total_upper_bound" as const:"reported_complete" as const};
}
/** The one Gemini model with a price row, and its rates per million tokens on the day it was priced. */
export const GEMINI_VIDEO_PRICED_MODEL = "gemini-3.8-flash";
export function geminiVideoRates(pricedAtMs: number) {
  const input = pricedAtMs < Date.parse("2027-01-01T00:00:00Z") ? .75 : 1.5;
  return { input, output: input * 5 };
}
export function priceSiteAssessmentUsage(provider:"openai"|"gemini",usage:unknown,pricedAtMs:number) {
  const normalized=normalizeSiteAssessmentUsage(provider,usage);
  const flash=geminiVideoRates(pricedAtMs);
  const cost=normalized.input_tokens!==null&&normalized.output_tokens!==null
    ?(normalized.input_tokens*(provider==="openai"?2.5:flash.input)+normalized.output_tokens*(provider==="openai"?10:flash.output))/1e6:null;
  return {...normalized,cost_usd:cost};
}

// Sol: uncached input plus a conservative cache-write ceiling. Flash:
// full 1,048,576-token context and 32768 output at its announced post-2026 ceiling.
// Pricing sources are retained below; these are estimates, never invoices.
const SOL_INPUT_CEILING = 100000, SOL_OUTPUT_ESTIMATE = 8192;
export const SOL_CALL_RESERVATION_USD = (SOL_INPUT_CEILING * 2.5 + SOL_OUTPUT_ESTIMATE * 10) / 1e6;
export const GEMINI_VIDEO_CALL_RESERVATION_USD = (1_048_576 * 1.5 + 32768 * 7.5) / 1e6;

/**
 * Accounting estimates plus, when a cap is given, a real per-review ceiling:
 * a call whose worst-case reservation would take the review's committed cost
 * (priced usage where reported, the full reservation where not) past the cap
 * is refused before it is dispatched. Without a cap (the owner-authorized local
 * iteration host) it only accounts.
 */
export class SiteAssessmentBudget {
  readonly calls: Call[] = [];
  readonly cap: number | null;
  constructor(private readonly committedExposureUsd = 0, capUsd: number | null = null) {
    if (!Number.isFinite(committedExposureUsd) || committedExposureUsd < 0) throw new Error("site_assessment_exposure_invalid");
    if (capUsd !== null && (!Number.isFinite(capUsd) || capUsd < 0)) throw new Error("site_assessment_exposure_invalid");
    this.cap = capUsd;
  }
  readonly inputCeiling = SOL_INPUT_CEILING;
  // Historical reference estimate only; it is never passed to the provider.
  readonly outputEstimate = SOL_OUTPUT_ESTIMATE;
  /** Known priced cost plus the full reservation of every call without reported usage. */
  committedUsd() {
    return this.committedExposureUsd + this.calls.reduce((sum, call) => sum + (call.cost_usd ?? call.reserved_usd), 0);
  }
  authorize(provider: "openai" | "gemini", model: string, request?: unknown) {
    if ((provider === "openai" && model !== SITE_ASSESSMENT_MODEL)
      || (provider === "gemini" && (model !== getGeminiVideoModel() || model !== "gemini-3.8-flash"))) {
      throw new Error("site_assessment_model_not_admitted");
    }
    const reserved = provider === "openai" ? SOL_CALL_RESERVATION_USD : GEMINI_VIDEO_CALL_RESERVATION_USD;
    if (this.cap !== null && this.committedUsd() + reserved > this.cap + 1e-9) throw new Error("site_assessment_inference_cost_cap");
    this.calls.push({ provider, model, reserved_usd: reserved, usage: null, response: null, cost_usd: null, input_tokens: null, output_tokens: null, input_ceiling:provider==="openai"?this.inputCeiling:1048576, output_ceiling:provider==="openai"?null:32768, output_estimate:provider==="openai"?this.outputEstimate:32768 });
  }
  record(provider: "openai" | "gemini", model: string, response: any) {
    const call = this.calls.at(-1);
    if (!call || call.provider !== provider || call.model !== model || call.response !== null) throw new Error("site_assessment_accounting_mismatch");
    call.response = response; call.usage = response?.usage ?? null;
    call.priced_at_ms=Date.now();
    const normalized=priceSiteAssessmentUsage(provider,call.usage,call.priced_at_ms);
    call.input_tokens=normalized.input_tokens;call.output_tokens=normalized.output_tokens;call.usage_pricing_status=normalized.status;
    if(normalized.cost_usd!==null){
      call.cost_usd=normalized.cost_usd;
      // A response above the estimate is observable accounting, not authority
      // to interrupt an otherwise authorized customer operation.
      if(normalized.input_tokens!>call.input_ceiling||normalized.output_tokens!>call.output_estimate||normalized.cost_usd>call.reserved_usd)
        call.above_estimate = true;
    }
  }
  artifacts() {
    const known = this.calls.every(call => call.cost_usd !== null);
    const upperBound = this.calls.some(call=>call.usage_pricing_status === "unattributed_total_upper_bound");
    const total = (key: "input_tokens" | "output_tokens") => this.calls.every(call => call[key] !== null)
      ? this.calls.reduce((sum, call) => sum + call[key]!, 0) : null;
    const reportedCost = this.calls.filter(call => call.cost_usd !== null).reduce((sum, call) => sum + call.cost_usd!, 0);
    const unknown = this.calls.filter(call => call.cost_usd === null);
    const unboundedUnknown = unknown.some(call => call.output_ceiling === null);
    return { provider_responses: this.calls.map(call=>({...call,priced_input_tokens:call.input_tokens,priced_output_tokens:call.output_tokens,output_tokens:call.usage_pricing_status==="unattributed_total_upper_bound"?null:call.output_tokens})), usage_samples: this.calls.map(call => ({ provider: call.provider, model: call.model,
      input_tokens: call.input_tokens, output_tokens: call.usage_pricing_status==="unattributed_total_upper_bound"?null:call.output_tokens,
      priced_input_tokens:call.input_tokens,priced_output_tokens:call.output_tokens,usage_pricing_status:call.usage_pricing_status, above_estimate:call.above_estimate ?? false, estimated_total_cost_usd: call.cost_usd,
      reserved_max_cost_usd: call.output_ceiling === null ? null : call.reserved_usd,
      reserved_cost_estimate_usd: call.reserved_usd, output_ceiling: call.output_ceiling, raw_usage: call.usage })),
      known_usage_subtotals: { estimated_total_cost_usd: reportedCost }, usage_detail_status: "partial",
      usage: { calls: this.calls.length, prompt_tokens: total("input_tokens"), completion_tokens: upperBound ? null : total("output_tokens"),
        cost_usd: known ? reportedCost : null, estimated_total_cost_usd: known ? reportedCost : null },
      cost_status: known ? (upperBound ? "usage_upper_bound_pricing_estimate":"reported_usage_pricing_estimate") : "usage_missing",
      inference_reservation: { hard_cost_cap_usd: this.cap, spending_gated: this.cap !== null, committed_exposure_usd: this.committedExposureUsd, known_reported_cost_usd: reportedCost,
        reconciled_cost_status: known ? (upperBound ? "usage_upper_bound_pricing_estimate":"reported_usage_pricing_estimate")
          : unboundedUnknown ? "includes_unbounded_output_estimates" : "includes_worst_case_reservations",
        projected_max_cost_per_call_usd: unboundedUnknown ? null : Math.max(0, ...unknown.map(call => call.reserved_usd)),
        openai_output_token_cap: null, reservation_estimates_are_upper_bounds: !this.calls.some(call => call.output_ceiling === null),
        unknown_usage_reserved_cost_usd: this.calls.filter(call => call.cost_usd === null).reduce((sum, call) => sum + call.reserved_usd, 0),
        reconciled_cost_usd: this.calls.reduce((sum, call) => sum + (call.cost_usd ?? call.reserved_usd), 0),
        pricing_sources: ["https://openai.com/index/introducing-gpt-6-1-sol/", "https://ai.google.dev/gemini-api/docs/pricing"],
        pricing_basis: "2026-10-07; Sol standard rates, Flash promotional rates through 2026 then announced standard rates; no cache savings assumed" },
    };
  }
}
