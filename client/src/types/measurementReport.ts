/** Staff report projection. Browser, session and event identifiers stay on the server. */
export type VisitDayCount = 1 | 7 | 30;
export interface VisitOutcomes {
  sessions: number;
  videosSelected: number;
  videosUploaded: number;
  checks: number;
  waitlistJoined: number;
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
  costs?: { entries: AdEntry[]; history?: CostRevision[]; truncated: boolean } | null;
  usage?: import("../lib/campaignCosts").CheckUsage | null;
  bills?: import("../lib/campaignCosts").BillReport | null;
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

export type CostRevision = AdEntry & { updatedAt: number };
export type AdEntry = {
  ad: string; cents: number; impressions?: number; reach?: number; clicks?: number; outbound?: number; landings?: number;
  revision: number;
};
export type CampaignStats = {
  excluded: number;
  journey?: { ads: AdJourney[]; links: DeliveryGroup[]; limited: boolean };
  signupDetails: { cityKnown: number; withCity: number; codeStarted: number; verifiedAfterCode: number };
  waitlistDetails: { cityKnown: number; withCity: number };
  baselines: { label: string; browsers: number; waitlistJoined: number; verified: number }[];
  paths: Record<"afterCheck" | "direct" | "example" | "unknown", number>;
  waitlistPaths: CampaignStats["paths"];
  attribution: Record<"ad" | "campaign" | "other" | "unknown", VisitOutcomes>;
  signup: FunnelStep[];
  waitlistSignup: FunnelStep[];
  bySet: (VisitOutcomes & { adset: string })[];
  returning: VisitOutcomes;
  first: VisitOutcomes;
  adDevices: (VisitOutcomes & { ad: string; device: string })[];
};

export type AdJourney = {
  ad: string; sessions: number; viewed: number; typed: number; typedWithoutClick: number; previews: number;
  timing?: { samples: number; medianMs: number; p95Ms: number };
  clicked: number; started: number; completed: number; failed: number; repeated: number; visible: number;
  offered: number; emailStarted: number; requested: number; codeStarted: number; retried: number;
  codeFailed: number; waitlistOffered: number; waitlistJoined: number; verified: number; requestedWithoutVerification: number;
};
export type DeliveryGroup = {
  ad: string; source: string; placement: string; revision: string; asset: string; sessions: number; checks: number; waitlistJoined: number; verified: number;
};
