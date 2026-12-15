# Terms of Service and Privacy Policy under the name Fullshift: review draft

Prepared December 15, 2026. **Approved by the owner on December 15, 2026 ("publish now") and published in code as
Terms and Privacy Policy 2026-12-15.1** (`client/src/lib/legalAcceptance.ts`). It takes effect when that change is
deployed; until then the live pages are Terms 2026-12-09.1 and Privacy Policy 2026-12-09.1. Nobody is asked to agree
again. This file stays as the record of the wording and of the choices behind it.

This draft starts from the live text of `client/src/pages/Terms.tsx` and `client/src/pages/Privacy.tsx` and changes
three things, as the owner chose on 2026-12-15. Where they said "Blueprint" for the service or for the company as a
party, they say "Fullshift". Each opening says the company is "doing business as Fullshift" (option 1B). And each
opening names the website as "the Fullshift website, at tryblueprint.io or any address we move it to" (option 2B).
Nothing else in either document is changed: every right, promise, limit, provider and
date stays as it is.

## What stays

- **The legal entity.** The contract is still with Blueprint Robotics, Inc., 6801 Burnet Rd, Austin, TX 78757: that is
  the company's legal name, and it changes only if the company itself is renamed. The documents say it does business
  as Fullshift, and "Fullshift" becomes its defined short name, the way "Blueprint" was.
- **The addresses.** The site is served at tryblueprint.io and the mailboxes are @tryblueprint.io until the site
  moves (`docs/runbooks/move-the-site-address.md`). With option 2B the documents cover the website at any address we
  move it to, so the move needs no new legal version.
- **Earlier versions.** Every earlier Terms and Privacy page stays word for word, under "Blueprint", for the records
  made under it.

## Decisions for the owner

### 1. How the documents name the company

**Chosen: 1B** (owner, 2026-12-15, after the name check below). The owner may still change the spelling to "Full
Shift": see the note after the table.

What a name check on 2026-12-15 found (a scan, not a legal clearance):

- **US trademarks.** The USPTO register holds no FULLSHIFT, FULL SHIFT or FULL-SHIFT mark, live or dead, in any
  class. The nearest are FULL OF SHIFT (Motivate Design, classes 35 and 41, dead) and FULLSWIFT (class 44, dead).
  The same search returns 45 marks for "full stack", so it works.
- **Others using the name, none registered.** "Full Shift" at fullshift.ai, a one-page site that says "Transforming
  businesses with AI solutions" and names no one (© 2025). "Full Shift Business Solutions", Raleigh-Durham, NC
  (getfullshift.com, tryfullshift.com): marketing, sales, HR and accounting systems for small businesses. No robotics
  or AI-robot company of that name was found.
- **The phrase.** "Full shift" is common in AI-robot marketing: Dexterity ("Our robots run full shifts"), Figure's
  8-hour autonomous shifts (May 2026), Brightpick. Searches for the phrase will surface them.
- **Domains.** fullshift.com has been held since 2003 by a domain broker and is parked for sale (price not shown).
  fullshift.ai, .io and .app are taken; fullshift.co was reported pending delete; fullshiftrobotics.com is
  unregistered.

| | Opening of the Terms | Notes |
|---|---|---|
| **1A** | These Terms are an agreement between you and Blueprint Robotics, Inc. ("Fullshift", "we"), 6801 Burnet Rd, Austin, TX 78757. | The smallest change: only the defined name moves. |
| **1B** (chosen; in the full text below) | These Terms are an agreement between you and Blueprint Robotics, Inc., doing business as Fullshift ("Fullshift", "we"), 6801 Burnet Rd, Austin, TX 78757. | Tells a reader why the footer says Blueprint Robotics while the site says Fullshift. |

The Privacy Policy's opening follows the same choice ("This policy explains how Blueprint Robotics, Inc. ("Fullshift",
"we") ..." or "... Blueprint Robotics, Inc., doing business as Fullshift ("Fullshift", "we") ...").

Either way the company is trading as Fullshift. A company that does business under a name other than its legal one
usually files an assumed name (in Texas, an assumed name certificate). That applies whichever wording you choose; it is
worth confirming with counsel.

**If the name becomes "Full Shift".** The site changes with one command (`node scripts/brand/set-brand.mjs --name "Full
Shift"`), but these documents carry the name in pinned text. Settling the spelling before this version is published
saves a second version: the draft would then say "doing business as Full Shift ("Full Shift", "we")" and "Full Shift"
wherever it now says "Fullshift". The two-word spelling is the plain phrase and the exact name both businesses above
trade under, so it is harder to register as a trademark, and to find in search, than "Fullshift"; worth putting to
counsel with the filing.

### 2. How the documents name the website

| | Terms: "They apply to ..." | Privacy: "... handles personal information on ..." |
|---|---|---|
| **2A** | They apply to tryblueprint.io, the private job links we send and Fullshift accounts (the "Service"). | ... on tryblueprint.io, in the private job links we send and in Fullshift accounts. |
| **2B** (chosen; in the full text below) | They apply to the Fullshift website, at tryblueprint.io or any address we move it to, the private job links we send and Fullshift accounts (the "Service"). | ... on the Fullshift website, at tryblueprint.io or any address we move it to, in the private job links we send and in Fullshift accounts. |

**Chosen: 2B** (owner, 2026-12-15: "any address we move it to"). 2A would have needed another version when the site
moves to fullshift.com; 2B covers the move now. The Privacy Policy's search description no longer names the address:
"How Blueprint Robotics, Inc. collects, uses and protects information in the Fullshift service."

### 3. When it takes effect, and who is asked to agree

**Chosen: 3A** (owner, 2026-12-15: nobody is asked to agree again).

| | What happens | Notes |
|---|---|---|
| **3A** | It takes effect the day it is published. Every acceptance of Terms 2026-12-09.1 and Privacy 2026-12-09.1 keeps counting; nobody is asked to agree again, and no deployment company loses access to jobs. | Terms section 11 asks for an email to account holders only before a *material* change, and says a change that asks something new applies only once a person agrees. A change of name asks nothing new. This is how earlier changes that asked nothing new were published (for example Privacy 2026-11-13.1). |
| **3B** | As 3A, and account holders also get a short email that the documents now say Fullshift (`docs/runbooks/account-notice-email.md`). | A courtesy notice; nothing waits on it. |
| **3C** | Everyone is asked to agree again at their next sign-in, and deployment companies again before they see jobs. | Not needed for a change of name, and it would pause every deployment company until it presses "I agree". |

### 4. Wording outside these two pages that still says Blueprint

These are separate statements people agreed to. Each one needs its own new version, which you approve, and none of
them is in this draft:

