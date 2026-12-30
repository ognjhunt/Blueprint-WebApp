/**
 * Every statement a person agrees to, pinned to its version. Wording someone agreed to keeps its exact text under its
 * version; only the owner approves a new version. A change to any text below without a new version (and the owner's
 * approval) fails here. Added 2026-11-12, after a rewording of the optional-updates opt-in under its old version
 * (`optional-updates-v1`) slipped into a pull request.
 *
 * To change a statement: add a new version beside the old one, keep the old text for records made under it, and
 * update this table in the same change, with the owner's approval recorded in the pull request.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  RECORDING_RIGHTS_STATEMENT, RECORDING_RIGHTS_STATEMENT_SHORT, RECORDING_RIGHTS_STATEMENT_V4, RECORDING_RIGHTS_STATEMENT_V6, RECORDING_RIGHTS_STATEMENT_VERSIONS,
  RECORDING_RIGHTS_STATEMENT_V8, RECORDING_RIGHTS_STATEMENT_V12, ADD_VIDEO_STATEMENT_V8, ADD_VIDEO_STATEMENT_V12, addVideoRecordingStatement,
} from "@/lib/recordingRightsStatement";
import { COMPANY_ESTIMATE_STATEMENT_VERSIONS, COMPANY_NAME_STATEMENT_VERSIONS, COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS, COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION, COMPANY_RESPONSE_STATEMENT_VERSIONS, COMPANY_RESPONSE_STATEMENT_2026_11_12, COMPANY_RESPONSE_STATEMENT_2026_11_12_VERSION, COMPANY_RESPONSE_STATEMENT_2026_11_23, COMPANY_RESPONSE_STATEMENT_2026_11_23_VERSION, COMPANY_RESPONSE_STATEMENT_2026_11_23_2, COMPANY_RESPONSE_STATEMENT_2026_11_23_2_VERSION,
  COMPANY_RESPONSE_STATEMENT_2026_11_25_1, COMPANY_RESPONSE_STATEMENT_2026_11_25_1_VERSION } from "@/lib/companyResponses";
import { INTRODUCTION_REQUEST_STATEMENT, INTRODUCTION_REQUEST_STATEMENT_VERSION, INTRODUCTION_REQUEST_STATEMENT_2026_11_12,
  INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION, INTRODUCTION_REQUEST_STATEMENT_VERSIONS, INTRODUCTION_STATEMENTS_IN_FORCE, introduceSentence } from "@/lib/siteIntroductions";
import { DESCRIPTION_AUTHORITY_STATEMENTS, DESCRIPTION_AUTHORITY_VERSIONS } from "@/lib/siteSubmissionAuthority";
import { TASK_CONFIRMATION_LINE_VERSIONS, TASK_CONFIRMATION_STATEMENTS, TASK_CONFIRMATION_VERSIONS } from "@/lib/taskConfirmationStatement";
import { CURRENT_UPDATE_PREFERENCES_VERSION } from "@/types/updatePreferences";
import { JOB_CARD_ANSWER_STATEMENTS, JOB_CARD_ANSWER_STATEMENT_VERSIONS } from "@/lib/jobCardAnswerConsent";
import { AUTO_INTRODUCE_CURRENT_LABEL, AUTO_INTRODUCE_CURRENT_VERSION, AUTO_INTRODUCE_STATEMENTS, AUTO_INTRODUCE_STATEMENT_VERSIONS, PILOT_OFFER_CURRENT_STATEMENT, PILOT_OFFER_CURRENT_STATEMENT_VERSION,
  PILOT_OFFER_STATEMENT, PILOT_OFFER_STATEMENT_2, PILOT_OFFER_STATEMENT_2_VERSION, PILOT_OFFER_STATEMENT_3, PILOT_OFFER_STATEMENT_3_VERSION, PILOT_OFFER_STATEMENT_4, PILOT_OFFER_STATEMENT_4_VERSION, PILOT_OFFER_STATEMENT_5, PILOT_OFFER_STATEMENT_5_VERSION, PILOT_OFFER_STATEMENT_6, PILOT_OFFER_STATEMENT_6_VERSION,
  PILOT_OFFER_STATEMENT_VERSION, PILOT_OFFER_STATEMENT_VERSIONS, pilotOfferStatementLists, pilotOfferStatementNamesIcon, pilotOfferStatementShowsBeforePosting } from "@/lib/pilotOffers";
import { FINAL_TERMS_COMPANY_CURRENT_STATEMENT_VERSION, FINAL_TERMS_COMPANY_STATEMENT_TEXTS, FINAL_TERMS_COMPANY_STATEMENT_VERSIONS_IN_FORCE,
  FINAL_TERMS_SITE_CURRENT_STATEMENT_VERSION, FINAL_TERMS_SITE_STATEMENT_VERSIONS_IN_FORCE, finalTermsSiteStatementFor } from "@/lib/finalTerms";
import { REVIEW_COMPANY_STATEMENT, REVIEW_COMPANY_STATEMENT_VERSION, REVIEW_SITE_STATEMENT_VERSION, reviewSiteStatement } from "@/lib/deploymentRecord";
import { SHIFT_SHARING_STATEMENT, SHIFT_SHARING_STATEMENT_VERSION } from "@/lib/deploymentShifts";
import { COMPANY_STATEMENTS_STATEMENT, COMPANY_STATEMENTS_STATEMENT_2026_12_09_1, COMPANY_STATEMENTS_STATEMENT_2026_12_09_1_VERSION,
  COMPANY_STATEMENTS_STATEMENT_VERSION, COMPANY_STATEMENTS_VERSIONS_IN_FORCE } from "@/lib/standsBehind";
import { COMPANY_TEXT_ALERTS_STATEMENT, COMPANY_TEXT_ALERTS_STATEMENT_VERSION, SITE_TEXT_ALERTS_STATEMENT, SITE_TEXT_ALERTS_STATEMENT_VERSION } from "@/lib/textAlerts";
import { SITE_START_CONSENT_DESCRIBED_V10, SITE_START_CONSENT_DESCRIBED_V11, SITE_START_CONSENT_DESCRIBED_V7, SITE_START_CONSENT_NO_VIDEO, SITE_START_CONSENT_NO_VIDEO_V5, SITE_START_CONSENT_SAVED_V9, SITE_START_CONSENT_WITH_VIDEO, SITE_START_CONSENT_WITH_VIDEO_V4, SITE_START_CONSENT_WITH_VIDEO_V6 } from "@/lib/siteStartConsent";

import { ADVICE_NOTICE_2026_12_21, ADVICE_NOTICE_2026_12_20, ADVICE_NOTICE_BEFORE_VIDEO, ADVICE_VERSION, ADVICE_VERSION_2026_12_21, ADVICE_VERSION_2026_12_20, ADVICE_VERSION_BEFORE_VIDEO } from "@/lib/jobAdvice";
import { JOB_CHECK_VIDEO_STATEMENT, JOB_CHECK_VIDEO_STATEMENT_2026_12_20, JOB_CHECK_VIDEO_STATEMENT_VERSION, JOB_CHECK_VIDEO_STATEMENT_VERSIONS } from "@/lib/jobCheckVideo";

const ROOT = path.resolve(import.meta.dirname, "../..");
const sourceText = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\s+/g, " ");

/** Printed when a pinned statement fails: what the rule is and what to do. It changes nothing that is checked. */
const pinMessage = (version: string, where: string) => `${where}: this is wording someone agreed to under version ${version}. `
  + "Do not edit the text under this version, and do not edit this pin to match. To change the wording: add a new version "
  + "beside the old one, keep the old text for the records made under it, keep the old version accepted where it still "
  + "covers what happens, and add a row for the new version here. Only the owner approves new wording.";

