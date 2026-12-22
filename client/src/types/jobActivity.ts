export type ActivityPeriod = 7 | 14 | 30;
export type AdActivity = { ad: string; checks: number; verified: number | null; qualified: number | null };
export type JobActivity = {
  checks: number;
  verified: number;
  qualified: number;
  ads?: AdActivity[] | null;
};