- the box a person ticks to accept the Terms ("I agree to Blueprint's ..."), which would then name the Fullshift
  documents under the old name;
- the recording rights and description authority statements, the start form, the deployment offer and company
  statements, the final terms, and the optional-updates box (each listed under "recorded statement" in
  `scripts/brand/keep.json`);
- the text-alert consent and the text messages, which also need the carrier registration moved to Fullshift first.

The tick box is the one that matters most: it sits beside the Terms and would be the first place a reader sees both
names. It can be drafted next.

## Every change

There are 24 changes of name in the Terms and 19 in the Privacy Policy, and each opening says "doing business as Fullshift" (1B) and names the website as 2B words it; the full text follows below. They fall in 22 and 15 sentences, listed once each (a sentence with two changes is one entry), and the same sentence in a table row is listed again as its own entry. Nothing else differs from the live pages except the effective date and the version note.

### Terms of Service

1. **Opening.** Before: "These Terms are an agreement between you and Blueprint Robotics, Inc. (“Blueprint”, “we”), 6801 Burnet Rd, Austin, TX 78757." After: "These Terms are an agreement between you and Blueprint Robotics, Inc., **doing business as Fullshift** (“**Fullshift**”, “we”), 6801 Burnet Rd, Austin, TX 78757."
2. **Opening.** Before: "They apply to tryblueprint.io, the private job links we send and Blueprint accounts (the “Service”)." After: "They apply to **the Fullshift website, at tryblueprint.io or any address we move it to,** the private job links we send and **Fullshift** accounts (the “Service”)."
3. **1. The Service.** Before: "Blueprint helps a site find a deployment company for one of its recurring jobs." After: "**Fullshift** helps a site find a deployment company for one of its recurring jobs."
4. **1. The Service.** Before: "Blueprint does not test any robot in the simulation." After: "**Fullshift** does not test any robot in the simulation."
5. **1. The Service.** Before: "When they agree a deployment on Blueprint, each of them can mark how it is going and report a problem on the job's page, which we send to the other by email, and we ask each of them once how it went, when it stops or its agreed length ends." After: "When they agree a deployment on **Fullshift**, each of them can mark how it is going and report a problem on the job's page, which we send to the other by email, and we ask each of them once how it went, when it stops or its agreed length ends."
6. **3. For sites: your authority, your footage and who sees your job.** Before: "When you send a video, you confirm that you are authorized to record the site and to let Blueprint use the recording as these Terms describe." After: "When you send a video, you confirm that you are authorized to record the site and to let **Fullshift** use the recording as these Terms describe."
7. **3. For sites: your authority, your footage and who sees your job.** Before: "Before recording, tell the people in the work area that you are recording and that the video will be shared with Blueprint and with the robot deployment companies we approve." After: "Before recording, tell the people in the work area that you are recording and that the video will be shared with **Fullshift** and with the robot deployment companies we approve."
8. **3. For sites: your authority, your footage and who sees your job.** Before: "Blueprint keeps your original upload as received for the uses and retention periods in our Privacy Policy." After: "**Fullshift** keeps your original upload as received for the uses and retention periods in our Privacy Policy."
9. **3. For sites: your authority, your footage and who sees your job.** Before: "Blueprint and the providers listed in our Privacy Policy may process the recording and derived frames to draft the job description and build the simulation." After: "**Fullshift** and the providers listed in our Privacy Policy may process the recording and derived frames to draft the job description and build the simulation."
10. **3. For sites: your authority, your footage and who sees your job.** Before: "You grant Blueprint a non-exclusive license to use your footage, photos and job details to provide the Service for your job: to make the job packet and the simulation, show you companies' responses, and share your job with the deployment companies we approve as this section describes." After: "You grant **Fullshift** a non-exclusive license to use your footage, photos and job details to provide the Service for your job: to make the job packet and the simulation, show you companies' responses, and share your job with the deployment companies we approve as this section describes."
11. **3. For sites: your authority, your footage and who sees your job.** Before: "It is not a quote, and Blueprint does not check or guarantee it." After: "It is not a quote, and **Fullshift** does not check or guarantee it."
12. **3. For sites: your authority, your footage and who sees your job.** Before: "Its terms are not a quote, and Blueprint does not check or guarantee them." After: "Its terms are not a quote, and **Fullshift** does not check or guarantee them."
13. **3. For sites: your authority, your footage and who sees your job.** Before: "Blueprint charges no fee for and takes no percentage of any pilot or deployment." After: "**Fullshift** charges no fee for and takes no percentage of any pilot or deployment."
14. **4. For deployment companies.** Before: "A deployment company applies for an account, and Blueprint approves each company." After: "A deployment company applies for an account, and **Fullshift** approves each company."
15. **4. For deployment companies.** Before: "If you publish it under the current offer statement, we also list your company on Blueprint for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter, shown as your own claim, with your record on Blueprint: the number of jobs on which you agreed to meet a site, the site visits and deployments that followed, how each deployment went as you and the site recorded it, and, once three sites have answered, how many said the success rule was met and how many said they would work with you again." After: "If you publish it under the current offer statement, we also list your company on **Fullshift** for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter, shown as your own claim, with your record on **Fullshift**: the number of jobs on which you agreed to meet a site, the site visits and deployments that followed, how each deployment went as you and the site recorded it, and, once three sites have answered, how many said the success rule was met and how many said they would work with you again."
16. **4. For deployment companies.** Before: "Blueprint does not charge companies today, and no price has been set." After: "**Fullshift** does not charge companies today, and no price has been set."
17. **6. Ownership.** Before: "Blueprint owns the Service, our software, and the simulations, their files and the reports we create, subject to the rights these Terms give you, including a site's right to withdraw its job." After: "**Fullshift** owns the Service, our software, and the simulations, their files and the reports we create, subject to the rights these Terms give you, including a site's right to withdraw its job."
18. **6. Ownership.** Before: "A model in a simulation that comes from a public library stays under that library's license, named in the simulation's README: Blueprint does not own it, and these Terms do not restrict it." After: "A model in a simulation that comes from a public library stays under that library's license, named in the simulation's README: **Fullshift** does not own it, and these Terms do not restrict it."
19. **7. Disclaimers.** Before: "To the fullest extent the law allows, Blueprint disclaims all warranties, express or implied, including merchantability, fitness for a particular purpose, accuracy and non-infringement." After: "To the fullest extent the law allows, **Fullshift** disclaims all warranties, express or implied, including merchantability, fitness for a particular purpose, accuracy and non-infringement."
20. **8. Limitation of liability.** Before: "To the fullest extent the law allows, Blueprint is not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, revenue, data or goodwill, arising from or related to the Service." After: "To the fullest extent the law allows, **Fullshift** is not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, revenue, data or goodwill, arising from or related to the Service."
21. **8. Limitation of liability.** Before: "Blueprint's total liability for all claims related to the Service is limited to the greater of the amounts you paid Blueprint in the 12 months before the claim arose and $100." After: "**Fullshift**'s total liability for all claims related to the Service is limited to the greater of the amounts you paid **Fullshift** in the 12 months before the claim arose and $100."
22. **9. Indemnity.** Before: "You will defend and indemnify Blueprint against third-party claims arising from content you submit, including recordings you were not authorized to make, or from your breach of these Terms or of the law." After: "You will defend and indemnify **Fullshift** against third-party claims arising from content you submit, including recordings you were not authorized to make, or from your breach of these Terms or of the law."