/** Statements held as constants: version → exact text, written out here so a change to either fails. */
const CONSTANT_STATEMENTS = [
  // A job check and a video added to it (owner, 2026-12-20). The notice was shown before every check until 2026-12-29
  // and its version is what a check sends as its consent; the video statement shows from the moment a video is chosen and is recorded with it.
  // The notice before a video could be added. A page loaded before the change still presses under it, and that press is
  // taken for a check without a video and recorded under this version.
  { name: "job check notice", version: "job-advice-2026-12-18.1", actual: ADVICE_NOTICE_BEFORE_VIDEO, text: "We save your description and results privately for one year to improve job checks." },
  { name: "job check notice", version: "job-advice-2026-12-20.1", actual: ADVICE_NOTICE_2026_12_20, text: "We save your description, any video you add and results privately for one year to improve job checks." },
  { name: "job check video", version: "job-check-video-2026-12-20.v1", actual: JOB_CHECK_VIDEO_STATEMENT_2026_12_20, text: "By adding a video, you confirm you're allowed to film and share this work area. Companies won't see it, and we remove the sound." },
  // Owner, 2026-12-21 ("cut it to the minimum"): the shortest words that still say it. The two above stay for the checks
  // and videos made under them, and are still taken from a page loaded before the change.
  { name: "job check notice", version: "job-advice-2026-12-21.1", actual: ADVICE_NOTICE_2026_12_21, text: "We save your check privately for one year to improve job checks." },
  { name: "job check video", version: "job-check-video-2026-12-21.v1", actual: JOB_CHECK_VIDEO_STATEMENT, text: "Only add video you're allowed to film and share. Companies won't see it." },
  { name: "recording rights", version: "2026-11-02.v2", actual: RECORDING_RIGHTS_STATEMENT, text: "I am authorized to record this site and to let Blueprint use the recording to draft the job brief, build a simulation of the work area and run candidate robot policies in it." },
  { name: "recording rights, short", version: "2026-11-11.v3", actual: RECORDING_RIGHTS_STATEMENT_SHORT, text: "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site." },
  { name: "start form, with video", version: "2026-11-11.v3", actual: SITE_START_CONSENT_WITH_VIDEO, text: "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site." },
  { name: "start form, no video", version: "2026-11-11.v3", actual: SITE_START_CONSENT_NO_VIDEO, text: "By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site." },
  { name: "task confirmation", version: "2026-11-07.v1", actual: TASK_CONFIRMATION_STATEMENTS["2026-11-07.v1"], text: "This is the task I want Blueprint to evaluate." },
  // Launch copy (owner approval in the consent pull request): says job, and what happens to it.
  { name: "task confirmation", version: "2026-11-21.v2", actual: TASK_CONFIRMATION_STATEMENTS["2026-11-21.v2"], text: "This is the job I want deployment companies to look at." },
  // Owner, 2026-12-01 ("i approve": drop the visible line, and let pressing "Post my job" record the confirmation): no line
  // of its own. The press under the start form's one line confirms, recorded under that line's own version and words: v7
  // under "Post my job", v9 under "Save my job" for a site outside the United States. v1 and v2 stay above for the jobs
  // confirmed under them.
  { name: "task confirmation", version: "2026-11-29.v7", actual: TASK_CONFIRMATION_STATEMENTS["2026-11-29.v7"], text: "By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved." },
  { name: "task confirmation", version: "2026-11-30.v9", actual: TASK_CONFIRMATION_STATEMENTS["2026-11-30.v9"], text: "By saving, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site." },
  { name: "task confirmation", version: "2026-12-08.v10", actual: TASK_CONFIRMATION_STATEMENTS["2026-12-08.v10"], text: "By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved. We also list your job on Blueprint's public jobs page, without your business's name, address or contact details." },
  // Owner, 2026-12-15: "our" for the name; v10 above stays as the record of what earlier sites agreed to.
  { name: "task confirmation", version: "2026-12-15.v11", actual: TASK_CONFIRMATION_STATEMENTS["2026-12-15.v11"], text: "By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved. We also list your job on our public jobs page, without your business's name, address or contact details." },
  { name: "description authority", version: "2026-10-06.v1", actual: DESCRIPTION_AUTHORITY_STATEMENTS["2026-10-06.v1"], text: "I am authorized to share this job description with Blueprint on behalf of the site." },
  { name: "description authority", version: "2026-11-11.v2", actual: DESCRIPTION_AUTHORITY_STATEMENTS["2026-11-11.v2"], text: "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site." },
  { name: "description authority", version: "2026-11-11.v3", actual: DESCRIPTION_AUTHORITY_STATEMENTS["2026-11-11.v3"], text: "By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site." },
  // Sharing is the service (owner, 2026-11-12; PACKAGE_D D1.1): one sentence, one version, on the start form with a video
  // and on a job's page (a job started without a video, or under an older statement).
  { name: "recording rights, shares the job", version: "2026-11-12.v4", actual: RECORDING_RIGHTS_STATEMENT_V4, text: "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. We share your job, including this video and the simulation we build from it, with robot deployment companies we've approved." },
  { name: "start form, with video, shares the job", version: "2026-11-12.v4", actual: SITE_START_CONSENT_WITH_VIDEO_V4, text: "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. We share your job, including this video and the simulation we build from it, with robot deployment companies we've approved." },
  { name: "start form, no video, shares the job", version: "2026-11-12.v5", actual: SITE_START_CONSENT_NO_VIDEO_V5, text: "By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job with robot deployment companies we've approved." },
  { name: "description authority", version: "2026-11-12.v4", actual: DESCRIPTION_AUTHORITY_STATEMENTS["2026-11-12.v4"], text: "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. We share your job, including this video and the simulation we build from it, with robot deployment companies we've approved." },
  { name: "description authority", version: "2026-11-12.v5", actual: DESCRIPTION_AUTHORITY_STATEMENTS["2026-11-12.v5"], text: "By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job with robot deployment companies we've approved." },
  // The place a company sees (owner, 2026-11-23: "city and state, yes to the wording"): the sharing sentence names the
  // city and state, on the start form with a video, on a job's page and on the upload page. v4 stays for its records.
  { name: "recording rights, shares the job with its city and state", version: "2026-11-23.v6", actual: RECORDING_RIGHTS_STATEMENT_V6, text: "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. We share your job, including this video, the simulation we build from it and the city and state it is in, with robot deployment companies we've approved." },
  { name: "start form, with video, shares the job with its city and state", version: "2026-11-23.v6", actual: SITE_START_CONSENT_WITH_VIDEO_V6, text: "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. We share your job, including this video, the simulation we build from it and the city and state it is in, with robot deployment companies we've approved." },
  { name: "description authority", version: "2026-11-23.v6", actual: DESCRIPTION_AUTHORITY_STATEMENTS["2026-11-23.v6"], text: "By sending, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. We share your job, including this video, the simulation we build from it and the city and state it is in, with robot deployment companies we've approved." },
  // "Add a video" on a job's page (owner, 2026-11-30; stress-test finding D-6): the v6 sentence with the same meaning, where
  // a simulation is built only when a deployment company asks for one (owner, 2026-11-28) and the press is "Agree and
  // continue". It shares exactly what v6 shares; v6 stays above for the records made under it. Its words were settled on
  // 2026-11-30 ("By continuing", the comma after "asks for one") before it was ever shown: no one agreed to another text.
  { name: "recording rights at Add a video, shares the job with its city and state", version: "2026-11-30.v8", actual: RECORDING_RIGHTS_STATEMENT_V8, text: "By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. We share your job, including this video, the simulation we build from it if a deployment company asks for one, and the city and state it is in, with robot deployment companies we've approved." },
  // v8 without its simulation (owner, 2026-12-24: "Switch simulation off"): a job under it shares less. A draft for the owner,
  // shown nowhere while its switch is off (`ADD_VIDEO_STATEMENT_V12`); v8 stays above for the records made under it.
  { name: "recording rights at Add a video, shares the job with its city and state and no simulation", version: "2026-12-24.v12", actual: RECORDING_RIGHTS_STATEMENT_V12, text: "By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. We share your job, including this video and the city and state it is in, with robot deployment companies we've approved." },
  // A job posted by describing it (owner, 2026-11-29: the video is optional; spec 12): the line under "Post my job" for a
  // site in the United States, and on a job's page for a job started without a video under an older statement.
  { name: "start form, described job, shares the job with its answers and city and state", version: "2026-11-29.v7", actual: SITE_START_CONSENT_DESCRIBED_V7, text: "By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved." },
  { name: "description authority", version: "2026-11-29.v7", actual: DESCRIPTION_AUTHORITY_STATEMENTS["2026-11-29.v7"], text: "By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved." },
  // A site outside the United States saves its job (owner, 2026-11-30; stress-test finding A-15): the v3 line under
  // "Save my job", saying "By saving" for the press it records. Its job is saved and never listed, as under v3, which
  // stays above for the jobs saved under it.
  { name: "start form, outside the United States, saves the job", version: "2026-11-30.v9", actual: SITE_START_CONSENT_SAVED_V9, text: "By saving, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site." },
  { name: "description authority", version: "2026-11-30.v9", actual: DESCRIPTION_AUTHORITY_STATEMENTS["2026-11-30.v9"], text: "By saving, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site." },
  // Public pages per job (owner, 2026-12-08): the v7 line with one sentence more, the line under "Post my job" from now on. It
  // shares what v7 shares and also lists the job on the public jobs page with the site's identity removed; only a job posted
  // under it gets a public page. v7 stays above for the jobs posted under it.
  { name: "start form, described job, also lists the job on the public jobs page", version: "2026-12-08.v10", actual: SITE_START_CONSENT_DESCRIBED_V10, text: "By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved. We also list your job on Blueprint's public jobs page, without your business's name, address or contact details." },
  { name: "description authority", version: "2026-12-08.v10", actual: DESCRIPTION_AUTHORITY_STATEMENTS["2026-12-08.v10"], text: "By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved. We also list your job on Blueprint's public jobs page, without your business's name, address or contact details." },
  { name: "start form, described job, lists the job on our public jobs page", version: "2026-12-15.v11", actual: SITE_START_CONSENT_DESCRIBED_V11, text: "By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved. We also list your job on our public jobs page, without your business's name, address or contact details." },
  { name: "description authority", version: "2026-12-15.v11", actual: DESCRIPTION_AUTHORITY_STATEMENTS["2026-12-15.v11"], text: "By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved. We also list your job on our public jobs page, without your business's name, address or contact details." },
  // A deployment company's answer (PACKAGE_E E5), recorded on every answer.
  { name: "company response", version: "company-response-2026-11-12", actual: COMPANY_RESPONSE_STATEMENT_2026_11_12_VERSION === "company-response-2026-11-12" ? COMPANY_RESPONSE_STATEMENT_2026_11_12 : "", text: "The site is told your answer. If you answer Interested or Tested it: can do and the site asks for an introduction, we give the site your company's name and your contact details, and give you theirs." },
  // Owner, 2026-11-23: a company applies, and the site sees its name and website with the answer and accepts.
  { name: "company response (applicants)", version: "company-response-2026-11-23", actual: COMPANY_RESPONSE_STATEMENT_2026_11_23_VERSION === "company-response-2026-11-23" ? COMPANY_RESPONSE_STATEMENT_2026_11_23 : "", text: "The site sees your company's name and website with your answer. If you apply or answer Tested it: can do and the site accepts, we give the site your contact details, and give you theirs." },
  // Owner, 2026-11-23 ("yes build it this way"): an application may carry an estimate, shown as one before a site visit.
  { name: "company response (estimate)", version: "company-response-2026-11-23.2", actual: COMPANY_RESPONSE_STATEMENT_2026_11_23_2_VERSION === "company-response-2026-11-23.2" ? COMPANY_RESPONSE_STATEMENT_2026_11_23_2 : "", text: "The site sees your company's name and website with your answer, and any estimate you give, as an estimate before a site visit, not a quote. If you apply or answer Tested it: can do and the site accepts, we give the site your contact details, and give you theirs." },
  // Owner, 2026-11-25 ("update the answer line too"): the form no longer offers Tested it: can do.
  { name: "company response (apply only)", version: "company-response-2026-11-25.1", actual: COMPANY_RESPONSE_STATEMENT_2026_11_25_1_VERSION === "company-response-2026-11-25.1" ? COMPANY_RESPONSE_STATEMENT_2026_11_25_1 : "", text: "The site sees your company's name and website with your answer, and any estimate you give, as an estimate before a site visit, not a quote. If you apply and the site accepts, we give the site your contact details, and give you theirs." },
  // Owner, 2026-12-01 ("i approve": the line, shorter): under a company's answer, "Send my offer" and the offer form's
  // switch from now on. It shares what the 2026-11-25 line shares, which stays above for the answers given under it.
  { name: "company response (shorter)", version: "company-response-2026-12-01.1", actual: COMPANY_RESPONSE_STATEMENT_VERSION === "company-response-2026-12-01.1" ? COMPANY_RESPONSE_STATEMENT : "", text: "The site sees your name, website and any estimate (an estimate, not a quote). If you apply and the site accepts, you each get the other's contact details." },
  // A deployment company's standing offer (owner, 2026-11-28: drafted for the owner's review before merge; the pages say
  // "deployment offer", and the unshipped "pilot-offer-2026-11-28.1" draft was replaced before it shipped), recorded
  // on the offer. Before it shipped the owner also approved, the same day, "and its icon" in its first sentence and the
  // sentence for a company that chooses to be introduced as soon as a site asks. The site's press and the company's Confirm reuse the introduction and response sentences above and below.
  { name: "deployment offer", version: "deployment-offer-2026-11-28.1", actual: PILOT_OFFER_STATEMENT_VERSION === "deployment-offer-2026-11-28.1" ? PILOT_OFFER_STATEMENT : "", text: "When a site's job fits this offer on paper, we show the site your company's name, your website and its icon, and these terms. If the site asks for this offer and you confirm, or you send it and the site accepts, we give the site your contact details, and give you theirs. If you choose to be introduced as soon as a site asks, we do that without asking you again. These terms are your own, given before a site visit. They are not a quote, and Blueprint does not check or guarantee them." },
  // Spec 10 (2026-11-28; approved by the owner on 2026-11-29): the second offer statement, which lists the
  // company for anyone to see with its robots and past work; its terms stay for a site whose job fits. `.1` stays above.
  { name: "deployment offer, listed", version: "deployment-offer-2026-11-28.2", actual: PILOT_OFFER_STATEMENT_2_VERSION === "deployment-offer-2026-11-28.2" ? PILOT_OFFER_STATEMENT_2 : "", text: "We list your company on Blueprint for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter. Your terms are shown only to a site whose job fits this offer on paper. If the site asks for this offer and you confirm, or you send it and the site accepts, we give the site your contact details, and give you theirs. If you choose to be introduced as soon as a site asks, we do that without asking you again. Your terms and past work are your own, given before a site visit. They are not a quote, and Blueprint does not check or guarantee them." },
  // Owner, 2026-12-01 ("go with recs": pages say "meet", never "introduction"): `.2` word for word but for its switch
  // sentence, "If you choose to agree to meet as soon as a site asks". The form shows and records it from now on; `.2`
  // stays above for the offers published under it.
  { name: "deployment offer, listed, meet words", version: "deployment-offer-2026-12-01.3", actual: PILOT_OFFER_STATEMENT_3_VERSION === "deployment-offer-2026-12-01.3" ? PILOT_OFFER_STATEMENT_3 : "", text: "We list your company on Blueprint for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter. Your terms are shown only to a site whose job fits this offer on paper. If the site asks for this offer and you confirm, or you send it and the site accepts, we give the site your contact details, and give you theirs. If you choose to agree to meet as soon as a site asks, we do that without asking you again. Your terms and past work are your own, given before a site visit. They are not a quote, and Blueprint does not check or guarantee them." },
  // Owner, 2026-12-01 ("i approve": the statement, shorter): the owner's words, with what the company page shows named
  // after its first sentence, as `.3` names it, so it lists the company as `.3` does and says what is public. The form shows
  // and records it from now on; `.3` stays above for the offers published under it.
  { name: "deployment offer, listed, shorter", version: "deployment-offer-2026-12-01.4", actual: PILOT_OFFER_STATEMENT_4_VERSION === "deployment-offer-2026-12-01.4" ? PILOT_OFFER_STATEMENT_4 : "", text: "Anyone can see your company page: your name, website and its icon, the jobs you take, where you work, your robots and past work. Sites whose job fits see this offer's terms. When you and a site both agree to meet, you each get the other's contact details; with 'Agree to meet as soon as a site asks' on, the site's request is enough. Your terms are your own, not a quote; Blueprint does not check them." },
  // Owner, 2026-12-15 ("yes, update the deployment offer statements to Fullshift too"): `.4` word for word but for the name
  // after the rename. It lists the company and names its icon as `.4` does. The form shows and records it from now on;
  // `.4` stays above for the offers published under it.
  { name: "deployment offer, listed, shorter, Fullshift", version: "deployment-offer-2026-12-15.5", actual: PILOT_OFFER_STATEMENT_5_VERSION === "deployment-offer-2026-12-15.5" ? PILOT_OFFER_STATEMENT_5 : "", text: "Anyone can see your company page: your name, website and its icon, the jobs you take, where you work, your robots and past work. Sites whose job fits see this offer's terms. When you and a site both agree to meet, you each get the other's contact details; with 'Agree to meet as soon as a site asks' on, the site's request is enough. Your terms are your own, not a quote; Fullshift does not check them." },
  // Owner, 2026-12-16 ("new one"): `.5` word for word but for its second sentence, which says anyone who describes a job of a
  // kind the company takes sees its terms, before or after they post it. It lists the company and names its icon as `.5`
  // does. The form shows and records it from now on; `.5` stays above for the offers published under it.
  { name: "deployment offer, listed, shorter, before posting", version: "deployment-offer-2026-12-16.6", actual: PILOT_OFFER_STATEMENT_6_VERSION === "deployment-offer-2026-12-16.6" ? PILOT_OFFER_STATEMENT_6 : "", text: "Anyone can see your company page: your name, website and its icon, the jobs you take, where you work, your robots and past work. Anyone who describes a job of a kind you take sees this offer's terms, before or after they post it. When you and a site both agree to meet, you each get the other's contact details; with 'Agree to meet as soon as a site asks' on, the site's request is enough. Your terms are your own, not a quote; Fullshift does not check them." },
  // The offer form's switch (owner, 2026-11-28), recorded with the company's response line under it: its first label
  // under that line's own version, kept for the companies that switched it on, and the label in "meet" words (owner,
  // 2026-12-01) under its own version from now on.
  { name: "offer switch", version: "company-response-2026-11-25.1", actual: AUTO_INTRODUCE_STATEMENTS["company-response-2026-11-25.1"]?.label ?? "", text: "Introduce me as soon as a site asks" },
  { name: "offer switch, meet words", version: "agree-to-meet-switch-2026-12-01.1", actual: AUTO_INTRODUCE_STATEMENTS["agree-to-meet-switch-2026-12-01.1"]?.label ?? "", text: "Agree to meet as soon as a site asks" },
  // The same label over the shorter response line (owner, 2026-12-01), which the form shows under the switch from now on.
  { name: "offer switch, meet words, shorter response line", version: "agree-to-meet-switch-2026-12-01.2", actual: AUTO_INTRODUCE_STATEMENTS["agree-to-meet-switch-2026-12-01.2"]?.label ?? "", text: "Agree to meet as soon as a site asks" },
  // Optional text alerts (owner, 2026-11-28; wording approved by the owner on 2026-11-29; dark until BLUEPRINT_TEXT_ALERTS=on), recorded
  // with the verified number beside the phone field on a site's job page and in a company's Settings.
  { name: "site text alerts", version: "site-text-alerts-2026-11-28.1", actual: SITE_TEXT_ALERTS_STATEMENT_VERSION === "site-text-alerts-2026-11-28.1" ? SITE_TEXT_ALERTS_STATEMENT : "", text: "Blueprint will text this number about your job: when a company applies, when an offer fits, and to send your link if you lose it. A few messages a month. Message and data rates may apply. Reply STOP to stop, HELP for help." },
  { name: "company text alerts", version: "company-text-alerts-2026-11-28.1", actual: COMPANY_TEXT_ALERTS_STATEMENT_VERSION === "company-text-alerts-2026-11-28.1" ? COMPANY_TEXT_ALERTS_STATEMENT : "", text: "Blueprint will text this number when a site asks for your deployment offer. Message frequency varies. Message and data rates may apply. Reply STOP to stop, HELP for help." },
  // Final terms (owner, 2026-12-08): the company's words beside "Send final terms" and the site's beside "Agree to these
  // terms", the site's with the company's name (`{company}` here). `.2` (2026-12-09) adds how a deployment ended and the
  // end questions; `.1` stays for the terms pressed under it.
  { name: "final terms, company", version: "final-terms-company-2026-12-08.1", actual: FINAL_TERMS_COMPANY_STATEMENT_TEXTS["final-terms-company-2026-12-08.1"] ?? "", text: "By pressing Send final terms, you offer these terms to the site as your own. Blueprint is not a party to them, does not check or guarantee them, and takes no fee or percentage. Any payment goes directly between you and the site. If the site agrees, Blueprint records it, and your Blueprint page may list this deployment by kind of job, length, robots and how it went, never with the site's name, place or contact details." },
  { name: "final terms, company, how it ended", version: "final-terms-company-2026-12-09.2", actual: FINAL_TERMS_COMPANY_STATEMENT_TEXTS["final-terms-company-2026-12-09.2"] ?? "", text: "By pressing Send final terms, you offer these terms to the site as your own. Blueprint is not a party to them, does not check or guarantee them, and takes no fee or percentage. Any payment goes directly between you and the site. If the site agrees, Blueprint records it, and your Blueprint page may list this deployment by kind of job, length, robots and how it went, including whether it finished as agreed or stopped early and the reason each of you recorded, never with the site's name, place or contact details. When it stops or its agreed length ends, we ask each of you how it went. Once three sites have answered, your page shows how many said the success rule was met and how many said they would work with you again." },
  { name: "final terms, site", version: "final-terms-site-2026-12-08.1", actual: finalTermsSiteStatementFor("final-terms-site-2026-12-08.1", "{company}") ?? "", text: "By pressing Agree to these terms, you record that you agree these terms with {company}. They are {company}'s own terms: Blueprint is not a party to them, does not check or guarantee them, and charges nothing. Any payment goes directly between you and {company}. If you also sign a contract with {company}, that contract governs. {company}'s Blueprint page may list this deployment by kind of job, length, robots and how it went, never with your name, place or contact details, and companies reading your later jobs see how many deployments you have agreed through Blueprint, never with whom." },
  { name: "final terms, site, how it ended", version: "final-terms-site-2026-12-09.2", actual: finalTermsSiteStatementFor("final-terms-site-2026-12-09.2", "{company}") ?? "", text: "By pressing Agree to these terms, you record that you agree these terms with {company}. They are {company}'s own terms: Blueprint is not a party to them, does not check or guarantee them, and charges nothing. Any payment goes directly between you and {company}. If you also sign a contract with {company}, that contract governs. {company}'s Blueprint page may list this deployment by kind of job, length, robots and how it went, including whether it finished as agreed or stopped early and the reason each of you recorded, never with your name, place or contact details, and companies reading your later jobs see how many deployments you have agreed through Blueprint, never with whom. When it stops or its agreed length ends, we ask each of you how it went." },
  // Owner, 2026-12-29. The name alone changes for both scopes of offer.
  { name: "Fullshift final terms, company, how it ended", version: "final-terms-company-2026-12-29.3", actual: FINAL_TERMS_COMPANY_STATEMENT_TEXTS["final-terms-company-2026-12-29.3"] ?? "", text: "By pressing Send final terms, you offer these terms to the site as your own. Fullshift is not a party to them, does not check or guarantee them, and takes no fee or percentage. Any payment goes directly between you and the site. If the site agrees, Fullshift records it, and your Fullshift page may list this deployment by kind of job, length, robots and how it went, including whether it finished as agreed or stopped early and the reason each of you recorded, never with the site's name, place or contact details. When it stops or its agreed length ends, we ask each of you how it went. Once three sites have answered, your page shows how many said the success rule was met and how many said they would work with you again." },
  { name: "Fullshift final terms, site", version: "final-terms-site-2026-12-29.1", actual: finalTermsSiteStatementFor("final-terms-site-2026-12-29.1", "{company}") ?? "", text: "By pressing Agree to these terms, you record that you agree these terms with {company}. They are {company}'s own terms: Fullshift is not a party to them, does not check or guarantee them, and charges nothing. Any payment goes directly between you and {company}. If you also sign a contract with {company}, that contract governs. {company}'s Fullshift page may list this deployment by kind of job, length, robots and how it went, never with your name, place or contact details, and companies reading your later jobs see how many deployments you have agreed through Fullshift, never with whom." },
  { name: "Fullshift final terms, site, how it ended", version: "final-terms-site-2026-12-29.3", actual: finalTermsSiteStatementFor("final-terms-site-2026-12-29.3", "{company}") ?? "", text: "By pressing Agree to these terms, you record that you agree these terms with {company}. They are {company}'s own terms: Fullshift is not a party to them, does not check or guarantee them, and charges nothing. Any payment goes directly between you and {company}. If you also sign a contract with {company}, that contract governs. {company}'s Fullshift page may list this deployment by kind of job, length, robots and how it went, including whether it finished as agreed or stopped early and the reason each of you recorded, never with your name, place or contact details, and companies reading your later jobs see how many deployments you have agreed through Fullshift, never with whom. When it stops or its agreed length ends, we ask each of you how it went." },
  // The end questions (spec 2026-12-09, "How it went"): the words under the site's two questions, with the company's name
  // (`{company}` here), and under the company's one question, recorded with each answer.
  { name: "deployment review, site", version: "deployment-review-site-2026-12-09.1", actual: REVIEW_SITE_STATEMENT_VERSION === "deployment-review-site-2026-12-09.1" ? reviewSiteStatement("{company}") : "", text: "{company} sees your answer about the success rule once it has answered too, or after 14 days, and its page counts it. We do not show {company} your answer about working with it again on its own: its page shows only a count, such as \"4 of 6\", once three sites have answered." },
  { name: "deployment review, company", version: "deployment-review-company-2026-12-09.1", actual: REVIEW_COMPANY_STATEMENT_VERSION === "deployment-review-company-2026-12-09.1" ? REVIEW_COMPANY_STATEMENT : "", text: "We do not show your answer to the site or to anyone else. You see the site's answer about the success rule once you have answered, or after 14 days." },
  { name: "optional shift sharing", version: "deployment_shifts.1", actual: SHIFT_SHARING_STATEMENT_VERSION === "deployment_shifts.1" ? SHIFT_SHARING_STATEMENT : "",
    text: "I agree to share shift totals, setup, checks, service and payment status for these terms with the other party and Fullshift. Fullshift can use the totals in private reports to improve matching. No footage, costs or public listing. Either of us can turn sharing off and clear the summaries. Summaries expire 365 days after the job closes or the contract ends, whichever comes first, and within 730 days of the last shift update." },
  // A company's standing statements (spec 2026-12-09): beside Save in "Insurance, safety, repairs and cameras" on its offer
  // page, recorded with the statements it saves.
  { name: "company statements", version: "company-statements-2026-12-09.1", actual: COMPANY_STATEMENTS_STATEMENT_2026_12_09_1_VERSION === "company-statements-2026-12-09.1" ? COMPANY_STATEMENTS_STATEMENT_2026_12_09_1 : "", text: "By pressing Save, you state that these are true today. They are shown on your company page for anyone to see, and to a site with your offer or your application, as your own statement. Blueprint does not check them." },
  // Owner, 2026-12-15 ("update the company statements line to Fullshift too"): `.1` word for word but for the name after
  // the rename. The block shows and records it from now on; `.1` stays above for the statements saved under it.
  { name: "company statements, Fullshift", version: "company-statements-2026-12-15.2", actual: COMPANY_STATEMENTS_STATEMENT_VERSION === "company-statements-2026-12-15.2" ? COMPANY_STATEMENTS_STATEMENT : "", text: "By pressing Save, you state that these are true today. They are shown on your company page for anyone to see, and to a site with your offer or your application, as your own statement. Fullshift does not check them." },
  // The site's agreement beside "Introduce us" (planner, 2026-11-12, 18:25Z): the recorded text is the template.
  { name: "introduction request", version: "introduction-request-2026-11-12",
    actual: INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION === "introduction-request-2026-11-12" ? INTRODUCTION_REQUEST_STATEMENT_2026_11_12 : "",
    text: "We give {alias} your name, address and contact details, and give you theirs." },
  // 2026-11-24 (truthfulness): the start form asks for no name and only a city or region, so the sentence says what the
  // company is given. The 2026-11-12 one stays for its records and for a job whose record holds a name the site gave.
  { name: "introduction request (email and place)", version: "introduction-request-2026-11-24",
    actual: INTRODUCTION_REQUEST_STATEMENT_VERSION === "introduction-request-2026-11-24" ? INTRODUCTION_REQUEST_STATEMENT : "",
    text: "We give {alias} your email address and the place you gave us, and give you theirs." },
  // Records only since 2026-11-12: no surface shows or records them any more ("Share my job" is gone).
  { name: "share my job", version: "public-task-card-with-answer-v3", actual: JOB_CARD_ANSWER_STATEMENTS["public-task-card-with-answer-v3"], text: "Shares a summary of your job and your answer, including later test results, without saying who you are, with companies we've approved. Your video, address and contacts stay private." },
  { name: "share my job", version: "public-task-card-with-answer-v2", actual: JOB_CARD_ANSWER_STATEMENTS["public-task-card-with-answer-v2"], text: "Shares a summary of your job and this answer, without saying who you are, with companies we've approved. Your video, address and contacts stay private." },
  { name: "share my job", version: "public-task-card-with-answer-v1", actual: JOB_CARD_ANSWER_STATEMENTS["public-task-card-with-answer-v1"], text: "This shares an anonymised summary of your job and this answer with deployment companies Blueprint has approved. Your video, address and contacts stay private." },
];

