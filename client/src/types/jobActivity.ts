export type ActivityPeriod = 7 | 14 | 30;
export type AdActivity = {
  ad: string;
  checks: number;
  waitlisted: number | null;
  verified: number | null;
  qualified: number | null;
};
export type JobActivity = {
  checks: number;
  verified: number;
  waitlisted: number;
  qualified: number;
  ads?: AdActivity[] | null;
};
