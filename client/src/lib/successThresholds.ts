/**
 * The job's proposed success thresholds as the status read carries them, and the check the job page reads them with. The
 * job page reads every status with this check, so it is here: the section that shows them (`SuccessThresholds.tsx`) is
 * downloaded only when the page first shows it (`jobPageLaterSections.ts`).
 */

/** The reasons a site may give for "Something is wrong", in the order the section offers them. */
export const SUCCESS_THRESHOLDS_HOLD_REASONS = ["wrong_goal", "too_strict", "too_loose", "wrong_task", "other"] as const;
export type SuccessThresholdsHoldReason = typeof SUCCESS_THRESHOLDS_HOLD_REASONS[number];
type Row = { label: string; value: string };

export type SuccessThresholdsView = {
  proposalDigest: string;
  rows: Row[];
  otherValues: Row[];
  decision: { kind: "confirmed" | "held"; reason: SuccessThresholdsHoldReason | null; decidedAt: string } | null;
};

const isRows = (value: unknown): value is Row[] => Array.isArray(value)
  && value.every(row => typeof row?.label === "string" && typeof row.value === "string");

export function isSuccessThresholds(value: unknown): value is SuccessThresholdsView {
  const view = value as Partial<SuccessThresholdsView> | null;
  if (!view || typeof view.proposalDigest !== "string" || !/^sha256:[a-f0-9]{64}$/.test(view.proposalDigest)
    || !isRows(view.rows) || !isRows(view.otherValues) || view.rows.length + view.otherValues.length === 0) return false;
  const decision = view.decision;
  return decision === null || (Boolean(decision) && typeof decision!.decidedAt === "string"
    && (decision!.kind === "confirmed" ? decision!.reason === null
      : decision!.kind === "held" && (SUCCESS_THRESHOLDS_HOLD_REASONS as readonly unknown[]).includes(decision!.reason)));
}
