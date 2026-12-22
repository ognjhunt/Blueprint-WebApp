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
export interface VisitReportData {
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
