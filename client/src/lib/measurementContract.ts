/** The only browsing data accepted by the measurement endpoint. No URL, user input or form values. */
export const MEASURE_PAGES = ["home","post","jobs","companies","questions","beta"] as const;
export type MeasurePage = typeof MEASURE_PAGES[number];
export const PAGE_PATHS: Record<MeasurePage,string> = {home:"/",post:"/post",jobs:"/jobs",companies:"/companies",questions:"/questions",beta:"/beta"};
/** The groups on the Questions screen, each with its own address (`/questions#who-we-are`). */
export type QuestionsSection = "checking" | "scope" | "job-packet" | "deployment-companies" | "job-and-video" | "who-we-are";
const QUESTIONS_SECTIONS: QuestionsSection[] = ["checking","scope","job-packet","deployment-companies","job-and-video","who-we-are"];
/** The site's own named sections. An address at any other fragment may hold a private token, so it is never measured. */
export const PAGE_SECTIONS: Record<MeasurePage,readonly string[]> = {home:["how-it-works","ownership","check-job"],post:[],jobs:["partner-application","sample-job"],
  companies:["cd-not-joined-title"],questions:QUESTIONS_SECTIONS,beta:QUESTIONS_SECTIONS};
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
  /** The browser says a script is driving it (navigator.webdriver). */
  automated?:true;
};
/** What the server can tell about a request's sender. The address and user agent it reads for this are never stored. */
export const VISIT_ORIGINS = ["declared_bot","automation","meta_network","cloud_network"] as const;
export type VisitOrigin = typeof VISIT_ORIGINS[number];
/** Why a visit is ours and not a visitor's. */
export const INTERNAL_REASONS = ["staff_test","staff_browser","staff_network","not_live_site"] as const;
export type InternalReason = typeof INTERNAL_REASONS[number];
/** Roughly where a visit came from, looked up on our own server from the address, which is not kept. */
export type VisitPlace = { country?:string; region?:string; city?:string };
export type ClientMeasurement = VisitContext & {
  id:string; name:ClientEventName; activeMs?:number; depth?:number; target?:typeof CLICK_TARGETS[number]; x?:number; y?:number;
};
export type MeasurementEvent = Omit<ClientMeasurement,"name"> & {
  name:ClientEventName | OutcomeName; at:number;
  // Server-only presence flag on a first waitlist signup or verification. The city itself stays on the private request.
  cityProvided?:boolean;
  internalTest?:true;
  internalReason?:InternalReason;
  origin?:VisitOrigin;
  place?:VisitPlace;
  reviewPermission?: typeof import("./paidSource").REVIEW_PERMISSION;
};
