import type { OfferJobType } from "../lib/pilotOffers";
import type { JobBriefLessonReason } from "../lib/jobBriefLessons";
import type { ShiftFacts } from "../lib/deploymentShifts";

export interface TaskEvidence {
  kind: OfferJobType | "unknown";
  jobs: number;
  withBaseline: number;
  withRule: number;
  agreements: number;
  confirmed: number;
  companiesWithConfirmedShifts: number;
  comparable: number;
  atOrAboveTarget: number;
  paid: number;
}
export interface UnitTotals {
  unit: NonNullable<ShiftFacts["unit"]>;
  shifts: number;
  minutes: number;
  accepted: number;
  withRejects: number;
  rejects: number;
}
export interface PilotEvidence {
  asOf: string;
  operators: { approved: number; active: number; policyStatements: number };
  jobs: {
    eligible: number; assessed: number; classified: number; videoEstimates: number; estimatedCycle: number;
    fromDescription: number; calculator: number; answered: number; unsure: number; draftRules: number;
    baseline: number; target: number; shiftHours: number; rateOrQuality: number; siteConditions: number;
  };
  decisions: { responses: number; human: number; auto: number; legacy: number; changed: number; passes: number; questions: number;
    reasons: { reason: JobBriefLessonReason; pairs: number }[] };
  agreements: { count: number; measurable: number; workingMark: number; helpRequested: number; sharing: number };
  issues: { reported: number; unresolved: number; fixed: number; safetyOrDamage: number; medianMinutesToFix: number | null };
  shifts: {
    pending: number; disputed: number; confirmed: number; paid: number; unpaid: number; free: number;
    setup: number; withinEightHours: number; assistance: number; assistanceMinutes: number;
    stops: number; downtimeMinutes: number; tests: number; testPassed: number; testUnits: number;
    withPrep: number; prepMinutes: number; withInterventions: number; interventions: number;
    withCrewTime: number; crewMinutes: number; withService: number; technician: number;
    byUnit: UnitTotals[];
  };
  repeat: { days: number; eligible: number; observed: number }[];
  tasks: TaskEvidence[];
}