/**
 * Statements written inline where a person ticks a box or reads what they agree to: version → file → the element that
 * carries the statement (`tag`) → its whole visible text, whitespace collapsed. The comparison is exact, so a changed
 * word and an appended sentence both fail. A `{expression}` child renders as `{…}`.
 */
const INLINE_STATEMENTS: Array<{ version: string; file: string; tag: string; text: string }> = [
  // v3 (launch copy, owner approval in the consent pull request): the Settings switch says what it sends. The
  // application's and the sign-up's "Blueprint updates" boxes were removed on 2026-11-23 (owner): RETIRED below.
  { version: "optional-updates-v3", file: "client/src/components/workspace/UpdatePreferencesForm.tsx", tag: "label", text: "Email me about each new job" },
  { version: "optional-updates-v4", file: "client/src/components/workspace/UpdatePreferencesForm.tsx", tag: "label", text: "Fullshift news and updates" },
  { version: "optional-updates-v4", file: "client/src/components/workspace/UpdatePreferencesForm.tsx", tag: "label", text: "Email me about each new job" },
  { version: "2026-09-24.v1", file: "client/src/components/site/SiteCaptureStart.tsx", tag: "BareCheck",
    text: "For this development test, I authorize Blueprint to send selected frames and task evidence from this recording to Anthropic for Claude Opus 5.5 3D authoring. Blueprint pays the bounded provider cost; this does not train a model on my recording. See Anthropic’s commercial API terms." },
  { version: "2026-09-24.v1", file: "client/src/components/site/SiteCaptureStart.tsx", tag: "BareCheck",
    text: "For this development test, I authorize Blueprint to send selected frames and task evidence to OpenAI for GPT-6.1 Sol managed-agent 3D authoring. The agent session can retain that evidence until it is deleted under the configured provider policy. Blueprint pays the bounded provider cost." },
  // v2 (launch copy, owner approval in the consent pull request): sign-up says "company" for "organization". The v1
  // text is SUPERSEDED_IN_PLACE.
  // Owner, 2026-12-07 (approved means in): the same words, no box, beside the one press "Accept and see jobs" that records them.
  // v3 (owner, 2026-12-07, the sign-in-wrap pattern): the statement names the two presses that record the agreement. v2 is
  // SUPERSEDED_IN_PLACE.
  { version: "terms and privacy acceptance v3", file: "client/src/pages/RobotTeamSignUpFlow.tsx", tag: "p",
    text: "By pressing Accept and see jobs or Continue with Google, you agree to the Terms and Privacy Policy and confirm you are authorized to create this company’s account." },
];

