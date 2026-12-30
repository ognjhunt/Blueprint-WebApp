/**
 * The Terms and Privacy pages are pinned to their versions by a digest of each page's source file. Any byte change to a
 * page fails here until a new version, approved by the owner, is recorded with the new digest in `legalAcceptance.ts`.
 *
 * Since 2026-11-29.1 every kept page sits one slot further down than the comments of the tests before it say (Terms
 * 2026-11-25.2 and Privacy 2026-11-25.2 at `*Previous.tsx`, Terms 2026-11-12.1 at `TermsRetired.tsx`, Privacy 2026-11-12.2
 * at `PrivacyExpired.tsx`); each test reads the page where it is now, and each comment says where it was when written.
 * Since 2026-12-01.1 every kept page sits one slot further down again (Terms and Privacy 2026-11-29.1 at `*Previous.tsx`,
 * 2026-11-25.2 at `*Older.tsx`, Terms 2026-11-12.1 at `TermsOutdated.tsx`, Privacy 2026-11-12.2 at `PrivacyRetired.tsx`).
 * Since Terms 2026-12-01.2 every kept Terms page sits one slot further down again (Terms 2026-12-01.1 at
 * `TermsPrevious.tsx`, 2026-11-29.1 at `TermsOlder.tsx`, 2026-11-12.1 at `TermsObsolete.tsx`); the Privacy pages do not move.
 * Since Terms 2026-12-08.1 every kept Terms page sits one slot further down again (Terms 2026-12-01.2 at `TermsPrevious.tsx`,
 * 2026-12-01.1 at `TermsOlder.tsx`, 2026-11-29.1 at `TermsFormer.tsx`, 2026-11-12.1 at `TermsDefunct.tsx`); the Privacy pages
 * do not move.
 * Since 2026-12-09.1 every kept page sits one slot further down again (Terms 2026-12-08.1 and Privacy 2026-12-01.1 at
 * `*Previous.tsx`, Terms 2026-12-01.2 at `TermsOlder.tsx`, Privacy 2026-11-29.1 at `PrivacyOlder.tsx`, Terms 2026-11-12.1 at
 * `TermsOutmoded.tsx`, Privacy 2026-11-12.2 at `PrivacyOutdated.tsx`).
 * Since Terms 2026-12-16.1 every kept Terms page sits one slot further down again (Terms 2026-12-15.1 at `TermsPrevious.tsx`,
 * 2026-12-09.1 at `TermsOlder.tsx`, 2026-11-12.1 at `TermsAntiquated.tsx`); the Privacy pages do not move. The tests below
 * read each Terms page at its new slot; the 2026-12-15.1 test reads the 2026-12-15.1 Terms at `TermsPrevious.tsx`.
 * Since Privacy 2026-12-23.1 every kept Privacy page sits one slot further down again (2026-12-15.1 at `PrivacyPrevious.tsx`,
 * 2026-12-09.1 at `PrivacyOlder.tsx`, 2026-11-12.2 at `PrivacyDefunct.tsx`); the Terms pages do not move.
 * Since 2026-12-23.2 every kept page sits one slot further down again (Terms 2026-12-16.1 and Privacy 2026-12-23.1 at
 * `*Previous.tsx`, both 2026-12-15.1 at `*Older.tsx`, Terms 2026-11-12.1 at `TermsAncient.tsx`, Privacy 2026-11-12.2 at
 * `PrivacyOutmoded.tsx`).
 * Since 2027-01-02.1 (the Terms and the Privacy Policy) every kept page sits one slot further down again (both 2026-12-23.2
 * at `*Previous.tsx`, Terms 2026-12-16.1 at `TermsOlder.tsx`, Privacy 2026-12-23.1 at `PrivacyOlder.tsx`, Terms 2026-11-12.1
 * at `TermsPrimeval.tsx`, Privacy 2026-11-12.2 at `PrivacyArchaic.tsx`).
 * Privacy 2027-01-02.2 moves no page: 2027-01-02.1 never took effect and is kept at `PrivacyAnnouncedLocation.tsx`.
 * Privacy 2026-12-28.1 moves none either: 2027-01-02.2 never took effect and is kept at `PrivacyAnnouncedVideo.tsx`.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Terms, { COMPANY_USE_SENTENCE, LIBRARY_MODEL_SENTENCE, OTHER_JOBS_SENTENCE, REPLACEMENT_SENTENCE, termsSections } from "@/pages/Terms";
import Privacy, { betaRetentionSchedule, capturePrivacyAnnex, privacyPolicySections, privacySubprocessorCategories, rolePrivacyAnnex } from "@/pages/Privacy";
import PrivacyAnnouncedLocation from "@/pages/PrivacyAnnouncedLocation";
import PrivacyAnnouncedVideo from "@/pages/PrivacyAnnouncedVideo";
import PrivacyPrevious from "@/pages/PrivacyPrevious";
import PrivacyRegistered from "@/pages/PrivacyRegistered";
import TermsAnnouncedWebsite from "@/pages/TermsAnnouncedWebsite";
import PrivacyOlder from "@/pages/PrivacyOlder";
import PrivacyFormer from "@/pages/PrivacyFormer";
import PrivacyPrior from "@/pages/PrivacyPrior";
import TermsPrevious, { previousTermsSections as terms1232Sections } from "@/pages/TermsPrevious";
import TermsOlder, { previousTermsSections as terms1216Sections } from "@/pages/TermsOlder";
import TermsFormer, { previousTermsSections as terms1215Sections } from "@/pages/TermsFormer";
import TermsPrior from "@/pages/TermsPrior";
import { COMPANY } from "@/data/company";
import { pilotReplacementPolicy } from "@/lib/evaluationPricing";
import { previousTermsSections as terms1209Sections } from "@/pages/TermsPrior";
import { previousTermsSections as terms1208Sections } from "@/pages/TermsPast";
import { previousTermsSections as terms1202Sections } from "@/pages/TermsBygone";
import { previousTermsSections as terms1201Sections } from "@/pages/TermsLapsed";
import { previousTermsSections as terms291Sections } from "@/pages/TermsExpired";
import { previousTermsSections as terms252Sections } from "@/pages/TermsRetired";
import { previousTermsSections as terms234Sections } from "@/pages/TermsOutdated";
import { previousTermsSections as terms233Sections } from "@/pages/TermsObsolete";
import { previousTermsSections as terms232Sections } from "@/pages/TermsDefunct";
import { previousTermsSections as terms21Sections } from "@/pages/TermsOutmoded";
import { previousTermsSections as terms19Sections } from "@/pages/TermsArchaic";
import { previousTermsSections as terms17Sections } from "@/pages/TermsAntiquated";
import { previousTermsSections as terms122Sections } from "@/pages/TermsAncient";
import { previousTermsSections as terms121Sections } from "@/pages/TermsPrimeval";
import {
  ANNOUNCED_SUPERSEDED_VERSION, ANCIENT_TERMS_VERSION, EXPIRED_PRIVACY_VERSION, EXPIRED_TERMS_VERSION, CITY_STATE_PRIVACY_VERSION,
  COMPANY_APPLICATION_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, ARCHAIC_TERMS_VERSION, DEPLOYMENT_RECORD_VERSION,
  DESCRIBE_FIRST_VERSION, EARLIER_PRIVACY_VERSION, EARLIER_TERMS_VERSION, OUTDATED_PRIVACY_VERSION, OUTDATED_TERMS_VERSION,
  PAST_PRIVACY_VERSION, PAST_TERMS_VERSION, FREE_FOR_ALL_TERMS_VERSION, FULLSHIFT_NAME_VERSION, RETIRED_PRIVACY_VERSION,
  RETIRED_TERMS_VERSION, LAUNCH_COPY_VERSION, LEGAL_PAGE_DIGEST_VERSIONS, LEGAL_PAGE_DIGESTS, legalEffectiveDate,
  LIBRARY_MODEL_TERMS_VERSION, MEET_WORDS_VERSION, NO_CHARGE_TERMS_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION,
  NO_TESTED_ANSWER_VERSION, OUTMODED_PRIVACY_VERSION, OUTMODED_TERMS_VERSION, PRIOR_PRIVACY_VERSION, PRIOR_TERMS_VERSION,
  DEFUNCT_PRIVACY_VERSION, DEFUNCT_TERMS_VERSION, ANTIQUATED_TERMS_VERSION, LAPSED_PRIVACY_VERSION, LAPSED_TERMS_VERSION,
  FORMER_PRIVACY_VERSION, OLDER_PRIVACY_VERSION, ARCHAIC_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION, US_MEASUREMENT_PRIVACY_VERSION, FORMER_TERMS_VERSION, BYGONE_PRIVACY_VERSION, BYGONE_TERMS_VERSION, PRIVACY_VERSION, OBSOLETE_PRIVACY_VERSION, OBSOLETE_TERMS_VERSION, TERMS_VERSION,
  OLDER_TERMS_VERSION, PRIMEVAL_TERMS_VERSION, WEBSITE_NOTICE_TERMS_VERSION, RATES_BEFORE_POSTING_TERMS_VERSION, PREVIOUS_PRIVACY_VERSION, PREVIOUS_TERMS_VERSION, REGISTERED_NAME_VERSION,
  POSTED_VIDEO_PRIVACY_VERSION, PERSONAL_LINKS_PRIVACY_VERSION, CONTACT_TERMS_VERSION, CONTACT_PRIVACY_VERSION,
} from "@/lib/legalAcceptance";

/** The library-model sentence as every Terms version before 2026-12-15.1 says it, under the name Blueprint, word for word. */
const LIBRARY_MODEL_SENTENCE_BLUEPRINT = "A model in a simulation that comes from a public library stays under that library's license, named in the simulation's README: Blueprint does not own it, and these Terms do not restrict it.";

const ROOT = path.resolve(import.meta.dirname, "../..");
const digest = (file: string) => createHash("sha256").update(fs.readFileSync(path.join(ROOT, file))).digest("hex");
/**
 * Printed when a pin fails: what the rule is and what to do. The check itself is the digest below.
 */
const MESSAGE = "this page's text changed. This is wording people agreed to under this version. Do not edit the page under this "
  + "version, and do not edit this pin to match. To change the wording: add a new version beside the old one (a new page), keep "
  + "the old page word for word for the records made under it, keep the old version accepted where it still covers what "
  + "happens, and record the new version and its digest in `legalAcceptance.ts`. Only the owner approves new wording.";