### Privacy Policy

1. **Opening.** Before: "This policy explains how Blueprint Robotics, Inc. (“Blueprint”, “we”), 6801 Burnet Rd, Austin, TX 78757, handles personal information on tryblueprint.io, in the private job links we send and in Blueprint accounts." After: "This policy explains how Blueprint Robotics, Inc., **doing business as Fullshift** (“**Fullshift**”, “we”), 6801 Burnet Rd, Austin, TX 78757, handles personal information on **the Fullshift website, at tryblueprint.io or any address we move it to,** in the private job links we send and in **Fullshift** accounts."
2. **Opening.** Before: "Blueprint is responsible for that information." After: "**Fullshift** is responsible for that information."
3. **What we collect.** Before: "When they agree a deployment on Blueprint, we keep the terms they agreed, what each of them marks and reports about it, including any problem either reports, and their answers about how it went." After: "When they agree a deployment on **Fullshift**, we keep the terms they agreed, what each of them marks and reports about it, including any problem either reports, and their answers about how it went."
4. **What we collect.** Before: "If a site and a deployment company agree to share a physical pilot's outcomes with Blueprint, we may also receive its scope, milestones and operating measurements under those permissions." After: "If a site and a deployment company agree to share a physical pilot's outcomes with **Fullshift**, we may also receive its scope, milestones and operating measurements under those permissions."
5. **Site footage.** Before: "Blueprint and the listed processing providers, World Labs included, receive the footage, with its sound removed, or frames from it as recorded, which can show people." After: "**Fullshift** and the listed processing providers, World Labs included, receive the footage, with its sound removed, or frames from it as recorded, which can show people."
6. **How we use it.** Before: "To run the Service: to reply to you; to set up your job or account; to draft the job description and build the simulation; to share each job with the deployment companies we approve; to take names and contact details out of what a site or a deployment company writes before the other side reads it, and to pick a short standard summary of a job from the site's words; to read answers to our questions about the site out of the words a site wrote; to read the public website of the company a site's work email names, to check that the site is an operating business and to inform our own work, keeping what we note private to Blueprint: we never show it to a deployment company; to show a site the deployment offers that fit its job, and to list on Blueprint the companies that publish an offer under the current offer statement; to read a deployment company's public website, when it asks us to, to draft its offer for it to check; to tell a deployment company looking at one of a site's listed jobs about that site's other listed jobs; to email a site when a company asks for its video, and, when a site asks, a link to the list of its jobs; to give a site and a company each other's contact details when they agree to meet, and ask both sides afterwards what happened; to show on a company's page its record on Blueprint and what it states about itself; to record a physical pilot's outcomes only under the parties' agreed permissions; to send the emails you need, such as a job update or a company's answer; to keep the Service secure and prevent fraud; to see how the website is used so we can improve it; and to meet our legal obligations." After: "To run the Service: to reply to you; to set up your job or account; to draft the job description and build the simulation; to share each job with the deployment companies we approve; to take names and contact details out of what a site or a deployment company writes before the other side reads it, and to pick a short standard summary of a job from the site's words; to read answers to our questions about the site out of the words a site wrote; to read the public website of the company a site's work email names, to check that the site is an operating business and to inform our own work, keeping what we note private to **Fullshift**: we never show it to a deployment company; to show a site the deployment offers that fit its job, and to list on **Fullshift** the companies that publish an offer under the current offer statement; to read a deployment company's public website, when it asks us to, to draft its offer for it to check; to tell a deployment company looking at one of a site's listed jobs about that site's other listed jobs; to email a site when a company asks for its video, and, when a site asks, a link to the list of its jobs; to give a site and a company each other's contact details when they agree to meet, and ask both sides afterwards what happened; to show on a company's page its record on **Fullshift** and what it states about itself; to record a physical pilot's outcomes only under the parties' agreed permissions; to send the emails you need, such as a job update or a company's answer; to keep the Service secure and prevent fraud; to see how the website is used so we can improve it; and to meet our legal obligations."
7. **Site footage in detail (table row "People in job footage").** Before: "Blueprint and the listed processing providers, World Labs included, receive the footage, with its sound removed, or frames from it as recorded, which can show people." After: "**Fullshift** and the listed processing providers, World Labs included, receive the footage, with its sound removed, or frames from it as recorded, which can show people."
8. **Site footage in detail (table row "People in job footage").** Before: "You must have authority to submit the footage, tell people in the work area that you are recording and sharing the video with Blueprint and with the robot deployment companies we approve, and obtain any permission the law requires from people who can be seen or heard." After: "You must have authority to submit the footage, tell people in the work area that you are recording and sharing the video with **Fullshift** and with the robot deployment companies we approve, and obtain any permission the law requires from people who can be seen or heard."
9. **Site footage in detail (table row "Sound").** Before: "Phone videos can record sound, including conversations; Blueprint's browser recorder films without it." After: "Phone videos can record sound, including conversations; **Fullshift**'s browser recorder films without it."
10. **Site footage in detail (table row "After agreeing to meet").** Before: "If you agree a deployment on Blueprint, each side can mark how it is going and report a problem, which we send to the other side by email, and we ask each side once how it went, when it stops or its agreed length ends." After: "If you agree a deployment on **Fullshift**, each side can mark how it is going and report a problem, which we send to the other side by email, and we ask each side once how it went, when it stops or its agreed length ends."
11. **Site footage in detail, under "Deployment companies".** Before: "If you publish your offer under the current offer statement, we list your company on Blueprint for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter, with your record on Blueprint: the number of jobs on which you agreed to meet a site, the site visits and deployments that followed, how each deployment went as you and the site recorded it, and, once three sites have answered, how many said the success rule was met and how many said they would work with you again." After: "If you publish your offer under the current offer statement, we list your company on **Fullshift** for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter, with your record on **Fullshift**: the number of jobs on which you agreed to meet a site, the site visits and deployments that followed, how each deployment went as you and the site recorded it, and, once three sites have answered, how many said the success rule was met and how many said they would work with you again."
12. **Who we share it with.** Before: "What a company publishes for anyone to see is listed on Blueprint as described above; a company’s terms are not." After: "What a company publishes for anyone to see is listed on **Fullshift** as described above; a company’s terms are not."
13. **AI in the Service.** Before: "It also turns a company’s question or reason, after that check, into a question we may ask sites with similar jobs, and reads a deployment company’s own website when it applies, and the public website of the company a site’s work email names, for Blueprint’s own notes." After: "It also turns a company’s question or reason, after that check, into a question we may ask sites with similar jobs, and reads a deployment company’s own website when it applies, and the public website of the company a site’s work email names, for **Fullshift**’s own notes."
14. **How long we keep it.** Before: "A job closes on the earliest of: the site owner asking us to close or delete the job; the site owner withdrawing permission to use the recording (for the footage, from that moment); or 12 months passing with no activity on the job from the site, a deployment company or Blueprint." After: "A job closes on the earliest of: the site owner asking us to close or delete the job; the site owner withdrawing permission to use the recording (for the footage, from that moment); or 12 months passing with no activity on the job from the site, a deployment company or **Fullshift**."
15. **Where your information is processed (table row "Where we operate").** Before: "Blueprint's beta serves sites and deployment companies in the United States, and our providers process data mainly in the United States." After: "**Fullshift**'s beta serves sites and deployment companies in the United States, and our providers process data mainly in the United States."

