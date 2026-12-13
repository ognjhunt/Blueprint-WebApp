/**
 * The site's job page's sections that a visit seldom shows, each downloaded when the page first shows it (`laterSection`),
 * and all of them at idle once the job's content has shown, so a later press does not wait (c47, 2026-12-13). JS coverage
 * over the site's whole flow, from posting to a company's application, ran 0-11% of their code; downloaded with the page
 * they were ~27 kB of a phone's ~300 kB first visit.
 *
 * Each keeps its component's name and props: the page and its parts draw them as before. Left in the page: what a job's
 * first stage draws (the offers' terms, `PilotTerms`, on every offer card) and what a section's absence decides (the
 * "deployments agreed" line, `DeploymentsAgreedLine`, which draws nothing for none).
 */
import { laterSection } from "@/lib/laterSection";

/** "Confirm your job description" and its editor: an older video job's unconfirmed brief, or a press on "Edit my job". */
export const TaskBriefReview = laterSection(() => import("./TaskBriefReview").then((module) => module.TaskBriefReview));
/** The optional correction of the object to move, once the simulation asks it. */
export const TaskTargetChoice = laterSection(() => import("./TaskTargetChoice").then((module) => module.TaskTargetChoice));
/** Optional text alerts, while the feature is on. */
export const SiteTextAlerts = laterSection(() => import("./TextAlertsRow").then((module) => module.SiteTextAlerts));
/** "Lost your link?" by phone, on a link that no longer works, while text alerts are on. */
export const LostLinkByPhone = laterSection(() => import("./LostLinkByPhone").then((module) => module.LostLinkByPhone));
/** "Rules for visitors" in Job settings. */
export const VisitRulesSetting = laterSection(() => import("./SiteVisit").then((module) => module.VisitRulesSetting));
/** A planned site visit, on a met company's card. */
export const SiteVisitCard = laterSection(() => import("./SiteVisit").then((module) => module.SiteVisitCard));
/** A company's final terms, on its card. */
export const SiteFinalTermsCard = laterSection(() => import("./FinalTerms").then((module) => module.SiteFinalTermsCard));
/** An agreed deployment's record. */
export const SiteDeploymentRecord = laterSection(() => import("./DeploymentRecord").then((module) => module.SiteDeploymentRecord));
/** What a press refused for lack of the emailed link's proof says: the 6-digit code and "Email me a code". */
export const ProofRefusal = laterSection(() => import("./ProofCode").then((module) => module.ProofRefusal));
/** A company's page, opened from its name over the job page. */
export const CompanyProfile = laterSection(() => import("./CompanyProfile").then((module) => module.CompanyProfile));

/** Every later section: fetched at idle once the job's content has shown; a press that changes the screen waits for them. */
export const JOB_PAGE_LATER_SECTIONS = [TaskBriefReview, TaskTargetChoice, SiteTextAlerts, LostLinkByPhone, VisitRulesSetting,
  SiteVisitCard, SiteFinalTermsCard, SiteDeploymentRecord, ProofRefusal, CompanyProfile];

/** Fetches every later section's code. */
export function loadJobPageLaterSections(): Promise<void> {
  return Promise.all(JOB_PAGE_LATER_SECTIONS.map((section) => section.load())).then(() => undefined);
}