describe("legal pages are pinned to their versions", () => {
  it("covers every legal page in client/src/pages", () => {
    const pages = fs.readdirSync(path.join(ROOT, "client/src/pages"))
      .filter(name => /^(Terms|Privacy)/.test(name)).map(name => `client/src/pages/${name}`).sort();
    expect(pages).toEqual(Object.keys(LEGAL_PAGE_DIGESTS).sort());
  });

  it.each(Object.entries(LEGAL_PAGE_DIGESTS))("%s", (file, pinned) => {
    expect(digest(file), `${file} (version ${pinned.version}): ${MESSAGE}`).toBe(pinned.sha256);
  });

  // 2026-11-12: the version published ahead as 2026-11-25.1 never took effect; its pages are frozen records, and the
  // pages of the sharing version were 2026-11-12.1, and are 2026-11-12.2 since the owner removed the limit on
  // introductions the same day.
  it("keeps the 2026-11-25.1 text, published ahead and replaced before it took effect, frozen as a record", () => {
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAnnounced.tsx"].version).toBe("2026-11-25.1");
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyAnnounced.tsx"].version).toBe("2026-11-25.1");
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAncient.tsx"].version).toBe("2026-11-12.2");
  });

  // Owner, 2026-11-12 (~21:45Z): "if they want to talk to 1 that should be fine if they want to go through the steps with 8
  // that should be fine". Version 2026-11-12.2 differs from 2026-11-12.1 by that one sentence and nothing else. Since
  // 2026-11-17.1 the text of 2026-11-12.2 was at /terms/previous and the 2026-11-12.1 page at `TermsFormer.tsx`; since
  // 2026-11-19.1 the 2026-11-12.2 page was kept byte for byte at `TermsFormer.tsx` and the 2026-11-12.1 page at
  // `TermsPrior.tsx`; since 2026-11-21.1 they were at `TermsPrior.tsx` and `TermsPast.tsx`; since 2026-11-23.2 they
  // were at `TermsPast.tsx` and `TermsBygone.tsx`; since Terms 2026-11-23.3 they were at `TermsBygone.tsx` and
  // `TermsLapsed.tsx`; since Terms 2026-11-23.4 they were at `TermsLapsed.tsx` and `TermsExpired.tsx`; since 2026-11-25.2
  // they are at `TermsExpired.tsx` and `TermsRetired.tsx`, as the 2026-11-02.1 page is at `TermsEarlier.tsx`.
  it("2026-11-12.2 removes exactly one sentence of 2026-11-12.1; the money sentence stays word for word", () => {
    const LIMIT = " You can ask for up to three introductions for each job.";
    const previous = JSON.stringify(terms121Sections), current = JSON.stringify(terms122Sections);
    expect(previous.split(LIMIT)).toHaveLength(2);
    expect(previous.replace(LIMIT, "")).toBe(current);
    expect(current).not.toMatch(/three introductions|up to three/);
    const MONEY = "Blueprint charges no fee for and takes no percentage of any pilot or deployment.";
    expect(previous).toContain(MONEY);
    expect(current).toContain(MONEY);
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsPrimeval.tsx"]).toEqual({ version: "2026-11-12.1",
      sha256: "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsEarlier.tsx"]).toEqual({ version: "2026-11-02.1",
      sha256: "37a4885464a275f5236ed3dd0edee9b148bbeea9bdc80b6ab7f7b9a4dfb8d7bb" });
    // The Privacy Policy moved to 2026-11-12.2 with its text unchanged; that text is now kept at `PrivacyLapsed.tsx`.
  });

  // Owner decision 1 of 2026-11-13: Anthropic may process a site's job like OpenAI, for jobs started and requests sent
  // under the new version only. Privacy 2026-11-13.1 has three changes of substance: the Google Gemini row, the
  // Anthropic row and the "AI in the Service" paragraph. Every other row stays word for word, the DeepSeek row
  // included (the Paperclip operations agents in this repository still default to it). The Terms do not change at all
  // and keep their id 2026-11-12.2 (planner: nobody agrees again to text that did not change).
  // Since 2026-11-23.2 the 2026-11-13.1 page was kept byte for byte at `PrivacyPast.tsx` and the 2026-11-12.2 page at
  // `PrivacyBygone.tsx`; since 2026-11-25.2 they are at `PrivacyBygone.tsx` and `PrivacyLapsed.tsx`.
  it("Privacy 2026-11-13.1 changes only two AI rows and the AI paragraph; nothing on the Terms pages changes", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const previous = read("client/src/pages/PrivacyArchaic.tsx"), current = read("client/src/pages/PrivacyOutmoded.tsx");
    const body = (source: string) => source.slice(source.indexOf("const SHARING_SENTENCE") === -1
      ? 0 : source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const changes: Array<[string, string]> = [
      ['      ["Google Gemini", "Watching site footage, with its sound removed, and frames from it to draft and check the job brief and to find what the simulated scene needs"],\n',
        '      ["Google Gemini", "Watching site footage, with its sound removed, and frames from it, together with the job description, to draft and check the job brief and to find what the simulated scene needs"],\n'],
      ['      ["Anthropic", "Drafting the job brief from capture frames only when a site explicitly chooses that option, and drafting and sorting internal work where we configure it"],\n',
        '      ["Anthropic", "For jobs started and requests sent under this version of the policy or a later one, may read the job description and frames from a site capture to draft the job brief and prepare the simulated scene, draft replies, and sort incoming requests; for earlier jobs, drafting the job brief from capture frames only when a site explicitly chooses that option; and drafting and sorting internal work where we configure it"],\n'],
    ];
    let expected = body(previous);
    for (const [from, to] of changes) {
      expect(expected.split(from), from).toHaveLength(2);
      expected = expected.replace(from, to);
    }
    expect(body(current)).toBe(expected);
    const paragraph = (source: string) => source.slice(source.indexOf("<h2>AI in the Service</h2>"), source.indexOf("<h2>How long we keep it</h2>"));
    expect(paragraph(previous).replace(
      "By default that is OpenAI, with Google Gemini reviewing the footage;\n          Anthropic receives frames only when a site explicitly chooses that option. We also use the providers listed",
      "These are processed by OpenAI or, for jobs started and requests sent\n          under this version of the policy or a later one, by Anthropic, with Google Gemini reviewing the\n          footage; for an earlier job, Anthropic receives frames only when the site explicitly chose that option. We also\n          use the providers listed")).toBe(paragraph(current));
    // Everything after the AI paragraph is the same.
    const tail = (source: string) => source.slice(source.indexOf("<h2>How long we keep it</h2>"));
    expect(tail(current)).toBe(tail(previous));
    expect(current).not.toMatch(/Z\.ai|OpenRouter/);
    expect(current).toContain('["DeepSeek", "Drafting and sorting internal work, where we configure it"]');
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsPrimeval.tsx"]).toEqual({ version: "2026-11-12.1",
      sha256: "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyArchaic.tsx"]).toEqual({ version: "2026-11-12.2",
      sha256: "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyOutmoded.tsx"].version).toBe("2026-11-13.1");
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyEarlier.tsx"]).toEqual({ version: "2026-11-02.1",
      sha256: "cad7fcac5cc1ec468ab74471a13a5e61a208b697deafd97b4039f01ab38eab3c" });
  });

  // Owner, 2026-11-17: "idc about face blurring - please find where this comes from and remove it." Terms and Privacy
  // 2026-11-17.1 change only the sentences on blurring; a job started under an earlier Privacy version keeps it. The
  // previous pages keep the text of Terms 2026-11-12.2 and Privacy 2026-11-13.1 word for word: only the page shell
  // (imports, the effective-date line, the note, the title and the names) differs, as it did for every previous page.
  // Since 2026-11-19.1 the 2026-11-17.1 pages were the previous pages and the pages before them were kept at `*Older.tsx`;
  // since 2026-11-21.1 the 2026-11-17.1 pages were at `*Older.tsx` and the pages before them at `*Former.tsx`; since
  // 2026-11-23.2 the 2026-11-17.1 pages were at `TermsPrior.tsx` and `PrivacyPrior.tsx`, and the pages before them at
  // `TermsPast.tsx` and `PrivacyPast.tsx`; since Terms 2026-11-23.3 the Terms pages were one slot further down, at
  // `TermsPast.tsx` and `TermsBygone.tsx`; since Terms 2026-11-23.4 they were at `TermsBygone.tsx` and `TermsLapsed.tsx`;
  // since 2026-11-25.2 they are at `TermsLapsed.tsx` and `TermsExpired.tsx`, and the Privacy pages at `PrivacyPast.tsx`
  // and `PrivacyBygone.tsx`.
  it("the no-blur version changes only the sentences on blurring; the previous pages keep the text in force before it", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const EARLIER_JOB = "For a job started under an earlier version of this policy, we still blur faces in the frames we send to World Labs to rebuild the work area.";
    const NOT_BLURRED = "We do not remove people from job footage or blur them. Blueprint and the listed processing providers, World Labs included, receive the footage, with its sound removed, or frames from it as recorded, which can show people. " + EARLIER_JOB;
    const privacyChanges: Array<[string, string]> = [
      ["We do not remove people from job footage. We blur faces in the frames we send to World Labs to rebuild the work area; the other listed providers receive the footage, with its sound removed, or frames from it as recorded, which can show people, including hands or arms performing the job.", NOT_BLURRED],
      ["We do not remove people from job footage. We blur faces in the frames we send to World Labs to rebuild the work area; otherwise Blueprint and the listed processing providers process the footage, with its sound removed, and frames from it as recorded, for job review and building the simulation.", NOT_BLURRED],
      ["the frames and blurred copies we make from them", "the frames and any blurred copies we make from them"],
      ["Scratch files from rebuilding a scene or blurring footage that sit", "Scratch files from processing footage that sit"],
      ["Frames and blurred copies stored with the capture", "Frames and any blurred copies stored with the capture"],
      // "Our previous policy" meant 2026-10-13.1 when it was written (2026-10-16, beside the reissue 2026-11-15.2): the
      // version whose retention row said "180 days after the job closes". The new page names it by its effective date.
      ["Recordings collected under our previous policy keep its 180 days after the job closes schedule",
        "Recordings collected under the version of this policy effective October 13, 2026 keep its 180 days after the job closes schedule"],
      // "this version" meant 2026-11-13.1 when it was written; the new page names that version so the meaning stays.
      ['"For jobs started and requests sent under this version of the policy or a later one, may read',
        '"For jobs started and requests sent under the version of this policy effective November 13, 2026, or a later one, may read'],
    ];
    const paragraphChange: [string, string] = ["under this version of the policy or a later one, by Anthropic, with Google Gemini reviewing the\n          footage;",
      "under the version of this policy effective November 13, 2026, or a later one, by Anthropic, with Google Gemini\n          reviewing the footage;"];
    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    let expected = shell(read("client/src/pages/PrivacyOutmoded.tsx"));
    for (const [from, to] of privacyChanges) {
      expect(expected.split(from), from).toHaveLength(2);
      expected = expected.replace(from, to);
    }
    const privacy = read("client/src/pages/PrivacyDefunct.tsx");
    expect(shell(privacy)).toBe(expected);
    // Everything after the effective-date line and the note is the same, but for the AI paragraph's version name.
    const body = (source: string) => source.slice(source.indexOf("        This policy explains how"));
    expect(body(privacy).length).toBeGreaterThan(1000);
    expect(body(read("client/src/pages/PrivacyOutmoded.tsx")).split(paragraphChange[0])).toHaveLength(2);
    expect(body(privacy)).toBe(body(read("client/src/pages/PrivacyOutmoded.tsx")).replace(paragraphChange[0], paragraphChange[1]));
    const TERMS_FROM = "We do not remove people from the footage or from frames taken from it; we blur faces only in the frames we send to World Labs to rebuild the work area.";
    const TERMS_TO = "We do not remove people from the footage or from frames taken from it, and we do not blur them. For a job started under an earlier version of our Privacy Policy, we still blur faces in the frames we send to World Labs to rebuild the work area.";
    const previousTerms = JSON.stringify(terms122Sections);
    expect(previousTerms.split(TERMS_FROM)).toHaveLength(2);
    expect(previousTerms.replace(TERMS_FROM, TERMS_TO)).toBe(JSON.stringify(terms17Sections));
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAncient.tsx"].version).toBe("2026-11-12.2");
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyOutmoded.tsx"].version).toBe("2026-11-13.1");
    // The pages before it are the pages of 2026-11-13 before this change, word for word in their sections and copy.
    const previousPrivacy = read("client/src/pages/PrivacyOutmoded.tsx");
    for (const [from] of privacyChanges) expect(previousPrivacy).toContain(from);
  });

  // Owner: the early trial dropped on 2026-11-14; permission to update the Privacy Policy and Terms given on 2026-11-19.
  // Terms and Privacy 2026-11-19.1 remove every statement that Blueprint runs, keeps or shares an early trial or its
  // result, and change nothing else in meaning. The one other change names the version that "an earlier version" meant
  // in the blurring sentence, so a job started under 2026-11-17.1 is not read as blurred. Both are frozen pages since
  // 2026-11-21.1; since 2026-11-25.2 2026-11-19.1 is at `TermsBygone.tsx` and `PrivacyPrior.tsx`, 2026-11-17.1 at
  // `TermsLapsed.tsx` and `PrivacyPast.tsx`; only the page shell differed when each was frozen, so their sections
  // compare as they did.
  it("the no-early-trial version removes only the early trial; the pages before it keep the 2026-11-17.1 text", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const SHARING_FROM = "the simulation we build from it, what counts as the job done, our first look at which robots fit, and the result of any early trial we run.";
    const SHARING_TO = "the simulation we build from it, what counts as the job done, and our first look at which robots fit.";
    const BLUR_FROM = "For a job started under an earlier version of this policy, we still blur faces";
    const BLUR_TO = "For a job started under a version of this policy published before November 17, 2026, we still blur faces";
    const privacyChanges: Array<[string, string, number]> = [
      [SHARING_FROM, SHARING_TO, 1],
      ["use the footage to draft the job brief, review the job, rebuild the work area as a simulated scene, and run our early trial.",
        "use the footage to draft the job brief, review the job, and rebuild the work area as a simulated scene.", 1],
      [BLUR_FROM, BLUR_TO, 2],
      ["draft the job brief, rebuild scenes, run our early trial, share each job", "draft the job brief, rebuild scenes, share each job", 1],
      ["The rebuilt scene, early trial results, the answers deployment companies gave", "The rebuilt scene, the answers deployment companies gave", 1],
    ];
    const shareParagraph: [string, string] = ["simulation, what counts as the job done, our first look and any early trial result, only so they can judge",
      "simulation, what counts as the job done and our first look, only so they can judge"];
    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const previousPrivacy = read("client/src/pages/PrivacyDefunct.tsx"), privacy = read("client/src/pages/PrivacyObsolete.tsx");
    let expected = shell(previousPrivacy);
    for (const [from, to, count] of privacyChanges) {
      expect(expected.split(from), from).toHaveLength(count + 1);
      expected = expected.split(from).join(to);
    }
    expect(shell(privacy)).toBe(expected);
    const body = (source: string) => source.slice(source.indexOf("        This policy explains how"));
    expect(body(privacy).length).toBeGreaterThan(1000);
    expect(body(previousPrivacy).split(shareParagraph[0])).toHaveLength(2);
    expect(body(privacy)).toBe(body(previousPrivacy).replace(shareParagraph[0], shareParagraph[1]));

    // The sharing sentence is a constant the sections use twice (sections 1 and 3); every other change is one sentence.
    const termsChanges: Array<[string, string, number]> = [
      [SHARING_FROM, SHARING_TO, 2],
      ["We rebuild the work area as a simulated scene and, where we can, run openly available robot software in that simulation ourselves as an early trial.",
        "We rebuild the work area as a simulated scene.", 1],
      ["A simulation or early trial result is a bounded estimate from a simulated scene.", "A simulation is a bounded estimate from a simulated scene.", 1],
      ["to draft the job brief, build the simulation and run our early trial.", "to draft the job brief and build the simulation.", 1],
      ["For a job started under an earlier version of our Privacy Policy, we still blur faces",
        "For a job started under a version of our Privacy Policy published before November 17, 2026, we still blur faces", 1],
      ["to review them, build the simulation, run our early trial, show you the results, and share your job",
        "to review them, build the simulation, show you the results, and share your job", 1],
      ["Submitting a job, building the simulation, our early trial and sharing your job with deployment companies cost the site nothing.",
        "Submitting a job, building the simulation and sharing your job with deployment companies cost the site nothing.", 1],
    ];
    let expectedTerms = JSON.stringify(terms17Sections);
    for (const [from, to, count] of termsChanges) {
      expect(expectedTerms.split(from), from).toHaveLength(count + 1);
      expectedTerms = expectedTerms.split(from).join(to);
    }
    expect(JSON.stringify(terms19Sections)).toBe(expectedTerms);
    // Nothing on the 2026-11-19.1 pages says Blueprint runs, keeps or shares an early trial.
    for (const text of [privacy, read("client/src/pages/TermsArchaic.tsx")]) expect(text).not.toMatch(/early trial|robot software/i);

    // Privacy 2026-11-23.1 moved the Privacy slots one place further down than the Terms slots; Terms 2026-11-23.3 moved
    // the Terms slots down too, so they sat level again; Terms 2026-11-23.4 moved the Terms slots one place further down
    // than the Privacy slots; 2026-11-25.2 moved both, so the Terms slots are still one place further down; Terms
    // 2026-12-01.2 moved the Terms slots once more, so they are two places further down.
    expect([ARCHAIC_TERMS_VERSION, OBSOLETE_PRIVACY_VERSION]).toEqual([NO_EARLY_TRIAL_VERSION, NO_EARLY_TRIAL_VERSION]);
    expect([ANTIQUATED_TERMS_VERSION, DEFUNCT_PRIVACY_VERSION]).toEqual(["2026-11-17.1", "2026-11-17.1"]);
    expect(legalEffectiveDate(ARCHAIC_TERMS_VERSION)).toBe("November 19, 2026");
    expect(legalEffectiveDate(OBSOLETE_PRIVACY_VERSION)).toBe("November 19, 2026");
  });

  // Owner, 2026-11-21: the launch-copy legal edits approved. Terms and Privacy 2026-11-21.1 correct both documents to what
  // the Service already does: the questions after an introduction (14, 45 and 90 days), the answer labels, "job" and
  // "job description", a company's reason a site reads, where a site withdraws, and when a job is shared; they drop the
  // refund and pre-beta balance clauses, filming visits, the phone line and voice assistant, restricted areas a site
  // marks, and the "review" and "evaluation" words. Every change is listed here; nothing else moves. The retention row
  // for site footage (g-003) and the money sentence (g-018) are held word for word. The previous pages keep the
  // 2026-11-19.1 text word for word: only the page shell differs, as for every previous page. Since 2026-11-23.2 the
  // 2026-11-21.1 pages are frozen too, at `TermsOlder.tsx` (`TermsFormer.tsx` since Terms 2026-11-23.3, `TermsPrior.tsx`
  // since Terms 2026-11-23.4, `TermsPast.tsx` since 2026-11-25.2) and `PrivacyOlder.tsx` (`PrivacyFormer.tsx` since
  // 2026-11-25.2), and compare the same way.
  it("the launch-copy version makes exactly the approved changes; the previous pages keep the 2026-11-19.1 text", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const SHARING_FROM = "Starting a job means we share it with robot deployment companies we've approved, so they can judge it without a visit.";
    const SHARING_TO = "Starting a job means that, once it has its video, we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it.";
    const WITHDRAW_FROM = "You can withdraw your job at any time. It then leaves every company's view at once";
    const WITHDRAW_TO = "You can withdraw your job at any time from its page. It then leaves every company's view at once";
    const OLDER_FROM = "A job started before 12 November 2026 is not shown to companies unless you accept the current statement on its page.";
    const OLDER_TO = "A job started before November 12, 2026 is shared with companies only after you agree to share it on the job's page.";
    const ALIAS_FROM = "A site sees your answer under an alias. It sees";
    const ALIAS_TO = "A site sees your answer and the reason you give, under an alias, with your company's name and contact details taken out. It sees";
    const termsChanges: Array<[string, string, number]> = [
      [SHARING_FROM, SHARING_TO, 2], [WITHDRAW_FROM, WITHDRAW_TO, 1], [OLDER_FROM, OLDER_TO, 1], [ALIAS_FROM, ALIAS_TO, 1],
      ["can correct the short job brief we draft from the video.", "can correct the job description we draft from the video.", 1],
      [" We rebuild the work area as a simulated scene. Deployment companies do not run their own software on a site's job in our simulation.",
        " Blueprint does not test any robot in the simulation. Once the simulation can be downloaded, a deployment company may test its own robot in it, using its own tools.", 1],
      ["A deployment company we approved can answer: interested, not a fit, would need something, tested it: can do, or tested it: cannot yet.",
        "An approved deployment company can answer Interested, Not a fit or Need more details. Once the simulation can be downloaded, it can also answer Tested it: can do or Tested it: cannot yet.", 1],
      ["A simulation is a bounded estimate from a simulated scene.", "A simulation is a bounded estimate.", 1],
      ["The deployment company remains responsible for installation and operation; the site and responsible delivery parties approve the safety plan. Blueprint may record agreed pilot outcomes under the parties' permissions.",
        "The deployment company is responsible for installation and operation, and the site and the others responsible for the work approve the safety plan. After an introduction, we ask both sides what happened, up to three times (14, 45 and 90 days later), and record their answers on the job.", 1],
      ["When you start a capture with footage, you confirm", "When you send a video, you confirm", 1],
      ["Task footage may show people, including hands or arms performing the task,", "Job footage may show people, including hands or arms doing the job,", 1],
      ["and with the robot deployment companies we approve, and obtain any permission the law",
        "and with the robot deployment companies we approve. Get any permission the law", 1],
      ["to draft the job brief and build the simulation.", "to draft the job description and build the simulation.", 1],
      ["to review them, build the simulation, show you the results, and share your job",
        "to make the job packet and the simulation, show you companies' responses, and share your job", 1],
      ["\"Submitting a job, building the simulation and sharing your job with deployment companies cost the site nothing. There is no Blueprint fee, invoice or payment step for the site.\"",
        "\"Free for sites.\"", 1],
      ["\"If a deployment company withdraws or changes its proposed scope before agreement, Blueprint helps review suitable alternatives. A replacement needs its own evidence and your approval. Blueprint charges no fee during the beta, so there is no fee to refund. To ask for a replacement, contact hello@tryblueprint.io with your job link.\"",
        "\"If a company you were introduced to drops out, you can ask for an introduction to another company that answered Interested or Tested it: can do.\"", 1],
      ["{\"title\":\"4. Earlier filming visits\",\"paragraphs\":[\"Blueprint no longer films jobs in person. Video from an earlier Blueprint filming visit is handled exactly like video a site uploads itself: the same license, privacy commitments and rights apply, and the job is shared only as section 3 describes.\"]},", "", 1],
      ...([[5, "For deployment companies"], [6, "Acceptable use"], [7, "Ownership"], [8, "Disclaimers"], [9, "Limitation of liability"],
        [10, "Indemnity"], [11, "Suspension and termination"], [12, "Changes to these Terms"], [13, "Governing law and general terms"]] as const)
        .map(([n, name]): [string, string, number] => [`"${n}. ${name}"`, `"${n - 1}. ${name}"`, 1]),
      ["and can answer each one: interested, not a fit, would need something, tested it: can do, or tested it: cannot yet.\"",
        "and can answer each one: Interested, Not a fit or Need more details. Once a job's simulation can be downloaded, it can also answer Tested it: can do or Tested it: cannot yet.\"", 1],
      ["\"Blueprint does not charge deployment companies today.\"", "\"Nothing is charged today.\"", 1],
      [",\"The beta has no paid private evaluations, balances, top-ups or checkout. Balances bought before the free beta, ledger records and historical results are preserved under their original sharing restrictions.\",\"You can ask for a refund of any unused balance bought before the free beta by writing to hello@tryblueprint.io from your account email. Existing refund and settlement terms continue to apply to those prior purchases.\"", "", 1],
      ["and the scenes, simulation assets and reports we create,", "and the simulations, their files and the reports we create,", 1],
      [" If we end the Service for a reason other than your breach, we refund any unused balance bought before the free beta. Sections 3 (license for completed work), 7, 8, 9, 10 and 13 survive termination.",
        " The license in section 3 for jobs you already sent, and sections 6, 7, 8, 9 and 12, survive termination.", 1],
      ["We will post the new version here with its effective date, and tell account holders about material changes by email before they take effect. Continuing to use the Service after that means you accept the updated Terms.",
        "We post each new version here with its effective date, and email account holders before a material change takes effect. A change that asks something new of you applies to you only once you agree to it.", 1],
      ["together with any order form or written agreement you sign with us,", "together with any written agreement you sign with us,", 1],
    ];
    let expectedTerms = JSON.stringify(terms19Sections);
    for (const [from, to, count] of termsChanges) {
      expect(expectedTerms.split(from), from).toHaveLength(count + 1);
      expectedTerms = expectedTerms.split(from).join(to);
    }
    expect(JSON.stringify(terms21Sections)).toBe(expectedTerms);
    const termsText = JSON.stringify(terms21Sections);
    // Held word for word (owner, 2026-11-21).
    expect(termsText).toContain("Blueprint charges no fee for and takes no percentage of any pilot or deployment.");
    // Section 11 (12 before) is the section that promises account holders an email before a material change.
    expect(terms21Sections.find(section => section.title === "11. Changes to these Terms")?.paragraphs?.[0])
      .toMatch(/email account holders before a material change takes effect/);

    const privacyChanges: Array<[string, string, number]> = [
      [SHARING_FROM, SHARING_TO, 1], [WITHDRAW_FROM, WITHDRAW_TO, 1], [OLDER_FROM, OLDER_TO, 1], [ALIAS_FROM, ALIAS_TO, 1],
      ["your answers to the job brief; account details; and messages you send us. If a site",
        "your answers to our questions about the job; account details; and messages you send us. After an introduction, we ask the site and the deployment company what happened, and keep their answers. If a site", 1],
      ["Blueprint takes no payments during the beta; Stripe holds the records of payments made before it.", "Nothing is charged today; Stripe holds the records of payments made before the free beta.", 1],
      ["and errors the site runs into.", "and errors the website runs into.", 1],
      ["use the footage to draft the job brief, review the job, and rebuild the work area as a simulated scene.",
        "use the footage to draft and check the job description and to build the simulation.", 1],
      ["To run the Service: to reply to you, set up your job or account, draft the job brief, rebuild scenes, share each job with the deployment companies we approve, make the introductions a site asks for, record physical-pilot outcomes only under the parties' agreed permissions, send the emails you need (such as a job update or a company's answer), keep the Service secure and prevent fraud, understand how the site is used so we can improve it, and meet our legal obligations.",
        "To run the Service: to reply to you; to set up your job or account; to draft the job description and build the simulation; to share each job with the deployment companies we approve; to make the introductions a site asks for and ask both sides afterwards what happened; to record a physical pilot's outcomes only under the parties' agreed permissions; to send the emails you need, such as a job update or a company's answer; to keep the Service secure and prevent fraud; to see how the website is used so we can improve it; and to meet our legal obligations.", 1],
      ["  // approves, only so they can judge the job. Name, address and contacts go only through an introduction the site asks for.",
        "  // approves, only so they can decide whether they can do the job. Name, address and contacts go only through an introduction\n  // the site asks for.", 1],
      ["Your recording is used inside Blueprint to draft the job brief, review the job and rebuild the work area. It is shared, without its sound, only with the robot deployment companies we approve, and only so they can judge the job.",
        "We and our listed providers use your recording to draft and check the job description and to build the simulation. It is shared, without its sound, only with the robot deployment companies we approve, and only so they can decide whether they can do the job.", 1],
      ["Used to tie a result to the right site, and to keep restricted areas you mark out of the scene.", "Used to tie the job to the right site.", 1],
      ["[\"Physical pilot records\", \"If the site and the deployment company agree to share pilot outcomes with Blueprint, those permissions set what operating records we receive, who may see them, and the permitted uses. A simulation result does not become a physical result without actual trial evidence.\"]",
        "[\"After an introduction\", \"We ask the site and the deployment company what happened, up to three times (14, 45 and 90 days after the introduction), and record their answers on the job. If the site and the company also agree to share a pilot's records with us, that agreement sets what we receive, who may see it and how it may be used.\"]", 1],
      [" Results and records from before the free beta keep their original sharing restrictions.", "", 1],
      ["the job brief, your footage, the areas you mark as restricted, the answers deployment companies gave and the introductions you asked for.",
        "the job description, your footage, the answers deployment companies gave, the introductions you asked for and what each side told us happened after.", 1],
      ["record: \"Scenes, evaluation results, pilot records and reports\"", "record: \"Simulations, company answers, introductions and reports\"", 1],
      ["The rebuilt scene, the answers deployment companies gave, introductions and reports. Physical pilot measurements are included",
        "The simulation, the answers deployment companies gave, introductions, what each side told us happened after, and reports. Physical pilot records are included", 1],
      ["[\"Twilio\", \"Calls to our phone line, including the caller's number and what they say or key in, and text messages that send a filming link to a phone number you give us\"],\n      [\"ElevenLabs\", \"Speaking our voice assistant's replies and, if you talk to the assistant, processing that conversation\"],",
        "[\"Twilio\", \"Text messages that send a filming link to a phone number you give us\"],", 1],
      ["\"Reading the job description and frames from a site capture to draft the job brief and prepare the simulated scene, drafting replies, and sorting incoming requests\"",
        "\"Reading what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, drafting replies, and sorting incoming requests\"", 1],
      ["together with the job description, to draft and check the job brief and to find what the simulated scene needs\"",
        "together with what the site wrote about the job, to draft and check the job description and to find what the simulation needs\"", 1],
      ["with its sound removed, to prepare the simulated scene\"", "with its sound removed, to prepare the simulation\"", 1],
      ["\"For jobs started and requests sent under the version of this policy effective November 13, 2026, or a later one, may read the job description and frames from a site capture to draft the job brief and prepare the simulated scene, draft replies, and sort incoming requests; for earlier jobs, drafting the job brief from capture frames only when a site explicitly chooses that option; and drafting and sorting internal work where we configure it\"",
        "\"May read what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, draft replies, and sort incoming requests, for jobs started and requests sent under the version of this policy effective November 13, 2026, or a later one. For earlier jobs: only drafting the job description from video frames, when the site chose that option. Also drafting and sorting internal work where we configure it\"", 1],
      ["\"Cloud GPU servers that rebuild scenes and run simulated evaluations\"", "\"Cloud GPU servers that build and check simulations\"", 1],
    ];
    const bodyChanges: Array<[string, string]> = [
      ["      <section>\n        <h2>Earlier filming visits</h2>\n        <p>Video from an earlier Blueprint filming visit is handled like uploaded video.</p>\n      </section>\n\n", ""],
      ["because the site does not work without them.", "because the website does not work without them."],
      ["works. Both are off until you allow them,\n          and neither is pre-selected. Google Analytics, PostHog and optional analytics events sent to our own servers\n          stay off until you allow the corresponding category. Session recording is disabled. Necessary service and\n          security requests still run. If your browser sends a Global Privacy Control signal, we keep both off unless you\n          turn them on yourself.",
        "works. Google Analytics, PostHog and\n          optional analytics events sent to our own servers stay off until you allow the corresponding category, and\n          neither category is pre-selected. We do not record sessions. If your browser sends a Global Privacy Control\n          signal, we keep both off unless you turn them on yourself."],
      ["They receive it as the job&rsquo;s\n          recipients, not as our providers: the site&rsquo;s description of the job, its video without its sound, the\n          simulation, what counts as the job done and our first look, only so they can judge\n          the job. A site&rsquo;s name, address and contact details go to a company only when the site asks for an introduction\n          to it, and the site then receives the company&rsquo;s name and contact details.",
        "They receive the site&rsquo;s\n          description of the job, its video without its sound, the simulation, what counts as the job done and our first\n          look, only to decide whether they can do the job. They are not our providers. A site&rsquo;s name, address and\n          contact details go to a company only when the site asks for an introduction to it, and the site then receives\n          the company&rsquo;s name and contact details."],
      ["          Frames from a site capture, together with the job description, are processed by AI model providers acting as\n          our sub-processors to draft the job brief. These are processed by OpenAI or, for jobs started and requests sent\n          under the version of this policy effective November 13, 2026, or a later one, by Anthropic, with Google Gemini\n          reviewing the footage; for an earlier job, Anthropic receives frames only when the site explicitly chose that option. We also\n          use the providers listed\n          above to rebuild scenes and sort incoming requests. We send each provider only what the step needs, footage\n          goes to them with its sound removed, the provider may not use it for its own purposes, and we do not give any\n          of them your footage as training data.",
        "          AI providers working for us read frames from a site&rsquo;s video, with what the site wrote about the job, to\n          draft the job description. That is OpenAI, or Anthropic for jobs started and requests sent under the version of\n          this policy effective November 13, 2026, or a later one, with Google Gemini checking the footage. For an earlier\n          job, Anthropic receives frames only if the site chose that option. We also use the providers listed above to\n          build simulations and sort incoming requests. Each provider gets only what its step needs and receives footage\n          without its sound. No provider may use it for its own purposes, and none receives your footage as training data."],
      ["          To request deletion of your account and personal data, open <a href=\"/settings?privacy=1\">account deletion in Settings</a>.\n          You can view your request reference and status there. Submitting the request starts our review; it does not mean\n          your account is already closed or every copy is erased. We review site and company records, provider copies,\n          backups and any required retention before confirming the outcome. You can also email us, including if you cannot sign in.",
        "          To delete your account and personal data, open <a href=\"/settings?privacy=1\">account deletion in Settings</a>, where\n          you can follow your request. Deletion is not immediate: we first check your jobs or company records, copies our\n          providers hold and backups, then confirm what we deleted and anything we must keep. If you have no account or\n          cannot sign in, email us."],
    ];
    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const previousPrivacy = read("client/src/pages/PrivacyObsolete.tsx"), privacy = read("client/src/pages/PrivacyOutdated.tsx");
    let expected = shell(previousPrivacy);
    for (const [from, to, count] of privacyChanges) {
      expect(expected.split(from), from).toHaveLength(count + 1);
      expected = expected.split(from).join(to);
    }
    expect(shell(privacy)).toBe(expected);
    const body = (source: string) => source.slice(source.indexOf("        This policy explains how"));
    expect(body(privacy).length).toBeGreaterThan(1000);
    let expectedBody = body(previousPrivacy);
    for (const [from, to] of bodyChanges) {
      expect(expectedBody.split(from), from).toHaveLength(2);
      expectedBody = expectedBody.replace(from, to);
    }
    expect(body(privacy)).toBe(expectedBody);
    // What left stays gone, on the 2026-11-21.1 pages and on both current pages. (The Privacy Policy keeps Stripe's
    // records of payments made before the free beta, refunds included: no decision moved that row.)
    for (const text of [privacy, read("client/src/pages/TermsOutmoded.tsx"), read("client/src/pages/Terms.tsx"), read("client/src/pages/Privacy.tsx")]) {
      expect(text).not.toMatch(/early trial|robot software|unused balance|filming visit|phone line|voice assistant|ElevenLabs|mark as restricted|you mark out|job brief|simulated evaluation|order form/i);
    }
    for (const file of ["client/src/pages/TermsOutmoded.tsx", "client/src/pages/Terms.tsx"]) expect(read(file)).not.toMatch(/refund/i);

    expect(OUTMODED_TERMS_VERSION).toBe(LAUNCH_COPY_VERSION);
    expect(OUTDATED_PRIVACY_VERSION).toBe(LAUNCH_COPY_VERSION);
    expect([ARCHAIC_TERMS_VERSION, OBSOLETE_PRIVACY_VERSION]).toEqual(["2026-11-19.1", "2026-11-19.1"]);
    expect(legalEffectiveDate(OUTMODED_TERMS_VERSION)).toBe("November 21, 2026");
    expect(legalEffectiveDate(OUTDATED_PRIVACY_VERSION)).toBe("November 21, 2026");
    // The pages that moved are kept byte for byte: their digests are the ones they had before each move.
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAntiquated.tsx"]).toEqual({ version: "2026-11-17.1",
      sha256: "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyDefunct.tsx"]).toEqual({ version: "2026-11-17.1",
      sha256: "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAncient.tsx"]).toEqual({ version: "2026-11-12.2",
      sha256: "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyOutmoded.tsx"]).toEqual({ version: "2026-11-13.1",
      sha256: "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsPrimeval.tsx"]).toEqual({ version: "2026-11-12.1",
      sha256: "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyArchaic.tsx"]).toEqual({ version: "2026-11-12.2",
      sha256: "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f" });
  });

  // Owner, 2026-11-23: "yes to the privacy wording". Privacy 2026-11-23.1 changes the Location row's second sentence and
  // nothing else; the Terms do not change. The previous Privacy page keeps the 2026-11-21.1 text word for word: only
  // the page shell differs, as for every previous page. The Privacy pages that moved are kept byte for byte. Since
  // 2026-11-23.2 the 2026-11-23.1 page was frozen at `PrivacyPrevious.tsx` and the 2026-11-21.1 page at `PrivacyOlder.tsx`;
  // since 2026-11-25.2 they are at `PrivacyOlder.tsx` and `PrivacyFormer.tsx`.
  it("Privacy 2026-11-23.1 changes only the Location sentence; the previous page keeps the 2026-11-21.1 text", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const FROM = "A deployment company sees the country of the job, not the address you typed.";
    const TO = "A deployment company sees the city, state and country of the job, not the address you typed.";
    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const body = (source: string) => source.slice(source.indexOf("        This policy explains how"));
    const previousPrivacy = read("client/src/pages/PrivacyOutdated.tsx"), privacy = read("client/src/pages/PrivacyRetired.tsx");
    expect(shell(previousPrivacy).split(FROM)).toHaveLength(2);
    expect(shell(privacy)).toBe(shell(previousPrivacy).replace(FROM, TO));
    expect(body(privacy).length).toBeGreaterThan(1000);
    expect(body(privacy)).toBe(body(previousPrivacy));
    expect(privacy).not.toContain(FROM);

    expect(RETIRED_PRIVACY_VERSION).toBe(CITY_STATE_PRIVACY_VERSION);
    expect(RETIRED_PRIVACY_VERSION).toBe("2026-11-23.1");
    expect(legalEffectiveDate(RETIRED_PRIVACY_VERSION)).toBe("November 23, 2026");
    // The Terms in force beside it were 2026-11-21.1, and the Privacy Policy it replaced was 2026-11-21.1.
    expect([OUTMODED_TERMS_VERSION, OUTDATED_PRIVACY_VERSION]).toEqual([LAUNCH_COPY_VERSION, LAUNCH_COPY_VERSION]);
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyObsolete.tsx"]).toEqual({ version: "2026-11-19.1",
      sha256: "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyDefunct.tsx"]).toEqual({ version: "2026-11-17.1",
      sha256: "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyOutmoded.tsx"]).toEqual({ version: "2026-11-13.1",
      sha256: "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyArchaic.tsx"]).toEqual({ version: "2026-11-12.2",
      sha256: "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f" });
  });

  // Owner, 2026-11-23: "yes, update both". Terms and Privacy 2026-11-23.2 say what a site sees of an answer given under
  // the answer line `company-response-2026-11-23`: a company applies (the answer labelled Apply), the site sees its name
  // and website with each answer and accepts the companies it wants to meet; an answer given before November 23, 2026
  // stays under an alias. Every change is listed here; nothing else moves. The previous pages keep the Terms 2026-11-21.1
  // and Privacy 2026-11-23.1 text word for word: only the page shell differs, as for every previous page. Every page that
  // moved is kept byte for byte. Since Terms 2026-11-23.3 the 2026-11-23.2 Terms page is frozen at `TermsOlder.tsx` and
  // the 2026-11-21.1 page is at `TermsFormer.tsx`; since Terms 2026-11-23.4 they were at `TermsFormer.tsx` and
  // `TermsPrior.tsx`; since 2026-11-25.2 they are at `TermsPrior.tsx` and `TermsPast.tsx`, and the 2026-11-23.2 Privacy
  // page is frozen at `PrivacyPrevious.tsx` with the 2026-11-23.1 page at `PrivacyOlder.tsx`; they compare as they did.
  it("the application version makes exactly the approved changes; the previous pages keep the text in force before it", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const ALIAS = "A site sees your answer and the reason you give, under an alias, with your company's name and contact details taken out. It sees your company's name and your contact details only when it asks for an introduction after you answered Interested or Tested it: can do.";
    const APPLICATION = "A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only when it accepts your application, after you applied or answered Tested it: can do. Answers you gave before November 23, 2026 stay under an alias.";
    const termsChanges: Array<[string, string, number]> = [
      [ALIAS, APPLICATION, 1],
      ["An approved deployment company can answer Interested, Not a fit or Need more details.",
        "An approved deployment company can answer Apply, Not a fit or Need more details.", 1],
      ["and can answer each one: Interested, Not a fit or Need more details.", "and can answer each one: Apply, Not a fit or Need more details.", 1],
      ["A deployment company's answer reaches you under an alias. When you ask for an introduction to a company that answered Interested or Tested it: can do, we give it",
        "A deployment company's answer reaches you with its name and website, with its contact details taken out. An answer given before November 23, 2026 reaches you under an alias. When you accept a company that applied or answered Tested it: can do, we give it", 1],
      ["If a company you were introduced to drops out, you can ask for an introduction to another company that answered Interested or Tested it: can do.",
        "If a company you were introduced to drops out, you can accept another company that applied or answered Tested it: can do.", 1],
    ];
    let expectedTerms = JSON.stringify(terms21Sections);
    for (const [from, to, count] of termsChanges) {
      expect(expectedTerms.split(from), from).toHaveLength(count + 1);
      expectedTerms = expectedTerms.split(from).join(to);
    }
    expect(JSON.stringify(terms232Sections)).toBe(expectedTerms);
    const termsText = JSON.stringify(terms232Sections);
    // Held word for word: the money sentence, the sharing promises, and the email promised before a material change.
    expect(termsText).toContain("Blueprint charges no fee for and takes no percentage of any pilot or deployment.");
    expect(termsText).toContain("We do not share your name, your street address or your contact details with a deployment company unless you ask for an introduction to it.");
    expect(terms232Sections.find(section => section.title === "11. Changes to these Terms")?.paragraphs?.[0])
      .toMatch(/email account holders before a material change takes effect/);

    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const body = (source: string) => source.slice(source.indexOf("        This policy explains how"));
    const privacyChanges: Array<[string, string]> = [
      [`const COMPANY_ALIAS_SENTENCE = "${ALIAS}";`, `const COMPANY_APPLICATION_SENTENCE = "${APPLICATION}";`],
      ["${COMPANY_ALIAS_SENTENCE} When a site asks for an introduction, we give you the site's name, address and contact details.",
        "${COMPANY_APPLICATION_SENTENCE} When a site accepts your application, we give you the site's name, address and contact details."],
    ];
    const previousPrivacy = read("client/src/pages/PrivacyRetired.tsx"), privacy = read("client/src/pages/PrivacyExpired.tsx");
    let expected = shell(previousPrivacy);
    for (const [from, to] of privacyChanges) {
      expect(expected.split(from), from).toHaveLength(2);
      expected = expected.replace(from, to);
    }
    expect(shell(privacy)).toBe(expected);
    expect(body(privacy).length).toBeGreaterThan(1000);
    // "Who we share it with": a site sees a company's name and website with its answer, and its contact details on Accept.
    const sharingFrom = `look, only to decide whether they can do the job. They are not our providers. A site&rsquo;s name, address and
          contact details go to a company only when the site asks for an introduction to it, and the site then receives
          the company&rsquo;s name and contact details.`;
    const sharingTo = `look, only to decide whether they can do the job. They are not our providers. A site sees a company&rsquo;s name
          and website with each answer the company gives (an answer given before November 23, 2026 stays under an
          alias). A site&rsquo;s name, address and contact details go to a company only when the site accepts it, and the
          site then receives the company&rsquo;s contact details.`;
    expect(body(previousPrivacy).split(sharingFrom)).toHaveLength(2);
    expect(body(privacy)).toBe(body(previousPrivacy).replace(sharingFrom, sharingTo));
    // Neither 2026-11-23.2 page names the old answer or the old button, and both keep the alias only for earlier answers
    // (the Terms page frozen since Terms 2026-11-23.3, at `TermsPrior.tsx` since 2026-11-25.2; the Privacy page frozen
    // since 2026-11-25.2); nor does either current page.
    for (const text of [read("client/src/pages/TermsDefunct.tsx"), privacy]) {
      expect(text).not.toMatch(/Interested|Introduce us|COMPANY_ALIAS_SENTENCE/);
      expect(text).toContain(APPLICATION);
    }
    for (const file of ["client/src/pages/Terms.tsx", "client/src/pages/Privacy.tsx"])
      expect(read(file)).not.toMatch(/Interested|Introduce us|COMPANY_ALIAS_SENTENCE/);

    // Since 2026-11-25.2 the 2026-11-23.2 Terms are the former Terms and the 2026-11-23.2 Privacy Policy the previous one.
    expect([DEFUNCT_TERMS_VERSION, EXPIRED_PRIVACY_VERSION]).toEqual([COMPANY_APPLICATION_VERSION, COMPANY_APPLICATION_VERSION]);
    expect(COMPANY_APPLICATION_VERSION).toBe("2026-11-23.2");
    expect(legalEffectiveDate(DEFUNCT_TERMS_VERSION)).toBe("November 23, 2026");
    expect([OUTMODED_TERMS_VERSION, RETIRED_PRIVACY_VERSION]).toEqual([LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION]);
    // The pages that moved are kept byte for byte: their digests are the ones they had before the move.
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsArchaic.tsx"]).toEqual({ version: "2026-11-19.1",
      sha256: "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAntiquated.tsx"]).toEqual({ version: "2026-11-17.1",
      sha256: "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAncient.tsx"]).toEqual({ version: "2026-11-12.2",
      sha256: "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsPrimeval.tsx"]).toEqual({ version: "2026-11-12.1",
      sha256: "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyOutdated.tsx"]).toEqual({ version: "2026-11-21.1",
      sha256: "ffda6e2de60e1a97f79321a688482a477bc4c01ff2c3c0923698b350e7917e93" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyObsolete.tsx"]).toEqual({ version: "2026-11-19.1",
      sha256: "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyDefunct.tsx"]).toEqual({ version: "2026-11-17.1",
      sha256: "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyOutmoded.tsx"]).toEqual({ version: "2026-11-13.1",
      sha256: "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyArchaic.tsx"]).toEqual({ version: "2026-11-12.2",
      sha256: "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f" });
  });

  // Owner, 2026-11-23: "yes build it this way". A deployment company may give, with its answer, how it charges and an
  // optional estimate range in US dollars; the site sees it on its job page as an estimate before a site visit, not a
  // quote. Terms 2026-11-23.3 add exactly two sentences, one in the section for sites beside how a company's answer
  // reaches the site and one in the section for deployment companies beside what a site sees of an answer, and change
  // nothing else. The Privacy Policy does not change: it keeps 2026-11-23.2, and no Privacy page moves. The previous
  // Terms page keeps the 2026-11-23.2 text word for word, and every Terms page that moved is kept byte for byte. Since
  // Terms 2026-11-23.4 the 2026-11-23.3 Terms page was frozen at `TermsOlder.tsx` and the 2026-11-23.2 page at
  // `TermsFormer.tsx`; since 2026-11-25.2 they are at `TermsFormer.tsx` and `TermsPrior.tsx`; their sections compare as they
  // did. Since 2026-11-25.2 the Privacy pages are one slot further down too, the 2026-11-23.2 page frozen at
  // `PrivacyPrevious.tsx`.
  it("Terms 2026-11-23.3 add only the two estimate sentences; the Privacy Policy and its pages do not change", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const APPLICATION = "A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only when it accepts your application, after you applied or answered Tested it: can do. Answers you gave before November 23, 2026 stay under an alias.";
    const SITE_ESTIMATE = "An estimate a deployment company gives with its answer is its own, given before a site visit. It is not a quote, and Blueprint does not check or guarantee it.";
    const COMPANY_ESTIMATE = "If you give an estimate with your answer, the site sees it as an estimate before a site visit, not a quote.";
    const REACHES = "An answer given before November 23, 2026 reaches you under an alias.";
    const termsChanges: Array<[string, string, number]> = [
      [`${REACHES} When you accept`, `${REACHES} ${SITE_ESTIMATE} When you accept`, 1],
      [`${APPLICATION}"`, `${APPLICATION} ${COMPANY_ESTIMATE}"`, 1],
    ];
    let expectedTerms = JSON.stringify(terms232Sections);
    for (const [from, to, count] of termsChanges) {
      expect(expectedTerms.split(from), from).toHaveLength(count + 1);
      expectedTerms = expectedTerms.split(from).join(to);
    }
    expect(JSON.stringify(terms233Sections)).toBe(expectedTerms);
    // Each sentence sits in its own section: the site's sentence in section 3, the company's in section 4.
    const items = (number: string) => terms233Sections.find(section => section.title.startsWith(number))?.items ?? [];
    expect(items("3.").filter(item => item.includes(SITE_ESTIMATE))).toHaveLength(1);
    expect(items("4.")).toContain(`${APPLICATION} ${COMPANY_ESTIMATE}`);
    const termsText = JSON.stringify(terms233Sections);
    expect(termsText.split("estimate").length - 1).toBe(4);
    // No figure, currency or price of Blueprint's own comes with them, and what was held word for word still is.
    for (const sentence of [SITE_ESTIMATE, COMPANY_ESTIMATE]) expect(sentence).not.toMatch(/[$€£¥]|\d|USD|dollar|fee|price/i);
    expect(termsText).toContain("Blueprint charges no fee for and takes no percentage of any pilot or deployment.");
    expect(termsText).toContain("We do not share your name, your street address or your contact details with a deployment company unless you ask for an introduction to it.");
    expect(terms233Sections.find(section => section.title === "11. Changes to these Terms")?.paragraphs?.[0])
      .toMatch(/email account holders before a material change takes effect/);
    // The 2026-11-23.2 Terms page, now the older one, says nothing of an estimate.
    expect(JSON.stringify(terms232Sections)).not.toMatch(/before a site visit|not a quote/);

    // Since 2026-11-25.2 the 2026-11-23.3 Terms are the older Terms, beside the 2026-11-23.2 Privacy Policy, now previous.
    expect([OBSOLETE_TERMS_VERSION, EXPIRED_PRIVACY_VERSION]).toEqual([COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION]);
    expect(COMPANY_ESTIMATE_TERMS_VERSION).toBe("2026-11-23.3");
    expect(legalEffectiveDate(OBSOLETE_TERMS_VERSION)).toBe("November 23, 2026");
    expect([DEFUNCT_TERMS_VERSION, RETIRED_PRIVACY_VERSION]).toEqual([COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION]);
    // No Privacy slot moved with Terms 2026-11-23.3; since 2026-11-25.2 each Privacy page is one slot down, the same bytes,
    // and the 2026-11-23.2 page is frozen at `PrivacyPrevious.tsx`.
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyExpired.tsx"]).toEqual({ version: "2026-11-23.2",
      sha256: "e07d8b3459933c9914f35b03d8bd95c8177296227a50c3038fe5d837ebaac4b9" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyRetired.tsx"]).toEqual({ version: "2026-11-23.1",
      sha256: "8ee31f21a7e98349814556e889de7f610114df60b3c06cbffa128cc274b784b4" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyOutdated.tsx"]).toEqual({ version: "2026-11-21.1",
      sha256: "ffda6e2de60e1a97f79321a688482a477bc4c01ff2c3c0923698b350e7917e93" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyObsolete.tsx"]).toEqual({ version: "2026-11-19.1",
      sha256: "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyDefunct.tsx"]).toEqual({ version: "2026-11-17.1",
      sha256: "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyOutmoded.tsx"]).toEqual({ version: "2026-11-13.1",
      sha256: "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyArchaic.tsx"]).toEqual({ version: "2026-11-12.2",
      sha256: "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f" });
    // The Terms pages that moved are kept byte for byte: their digests are the ones they had before the move.
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsDefunct.tsx"]).toEqual({ version: "2026-11-23.2",
      sha256: "546909384564aa1bc1a0aee7a56abc63fa347f1a7fc2ed00b2e7e7cd0a870b4b" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsOutmoded.tsx"]).toEqual({ version: "2026-11-21.1",
      sha256: "c34a330db07e8bebb525d5459a3eb86fb01b49e90a0af65b64e4f5b403bfe4dd" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsArchaic.tsx"]).toEqual({ version: "2026-11-19.1",
      sha256: "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAntiquated.tsx"]).toEqual({ version: "2026-11-17.1",
      sha256: "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAncient.tsx"]).toEqual({ version: "2026-11-12.2",
      sha256: "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsPrimeval.tsx"]).toEqual({ version: "2026-11-12.1",
      sha256: "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27" });
  });

  // Owner, 2026-11-23: approved adding exactly one sentence. The Pipeline is starting to put 3D models from public
  // libraries (Google Scanned Objects, NVIDIA SimReady) into the simulation a deployment company downloads; those models
  // are under CC BY 4.0, which forbids adding terms that restrict a recipient's use, and Blueprint does not own them.
  // Terms 2026-11-23.4 add that sentence in section 6 (Ownership), right after what Blueprint owns and in the same
  // paragraph, so it covers everyone and the section for deployment companies, and change nothing else. It only loosens,
  // so nobody is asked to agree again. The Privacy Policy does not change: it keeps 2026-11-23.2, and no Privacy page
  // moves. The previous Terms page keeps the 2026-11-23.3 text word for word, and every Terms page that moved is kept
  // byte for byte. Since 2026-11-25.2 the 2026-11-23.4 Terms page is frozen at `TermsOlder.tsx` and the 2026-11-23.3
  // page is at `TermsFormer.tsx`; their sections compare as they did.
  it("Terms 2026-11-23.4 add only the library-model sentence, after what Blueprint owns; the Privacy Policy and its pages do not change", () => {
    const LIBRARY = "A model in a simulation that comes from a public library stays under that library's license, named in the simulation's README: Blueprint does not own it, and these Terms do not restrict it.";
    const OWNS = "Blueprint owns the Service, our software, and the simulations, their files and the reports we create, subject to the rights these Terms give you, including a site's right to withdraw its job.";
    expect(LIBRARY_MODEL_SENTENCE_BLUEPRINT).toBe(LIBRARY);
    const from = `${OWNS} If you send us feedback`;
    const expectedTerms = JSON.stringify(terms233Sections);
    expect(expectedTerms.split(from)).toHaveLength(2);
    expect(JSON.stringify(terms234Sections)).toBe(expectedTerms.replace(from, `${OWNS} ${LIBRARY} If you send us feedback`));
    // It sits in section 6, in the one ownership paragraph, right after the ownership sentence.
    expect(terms234Sections.find(section => section.title === "6. Ownership")?.paragraphs).toEqual([
      `You keep ownership of the content you give us. ${OWNS} ${LIBRARY} If you send us feedback, we may use it without obligation to you.`]);
    const termsText = JSON.stringify(terms234Sections);
    expect(termsText.split("public library").length - 1).toBe(1);
    // No figure, currency or price comes with it, and what was held word for word still is, the use restrictions included.
    expect(LIBRARY).not.toMatch(/[$€£¥]|\d|USD|dollar|fee|price/i);
    expect(termsText).toContain("Blueprint charges no fee for and takes no percentage of any pilot or deployment.");
    expect(termsText).toContain("We do not share your name, your street address or your contact details with a deployment company unless you ask for an introduction to it.");
    expect(termsText).toContain("A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it.");
    expect(termsText).toContain("You may use a job only to decide whether you can do it. You may not pass it on, use it to train software, or keep it after we ask you to delete it.");
    expect(terms234Sections.find(section => section.title === "11. Changes to these Terms")?.paragraphs?.[0])
      .toMatch(/email account holders before a material change takes effect/);
    // The 2026-11-23.3 Terms page, now the older one, says nothing of a public library.
    expect(JSON.stringify(terms233Sections)).not.toMatch(/public library/);

    // Since 2026-11-25.2 the 2026-11-23.4 Terms are the previous Terms, beside the 2026-11-23.2 Privacy Policy, now previous.
    expect([OUTDATED_TERMS_VERSION, EXPIRED_PRIVACY_VERSION]).toEqual([LIBRARY_MODEL_TERMS_VERSION, COMPANY_APPLICATION_VERSION]);
    expect(LIBRARY_MODEL_TERMS_VERSION).toBe("2026-11-23.4");
    expect(legalEffectiveDate(OUTDATED_TERMS_VERSION)).toBe("November 23, 2026");
    expect([OBSOLETE_TERMS_VERSION, RETIRED_PRIVACY_VERSION]).toEqual([COMPANY_ESTIMATE_TERMS_VERSION, CITY_STATE_PRIVACY_VERSION]);
    // No Privacy slot moved with Terms 2026-11-23.4; since 2026-11-25.2 each Privacy page is one slot down, the same bytes,
    // and the 2026-11-23.2 page is frozen at `PrivacyPrevious.tsx`.
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyExpired.tsx"]).toEqual({ version: "2026-11-23.2",
      sha256: "e07d8b3459933c9914f35b03d8bd95c8177296227a50c3038fe5d837ebaac4b9" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyRetired.tsx"]).toEqual({ version: "2026-11-23.1",
      sha256: "8ee31f21a7e98349814556e889de7f610114df60b3c06cbffa128cc274b784b4" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyOutdated.tsx"]).toEqual({ version: "2026-11-21.1",
      sha256: "ffda6e2de60e1a97f79321a688482a477bc4c01ff2c3c0923698b350e7917e93" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyObsolete.tsx"]).toEqual({ version: "2026-11-19.1",
      sha256: "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyDefunct.tsx"]).toEqual({ version: "2026-11-17.1",
      sha256: "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyOutmoded.tsx"]).toEqual({ version: "2026-11-13.1",
      sha256: "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyArchaic.tsx"]).toEqual({ version: "2026-11-12.2",
      sha256: "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyEarlier.tsx"]).toEqual({ version: "2026-11-02.1",
      sha256: "cad7fcac5cc1ec468ab74471a13a5e61a208b697deafd97b4039f01ab38eab3c" });
    // The Terms pages that moved are kept byte for byte: their digests are the ones they had before the move.
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsDefunct.tsx"]).toEqual({ version: "2026-11-23.2",
      sha256: "546909384564aa1bc1a0aee7a56abc63fa347f1a7fc2ed00b2e7e7cd0a870b4b" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsOutmoded.tsx"]).toEqual({ version: "2026-11-21.1",
      sha256: "c34a330db07e8bebb525d5459a3eb86fb01b49e90a0af65b64e4f5b403bfe4dd" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsArchaic.tsx"]).toEqual({ version: "2026-11-19.1",
      sha256: "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAntiquated.tsx"]).toEqual({ version: "2026-11-17.1",
      sha256: "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAncient.tsx"]).toEqual({ version: "2026-11-12.2",
      sha256: "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsPrimeval.tsx"]).toEqual({ version: "2026-11-12.1",
      sha256: "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27" });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsEarlier.tsx"]).toEqual({ version: "2026-11-02.1",
      sha256: "37a4885464a275f5236ed3dd0edee9b148bbeea9bdc80b6ab7f7b9a4dfb8d7bb" });
  });

  // Owner, 2026-11-25: "approve terms". Our first look stays with the site: it leaves what a site's job shares with
  // deployment companies (the sharing sentence on both pages, and the Privacy Policy's "Who we share it with"), while the
  // job packet the site gets still holds it. A company answers Apply, Not a fit or Need more details: the Terms no longer
  // offer the two tested answers, a site accepts "a company that applied", and the company's sentence keeps a stored
  // "Tested it: can do" in a short clause, since it says when, and only when, a company's contact details go and a stored
  // one can still be accepted (`INTRODUCIBLE_RESPONSE_STATES`). Every change is listed here; nothing else moves. The
  // previous pages keep the Terms 2026-11-23.4 and Privacy 2026-11-23.2 text word for word, and every page that moved is
  // kept byte for byte.
  it("2026-11-25.2 makes exactly the approved changes; the previous pages keep the text in force before it", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const SHARING_FROM = "the simulation we build from it, what counts as the job done, and our first look at which robots fit.";
    const SHARING_TO = "the simulation we build from it, and what counts as the job done.";
    const APPLIED_FROM = "after you applied or answered Tested it: can do. Answers you gave before November 23, 2026 stay under an alias.";
    const APPLIED_TO = "after you applied (or answered Tested it: can do, an answer we no longer offer). Answers you gave before November 23, 2026 stay under an alias.";
    const termsChanges: Array<[string, string, number]> = [
      // The sharing sentence is a constant the sections use twice (sections 1 and 3).
      [SHARING_FROM, SHARING_TO, 2],
      [" Once the simulation can be downloaded, it can also answer Tested it: can do or Tested it: cannot yet.", "", 1],
      [" Once a job's simulation can be downloaded, it can also answer Tested it: can do or Tested it: cannot yet.", "", 1],
      ["When you accept a company that applied or answered Tested it: can do, we give it", "When you accept a company that applied, we give it", 1],
      ["you can accept another company that applied or answered Tested it: can do.", "you can accept another company that applied.", 1],
      [APPLIED_FROM, APPLIED_TO, 1],
    ];
    let expectedTerms = JSON.stringify(terms234Sections);
    for (const [from, to, count] of termsChanges) {
      expect(expectedTerms.split(from), from).toHaveLength(count + 1);
      expectedTerms = expectedTerms.split(from).join(to);
    }
    expect(JSON.stringify(terms252Sections)).toBe(expectedTerms);
    const termsText = JSON.stringify(terms252Sections);
    // The job packet still holds the first look: the site still gets it. No company is said to receive it.
    expect(termsText.split("our first look at which kinds of robot most likely fit").length - 1).toBe(1);
    expect(termsText).not.toMatch(/first look at which robots fit/);
    // No tested answer is offered; the one clause names a stored "Tested it: can do", in the company's section only.
    expect(termsText).not.toMatch(/cannot yet|can also answer/);
    expect(termsText.split("Tested it").length - 1).toBe(1);
    expect(terms252Sections.find(section => section.title === "4. For deployment companies")?.items?.[1]).toContain(APPLIED_TO);
    // Held word for word: the money sentence, the contact promise, the use restrictions, the library-model sentence and
    // the email promised before a material change.
    expect(termsText).toContain("Blueprint charges no fee for and takes no percentage of any pilot or deployment.");
    expect(termsText).toContain("We do not share your name, your street address or your contact details with a deployment company unless you ask for an introduction to it.");
    expect(termsText).toContain("A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it.");
    expect(termsText.split(LIBRARY_MODEL_SENTENCE_BLUEPRINT).length - 1).toBe(1);
    expect(terms252Sections.find(section => section.title === "11. Changes to these Terms")?.paragraphs?.[0])
      .toMatch(/email account holders before a material change takes effect/);
    // The 2026-11-23.4 Terms page, now the previous one, still says what it said.
    expect(JSON.stringify(terms234Sections)).toContain(SHARING_FROM);

    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const body = (source: string) => source.slice(source.indexOf("        This policy explains how"));
    const previousPrivacy = read("client/src/pages/PrivacyExpired.tsx"), privacy = read("client/src/pages/PrivacyLapsed.tsx");
    let expected = shell(previousPrivacy);
    for (const [from, to] of [[SHARING_FROM, SHARING_TO], [APPLIED_FROM, APPLIED_TO]]) {
      expect(expected.split(from), from).toHaveLength(2);
      expected = expected.replace(from, to);
    }
    expect(shell(privacy)).toBe(expected);
    expect(body(privacy).length).toBeGreaterThan(1000);
    // "Who we share it with": what companies receive no longer names our first look.
    const sharingFrom = `description of the job, its video without its sound, the simulation, what counts as the job done and our first
          look, only to decide whether they can do the job. They are not our providers. A site sees a company&rsquo;s name`;
    const sharingTo = `description of the job, its video without its sound, the simulation and what counts as the job done, only to
          decide whether they can do the job. They are not our providers. A site sees a company&rsquo;s name`;
    expect(body(previousPrivacy).split(sharingFrom)).toHaveLength(2);
    expect(body(privacy)).toBe(body(previousPrivacy).replace(sharingFrom, sharingTo));
    expect(privacy).not.toMatch(/first look/i);

    expect([RETIRED_TERMS_VERSION, LAPSED_PRIVACY_VERSION]).toEqual([NO_TESTED_ANSWER_VERSION, NO_TESTED_ANSWER_VERSION]);
    // Not 2026-11-25.1: that id is the version published ahead and replaced before it took effect.
    expect(NO_TESTED_ANSWER_VERSION).toBe("2026-11-25.2");
    expect(NO_TESTED_ANSWER_VERSION).not.toBe(ANNOUNCED_SUPERSEDED_VERSION);
    expect(legalEffectiveDate(RETIRED_TERMS_VERSION)).toBe("November 25, 2026");
    expect(legalEffectiveDate(LAPSED_PRIVACY_VERSION)).toBe("November 25, 2026");
    expect([OUTDATED_TERMS_VERSION, EXPIRED_PRIVACY_VERSION]).toEqual([LIBRARY_MODEL_TERMS_VERSION, COMPANY_APPLICATION_VERSION]);
    // Every page that moved is kept byte for byte: its digest is the one it had before the move.
    const kept: Array<[string, string, string]> = [
      ["TermsObsolete.tsx", "2026-11-23.3", "a95e0acdbc1904fa35ccf991a432a3202e854a374050d183fb1ba7f43628c1d1"],
      ["TermsDefunct.tsx", "2026-11-23.2", "546909384564aa1bc1a0aee7a56abc63fa347f1a7fc2ed00b2e7e7cd0a870b4b"],
      ["TermsOutmoded.tsx", "2026-11-21.1", "c34a330db07e8bebb525d5459a3eb86fb01b49e90a0af65b64e4f5b403bfe4dd"],
      ["TermsArchaic.tsx", "2026-11-19.1", "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771"],
      ["TermsAntiquated.tsx", "2026-11-17.1", "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9"],
      ["TermsAncient.tsx", "2026-11-12.2", "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231"],
      ["TermsPrimeval.tsx", "2026-11-12.1", "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27"],
      ["TermsEarlier.tsx", "2026-11-02.1", "37a4885464a275f5236ed3dd0edee9b148bbeea9bdc80b6ab7f7b9a4dfb8d7bb"],
      ["PrivacyRetired.tsx", "2026-11-23.1", "8ee31f21a7e98349814556e889de7f610114df60b3c06cbffa128cc274b784b4"],
      ["PrivacyOutdated.tsx", "2026-11-21.1", "ffda6e2de60e1a97f79321a688482a477bc4c01ff2c3c0923698b350e7917e93"],
      ["PrivacyObsolete.tsx", "2026-11-19.1", "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf"],
      ["PrivacyDefunct.tsx", "2026-11-17.1", "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229"],
      ["PrivacyOutmoded.tsx", "2026-11-13.1", "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099"],
      ["PrivacyArchaic.tsx", "2026-11-12.2", "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f"],
      ["PrivacyEarlier.tsx", "2026-11-02.1", "cad7fcac5cc1ec468ab74471a13a5e61a208b697deafd97b4039f01ab38eab3c"],
    ];
    for (const [file, version, sha256] of kept)
      expect(LEGAL_PAGE_DIGESTS[`client/src/pages/${file}` as keyof typeof LEGAL_PAGE_DIGESTS], file).toEqual({ version, sha256 });
  });

  // Owner, 2026-11-29: "update the terms and privacy to match what's live". A DRAFT for the owner to read before it is
  // published. Terms and Privacy 2026-11-29.1 say what is live: a job is posted from its description and a video is
  // optional; what a job with no video shares and when; a company can ask for a video or a simulation; deployment offers
  // and the introduction the second press makes; what an introduction gives the company, as `siteDetailsOf` gives it;
  // company pages; a company told of a site's other listed jobs; the automated steps on people's words. Every change is
  // listed here; nothing else moves, the clauses that allocate risk or rights and the money sentence included. The
  // previous pages keep the 2026-11-25.2 text word for word, and every page that moved is kept byte for byte.
  it("2026-11-29.1 makes exactly the listed changes; the previous pages keep the 2026-11-25.2 text", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const termsChanges: Array<[string, string, number]> = [
      ["Starting a job means that, once it has its video, we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job, your video without its sound, the simulation we build from it, and what counts as the job done.",
        "Posting a job means that we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job after an automated check that is designed to take names, addresses and contact details out of it, your answers to our questions, the kind of job and the city and state it is in. If you add a video, we share it without its sound, and any simulation we build from it. If you tell us what counts as the job done, we share that too.", 2],
      ["Blueprint helps a site find a deployment company for one of its recurring jobs. A site gives an email and a video of the job, and can correct the job description we draft from the video. From the video we make a job packet: the site's description of the job, the video without its sound, our first look at which kinds of robot most likely fit, a simulation of the site with the job's object in it, and what counts as the job done. Blueprint does not test any robot in the simulation. Once the simulation can be downloaded, a deployment company may test its own robot in it, using its own tools.",
        "Blueprint helps a site find a deployment company for one of its recurring jobs. A site posts a job by describing it: a sentence about the job, the place, an email and answers to a few questions. A video is optional: the site can add one at any time, and can change its description. From what the site gives us we make a job packet: the site's description of the job and its answers, its video without its sound if it adds one, our first look at which kinds of robot most likely fit, a simulation of the site with the job's object in it when one is built, and what counts as the job done if the site tells us. A deployment company can ask for a simulation on a job that has a video. Blueprint does not test any robot in the simulation. Once the simulation can be downloaded, a deployment company may test its own robot in it, using its own tools.", 1],
      ["The site sees each answer.\"",
        "The site sees each answer. On a job with no video, a company can ask for one: the first time a company asks, we email the site once, without naming the company.\",\"An approved deployment company can publish one standing deployment offer: the kinds of job it takes, its limits and its own terms. A site whose job fits the offer on paper, from what the site told us and what the company says it takes, sees it on its job's page and can ask for it. A company can also send its offer to a job that fits. When the site asks and the company confirms, or the company sends its offer and the site accepts it, the second press makes the introduction.\"", 1],
      ["Posting a job means that we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job after an automated check that is designed to take names, addresses and contact details out of it, your answers to our questions, the kind of job and the city and state it is in. If you add a video, we share it without its sound, and any simulation we build from it. If you tell us what counts as the job done, we share that too.\",\"We do not share your name",
        "Posting a job means that we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job after an automated check that is designed to take names, addresses and contact details out of it, your answers to our questions, the kind of job and the city and state it is in. If you add a video, we share it without its sound, and any simulation we build from it. If you tell us what counts as the job done, we share that too.\",\"We share a job with no video only for a site in the United States, once you have agreed to share it and we know the job is yours: you are signed in with a verified email, or you opened the job from the link we emailed you. If your description holds a contact detail or a street address, we hold the job back and ask you to reword it. A job you started without a video under an earlier agreement is shared without a video only after you agree to the current one on the job's page.\",\"We do not share your name", 1],
      ["When you accept a company that applied, we give it your name, your address and your contact details, and give you its name and contact details.",
        "When you accept a company that applied, or an introduction is made through a deployment offer, we give the company your email, the place you gave us and any name you gave us for the site or for yourself, and give you its name and contact details, and its booking link if it gave one. We send both by email.\",\"A deployment offer you see is the company's own, given before a site visit. Its terms are not a quote, and Blueprint does not check or guarantee them. A company may choose to be introduced as soon as a site asks for its offer: then your request makes the introduction.\",\"Beside your description, companies may see a short summary of your job that an automated step picks from the words of your description after that check. You see it on your job's page and can remove it there.\",\"When a deployment company looks at one of your listed jobs, we tell it how many other listed jobs you have, and how many of them are at the same place, and show them to it, without your name or your address.", 1],
      ["A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer). Answers you gave before November 23, 2026 stay under an alias.",
        "A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only through an introduction: when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer), or when it asks for your deployment offer and you confirm, or you chose to be introduced as soon as a site asks. Answers you gave before November 23, 2026 stay under an alias.", 1],
      ["not a quote.\",\"You may use a job only",
        "not a quote.\",\"If you publish a deployment offer, a site whose job fits it on paper sees your company's name, your website and its icon, and your terms. If you publish it under the current offer statement, we also list your company on Blueprint for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter, shown as your own claim, with the number of introductions you have had on Blueprint and of those that sites marked as a site visit or a deployment agreed. Your terms are shown only to a site whose job fits your offer. We fetch the icon from your website and keep a copy. A booking link you give with your offer reaches a site only through an introduction.\",\"You may use a job only", 1],
      ["\"Nothing is charged today.\"",
        "\"We record each introduction made for your company as a billable event. Nothing is charged today, and no price has been set.\"", 1],
    ];
    const privacyShellChanges: Array<[string, string]> = [
      ["SHARING_SENTENCE = \"Starting a job means that, once it has its video, we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job, your video without its sound, the simulation we build from it, and what counts as the job done.\";",
        "SHARING_SENTENCE = \"Posting a job means that we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job after an automated check that is designed to take names, addresses and contact details out of it, your answers to our questions, the kind of job and the city and state it is in. If you add a video, we share it without its sound, and any simulation we build from it. If you tell us what counts as the job done, we share that too.\";"],
      ["const COMPANY_APPLICATION_SENTENCE = \"A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer). Answers you gave before November 23, 2026 stay under an alias.\";",
        "const COMPANY_APPLICATION_SENTENCE = \"A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only through an introduction: when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer), or when it asks for your deployment offer and you confirm, or you chose to be introduced as soon as a site asks. Answers you gave before November 23, 2026 stay under an alias.\";\nconst NO_VIDEO_JOB_SENTENCE = \"We share a job with no video only for a site in the United States, once you have agreed to share it and we know the job is yours: you are signed in with a verified email, or you opened the job from the link we emailed you. If your description holds a contact detail or a street address, we hold the job back and ask you to reword it. A job you started without a video under an earlier agreement is shared without a video only after you agree to the current one on the job's page.\";\nconst OTHER_JOBS_SENTENCE = \"When a deployment company looks at one of your listed jobs, we tell it how many other listed jobs you have, and how many of them are at the same place, and show them to it, without your name or your address.\";"],
      ["Deployment companies give us their company's name, a contact name, email and website, and their answers about jobs. Nothing is charged today;",
        "When you open a job from the link we email you, we record that you did, so we know the job is yours. Deployment companies give us their company's name, a contact name, email and website, and their answers about jobs; a company that publishes a deployment offer also gives us its terms, the kinds of job it takes, where it works, the robots it uses, the past work it enters and any booking link, and we fetch the icon from its website and keep a copy. We keep a record of each introduction. Nothing is charged today;"],
      ["When a site films its job, we receive the video and photos,",
        "A video is optional. When a site films its job, we receive the video and photos,"],
      ["to share each job with the deployment companies we approve; to make the introductions a site asks for and ask both sides afterwards what happened;",
        "to share each job with the deployment companies we approve; to take names and contact details out of what a site or a deployment company writes before the other side reads it, and to pick a short standard summary of a job from the site's words; to show a site the deployment offers that fit its job, and to list on Blueprint the companies that publish an offer under the current offer statement; to tell a deployment company looking at one of a site's listed jobs about that site's other listed jobs; to email a site when a company asks for its video, and, when a site asks, a link to the list of its jobs; to make the introductions a site asks for, or that a deployment offer makes, and ask both sides afterwards what happened;"],
      ["[\"Deployment companies\", `${SHARING_SENTENCE} ${CONTACT_DETAILS_SENTENCE} ${OLDER_JOB_SENTENCE}`],",
        "[\"Deployment companies\", `${SHARING_SENTENCE} ${NO_VIDEO_JOB_SENTENCE} ${CONTACT_DETAILS_SENTENCE} ${OTHER_JOBS_SENTENCE} ${OLDER_JOB_SENTENCE}`],"],
      ["body: `Your account holds your company's name, the contact details you give us and your answers about jobs. ${COMPANY_APPLICATION_SENTENCE} When a site accepts your application, we give you the site's name, address and contact details.`,",
        "body: `Your account holds your company's name, the contact details you give us, your answers about jobs and any deployment offer you publish. ${COMPANY_APPLICATION_SENTENCE} When an introduction is made, we give you the site's email, the place it gave us and any name it gave us. If you publish your offer under the current offer statement, we list your company on Blueprint for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter, with the number of introductions you have had on Blueprint and of those that sites marked as a site visit or a deployment agreed. Your terms are shown only to a site whose job fits your offer on paper.`,"],
      ["body: \"Your job holds your contact details, the site's address, the job description, your footage, the answers deployment companies gave, the introductions you asked for and what each side told us happened after.\",",
        "body: \"Your job holds your contact details, the place or address you gave us, the job description, your answers to our questions, your footage if you added it, the answers deployment companies gave, the deployment offers you asked for or accepted, the introductions made and what each side told us happened after.\","],
      ["[\"OpenAI\", \"Reading what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, drafting replies, and sorting incoming requests\"],",
        "[\"OpenAI\", \"Reading what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, taking names and contact details out of what sites and deployment companies write, picking a short summary of a job from the site's words, turning a company's question into one we ask sites with similar jobs, reading a deployment company's website when it applies, drafting replies, and sorting incoming requests\"],"],
    ];
    const privacyBodyChanges: Array<[string, string]> = [
      ["          We also share each job with the robot deployment companies we approve. They receive the site&rsquo;s\n          description of the job, its video without its sound, the simulation and what counts as the job done, only to\n          decide whether they can do the job. They are not our providers. A site sees a company&rsquo;s name\n          and website with each answer the company gives (an answer given before November 23, 2026 stays under an\n          alias). A site&rsquo;s name, address and contact details go to a company only when the site accepts it, and the\n          site then receives the company&rsquo;s contact details.",
        "          We also share each job with the robot deployment companies we approve. They receive the site&rsquo;s\n          description of the job after an automated check that is designed to take names, addresses and contact details\n          out of it, its answers, the kind of job, the city and state, its video without its sound if it has one, any simulation and what counts as the job done if\n          the site told us, only to decide whether they can do the job. They are not our providers. A site sees a\n          company&rsquo;s name and website with each answer the company gives (an answer given before November 23, 2026\n          stays under an alias), and the name, website, icon and terms of each deployment offer that fits its job. A\n          site&rsquo;s details go to a company only through an introduction: when the site accepts the company, or a\n          deployment offer is asked for and confirmed, or sent and accepted. The company then receives the site&rsquo;s\n          email, the place it gave us and any name it gave us, and the site receives the company&rsquo;s contact details.\n          What a company publishes for anyone to see is listed on Blueprint as described above; a company&rsquo;s terms\n          are not."],
      ["          job, Anthropic receives frames only if the site chose that option. We also use the providers listed above to\n          build simulations and sort incoming requests.",
        "          job, Anthropic receives frames only if the site chose that option. Before a deployment company reads what a\n          site wrote, or a site reads what a company wrote, an AI provider listed above runs a check that is designed to\n          take out the names and contact details our rules did not, for a job with or without a video. It also picks a short standard summary of a job,\n          using only words from the site&rsquo;s description once those have been checked; the summary is shown beside\n          the site&rsquo;s words, and the site can remove it. It also turns a company&rsquo;s question or reason, after that\n          check, into a question we may ask sites with similar jobs, and reads a deployment\n          company&rsquo;s own website when it applies. We also use the providers listed above to\n          build simulations and sort incoming requests."],
    ];
    let expectedTerms = JSON.stringify(terms252Sections);
    for (const [from, to, count] of termsChanges) {
      expect(expectedTerms.split(from), from).toHaveLength(count + 1);
      expectedTerms = expectedTerms.split(from).join(to);
    }
    expect(JSON.stringify(terms291Sections)).toBe(expectedTerms);
    const termsText = JSON.stringify(terms291Sections);
    // Held word for word: the money sentence, the cost lines, the contact and use promises, withdrawal, the replacement
    // and library-model sentences, the license, the disclaimers, liability, indemnity, termination, changes and law.
    // "Nothing is charged today." is the one money line the owner chose to change (2026-11-29, "Say billable, no price"):
    // it now reads "... as a billable event. Nothing is charged today, and no price has been set."
    for (const kept of ["Blueprint charges no fee for and takes no percentage of any pilot or deployment.", "Free for sites.",
      "Nothing is charged today, and no price has been set.",
      "We do not share your name, your street address or your contact details with a deployment company unless you ask for an introduction to it.",
      "A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it.",
      "You can withdraw your job at any time from its page.", "If a company you were introduced to drops out, you can accept another company that applied.",
      LIBRARY_MODEL_SENTENCE_BLUEPRINT]) expect(termsText, kept).toContain(kept);
    for (const title of ["2. Accounts", "5. Acceptable use", "6. Ownership", "7. Disclaimers", "8. Limitation of liability", "9. Indemnity",
      "10. Suspension and termination", "11. Changes to these Terms", "12. Governing law and general terms"])
      expect(terms291Sections.find(section => section.title === title), title).toEqual(terms252Sections.find(section => section.title === title));
    // No price, no text alerts, no early trial, no filming visit, and "pilot" only in the sentences kept word for word: the
    // one dollar figure is the liability cap of section 8, unchanged.
    // No amount, no currency and no price in any new sentence. The word "price" appears once, in the owner's own sentence
    // of 2026-11-29, only to say that none is set.
    for (const [, to] of termsChanges) expect(to.replace("Nothing is charged today, and no price has been set.", ""))
      .not.toMatch(/[$€£]|\d+(?:\.\d+)? ?(?:USD|dollars?)|\bpilot|text alert|early trial|filming visit|\bprice\b/i);
    expect(termsText.match(/\$/g)).toHaveLength(1);
    expect(termsText.match(/pilot/g)).toHaveLength(JSON.stringify(terms252Sections).match(/pilot/g)!.length);

    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const body = (source: string) => source.slice(source.indexOf("        This policy explains how"));
    const previousPrivacy = read("client/src/pages/PrivacyLapsed.tsx"), privacy = read("client/src/pages/PrivacyBygone.tsx");
    let expected = shell(previousPrivacy);
    for (const [from, to] of privacyShellChanges) {
      expect(expected.split(from), from).toHaveLength(2);
      expected = expected.replace(from, to);
    }
    expect(shell(privacy)).toBe(expected);
    let expectedBody = body(previousPrivacy);
    for (const [from, to] of privacyBodyChanges) {
      expect(expectedBody.split(from), from).toHaveLength(2);
      expectedBody = expectedBody.replace(from, to);
    }
    expect(body(privacy).length).toBeGreaterThan(1000);
    expect(body(privacy)).toBe(expectedBody);
    expect(privacy).not.toMatch(/first look|text alert|early trial/i);

    expect([EXPIRED_TERMS_VERSION, BYGONE_PRIVACY_VERSION]).toEqual([DESCRIBE_FIRST_VERSION, DESCRIBE_FIRST_VERSION]);
    expect(DESCRIBE_FIRST_VERSION).toBe("2026-11-29.1");
    expect(legalEffectiveDate(EXPIRED_TERMS_VERSION)).toBe("November 29, 2026");
    expect(legalEffectiveDate(BYGONE_PRIVACY_VERSION)).toBe("November 29, 2026");
    expect([RETIRED_TERMS_VERSION, LAPSED_PRIVACY_VERSION]).toEqual([NO_TESTED_ANSWER_VERSION, NO_TESTED_ANSWER_VERSION]);
    expect([OUTDATED_TERMS_VERSION, EXPIRED_PRIVACY_VERSION]).toEqual([LIBRARY_MODEL_TERMS_VERSION, COMPANY_APPLICATION_VERSION]);
    expect([OBSOLETE_TERMS_VERSION, RETIRED_PRIVACY_VERSION]).toEqual([COMPANY_ESTIMATE_TERMS_VERSION, CITY_STATE_PRIVACY_VERSION]);
    expect([DEFUNCT_TERMS_VERSION, OUTDATED_PRIVACY_VERSION]).toEqual([COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION]);
    expect([OUTMODED_TERMS_VERSION, OBSOLETE_PRIVACY_VERSION]).toEqual([LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION]);
    expect([ARCHAIC_TERMS_VERSION, DEFUNCT_PRIVACY_VERSION]).toEqual([NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION]);
    expect([ANTIQUATED_TERMS_VERSION, OUTMODED_PRIVACY_VERSION]).toEqual([NO_FACE_BLUR_VERSION, "2026-11-13.1"]);
    expect([ANCIENT_TERMS_VERSION, ARCHAIC_PRIVACY_VERSION]).toEqual(["2026-11-12.2", "2026-11-12.2"]);
    expect(PRIMEVAL_TERMS_VERSION).toBe("2026-11-12.1");
    // Every page that moved is kept byte for byte: its digest is the one it had before the move.
    const kept: Array<[string, string, string]> = [
      ["TermsOutdated.tsx", "2026-11-23.4", "0b1354dee41a50061742c523651afe6b6ce29ba517a24ae6c1da773ad3d7a2cb"],
      ["TermsObsolete.tsx", "2026-11-23.3", "a95e0acdbc1904fa35ccf991a432a3202e854a374050d183fb1ba7f43628c1d1"],
      ["TermsDefunct.tsx", "2026-11-23.2", "546909384564aa1bc1a0aee7a56abc63fa347f1a7fc2ed00b2e7e7cd0a870b4b"],
      ["TermsOutmoded.tsx", "2026-11-21.1", "c34a330db07e8bebb525d5459a3eb86fb01b49e90a0af65b64e4f5b403bfe4dd"],
      ["TermsArchaic.tsx", "2026-11-19.1", "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771"],
      ["TermsAntiquated.tsx", "2026-11-17.1", "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9"],
      ["TermsAncient.tsx", "2026-11-12.2", "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231"],
      ["TermsPrimeval.tsx", "2026-11-12.1", "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27"],
      ["TermsEarlier.tsx", "2026-11-02.1", "37a4885464a275f5236ed3dd0edee9b148bbeea9bdc80b6ab7f7b9a4dfb8d7bb"],
      ["PrivacyExpired.tsx", "2026-11-23.2", "e07d8b3459933c9914f35b03d8bd95c8177296227a50c3038fe5d837ebaac4b9"],
      ["PrivacyRetired.tsx", "2026-11-23.1", "8ee31f21a7e98349814556e889de7f610114df60b3c06cbffa128cc274b784b4"],
      ["PrivacyOutdated.tsx", "2026-11-21.1", "ffda6e2de60e1a97f79321a688482a477bc4c01ff2c3c0923698b350e7917e93"],
      ["PrivacyObsolete.tsx", "2026-11-19.1", "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf"],
      ["PrivacyDefunct.tsx", "2026-11-17.1", "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229"],
      ["PrivacyOutmoded.tsx", "2026-11-13.1", "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099"],
      ["PrivacyArchaic.tsx", "2026-11-12.2", "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f"],
      ["PrivacyEarlier.tsx", "2026-11-02.1", "cad7fcac5cc1ec468ab74471a13a5e61a208b697deafd97b4039f01ab38eab3c"],
    ];
    for (const [file, version, sha256] of kept)
      expect(LEGAL_PAGE_DIGESTS[`client/src/pages/${file}` as keyof typeof LEGAL_PAGE_DIGESTS], file).toEqual({ version, sha256 });
  });

  // Owner, 2026-12-01: "go with recs". Terms and Privacy 2026-12-01.1 make exactly two kinds of change. Pages say "meet",
  // never "introduction": every sentence of the current pages that said "introduction", "introduced" or "introductions"
  // says "agree to meet", with the same meaning, parties, timing and promise (`meetWords.guard.test.ts` now reads both
  // current pages). And the Privacy Policy names one new use: reading the public website of the company a site's work
  // email names, kept private to Blueprint. Every change is listed here; nothing else moves, the clauses that allocate
  // risk or rights and the money sentences included. The previous pages keep the 2026-11-29.1 text word for word, and
  // every page that moved is kept byte for byte.
  it("2026-12-01.1 makes exactly the listed changes; the previous pages keep the 2026-11-29.1 text", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const CONTACT_FROM = "We do not share your name, your street address or your contact details with a deployment company unless you ask for an introduction to it.";
    const CONTACT_TO = "We do not share your name, your street address or your contact details with a deployment company unless you agree to meet it.";
    const APPLICATION_FROM = "It gets your contact details only through an introduction: when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer), or when it asks for your deployment offer and you confirm, or you chose to be introduced as soon as a site asks.";
    const APPLICATION_TO = "It gets your contact details only once you both agree to meet: when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer), or when it asks for your deployment offer and you confirm, or you chose to agree to meet as soon as a site asks.";
    const COUNT_FROM = "with the number of introductions you have had on Blueprint and of those that sites marked as a site visit or a deployment agreed.";
    const COUNT_TO = "with the number of jobs on which you agreed to meet a site on Blueprint, and of those that sites marked as a site visit or a deployment agreed.";
    const termsChanges: Array<[string, string, number]> = [
      [CONTACT_FROM, CONTACT_TO, 1],
      [APPLICATION_FROM, APPLICATION_TO, 1],
      ["If a company you were introduced to drops out, you can accept another company that applied.",
        "If a company you agreed to meet drops out, you can accept another company that applied.", 1],
      ["When the site asks and the company confirms, or the company sends its offer and the site accepts it, the second press makes the introduction.",
        "When the site asks and the company confirms, or the company sends its offer and the site accepts it, the second press means the site and the company have agreed to meet.", 1],
      // Owner, 2026-12-01 ("lets go with your recs"): up to three offers, one per kind of job, as live since 2026-11-30.
      ["An approved deployment company can publish one standing deployment offer: the kinds of job it takes, its limits and its own terms. A site whose job fits the offer on paper,",
        "An approved deployment company can publish up to three standing deployment offers, one for each kind of job it takes: each with the kinds of job, its limits and its own terms. A site whose job fits an offer on paper,", 1],
      ["After an introduction, we ask both sides what happened, up to three times (14, 45 and 90 days later), and record their answers on the job.",
        "After a site and a company agree to meet, we ask both sides what happened, up to three times (14, 45 and 90 days later), and record their answers on the job.", 1],
      ["When you accept a company that applied, or an introduction is made through a deployment offer, we give the company your email,",
        "When you accept a company that applied, or you and a company agree to meet through a deployment offer, we give the company your email,", 1],
      ["A company may choose to be introduced as soon as a site asks for its offer: then your request makes the introduction.",
        "A company may choose to agree to meet as soon as a site asks for its offer: then your request is all it takes to meet.", 1],
      [COUNT_FROM, COUNT_TO, 1],
      ["A booking link you give with your offer reaches a site only through an introduction.",
        "A booking link you give with your offer reaches a site only once you both agree to meet.", 1],
      ["We record each introduction made for your company as a billable event. Nothing is charged today, and no price has been set.",
        "We record each time your company and a site agree to meet as a billable event. Nothing is charged today, and no price has been set.", 1],
    ];
    const ROW_USE = "reading the public website of the company a site's work email names";
    const privacyShellChanges: Array<[string, string]> = [
      [CONTACT_FROM, CONTACT_TO],
      [APPLICATION_FROM, APPLICATION_TO],
      ["After an introduction, we ask the site and the deployment company what happened, and keep their answers.",
        "After a site and a company agree to meet, we ask the site and the deployment company what happened, and keep their answers."],
      ["We keep a record of each introduction.", "We keep a record of each time a site and a company agree to meet."],
      ["What we collect automatically: your IP address, browser and device type, pages you visit, and errors the website runs into.\",",
        "What we collect automatically: your IP address, browser and device type, pages you visit, and errors the website runs into. What we collect from public sources: when a site gives us a work email, we read the public website at that email's domain and keep a short private note of what it says about the business: its name, industry, what it makes or does, its rough size and the places it names.\","],
      ["and to pick a short standard summary of a job from the site's words; to show a site",
        "and to pick a short standard summary of a job from the site's words; to read the public website of the company a site's work email names, to check that the site is an operating business and to inform our own work, keeping what we note private to Blueprint: we never show it to a deployment company; to show a site"],
      ["to make the introductions a site asks for, or that a deployment offer makes, and ask both sides afterwards what happened;",
        "to give a site and a company each other's contact details when they agree to meet, and ask both sides afterwards what happened;"],
      ["Name, address and contacts go only through an introduction\n  // the site asks for.",
        "Name, address and contacts go only when the site and a\n  // company agree to meet."],
      ["[\"After an introduction\", \"We ask the site and the deployment company what happened, up to three times (14, 45 and 90 days after the introduction),",
        "[\"After agreeing to meet\", \"We ask the site and the deployment company what happened, up to three times (14, 45 and 90 days after they agreed to meet),"],
      ["When an introduction is made, we give you the site's email, the place it gave us and any name it gave us.",
        "When you and a site agree to meet, we give you the site's email, the place it gave us and any name it gave us."],
      [COUNT_FROM, COUNT_TO],
      ["the deployment offers you asked for or accepted, the introductions made and what each side told us happened after.",
        "the deployment offers you asked for or accepted, the companies you agreed to meet and what each side told us happened after."],
      ["record: \"Simulations, company answers, introductions and reports\",", "record: \"Simulations, company answers, agreements to meet and reports\","],
      ["notes: \"The simulation, the answers deployment companies gave, introductions, what each side told us happened after, and reports.",
        "notes: \"The simulation, the answers deployment companies gave, agreements to meet, what each side told us happened after, and reports."],
      ["reading a deployment company's website when it applies, drafting replies, and sorting incoming requests\"],",
        `reading a deployment company's website when it applies, ${ROW_USE}, drafting replies, and sorting incoming requests"],`],
      ["when the site chose that option. Also drafting and sorting internal work where we configure it\"],",
        `when the site chose that option. Also ${ROW_USE}, and drafting and sorting internal work where we configure it"],`],
    ];
    const privacyBodyChanges: Array<[string, string]> = [
      ["          site&rsquo;s details go to a company only through an introduction: when the site accepts the company, or a\n",
        "          site&rsquo;s details go to a company only when they agree to meet: when the site accepts the company, or a\n"],
      ["          company&rsquo;s own website when it applies. We also use the providers listed above to\n",
        "          company&rsquo;s own website when it applies, and the public website of the company a site&rsquo;s work email\n          names, for Blueprint&rsquo;s own notes. We also use the providers listed above to\n"],
    ];
    let expectedTerms = JSON.stringify(terms291Sections);
    for (const [from, to, count] of termsChanges) {
      expect(expectedTerms.split(from), from).toHaveLength(count + 1);
      expectedTerms = expectedTerms.split(from).join(to);
    }
    expect(JSON.stringify(terms1201Sections)).toBe(expectedTerms);
    const termsText = JSON.stringify(terms1201Sections);
    expect(termsText).not.toMatch(/introduc/i);
    // The Terms' replacement sentence and `pilotReplacementPolicy` stay the same words.
    expect(REPLACEMENT_SENTENCE).toBe(pilotReplacementPolicy);
    // Held word for word: the money sentences, the use and withdrawal promises, the library-model sentence, and the
    // clauses that allocate risk or rights.
    for (const kept of ["Blueprint charges no fee for and takes no percentage of any pilot or deployment.", "Free for sites.",
      "Nothing is charged today, and no price has been set.",
      "A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it.",
      "You can withdraw your job at any time from its page.", LIBRARY_MODEL_SENTENCE_BLUEPRINT]) expect(termsText, kept).toContain(kept);
    for (const title of ["2. Accounts", "5. Acceptable use", "6. Ownership", "7. Disclaimers", "8. Limitation of liability", "9. Indemnity",
      "10. Suspension and termination", "11. Changes to these Terms", "12. Governing law and general terms"])
      expect(terms1201Sections.find(section => section.title === title), title).toEqual(terms291Sections.find(section => section.title === title));
    // No amount, no currency, no price and no "pilot" in any new sentence; the one dollar figure is the liability cap of
    // section 8, unchanged, and "pilot" stays only in the sentences kept word for word.
    for (const [, to] of termsChanges) expect(to.replace("Nothing is charged today, and no price has been set.", ""))
      .not.toMatch(/[$€£]|\d+(?:\.\d+)? ?(?:USD|dollars?)|\bpilot|\bprice\b|introduc/i);
    expect(termsText.match(/\$/g)).toHaveLength(1);
    expect(termsText.match(/pilot/g)).toHaveLength(JSON.stringify(terms291Sections).match(/pilot/g)!.length);
    // The new use is the Privacy Policy's alone.
    expect(termsText).not.toMatch(/work email/);

    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const body = (source: string) => source.slice(source.indexOf("        This policy explains how"));
    const previousPrivacy = read("client/src/pages/PrivacyBygone.tsx"), privacy = read("client/src/pages/PrivacyPast.tsx");
    let expected = shell(previousPrivacy);
    for (const [from, to] of privacyShellChanges) {
      expect(expected.split(from), from).toHaveLength(2);
      expected = expected.replace(from, to);
    }
    expect(shell(privacy)).toBe(expected);
    let expectedBody = body(previousPrivacy);
    for (const [from, to] of privacyBodyChanges) {
      expect(expectedBody.split(from), from).toHaveLength(2);
      expectedBody = expectedBody.replace(from, to);
    }
    expect(body(privacy).length).toBeGreaterThan(1000);
    expect(body(privacy)).toBe(expectedBody);
    // Nothing a person reads on the current Privacy Policy says "introduc".
    expect(JSON.stringify([privacyPolicySections, capturePrivacyAnnex, rolePrivacyAnnex, betaRetentionSchedule, privacySubprocessorCategories]))
      .not.toMatch(/introduc/i);
    expect(body(privacy)).not.toMatch(/introduc/i);
    for (const [, to] of [...privacyShellChanges, ...privacyBodyChanges])
      expect(to).not.toMatch(/[$€£]|\d+(?:\.\d+)? ?(?:USD|dollars?)|\bpilot|\bprice\b|introduc/i);
    expect(privacy).not.toMatch(/first look|text alert|early trial/i);

    expect([LAPSED_TERMS_VERSION, PAST_PRIVACY_VERSION]).toEqual([MEET_WORDS_VERSION, MEET_WORDS_VERSION]);
    expect(MEET_WORDS_VERSION).toBe("2026-12-01.1");
    expect(legalEffectiveDate(LAPSED_TERMS_VERSION)).toBe("December 1, 2026");
    expect(legalEffectiveDate(PAST_PRIVACY_VERSION)).toBe("December 1, 2026");
    expect([EXPIRED_TERMS_VERSION, BYGONE_PRIVACY_VERSION]).toEqual([DESCRIBE_FIRST_VERSION, DESCRIBE_FIRST_VERSION]);
    expect([RETIRED_TERMS_VERSION, LAPSED_PRIVACY_VERSION]).toEqual([NO_TESTED_ANSWER_VERSION, NO_TESTED_ANSWER_VERSION]);
    expect([OUTDATED_TERMS_VERSION, EXPIRED_PRIVACY_VERSION]).toEqual([LIBRARY_MODEL_TERMS_VERSION, COMPANY_APPLICATION_VERSION]);
    expect([OBSOLETE_TERMS_VERSION, RETIRED_PRIVACY_VERSION]).toEqual([COMPANY_ESTIMATE_TERMS_VERSION, CITY_STATE_PRIVACY_VERSION]);
    expect([DEFUNCT_TERMS_VERSION, OUTDATED_PRIVACY_VERSION]).toEqual([COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION]);
    expect([OUTMODED_TERMS_VERSION, OBSOLETE_PRIVACY_VERSION]).toEqual([LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION]);
    expect([ARCHAIC_TERMS_VERSION, DEFUNCT_PRIVACY_VERSION]).toEqual([NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION]);
    expect([ANTIQUATED_TERMS_VERSION, OUTMODED_PRIVACY_VERSION]).toEqual([NO_FACE_BLUR_VERSION, "2026-11-13.1"]);
    expect([ANCIENT_TERMS_VERSION, ARCHAIC_PRIVACY_VERSION]).toEqual(["2026-11-12.2", "2026-11-12.2"]);
    expect(PRIMEVAL_TERMS_VERSION).toBe("2026-11-12.1");
    // Every page that moved is kept byte for byte: its digest is the one it had before the move.
    const kept: Array<[string, string, string]> = [
      ["TermsRetired.tsx", "2026-11-25.2", "1151d1e951e682dc66e72ebbdf6fed110811998345ecee0b1eac14dfc108b27b"],
      ["TermsOutdated.tsx", "2026-11-23.4", "0b1354dee41a50061742c523651afe6b6ce29ba517a24ae6c1da773ad3d7a2cb"],
      ["TermsObsolete.tsx", "2026-11-23.3", "a95e0acdbc1904fa35ccf991a432a3202e854a374050d183fb1ba7f43628c1d1"],
      ["TermsDefunct.tsx", "2026-11-23.2", "546909384564aa1bc1a0aee7a56abc63fa347f1a7fc2ed00b2e7e7cd0a870b4b"],
      ["TermsOutmoded.tsx", "2026-11-21.1", "c34a330db07e8bebb525d5459a3eb86fb01b49e90a0af65b64e4f5b403bfe4dd"],
      ["TermsArchaic.tsx", "2026-11-19.1", "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771"],
      ["TermsAntiquated.tsx", "2026-11-17.1", "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9"],
      ["TermsAncient.tsx", "2026-11-12.2", "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231"],
      ["TermsPrimeval.tsx", "2026-11-12.1", "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27"],
      ["TermsEarlier.tsx", "2026-11-02.1", "37a4885464a275f5236ed3dd0edee9b148bbeea9bdc80b6ab7f7b9a4dfb8d7bb"],
      ["PrivacyLapsed.tsx", "2026-11-25.2", "2af4424c001d4f94b883ff40e630009c4ad3ed576d6eeb1a3fca451ad77c4ea1"],
      ["PrivacyExpired.tsx", "2026-11-23.2", "e07d8b3459933c9914f35b03d8bd95c8177296227a50c3038fe5d837ebaac4b9"],
      ["PrivacyRetired.tsx", "2026-11-23.1", "8ee31f21a7e98349814556e889de7f610114df60b3c06cbffa128cc274b784b4"],
      ["PrivacyOutdated.tsx", "2026-11-21.1", "ffda6e2de60e1a97f79321a688482a477bc4c01ff2c3c0923698b350e7917e93"],
      ["PrivacyObsolete.tsx", "2026-11-19.1", "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf"],
      ["PrivacyDefunct.tsx", "2026-11-17.1", "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229"],
      ["PrivacyOutmoded.tsx", "2026-11-13.1", "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099"],
      ["PrivacyArchaic.tsx", "2026-11-12.2", "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f"],
      ["PrivacyEarlier.tsx", "2026-11-02.1", "cad7fcac5cc1ec468ab74471a13a5e61a208b697deafd97b4039f01ab38eab3c"],
    ];
    for (const [file, version, sha256] of kept)
      expect(LEGAL_PAGE_DIGESTS[`client/src/pages/${file}` as keyof typeof LEGAL_PAGE_DIGESTS], file).toEqual({ version, sha256 });
  });

  // Owner, 2026-12-01: "i approve". The owner found the first sentence of the company section's money line internal. Terms
  // 2026-12-01.2 replace its two sentences with "Blueprint does not charge companies today, and no price has been set."
  // and change nothing else. The code still records each agreement to meet as a billable event (`requestIntroduction`);
  // the Terms no longer say so. The Privacy Policy does not change: it keeps 2026-12-01.1, and no Privacy page moves. The
  // previous Terms page keeps the 2026-12-01.1 text word for word, and every Terms page that moved is kept byte for byte.
  it("Terms 2026-12-01.2 change only the company section's money line; the Privacy Policy and its pages do not change", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const BILLABLE = "We record each time your company and a site agree to meet as a billable event. Nothing is charged today, and no price has been set.";
    const NO_CHARGE = "Blueprint does not charge companies today, and no price has been set.";
    // Exactly one change.
    const termsChanges: Array<[string, string, number]> = [[BILLABLE, NO_CHARGE, 1]];
    let expectedTerms = JSON.stringify(terms1201Sections);
    for (const [from, to, count] of termsChanges) {
      expect(expectedTerms.split(from), from).toHaveLength(count + 1);
      expectedTerms = expectedTerms.split(from).join(to);
    }
    expect(JSON.stringify(terms1202Sections)).toBe(expectedTerms);
    // It sits where the sentences it replaces sat: the last item of the section for deployment companies.
    expect(terms1202Sections.find(section => section.title === "4. For deployment companies")?.items?.at(-1)).toBe(NO_CHARGE);
    expect(terms1201Sections.find(section => section.title === "4. For deployment companies")?.items?.at(-1)).toBe(BILLABLE);
    const termsText = JSON.stringify(terms1202Sections);
    expect(termsText).not.toMatch(/billable/i);
    expect(termsText).not.toMatch(/introduc/i);
    // No amount, currency or date; "price" only to say none is set.
    expect(NO_CHARGE).not.toMatch(/[$€£¥]|\d|USD|dollar|\bfee/i);
    expect(NO_CHARGE.match(/\bprice\b/g)).toHaveLength(1);
    expect(termsText.match(/\$/g)).toHaveLength(1);
    expect(termsText.match(/pilot/g)).toHaveLength(JSON.stringify(terms1201Sections).match(/pilot/g)!.length);
    // The Terms' replacement sentence and `pilotReplacementPolicy` stay the same words.
    expect(REPLACEMENT_SENTENCE).toBe(pilotReplacementPolicy);
    // Held word for word: the other money sentences, the contact, use and withdrawal promises, the library-model sentence,
    // and every section but the one for deployment companies.
    for (const kept of ["Blueprint charges no fee for and takes no percentage of any pilot or deployment.", "Free for sites.",
      "We do not share your name, your street address or your contact details with a deployment company unless you agree to meet it.",
      "A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it.",
      "You can withdraw your job at any time from its page.", REPLACEMENT_SENTENCE, LIBRARY_MODEL_SENTENCE_BLUEPRINT]) expect(termsText, kept).toContain(kept);
    for (const title of ["1. The Service", "2. Accounts", "3. For sites: your authority, your footage and who sees your job", "5. Acceptable use",
      "6. Ownership", "7. Disclaimers", "8. Limitation of liability", "9. Indemnity", "10. Suspension and termination",
      "11. Changes to these Terms", "12. Governing law and general terms"])
      expect(terms1202Sections.find(section => section.title === title), title).toEqual(terms1201Sections.find(section => section.title === title));
    expect(terms1202Sections.map(section => section.title)).toEqual(terms1201Sections.map(section => section.title));
    // The Privacy Policy keeps its 2026-12-01.1 words, the record of each agreement to meet included.
    expect(read("client/src/pages/PrivacyPast.tsx")).toContain("We keep a record of each time a site and a company agree to meet.");

    expect([BYGONE_TERMS_VERSION, PAST_PRIVACY_VERSION]).toEqual([NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION]);
    expect(NO_CHARGE_TERMS_VERSION).toBe("2026-12-01.2");
    expect(legalEffectiveDate(BYGONE_TERMS_VERSION)).toBe("December 1, 2026");
    expect(legalEffectiveDate(PAST_PRIVACY_VERSION)).toBe("December 1, 2026");
    expect([LAPSED_TERMS_VERSION, BYGONE_PRIVACY_VERSION]).toEqual([MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION]);
    expect(legalEffectiveDate(LAPSED_TERMS_VERSION)).toBe("December 1, 2026");
    expect([EXPIRED_TERMS_VERSION, LAPSED_PRIVACY_VERSION]).toEqual([DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION]);
    expect([RETIRED_TERMS_VERSION, EXPIRED_PRIVACY_VERSION]).toEqual([NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION]);
    expect([OUTDATED_TERMS_VERSION, RETIRED_PRIVACY_VERSION]).toEqual([LIBRARY_MODEL_TERMS_VERSION, CITY_STATE_PRIVACY_VERSION]);
    expect([OBSOLETE_TERMS_VERSION, OUTDATED_PRIVACY_VERSION]).toEqual([COMPANY_ESTIMATE_TERMS_VERSION, LAUNCH_COPY_VERSION]);
    expect([DEFUNCT_TERMS_VERSION, OBSOLETE_PRIVACY_VERSION]).toEqual([COMPANY_APPLICATION_VERSION, NO_EARLY_TRIAL_VERSION]);
    expect([OUTMODED_TERMS_VERSION, DEFUNCT_PRIVACY_VERSION]).toEqual([LAUNCH_COPY_VERSION, NO_FACE_BLUR_VERSION]);
    expect([ARCHAIC_TERMS_VERSION, OUTMODED_PRIVACY_VERSION]).toEqual([NO_EARLY_TRIAL_VERSION, "2026-11-13.1"]);
    expect([ANTIQUATED_TERMS_VERSION, ARCHAIC_PRIVACY_VERSION]).toEqual([NO_FACE_BLUR_VERSION, "2026-11-12.2"]);
    expect([ANCIENT_TERMS_VERSION, PRIMEVAL_TERMS_VERSION]).toEqual(["2026-11-12.2", "2026-11-12.1"]);
    // Every Terms page that moved is kept byte for byte: its digest is the one it had before the move. No Privacy page moved.
    const kept: Array<[string, string, string]> = [
      ["TermsLapsed.tsx", "2026-12-01.1", "cc8e5af239a68fd6c2588bc6b1d23b9a9e2b51e5e8e87818532cd363bca95e65"],
      ["TermsExpired.tsx", "2026-11-29.1", "b4d3060cf5923fd81e6926f6c59fda95bbebc50604ecd1a778707f91e5dce969"],
      ["TermsRetired.tsx", "2026-11-25.2", "1151d1e951e682dc66e72ebbdf6fed110811998345ecee0b1eac14dfc108b27b"],
      ["TermsOutdated.tsx", "2026-11-23.4", "0b1354dee41a50061742c523651afe6b6ce29ba517a24ae6c1da773ad3d7a2cb"],
      ["TermsObsolete.tsx", "2026-11-23.3", "a95e0acdbc1904fa35ccf991a432a3202e854a374050d183fb1ba7f43628c1d1"],
      ["TermsDefunct.tsx", "2026-11-23.2", "546909384564aa1bc1a0aee7a56abc63fa347f1a7fc2ed00b2e7e7cd0a870b4b"],
      ["TermsOutmoded.tsx", "2026-11-21.1", "c34a330db07e8bebb525d5459a3eb86fb01b49e90a0af65b64e4f5b403bfe4dd"],
      ["TermsArchaic.tsx", "2026-11-19.1", "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771"],
      ["TermsAntiquated.tsx", "2026-11-17.1", "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9"],
      ["TermsAncient.tsx", "2026-11-12.2", "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231"],
      ["TermsPrimeval.tsx", "2026-11-12.1", "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27"],
      ["TermsEarlier.tsx", "2026-11-02.1", "37a4885464a275f5236ed3dd0edee9b148bbeea9bdc80b6ab7f7b9a4dfb8d7bb"],
      ["PrivacyPast.tsx", "2026-12-01.1", "972eb16c4d43b3c9df38bf693e71688e7c7c59bb09febf141492ac6ff4f598c0"],
      ["PrivacyBygone.tsx", "2026-11-29.1", "d62b61b733fc57316972b8992f82db981d9fc94b822c9796e9ccdd56f2d91dd2"],
      ["PrivacyLapsed.tsx", "2026-11-25.2", "2af4424c001d4f94b883ff40e630009c4ad3ed576d6eeb1a3fca451ad77c4ea1"],
      ["PrivacyExpired.tsx", "2026-11-23.2", "e07d8b3459933c9914f35b03d8bd95c8177296227a50c3038fe5d837ebaac4b9"],
      ["PrivacyRetired.tsx", "2026-11-23.1", "8ee31f21a7e98349814556e889de7f610114df60b3c06cbffa128cc274b784b4"],
      ["PrivacyOutdated.tsx", "2026-11-21.1", "ffda6e2de60e1a97f79321a688482a477bc4c01ff2c3c0923698b350e7917e93"],
      ["PrivacyObsolete.tsx", "2026-11-19.1", "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf"],
      ["PrivacyDefunct.tsx", "2026-11-17.1", "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229"],
      ["PrivacyOutmoded.tsx", "2026-11-13.1", "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099"],
      ["PrivacyArchaic.tsx", "2026-11-12.2", "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f"],
      ["PrivacyEarlier.tsx", "2026-11-02.1", "cad7fcac5cc1ec468ab74471a13a5e61a208b697deafd97b4039f01ab38eab3c"],
    ];
    for (const [file, version, sha256] of kept)
      expect(LEGAL_PAGE_DIGESTS[`client/src/pages/${file}` as keyof typeof LEGAL_PAGE_DIGESTS], file).toEqual({ version, sha256 });
  });

  // Owner, 2026-12-08: "yes update the terms too", answering "Want a new Terms version that says the service is free for
  // everyone?" (the whole platform is free for sites and for deployment companies, owner decision of 2026-12-05). Terms
  // 2026-12-08.1 change one item of section 3: "Free for sites." becomes "Free for sites and for deployment companies." and
  // nothing else changes; section 4 keeps "Blueprint does not charge companies today, and no price has been set." The
  // Privacy Policy does not change: it keeps 2026-12-01.1, and no Privacy page moves. The older Terms keep "Free for sites."
  // word for word, the 2026-12-01.2 page at `TermsPrevious.tsx`, and every Terms page that moved is kept byte for byte.
  it("Terms 2026-12-08.1 change only the free-for-sites item of the site section; the Privacy Policy and its pages do not change", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const FROM = "\"Free for sites.\"";
    const TO = "\"Free for sites and for deployment companies.\"";
    const NO_CHARGE = "Blueprint does not charge companies today, and no price has been set.";
    const SITE_SECTION = "3. For sites: your authority, your footage and who sees your job";
    // Exactly one change.
    const termsChanges: Array<[string, string, number]> = [[FROM, TO, 1]];
    let expectedTerms = JSON.stringify(terms1202Sections);
    for (const [from, to, count] of termsChanges) {
      expect(expectedTerms.split(from), from).toHaveLength(count + 1);
      expectedTerms = expectedTerms.split(from).join(to);
    }
    expect(JSON.stringify(terms1208Sections)).toBe(expectedTerms);
    // It sits where the item it replaces sat, in the site section; the older page keeps the old item.
    const siteItems = (sections: typeof terms1208Sections) => sections.find(section => section.title === SITE_SECTION)?.items ?? [];
    expect(siteItems(terms1208Sections)).toContain("Free for sites and for deployment companies.");
    expect(siteItems(terms1208Sections)).not.toContain("Free for sites.");
    expect(siteItems(terms1202Sections)).toContain("Free for sites.");
    expect(siteItems(terms1208Sections).indexOf("Free for sites and for deployment companies.")).toBe(siteItems(terms1202Sections).indexOf("Free for sites."));
    // The company section's money line is the 2026-12-01.2 sentence, unchanged.
    expect(terms1208Sections.find(section => section.title === "4. For deployment companies")?.items?.at(-1)).toBe(NO_CHARGE);
    const termsText = JSON.stringify(terms1208Sections);
    // No amount, currency or date in the new item; the one dollar figure is the liability cap of section 8, unchanged.
    expect(TO).not.toMatch(/[$€£¥]|\d|USD|dollar|\bfee|\bprice\b|\bpilot|introduc/i);
    expect(termsText.match(/\$/g)).toHaveLength(1);
    expect(termsText.match(/pilot/g)).toHaveLength(JSON.stringify(terms1202Sections).match(/pilot/g)!.length);
    expect(termsText).not.toMatch(/billable|introduc/i);
    // The Terms' replacement sentence and `pilotReplacementPolicy` stay the same words.
    expect(REPLACEMENT_SENTENCE).toBe(pilotReplacementPolicy);
    // Held word for word: the other money sentences, the contact, use and withdrawal promises, the library-model sentence,
    // and every section but the site section.
    for (const kept of ["Blueprint charges no fee for and takes no percentage of any pilot or deployment.", NO_CHARGE,
      "We do not share your name, your street address or your contact details with a deployment company unless you agree to meet it.",
      "A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it.",
      "You can withdraw your job at any time from its page.", REPLACEMENT_SENTENCE, LIBRARY_MODEL_SENTENCE_BLUEPRINT]) expect(termsText, kept).toContain(kept);
    for (const title of ["1. The Service", "2. Accounts", "4. For deployment companies", "5. Acceptable use", "6. Ownership", "7. Disclaimers",
      "8. Limitation of liability", "9. Indemnity", "10. Suspension and termination", "11. Changes to these Terms", "12. Governing law and general terms"])
      expect(terms1208Sections.find(section => section.title === title), title).toEqual(terms1202Sections.find(section => section.title === title));
    expect(terms1208Sections.map(section => section.title)).toEqual(terms1202Sections.map(section => section.title));
    // Every other item of the site section is the same.
    expect(siteItems(terms1208Sections).filter(item => item !== "Free for sites and for deployment companies."))
      .toEqual(siteItems(terms1202Sections).filter(item => item !== "Free for sites."));
    // The Privacy Policy keeps its 2026-12-01.1 words, the record of each agreement to meet included.
    expect(read("client/src/pages/PrivacyPast.tsx")).toContain("We keep a record of each time a site and a company agree to meet.");

    expect([PAST_TERMS_VERSION, PAST_PRIVACY_VERSION]).toEqual([FREE_FOR_ALL_TERMS_VERSION, MEET_WORDS_VERSION]);
    expect(FREE_FOR_ALL_TERMS_VERSION).toBe("2026-12-08.1");
    expect(legalEffectiveDate(PAST_TERMS_VERSION)).toBe("December 8, 2026");
    expect(legalEffectiveDate(PAST_PRIVACY_VERSION)).toBe("December 1, 2026");
    expect([BYGONE_TERMS_VERSION, BYGONE_PRIVACY_VERSION]).toEqual([NO_CHARGE_TERMS_VERSION, DESCRIBE_FIRST_VERSION]);
    expect(legalEffectiveDate(BYGONE_TERMS_VERSION)).toBe("December 1, 2026");
    expect([LAPSED_TERMS_VERSION, LAPSED_PRIVACY_VERSION]).toEqual([MEET_WORDS_VERSION, NO_TESTED_ANSWER_VERSION]);
    expect([EXPIRED_TERMS_VERSION, EXPIRED_PRIVACY_VERSION]).toEqual([DESCRIBE_FIRST_VERSION, COMPANY_APPLICATION_VERSION]);
    expect([RETIRED_TERMS_VERSION, RETIRED_PRIVACY_VERSION]).toEqual([NO_TESTED_ANSWER_VERSION, CITY_STATE_PRIVACY_VERSION]);
    expect([OUTDATED_TERMS_VERSION, OUTDATED_PRIVACY_VERSION]).toEqual([LIBRARY_MODEL_TERMS_VERSION, LAUNCH_COPY_VERSION]);
    expect([OBSOLETE_TERMS_VERSION, OBSOLETE_PRIVACY_VERSION]).toEqual([COMPANY_ESTIMATE_TERMS_VERSION, NO_EARLY_TRIAL_VERSION]);
    expect([DEFUNCT_TERMS_VERSION, DEFUNCT_PRIVACY_VERSION]).toEqual([COMPANY_APPLICATION_VERSION, NO_FACE_BLUR_VERSION]);
    expect([OUTMODED_TERMS_VERSION, OUTMODED_PRIVACY_VERSION]).toEqual([LAUNCH_COPY_VERSION, "2026-11-13.1"]);
    expect([ARCHAIC_TERMS_VERSION, ARCHAIC_PRIVACY_VERSION]).toEqual([NO_EARLY_TRIAL_VERSION, "2026-11-12.2"]);
    expect([ANTIQUATED_TERMS_VERSION, ANCIENT_TERMS_VERSION, PRIMEVAL_TERMS_VERSION]).toEqual([NO_FACE_BLUR_VERSION, "2026-11-12.2", "2026-11-12.1"]);
    // The 2026-12-01.2 page is frozen as the agreement stood, and every Terms page that moved is kept byte for byte: its
    // digest is the one it had before the move. No Privacy page moved.
    const kept: Array<[string, string, string]> = [
      ["TermsLapsed.tsx", "2026-12-01.1", "cc8e5af239a68fd6c2588bc6b1d23b9a9e2b51e5e8e87818532cd363bca95e65"],
      ["TermsExpired.tsx", "2026-11-29.1", "b4d3060cf5923fd81e6926f6c59fda95bbebc50604ecd1a778707f91e5dce969"],
      ["TermsRetired.tsx", "2026-11-25.2", "1151d1e951e682dc66e72ebbdf6fed110811998345ecee0b1eac14dfc108b27b"],
      ["TermsOutdated.tsx", "2026-11-23.4", "0b1354dee41a50061742c523651afe6b6ce29ba517a24ae6c1da773ad3d7a2cb"],
      ["TermsObsolete.tsx", "2026-11-23.3", "a95e0acdbc1904fa35ccf991a432a3202e854a374050d183fb1ba7f43628c1d1"],
      ["TermsDefunct.tsx", "2026-11-23.2", "546909384564aa1bc1a0aee7a56abc63fa347f1a7fc2ed00b2e7e7cd0a870b4b"],
      ["TermsOutmoded.tsx", "2026-11-21.1", "c34a330db07e8bebb525d5459a3eb86fb01b49e90a0af65b64e4f5b403bfe4dd"],
      ["TermsArchaic.tsx", "2026-11-19.1", "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771"],
      ["TermsAntiquated.tsx", "2026-11-17.1", "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9"],
      ["TermsAncient.tsx", "2026-11-12.2", "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231"],
      ["TermsPrimeval.tsx", "2026-11-12.1", "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27"],
      ["TermsEarlier.tsx", "2026-11-02.1", "37a4885464a275f5236ed3dd0edee9b148bbeea9bdc80b6ab7f7b9a4dfb8d7bb"],
      ["PrivacyPast.tsx", "2026-12-01.1", "972eb16c4d43b3c9df38bf693e71688e7c7c59bb09febf141492ac6ff4f598c0"],
      ["PrivacyBygone.tsx", "2026-11-29.1", "d62b61b733fc57316972b8992f82db981d9fc94b822c9796e9ccdd56f2d91dd2"],
      ["PrivacyLapsed.tsx", "2026-11-25.2", "2af4424c001d4f94b883ff40e630009c4ad3ed576d6eeb1a3fca451ad77c4ea1"],
      ["PrivacyExpired.tsx", "2026-11-23.2", "e07d8b3459933c9914f35b03d8bd95c8177296227a50c3038fe5d837ebaac4b9"],
      ["PrivacyRetired.tsx", "2026-11-23.1", "8ee31f21a7e98349814556e889de7f610114df60b3c06cbffa128cc274b784b4"],
      ["PrivacyOutdated.tsx", "2026-11-21.1", "ffda6e2de60e1a97f79321a688482a477bc4c01ff2c3c0923698b350e7917e93"],
      ["PrivacyObsolete.tsx", "2026-11-19.1", "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf"],
      ["PrivacyDefunct.tsx", "2026-11-17.1", "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229"],
      ["PrivacyOutmoded.tsx", "2026-11-13.1", "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099"],
      ["PrivacyArchaic.tsx", "2026-11-12.2", "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f"],
      ["PrivacyEarlier.tsx", "2026-11-02.1", "cad7fcac5cc1ec468ab74471a13a5e61a208b697deafd97b4039f01ab38eab3c"],
    ];
    for (const [file, version, sha256] of kept)
      expect(LEGAL_PAGE_DIGESTS[`client/src/pages/${file}` as keyof typeof LEGAL_PAGE_DIGESTS], file).toEqual({ version, sha256 });
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsBygone.tsx"].version).toBe(NO_CHARGE_TERMS_VERSION);
    expect(read("client/src/pages/TermsBygone.tsx")).toContain("\"Free for sites.\"");
    expect(read("client/src/pages/TermsPast.tsx")).not.toContain("\"Free for sites.\"");
  });

  // Owner, 2026-12-09 ("go ahead and implement it in FULL from first principles/questioning everything and new wording"):
  // Terms and Privacy 2026-12-09.1 carry the words the deployment record and a company's profile rest on (a company's
  // record and its own statements, a deployment followed on Blueprint) and two AI readings (an offer drafted from a
  // company's website, answers read from a site's words). Owner, 2026-12-09 ("yes park those and finish the deployment
  // record screens"): the version was cut, before it went live, to what is built; a site's record, an agent key, facts
  // read from a site's reply, a company's website read for its application and a reminder when a step waits are not in
  // it. Every change is listed here; nothing else moves. The Terms 2026-12-08.1 page is frozen at `TermsPrevious.tsx` and the Privacy
  // 2026-12-01.1 page at `PrivacyPrevious.tsx`; every other kept page moved one slot down, the same bytes.
  it("2026-12-09.1 makes exactly the listed changes; the previous pages keep the Terms 2026-12-08.1 and Privacy 2026-12-01.1 text", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const q = (text: string) => JSON.stringify(text);
    const COMPANY_USE = "A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it.";
    const OUTCOMES = "After a site and a company agree to meet, we ask both sides what happened, up to three times (14, 45 and 90 days later), and record their answers on the job.";
    const DEPLOYMENT = "When they agree a deployment on Blueprint, each of them can mark how it is going and report a problem on the job's page, which we send to the other by email, and we ask each of them once how it went, when it stops or its agreed length ends.";
    const RECORD_FROM = "the robots you use and the past work you enter, shown as your own claim, with the number of jobs on which you agreed to meet a site on Blueprint, and of those that sites marked as a site visit or a deployment agreed. Your terms are shown only to a site whose job fits your offer.";
    const RECORD = "with your record on Blueprint: the number of jobs on which you agreed to meet a site, the site visits and deployments that followed, how each deployment went as you and the site recorded it, and, once three sites have answered, how many said the success rule was met and how many said they would work with you again. What you state about insurance, safety, repairs, remote operation and camera footage is shown on your page and to a site with your offer or your application, as your own statement.";
    const RECORD_TO = `the robots you use and the past work you enter, shown as your own claim, ${RECORD} Your terms are shown only to a site whose job fits your offer.`;
    const ICON = "We fetch the icon from your website and keep a copy.";
    const DRAFT = "If you ask us to, we read your public website to draft your offer for you to check; nothing is published until you publish it.";
    const USE = "You may use a job only to decide whether you can do it. You may not pass it on, use it to train software, or keep it after we ask you to delete it.";
    const AUTOMATED = "Do not attack, probe, overload or reverse engineer the Service, or access it by automated means.";
    const termsChanges: Array<[string, string, number]> = [
      [OUTCOMES, `${OUTCOMES} ${DEPLOYMENT}`, 1],
      [RECORD_FROM, RECORD_TO, 1],
      [ICON, `${ICON} ${DRAFT}`, 1],
    ];
    let expectedTerms = JSON.stringify(terms1208Sections);
    for (const [from, to, count] of termsChanges) {
      expect(expectedTerms.split(from), from).toHaveLength(count + 1);
      expectedTerms = expectedTerms.split(from).join(to);
    }
    expect(JSON.stringify(terms1209Sections)).toBe(expectedTerms);
    // The use promise is the shared constant, word for word. Section 3 keeps its items as 2026-12-08.1 had them (no
    // site's record, no agent), section 4 adds no agent key, and section 5 keeps its automated-means sentence.
    expect(COMPANY_USE_SENTENCE).toBe(COMPANY_USE);
    const items = (sections: typeof terms1209Sections, number: string) => sections.find(section => section.title.startsWith(number))?.items ?? [];
    expect(items(terms1209Sections, "3.")).toEqual(items(terms1208Sections, "3."));
    const company = items(terms1209Sections, "4.");
    expect(company).toHaveLength(items(terms1208Sections, "4.").length);
    expect(company[company.indexOf(USE) + 1]).toBe(items(terms1208Sections, "4.")[items(terms1208Sections, "4.").indexOf(USE) + 1]);
    expect(items(terms1209Sections, "5.")).toContain(AUTOMATED);
    expect(items(terms1209Sections, "5.")).toEqual(items(terms1208Sections, "5."));
    expect(JSON.stringify(terms1209Sections)).not.toMatch(/AI agent|agent key|agents page|your record on Blueprint, without/);
    expect(terms1209Sections.map(section => section.title)).toEqual(terms1208Sections.map(section => section.title));
    for (const title of ["2. Accounts", "6. Ownership", "7. Disclaimers", "8. Limitation of liability", "9. Indemnity",
      "10. Suspension and termination", "11. Changes to these Terms", "12. Governing law and general terms"])
      expect(terms1209Sections.find(section => section.title === title), title).toEqual(terms1208Sections.find(section => section.title === title));
    const termsText = JSON.stringify(terms1209Sections);
    // Held word for word: the money sentences, the contact, use and withdrawal promises, the library-model sentence.
    for (const kept of ["Blueprint charges no fee for and takes no percentage of any pilot or deployment.", "Free for sites and for deployment companies.",
      "Blueprint does not charge companies today, and no price has been set.",
      "We do not share your name, your street address or your contact details with a deployment company unless you agree to meet it.",
      COMPANY_USE, USE, "You can withdraw your job at any time from its page.", REPLACEMENT_SENTENCE, LIBRARY_MODEL_SENTENCE_BLUEPRINT])
      expect(termsText, kept).toContain(kept);
    expect(REPLACEMENT_SENTENCE).toBe(pilotReplacementPolicy);
    expect(termsText.match(/\$/g)).toHaveLength(1);
    expect(termsText.match(/pilot/g)).toHaveLength(JSON.stringify(terms1208Sections).match(/pilot/g)!.length);
    // No AI agents page is named or linked.
    expect(read("client/src/pages/TermsPrior.tsx")).not.toMatch(/\/agents|AI agents page/);

    const PRIVACY_RECORD_FROM = "the robots you use and the past work you enter, with the number of jobs on which you agreed to meet a site on Blueprint, and of those that sites marked as a site visit or a deployment agreed.";
    const PRIVACY_RECORD_TO = `the robots you use and the past work you enter, ${RECORD}`;
    const SITES = 'body: "Your job holds your contact details, the place or address you gave us, the job description, your answers to our questions, your footage if you added it, the answers deployment companies gave, the deployment offers you asked for or accepted, the companies you agreed to meet and what each side told us happened after.",';
    const AFTER_FROM = "We ask the site and the deployment company what happened, up to three times (14, 45 and 90 days after they agreed to meet), and record their answers on the job.";
    const AFTER_TO = "We ask the site and the deployment company what happened, up to three times (14, 45 and 90 days after they agreed to meet), and record their answers on the job. If you agree a deployment on Blueprint, each side can mark how it is going and report a problem, which we send to the other side by email, and we ask each side once how it went, when it stops or its agreed length ends. We do not show the other side your answer to whether you would work with them again on its own: a company's page shows only a count of what sites answered, once three have answered, and a company's answer about a site is shown to nobody.";
    const privacyShellChanges: Array<[string, string]> = [
      ["After a site and a company agree to meet, we ask the site and the deployment company what happened, and keep their answers.",
        "After a site and a company agree to meet, we ask the site and the deployment company what happened, and keep their answers. When they agree a deployment on Blueprint, we keep the terms they agreed, what each of them marks and reports about it, including any problem either reports, and their answers about how it went."],
      ["When you open a job from the link we email you, we record that you did, so we know the job is yours.",
        "When you open a job from the link we email you, we record that you did, so we know the job is yours."],
      ["and we fetch the icon from its website and keep a copy.",
        "and we fetch the icon from its website and keep a copy. A company may also state whether it carries liability insurance, who does the risk assessment, what it does if a robot stops, whether a person operates the robot from off site and what it does with camera footage."],
      ["and to pick a short standard summary of a job from the site's words;",
        "and to pick a short standard summary of a job from the site's words; to read answers to our questions about the site out of the words a site wrote;"],
      ["and to list on Blueprint the companies that publish an offer under the current offer statement;",
        "and to list on Blueprint the companies that publish an offer under the current offer statement; to read a deployment company's public website, when it asks us to, to draft its offer for it to check;"],
      ["and ask both sides afterwards what happened;",
        "and ask both sides afterwards what happened; to show on a company's page its record on Blueprint and what it states about itself;"],
      [AFTER_FROM, AFTER_TO],
      [PRIVACY_RECORD_FROM, PRIVACY_RECORD_TO],
      ["reading a deployment company's website when it applies, reading",
        "reading a deployment company's website when it applies or asks us to draft its offer, reading"],
    ];
    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const body = (source: string) => source.slice(source.indexOf("        This policy explains how"));
    const previousPrivacy = read("client/src/pages/PrivacyPast.tsx"), privacy = read("client/src/pages/PrivacyPrior.tsx");
    let expected = shell(previousPrivacy);
    for (const [from, to] of privacyShellChanges) {
      expect(expected.split(from), from).toHaveLength(2);
      expected = expected.replace(from, to);
    }
    expect(shell(privacy)).toBe(expected);
    // Everything after the effective-date line and the note is the same: the AI paragraph and the rest do not change.
    expect(body(privacy).length).toBeGreaterThan(1000);
    expect(body(privacy)).toBe(body(previousPrivacy));
    // The Sites paragraph reads as it did at 2026-12-01.1; the companies paragraph ends where it did.
    expect(shell(privacy)).toContain(SITES);
    expect(privacy).toContain(`${RECORD} Your terms are shown only to a site whose job fits your offer on paper.\``);
    expect(privacy).not.toMatch(/agent key|AI agent|first looks at|suggest(ed)? answers|likely answers|we remind the side|four pages|your record on Blueprint, without/i);
    expect(privacy).toContain(`["After agreeing to meet", "${AFTER_TO} If the site and the company also agree`);
    // No new words state an amount, a price or a fee, or use a word the pages do not use.
    for (const [, to] of [...termsChanges, ...privacyShellChanges])
      expect(to.replace(/Blueprint charges no fee for and takes no percentage of any pilot or deployment\./, "").replace(/\$\{[A-Z_]+\}/g, ""))
        .not.toMatch(/[$€£¥]|\bUSD\b|dollars?|\bprice\b|\bfees?\b|\bpilot\b|introduc|vendor|integrator|\bOEM\b/i);
    expect(JSON.stringify([privacyPolicySections, capturePrivacyAnnex, rolePrivacyAnnex, betaRetentionSchedule, privacySubprocessorCategories]))
      .not.toMatch(/introduc/i);
    // The frozen pages keep the words they had: neither names a site's record or an agent.
    for (const file of ["client/src/pages/TermsPast.tsx", "client/src/pages/PrivacyPast.tsx"]) {
      expect(read(file)).not.toContain("your record on Blueprint, without your name or your address");
      expect(read(file)).not.toMatch(/AI agent|agent key/);
    }

    expect([PRIOR_TERMS_VERSION, PRIOR_PRIVACY_VERSION]).toEqual([DEPLOYMENT_RECORD_VERSION, DEPLOYMENT_RECORD_VERSION]);
    expect(DEPLOYMENT_RECORD_VERSION).toBe("2026-12-09.1");
    expect(legalEffectiveDate(PRIOR_TERMS_VERSION)).toBe("December 9, 2026");
    expect(legalEffectiveDate(PRIOR_PRIVACY_VERSION)).toBe("December 9, 2026");
    expect([PAST_TERMS_VERSION, PAST_PRIVACY_VERSION]).toEqual([FREE_FOR_ALL_TERMS_VERSION, MEET_WORDS_VERSION]);
    expect([BYGONE_TERMS_VERSION, BYGONE_PRIVACY_VERSION]).toEqual([NO_CHARGE_TERMS_VERSION, DESCRIBE_FIRST_VERSION]);
    expect([LAPSED_TERMS_VERSION, LAPSED_PRIVACY_VERSION]).toEqual([MEET_WORDS_VERSION, NO_TESTED_ANSWER_VERSION]);
    expect([EXPIRED_TERMS_VERSION, EXPIRED_PRIVACY_VERSION]).toEqual([DESCRIBE_FIRST_VERSION, COMPANY_APPLICATION_VERSION]);
    expect([RETIRED_TERMS_VERSION, RETIRED_PRIVACY_VERSION]).toEqual([NO_TESTED_ANSWER_VERSION, CITY_STATE_PRIVACY_VERSION]);
    expect([OUTDATED_TERMS_VERSION, OUTDATED_PRIVACY_VERSION]).toEqual([LIBRARY_MODEL_TERMS_VERSION, LAUNCH_COPY_VERSION]);
    expect([OBSOLETE_TERMS_VERSION, OBSOLETE_PRIVACY_VERSION]).toEqual([COMPANY_ESTIMATE_TERMS_VERSION, NO_EARLY_TRIAL_VERSION]);
    expect([DEFUNCT_TERMS_VERSION, DEFUNCT_PRIVACY_VERSION]).toEqual([COMPANY_APPLICATION_VERSION, NO_FACE_BLUR_VERSION]);
    expect([OUTMODED_TERMS_VERSION, OUTMODED_PRIVACY_VERSION]).toEqual([LAUNCH_COPY_VERSION, "2026-11-13.1"]);
    expect([ARCHAIC_TERMS_VERSION, ARCHAIC_PRIVACY_VERSION]).toEqual([NO_EARLY_TRIAL_VERSION, "2026-11-12.2"]);
    expect([ANTIQUATED_TERMS_VERSION, ANCIENT_TERMS_VERSION, PRIMEVAL_TERMS_VERSION]).toEqual([NO_FACE_BLUR_VERSION, "2026-11-12.2", "2026-11-12.1"]);
    // The two replaced pages are frozen under their own versions, and every other kept page moved one slot down byte for
    // byte: its digest is the one it had before the move.
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsPast.tsx"].version).toBe(FREE_FOR_ALL_TERMS_VERSION);
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyPast.tsx"].version).toBe(MEET_WORDS_VERSION);
    const kept: Array<[string, string, string]> = [
      ["TermsBygone.tsx", "2026-12-01.2", "776b8f9b0f79a72c28efc639c98719b4b6dc08b21357eddb301aed3ae7bdbad6"],
      ["TermsLapsed.tsx", "2026-12-01.1", "cc8e5af239a68fd6c2588bc6b1d23b9a9e2b51e5e8e87818532cd363bca95e65"],
      ["TermsExpired.tsx", "2026-11-29.1", "b4d3060cf5923fd81e6926f6c59fda95bbebc50604ecd1a778707f91e5dce969"],
      ["TermsRetired.tsx", "2026-11-25.2", "1151d1e951e682dc66e72ebbdf6fed110811998345ecee0b1eac14dfc108b27b"],
      ["TermsOutdated.tsx", "2026-11-23.4", "0b1354dee41a50061742c523651afe6b6ce29ba517a24ae6c1da773ad3d7a2cb"],
      ["TermsObsolete.tsx", "2026-11-23.3", "a95e0acdbc1904fa35ccf991a432a3202e854a374050d183fb1ba7f43628c1d1"],
      ["TermsDefunct.tsx", "2026-11-23.2", "546909384564aa1bc1a0aee7a56abc63fa347f1a7fc2ed00b2e7e7cd0a870b4b"],
      ["TermsOutmoded.tsx", "2026-11-21.1", "c34a330db07e8bebb525d5459a3eb86fb01b49e90a0af65b64e4f5b403bfe4dd"],
      ["TermsArchaic.tsx", "2026-11-19.1", "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771"],
      ["TermsAntiquated.tsx", "2026-11-17.1", "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9"],
      ["TermsAncient.tsx", "2026-11-12.2", "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231"],
      ["TermsPrimeval.tsx", "2026-11-12.1", "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27"],
      ["TermsEarlier.tsx", "2026-11-02.1", "37a4885464a275f5236ed3dd0edee9b148bbeea9bdc80b6ab7f7b9a4dfb8d7bb"],
      ["PrivacyBygone.tsx", "2026-11-29.1", "d62b61b733fc57316972b8992f82db981d9fc94b822c9796e9ccdd56f2d91dd2"],
      ["PrivacyLapsed.tsx", "2026-11-25.2", "2af4424c001d4f94b883ff40e630009c4ad3ed576d6eeb1a3fca451ad77c4ea1"],
      ["PrivacyExpired.tsx", "2026-11-23.2", "e07d8b3459933c9914f35b03d8bd95c8177296227a50c3038fe5d837ebaac4b9"],
      ["PrivacyRetired.tsx", "2026-11-23.1", "8ee31f21a7e98349814556e889de7f610114df60b3c06cbffa128cc274b784b4"],
      ["PrivacyOutdated.tsx", "2026-11-21.1", "ffda6e2de60e1a97f79321a688482a477bc4c01ff2c3c0923698b350e7917e93"],
      ["PrivacyObsolete.tsx", "2026-11-19.1", "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf"],
      ["PrivacyDefunct.tsx", "2026-11-17.1", "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229"],
      ["PrivacyOutmoded.tsx", "2026-11-13.1", "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099"],
      ["PrivacyArchaic.tsx", "2026-11-12.2", "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f"],
      ["PrivacyEarlier.tsx", "2026-11-02.1", "cad7fcac5cc1ec468ab74471a13a5e61a208b697deafd97b4039f01ab38eab3c"],
    ];
    for (const [file, version, sha256] of kept)
      expect(LEGAL_PAGE_DIGESTS[`client/src/pages/${file}` as keyof typeof LEGAL_PAGE_DIGESTS], file).toEqual({ version, sha256 });
  });

  // Owner, 2026-12-15 ("publish now"; the choices are recorded in `docs/legal/terms-and-privacy-fullshift-draft-2026-12-15.md`):
  // Terms and Privacy 2026-12-15.1 call the company Fullshift, "doing business as Fullshift" (1B), and name the website
  // "at tryblueprint.io or any address we move it to" (2B). Nothing else moves. The 2026-12-09.1 pages are frozen at
  // `TermsPrevious.tsx` and `PrivacyPrevious.tsx`, under the name Blueprint; every other kept page moved one slot down,
  // the same bytes.
  it("2026-12-15.1 renames the company and changes nothing else: the 2026-12-09.1 text with Blueprint made Fullshift", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const NAME = /Blueprint(?! Robotics, Inc\.)/g;
    // What a person reads, a line for each block: the legal entity's name, Blueprint Robotics, Inc., is not the service's.
    const lines = (node: ReturnType<typeof createElement>) => renderToStaticMarkup(node)
      .replace(/<\/(p|li|h[1-6]|tr|section|div|summary)>/g, "\n").replace(/<[^>]+>/g, " ")
      .replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .split("\n").map(line => line.replace(/\s+/g, " ").trim()).filter(Boolean);
    const TERMS_OPENING = "These Terms are an agreement between you and Blueprint Robotics, Inc., doing business as Fullshift (\u201cFullshift\u201d, \u201cwe\u201d), 6801 Burnet Rd, Austin, TX 78757. They apply to the Fullshift website, at tryblueprint.io or any address we move it to, the private job links we send and Fullshift accounts (the \u201cService\u201d). If you use the Service for a company, you accept these Terms on its behalf and confirm you are authorized to. If you do not agree, do not use the Service.";
    const PRIVACY_OPENING = "This policy explains how Blueprint Robotics, Inc., doing business as Fullshift (\u201cFullshift\u201d, \u201cwe\u201d), 6801 Burnet Rd, Austin, TX 78757, handles personal information on the Fullshift website, at tryblueprint.io or any address we move it to, in the private job links we send and in Fullshift accounts. Fullshift is responsible for that information.";
    const TERMS_OPENING_BEFORE = "These Terms are an agreement between you and Blueprint Robotics, Inc. (\u201cBlueprint\u201d, \u201cwe\u201d), 6801 Burnet Rd, Austin, TX 78757. They apply to tryblueprint.io, the private job links we send and Blueprint accounts (the \u201cService\u201d). If you use the Service for a company, you accept these Terms on its behalf and confirm you are authorized to. If you do not agree, do not use the Service.";
    const PRIVACY_OPENING_BEFORE = "This policy explains how Blueprint Robotics, Inc. (\u201cBlueprint\u201d, \u201cwe\u201d), 6801 Burnet Rd, Austin, TX 78757, handles personal information on tryblueprint.io, in the private job links we send and in Blueprint accounts. Blueprint is responsible for that information.";
    for (const [current, previous, startOfOpening, opening, before] of [
      [lines(createElement(TermsFormer)), lines(createElement(TermsPrior)), "These Terms are", TERMS_OPENING, TERMS_OPENING_BEFORE],
      [lines(createElement(PrivacyFormer)), lines(createElement(PrivacyPrior)), "This policy explains", PRIVACY_OPENING, PRIVACY_OPENING_BEFORE],
    ] as const) {
      const at = (page: readonly string[]) => page.findIndex(line => line.startsWith(startOfOpening));
      expect(at(current)).toBeGreaterThan(0);
      expect(at(previous)).toBeGreaterThan(0);
      // The opening says exactly this, now and before.
      expect(current[at(current)]).toBe(opening);
      expect(previous[at(previous)]).toBe(before);
      // Every block after the opening is the 2026-12-09.1 block with the service's name changed, and nothing else.
      expect(current.slice(at(current) + 1)).toEqual(previous.slice(at(previous) + 1).map(line => line.replace(NAME, "Fullshift")));
      expect(current.slice(at(current) + 1).join("\n")).not.toMatch(NAME);
    }
    // The sections, as data: the 2026-12-09.1 sections with the name changed, 22 times in the Terms (24 with the opening).
    const before = JSON.stringify(terms1209Sections);
    expect(before.split("Blueprint").length - 1).toBe(22);
    expect(JSON.stringify(terms1215Sections)).toBe(before.split("Blueprint").join("Fullshift"));
    expect(JSON.stringify(terms1215Sections)).not.toContain("Blueprint");
    // The Privacy Policy's sections, tables and sentences: its source from the first sentence to the page, name changed.
    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const previousPrivacy = shell(read("client/src/pages/PrivacyPrior.tsx"));
    // 14 in the text a person reads, one in a code comment; the opening and two sentences in the page are checked above.
    expect(previousPrivacy.split("Blueprint").length - 1).toBe(15);
    expect(shell(read("client/src/pages/PrivacyFormer.tsx"))).toBe(previousPrivacy.split("Blueprint").join("Fullshift"));
    // The sentences both pages say the same way keep every word but the name.
    expect(LIBRARY_MODEL_SENTENCE_BLUEPRINT.replace(NAME, "Fullshift")).toBe(LIBRARY_MODEL_SENTENCE);
    expect(COMPANY_USE_SENTENCE).toBe("A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it.");
    // The page text is written with the literal name, never read from `BRAND.name`: the digest pins the file's bytes.
    for (const file of ["Terms", "TermsOlder", "TermsFormer", "PrivacyFormer", "PrivacyOlder", "Privacy"]) expect(read(`client/src/pages/${file}.tsx`)).not.toMatch(/BRAND\b/);
    expect(read("client/src/pages/TermsFormer.tsx")).toContain('<SEO title="Terms of Service, previous version | Fullshift" description={`The previous version of the terms for using Fullshift, from ${COMPANY.legalName}.`}');
    expect(read("client/src/pages/PrivacyFormer.tsx")).toContain('<SEO title="Privacy Policy, previous version | Fullshift" description={`The previous version of how ${COMPANY.legalName} collects, uses and protects information.`}');
    // The versions: the 2026-12-09.1 pages are the previous pages, the rest of the chain moved one slot down.
    expect([FORMER_TERMS_VERSION, FORMER_PRIVACY_VERSION]).toEqual([FULLSHIFT_NAME_VERSION, FULLSHIFT_NAME_VERSION]);
    expect(FULLSHIFT_NAME_VERSION).toBe("2026-12-15.1");
    expect(legalEffectiveDate(FORMER_TERMS_VERSION)).toBe("December 15, 2026");
    expect(legalEffectiveDate(FORMER_PRIVACY_VERSION)).toBe("December 15, 2026");
    expect([PRIOR_TERMS_VERSION, PRIOR_PRIVACY_VERSION]).toEqual([DEPLOYMENT_RECORD_VERSION, DEPLOYMENT_RECORD_VERSION]);
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsPrior.tsx"].version).toBe(DEPLOYMENT_RECORD_VERSION);
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyPrior.tsx"].version).toBe(DEPLOYMENT_RECORD_VERSION);
    expect([PAST_TERMS_VERSION, PAST_PRIVACY_VERSION]).toEqual([FREE_FOR_ALL_TERMS_VERSION, MEET_WORDS_VERSION]);
    expect(ARCHAIC_PRIVACY_VERSION).toBe("2026-11-12.2");
    expect(PRIMEVAL_TERMS_VERSION).toBe("2026-11-12.1");
    // Every kept page moved one slot down byte for byte: its digest is the one it had before the move.
    const moved: Array<[string, string]> = [
      ["TermsPast.tsx", "7028bb3943c775f540c4612767f05433e2f8999416d40f8f117ba160838e33a1"],
      ["TermsBygone.tsx", "776b8f9b0f79a72c28efc639c98719b4b6dc08b21357eddb301aed3ae7bdbad6"],
      ["TermsLapsed.tsx", "cc8e5af239a68fd6c2588bc6b1d23b9a9e2b51e5e8e87818532cd363bca95e65"],
      ["TermsExpired.tsx", "b4d3060cf5923fd81e6926f6c59fda95bbebc50604ecd1a778707f91e5dce969"],
      ["TermsRetired.tsx", "1151d1e951e682dc66e72ebbdf6fed110811998345ecee0b1eac14dfc108b27b"],
      ["TermsOutdated.tsx", "0b1354dee41a50061742c523651afe6b6ce29ba517a24ae6c1da773ad3d7a2cb"],
      ["TermsObsolete.tsx", "a95e0acdbc1904fa35ccf991a432a3202e854a374050d183fb1ba7f43628c1d1"],
      ["TermsDefunct.tsx", "546909384564aa1bc1a0aee7a56abc63fa347f1a7fc2ed00b2e7e7cd0a870b4b"],
      ["TermsOutmoded.tsx", "c34a330db07e8bebb525d5459a3eb86fb01b49e90a0af65b64e4f5b403bfe4dd"],
      ["TermsArchaic.tsx", "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771"],
      ["TermsAntiquated.tsx", "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9"],
      ["TermsAncient.tsx", "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231"],
      ["TermsPrimeval.tsx", "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27"],
      ["PrivacyPast.tsx", "972eb16c4d43b3c9df38bf693e71688e7c7c59bb09febf141492ac6ff4f598c0"],
      ["PrivacyBygone.tsx", "d62b61b733fc57316972b8992f82db981d9fc94b822c9796e9ccdd56f2d91dd2"],
      ["PrivacyLapsed.tsx", "2af4424c001d4f94b883ff40e630009c4ad3ed576d6eeb1a3fca451ad77c4ea1"],
      ["PrivacyExpired.tsx", "e07d8b3459933c9914f35b03d8bd95c8177296227a50c3038fe5d837ebaac4b9"],
      ["PrivacyRetired.tsx", "8ee31f21a7e98349814556e889de7f610114df60b3c06cbffa128cc274b784b4"],
      ["PrivacyOutdated.tsx", "ffda6e2de60e1a97f79321a688482a477bc4c01ff2c3c0923698b350e7917e93"],
      ["PrivacyObsolete.tsx", "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf"],
      ["PrivacyDefunct.tsx", "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229"],
      ["PrivacyOutmoded.tsx", "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099"],
      ["PrivacyArchaic.tsx", "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f"],
    ];
    for (const [file, sha256] of moved) expect(LEGAL_PAGE_DIGESTS[`client/src/pages/${file}` as keyof typeof LEGAL_PAGE_DIGESTS].sha256, file).toBe(sha256);
  });

  // Owner, 2026-12-16 ("yes approve the terms sentence"; recorded in `docs/legal/terms-rates-before-posting-2026-12-16.md`):
  // Terms 2026-12-16.1 replace one sentence of the company section and change nothing else. It goes with offer statement
  // `deployment-offer-2026-12-16.6` (owner, 2026-12-16: "new one"). The Privacy Policy does not change. The 2026-12-15.1
  // Terms are frozen at `TermsPrevious.tsx`; every other kept Terms page moved one slot down, the same bytes.
  it("Terms 2026-12-16.1 replace exactly one sentence of the company section; the Privacy Policy and its pages do not change", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const FROM = "Your terms are shown only to a site whose job fits your offer.";
    const TO = "Your terms are shown to a site whose job fits your offer. If you publish under the current offer statement, anyone who describes a job of a kind you take also sees them, before or after they post it.";
    const COMPANY_SECTION = "4. For deployment companies";
    // The sections, as data: the 2026-12-15.1 sections with that one sentence replaced, once, and nothing else.
    const before = JSON.stringify(terms1215Sections);
    expect(before.split(FROM)).toHaveLength(2);
    expect(JSON.stringify(terms1216Sections)).toBe(before.split(FROM).join(TO));
    expect(JSON.stringify(terms1216Sections)).not.toContain(FROM);
    // It sits in the company section's offer item, where the sentence it replaces sat; every other section is the same.
    const items = (sections: typeof terms1216Sections) => sections.find(section => section.title === COMPANY_SECTION)?.items ?? [];
    expect(items(terms1216Sections).filter(item => item.includes(TO))).toHaveLength(1);
    expect(items(terms1216Sections).findIndex(item => item.includes(TO))).toBe(items(terms1215Sections).findIndex(item => item.includes(FROM)));
    expect(terms1216Sections.map(section => section.title)).toEqual(terms1215Sections.map(section => section.title));
    for (const section of terms1216Sections.filter(section => section.title !== COMPANY_SECTION))
      expect(section, section.title).toEqual(terms1215Sections.find(other => other.title === section.title));
    // No amount, currency, date or banned page word in the new sentence.
    expect(TO).not.toMatch(/[$€£¥]|\d|USD|dollar|\bfee|\bprice\b|\bpilot|introduc|guarantee|certif/i);
    // What a person reads: the 2026-12-15.1 page from the opening on, with that sentence replaced.
    const lines = (node: ReturnType<typeof createElement>) => renderToStaticMarkup(node)
      .replace(/<\/(p|li|h[1-6]|tr|section|div|summary)>/g, "\n").replace(/<[^>]+>/g, " ")
      .replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .split("\n").map(line => line.replace(/\s+/g, " ").trim()).filter(Boolean);
    const current = lines(createElement(TermsOlder)), previous = lines(createElement(TermsFormer));
    const at = (page: readonly string[]) => page.findIndex(line => line.startsWith("These Terms are"));
    expect(at(current)).toBeGreaterThan(0);
    expect(current.slice(at(current))).toEqual(previous.slice(at(previous)).map(line => line.split(FROM).join(TO)));
    expect(previous.slice(at(previous)).filter(line => line.includes(FROM))).toHaveLength(1);
    // The source of the sections is the 2026-12-15.1 source with that sentence replaced, byte for byte.
    const sections = (source: string) => source.slice(source.indexOf("Section[] = ["), source.indexOf("export default function"));
    expect(sections(read("client/src/pages/TermsOlder.tsx"))).toBe(sections(read("client/src/pages/TermsFormer.tsx")).split(FROM).join(TO));
    // The Privacy Policy kept 2026-12-15.1; since 2026-12-23.1 it is a kept page, now at `PrivacyOlder.tsx`.
    expect([FORMER_PRIVACY_VERSION, PRIOR_PRIVACY_VERSION]).toEqual([FULLSHIFT_NAME_VERSION, DEPLOYMENT_RECORD_VERSION]);
    // The versions: Terms 2026-12-16.1, the previous Terms since 2026-12-23.2; the 2026-12-15.1 Terms sit one slot below.
    expect(OLDER_TERMS_VERSION).toBe(RATES_BEFORE_POSTING_TERMS_VERSION);
    expect(RATES_BEFORE_POSTING_TERMS_VERSION).toBe("2026-12-16.1");
    expect(legalEffectiveDate(OLDER_TERMS_VERSION)).toBe("December 16, 2026");
    expect(FORMER_TERMS_VERSION).toBe(FULLSHIFT_NAME_VERSION);
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsFormer.tsx"].version).toBe(FULLSHIFT_NAME_VERSION);
    expect([PRIOR_TERMS_VERSION, PAST_TERMS_VERSION, PRIMEVAL_TERMS_VERSION]).toEqual([DEPLOYMENT_RECORD_VERSION, FREE_FOR_ALL_TERMS_VERSION, "2026-11-12.1"]);
    // Every kept Terms page moved one slot down byte for byte: its digest is the one it had before the move. No Privacy
    // page moved.
    const moved: Array<[string, string, string]> = [
      ["TermsPrior.tsx", "2026-12-09.1", "2866ccf696178f81ccfc3f6acfd50f2ebc7c96217c2fa7e70196623940adee89"],
      ["TermsPast.tsx", "2026-12-08.1", "7028bb3943c775f540c4612767f05433e2f8999416d40f8f117ba160838e33a1"],
      ["TermsBygone.tsx", "2026-12-01.2", "776b8f9b0f79a72c28efc639c98719b4b6dc08b21357eddb301aed3ae7bdbad6"],
      ["TermsLapsed.tsx", "2026-12-01.1", "cc8e5af239a68fd6c2588bc6b1d23b9a9e2b51e5e8e87818532cd363bca95e65"],
      ["TermsExpired.tsx", "2026-11-29.1", "b4d3060cf5923fd81e6926f6c59fda95bbebc50604ecd1a778707f91e5dce969"],
      ["TermsRetired.tsx", "2026-11-25.2", "1151d1e951e682dc66e72ebbdf6fed110811998345ecee0b1eac14dfc108b27b"],
      ["TermsOutdated.tsx", "2026-11-23.4", "0b1354dee41a50061742c523651afe6b6ce29ba517a24ae6c1da773ad3d7a2cb"],
      ["TermsObsolete.tsx", "2026-11-23.3", "a95e0acdbc1904fa35ccf991a432a3202e854a374050d183fb1ba7f43628c1d1"],
      ["TermsDefunct.tsx", "2026-11-23.2", "546909384564aa1bc1a0aee7a56abc63fa347f1a7fc2ed00b2e7e7cd0a870b4b"],
      ["TermsOutmoded.tsx", "2026-11-21.1", "c34a330db07e8bebb525d5459a3eb86fb01b49e90a0af65b64e4f5b403bfe4dd"],
      ["TermsArchaic.tsx", "2026-11-19.1", "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771"],
      ["TermsAntiquated.tsx", "2026-11-17.1", "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9"],
      ["TermsAncient.tsx", "2026-11-12.2", "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231"],
      ["TermsPrimeval.tsx", "2026-11-12.1", "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27"],
      ["TermsEarlier.tsx", "2026-11-02.1", "37a4885464a275f5236ed3dd0edee9b148bbeea9bdc80b6ab7f7b9a4dfb8d7bb"],
      ["PrivacyPrior.tsx", "2026-12-09.1", "76e7530988918b0e74239ee6d3be41d2704ed8f1173c73c9ec28d3bf311db3c1"],
      ["PrivacyPast.tsx", "2026-12-01.1", "972eb16c4d43b3c9df38bf693e71688e7c7c59bb09febf141492ac6ff4f598c0"],
      ["PrivacyArchaic.tsx", "2026-11-12.2", "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f"],
      ["PrivacyEarlier.tsx", "2026-11-02.1", "cad7fcac5cc1ec468ab74471a13a5e61a208b697deafd97b4039f01ab38eab3c"],
    ];
    for (const [file, version, sha256] of moved)
      expect(LEGAL_PAGE_DIGESTS[`client/src/pages/${file}` as keyof typeof LEGAL_PAGE_DIGESTS], file).toEqual({ version, sha256 });
  });

  // Owner, 2026-12-22 ("no banner in the US", "analytics and Meta ads", "switch on"): Privacy 2026-12-23.1 says that website
  // analytics and Meta advertising measurement start on for a visitor in the United States and stay off everywhere else until
  // allowed, and names the Meta Pixel as a provider. Nothing about accounts, jobs, footage or AI changes, and neither do the
  // Terms. The 2026-12-15.1 page is frozen at `PrivacyPrevious.tsx`; every other kept Privacy page moved one slot down.
  it("Privacy 2026-12-23.1 changes only what it says of website measurement; the Terms and their pages do not change", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const current = read("client/src/pages/PrivacyOlder.tsx"), previous = read("client/src/pages/PrivacyFormer.tsx");
    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ").split("\n");
    const before = shell(previous), after = shell(current);
    // The sections and tables: the changed lines are the choices, two California rows, the measurement providers and their one
    // exception to "not for its own purposes".
    const gone = before.filter(line => !after.includes(line)), added = after.filter(line => !before.includes(line));
    expect(gone.map(line => line.trim().slice(0, 34))).toEqual(["`Depending on where you live, you c", '["Sharing for advertising", "If you',
      '["Global Privacy Control", "If your', 'category: "Analytics and error mon', '["Google Analytics", "Website analy', '["PostHog", "Product analytics, wit',
      '"Each provider receives only what i'].map(start => start.slice(0, 34)));
    expect(added).toHaveLength(gone.length + 1);
    expect(added.join("\n")).toContain('["Meta Pixel", "Measuring which of our ads on Meta work, only while Meta advertising measurement is on.');
    // The page: the cookies section, and one sentence before the providers.
    const body = (source: string) => source.slice(source.indexOf("{privacyPolicySections.map"));
    const cookies = (source: string) => source.slice(source.indexOf("<h2>Cookies and similar technologies</h2>"), source.indexOf("<h2>Who we share it with</h2>"));
    const said = cookies(current).replace(/\s+/g, " ");
    expect(said).toContain("If your device is set to a United States time zone, website analytics and Meta advertising measurement start on when you visit, and you can turn them off at any time. Everywhere else they stay off until you allow them.");
    expect(said).toContain("If your browser sends a Global Privacy Control or Do Not Track signal, we keep both off.");
    expect(said).toContain("We do not record sessions.");
    expect(current).not.toContain("pre-selected");
    const META = " Meta also\n          uses what the Meta Pixel sends under its own privacy policy.\n";
    expect(body(current).split(META)).toHaveLength(2);
    expect(body(current).replace(cookies(current), "").replace(META, "\n")).toBe(body(previous).replace(cookies(previous), ""));
    expect([OLDER_PRIVACY_VERSION, FORMER_PRIVACY_VERSION]).toEqual([US_MEASUREMENT_PRIVACY_VERSION, FULLSHIFT_NAME_VERSION]);
    expect(US_MEASUREMENT_PRIVACY_VERSION).toBe("2026-12-23.1");
    expect(legalEffectiveDate(OLDER_PRIVACY_VERSION)).toBe("December 23, 2026");
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyFormer.tsx"].version).toBe(FULLSHIFT_NAME_VERSION);
    // The kept pages moved byte for byte (their digests are in the 2026-12-15.1 test above, at the slots they have now).
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyPrior.tsx"]).toEqual({ version: DEPLOYMENT_RECORD_VERSION,
      sha256: "76e7530988918b0e74239ee6d3be41d2704ed8f1173c73c9ec28d3bf311db3c1" });
  });

  // Owner, 2026-12-23 ("Yes, legally renamed"; "Yes, with Inc."): Terms and Privacy 2026-12-23.2 name the company by its new
  // registered name, Fullshift Robotics, Inc., and change nothing else. The kept pages go on naming it as it was called when
  // they were agreed. Terms 2026-12-16.1 and Privacy 2026-12-23.1 are frozen at `*Previous.tsx`; every other kept page moved
  // one slot down, the same bytes (the tests above read each one at its new slot, by the digest it had).
  it("2026-12-23.2 changes only the company's registered name; every kept page still says the name it was agreed under", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const WAS = "Blueprint Robotics, Inc.", NOW = "Fullshift Robotics, Inc.";
    const page = (node: ReturnType<typeof createElement>) => renderToStaticMarkup(node);
    // What a person reads, from the opening sentence to the end of the page, and how often it names the company.
    for (const [current, previous, opening] of [
      [page(createElement(TermsPrevious)), page(createElement(TermsOlder)), "These Terms are an agreement between you and "],
      [page(createElement(PrivacyRegistered)), page(createElement(PrivacyOlder)), "This policy explains how "],
    ] as const) {
      const from = (html: string) => html.slice(html.indexOf(opening));
      expect(from(current).startsWith(`${opening}${NOW}, doing business as Fullshift`)).toBe(true);
      expect(from(previous).startsWith(`${opening}${WAS}, doing business as Fullshift`)).toBe(true);
      expect(from(current)).toBe(from(previous).split(WAS).join(NOW));
      expect(from(current).split(NOW)).toHaveLength(3);
      expect(current).not.toContain("Blueprint");
      expect(previous).not.toContain(NOW);
    }
    // The sections and tables, as written.
    expect(read("client/src/pages/TermsPrevious.tsx")).toContain("previousTermsSections");
    expect(terms1232Sections).toEqual(terms1216Sections);
    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    expect(shell(read("client/src/pages/PrivacyRegistered.tsx"))).toBe(shell(read("client/src/pages/PrivacyOlder.tsx")));
    // The kept pages read `COMPANY.legalName` when they are shown, which their digests cannot see: it stays the old name.
    expect([COMPANY.legalName, COMPANY.registeredName]).toEqual([WAS, NOW]);
    for (const file of Object.keys(LEGAL_PAGE_DIGESTS)) {
      // The pages agreed under the registered name: both current ones, Privacy 2027-01-02.1 and 2027-01-02.2, and both 2026-12-23.2.
      const source = read(file), current = /\/(Terms|Privacy|TermsPrevious|PrivacyPrevious|PrivacyRegistered|TermsAnnouncedWebsite|PrivacyAnnouncedLocation|PrivacyAnnouncedVideo)\.tsx$/.test(file);
      expect(source.includes(current ? "COMPANY.legalName" : "COMPANY.registeredName"), file).toBe(false);
      expect(source.includes(current ? "COMPANY.registeredName" : "COMPANY.legalName"), file).toBe(true);
    }
    // The versions: one id for both documents, in force at once.
    expect([PREVIOUS_TERMS_VERSION, LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyRegistered.tsx"].version]).toEqual([REGISTERED_NAME_VERSION, REGISTERED_NAME_VERSION]);
    expect(REGISTERED_NAME_VERSION).toBe("2026-12-23.2");
    expect(legalEffectiveDate(REGISTERED_NAME_VERSION)).toBe("December 23, 2026");
    expect([OLDER_TERMS_VERSION, OLDER_PRIVACY_VERSION]).toEqual([RATES_BEFORE_POSTING_TERMS_VERSION, US_MEASUREMENT_PRIVACY_VERSION]);
  });

  // Owner, 2026-12-24 ("collect approximate country, state and city with appropriate privacy disclosures"): Privacy
  // 2027-01-02.1 adds one paragraph to the cookies section, published ahead of January 2, 2027. Owner, 2026-12-24 (fewer
  // emails): the same versions stop promising an email before a material change, in "Changes to this policy" and Terms
  // section 11, and promise a notice on the website. Owner, 2026-12-24 ("Switch simulation off"): before either version was
  // released, their words on simulations changed too: each one is listed below, whole, and one row is added. Nothing else
  // changes. The 2026-12-23.2 pages are frozen at `*Previous.tsx`; every older kept page moved one slot down, the same bytes.
  it("2027-01-02.1 adds the approximate location paragraph, swaps the email promise for a website notice, says we no longer build simulations and changes nothing else", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const current = read("client/src/pages/PrivacyAnnouncedLocation.tsx"), previous = read("client/src/pages/PrivacyRegistered.tsx");
    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const EMAIL = "email account holders before a material change takes effect";
    const NOTICE = "show a notice on the website before a material change takes effect";
    // Every change of words on simulations, before and after. Each "before" must be on the previous page.
    type Rewording = readonly (readonly [before: string, after: string])[];
    const reworded = (page: string, changes: Rewording) => changes.reduce((words, [before, after]) => {
      expect(words, before).toContain(before);
      return words.split(before).join(after);
    }, page);
    const BOTH: Rewording = [
      ["we share it without its sound, and any simulation we build from it.", "we share it without its sound."],
      ["we still blur faces in the frames we send to World Labs", "we still blur faces in any frames we send to World Labs"],
    ];
    const TERMS_WORDS: Rewording = [...BOTH,
      ["A video is optional: the site can add one", "A video is optional and is for deployment companies to look at: the site can add one"],
      ["most likely fit, a simulation of the site with the job's object in it when one is built, and what counts as the job done if the site tells us. A deployment company can ask for a simulation on a job that has a video. Fullshift does not test any robot in the simulation. Once the simulation can be downloaded, a deployment company may test its own robot in it, using its own tools.",
        "most likely fit, and what counts as the job done if the site tells us. Fullshift no longer builds simulations of sites, and no longer offers or shows them to sites or deployment companies. A simulation a deployment company downloaded earlier is still part of the job, under the same limits: it may test its own robot in it, using its own tools."],
      ["A simulation is a bounded estimate. It is not a physical test, a safety assessment, or a guarantee of how a robot will perform at a real site, and it does not certify physical performance or safety.",
        "Our first look is a bounded estimate, and so is a simulation downloaded earlier. Neither is a physical test, a safety assessment, or a guarantee of how a robot will perform at a real site, and neither certifies physical performance or safety."],
      ["derived frames to draft the job description and build the simulation.", "derived frames to check the recording, draft the job description and see which robots could fit."],
      ["to make the job packet and the simulation, show you", "to make the job packet, show you"],
      ["and the simulations, their files and the reports we create", "and the simulations we built, their files and the reports we create"],
    ];
    const PRIVACY_WORDS: Rewording = [...BOTH,
      ["A video is optional. When a site films its job,", "A video is optional and is for deployment companies to look at. When a site films its job,"],
      ["use the footage to draft and check the job description and to build the simulation.", "use the footage to check it, to draft and check the job description and to see which robots could fit."],
      ["processing providers, World Labs included, receive the footage", "processing providers, Google included, receive the footage"],
      ["to draft the job description and build the simulation; to share", "to draft the job description and see which robots could fit; to share"],
      ["use your recording to draft and check the job description and to build the simulation.", "use your recording to check it, to draft and check the job description and to see which robots could fit."],
      ["The simulation, the answers deployment companies gave,", "Any simulation we built before January 2, 2027, the answers deployment companies gave,"],
      ["to draft the job description and prepare the simulation,", "to draft the job description and see which robots could fit,"],
      ["to draft and check the job description and to find what the simulation needs", "to check the footage, to draft and check the job description and to see which robots could fit"],
      ["Outlining objects and areas in site footage, with its sound removed, to prepare the simulation", "Only for simulations started before January 2, 2027: outlining objects and areas in site footage, with its sound removed"],
      ["Rebuilding a work area as a 3D scene", "Only for simulations started before January 2, 2027: rebuilding a work area as a 3D scene"],
      ["Cloud GPU servers that build and check simulations", "Only for simulations started before January 2, 2027: cloud GPU servers that build and check them"],
    ];
    // Two sentences the page writes outside its lists.
    const PRIVACY_PAGE_WORDS: Rewording = [...PRIVACY_WORDS,
      ["if it has one, any simulation and what counts as the job done", "if it has one, and what counts as the job done"],
      ["listed above to build simulations and sort incoming requests.", "listed above to sort incoming requests."],
    ];
    // The one new row says what happened to footage used for a simulation, how long one is kept and how it goes.
    const SIMULATIONS = "We no longer build simulations of sites, and we no longer offer or show them to sites or deployment companies. If we built one from your footage before January 2, 2027, we and the listed processing providers used the footage, with its sound removed, or frames from it, to do that. We keep it for 365 days after the job closes or the contract ends. If you withdraw your job, our deletion process removes it with the footage. A copy a deployment company saved earlier stays under the same limits as the rest of your job.";
    const sourceRow = `  ["Simulations", "${SIMULATIONS}"],\n`, shownRow = `<div><dt>Simulations</dt><dd>${SIMULATIONS}</dd></div>`;
    expect(shell(current).split(sourceRow)).toHaveLength(2);
    expect(shell(current).replace(sourceRow, "")).toBe(reworded(shell(previous), PRIVACY_WORDS));
    const text = (node: ReturnType<typeof createElement>) => renderToStaticMarkup(node).replace(/\s+/g, " ").replace(/&#x27;/g, "'");
    const from = (html: string) => html.slice(html.indexOf("This policy explains how "));
    const added = "<p>While website analytics is on, we use your IP address to work out roughly where a visit comes from: the country, the state and the city, never your exact location. We look this up on our own servers. We keep the country, state and city with the visit record for 30 days, and we do not keep the IP address with it. We also use the address to tell people from automated visits.</p>";
    const from2 = (html: string) => html.slice(html.indexOf("These Terms are an agreement "));
    const now = from(text(createElement(PrivacyAnnouncedLocation))), before = from(text(createElement(PrivacyRegistered)));
    expect(now.split(added)).toHaveLength(2);
    expect(before).toContain(`and ${EMAIL}.`);
    expect(now.split(shownRow)).toHaveLength(2);
    expect(now.replace(added, "").replace(shownRow, "")).toBe(reworded(before.replace(EMAIL, NOTICE), PRIVACY_PAGE_WORDS));
    // It follows the paragraph about what website analytics counts.
    expect(now.slice(0, now.indexOf(added))).toMatch(/Website analytics counts visits.*We do not record sessions\.<\/p>$/);
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyRegistered.tsx"].version).toBe(REGISTERED_NAME_VERSION);
    expect(VISIT_LOCATION_PRIVACY_VERSION).toBe("2027-01-02.1");
    expect(legalEffectiveDate(VISIT_LOCATION_PRIVACY_VERSION)).toBe("January 2, 2027");
    expect(ARCHAIC_PRIVACY_VERSION).toBe("2026-11-12.2");
    // The Terms: one sentence of section 11, and the words on simulations.
    const terms = from2(text(createElement(TermsAnnouncedWebsite))), termsBefore = from2(text(createElement(TermsPrevious)));
    expect(termsBefore).toContain(`and ${EMAIL}.`);
    expect(terms).toBe(reworded(termsBefore.replace(EMAIL, NOTICE), TERMS_WORDS));
    // Neither page still says we build, offer or share one.
    expect(`${now}${terms}`).not.toMatch(/ask for a simulation|(?<!no longer )build(?:s|ing)? (?:the |a )?simulation|simulation we build|prepare the simulation/i);
    expect(`${now}${terms}`).not.toContain("email account holders");
    expect([LEGAL_PAGE_DIGESTS["client/src/pages/TermsAnnouncedWebsite.tsx"].version, PREVIOUS_TERMS_VERSION]).toEqual([WEBSITE_NOTICE_TERMS_VERSION, REGISTERED_NAME_VERSION]);
    expect(WEBSITE_NOTICE_TERMS_VERSION).toBe(VISIT_LOCATION_PRIVACY_VERSION);
    expect(PRIMEVAL_TERMS_VERSION).toBe("2026-11-12.1");
  });

  // Owner, 2026-12-24 ("Approve the new sentence"): a video added to the check on the home page is never shown to a company, so
  // the sentence names the video on a posted job. 2027-01-02.1 had been public for a few hours by then: its Privacy Policy is
  // frozen at `PrivacyAnnouncedLocation.tsx`, and no other page moves. The Terms do not change: their sentence says it of the
  // site that posts a job.
  it("Privacy 2027-01-02.2 changes exactly one sentence of 2027-01-02.1; the Terms do not change", () => {
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    const WAS = "A video is optional and is for deployment companies to look at.";
    const NOW = "A video on a posted job is optional and is for deployment companies to look at.";
    const shell = (source: string) => source.slice(source.indexOf("SHARING_SENTENCE ="), source.indexOf("export default function"))
      .replace(/^export const /gm, "const ");
    const current = read("client/src/pages/PrivacyAnnouncedVideo.tsx"), announced = read("client/src/pages/PrivacyAnnouncedLocation.tsx");
    expect(shell(announced).split(WAS)).toHaveLength(2);
    expect(shell(current)).toBe(shell(announced).replace(WAS, NOW));
    // Everything a person reads, from the opening sentence to the end of the page.
    const page = (node: ReturnType<typeof createElement>) => {
      const html = renderToStaticMarkup(node);
      return html.slice(html.indexOf("This policy explains how "));
    };
    expect(page(createElement(PrivacyAnnouncedLocation)).split(WAS)).toHaveLength(2);
    expect(page(createElement(PrivacyAnnouncedVideo))).toBe(page(createElement(PrivacyAnnouncedLocation)).replace(WAS, NOW));
    expect(renderToStaticMarkup(createElement(PrivacyAnnouncedLocation)))
      .toContain("Version 2027-01-02.1, announced for January 2, 2027. It never took effect.");
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyRegistered.tsx"].version).toBe(REGISTERED_NAME_VERSION);
    expect(POSTED_VIDEO_PRIVACY_VERSION).toBe("2027-01-02.2");
    expect(legalEffectiveDate(POSTED_VIDEO_PRIVACY_VERSION)).toBe("January 2, 2027");
    expect(WEBSITE_NOTICE_TERMS_VERSION).toBe("2027-01-02.1");
    expect(LEGAL_PAGE_DIGESTS["client/src/pages/TermsAnnouncedWebsite.tsx"].version).toBe(WEBSITE_NOTICE_TERMS_VERSION);
  });

  // Owner, 2026-12-28 (see who used an outreach link; in force the same day): the sentences in
  // `docs/legal/privacy-2026-12-28-changes.md`, and nothing else. 2027-01-02.2 is frozen at `PrivacyAnnouncedVideo.tsx`.
  it("Privacy 2026-12-28.1 changes only the listed sentences of 2027-01-02.2; the Terms do not change", () => {
    const words = (node: ReturnType<typeof createElement>) => {
      const html = renderToStaticMarkup(node).replace(/\s+/g, " ").replace(/&#x27;/g, "'");
      return html.slice(html.indexOf("This policy explains how "));
    };
    const changes: ReadonlyArray<readonly [anchor: string, replacement: string]> = [
      ["Stripe holds the records of payments made before the free beta. ", "Stripe holds the records of payments made before the free beta. When you check a job on our website, we keep your description, the result and any video you add, without its sound. No deployment company sees a check. "],
      ["errors the website runs into. ", "errors the website runs into. When we email you a personal link to our website, we keep the address we sent it to and record when the link is first opened, when someone first types, presses the check button, sees a result or signs up on that visit, and when the link was last used. Our staff see this, so they know whether the link was used and whether to write to you again. We do not record what is typed before it is sent. If you forward the link, or an email security tool opens it, that shows as your link being used. "],
      ["to set up your job or account; ", "to set up your job or account; to check a job you describe on our website, for which OpenAI reads your description and what your video shows, and Google Gemini reads the video; to learn from the job checks we keep what sites need, and to improve them; "],
      ["so we can improve it; ", "so we can improve it; to see whether the personal links we email are used; "],
      ["is the optional marketing cookies described below, which are off unless you turn them on.", "is Meta advertising measurement, described below. It starts on for visitors in the United States, and you can turn it off at any time."],
      ["We leave out what you type, your email address, your video and private links. We do not record sessions.</p>", "Website analytics and Meta advertising measurement leave out what you type, your email address, your video and private links. We do not record sessions.</p><p>A personal link we email to one address is separate. While website analytics is on in the browser that opens it, we record the steps taken with that link, as \u201cWhat we collect\u201d says, beside the address we sent it to. We keep those records on our own servers and do not send them to Google Analytics, PostHog or Meta. \u201cTurn all off\u201d stops this. A job check you send from that page is still linked to the email the link came in.</p>"],
      // Now in force before January 2, so the paragraph says when it starts.
      ["<p>While website analytics is on, we use your IP address", "<p>From January 2, 2027, while website analytics is on, we use your IP address"],
      ["<div><dt>Support and privacy requests</dt>", "<div><dt>Personal links we email</dt><dd>365 days after we made the link. The address we sent the link to, our own label for the message, and when the link was opened and used. We delete it sooner if you ask.</dd></div><div><dt>Job checks on our website</dt><dd>One year after the check. The description, the result, technical details and any video the check used, without its sound. A video no check used is deleted after one day. We delete a check sooner if you ask and we can find it.</dd></div><div><dt>Support and privacy requests</dt>"],
    ];
    let expected = words(createElement(PrivacyAnnouncedVideo));
    for (const [anchor, replacement] of changes) {
      expect(expected.split(anchor), anchor).toHaveLength(2);
      expected = expected.replace(anchor, () => replacement);
    }
    expect(words(createElement(PrivacyPrevious))).toBe(expected);
    expect(renderToStaticMarkup(createElement(PrivacyAnnouncedVideo)))
      .toContain("Version 2027-01-02.2, announced for January 2, 2027. It never took effect.");
    expect([PREVIOUS_PRIVACY_VERSION, LEGAL_PAGE_DIGESTS["client/src/pages/PrivacyRegistered.tsx"].version]).toEqual([PERSONAL_LINKS_PRIVACY_VERSION, REGISTERED_NAME_VERSION]);
    expect(PERSONAL_LINKS_PRIVACY_VERSION).toBe("2026-12-28.1");
    expect(legalEffectiveDate(PREVIOUS_PRIVACY_VERSION)).toBe("December 28, 2026");
    expect(WEBSITE_NOTICE_TERMS_VERSION).toBe("2027-01-02.1");
  });

  it("moves only the website and contact addresses, keeping all original words and dates on record", () => {
    expect([TERMS_VERSION, PRIVACY_VERSION]).toEqual([CONTACT_TERMS_VERSION, CONTACT_PRIVACY_VERSION]);
    expect([TERMS_VERSION, PRIVACY_VERSION]).toEqual(["2027-01-02.3", "2026-12-29.1"]);
    expect(legalEffectiveDate(TERMS_VERSION)).toBe(legalEffectiveDate(WEBSITE_NOTICE_TERMS_VERSION));
    expect(PREVIOUS_PRIVACY_VERSION).toBe(PERSONAL_LINKS_PRIVACY_VERSION);
    for (const key of ["hello", "support", "privacy", "legal"] as const) {
      expect(COMPANY.emails[key]).toBe(`${key}@tryblueprint.io`);
      expect(COMPANY.contacts[key]).toBe(`${key}@fullshift.us`);
    }
    const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");
    // Restore only the addresses in each new source. The exact pre-move digest must still match.
    for (const [name, oldSha] of [
      ["Terms", "e6d38d5288b2c7c9ce6c02a066ae9ad7df7f192061114ae3552572f786a4da71"],
      ["Privacy", "6a2fbabdfd544ea6816617e5667ef48c0ad9d1ac6b7476bb80dbff1f99376767"],
    ]) {
      const original = read(`client/src/pages/${name}.tsx`).replaceAll("COMPANY.contacts.", "COMPANY.emails.")
        .replace("at fullshift.us or any address", "at tryblueprint.io or any address");
      expect(createHash("sha256").update(original).digest("hex")).toBe(oldSha);
    }
    for (const [current, earlier, opening] of [
      [Terms, TermsAnnouncedWebsite, "These Terms are an agreement"],
      [Privacy, PrivacyPrevious, "This policy explains how"],
    ] as const) {
      const html = renderToStaticMarkup(createElement(current));
      const old = renderToStaticMarkup(createElement(earlier));
      expect(html).not.toMatch(/blueprint|mechlist/i);
      expect(old).toContain("tryblueprint.io");
      expect(html).toContain(opening);
      expect(html.slice(html.indexOf(opening))).toBe(old.slice(old.indexOf(opening)).replaceAll("tryblueprint.io", "fullshift.us"));
    }
  });

  it("each digest was recorded against the version now in force for its page", () => {
    expect({ terms: TERMS_VERSION, privacy: PRIVACY_VERSION, previousTerms: PREVIOUS_TERMS_VERSION, previousPrivacy: PREVIOUS_PRIVACY_VERSION,
      olderTerms: OLDER_TERMS_VERSION, olderPrivacy: OLDER_PRIVACY_VERSION, formerTerms: FORMER_TERMS_VERSION, formerPrivacy: FORMER_PRIVACY_VERSION,
      priorTerms: PRIOR_TERMS_VERSION, priorPrivacy: PRIOR_PRIVACY_VERSION, pastTerms: PAST_TERMS_VERSION, pastPrivacy: PAST_PRIVACY_VERSION,
      bygoneTerms: BYGONE_TERMS_VERSION, bygonePrivacy: BYGONE_PRIVACY_VERSION, lapsedTerms: LAPSED_TERMS_VERSION, lapsedPrivacy: LAPSED_PRIVACY_VERSION,
      expiredTerms: EXPIRED_TERMS_VERSION, expiredPrivacy: EXPIRED_PRIVACY_VERSION, retiredTerms: RETIRED_TERMS_VERSION,
      retiredPrivacy: RETIRED_PRIVACY_VERSION, outdatedTerms: OUTDATED_TERMS_VERSION, outdatedPrivacy: OUTDATED_PRIVACY_VERSION,
      obsoleteTerms: OBSOLETE_TERMS_VERSION, obsoletePrivacy: OBSOLETE_PRIVACY_VERSION, defunctTerms: DEFUNCT_TERMS_VERSION,
      defunctPrivacy: DEFUNCT_PRIVACY_VERSION, outmodedPrivacy: OUTMODED_PRIVACY_VERSION, archaicPrivacy: ARCHAIC_PRIVACY_VERSION,
      outmodedTerms: OUTMODED_TERMS_VERSION, archaicTerms: ARCHAIC_TERMS_VERSION, antiquatedTerms: ANTIQUATED_TERMS_VERSION,
      ancientTerms: ANCIENT_TERMS_VERSION, primevalTerms: PRIMEVAL_TERMS_VERSION,
      announcedWebsiteTerms: WEBSITE_NOTICE_TERMS_VERSION, registeredPrivacy: REGISTERED_NAME_VERSION,
      announced: ANNOUNCED_SUPERSEDED_VERSION, announcedLocationPrivacy: VISIT_LOCATION_PRIVACY_VERSION, announcedVideoPrivacy: POSTED_VIDEO_PRIVACY_VERSION, earlierTerms: EARLIER_TERMS_VERSION, earlierPrivacy: EARLIER_PRIVACY_VERSION },
      "a legal version changed without recording its page's new digest; a change needs a new version approved by the owner")
      .toEqual(LEGAL_PAGE_DIGEST_VERSIONS);
  });
});