### Page title and search description

These are not part of the text a person agrees to; listed so nothing is missed.

- Terms: title "Terms of Service | Blueprint" → "Terms of Service | Fullshift"; description "The terms for using Blueprint, from Blueprint Robotics, Inc." → "The terms for using Fullshift, from Blueprint Robotics, Inc."
- Privacy: title "Privacy Policy | Blueprint" → "Privacy Policy | Fullshift"; description "How Blueprint Robotics, Inc. collects, uses and protects information on tryblueprint.io and in the Blueprint service." → "How Blueprint Robotics, Inc. collects, uses and protects information in the Fullshift service."

## Full text: Terms of Service (draft)

### Terms of Service

Effective [the day it is published]

*[Version note: the new version's id, and that it replaced version 2026-12-09.1, effective December 9, 2026. The links to earlier versions are unchanged.]*

These Terms are an agreement between you and Blueprint Robotics, Inc., doing business as Fullshift (“Fullshift”, “we”), 6801 Burnet Rd, Austin, TX 78757. They apply to the Fullshift website, at tryblueprint.io or any address we move it to, the private job links we send and Fullshift accounts (the “Service”). If you use the Service for a company, you accept these Terms on its behalf and confirm you are authorized to. If you do not agree, do not use the Service.

#### 1. The Service

Fullshift helps a site find a deployment company for one of its recurring jobs. A site posts a job by describing it: a sentence about the job, the place, an email and answers to a few questions. A video is optional: the site can add one at any time, and can change its description. From what the site gives us we make a job packet: the site's description of the job and its answers, its video without its sound if it adds one, our first look at which kinds of robot most likely fit, a simulation of the site with the job's object in it when one is built, and what counts as the job done if the site tells us. A deployment company can ask for a simulation on a job that has a video. Fullshift does not test any robot in the simulation. Once the simulation can be downloaded, a deployment company may test its own robot in it, using its own tools.

Posting a job means that we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job after an automated check that is designed to take names, addresses and contact details out of it, your answers to our questions, the kind of job and the city and state it is in. If you add a video, we share it without its sound, and any simulation we build from it. If you tell us what counts as the job done, we share that too. An approved deployment company can answer Apply, Not a fit or Need more details. The site sees each answer. On a job with no video, a company can ask for one: the first time a company asks, we email the site once, without naming the company.

An approved deployment company can publish up to three standing deployment offers, one for each kind of job it takes: each with the kinds of job, its limits and its own terms. A site whose job fits an offer on paper, from what the site told us and what the company says it takes, sees it on its job's page and can ask for it. A company can also send its offer to a job that fits. When the site asks and the company confirms, or the company sends its offer and the site accepts it, the second press means the site and the company have agreed to meet.

The Service is in beta. Features may change, be limited, or be withdrawn, and we may pause or stop work on a job, for example to protect a site's privacy or the integrity of a result.

A simulation is a bounded estimate. It is not a physical test, a safety assessment, or a guarantee of how a robot will perform at a real site, and it does not certify physical performance or safety. Any physical pilot is agreed directly between the site and the deployment company. The deployment company is responsible for installation and operation, and the site and the others responsible for the work approve the safety plan. After a site and a company agree to meet, we ask both sides what happened, up to three times (14, 45 and 90 days later), and record their answers on the job. When they agree a deployment on Fullshift, each of them can mark how it is going and report a problem on the job's page, which we send to the other by email, and we ask each of them once how it went, when it stops or its agreed length ends.

Other providers help us run the Service; our Privacy Policy lists them. Their own terms apply to the services they provide.

#### 2. Accounts

- Give accurate information and keep it current. You must be at least 18 and able to enter a contract.

- Keep your password secure. You are responsible for activity under your account.

- Tell us promptly at support@tryblueprint.io if you think your account has been misused.

#### 3. For sites: your authority, your footage and who sees your job

- When you submit a job description, you confirm that you are authorized to share it on behalf of the site. When you send a video, you confirm that you are authorized to record the site and to let Fullshift use the recording as these Terms describe.

- Job footage may show people, including hands or arms doing the job, and a phone video can also record what people nearby say. Share only footage you are authorized to share. Before recording, tell the people in the work area that you are recording and that the video will be shared with Fullshift and with the robot deployment companies we approve. Get any permission the law or your own policies require from people who can be seen or heard. Some laws require everyone's consent before a conversation is recorded, so avoid recording conversations and turn sound off where your camera allows. Do not submit footage if you cannot meet these conditions.

- Fullshift keeps your original upload as received for the uses and retention periods in our Privacy Policy. We remove its sound before any automated review, before sending footage to an AI or 3D-processing provider, and before a deployment company sees it, and we do not analyze speech. Fullshift and the providers listed in our Privacy Policy may process the recording and derived frames to draft the job description and build the simulation. We do not remove people from the footage or from frames taken from it, and we do not blur them. For a job started under a version of our Privacy Policy published before November 17, 2026, we still blur faces in the frames we send to World Labs to rebuild the work area. Companies see your video as you filmed it, without its sound.

- Avoid recording screens, documents and restricted areas where you can.

- You grant Fullshift a non-exclusive license to use your footage, photos and job details to provide the Service for your job: to make the job packet and the simulation, show you companies' responses, and share your job with the deployment companies we approve as this section describes. We do not license your recording to anyone for training without your written agreement.

- Posting a job means that we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job after an automated check that is designed to take names, addresses and contact details out of it, your answers to our questions, the kind of job and the city and state it is in. If you add a video, we share it without its sound, and any simulation we build from it. If you tell us what counts as the job done, we share that too.

- We share a job with no video only for a site in the United States, once you have agreed to share it and we know the job is yours: you are signed in with a verified email, or you opened the job from the link we emailed you. If your description holds a contact detail or a street address, we hold the job back and ask you to reword it. A job you started without a video under an earlier agreement is shared without a video only after you agree to the current one on the job's page.

- We do not share your name, your street address or your contact details with a deployment company unless you agree to meet it. A deployment company's answer reaches you with its name and website, with its contact details taken out. An answer given before November 23, 2026 reaches you under an alias. An estimate a deployment company gives with its answer is its own, given before a site visit. It is not a quote, and Fullshift does not check or guarantee it. When you accept a company that applied, or you and a company agree to meet through a deployment offer, we give the company your email, the place you gave us and any name you gave us for the site or for yourself, and give you its name and contact details, and its booking link if it gave one. We send both by email.

- A deployment offer you see is the company's own, given before a site visit. Its terms are not a quote, and Fullshift does not check or guarantee them. A company may choose to agree to meet as soon as a site asks for its offer: then your request is all it takes to meet.

- Beside your description, companies may see a short summary of your job that an automated step picks from the words of your description after that check. You see it on your job's page and can remove it there.

- When a deployment company looks at one of your listed jobs, we tell it how many other listed jobs you have, and how many of them are at the same place, and show them to it, without your name or your address.

- A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it.

- You can withdraw your job at any time from its page. It then leaves every company's view at once, and we ask any company that saved a copy to delete it. We cannot take back a copy a company has already saved.

- A job started before November 12, 2026 is shared with companies only after you agree to share it on the job's page.

- Free for sites and for deployment companies.

- Fullshift charges no fee for and takes no percentage of any pilot or deployment. If the site goes ahead, the site and the deployment company agree the physical pilot's dates, scope and any price directly, and the deployment company or its integrator contracts for the physical work.

- If a company you agreed to meet drops out, you can accept another company that applied.

#### 4. For deployment companies

- A deployment company applies for an account, and Fullshift approves each company. An approved company signs in, sees the jobs sites have shared, and can answer each one: Apply, Not a fit or Need more details.

- A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only once you both agree to meet: when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer), or when it asks for your deployment offer and you confirm, or you chose to agree to meet as soon as a site asks. Answers you gave before November 23, 2026 stay under an alias. If you give an estimate with your answer, the site sees it as an estimate before a site visit, not a quote.