/**
 * Statements that were written inline and whose surface is gone (2026-11-12: the start form's share box and Share
 * settings were removed). Their texts stay here as the record of what was agreed under each version; none may come back
 * on any page under its old version.
 */
const RETIRED_INLINE_STATEMENTS = [
  { version: "optional-updates-v1 through optional-updates-v3", was: "client/src/components/workspace/UpdatePreferencesForm.tsx",
    text: "Blueprint news and updates" },
  // Replaced by v3 on the launch-copy consent change (owner approval in its pull request).
  { version: "optional-updates-v2", was: "client/src/pages/RobotTeamSignUpFlow.tsx",
    text: "Also email me Blueprint updates (optional). You get an email for each new job either way; unsubscribe anytime." },
  { version: "optional-updates-v1 and optional-updates-v2", was: "client/src/components/workspace/UpdatePreferencesForm.tsx",
    text: "Relevant new-job alerts" },
  // The bundled box (job emails and Blueprint updates together, off unless ticked), replaced by v2 on 2026-11-20.
  { version: "optional-updates-v1", was: "client/src/components/site/PartnerApplication.tsx",
    text: "Email me relevant job opportunities and Blueprint updates. Optional; unsubscribe anytime." },
  { version: "optional-updates-v1", was: "client/src/pages/RobotTeamSignUpFlow.tsx",
    text: "Email me relevant jobs and Blueprint updates (optional). Unsubscribe anytime." },
  // The application's and the company sign-up's "Blueprint updates" boxes, removed on 2026-11-23 (owner). Settings
  // keeps the switch.
  { version: "optional-updates-v2 and optional-updates-v3", was: "client/src/components/site/PartnerApplication.tsx and client/src/pages/RobotTeamSignUpFlow.tsx",
    text: "Also email me Blueprint updates. Optional; unsubscribe anytime." },
  // The application agrees to nothing since 2026-11-23 (owner): a Privacy Policy link sits beside Apply instead.
  { version: "terms and privacy acceptance v2", was: "client/src/components/site/PartnerApplication.tsx",
    text: "By applying, you agree to our Terms of Service and Privacy Policy." },
  { version: "terms and privacy acceptance", was: "client/src/components/site/PartnerApplication.tsx",
    text: "By applying, you agree to our Terms of Service and Privacy Policy. Application notices are separate from optional updates." },
  { version: "public-task-card-v1", was: "client/src/components/site/SiteCaptureStart.tsx",
    text: "Also share an anonymised summary of this job with robot companies Blueprint has approved (optional)" },
  { version: "public-task-card-v1", was: "client/src/components/site/PublicTaskListing.tsx",
    text: "I reviewed the text and thumbnail for identifying details and am authorized to make them public. I can remove this card here at any time." },
];

