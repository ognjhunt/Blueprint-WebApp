# Draft for the owner: Privacy Policy and Terms wording for SpAItial (2026-12-16)

This is a draft for the owner. Nothing in it is published. Nobody but the owner changes the wording of anything a site
agrees to, so `client/src/pages/Privacy.tsx`, `client/src/pages/Terms.tsx` and the versions in
`client/src/lib/legalAcceptance.ts` are untouched. The owner decides the words, whether to use them, and the effective
date of the new version.

Why: on 2026-12-16 the owner decided the Pipeline uses SpAItial Proxima-1 as its only reconstruction and simulation
provider (`docs/architecture/proxima-only-pipeline.md` in the Pipeline repo). SpAItial receives frames from a site's video
with the sound removed, plus camera settings, to build the simulation of the site. There is a training opt-out; the Pipeline
holds a job until `training_opt_out_confirmed` is true in its provider config, and until the job's accepted Privacy version is
one it lists as covering SpAItial. The WebApp seals that version in the job's task context as `privacy_policy_version`
(it is sent for jobs whose accepted version is 2026-12-16 or later, so the new version must carry a 2026-12-16-or-later date
for the Pipeline to clear a job). Version 2026-12-23.1 is about website measurement, 2026-12-23.2 only names the company's new registered
name and 2027-01-02.1 is about the approximate place of a website visit; none names SpAItial, so all three are left out: this
draft needs a later id.

A new Privacy Policy version also means a new Terms version (they share a version id) and a bump in `legalAcceptance.ts`;
that is for the owner to do with the words below, or others.

## 1. Privacy.tsx: the "Your video" text of the footage paragraph (line 31)

Current (the sentence that names the providers and the blur):

> We and our listed processing providers use the footage to draft and check the job description and to build the simulation. ${SHARING_SENTENCE} We do not remove people from job footage or blur them. Fullshift and the listed processing providers, World Labs included, receive the footage, with its sound removed, or frames from it as recorded, which can show people. For a job started under a version of this policy published before November 17, 2026, we still blur faces in the frames we send to World Labs to rebuild the work area.

Proposed (World Labs named only for earlier jobs; SpAItial named for jobs under the new version):

> We and our listed processing providers use the footage to draft and check the job description and to build the simulation. ${SHARING_SENTENCE} We do not remove people from job footage or blur them. Fullshift and the listed processing providers, SpAItial included, receive frames from the footage, with its sound removed, as recorded, which can show people. SpAItial also receives the camera settings of the video. For a job started under a version of this policy published before December 16, 2026, the simulation was built with World Labs instead, and for a job started before November 17, 2026 we still blur faces in the frames we send to World Labs to rebuild the work area.

## 2. Privacy.tsx: "People in job footage" row (line 53)

Current:

> We do not remove people from job footage or blur them. Fullshift and the listed processing providers, World Labs included, receive the footage, with its sound removed, or frames from it as recorded, which can show people. For a job started under a version of this policy published before November 17, 2026, we still blur faces in the frames we send to World Labs to rebuild the work area. Companies see your video as you filmed it, without its sound. You must have authority to submit the footage, [...]

Proposed (only the two middle sentences change; the rest stays word for word):

> We do not remove people from job footage or blur them. Fullshift and the listed processing providers, SpAItial included, receive frames from the footage, with its sound removed, as recorded, which can show people. For a job started under a version of this policy published before December 16, 2026, World Labs received the footage instead of SpAItial, and for a job started before November 17, 2026 we still blur faces in the frames we send to World Labs to rebuild the work area. Companies see your video as you filmed it, without its sound. You must have authority to submit the footage, [...]

## 3. Privacy.tsx: provider table rows (lines 183 to 189)

Add a row:

> ["SpAItial", "Building the simulation of a site from frames of its video, with its sound removed, and the camera settings. SpAItial does not train on them: we have opted out of training."]

Current rows that change:

> ["Google Gemini", "Watching site footage, with its sound removed, and frames from it, together with what the site wrote about the job, to draft and check the job description and to find what the simulation needs"]

> ["OpenAI", "Reading what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, taking names and contact details out of ..."]

Proposed:

> ["Google Gemini", "Watching site footage, with its sound removed, and frames from it, together with what the site wrote about the job, to draft and check the job description and to check the video before the simulation is built"]

> ["OpenAI", "Reading what the site wrote about the job and frames from its video to draft the job description, taking names and contact details out of ..." (rest unchanged)]