- If you publish a deployment offer, a site whose job fits it on paper sees your company's name, your website and its icon, and your terms. If you publish it under the current offer statement, we also list your company on Fullshift for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter, shown as your own claim, with your record on Fullshift: the number of jobs on which you agreed to meet a site, the site visits and deployments that followed, how each deployment went as you and the site recorded it, and, once three sites have answered, how many said the success rule was met and how many said they would work with you again. What you state about insurance, safety, repairs, remote operation and camera footage is shown on your page and to a site with your offer or your application, as your own statement. Your terms are shown only to a site whose job fits your offer. We fetch the icon from your website and keep a copy. If you ask us to, we read your public website to draft your offer for you to check; nothing is published until you publish it. A booking link you give with your offer reaches a site only once you both agree to meet.

- You may use a job only to decide whether you can do it. You may not pass it on, use it to train software, or keep it after we ask you to delete it.

- Fullshift does not charge companies today, and no price has been set.

#### 5. Acceptable use

- Do not record a site or submit data you are not authorized to share.

- Do not break the law, infringe others' rights, or misuse other people's personal information.

- Do not attack, probe, overload or reverse engineer the Service, or access it by automated means.

- Do not present a simulation result as a physical test result or a safety certification.

#### 6. Ownership

You keep ownership of the content you give us. Fullshift owns the Service, our software, and the simulations, their files and the reports we create, subject to the rights these Terms give you, including a site's right to withdraw its job. A model in a simulation that comes from a public library stays under that library's license, named in the simulation's README: Fullshift does not own it, and these Terms do not restrict it. If you send us feedback, we may use it without obligation to you.

#### 7. Disclaimers

The Service is provided “as is” and “as available”, as a beta. To the fullest extent the law allows, Fullshift disclaims all warranties, express or implied, including merchantability, fitness for a particular purpose, accuracy and non-infringement. We do not warrant that the Service will be uninterrupted or error-free, or that a result will predict how a robot performs at a real site.

#### 8. Limitation of liability

To the fullest extent the law allows, Fullshift is not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, revenue, data or goodwill, arising from or related to the Service. Fullshift's total liability for all claims related to the Service is limited to the greater of the amounts you paid Fullshift in the 12 months before the claim arose and $100.

Some places do not allow these limits, so they may not all apply to you.

#### 9. Indemnity

You will defend and indemnify Fullshift against third-party claims arising from content you submit, including recordings you were not authorized to make, or from your breach of these Terms or of the law.

#### 10. Suspension and termination

You can stop using the Service and close your account at any time. We may suspend or end your access if you breach these Terms, if your use creates a security or legal risk, or if we stop offering the Service. The license in section 3 for jobs you already sent, and sections 6, 7, 8, 9 and 12, survive termination.

#### 11. Changes to these Terms

We may update these Terms. We post each new version here with its effective date, and email account holders before a material change takes effect. A change that asks something new of you applies to you only once you agree to it.

#### 12. Governing law and general terms

These Terms are governed by the laws of the State of Delaware, without regard to conflict-of-law rules, and disputes will be heard in the state or federal courts located in Delaware. These Terms, together with any written agreement you sign with us, are the entire agreement about the Service; a signed agreement controls where it differs. If a provision is unenforceable, the rest remains in effect. You may not assign these Terms without our consent. We may send notices to your account email.

#### Contact

Questions about these Terms: legal@tryblueprint.io. By post: Blueprint Robotics, Inc., 6801 Burnet Rd, Austin, TX 78757.

## Full text: Privacy Policy (draft)

### Privacy Policy

Effective [the day it is published]