/**
 * Statements whose element now carries a newer version that begins with the same words, so the six-word anchor of the
 * retired check cannot tell them apart. Their texts stay here as the record of what was agreed under each version; the
 * element that carried each one must no longer say it, and the newer version is pinned in INLINE_STATEMENTS.
 */
const SUPERSEDED_IN_PLACE: Array<{ version: string; file: string; tag: string; text: string; by?: string }> = [
  { version: "terms and privacy acceptance", file: "client/src/pages/RobotTeamSignUpFlow.tsx", tag: "p", by: "terms and privacy acceptance v3",
    text: "I agree to the Terms and Privacy Policy and am authorized to create this organization’s account." },
  // v2, replaced by v3 on 2026-12-07 (owner). v3 does not begin with the same words, so `by` names the version that took its place.
  { version: "terms and privacy acceptance v2", file: "client/src/pages/RobotTeamSignUpFlow.tsx", tag: "p", by: "terms and privacy acceptance v3",
    text: "I agree to the Terms and Privacy Policy and am authorized to create this company’s account." },
];

/** JSX text as React renders it: lines trimmed where they meet a newline, whitespace-only lines dropped. */
function jsxText(raw: string): string {
  if (!/[\r\n]/.test(raw)) return raw;
  const lines = raw.split(/\r?\n/);
  return lines.map((line, index) => {
    let out = line;
    if (index > 0) out = out.trimStart();
    if (index < lines.length - 1) out = out.trimEnd();
    return out;
  }).filter(line => line.length > 0).join(" ");
}

function visibleText(node: ts.Node): string {
  if (ts.isJsxText(node)) return jsxText(node.text);
  if (ts.isJsxExpression(node)) {
    if (!node.expression) return "";
    if (ts.isStringLiteral(node.expression) || ts.isNoSubstitutionTemplateLiteral(node.expression)) return node.expression.text;
    return "{…}";
  }
  if (ts.isJsxElement(node)) return node.children.map(visibleText).join("");
  if (ts.isJsxFragment(node)) return node.children.map(visibleText).join("");
  return "";
}

const tagOf = (node: ts.JsxElement) => node.openingElement.tagName.getText();
const collapse = (text: string) => text.replace(/\s+/g, " ").trim();
const anchorOf = (text: string) => text.split(" ").slice(0, 4).join(" ");

