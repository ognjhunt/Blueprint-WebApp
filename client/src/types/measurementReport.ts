/** Staff report projection. Browser, session and event identifiers stay on the server. */
export type VisitDayCount = 1 | 7 | 30;
export interface VisitOutcomes {
  sessions: number;
  videosSelected: number;
  videosUploaded: number;
  checks: number;
  verified: number;
  jobs: number;
}
export interface FunnelStep {
  label: string;
  eligible: number;
  reached: number;
}
export interface FacilityCounts {
  ad: string;
  linked: number;
  pending: number;
  qualified: number;
  arms: number;
}
export interface VisitReportData {
  facilities?: FacilityCounts[] | null;
  analysis: CampaignStats;
  costs?: { entries: AdEntry[]; truncated: boolean } | null;
  usage?: import("../lib/campaignCosts").CheckUsage | null;
  range?: import("../lib/reportWindow").ReportWindow;
  from: string;
  through: string;
  truncated: boolean;
  totals: VisitOutcomes & { visitors: number; returning: number; bounced: number; views: number; activeSeconds: number };
  daily: (VisitOutcomes & { date: string; views: number })[];
  campaigns: (VisitOutcomes & { source: string; medium: string; campaign: string; ad: string })[];
  funnel: FunnelStep[];
  typingFunnel: FunnelStep[];
  metaAds: (VisitOutcomes & { ad: string })[];
  interactions: { label: string; sessions: number }[];
  pages: { page: string; views: number; sessions: number; activeSeconds: number; deepScrolls: number }[];
  clicks: { page: string; target: string; count: number }[];
  devices: (VisitOutcomes & { device: string })[];
  heatmaps: { page: string; cells: number[] }[];
  recordings: { steps: { second: number; action: string; page: string }[]; shortened: boolean }[];
  findings: string[];
}

export type AdEntry = {
  ad: string; cents: number; impressions?: number; reach?: number; clicks?: number; landings?: number;
  revision: number;
};
export type CampaignStats = {
  excluded: number;
  signupDetails: { cityKnown: number; withCity: number; codeStarted: number; verifiedAfterCode: number };
  baselines: { label: string; browsers: number; verified: number }[];
  paths: Record<"afterCheck" | "direct" | "example" | "unknown", number>;
  attribution: Record<"ad" | "campaign" | "other" | "unknown", VisitOutcomes>;
  signup: FunnelStep[];
  bySet: (VisitOutcomes & { adset: string })[];
  returning: VisitOutcomes;
  first: VisitOutcomes;
  adDevices: (VisitOutcomes & { ad: string; device: string })[];
};
