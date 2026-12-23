/** The only browsing data accepted by the measurement endpoint. No URL, user input or form values. */
export const MEASURE_PAGES = ["home","post","jobs","companies","questions","beta"] as const;
export type MeasurePage = typeof MEASURE_PAGES[number];
export const PAGE_PATHS: Record<MeasurePage,string> = {home:"/",post:"/post",jobs:"/jobs",companies:"/companies",questions:"/questions",beta:"/beta"};
export const CLIENT_EVENTS = ["page_view","active_time","scroll","click","job_typing","check_clicked","check_result","email_started","post_started","video_selected",
  "example_preview","example_edited","signup_shown","waitlist_shown","signup_opened","verification_started","verification_retry","verification_failed",
  "validation_failed","check_local","result_visible","direct_signup","example_signup","result_signup"] as const;
export type ClientEventName = typeof CLIENT_EVENTS[number];
export const OUTCOMES = ["check_started","check_completed","check_failed","email_requested","waitlist_joined","email_verified","job_posted","video_uploaded"] as const;
export type OutcomeName = typeof OUTCOMES[number];
export const CLICK_TARGETS = ["example","add_video","check_job","post_job","email_updates","verify_email","company","jobs","navigation","more","link","button"] as const;
export const DEVICES = ["mobile","tablet","desktop"] as const;
export type MeasureSource = { source?: string; medium?: string; campaign?: string; ad?: string; ref?:string; adset?:string; placement?: string; revision?: string; asset?: string };
export type VisitContext = {
  analytics:boolean; marketing:boolean; replay:boolean; page:MeasurePage;
  visitor?:string; session?:string; returning?:boolean; device?:typeof DEVICES[number]; tags?:MeasureSource;
};
export type ClientMeasurement = VisitContext & {
  id:string; name:ClientEventName; activeMs?:number; depth?:number; target?:typeof CLICK_TARGETS[number]; x?:number; y?:number;
};
export type MeasurementEvent = Omit<ClientMeasurement,"name"> & {
  name:ClientEventName | OutcomeName; at:number;
  // Server-only presence flag on a first waitlist signup or verification. The city itself stays on the private request.
  cityProvided?:boolean;
  internalTest?:true;
  reviewPermission?: typeof import("./paidSource").REVIEW_PERMISSION;
};