/**
 * Each innermost `tag` element in `source` whose visible text contains the first words of `text`, so the element that
 * carries the statement is still found after a word is changed or a sentence appended, and its whole text is compared.
 */
function statementCarriers(source: string, tag: string, text: string): Array<{ text: string; bodyStart: number; closeStart: number }> {
  const file = ts.createSourceFile("statement.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const anchor = anchorOf(text);
  const found: Array<{ node: ts.JsxElement; text: string }> = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) && tagOf(node) === tag) {
      const rendered = collapse(visibleText(node));
      if (rendered.includes(anchor)) found.push({ node, text: rendered });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found
    .filter(outer => !found.some(inner => inner !== outer && inner.node.pos >= outer.node.pos && inner.node.end <= outer.node.end))
    .map(row => ({ text: row.text, bodyStart: row.node.openingElement.end, closeStart: row.node.closingElement.getStart() }));
}

const carrierTexts = (source: string, tag: string, text: string) => statementCarriers(source, tag, text).map(row => row.text);

describe("recorded statements keep their exact text under their version", () => {
  it.each(CONSTANT_STATEMENTS)("$name ($version)", ({ name, version, actual, text }) => {
    expect(actual, pinMessage(version, name)).toBe(text);
  });

  it("covers every version the stores accept", () => {
    for (const version of RECORDING_RIGHTS_STATEMENT_VERSIONS.filter(v => v !== "2026-09-18.v1"))
      expect(CONSTANT_STATEMENTS.some(row => row.version === version), version).toBe(true);
    for (const version of [...DESCRIPTION_AUTHORITY_VERSIONS, ...JOB_CARD_ANSWER_STATEMENT_VERSIONS, ...COMPANY_RESPONSE_STATEMENT_VERSIONS])
      expect(CONSTANT_STATEMENTS.some(row => row.version === version), version).toBe(true);
    // The closed sets themselves: a new version must be added here, and to the rows above, on purpose.
    expect([...RECORDING_RIGHTS_STATEMENT_VERSIONS]).toEqual(["2026-09-18.v1", "2026-11-02.v2", "2026-11-11.v3", "2026-11-12.v4", "2026-11-23.v6", "2026-11-30.v8", "2026-12-24.v12"]);
    expect([...DESCRIPTION_AUTHORITY_VERSIONS]).toEqual(["2026-10-06.v1", "2026-11-11.v2", "2026-11-11.v3", "2026-11-12.v4", "2026-11-12.v5", "2026-11-23.v6", "2026-11-29.v7", "2026-11-30.v9", "2026-12-08.v10", "2026-12-15.v11"]);
    for (const version of PILOT_OFFER_STATEMENT_VERSIONS)
      expect(CONSTANT_STATEMENTS.some(row => row.version === version), version).toBe(true);
    expect([...PILOT_OFFER_STATEMENT_VERSIONS]).toEqual(["deployment-offer-2026-11-28.1", "deployment-offer-2026-11-28.2", "deployment-offer-2026-12-01.3",
      "deployment-offer-2026-12-01.4", "deployment-offer-2026-12-15.5", "deployment-offer-2026-12-16.6"]);
    expect({ version: PILOT_OFFER_CURRENT_STATEMENT_VERSION, text: PILOT_OFFER_CURRENT_STATEMENT }).toEqual({ version: "deployment-offer-2026-12-16.6", text: PILOT_OFFER_STATEMENT_6 });
    // `.4` to `.6` list the company and name its icon, as `.2` and `.3` do; `.1` lists nobody.
    expect(PILOT_OFFER_STATEMENT_VERSIONS.map(version => [pilotOfferStatementLists(version), pilotOfferStatementNamesIcon(version)]))
      .toEqual([[false, true], [true, true], [true, true], [true, true], [true, true], [true, true]]);
    // Only `.6` says, in its own words, that a person who describes a job sees the terms before posting (owner, 2026-12-16).
    expect(PILOT_OFFER_STATEMENT_VERSIONS.map(version => pilotOfferStatementShowsBeforePosting(version)))
      .toEqual([false, false, false, false, false, true]);
    // `.6` is `.5` with its second sentence replaced, and nothing else.
    const SECOND_THEN = " Sites whose job fits see this offer's terms. ";
    const SECOND_NOW = " Anyone who describes a job of a kind you take sees this offer's terms, before or after they post it. ";
    expect(PILOT_OFFER_STATEMENT_5.split(SECOND_THEN)).toHaveLength(2);
    expect(PILOT_OFFER_STATEMENT_6).toBe(PILOT_OFFER_STATEMENT_5.replace(SECOND_THEN, SECOND_NOW));
    // The answer line: the current one is the shorter line, and every earlier one keeps validating what was given under it.
    expect({ version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT }).toEqual({ version: "company-response-2026-12-01.1",
      text: "The site sees your name, website and any estimate (an estimate, not a quote). If you apply and the site accepts, you each get the other's contact details." });
    expect([...COMPANY_RESPONSE_STATEMENT_VERSIONS]).toEqual(["company-response-2026-12-01.1", "company-response-2026-11-25.1", "company-response-2026-11-23.2",
      "company-response-2026-11-23", "company-response-2026-11-12"]);
    expect([...COMPANY_NAME_STATEMENT_VERSIONS]).toEqual(["company-response-2026-12-01.1", "company-response-2026-11-25.1", "company-response-2026-11-23.2",
      "company-response-2026-11-23"]);
    expect([...COMPANY_ESTIMATE_STATEMENT_VERSIONS]).toEqual(["company-response-2026-12-01.1", "company-response-2026-11-25.1", "company-response-2026-11-23.2"]);
    // The lines in force (owner, 2026-12-02): every line, each read by its own words (name and estimate shown only under a
    // line that names them), so a form opened under any of them still answers, recorded as pressed.
    expect([...COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS]).toEqual(["company-response-2026-12-01.1", "company-response-2026-11-25.1",
      "company-response-2026-11-23.2", "company-response-2026-11-23", "company-response-2026-11-12"]);
    // The switch: each version names its label and the response line its Apply is recorded under, that line unchanged.
    for (const version of AUTO_INTRODUCE_STATEMENT_VERSIONS)
      expect(CONSTANT_STATEMENTS.some(row => row.version === version && row.text === AUTO_INTRODUCE_STATEMENTS[version].label), version).toBe(true);
    expect([...AUTO_INTRODUCE_STATEMENT_VERSIONS]).toEqual(["company-response-2026-11-25.1", "agree-to-meet-switch-2026-12-01.1", "agree-to-meet-switch-2026-12-01.2"]);
    expect(Object.values(AUTO_INTRODUCE_STATEMENTS).map(entry => entry.responseVersion)).toEqual(["company-response-2026-11-25.1", "company-response-2026-11-25.1",
      "company-response-2026-12-01.1"]);
    expect({ version: AUTO_INTRODUCE_CURRENT_VERSION, label: AUTO_INTRODUCE_CURRENT_LABEL }).toEqual({ version: "agree-to-meet-switch-2026-12-01.2", label: "Agree to meet as soon as a site asks" });
    // The response line the form shows under the switch is the one its version names.
    expect(AUTO_INTRODUCE_STATEMENTS[AUTO_INTRODUCE_CURRENT_VERSION].responseVersion).toBe(COMPANY_RESPONSE_STATEMENT_VERSION);
    // The old texts stay word for word.
    expect(PILOT_OFFER_STATEMENT_2).toContain("If you choose to be introduced as soon as a site asks, we do that without asking you again.");
    expect(PILOT_OFFER_STATEMENT_3).toContain("If you choose to agree to meet as soon as a site asks, we do that without asking you again.");
    // The form shows the current label and records its version.
    const form = sourceText("client/src/pages/PilotOfferSettings.tsx");
    expect(form).toMatch(/autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION \}/);
    expect(form).toMatch(/\{AUTO_INTRODUCE_CURRENT_LABEL\}<\/label>/);
    expect(form).toMatch(/\{draft\.autoIntroduce && <p className="ws-note" id="pilot-offer-auto-introduce">\{COMPANY_RESPONSE_STATEMENT\}<\/p>\}/);
  });

  it("covers every company-statements version in force, and the block shows and sends the current one", () => {
    for (const version of COMPANY_STATEMENTS_VERSIONS_IN_FORCE)
      expect(CONSTANT_STATEMENTS.some(row => row.version === version), version).toBe(true);
    expect([...COMPANY_STATEMENTS_VERSIONS_IN_FORCE]).toEqual(["company-statements-2026-12-09.1", "company-statements-2026-12-15.2"]);
    const block = sourceText("client/src/components/workspace/CompanyStatementsBlock.tsx");
    expect(block).toMatch(/statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION \}/);
    expect(block).toMatch(/id="company-statements-statement">\{COMPANY_STATEMENTS_STATEMENT\}<\/p>/);
    expect(sourceText("server/routes/site-worlds.ts")).toMatch(/statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION \}/);
  });

  it("covers every final-terms version in force, and both forms show and send the current one", () => {
    for (const version of [...FINAL_TERMS_COMPANY_STATEMENT_VERSIONS_IN_FORCE, ...FINAL_TERMS_SITE_STATEMENT_VERSIONS_IN_FORCE])
      expect(CONSTANT_STATEMENTS.some(row => row.version === version), version).toBe(true);
    expect([...FINAL_TERMS_COMPANY_STATEMENT_VERSIONS_IN_FORCE]).toEqual(["final-terms-company-2026-12-08.1", "final-terms-company-2026-12-09.2", "final-terms-company-2026-12-29.3"]);
    expect([...FINAL_TERMS_SITE_STATEMENT_VERSIONS_IN_FORCE]).toEqual(["final-terms-site-2026-12-08.1", "final-terms-site-2026-12-09.2",
      "final-terms-site-2026-12-29.1", "final-terms-site-2026-12-29.3"]);
    expect([FINAL_TERMS_COMPANY_CURRENT_STATEMENT_VERSION, FINAL_TERMS_SITE_CURRENT_STATEMENT_VERSION])
      .toEqual(["final-terms-company-2026-12-29.3", "final-terms-site-2026-12-29.3"]);
    // The server keeps `statementVersion` at `.1` for a page loaded before the release and hands the new script the current
    // version in `statementVersionNow` (the site's: the one that pairs with the open version's); each form shows the words of
    // the version it sends.
    expect(sourceText("server/utils/finalTerms.ts")).toMatch(/statementVersion: FINAL_TERMS_COMPANY_STATEMENT_VERSION,/);
    expect(sourceText("server/utils/finalTerms.ts")).toMatch(/statementVersionNow: FINAL_TERMS_COMPANY_CURRENT_STATEMENT_VERSION,/);
    expect(sourceText("server/utils/finalTermsRecord.ts")).toMatch(/statementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION,/);
    expect(sourceText("server/utils/finalTermsRecord.ts")).toMatch(/statementVersionNow \?\? finalTermsSiteStatementVersionFor\(open\?\.companyStatementVersion\)/);
    const company = sourceText("client/src/components/site/FinalTermsCompany.tsx");
    expect(company).toMatch(/post\("final-terms", \{ terms, statementVersion \}\)/);
    expect(company).toMatch(/id="final-terms-company-statement">\{FINAL_TERMS_COMPANY_STATEMENT_TEXTS\[statementVersion\]\}<\/p>/);
    const site = sourceText("client/src/components/site/FinalTerms.tsx");
    expect(site).toMatch(/answer\(\{ kind: "agree", statementVersion \}\)/);
    expect(site).toMatch(/id=\{`final-terms-statement-\$\{alias\}`\}>\{finalTermsSiteStatementFor\(statementVersion, company\)\}<\/p>/);
  });

  it("shows the introduction statement word for word beside the button, and the button records its version", () => {
    expect(introduceSentence("Company A")).toBe("We give Company A your email address and the place you gave us, and give you theirs.");
    expect(introduceSentence("Company A", "introduction-request-2026-11-12"))
      .toBe("We give Company A your name, address and contact details, and give you theirs.");
    expect([...INTRODUCTION_REQUEST_STATEMENT_VERSIONS]).toEqual(["introduction-request-2026-11-24", "introduction-request-2026-11-12"]);
    // The company's name where its answer shows it, else its alias (owner, 2026-11-23), in the job's own version.
    expect(sourceText("client/src/components/site/SiteAnswer.tsx")).toMatch(/helper=\{introduceSentence\(shownName\(entry\), statementVersion\)\}/);
    expect(sourceText("client/src/components/site/SiteAnswer.tsx")).toMatch(/const shownName = \(entry: AnsweredEntry\) => entry\.applicant\?\.name \?\? entry\.alias;/);
    expect(sourceText("client/src/components/site/SiteAnswer.tsx")).toMatch(/body: JSON\.stringify\(\{ alias: alias\.replace\(\/\^Company \/, ""\), statementVersion, answerAtIso: atIso \}\)/);
    // The route refuses a press with no recorded version; the transaction refuses one whose words do not cover what this
    // job gives (owner, 2026-12-02: the 2026-11-12 sentence covers a job under the 2026-11-24 one, not the other way), and
    // records the version pressed.
    expect(sourceText("server/routes/site-task-brief.ts")).toMatch(/!isIntroductionStatementVersion\(body\.data\.statementVersion\)/);
    expect(sourceText("server/utils/jobIntroductions.ts")).toMatch(/if \(!introductionPressInForce\(input\.statementVersion, trueVersion\)\)\s+return \{ ok: false, reason: "statement_not_current", statementVersion: trueVersion \}/);
    expect(sourceText("server/utils/jobIntroductions.ts")).toMatch(/const statementVersion = input\.statementVersion;/);
    expect(INTRODUCTION_STATEMENTS_IN_FORCE).toEqual({ "introduction-request-2026-11-24": ["introduction-request-2026-11-24", "introduction-request-2026-11-12"],
      "introduction-request-2026-11-12": ["introduction-request-2026-11-12"] });
  });

  it("shows the sharing statement word for word on every surface that records it", () => {
    // The start form (owner, 2026-11-29) shows the described-job statement v7 to a site in the United States, and to one
    // outside it the saved-job line v9 under "Save my job" (owner, 2026-11-30; v3 before), and records the same version.
    // The job page shows and records the add-video statement with a video.
    const start = sourceText("client/src/components/site/SiteCaptureStart.tsx");
    expect(start).toMatch(/region === "non_us" \? SITE_START_CONSENT_SAVED_V9 : SITE_START_CONSENT_DESCRIBED_V11\b/);
    expect(start).toMatch(/region === "us" \? DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION\s*: DESCRIPTION_AUTHORITY_SAVED_V9_VERSION\b/);
    expect(start).toMatch(/const submitLabel = region === "non_us" \? "Save my job" : "Post my job";/);
    // owner, 2026-12-16 (the approved mockup): with a company picked, a site in the United States presses "Post my job and
    // ask to meet"; the line under it, its version and what is sent are unchanged.
    expect(start).toMatch(/const shownSubmitLabel = pickedShown && region !== "non_us" \? "Post my job and ask to meet" : submitLabel;/);
    // The page's v7 agreement for an older no-video job: the sentence beside the button, and its version sent.
    const described = sourceText("client/src/components/site/DescribedJob.tsx");
    expect(described).toMatch(/\{SITE_START_CONSENT_DESCRIBED_V11\}/);
    expect(described).toMatch(/statementVersion: DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION/);
    // The older job's agreement on its page ("Agree and send my job") shows the same statement as "Add a video", from the
    // same switch (owner, 2026-11-30: v6, or v8 once on), and records the version of that same sentence.
    const answer = sourceText("client/src/components/site/SiteAnswer.tsx");
    expect(answer).toMatch(/const agreement = addVideoRecordingStatement\(\);/);
    expect(answer).toMatch(/helper=\{agreement\.text\}/);
    expect(answer).toMatch(/statementVersion: agreement\.version/);
    expect(answer).not.toMatch(/RECORDING_RIGHTS_STATEMENT_V6\b/);
    // "Add a video" shows the add-video statement above "Agree and continue" and records the version of that same
    // sentence: one value read once per press, so the line shown and the version sent cannot differ.
    const upload = sourceText("client/src/pages/SelfCaptureUpload.tsx");
    expect(upload).toMatch(/const addVideoStatement = addVideoRecordingStatement\(\);/);
    // Its "Terms" and "Privacy Policy" linked as on the start form, which uses the same component (STMT-2).
    expect(upload).toMatch(/data-consent-line><ConsentWithLinks line=\{addVideoStatement\.text\} \/>/);
    expect(start).toMatch(/<p data-consent-line><ConsentWithLinks line=\{consentLine\} \/><\/p>/);
    expect(upload).toMatch(/statementVersion: addVideoStatement\.version/);
    expect(upload).not.toMatch(/RECORDING_RIGHTS_STATEMENT_V6\b/);
  });

  it("Add a video shows v8 once the Pipeline lists it, and v6 until then (owner, 2026-11-30)", () => {
    // The Pipeline refuses a capture recorded under a version it does not list (`sharing_statement.py`,
    // `SHARING_STATEMENT_VERSIONS`, read by `capture_original_owner_observer.py`). It lists 2026-11-30.v8 from the release
    // deployed before this switch was turned on; turning it off again is a deliberate change too.
    expect(ADD_VIDEO_STATEMENT_V8).toBe(true);
    expect(addVideoRecordingStatement()).toEqual({ version: "2026-11-30.v8", text: RECORDING_RIGHTS_STATEMENT_V8 });
    expect(addVideoRecordingStatement(false)).toEqual({ version: "2026-11-23.v6", text: RECORDING_RIGHTS_STATEMENT_V6 });
    expect(addVideoRecordingStatement(true)).toEqual({ version: "2026-11-30.v8", text: RECORDING_RIGHTS_STATEMENT_V8 });
    // Each pair is a pinned row above: the text shown is the text its version records.
    for (const on of [false, true]) {
      const { version, text } = addVideoRecordingStatement(on);
      expect(CONSTANT_STATEMENTS.some(row => row.version === version && row.text === text), version).toBe(true);
    }
  });

  it("Add a video goes on showing v8 until the owner approves v12 and the Pipeline lists it (owner, 2026-12-24)", () => {
    // Turned on before the Pipeline lists 2026-12-24.v12, a video added under it would never join its job.
    expect(ADD_VIDEO_STATEMENT_V12).toBe(false);
    expect(addVideoRecordingStatement().version).toBe("2026-11-30.v8");
    expect(addVideoRecordingStatement(true, true)).toEqual({ version: "2026-12-24.v12", text: RECORDING_RIGHTS_STATEMENT_V12 });
    // Its switch never overrides v8's: with v8 off, the pages go back to v6.
    expect(addVideoRecordingStatement(false, true)).toEqual({ version: "2026-11-23.v6", text: RECORDING_RIGHTS_STATEMENT_V6 });
    expect(CONSTANT_STATEMENTS.some(row => row.version === "2026-12-24.v12" && row.text === RECORDING_RIGHTS_STATEMENT_V12)).toBe(true);
  });

  it.each(RETIRED_INLINE_STATEMENTS)("retired: $version is shown nowhere any more ($was)", ({ text }) => {
    const anchor = text.split(" ").slice(0, 6).join(" ");
    const pages = fs.readdirSync(path.join(ROOT, "client/src"), { recursive: true }) as string[];
    for (const file of pages.filter(name => /\.(tsx?|jsx?)$/.test(name)))
      expect(fs.readFileSync(path.join(ROOT, "client/src", file), "utf8").replace(/\s+/g, " "), file).not.toContain(anchor);
  });

  it.each(SUPERSEDED_IN_PLACE)("superseded: $version is no longer said in $file", ({ version, file, tag, text, by }) => {
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    expect(carrierTexts(source, tag, text), pinMessage(version, `${file}, superseded and kept only as a record`)).not.toContain(text);
    expect(INLINE_STATEMENTS.some(row => row.file === file && row.tag === tag && row.text !== text
      && (by ? row.version === by : anchorOf(row.text) === anchorOf(text))), file).toBe(true);
  });

  it("covers every task confirmation version the intake accepts", () => {
    for (const version of TASK_CONFIRMATION_VERSIONS)
      expect(CONSTANT_STATEMENTS.some(row => row.name === "task confirmation" && row.version === version), version).toBe(true);
    expect([...TASK_CONFIRMATION_VERSIONS]).toEqual(["2026-11-07.v1", "2026-11-21.v2", "2026-11-29.v7", "2026-11-30.v9", "2026-12-08.v10", "2026-12-15.v11"]);
    // From 2026-12-01 (owner): the press under the start form's one line confirms. Each such version is that line's own,
    // with its own words: what is recorded is the line the site read where it pressed.
    expect([...TASK_CONFIRMATION_LINE_VERSIONS]).toEqual(["2026-11-29.v7", "2026-11-30.v9", "2026-12-08.v10", "2026-12-15.v11"]);
    for (const version of TASK_CONFIRMATION_LINE_VERSIONS)
      expect(TASK_CONFIRMATION_STATEMENTS[version], version).toBe(DESCRIPTION_AUTHORITY_STATEMENTS[version]);
    expect(TASK_CONFIRMATION_STATEMENTS["2026-11-29.v7"]).toBe(SITE_START_CONSENT_DESCRIBED_V7);
    expect(TASK_CONFIRMATION_STATEMENTS["2026-11-30.v9"]).toBe(SITE_START_CONSENT_SAVED_V9);
    expect(TASK_CONFIRMATION_STATEMENTS["2026-12-08.v10"]).toBe(SITE_START_CONSENT_DESCRIBED_V10);
    expect(TASK_CONFIRMATION_STATEMENTS["2026-12-15.v11"]).toBe(SITE_START_CONSENT_DESCRIBED_V11);
    // The start form shows no confirmation line of its own and sends the version of the line under its button, the same
    // as its description authority; the intake records a line's version only beside that same line.
    const start = sourceText("client/src/components/site/SiteCaptureStart.tsx");
    expect(start).not.toMatch(/Typing it confirms|TASK_CONFIRMATION_STATEMENT/);
    expect(start).toMatch(/const lineVersion = startDescriptionVersion\(shownLineRegion\(sendRegion\)\);/);
    expect(start).toMatch(/const confirmedUnder = taskConfirmationVersionFor\(lineVersion\);/);
    expect(start).toMatch(/taskConfirmation: \{ granted: true, statementVersion: confirmedUnder \}/);
    expect(start).toMatch(/statementVersion: lineVersion,/);
    expect(sourceText("server/utils/siteTaskBrief.ts"))
      .toMatch(/if \(isTaskConfirmationLineVersion\(consent\.statementVersion\) && consent\.statementVersion !== params\.descriptionAuthorityVersion\) return null;/);
  });

  it.each(INLINE_STATEMENTS)("$version in $file", ({ version, file, tag, text }) => {
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    const carriers = carrierTexts(source, tag, text);
    expect(carriers, pinMessage(version, `${file}: no <${tag}> carries this statement`)).toContain(text);
    // Every element that starts like this statement must say exactly a pinned statement: no near-copy beside it.
    const pinned = INLINE_STATEMENTS.filter(row => row.file === file).map(row => row.text);
    for (const carrier of carriers) expect(pinned, pinMessage(version, `${file}: <${tag}> says "${carrier}"`)).toContain(carrier);
  });

  it.each(INLINE_STATEMENTS)("test of the test, a changed word and an appended sentence fail: $version in $file", ({ file, tag, text }) => {
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    const carrier = statementCarriers(source, tag, text).find(row => row.text === text)!;
    expect(carrier).toBeTruthy();
    const body = source.slice(carrier.bodyStart, carrier.closeStart);
    // One word changed: the last word of the statement that appears in the element's own source.
    const word = text.split(" ").map(w => w.replace(/[^\p{L}-]/gu, "")).filter(w => w.length > 2 && body.includes(w)).at(-1)!;
    expect(word).toBeTruthy();
    const wordAt = carrier.bodyStart + body.lastIndexOf(word);
    const changed = source.slice(0, wordAt) + "changed" + source.slice(wordAt + word.length);
    expect(carrierTexts(changed, tag, text)).not.toContain(text);
    // One sentence appended inside the element, just before its closing tag.
    const appended = source.slice(0, carrier.closeStart) + " We may share your email with partners." + source.slice(carrier.closeStart);
    expect(carrierTexts(appended, tag, text)).not.toContain(text);
    expect(carrierTexts(appended, tag, text)).toContain(`${text} We may share your email with partners.`);
  });

  it("knows every optional-updates surface: a new one must be added to the table above", () => {
    // RobotTeamEarlyAccess.tsx carried its own application until 2026-11-20; it now points to the one on /partners. The
    // application's and the sign-up's boxes were removed on 2026-11-23 (owner); Settings is the one place left.
    const surfaces: string[] = [];
    for (const file of surfaces) expect(sourceText(file)).toMatch(/optionalUpdates/);
    const pinned = new Set(INLINE_STATEMENTS.filter(row => row.version === CURRENT_UPDATE_PREFERENCES_VERSION).map(row => row.file));
    for (const file of surfaces) expect(pinned.has(file), file).toBe(true);
  });

  it("pins the job check's notice and its video statement to the versions the code sends", () => {
    const pinned = (name: string) => CONSTANT_STATEMENTS.filter(row => row.name === name).map(row => row.version);
    // Every line the check was ever sent under and still takes (the first of them only without a video).
    expect(pinned("job check notice")).toEqual([ADVICE_VERSION_BEFORE_VIDEO, ADVICE_VERSION_2026_12_20, ADVICE_VERSION_2026_12_21]);
    // Now no line is shown (owner, 2026-12-29), and the version sent is one that has no text. Showing a line again needs a
    // new version with its text pinned above.
    expect(ADVICE_VERSION).toBe("job-advice-2026-12-29.1");
    for (const file of ["HeroJobBox", "JobAdvicePanel", "JobCheckNotice", "MatchFields"])
      expect(sourceText(`client/src/components/site/${file}.tsx`)).not.toMatch(/ADVICE_NOTICE|save your check/);
    expect(sourceText("server/utils/jobAdvice.ts")).toContain("consent: z.enum([ADVICE_VERSION, ADVICE_VERSION_2026_12_21, ADVICE_VERSION_2026_12_20, ADVICE_VERSION_BEFORE_VIDEO])");
    // Every version of the video line the upload takes, and the one the page sends.
    expect(pinned("job check video").sort()).toEqual([...JOB_CHECK_VIDEO_STATEMENT_VERSIONS].sort());
    expect(JOB_CHECK_VIDEO_STATEMENT_VERSIONS[0]).toBe(JOB_CHECK_VIDEO_STATEMENT_VERSION);
    // The home box shows the statement with the chosen video, and the upload sends its version.
    expect(sourceText("client/src/components/site/HeroJobBox.tsx")).toContain("{JOB_CHECK_VIDEO_STATEMENT}");
    expect(sourceText("client/src/lib/jobCheckVideoSend.ts")).toContain('body.append("statement", JOB_CHECK_VIDEO_STATEMENT_VERSION)');
  });
});