World Labs, Meta and Vast.ai rows: keep them for jobs started before the new version (the old rows describe those jobs), with a lead-in, or drop them once the owner decides no earlier job keeps them. Proposed with the lead-in:

> ["World Labs", "Only for jobs started before December 16, 2026: rebuilding a work area as a 3D scene from site footage, with its sound removed"]

> ["Meta", "Only for jobs started before December 16, 2026: outlining objects and areas in site footage, with its sound removed, to prepare the simulation"]

> ["Vast.ai", "Only for jobs started before December 16, 2026: cloud GPU servers that build and check simulations"]

## 4. Privacy.tsx: "AI in the Service" paragraph (line 278 onward)

Current last sentences:

> We also use the providers listed above to build simulations and sort incoming requests. Each provider gets only what its step needs and receives footage without its sound. No provider may use it for its own purposes, and none receives your footage as training data.

Proposed (adds the opt-out and says what SpAItial gets, so "none receives your footage as training data" stays true):

> We also use the providers listed above to sort incoming requests. SpAItial builds the simulation of a site from frames of its video, with the sound removed, and the camera settings. Each provider gets only what its step needs and receives footage without its sound. No provider may use it for its own purposes, and none receives your footage as training data; for SpAItial we have opted out of training.

The owner should check that last claim is true before it is published: the Pipeline's `config/spaitial_provider.v1.json` has `training_opt_out_confirmed`, and the Pipeline holds jobs until it is true.

## 5. Privacy.tsx: "Sound" row (line 54)

Current: "... remove the sound before any automated review, before sending footage to an AI or 3D-processing provider and before a deployment company sees it ..."

No change needed: it already covers SpAItial (it receives frames with the sound removed).

## 6. Terms.tsx: the line that mentions World Labs face blurring (line 73)

Current:

> Fullshift keeps your original upload as received for the uses and retention periods in our Privacy Policy. We remove its sound before any automated review, before sending footage to an AI or 3D-processing provider, and before a deployment company sees it, and we do not analyze speech. Fullshift and the providers listed in our Privacy Policy may process the recording and derived frames to draft the job description and build the simulation. We do not remove people from the footage or from frames taken from it, and we do not blur them. For a job started under a version of our Privacy Policy published before November 17, 2026, we still blur faces in the frames we send to World Labs to rebuild the work area. Companies see your video as you filmed it, without its sound.

Proposed (one sentence changes; the rest is word for word):

> [...] We do not remove people from the footage or from frames taken from it, and we do not blur them. For a job started under a version of our Privacy Policy published before November 17, 2026, we still blur faces in the frames we send to World Labs to rebuild the work area. From December 16, 2026, frames of the video, with its sound removed, and the camera settings go to SpAItial to build the simulation. Companies see your video as you filmed it, without its sound.

## 7. Which providers stop receiving footage once the Pipeline change ships

Checked in this repo (`server/agents/provider-privacy.ts`, tables 1a and 2, and the lanes' `default_provider`):

- World Labs: stops receiving footage for new jobs. The WebApp forwards nothing to it itself; the Pipeline did, through the Atlas lane.
- Meta (SAM): same; it was only the Pipeline's object outlining for the simulation.
- Vast.ai: same; it was only the Pipeline's GPU hosting for the simulation build.
- Google Gemini: not changed by the Pipeline change. The WebApp itself still sends footage to Gemini in three lanes (`server/agents/tasks/site-video-evidence.ts`, `capture-video-privacy.ts`, `capture-coverage.ts`, all `default_provider: "gemini_video"`), to draft and check the job description, for the privacy question and for coverage. Only the words "to find what the simulation needs" can lose truth, and only insofar as the Pipeline used Gemini for the simulation. The row stays.
- OpenAI: not changed. The WebApp still sends the job's text, and in the table's words frames, for the job description and name checks. Only "prepare the simulation" in its row can lose truth insofar as the Pipeline used it for the simulation. The row stays.
- Anthropic: not part of the simulation; unchanged.

I could not check from here what the Pipeline itself still sends to Gemini and OpenAI outside the simulation; the Pipeline repo was read-only for this work and I did not audit it. The owner should confirm that with the Pipeline before the Gemini and OpenAI rows are narrowed.

## 8. Not drafted

- The previous-version pages (`PrivacyPrevious`, `TermsPrevious`, `PrivacyRetired`) keep their frozen text.
- The exact effective date and version id: the owner's.
- Whether to keep the World Labs, Meta and Vast.ai rows for earlier jobs (section 3) or remove them.