*[Version note: the new version's id, and that it replaced version 2026-12-09.1, effective December 9, 2026. The links to earlier versions are unchanged.]*

This policy explains how Blueprint Robotics, Inc., doing business as Fullshift (“Fullshift”, “we”), 6801 Burnet Rd, Austin, TX 78757, handles personal information on the Fullshift website, at tryblueprint.io or any address we move it to, in the private job links we send and in Fullshift accounts. Fullshift is responsible for that information.

#### What we collect

What you give us: your name, work email, company, role and phone number; the site and job you describe; your answers to our questions about the job; account details; and messages you send us. After a site and a company agree to meet, we ask the site and the deployment company what happened, and keep their answers. When they agree a deployment on Fullshift, we keep the terms they agreed, what each of them marks and reports about it, including any problem either reports, and their answers about how it went. If a site and a deployment company agree to share a physical pilot's outcomes with Fullshift, we may also receive its scope, milestones and operating measurements under those permissions. When you open a job from the link we email you, we record that you did, so we know the job is yours. Deployment companies give us their company's name, a contact name, email and website, and their answers about jobs; a company that publishes a deployment offer also gives us its terms, the kinds of job it takes, where it works, the robots it uses, the past work it enters and any booking link, and we fetch the icon from its website and keep a copy. A company may also state whether it carries liability insurance, who does the risk assessment, what it does if a robot stops, whether a person operates the robot from off site and what it does with camera footage. We keep a record of each time a site and a company agree to meet. Nothing is charged today; Stripe holds the records of payments made before the free beta. What we collect automatically: your IP address, browser and device type, pages you visit, and errors the website runs into. What we collect from public sources: when a site gives us a work email, we read the public website at that email's domain and keep a short private note of what it says about the business: its name, industry, what it makes or does, its rough size and the places it names.

#### Site footage

A video is optional. When a site films its job, we receive the video and photos, when and where they were taken, and the phone's motion and depth data where available. A phone video can show people and can include sound, such as conversations nearby. We keep the original upload as received, including any sound, for the uses and retention periods in this policy. We remove the sound before any automated review of the footage, before sending it to an AI or 3D-processing provider, and before a deployment company sees it, and we do not analyze speech. We and our listed processing providers use the footage to draft and check the job description and to build the simulation. Posting a job means that we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job after an automated check that is designed to take names, addresses and contact details out of it, your answers to our questions, the kind of job and the city and state it is in. If you add a video, we share it without its sound, and any simulation we build from it. If you tell us what counts as the job done, we share that too. We do not remove people from job footage or blur them. Fullshift and the listed processing providers, World Labs included, receive the footage, with its sound removed, or frames from it as recorded, which can show people. For a job started under a version of this policy published before November 17, 2026, we still blur faces in the frames we send to World Labs to rebuild the work area. Companies see your video as you filmed it, without its sound. We ask sites to avoid screens and paperwork.

#### How we use it

To run the Service: to reply to you; to set up your job or account; to draft the job description and build the simulation; to share each job with the deployment companies we approve; to take names and contact details out of what a site or a deployment company writes before the other side reads it, and to pick a short standard summary of a job from the site's words; to read answers to our questions about the site out of the words a site wrote; to read the public website of the company a site's work email names, to check that the site is an operating business and to inform our own work, keeping what we note private to Fullshift: we never show it to a deployment company; to show a site the deployment offers that fit its job, and to list on Fullshift the companies that publish an offer under the current offer statement; to read a deployment company's public website, when it asks us to, to draft its offer for it to check; to tell a deployment company looking at one of a site's listed jobs about that site's other listed jobs; to email a site when a company asks for its video, and, when a site asks, a link to the list of its jobs; to give a site and a company each other's contact details when they agree to meet, and ask both sides afterwards what happened; to show on a company's page its record on Fullshift and what it states about itself; to record a physical pilot's outcomes only under the parties' agreed permissions; to send the emails you need, such as a job update or a company's answer; to keep the Service secure and prevent fraud; to see how the website is used so we can improve it; and to meet our legal obligations. We do not sell personal information, and we do not use your footage to train AI models without your written agreement. The only use that California law could treat as sharing for cross-context behavioral advertising is the optional marketing cookies described below, which are off unless you turn them on.

#### Your choices

Depending on where you live, you can ask to access, correct, delete or get a copy of your personal information, object to or restrict how we use it, and withdraw consent you gave, including consent to use your footage. You can withdraw your job at any time from its page. It then leaves every company's view at once, and we ask any company that saved a copy to delete it. We cannot take back a copy a company has already saved. You can also change your cookie choices at any time, and we treat a Global Privacy Control signal from your browser as a choice to keep analytics and marketing cookies off.

#### Site footage in detail

| | |
|---|---|
| Your video | We and our listed providers use your recording to draft and check the job description and to build the simulation. It is shared, without its sound, only with the robot deployment companies we approve, and only so they can decide whether they can do the job. A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it. |
| People in job footage | We do not remove people from job footage or blur them. Fullshift and the listed processing providers, World Labs included, receive the footage, with its sound removed, or frames from it as recorded, which can show people. For a job started under a version of this policy published before November 17, 2026, we still blur faces in the frames we send to World Labs to rebuild the work area. Companies see your video as you filmed it, without its sound. You must have authority to submit the footage, tell people in the work area that you are recording and sharing the video with Fullshift and with the robot deployment companies we approve, and obtain any permission the law requires from people who can be seen or heard. |
| Sound | Phone videos can record sound, including conversations; Fullshift's browser recorder films without it. We keep an uploaded original as received, remove the sound before any automated review, before sending footage to an AI or 3D-processing provider and before a deployment company sees it, and do not analyze speech. Avoid filming conversations, and turn sound off where your camera allows. |
| Screens and paperwork | Avoid them when filming where practical: companies see your video as you filmed it. |
| Location | Used to tie the job to the right site. A deployment company sees the city, state and country of the job, not the address you typed. |
| Deployment companies | Posting a job means that we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job after an automated check that is designed to take names, addresses and contact details out of it, your answers to our questions, the kind of job and the city and state it is in. If you add a video, we share it without its sound, and any simulation we build from it. If you tell us what counts as the job done, we share that too. We share a job with no video only for a site in the United States, once you have agreed to share it and we know the job is yours: you are signed in with a verified email, or you opened the job from the link we emailed you. If your description holds a contact detail or a street address, we hold the job back and ask you to reword it. A job you started without a video under an earlier agreement is shared without a video only after you agree to the current one on the job's page. We do not share your name, your street address or your contact details with a deployment company unless you agree to meet it. When a deployment company looks at one of your listed jobs, we tell it how many other listed jobs you have, and how many of them are at the same place, and show them to it, without your name or your address. A job started before November 12, 2026 is shared with companies only after you agree to share it on the job's page. |
| Withdrawal | You can withdraw your job at any time from its page. It then leaves every company's view at once, and we ask any company that saved a copy to delete it. We cannot take back a copy a company has already saved. |
| After agreeing to meet | We ask the site and the deployment company what happened, up to three times (14, 45 and 90 days after they agreed to meet), and record their answers on the job. If you agree a deployment on Fullshift, each side can mark how it is going and report a problem, which we send to the other side by email, and we ask each side once how it went, when it stops or its agreed length ends. We do not show the other side your answer to whether you would work with them again on its own: a company's page shows only a count of what sites answered, once three have answered, and a company's answer about a site is shown to nobody. If the site and the company also agree to share a pilot's records with us, that agreement sets what we receive, who may see it and how it may be used. |

##### Deployment companies

Your account holds your company's name, the contact details you give us, your answers about jobs and any deployment offer you publish. A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only once you both agree to meet: when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer), or when it asks for your deployment offer and you confirm, or you chose to agree to meet as soon as a site asks. Answers you gave before November 23, 2026 stay under an alias. When you and a site agree to meet, we give you the site's email, the place it gave us and any name it gave us. If you publish your offer under the current offer statement, we list your company on Fullshift for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter, with your record on Fullshift: the number of jobs on which you agreed to meet a site, the site visits and deployments that followed, how each deployment went as you and the site recorded it, and, once three sites have answered, how many said the success rule was met and how many said they would work with you again. What you state about insurance, safety, repairs, remote operation and camera footage is shown on your page and to a site with your offer or your application, as your own statement. Your terms are shown only to a site whose job fits your offer on paper.

##### Sites

Your job holds your contact details, the place or address you gave us, the job description, your answers to our questions, your footage if you added it, the answers deployment companies gave, the deployment offers you asked for or accepted, the companies you agreed to meet and what each side told us happened after.

#### Cookies and similar technologies

Essential cookies and browser storage keep you signed in, protect forms from forgery, remember your cookie choices and keep an unsent job draft on your device. They are always on, because the website does not work without them.

Analytics cookies, from Google Analytics and PostHog, tell us which pages are used so we can improve them. Marketing cookies let Google Analytics measure whether our outreach works. Google Analytics, PostHog and optional analytics events sent to our own servers stay off until you allow the corresponding category, and neither category is pre-selected. We do not record sessions. If your browser sends a Global Privacy Control signal, we keep both off unless you turn them on yourself.

You can change your choice at any time: open cookie settings (also in the footer of every page).

#### Who we share it with

We share personal information with the providers below, only for the function listed and under contract. We also share each job with the robot deployment companies we approve. They receive the site’s description of the job after an automated check that is designed to take names, addresses and contact details out of it, its answers, the kind of job, the city and state, its video without its sound if it has one, any simulation and what counts as the job done if the site told us, only to decide whether they can do the job. They are not our providers. A site sees a company’s name and website with each answer the company gives (an answer given before November 23, 2026 stays under an alias), and the name, website, icon and terms of each deployment offer that fits its job. A site’s details go to a company only when they agree to meet: when the site accepts the company, or a deployment offer is asked for and confirmed, or sent and accepted. The company then receives the site’s email, the place it gave us and any name it gave us, and the site receives the company’s contact details. What a company publishes for anyone to see is listed on Fullshift as described above; a company’s terms are not. We may also disclose information when the law requires it, to protect people’s safety or our rights, or as part of a merger or sale of the business, in which case this policy continues to apply to it.

##### Hosting and storage

| | |
|---|---|
| Google Cloud and Firebase | Accounts and sign-in, database, file storage, hosting |
| Render | Application and API hosting and background jobs |
| Backblaze B2 | Storage for uploaded footage |
| DigitalOcean | Hosting for our internal operations tools, which can receive the company and job details from a request |

##### Payment records

| | |
|---|---|
| Stripe | Records, receipts and refunds of payments made before the free beta. No new charges are made during the beta. |

##### Email and communication

| | |
|---|---|
| Resend | Sending the emails the Service sends you |
| Google Workspace | Our email and documents |
| Slack | Internal alerts to our team, which can include your name, email and job |
| Notion | Internal operations and support records |
| Twilio | Text messages that send a filming link to a phone number you give us |

##### Analytics and error monitoring

| | |
|---|---|
| Google Analytics | Website analytics, with cookies only if you allow analytics or marketing cookies |
| PostHog | Product analytics, with cookies only if you allow analytics |
| Sentry | Error reports from the website, which can include your browser, IP address and the page you were on |

##### Maps and content delivery

| | |
|---|---|
| Google Maps Platform | Address suggestions when you type a site's location |
| Photon (Komoot) | Address suggestions when Google's are unavailable |
| Google Fonts and Cloudflare (cdnjs) | Deliver fonts and open-source scripts to your browser, which receive your IP address |

##### Abuse prevention

| | |
|---|---|
| Google reCAPTCHA Enterprise, through Firebase App Check | Confirming that a job submission or footage upload comes from our website rather than an automated script |

##### AI, 3D processing and compute

| | |
|---|---|
| OpenAI | Reading what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, taking names and contact details out of what sites and deployment companies write, picking a short summary of a job from the site's words, turning a company's question into one we ask sites with similar jobs, reading a deployment company's website when it applies or asks us to draft its offer, reading the public website of the company a site's work email names, drafting replies, and sorting incoming requests |
| Google Gemini | Watching site footage, with its sound removed, and frames from it, together with what the site wrote about the job, to draft and check the job description and to find what the simulation needs |
| Meta | Outlining objects and areas in site footage, with its sound removed, to prepare the simulation |
| Anthropic | May read what the site wrote about the job and frames from its video to draft the job description and prepare the simulation, draft replies, and sort incoming requests, for jobs started and requests sent under the version of this policy effective November 13, 2026, or a later one. For earlier jobs: only drafting the job description from video frames, when the site chose that option. Also reading the public website of the company a site's work email names, and drafting and sorting internal work where we configure it |
| DeepSeek | Drafting and sorting internal work, where we configure it |
| World Labs | Rebuilding a work area as a 3D scene from site footage, with its sound removed |
| Vast.ai | Cloud GPU servers that build and check simulations |

#### AI in the Service

AI providers working for us read frames from a site’s video, with what the site wrote about the job, to draft the job description. That is OpenAI, or Anthropic for jobs started and requests sent under the version of this policy effective November 13, 2026, or a later one, with Google Gemini checking the footage. For an earlier job, Anthropic receives frames only if the site chose that option. Before a deployment company reads what a site wrote, or a site reads what a company wrote, an AI provider listed above runs a check that is designed to take out the names and contact details our rules did not, for a job with or without a video. It also picks a short standard summary of a job, using only words from the site’s description once those have been checked; the summary is shown beside the site’s words, and the site can remove it. It also turns a company’s question or reason, after that check, into a question we may ask sites with similar jobs, and reads a deployment company’s own website when it applies, and the public website of the company a site’s work email names, for Fullshift’s own notes. We also use the providers listed above to build simulations and sort incoming requests. Each provider gets only what its step needs and receives footage without its sound. No provider may use it for its own purposes, and none receives your footage as training data.

#### How long we keep it

A job closes on the earliest of: the site owner asking us to close or delete the job; the site owner withdrawing permission to use the recording (for the footage, from that moment); or 12 months passing with no activity on the job from the site, a deployment company or Fullshift.

| | |
|---|---|
| Site footage and capture data | Existing recordings keep their original retention terms; longer retention requires separate authorization. The video, photos, timestamps, motion and depth data, the frames and any blurred copies we make from them and store with them, and the record of the site's authority and privacy review. Recordings collected under the version of this policy effective October 13, 2026 keep its 180 days after the job closes schedule, subject to applicable legal holds. Publishing this update, reaching its effective date, or accepting it later does not extend that period for existing recordings. A proposed period of at least 7 years for newly collected recordings requires legal review and the notice and authorization applicable to those recordings before it can apply. Our storage does not currently delete originals automatically on a schedule; that configuration does not override the applicable retention terms. Withdrawal and verified deletion requests use our deletion process, after we confirm the request and check for any legal hold. When a site withdraws permission, we stop using the recording from that moment. |
| Temporary processing files | 14 days after they are created. Scratch files from processing footage that sit in our temporary processing storage, unless a legal hold applies. Frames and any blurred copies stored with the capture are kept like the capture. |
| Simulations, company answers, agreements to meet and reports | 365 days after the job closes or the contract ends. The simulation, the answers deployment companies gave, agreements to meet, what each side told us happened after, and reports. Physical pilot records are included only under a separate agreement, which may set a different retention period and permitted use. |
| Account and contact details | While your account or job is open. Deleted or anonymized after you close your account, your job closes, or we complete a verified deletion request, unless a record below still needs them. |
| Support and privacy requests | 90 days after the request is closed. The messages and the record of what we did. |
| Payment, tax, security and legal records | As long as the law requires. Includes records of payments made before the free beta. US tax records are typically kept for up to 7 years. Records under a legal hold, or needed to investigate fraud or a security incident, are kept until the matter is resolved. |

#### Your rights and how to use them

To delete your account and personal data, open account deletion in Settings, where you can follow your request. Deletion is not immediate: we first check your jobs or company records, copies our providers hold and backups, then confirm what we deleted and anything we must keep. If you have no account or cannot sign in, email us.

Email privacy@tryblueprint.io from the address on your account, or include enough detail for us to find your records and confirm they are yours. Tell us what you would like us to do.

We acknowledge your request within 10 business days and complete it within 30 calendar days of confirming your identity. If we need longer, we tell you why.

We may keep some information when the law requires it, or when it is needed for a payment record, a legal claim, fraud prevention or security. If so, we tell you what we kept and why.

We do not charge for a request, and we do not treat you differently for making one. An authorized agent can make a request for you with your written permission.

#### California privacy rights

This section applies to California residents under the California Consumer Privacy Act, as amended by the California Privacy Rights Act.

| | |
|---|---|
| Selling | We do not sell personal information, and we have not sold it in the past 12 months. We do not knowingly sell or share the personal information of anyone under 16. |
| Sharing for advertising | If you turn on marketing cookies, Google Analytics may use them to measure whether our outreach and ads work. California law can treat that as sharing personal information for cross-context behavioral advertising. It happens only after you turn marketing cookies on, and you can turn them off at any time in cookie settings. |
| Global Privacy Control | If your browser sends a Global Privacy Control signal, we treat it as your request to opt out of sale and sharing: analytics and marketing cookies stay off and are not pre-selected. You can still turn them on yourself in cookie settings. |
| Sensitive information | We do not use sensitive personal information to infer characteristics about you, and we use it only as needed to provide the Service. |
| Your rights | California residents can ask to know, access, correct or delete their personal information and to opt out of sale or sharing, as described above, without being treated differently for asking. |

#### Where your information is processed

| | |
|---|---|
| Where we operate | Fullshift's beta serves sites and deployment companies in the United States, and our providers process data mainly in the United States. |
| Outside the United States | If you contact us from outside the United States, your information is transferred to and processed in the United States. We work with a site or company outside the United States only under signed transfer terms, such as standard contractual clauses. |
| Provider limits | Each provider receives only what it needs for the function listed above, under contract, and may not use it for its own purposes. We do not send site footage to any provider as general training data. |

#### Security

We encrypt information in transit and at rest, additionally encrypt contact details in our database, and limit access to the people who need it. No system is perfectly secure; if a breach affects your information, we will tell you as the law requires.

When you submit a job or upload footage on our website, we use Firebase App Check with Google reCAPTCHA Enterprise to confirm the request comes from our site rather than an automated script. reCAPTCHA collects hardware and software information, such as device and browser data and your IP address, and sends it to Google, whose use of it is governed by Google's Privacy Policy and Terms of Service.

#### Children

The Service is for businesses and is not directed to anyone under 18. We do not knowingly collect information from children.

#### Changes to this policy

We will post any update here with its effective date, and email account holders before a material change takes effect.

#### Contact

Privacy questions and requests: privacy@tryblueprint.io. By post: Blueprint Robotics, Inc., 6801 Burnet Rd, Austin, TX 78757.

## What publishing takes

Done in the change that publishes 2026-12-15.1:

1. Both documents get a new version id, the day it ships (for example 2026-12-16.1), recorded with the new pages'
   digests in `client/src/lib/legalAcceptance.ts`. The live 2026-12-09.1 pages move word for word to the "previous"
   slot, and every kept page moves one slot down, as each earlier version did.
2. As chosen (3A), acceptances of 2026-12-09.1 keep counting (the lists of earlier versions that still count), and the
   new version stays out of `LEGAL_VERSIONS_THAT_ASK_AGAIN`.
3. The AI providers' table is chosen by the Privacy version a job was started under (`server/agents/provider-privacy.ts`).
   The new version gets the same rows as 2026-12-09.1; otherwise jobs started under it would fall back to the
   strictest table.
4. The tests and guards that quote the live pages (`client/tests/legalPages.pinned.test.ts`,
   `e2e/privacy-pages.spec.ts`, `client/src/components/site/LegalVersionNotes.tsx` and its test, and the phrases in
   `scripts/brand/keep.json` marked "a sentence of the frozen Terms or Privacy pages") follow the new wording on the
   live pages and keep the old wording on the previous ones.
5. The Pipeline repository is checked for any list of Privacy versions that would need the new id.
