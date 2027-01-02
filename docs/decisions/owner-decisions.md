# Owner decisions log

This file is the record of how the website came to work the way it does: the
owner's dated directions and the reasons behind each rule. The rules that
stand today are carried by the checks (guard tests, pinned tests, types);
`AGENTS.md` is the short root guide. When a rule changes, add a dated entry
here and change the check.

Entries are newest first. An older entry is history: where it disagrees with
a newer entry, the newer entry is right.

## 2027-01-02: two questions about work between businesses (owner)

The site asked businesses about their job and budget, but never whether they
would pay another business to do it, and never asked a robot's owner about
taking outside work. Offered two optional questions, one for each side, with the
price asked earlier, the owner chose "Add two questions" and approves them before
they go live.

- **Right after a signup, before the estimate:** "Would you pay another business to
  do this work with its robot?", and up to how much a month. Then whether they
  would buy or finance their own robot. If so: "Would you take paid work from other
  businesses when your robot is free?", with hours a week and an hourly price.
- **Not a service.** The page says "We don't arrange work between businesses yet".
  The 2026-12-29 decision stands: the business owns its robot, and "Service only"
  stays off the site. The answers help decide whether that should ever change.
- **Private.** The answers are sealed with the request. Staff see them on it, and
  counted under "Ownership and pilots", where the monthly amounts of a yes and of a
  maybe are added up apart. They are no permission to tell another business or to
  email about other work.
- **Replaces** the part of the 2026-12-29 entry "Save the contact before the optional
  estimate" that opens the estimate as soon as a signup succeeds. It now comes one
  press later.

## 2026-12-31 — Fullshift pillars

**Main value prop:** Fullshift makes AI-powered physical labor accessible to any business, without needing an in-house robotics team. You own the robot. We make it productive.

**Elevator pitch:** “We help businesses put robots to work. You tell us what you need done, and we handle everything from picking the right robot to keeping it working.”

**Your 6–18 month thesis:** AI is about to do for robotics what it did for coding. Off-the-shelf robot arms will become capable of nearly any repetitive task that doesn't require fine finger movements. Accuracy comes first, then speed, then affordability. Hardware could become scarce.

**Fullshift's bet is that businesses will be able to buy a robot once and benefit from every subsequent breakthrough in AI through us.**

These statements guide every new project and review. The 6–18 months run from this decision. Check present capability separately. The business owns its first robot and Fullshift makes it useful over time. Older pricing examples, posting and introductions describe earlier workflows only. Honor signed terms and the permissions each site actually granted. Current service offers come from V2.

## 2026-12-29 — Save the contact before the optional estimate

On both public results, show a review request or a match alert alongside the
first optional hours question. A manager can submit immediately or work out
an estimate privately. Once the signup succeeds, make finishing the estimate
the main action. Save partial answers on the encrypted request as they go.
Keep hourly pay private unless the manager shares it separately.

A matching test supports a savings or capacity estimate. When no setup meets
the job requirements, show the current labor baseline or extra work needed.
Keep setup costs, payback and the equipment list for matching setups only.

## 2026-12-29 — Show the first-robot decision before the parts list

The home headline stays unchanged. The V1 result explains the measured fit,
shows the demonstration, compares monthly savings with startup costs, explains
Fullshift’s work and offers a deployment review before the equipment details.
Fullshift coordinates installation and safety with qualified professionals.

The proposed managed service is $3 per active station hour, including both
arms, plus $100–$500 per month for management. Show this in the comparison
and service description. A private check and a review request place no order.
The earlier rule against quoting Fullshift fees for job posts and introductions
stays in force. The pricing check now distinguishes these two services.

## 2026-12-29: what to buy, and where it goes (owner)

2026-12-29 (owner): show what to buy, with the makers' own amounts, and ask who receives it and where it goes. The site buys from the makers directly; no payment goes through Fullshift.

## 2026-12-29: a blank visit to the check page opens the home page (owner)

"why do we have this page instead of just directing them back to home page?"
Then: "Send them home". The home page's box is the same check, so `/post` and its
older address open only when they have something to show (`blankCheck.ts`).

- **Goes home,** with the address's tags: a visit with nothing in it, from our
  own "Check my job" links, old addresses, sign-up and "Check a job" in emails.
- **Stays:** a press on the home page's box and its results, a link that carries
  a job, every personal, edit, stop or offer link we email, and a check or job
  this browser still keeps. With posting switched on, it is the posting form.
- **The home page's closing "Check my job"** goes back up to the box and keeps
  what was typed there. It used to open the blank form and leave the words behind.
- **Replaces** the 2026-12-17 choice that the header's button opens the plain form.

## 2026-12-29: the line about saving a check comes off the button (owner)

"We save your check privately for one year to improve job checks" is gone from
under the home page's box and from the check page: "not needed to show".

- **What is kept has not changed.** The Privacy Policy (2026-12-28.1, in force)
  and the Questions page say it, with how long and how to have it deleted.
- **The record stays true.** A check records the notice it was sent under, so
  checks now carry `job-advice-2026-12-29.1`, a version with no text.
- **Still shown:** to a visitor from a link we emailed, that the check can be
  linked to that email; with a chosen video, that filming must be allowed.
- **Replaces** the 2026-12-21 choice to keep a short line there. The question
  noted then, whether the policy alone is enough, is still one for a lawyer.

## 2026-12-29: "Service only" comes off the site (owner)

The owner did not know the site offered a robot without owning one, and it does
not: the business owns the robot. "Remove it everywhere."

- **Gone:** the home page's "Prefer to pay for service only?", the Questions
  page's sentence on it, and "Service only" and "Lowest cost" in the equipment
  menu. A description that mentions renting no longer suggests either.
- **Kept:** an answer someone already saved. They still see it when they edit
  their request, and staff can still read, count and filter it.
- **The home page's ownership section** now says "Not available yet" and, in one
  paragraph, who buys the robot and what Fullshift would do.
- **Still open:** the trial before a purchase ("Try it at your site", "On-site
  trial") is worded as before. Who pays if an installed robot does not pass is
  not decided.

## 2026-12-29: "What you can count on" comes off the home page (owner)

The owner removed the section and its three cards (the check stays private, you
choose who to meet, the check is free). Only the words left the page: who sees a
site's details has not changed, and the Privacy page and the job pages still say
it. A visitor from an ad still sees "Example description" in that place.

## 2026-12-29: no separate robot owner; the business owns the robot (owner)

The owner dropped the third party that would have bought the robots and hired
them out to sites: it added complexity the customer's problem does not need.

- **The model now:** the business buys or finances its own robot. Fullshift
  picks the equipment and the AI, coordinates installation, checks the work and
  manages it. The customer has one point of contact.
- **What it replaces:** the marketplace, in which a site posts a job, deployment
  companies apply and Fullshift introduces them, as the description of what
  Fullshift does. The 2026-12-20 entry that parked V2 is replaced too: V2 is
  where the service is delivered, and this website stays the front door.
- **Agreements already made** stay as they were signed.
- **Asked to fix the instruction files,** the agent rewrote the top of
  `AGENTS.md`. "Build nothing new on the marketplace" there is the agent's
  reading of this decision.
- **Not changed by this entry:** any page, any recorded statement, the Terms,
  the posting switch or any code. The Terms, the signup promise and the shared
  blocks of `VISION.md` and `PLATFORM_CONTEXT.md` still describe the marketplace.

## 2026-12-29 — Managed automation on the public website (owner)

Keep “Could a robot handle this task?” and a simple first check. Explain the
service Fullshift is exploring before visitors sign up. A business could buy
or finance the equipment and have Fullshift help choose, install and manage
it. Explain how a pilot would work and what ongoing management would cover.
Leave a pricing calculator until the economics have been validated.

The homepage gives ownership its own section. The public header links to
ownership and the four steps. Providers can still reach the jobs page from
the footer. Results expose optional equipment and pilot preferences before
email signup. The public wording for a pilot is “on-site trial”. Choosing an option alone does not send a request, apply for
financing, book a pilot or authorize additional email.

## 2026-12-28: who used an outreach link, and an example answer on the home card (owner)

The owner asked to see who opened a link we emailed, typed or left. Offered tagged
links (how many per batch opened, finished and signed up, with no names), a count
per batch that adds typed, pressed and saw a result, and a list per person, the
owner chose the list per person.

- **What is kept:** for each personal link, the address we sent it to, our own
  label for the message, and when it was first opened, when someone first typed,
  pressed the check button, saw a result or signed up on that visit, and when the
  link was last used. What someone types is never recorded.
- **Where and how long:** on our own servers, for 365 days after the link was
  made. It does not go to Google Analytics, PostHog or Meta. It rests on the
  browser's website analytics choice, and "Turn all off" stops it. A job
  check sent from the page stays linked to its email either way, as before.
- **Our own visits** are kept apart as "Our own test".
- **Privacy 2026-12-28.1** says so and is in force the same day ("just change it to
  today"). It replaces 2027-01-02.2 before that version took effect and keeps its
  text, which is kept in `client/src/pages/PrivacyAnnouncedVideo.tsx`. It also
  adds the job-check sentences owed since 2026-12-21 and corrects one sentence
  about advertising measurement.
- **The Terms do not change** (2027-01-02.1, from January 2), and the place of a
  visit is still not collected before then. Nobody is asked to agree again.
- **The home card:** the owner chose card A, so an example answer replaces the
  example figures of 2026-12-16. The answers are our own check's, run that day on
  the exact words shown.

## 2026-12-24: one clearer sentence about a video in the Privacy Policy (owner)

The Privacy Policy said "A video is optional and is for deployment companies to
look at." A video added to the job check on the home page is never shown to a
company, so the sentence now starts "A video on a posted job is optional". Shown
both sentences, the owner answered "Approve the new sentence".

- **Privacy 2027-01-02.2** holds it, in force from January 2, 2027 like the
  2027-01-02.1 it replaces. That version had been public for a few hours, so its
  text is kept in `client/src/pages/PrivacyAnnouncedLocation.tsx`.
- **The Terms do not change** (2027-01-02.1): their sentence is about a posted
  job already.
- **Nobody is asked to agree again**, and no email is sent.

## 2026-12-24: a robot station reports any trouble, and the site notices silence (owner)

The owner asked for Station to "monitor/analyze for ANY scenario that is realistic
+ understand who to notify, when, how" and to send what it collects to the website.
Fleet knew only about camera trouble, and a station that lost its power or its
network looked the same as a quiet one.

- **Any trouble:** a paired station sends what is wrong, since when, whether
  somebody has it and whether work is held (`POST /api/fleet/watch`). Fleet shows
  a card for each station that needs somebody, worst first, and folds the rest into
  one line when there are more than three. A card is green only when nothing at all
  is known to be wrong, in the trouble, the held units, the robot, the cameras or
  the last check. A report older than three minutes never counts as fine: Fleet says
  "Status unavailable", and still says what was wrong in it. A camera hold that no
  later camera report cleared still counts for a day, as "Camera review not
  finished".
- **Emails** go only to people who turned alerts on: for new danger or trouble that
  needs somebody now, when a person must say that work may count again, and when
  nothing urgent is left. A new danger goes at once. The same danger again goes at
  most every 15 minutes. All others, but those about silence, share four an hour for
  one station. One that finds no room, or does not get through, waits and is told
  later if it still holds.
  Trouble that can wait until later today is on the page only. Trouble that the
  station's camera reports show as a hold is told by the camera emails alone.
- **Silence:** when a station that is in a shift has not sent any report for 20
  minutes, the site says so once by email, with the trouble in the last report, and
  once more when it is back. It stays quiet after the shift, for a disconnected
  station, and for one that never said when its shift ends. Fleet shows a station
  that stopped outside its shift as "Not in a shift", which needs nobody unless
  something was wrong in its last report. While the site itself takes no reports
  nobody is called silent, and after that every station first gets five minutes to
  report.
- **A viewer** (the site) sees and is emailed any danger, and trouble the site can
  act on, by name. The rest is "Equipment issue under review", without the
  cameras or the checks. The page says the same when only a camera or a check is wrong.
- **Shift facts** in Fleet: units good without help, how often somebody stepped in,
  where the time went, how fast work came back and what is held. What nobody
  recorded says "not known", never 0.
- **What is kept** is fixed words, counts and times. A kind of trouble the site does
  not know shows as "Other trouble", and its word is not kept.
- **Unchanged:** camera reports and their emails, who can be given access, and what
  a job's shift report may hold. The site never stops or restarts a robot, and
  Fleet is not an alarm: every email says to use local emergency procedures.

## 2026-12-24: simulation is not a focus; a video is only to look at (owner)

Asked whether companies should still open a simulation built from a site's
earlier video, and whether a new video should be scanned again when the earlier
scan failed at no cost, the owner said: "we are NOT focusing at all on
simulation for now - lets remove that from all docs", "video is JUST for
reference to operator for now" and "NO to both".

- **Docs:** the guides no longer describe a simulation as part of the service.
  Dated records keep what was true on their day. The shared blocks of
  `PLATFORM_CONTEXT.md`, `VISION.md` and `WORLD_MODEL_STRATEGY_CONTEXT.md` are
  edited in the Pipeline repository; until then the note above each block says
  to skip those parts.
- **The two answers** match how the site works: a simulation from an earlier
  video stays closed once a new video is in, and a new video is not scanned by
  itself.
- **The site, switched off the same day.** The owner then said "Switch
  simulation off". The button and the simulation wording come off the site, and
  the code is kept for later: one constant, `SIMULATION_ENABLED` in
  `client/src/lib/simulationRequest.ts`, is off. While it is off nothing new is
  asked for, paid for or sent for a simulation, no email about one is sent, and
  no page offers or shows one. A simulation already paid for is still stored if
  it arrives, and a withdrawal still removes it.
- **Wording, approved the same day.** The owner was shown every changed
  sentence, before and after, with the last policy email, and answered "Approve
  wording & email". The Terms and Privacy Policy of January 2, 2027
  (2027-01-02.1) no longer offer simulations and say what happens to those
  already built. The line above "Add a video" (`2026-12-24.v12`) loses only its
  clause on a simulation. It stays switched off (`ADD_VIDEO_STATEMENT_V12`)
  until the Pipeline lists that version, which refuses a capture recorded under
  one it does not know; the line in use until then allows more than the site
  does. Asked about that change in the Pipeline, the owner said "Leave Pipeline
  for now".
- **The last policy email** (`legal-2027-01-02-location-and-notices-v1`) now
  covers three changes: approximate location, notices on the website, and no
  more simulations. It went to the account holders with a confirmed address,
  once, on 2026-12-24, after the new pages were live.

## 2026-12-24: visit numbers count likely people only (owner)

The site counted 128 visitors on December 23 while the ads had never delivered.
101 of them arrived within 21 minutes of the ads being created, all with one
Facebook placement, 81 with under a second of active time, and every address the
server saw was Cloudflare's. The owner asked for the recommended fixes before
the ads start on January 4, 2027.

- **The visit report** counts likely human visits only, and names what it left
  out: ours, or suspected automated (a declared bot, a scripted browser, Meta's
  own network, or a data center visit or a sudden rush from one ad placement that
  did nothing).
- **Our own visits** are left out without anyone switching anything: a browser
  where staff signed in, a network staff used in the past week, and any copy of
  the site that is not the live one.
- **A guess never changes a record.** Network, bot and rush guesses affect the
  report only. Job checks, signups and jobs behave as before.
- **A tagged link is not a paid visit.** Paid visits are confirmed only up to
  the clicks Meta reports for that ad and dates, entered by staff. The schedule
  is `adFlights` in `client/src/lib/paidSource.ts`; change it when Ads Manager's
  changes.
- **Approximate place** (country, state, city) is looked up on our own server and
  the address is not kept. It is off until `FULLSHIFT_VISIT_LOCATION=on` and the
  Privacy Policy version that says so has taken effect.
- **Request logs name nobody.** The server now sees each visitor's own address, for
  its limits and this report. A request's log line no longer holds an address or a
  browser name, and a job keeps the address it was posted from only as a keyed hash.

## 2026-12-24: approximate location, and a website notice in place of policy emails (owner)

The owner asked to collect approximate country, state and city with privacy
disclosures, and to stop promising an email for every policy change.

- **Terms and Privacy 2027-01-02.1** are published ahead of January 2, 2027. The
  Privacy Policy says website analytics keeps the country, state and city of a
  visit for 30 days, without the IP address. Both documents promise a notice on
  the website before a material change takes effect, in place of an email.
- **One last email** to account holders, covering these changes and the end of
  simulations, was owed before January 2, 2027, because the promise in force until
  then covers them. No code sends it; the owner approved the words and the
  recipients the same day (see the simulation entry above), and it was sent on
  2026-12-24.
- **Nobody is asked to agree again.**

## 2026-12-23: the signup notice covers questions and progress (owner)

A signup agreed to match emails only, so staff could not follow up on a
promising job.

- **The signup notice** says "email you about matches, questions and robot
  progress for this job" (`task-waitlist-2026-12-23.v2`).
- **Earlier signups** keep what they agreed to: match emails only. The staff list
  says so on each one.
- **Nothing more is asked at signup.** Asking for role and site in the welcome
  email, or for role beside the email box, was tried and dropped before going
  live. The owner: "why would we ask for role?? if we can just use their email
  to find all that info later on?"
- **The box says "Work email"** and still accepts any address. Signed-in staff see
  the address beside the request, so the owner can research companies by hand
  each week ("doesnt need to be automated").
- **Unchanged:** the welcome email, the optional questions under "Improve your
  match", and staff approval of every match email. Nothing sends questions or
  progress updates on its own.

## 2026-12-23: the company is Fullshift Robotics, Inc. (owner)

The owner said the company is Fullshift Robotics, confirmed "Yes, legally
renamed", and to the registered name Fullshift Robotics, Inc. "Yes, with Inc."

- **The site and emails** say Fullshift Robotics in the footer, on Questions and
  under every email (`COMPANY.name` in `client/src/data/company.ts`).
- **Terms and Privacy Policy** name Fullshift Robotics, Inc., doing business as
  Fullshift, from version 2026-12-23.2 (`COMPANY.registeredName`). Nothing else in
  them changes, nobody is asked to agree again, and no email is sent.
- **Every earlier version** still names Blueprint Robotics, Inc., the name it was
  agreed under. Those pages read `COMPANY.legalName`, so that value stays.
- **Unchanged:** the postal address, the `@tryblueprint.io` mailboxes and the
  "Blueprint:" that starts a text message. This replaces "The company" under the
  2026-12-14 rebrand entry.

## 2026-12-22: website measurement starts on in the United States (owner)

The owner asked why the site shows a cookie banner when well-known startups do
not, then said "no privacy policy is outdated - we want to track everything",
chose "No banner in the US" and "Analytics and Meta ads", and said "switch on".

- **United States:** a visitor whose device is set to a US time zone sees no
  banner. Website analytics and the Meta Pixel start on. "Your privacy choices"
  in every footer turns them off, in one press with "Turn all off".
- **Everywhere else:** the one-line banner still asks, and both stay off until
  the visitor accepts.
- **Always off:** a browser that sends a Global Privacy Control or Do Not Track
  signal, and any browser that has said no. Click maps and timed steps still wait
  for their own choice.
- **The Privacy Policy** says so from version 2026-12-23.1, effective December 23,
  2026. Measurement does not start on before it takes effect. The Terms do not
  change, and nobody is asked to agree again.
- **Account holders:** the policy promises them an email before a material change.
  It went to the accounts with a confirmed address on December 23, 2026, before
  the version took effect (approved by the owner; notice
  `privacy-2026-12-23-us-measurement-v1`). Measurement stays off in a browser
  where an older account without a confirmed address is signed in.
  `ACCOUNTS_TOLD` in `client/src/lib/client-env.ts` holds this.
- **The switch:** `US_STARTS_ON`, in the same file.

## 2026-12-21: posting a job is off until both sides are ready (owner)

After a set of redesign mockups, the owner said: "idt there's actually a need
to even allow posting of jobs yet UNLESS we start getting data from our
outreach saying both sides are ready - let's stick with current design but
change this".

- **What a site can do now:** check a job privately, add a video to the check,
  and ask for a private email when a company could help. The site's design is
  the one it had. Every "Post a job" button and link reads "Check my job", and
  `/post` is the check alone: no address, no email to post with, no "Post my
  job", no "Ask to meet". On the home page the header has no button, because
  the box on the page is the check.
- **One switch:** `POSTING_OPEN` in `client/src/lib/client-env.ts`, on only when
  `VITE_POSTING_OPEN` is "1". The posting code and its words are kept, and
  their tests run with it on (`playwright.fixtures.config.ts`, project
  `posting`; the `SiteCaptureStart` tests).
- **Who can still post:** a site that opens a match email our staff checked and
  sent, to meet that company, and a site whose job was already on its way. The
  server still takes posts for those two; the switch is on the pages, not on
  `/api/inbound-request`.
- **Jobs already posted** are untouched: their pages, answers and introductions
  work as before.
- **To open posting again:** set `VITE_POSTING_OPEN=1` where the site is built
  and run, and deploy. Three things are files, not on the switch, and say
  posting is closed or name only the check: `client/public/llms.txt`,
  `client/public/llms-full.txt` and the share picture
  (`scripts/brand/render-assets.mjs`).

The "For robot providers" page was left as it was.

## 2026-12-21: "Add video" sits inside the text box (owner)

Shown the live home page, the owner said the "Add video" button "looks bad"
between the two buttons, and asked for it "in the bottom left of the actual
text box container (like how tab to fill is bottom right)", as the V2
prototype has it.

- **Where it is:** inside the home box at its bottom left, a quiet grey line
  with a paperclip. The Tab hint keeps the bottom right. The button row is the
  two buttons it was before there was a video.
- **Words never run under it:** the box keeps one line at its bottom clear, as
  padding. Above 580 px the box already rested one line taller than its
  longest placeholder, for the Tab hint, so its heights there are unchanged and
  the box now starts to grow one line of typing sooner.
- **A phone's box is one line taller:** it had no line to spare, so it went from
  112 px to 135 px, and from 84 px to 107 px on the smallest and shortest
  screens. "Check my job" and "I deploy robots" are still on the first screen at
  320 by 640. This changes the 2026-12-17 rule that a phone keeps the box
  height.
- **Tab order:** from the box, Tab goes to "Add video" and then to the first
  example. It used to go straight to the first example.

This also undoes the fix of earlier the same day that made room for a third
control in the button row at tablet widths: the row has two again.

## 2026-12-21: the check's words cut to the minimum (owner)

With the video on the home box live, the owner asked whether its sentences had
to be shown on the pages or could go in the Terms and the Privacy Policy. The
agent's answer: only one of them is new on a page, and that one should stay. A
check needs no account, so a visitor has agreed to neither document before
checking, and the line shown with a chosen video is the person being told, at
the moment they add it, that filming must be theirs to do. The agent offered
the shortest wording it thought still did the job, and the owner said "cut it
to the minimum".

What changed:

- **Under the box**, before a check: "We save your check privately for one year
  to improve job checks." (`job-advice-2026-12-21.1`). It was "We save your
  description, any video you add and results privately for one year to improve
  job checks."
- **With a chosen video**: "Only add video you're allowed to film and share.
  Companies won't see it." (`job-check-video-2026-12-21.v1`). It was "By adding
  a video, you confirm you're allowed to film and share this work area.
  Companies won't see it, and we remove the sound." The sound is still removed.
- **The Questions page** has no sentence of its own about a video any more.

The earlier versions stay pinned and are still taken from a page loaded before
the change, each for what its words cover; a check or a video keeps the version
it was pressed under.

One thing the agent did not cut, and the owner has not yet seen: the Questions
page's two answers still name the video in a few words ("and any video to
Google", "any video"). Without them those answers would say that a check goes
only to OpenAI and that only words are kept, which stopped being true when the
video went live. The owner can cut them too; the page would then be wrong until
the Privacy Policy says it.

Owed to the Privacy Policy, and done in 2026-12-28.1: before that version it had
no sentence about job checks. This note asked it to say what a check keeps (the
description, any video without its sound, the results), for how long (a year;
a video no check used, a day), who reads it (OpenAI the words, Google the
video, and what the video shows goes to OpenAI with the words), that no
deployment company sees it, and how to have it deleted.

No lawyer has read this wording. Whether a notice in the policy alone would be
enough is a question for one.

## 2026-12-20: a job check can take a video (owner)

Asked whether the home page's box should take a video as the V2 prototype's
does, the agent first answered that a video needs a posted job. The owner
answered that the same check could read the video and add what it shows to the
analysis, and that a site which checks a job now would otherwise be asked for a
video later. The agent laid out what that takes and the owner said "Build it".
Asked which model should read the video, the owner chose Gemini Neon ("i think
gemini neon is the move"). The owner then asked for the work to be merged and
deployed when complete.

What changed:

- **The home box** has an optional **Add video** button in its button row,
  after "Check my job". The box, the examples and the Tab order before the row
  are as they were, and the box still needs words. Nothing leaves the device
  before the press.
- **The first answer is from the words**, exactly as without a video. The video
  goes up beside it. When it has been read the check runs once more with what
  the video shows, and one line under the result says where the video stands.
  A video that cannot be taken or read never holds the answer back.
- **The server** takes MP4 or MOV up to 150 MB and two minutes, removes the
  sound, stores only that copy, has it read once, and seals the reading with the
  video's record. A used video is kept as long as its check, one year; an unused
  one is deleted after a day.
- **Staff** see on a check that it used a video and what the reading said.

The rules the checks carry:

- A check's video is not a job's video. It has its own storage prefix, which
  frame extraction does not act on, so nothing downstream receives it. A job's
  video is still added on the job page, and the posting form still takes none.
- No deployment company sees a check's video or its reading. Showing one to a
  company needs the site's own press at that time, which is not built.
- Quotes and figures in a result still come from the person's words alone. The
  reading travels beside the description and is never quoted as the person's.
- The reader is asked for no times and no counts. Counting repetitions from
  video is unreliable in every general model the owner compared, and a wrong
  cycle count becomes a wrong throughput. The video is kept, so cycles can be
  measured properly later.
- Money: the job check has no limit of its own (owner, 2026-12-18) and reading
  a video is a second paid service, so videos have their own limits, counted
  before any bytes are accepted: 100 a day in all and 5 a day from one visitor.
  A daily limit of 0 turns videos off. The reading model is its own setting, so
  the model and spending guard for a posted job's video are untouched.
- The button is offered from the first draw. Once the page is idle it asks the
  server whether a video can be read right now, and a plain no takes the button
  away, so no visitor is offered a video that could not be read.
- The notice shown before a check names the video and has a new version,
  `job-advice-2026-12-20.1`. The statement shown with a chosen video is recorded
  with the video as `job-check-video-2026-12-20.v1`. Both are pinned in
  `client/tests/recordedStatements.guard.test.ts`.

Changed the same night, after a review by a second agent that had not seen the
first one's reasoning and before anything was deployed:

- The second check, with the video, is quiet. The first answer stays on the page
  while it is out and stays for good unless the second one comes back made with
  the video. As first written, a second check that failed replaced a good answer
  with a failed one.
- The server says with each answer whether it used the video, and the page says
  a result includes the video only then.
- The line under the result ends with **Remove video**, which takes the video
  out of later checks and deletes it at once.
- A video counts against the day's limits only once it is known to be one the
  box takes. Before that only the visitor's own tries are counted, so empty
  uploads from one address cannot use up the day for everyone.
- A video's record is written before its file, so the worker that deletes by
  record can never miss a file. A video's id never enters a request log.
- A page loaded before the notice changed still presses under the earlier
  version. Its words cover a check without a video, so that check is taken and
  recorded under the version pressed (owner, 2026-12-02: an earlier press stands
  while its words cover what happens).

Not built: carrying the video onto a request to be told, so it is there when a
site is written to later, and any way for a company to see it. The Privacy
Policy and Terms pages are unchanged; the Questions page says what happens to a
video.

The three new sentences a visitor reads (the notice, the statement, and the
lines under the result) are the agent's draft. The owner asked for the work to
be deployed without first reading them, so they are live as drafts until the
owner accepts or changes them.
## 2026-12-20: the staff Numbers page starts with what the site has collected (owner)

With V2 parked, the owner asked for totals of what this website now collects:
job checks, requests to be told and company applications. The staff Numbers
page counted posted jobs and what happens after them, and none of these. The
owner also asked for every sentence, button and step to be questioned before
it is kept.

The page (`/admin/numbers`, staff only) now starts with **Collected so far**:

- **Sites**: job checks, how many of them came through one of our outreach
  links, requests to be told and site jobs, each with its last 7 days.
- **Deployment companies**: applied (with its last 7 days), waiting for a
  decision, approved but not in yet, and able to see jobs.
- **Which jobs are being checked**: the job checks by kind of job, by state
  and by what the site wants, each with its last 7 days. The eight states with
  the most checks are named and the rest are one row. A check with no value
  read is counted as "Not read", never dropped.

The rules the checks carry:

- Counts only. No description, assessment, request or email is opened. The
  breakdown reads the three summary values a job check already stores. This is
  the use `docs/legal/private-task-updates.md` allows for job checks: to
  understand demand. A job check still gives no permission to contact anyone.
- A job check is one attempt, so one site can count more than once, and the
  page says so. Checks are counted for the 365 days they are kept.
- A check counts as from an outreach link by the mark the check already
  carries. The link is never resolved here, so no recipient or message label
  is read. Staff make these links under **Jobs → Review job checks → Create
  outreach links**; a check that came any other way is not marked.
- A request to be told counts once its email is verified, under the current
  permission and within its year. Its kind of job, state and condition stay
  sealed inside the request: staff filter them under **Review private
  requests**, and this page does not open them.
- Company applications leave out our own invitations, technology partners and
  the internal test company.
- Each number is on the page once. Site jobs and approved companies not in yet
  moved up out of the block below, which is now headed **After a job is
  posted** (it was "Totals so far") so the two blocks are not read as one.
- A number that could not be read shows "?", never 0.

This change collects nothing new. It reads what is already stored, and no
public page changed. The owner has not yet said what number counts as enough
to go back to V2, so no target is built. The wording on the page is the
agent's draft until the owner accepts it.

## 2026-12-20: this website first; V2 is parked, and what it needs to become real (owner)

Fullshift V2 is a private prototype of the next version of this website
(repository `ognjhunt/Fullshift-V2`): one offline file that simulates the whole
flow for a site and for an operator. Asked whether a "Set up your station"
block for operators belonged on this website or in V2, the owner said V2: "V1
is all about just doing the initial outreach and getting a sense if a robot
currently can do your site's job", and "we don't really have to worry about
the operator setting anything up in V1". Later the same day the owner said
they will "focus on v1 and then come to v2", once this website has enough
traction and operators ask to pilot or deploy.

So this website comes first and V2 is parked. Nothing in the product changed
with this entry. Pull request 1633, which adds hints for operators about the
Fullshift Station folder, was made a draft and put on hold the same day for
the same reason.

The owner asked for the list below to be kept where any agent will find it. It
is the agent's list, not a decision: what V2 needs to become real, in the order
the first paid job would hit them. The same list is at the end of `PRODUCT.md`
in the V2 repository.

1. **A shared job record.** Accounts, and the agreed job: what one unit is,
   what does not count, the price. This website already has that machinery for
   real: accounts, job posts, agreed terms, a deployment record, shift reports.
2. **An inbox for station results.** The Fullshift Station folder
   (`github.com/ognjhunt/fullshift-station`) produces the count and the
   pictures behind it, and nothing receives them. This is the biggest missing
   piece.
3. **The site's own receipts.** V2 says proof at volume comes from the site's
   records, but there is no real way to bring them in and compare.
4. **The job as a link an agent can read, and a place an agent can submit to.**
   It matters more each month, as operators and sites both work through agents.
5. **Getting paid.** A statement first, then real collection later. The
   business model is still marked undecided in `VISION.md`, so this is a
   decision before it is a feature.
6. **The bridge from this website.** Matching the jobs collected here to an
   operator's proven record, so a site hears when a robot can do its job.

## 2026-12-17: the site audit's wording, the company pitch, the saved-request page and weekly research (owner)

The owner attached the 17 December live-site audit and asked to implement its
recommendations with the fewest steps: "best practices best UX possible - MAKE
IT SUPER SIMPLE/EASY". Later the same day the owner said another tool is
fixing "the ai aspect" and, offered three ways to split the work, chose "Only
what Codex isn't doing". So this change leaves alone how a job is read (pay,
targets, schedule, budget), what a private request stores, the cost comparison
and the AI check. The answer-first results layout and the company list's
filters wait for that branch.

What changed here:

- **Home.** The headline stays "Could a robot do your job?" with "Check my
  job". The audit's "Could a robot help with this task?" was built first; shown
  three headlines side by side, the owner chose "Original", then said "i like
  'job' more than task", so today's new wording says "job". New under it: a
  line saying what the check shows, the box label "What do you do, and what
  would you like to improve?" and "Free. No email needed to check. Nothing gets
  posted." The moving example holds still while the visitor types. The example
  figures stay as decided on 2026-12-16.
- **Tab takes the example.** The owner asked: "i want to be able to hit tab
  and then basically it populates/keeps the writing of the placeholder (or
  even adds more too it)", then "add the fuller version too". Tab in the empty
  home box takes the example it shows as the visitor's words, without "e.g.",
  and adds a sentence saying what that site wants to improve (no figures; each
  reads as one goal and leaves the kind of job as it was). The next Tab moves
  on, and Shift+Tab is never taken. A hint, "Tab to use this example", shows
  only while the box is focused and empty on a device with a keyboard. The six
  example buttons under the box add the same sentence to their example (owner:
  "make the example buttons add the second sentence too"). Then the owner said
  "just add the second sentence in genreal for the placeholders": where the box
  has room (wider than 580 px) the placeholder types the fuller example, so Tab
  takes what the visitor was reading. The box there rests tall enough for the
  longest one and a free line for the hint, so it never changes height as the
  placeholder types. Phones keep the short sentence and the box's height. On
  /post an untouched fuller example is still treated as an example: a link may
  replace it, and no AI check is offered for it.
- **Names.** Signed out, the header says "Robot companies" and "For robot
  providers"; a signed-in company keeps "Find jobs". A company's first step is
  "Request access" everywhere, and it "responds to" a job. The trust card says
  "Only approved companies see your full posted job.", because the company
  list also shows researched companies that have not joined.
- **Find jobs.** "Find work your robots can do." and a block, "What you get
  once approved", naming five things the code already does: job preferences,
  emails for matching jobs, three ways to respond, a standing offer, a page
  with past deployments. The access form says what happens next when it is
  reached from a job or a claim. The job-preferences card says what saving and
  skipping each do to emails.
- **Help.** A first Questions group, "Checking a job". The cookie dialog says
  no optional analytics run today (none exist in the code); the Privacy Policy
  is unchanged.
- **A saved request.** `/post#stop-updates` now shows the saved request before
  anything is deleted: enter the stop code, see the task, state and condition,
  then delete or keep. The code is still typed, never in the address.
- **Staff.** "Start from a change" lists the requests a company link or a
  reviewed evidence key fits. It reads only. Each email is still previewed and
  approved one at a time, so the 2026-12-16 entry below stands: this prepares
  candidates for staff, it does not match or send.
- **Weekly research.** `npm run research:watch` and a Monday workflow read the
  public pages the site already cites and report which changed and where staff
  should look. No model call, no private request, no database. The snapshot
  holds hashes only. A run that finds a change ends failed so GitHub emails
  the owner, the way the uptime probe does. See
  [the runbook](../runbooks/capability-research.md).

Added the same day, on top of the other tool's branch once it was merged in:

- **Company list.** The page is named "Robot companies", as the header link
  says. Kind of job and State come first; the robot filter sits behind "More
  filters", which opens and says so when a robot is set. One line under the
  filters counts the companies on Fullshift and links to those not on
  Fullshift yet. The lead keeps the wording approved on 2026-12-16 ("what
  they charge").
- **Checking a job.** The form's name and the tab title follow the heading
  ("Check your job" while a job is checked). The cost section is always
  "Compare costs", since there may be no saving. The quiet button that opens
  the posting step reads "Continue to post"; the final "Post my job" button
  and its consent line are unchanged. "A presented item" became "an item set
  out ready to pick up".
- **Home headline.** The owner: "i want the header two lines if possible".
  It is sized from its own column, so it reads "Could a robot" over "do your
  job?" at every width; on wide screens that is 85 px, down from up to 99.
  The longer box label now has its row to itself, and "U.S. sites only for
  now" closes the small print under the buttons.
- **An empty box, a restored draft, and one unposted draft.** The owner
  asked "why is 'check my job' enabled with just placeholder text/without my
  own input? and then when i click it why do i always see this" (/post holding
  words typed earlier), then "and why do i see previous job when i didnt have
  any previous job??" and "but this is an incognito new window...". Both were
  the visitor's own unposted words, kept in that browser only. We proposed
  three changes and their wording; the owner said "Build all three". "Check my
  job" with an empty box stays on the home page, puts the cursor in the box
  and says "Describe your job first, or press Tab to use the example." (where
  the Tab hint can show) or "Describe your job first, or pick an example
  below." (elsewhere); the button stays enabled, and the header's "Post a job"
  still opens the plain form. On /post, a draft this visit did not bring says
  "You wrote this here earlier. It is saved only in this browser." with
  "Start over", which clears it from both of the browser's stores. "Resume
  previous job" was first renamed "Go back to your earlier draft: “…”". The
  owner then asked "but the user never wrote anything earlier so why are they
  seeing that button...like its a new tab and incognito - that shouldnt be
  showing - why is this even a feature", and said "Remove the link". The link
  is gone, and so is the separate copy each check kept. The browser now keeps
  one unposted draft, the last thing checked: a new check from the home page
  replaces an unposted draft with other words, details included, and opening
  the check screen plainly shows that last check. A link's words never
  replace typed words; they are offered above the box ("Use these words",
  "Use this example"). A job that was posted or saved is never touched.

Left as they were, by rule: the "Blueprint news and updates" opt-in label (a
recorded statement; a new wording needs a new version and the owner's yes) and
the Privacy and Terms pages.

## 2026-12-16 — Check the job first and request private updates

The owner asked to lead with evaluation, preserve the marketplace and give a
private request priority when there is no clear offer. The owner approved a
separate voluntary notice, asked for short wording and removed the individual
reviewer assignment. Verified Fullshift staff can review a request and approve
one relevant match. No public or company access, prospecting, automated matching
or account permission change. The site's own post and mutual meeting choices
remain separate. See [the notice and staff steps](../legal/private-task-updates.md).

## 2026-12-16: every home example has its own estimate (owner)

Only the first of the home card's six examples (pack orders) had an estimate
under its title; the other five showed a blank area, because all the panels
share one height. The owner asked: "what happened to example jobs 2-6? why
is #1 the only one filled out?". Offered two ways to fill them, the owner
chose "Draft the figures", then said "make the figures realistic for each
type of job". Shown the draft and asked "Build the six examples with the
draft figures as they are?", the owner answered: "Build the figures".

**The six examples.** Each is one person doing the clip's job, with three
example companies (Company A by the robot, Company B by the thing done,
Company C by the robot) and the figures worked out at run time by the post
page's maths:

- Pack orders: packing 40 orders an hour, 80 hours a week at $17 an hour.
- Fold towels: folding 100 pieces an hour, 56 hours a week at $17 an hour.
- Stack cases: stacking 250 cases an hour, 80 hours a week at $19 an hour.
- Portion food: making 900 portions an hour, 80 hours a week at $17 an hour.
- Move totes: making 120 trips an hour, 80 hours a week at $19 an hour.
- Feed parcels: feeding 1,200 items an hour, 80 hours a week at $18 an hour.

Example 1 moved from $25 an hour and 40 hours a week to $17 and 80. Of the
eighteen company rows, 13 save and 5 cost more. The note prints the pace
with a thousands separator ("1,200 items an hour").

**Where the figures come from.**

- Pay an hour: the post page's starting pay for each kind.
- Hours a week: an estimate, not sourced (two 40-hour shifts; laundry seven
  8-hour days).
- Hand pace: packing 40 (published figures range 20 to 60); folding 100 (80
  to 120, weakly sourced); cases 250 (a material-handling dealer's "rough
  estimate" of 180 to 360); portions 900 (a robot company's statement of 15
  to 20 trays a minute per worker); tote trips 120 (an estimate, nothing
  published); parcels 1,200 (a conveyor maker's 1,000 to 1,300 per
  operator).
- Hourly and monthly rates are real published prices, each from one
  company: $14 and $18 an hour is one company's price list for palletizing
  and picking, borrowed for packing and folding where nobody publishes a
  price; $12 and $16 an hour is a kitchen-robot company's published price;
  $2,500 a month is one company's published "starting at" price for
  humanoids; $8,500 a month was reported from a securities filing.
- Per-item prices: nobody publishes one; set 20 to 47 percent under the hand
  cost per item, following one company's statement of "10–50% below your
  cost per pick".
- Robot paces behind "2 robots": a folding robot at 60 percent of a person's
  pace and a humanoid moving 66 totes an hour are published claims; the
  packing robot at half pace and the parcel robot at 900 an hour are
  estimates.

Set-up charges (published ones are $10,000 and $25,000) are not in the card.
Every company and figure on the card is made up, and the card says "Example
figures".

## 2026-12-16: the home button, the "Example numbers" tag, the claim link and numbers read from the words (owner)

Asked "Should I add the three small fixes and the button change to the
release being built?", the owner answered: "Add all four".

**The home button.** The home page's job box button reads "See my estimate"
(it read "Continue").

**The "Example numbers" tag on `/companies`.** It follows the post page's
rule: it shows while people, hours a week or pay is still the example's (it
used to go as soon as any one number was changed). A number read from the
job's words counts as the person's own.

**The claim link.** "Is this your company? Request access" under "Not on
Fullshift yet" carries a key for that listing (from its name). The
application looks the key up in our own list and fills the company's name and
website in empty fields only; nothing else from the address reaches the
form. The key is kept through sign-in and sign-up on the way to the form.
The application's arrival source names the listing ("companies-claim-{key}")
only when the address carries no outside tag; no server field was added.

**Numbers read from the words.** On the post page, people on the job, hours
a week and the pace are read from what the person typed in the description
box and the details under it, by fixed rules in the browser; never the pay,
and nothing that reads as money is a pace. Only clear numbers are read: two
values, a range or a bound for a box reads nothing. Each box: typed in the
box, else read from the words, else the example. A number read from the
words is the person's own: it goes with the job when posted and the company
list shows it. The numbers sentence and the Privacy Policy sentence stay as
they are.

## 2026-12-16: the state line on the companies page and Company C's two robots on the home card (owner)

Four wording drafts were shown to the owner. The owner answered: "approve 3
and 4 keep 1 and 2 the same".

**3, the state line.** The "Not on Fullshift yet" list on `/companies` is
filtered by kind of job and robot only; the reference list holds nothing on
where those companies work. With a state picked and at least one company
listed, the intro gains a third sentence: "We have not checked whether they
work in {state}." ("the District of Columbia" for DC). With no state picked,
or no company listed, the intro is as before. The list itself is not filtered
by state.

**4, the home card.** The example card's Company C row reads "Company C · 2
robots at $2,900 a month" (result unchanged: "Costs $1,467 more"), and the
note under the rows reads "1 person packing 40 orders an hour, 40 hours a
week at $25 an hour. Example figures." The robot count comes from the same
maths as the figure; no figure changed.

**1 and 2, kept as they are.** The owner chose to keep the sentence "Your
numbers stay in this browser. Companies never see your pay." and the Privacy
Policy sentence "Your terms are shown only to a site whose job fits your
offer on paper." unchanged.

## 2026-12-16: the estimate starts on pay for the kind of job and an empty pace; "Deploy robots?" on the companies page (owner)

**Starting numbers.** The post page's estimate started every job on one
example: 1 person, 40 hours a week, 25 an hour, 40 an hour. Asked "Use BLS
pay per kind, and start the pace box empty until someone types a number?",
the owner answered: "BLS pay, empty pace".

What was done: the boxes start on 1 person and 40 hours a week, the pay an
hour for the kind of job read, and an empty pace box with a grey hint "e.g.
40". A box the person has not changed follows the kind when it changes (an
example, the words read again, or "Change"); a box the person changed never
moves. A job kept in the browser from before reads its untouched numbers the
same way, so an old untouched pace of 40 is now empty and an old untouched pay
of 25 is the kind's pay. The per-item break-even shows only once a pace is
typed. "Example numbers" shows while people, hours or pay is still the
example's. What goes with a posted job is unchanged: only numbers the person
changed, never the pay. The home page's example card keeps its own numbers.

| Kind of job | Pay an hour | From |
|---|---|---|
| Packing and kitting | 17 | Packers and packagers, hand: 17.44 |
| Laundry folding | 17 | Laundry and dry-cleaning workers: 16.78 |
| Food portioning | 17 | Food preparation workers: 16.98 |
| Sorting | 18 | Stockers and order fillers: 17.95 |
| Pick and place | 18 | Stockers and order fillers: 17.95 |
| Cleaning | 18 | Janitors and cleaners, except maids and housekeeping cleaners: 17.71 |
| Palletizing | 19 | Laborers and freight, stock, and material movers, hand: 19.35 |
| Unloading | 19 | the same: 19.35 |
| Moving things between places | 19 | the same: 19.35 |
| Machine tending | 20 | Machine feeders and offbearers: 19.82 |
| Other, or no kind read yet | 25 | as before |

Sources: U.S. Bureau of Labor Statistics, Occupational Employment and Wage
Statistics, national, May 2025, news release Table 1
(https://www.bls.gov/news.release/ocwage.t01.htm), published 2026-05-15, read
2026-12-16: the median hourly wage, rounded to the dollar. The laundry, food
preparation and janitors rows were read twice through a summarising reader
with the same values, not word for word. The general 25 is close to the
average wages and salaries of production, transportation and material moving
occupations in private industry, 25.21 an hour (BLS Employer Costs for
Employee Compensation, September 2026, Table 4,
https://www.bls.gov/news.release/ecec.t04.htm, read 2026-12-16). The pace has
no starting number: published by-hand figures were thin and mostly from
equipment makers. The table and its sources are in
`client/src/lib/jobEstimate.ts`.

**The companies page.** The owner: "can we also make it more obvious 'access
to jobs' is for deployment companies? like Deploy robots? ________ or
something". With no company listed, the page's "Get access to jobs" link sat
between the site's own "Post a job" and "Clear filters". It now reads "Deploy
robots? Get access to jobs" on its own small line under those actions; the
link's name and address are unchanged. The other pages that say "New
deployment company? Get access to jobs" are unchanged.

## 2026-12-16: a company's rates are shown before a job is posted, under a new offer statement and one Terms sentence (owner)

Someone who has described a job, but not posted it, could not see the rates of
the deployment companies that take that kind of job: every offer statement in
force said only that "Sites whose job fits see this offer's terms." The owner
chose a new statement sentence ("new one") and approved the Terms sentence
("yes approve the terms sentence"). Both are published at once, with no email,
and nobody is asked to agree again.

The deployment offer statement companies agree to when they publish: new
version `deployment-offer-2026-12-16.6`, which is `.5` word for word but for
its second sentence:

> Anyone can see your company page: your name, website and its icon, the jobs you take, where you work, your robots and past work. Anyone who describes a job of a kind you take sees this offer's terms, before or after they post it. When you and a site both agree to meet, you each get the other's contact details; with 'Agree to meet as soon as a site asks' on, the site's request is enough. Your terms are your own, not a quote; Fullshift does not check them.

`.1` to `.5` stay in force with their text unchanged. Whether an offer's terms
show before posting is read from the words of the statement it was published
under, so an offer published under `.1` to `.5` stays hidden before posting
until its company publishes again (under `.6`). It is still listed and still
shown to a site whose job fits, as before.

The Terms: version 2026-12-16.1 changes one sentence of section 4, "For
deployment companies". "Your terms are shown only to a site whose job fits
your offer." becomes:

> Your terms are shown to a site whose job fits your offer. If you publish under the current offer statement, anyone who describes a job of a kind you take also sees them, before or after they post it.

Nothing else in the Terms changes, and the Privacy Policy did not change (it
stays 2026-12-15.1). The record is
`docs/legal/terms-rates-before-posting-2026-12-16.md`.

## 2026-12-16: describe, estimate, browse; past deployments (owner)

The owner had a mockup made of three screens and approved it: "I LIKE THIS
NEW UI/UX A LOT - LETS ADD IT EXACTLY HOW IT LOOKS". The home page keeps its
headline and says under it: "Describe your job, estimate your savings and find
companies that could help." A record of this piece of work, not a new set of
rules. The design, with each choice left open, is
`docs/superpowers/specs/2026-12-16-describe-estimate-browse-design.md`.

What was built:

- **The post page is one page in three parts**: describe the job, estimate
  savings, companies that take that kind of job. The estimate takes four
  numbers (people on the job, hours a week, pay an hour, how many an hour) and
  starts on example numbers (owner: "USE EXAMPLE").
- **Pay an hour stays in the browser.** It is never sent, and the server
  refuses a request that carries it. Of the other numbers, only those the
  person changed go with a posted job, as the site's own answers. This
  reverses the 2026-12-14 entry's "no wages, no calculators" for the estimate
  only: nothing about pay is asked for or stored by Fullshift.
- **The company list is in the header** ("Companies") and shows rates only
  for a described job (owner, on showing rates to anyone or only once a job
  is described: "START w/ SECOND").
- **Companies that have not joined** are listed under "Not on Fullshift yet"
  (owner: "YES"), each with what its own website says and the date read, and
  no button. A published rate shows only for a described job of a kind the
  company takes.
- **Picking a company on the post page** asks it to meet once the job is
  posted and listed, from the job page, under the sentence shown beside the
  button.
- **For a deployment company**: a pace on its offer ("up to N an hour"), an
  "Asked to meet you" tag on its job list, and what a job comes to at its own
  hourly rate.
- **Past deployments**: a page of its own for up to 20 deployments a company
  ran before or outside Fullshift, shown on its public page as "The company's
  own claim. Fullshift has not checked it.", with a printout. The owner first
  asked for a past customer to confirm a deployment, then: "yes drop the
  customer confirm step for now". Nothing is sent to a customer.

What held at this release: no statement, Terms or Privacy Policy text
changed, so a joined company's rate was not yet shown before a job is posted
(`pilotOfferStatementShowsBeforePosting`). Fullshift states no price of its
own; every figure is worked out from a company's own terms and the site's own
numbers.

## 2026-12-15: the deployment offer statement and the company statements line say Fullshift (owner)

Two recorded statements still ended "Blueprint does not check them." after the
rename. The owner: "yes, update the deployment offer statements to Fullshift
too" and "update the company statements line to Fullshift too".

The deployment offer statement companies agree to when they publish: new
version `deployment-offer-2026-12-15.5`, which is `.4` word for word but for
the name. It lists the company and names its icon as `.4` does.

The company statements line beside Save in "Insurance, safety, repairs and
cameras": new version `company-statements-2026-12-15.2`, which is `.1` word
for word but for the name.

In both, the earlier versions stay in force with their text unchanged, so
published offers and saved statements keep what they agreed to and are still
shown, and nobody is asked to agree again. The offer form and the statements
block show and record the new version from now on; a form opened before still
saves, recorded under the version pressed.

Not changed, because each is a recorded statement that still says Blueprint
and needs its own owner decision: the final terms (company and site) and the
text-alert consent lines (the carrier registration names Blueprint).

## 2026-12-15: the posting statement says "our public jobs page" (owner)

The line under "Post my job" named Blueprint ("We also list your job on
Blueprint's public jobs page...") after the rename to Fullshift. Two options
were offered: "Fullshift's" or "our". The owner chose "our" ("this one"): the
same sentence already says "our Terms", and the next rename then needs no new
version.

New version `2026-12-15.v11`, which grants exactly what v10 does. v10 stays
valid and its text is unchanged, so jobs posted under it keep their sharing and
their public page, and nobody is asked to agree again. New posts and on-page
agreements record and show v11. The deployment offer statements, which also
still say Blueprint, were not changed.

## 2026-12-14: the logo's animation in the home page's header, and an orange dot on the "i" (owner)

The owner, with Twin chosen as the mark, sent the logo as an animation: the
bee lifts off, puts out a gripper, picks up the dot of the "i", carries it
over the name, sets it on the "i" and flies home. First drawn with the Worker
bee ("i also really like this animation (lets just create it with the twin
body) - but can we use this"), then the same file with Twin in it. Four places
for it were offered side by side: the header logo on the home page, once a
visit; a success moment, such as right after a job is posted; the loading
screen; off the site only. The owner: "yes open the PR and deploy twin, header
animation with orange dot", and later "merge and deploy once everything is
ready". A record of this piece of work, not a new set of rules.

What was done:

- The dot of the "i" is in the accent in the still logo everywhere: the
  header, `brand/wordmark.svg`, the email logo and the share card. The
  animation ends with an orange dot, so the still logo matches it. The letter
  table (`scripts/brand/glyphs.json`) gives "i" and "j" an accent part; any
  name with one gets its dot the same way.
- The home page's header plays the animation once a visit (once a browser
  tab), about a second after the page has settled. Never when the device asks
  for reduced motion, never while the tab is hidden, and not on any other
  page or in the app and staff headers. The still logo is drawn exactly as
  before; the animation is a layer over it, loaded on its own only when it is
  about to play, and its first and last frames are the still logo.
- The motion is the owner's file as data (`scripts/brand/motion.json`): the
  timing, the path across the name, the wing beats, the blink and the gripper
  are theirs.

Decided here, not by the owner:

- The flight is lower and the bee smaller in the air than in the owner's
  file. There the bee flies a full bee-height above the letters; the header
  has about half that before the top of the window, which would cut the bee
  off. In the header the dot is carried just clear of the letters' tops and
  the bee shrinks as it climbs, so that it stays inside the header row at
  every width (2 px clear of its top edge at least).
- The animation belongs to this name and this mark: it ends on the "i" of
  "Fullshift" and moves Twin's parts. With any other name or mark
  (`set-brand.mjs`) the header shows the still logo and the tool says the
  animation is off; nothing else needs doing.
- It runs for the owner's 5.6 seconds and cannot be paused. It plays once and
  honours reduced motion. Playing it in 5.0 seconds instead is one number in
  `scripts/brand/motion.json`, if a stricter reading of the accessibility
  guidance on automatic motion is wanted.

## 2026-12-14: Twin, the bee with a robot's head, becomes the mark (owner)

The owner, an hour after the Worker bee went live, with a picture of three
variants of it (Scout, Twin, Picker): "wait, i like this middle one a lot
(twin) - make this the new logo - basically showing it has something to do
with robotics". Twin is the bee with a robot's head: two slot eyes and two
antennae. A record of this piece of work, not a new set of rules.

What was done:

- `twin` joined `scripts/brand/symbols.json`, and the mark is `twin`
  (`node scripts/brand/set-brand.mjs --mark twin`). The Worker bee and every
  earlier symbol are still there, unchanged; any of them is that one command
  away. Scout and Picker were not added: the owner asked for Twin.
- The drawing is the owner's own. They first sent only the picture; then two
  files of the logo with Twin in it, and Twin was taken from those as drawn.
- Twin sits in the logo and the app icon the way the Worker bee does (the same
  size in its box, the same gap to the name, white on the orange square). In
  the owner's files the bee stands at that size beside the name.
- The drawing for the browser tab (24 px and under) was made here. The owner's
  picture shows a small version, but only as a picture. Ours is Twin with
  wider eyes and thicker antennae, so the robot's head survives at that size.
  At 16 px the eyes still do not show; from 32 px they do.

Decided the same evening and built next, not in this change: the owner's files
are an animation in which the bee carries the dot onto the "i". The owner
chose the header logo on the home page for it, once a visit, "with orange
dot": the dot on the "i" becomes orange in the still logo too.

## 2026-12-14: the Worker bee becomes the mark (owner)

The owner, with a second symbol sheet drawn for the name Fullshift (nine
marks): "i like these 3 a bit more than current logo - i want to keep these 3
+ current all on-hand for options - but for now- can we replace current with
the bee?" The three are the sheet's First pick, Day & night and Worker bee. A
record of this piece of work, not a new set of rules; "for now" is the owner's
word.

What was done:

- `first-pick`, `day-night` and `worker-bee` joined
  `scripts/brand/symbols.json`. Every earlier symbol is still there, unchanged,
  including the one the bee replaces (`stub-eyes-antenna`). Any of them is one
  command away: `node scripts/brand/set-brand.mjs --mark <id>`.
- The mark is `worker-bee` (that same command).
- The three new marks are drawn the way their own sheet draws them, which
  differs from the first sheet in three places. Each is a value a symbol may
  carry in `symbols.json`; a symbol without it keeps the first sheet's rule.
  - **In the logo** the mark is drawn a little smaller in its box and the name
    starts closer to it.
  - **At 24 px and under** (the browser tab) the sheet has a simpler drawing of
    each mark, and the tab icons use it.
  - **The app icon** is the mark in white on the orange square; the earlier
    symbols are dark on orange.
- The sheet spaces three pairs of letters in "Fullshift" a hair differently
  from the first sheet's letter table ("ul", "ls", "sh"). The table took the
  sheet's spacing, so the name sits exactly where the sheet puts it.

What was left as it was: the name, the colours, the page background, the
typeface, the address, and everything the entries below leave alone.

## 2026-12-14: Mechlist becomes Fullshift (owner)

The owner, later the same day, with research on how deployment companies use
the phrase "full shift" for the difference between a demonstration and a robot
that is commercially useful: "ok - changing name again - this time maybe for
good - fullshift". A record of this piece of work, not a new set of rules.

What was done: one command, `node scripts/brand/set-brand.mjs --name
Fullshift`, and nothing by hand. It set the name in
`client/src/data/brand.ts` (Mechlist joins Blueprint in `previousNames`, so
code that recognises our own name in what people write still knows both),
rewrote 1,444 uses in 476 files, redrew the wordmark from the identity sheet's
letters, and gave the link-preview card and the email logo new dated
filenames. The symbol is unchanged (`stub-eyes-antenna`), and so are the
browser-tab and app icons, which carry no name; their addresses did not
change.

mechlist.ai also came off the list of hosts the site answers on. The owner:
"about to buy fullshift - never held mechlist - we're done with that name". A
host on `BRAND.hosts` is one the API lets call it with a visitor's sign-in, and
one the storage bucket's `cors.json` accepts, so a domain the owner never held
does not belong there. A test now pins `cors.json` to `BRAND.hosts`.

What was left as it was:

- **The address.** The site still calls `https://tryblueprint.io` its own. The
  owner: "website prob will be fullshift.com btw - will switch over soon".
  fullshift.com is not on `BRAND.hosts` yet, because the owner does not hold it
  yet: a host joins the list once the owner holds its domain. That is step 1 of
  `docs/runbooks/move-the-site-address.md`, and
  `node scripts/brand/move-origin.mjs` refuses a host that is not listed.
- **Terms, privacy pages, agreed statements and text messages** still say
  Blueprint, as in the entry below.
- **The research's other ideas** (a line under the name, product names such as
  a fleet, labs, pay or index product) were not added: the owner asked for the
  name. The home page already leads with "Post a job for robots.", which is
  the robotics descriptor the research asks for.

## 2026-12-14: Blueprint becomes Mechlist (owner)

The owner, with an identity sheet of four candidate brands: "i'm officially
changing the name of the project/brand/website from Blueprint (old) to Mechlist
(new - chance we change it again soon) … i like everything about mechlist
OUTSIDE of the icon/logo … keep everything about mechlist including the color
scehem, etc. please implement this in full - i will also be changing the
website to mechlist.ai". The owner first asked for that sheet's Shiftmill rotor
as the icon, then sent a second sheet of twelve symbols the same day: "lets use
this branding/icon symbols instead of shiftmill - keep mechlist the name though
- stub (#1) being the main icon that shows up everywhere". Then: "Mechlist
might change so whatever we do - make it so we can change the name of the
startup very easily everywhere - still i want to keep all the branding here - i
really like #1 and #7". And, with the Stub on the site: "this 'stub' logo looks
a bit TOO close to just a ticket, not a robot (robot eyes) - can i see a few
different variations that make it just a BIT (not too much change) more obvious
that its kinda both?"; shown seven, "lets go C for now" (bigger eyes and an
antenna). A record of this piece of work, not a new set of rules. The design, with each choice the owner
did not make, is `docs/superpowers/specs/2026-12-14-mechlist-rebrand-design.md`.

What was built:

- **The name.** Every sentence a person reads names the product Mechlist:
  pages, emails and their From name, page titles, the files crawlers read, the
  prompts that write text for people. `client/src/data/brand.ts` holds the
  name and the symbol's id.
- **The next change is one command.**
  `node scripts/brand/set-brand.mjs --name <Name>` changes the name,
  `--mark <symbol id>` the symbol. It rewrites the sentences that spell the
  name out (`rename.mjs`; its keep rules in `scripts/brand/keep.json` say what
  it leaves and why), redraws the logo and every image, and lists what it
  leaves for a person. The logo is drawn from the sheet's own letters
  (`scripts/brand/glyphs.json`) and symbols (`scripts/brand/symbols.json`), so
  the branding stays under any name.
- **The logo.** The Stub, a tilted job ticket with two eyes punched in it and
  an antenna on its top edge (the owner's "C"; symbol id `stub-eyes-antenna`),
  in orange beside the drawn Mechlist wordmark, inline in the header
  (`BrandLogo.tsx`, from `brandDrawing.ts`). The browser-tab icon is the Stub
  alone; the app icon is the Stub in ink on an orange tile. The sheet's own
  Stub (`stub`), the other six variations and the Hard hat (`hard-hat`, the
  owner's #7) are one `--mark` away; the Hard hat is not placed anywhere. The
  link-preview card and the email logo have dated filenames; emails already
  sent keep the old logo.
- **The icons' addresses.** After the deploy the owner's iPhone still showed
  the old icon beside the new title ("why when i visit the site on my iphone do
  i not see the new icon?"). The site was serving the new files; Safari keeps
  its own copy of a site's icon by the icon's address, and the three addresses
  had not changed. Each icon link in `client/index.html` now carries a version
  taken from the file's content (`/favicon.ico?v=…`), written by
  `render-assets.mjs`, so the address changes exactly when the picture does.
  The four small pages the server writes as a string have no icon link and
  still use the bare address.
- **The colours.** Ink `#181A19`, paper `#F8F6EE`, orange `#FF572E`, peach
  `#FDC6AA`, deep orange `#B5310B`, used as the sheet's concept screens use
  them: ink text and ink buttons, paper panels, peach for the chosen answer,
  orange only in the logo, the home headline's full stop and small marks (it
  is about 3:1 on white, so it is never text). Corners are 5 px. The page's
  ground stays the earlier `#fffefa`: it was first made white, and the owner,
  on seeing it, said "we dont need to make the background of the site white -
  we can keep it what it was". The `--site-*` tokens are named by role now (`--site-action`,
  `--site-link`, `--site-accent` and their relatives), since "green" and
  "amber" no longer described them. The drawings, the emails and the four
  pages the server writes as a string follow the same palette. This replaces
  the Bench colours below; Bench's layout and drawings stand.
- **The address.** `BRAND.origin` is the one place the site's address is
  written, and the app answers on mechlist.ai as well as tryblueprint.io. The
  address the site calls its own has NOT moved: a link in an email has to open,
  and the owner has not yet said mechlist.ai serves the site. The move is
  `node scripts/brand/move-origin.mjs --to https://mechlist.ai --write` and the
  steps in `docs/runbooks/move-the-site-address.md`.

What was left as it was, and is the owner's to change:

- **Terms, privacy pages and every statement a person agreed to** still say
  Blueprint, which the Terms define as Blueprint Robotics, Inc. So does the
  optional-updates tickbox, while the email footer beside it says "Mechlist
  updates". Versions that say Mechlist need wording the owner approves.
- **Text messages** still begin "Blueprint:". The consent to be texted names
  Blueprint, and the carrier registration is under that name.
- **The company.** Blueprint Robotics, Inc., its postal address and its
  `@tryblueprint.io` mailboxes are unchanged.
- **The typeface** (agent's call). The sheet sets Mechlist in Inter; the site
  stays on Schibsted Grotesk. A swap would move line breaks on every page.
- **Internal names** nobody sees: `BLUEPRINT_*` settings, headers, storage
  keys, the hosting and database project names, the repository names.

## 2026-12-14: the "first yes" recommendations (owner)

The owner had an outside review compare two pieces of research on how
AI-robot deployment companies win a site's first yes, then read our live pages
and code and list what to change. The owner: "I LIKE ALL OF THESE
RECS/SUGGESTIONS FROM CHATGPT. - lets add them from first principles - no
extra stuff - just what it recs/suggests to do". A record of this piece of
work, not a new set of rules. The design, with each choice the review left
open, is `docs/superpowers/specs/2026-12-14-first-yes-recommendations-design.md`.

What was built, in the review's order of priority:

- **An offer's unstated terms never read as free.** A new deployment offer
  starts with nothing assumed. Unstated terms read "To be discussed" (first
  stage), "To be confirmed" (earliest start), "Unspecified" (where it works)
  and "Determined after reviewing the job" (what the site pays). "Free" shows
  only when the company picks "Nothing" itself. Final terms never take an
  unstated amount, and their form no longer starts on "Nothing".
- **"Agree to meet".** The site's button on an offer a company sent, in place
  of "Accept this offer", with "You haven't committed to a deployment." beside
  it. Emails and status lines say the site agreed to meet. "Accept" on an
  application stays.
- **A shorter posting form.** Describe the job, Site address, Your email,
  Post my job. One closed section, "Add more about the job", holds the four
  optional boxes and the dates. "Filled in from your link" shows only for a
  shared link, not for words brought from our own home page.
- **A company's job preferences, apart from a published offer.** On Find jobs
  an approved company is asked "What jobs should we send you?" (jobs you take,
  where you deploy, minimum workload, item limits, when you can start), can
  skip, and can browse at once. New-job emails gain "Only jobs that match my
  job preferences", and the company home lists new jobs from preferences when
  there is no offer. "Publish a deployment offer" is its own optional action.
- **Hours a week.** "About how many hours a week is someone doing this job?"
  after posting; the shifts question stays.
- **What counts as done, asked after posting in the job's own words**
  (packing, folding, palletizing, food portioning, sorting, machine tending,
  or "What counts as success?"), with a one-sentence draft from the site's
  own description for the site to keep or change.
- **A proposed approach is required to apply.** "How would you handle this
  job?" on the company's form. Where two or more companies applied, the
  compare table also shows how each would handle the job and what a visit
  needs to confirm.
- **A full made-up packing job leads the examples on Find jobs.**
- **Where else the same job is done, and how many.** After posting.
- **What the site is open to next** (a conversation, a demonstration, a
  visit, trying a robot, just exploring). After posting; several can be
  chosen.
- **No robot choice on the posting form.** A new job takes any robot; the
  choice stays on the job page under Job settings.
- **"Request access" for joining; "Apply" only for a job.** "Get access to
  jobs", "Request access", "We verify your company", and a line after the
  form saying what happens next.
- **The home page line**: "Describe one repetitive job. See which companies
  are interested and what they can offer."

What stayed as it was:

- The Terms, the Privacy Policy and every recorded statement.
- The new answers from a site are read only by approved companies; none goes
  on a public job page. A company's job preferences are read only by that
  company and Blueprint.
- No new model call. The new answers are not inputs to the job brief.
- The review's list of things not to ask for (wages, labour spend, floor
  plans, network details, insurance, a required video, an exact budget, the
  number or model of robots), and no review timeline yet.

Two layout faults showed up in screenshots of these pages. Both were already
on `main`. The owner: "keep both fixes in this PR".

- A chosen answer on the question screens after posting was white on a pale
  background. It now shows as a filled radio card.
- The card with "Agree to meet" was squeezed at desktop width: four selectors
  in `job-page.css` could never match an offer card. The button now sits
  beside the card's first lines.

Every new sentence of wording on a page or in an email is the agent's draft,
reported to the owner.

- **The agent's calls, not the owner's:**
  - Offers saved before today keep reading as they did. An old offer that
    reads "Free" cannot be told apart from one where the company chose
    Nothing, and a site may already have agreed to meet on it.
  - "Agree to meet" among the review's three names ("Ask to meet" is already
    a different button).
  - The description search engines read keeps its old sentence, which names
    "companies that deploy AI robots".
  - The dates sit inside "Add more about the job".
  - Hours a week is asked beside the shifts question, not in place of it
    (the review: "replace or supplement").
  - The folding question says "each piece", not "the towels".
  - "What counts as done" is the last quick question, because saving it
    rewrites the brief once.
  - Sending a published offer with one press stays one press, with no text.
  - The compare table has no "human assistance" column: companies are not
    asked for it.
  - The lead example is titled for cartons, to match the drawing we have.
  - Job preferences rule a job out only on a stated mismatch; an answer the
    site has not given never does. Saving them from the card switches new-job
    emails to follow them.
  - The draft of what counts as done is asked for only when the job has no
    answer yet, and is kept only when it is one short line with no money,
    names or robot makes in it. Only the site sees it until the site saves it.
  - The second screen of quick questions is headed "Two more questions".
  - A company list filtered by a state does not list a company whose offers
    never named a state.
  - A company that had turned new-job emails off keeps them off when it saves
    job preferences.
  - Settings now loads the offer form's stylesheet, for the job kinds in the
    job-preferences section. The public Find jobs page loads the card only for
    a signed-in company, so a visitor's page downloads what it did before.
  - Left as they were, because every press uses them: the six-digit code line
    ("To accept, enter…") and "You have already accepted this company."
- Code: `client/src/components/site/SiteCaptureStart.tsx`,
  `client/src/lib/jobFacts.ts`, `client/src/lib/openTo.ts`,
  `client/src/lib/successQuestion.ts`,
  `client/src/components/site/DescribedJob.tsx`,
  `client/src/components/site/SuccessRule.tsx`,
  `client/src/components/site/OpenTo.tsx`, `client/src/lib/pilotOffers.ts`,
  `client/src/pages/PilotOfferSettings.tsx`,
  `client/src/lib/jobPreferences.ts`,
  `client/src/components/workspace/JobPreferences.tsx`,
  `server/utils/jobPreferences.ts`, `server/utils/jobAutoSend.ts`,
  `client/src/lib/companyResponses.ts`, `client/src/pages/CompanyJob.tsx`,
  `client/src/components/site/SiteAnswer.tsx`, `client/src/lib/publicCopy.ts`,
  `client/src/components/site/SampleJob.tsx`,
  `server/agents/tasks/job-brief.ts`.

## 2026-12-11: the "Bench" look, page by page (owner)

The owner had an outside design model draw new looks for the site from a long
brief and screenshots (it had no access to the code). It drew three
directions: Bench, Linework and Job Sheet. The owner picked Bench: "can we please
copy/implement in FULL the BENCH formatting/UI/UX to our website in best
practices - pixel by pixel". It replaces the look of the entry below (A
"Finished"); what that entry says about how the pages work still holds. A record of
this piece of work, not a new set of rules.

What Bench is, as built:

- Paper `#fffefa`, ink `#15241c`, green `#123e30`, amber `#eeaa22`, panels
  `#f0f4ef`, rules `#ccd5cb`, a 9 px radius, tight headings (about -0.055em),
  and a 3 px purple focus ring (`#6531c9`). Still one typeface, Schibsted
  Grotesk. The values are the `--site-*` tokens on `:root` in
  `client/src/index.css`.
- Bench's drawings: six job icons, small line icons and the isometric assembly
  plate (`client/src/components/site/BenchArt.tsx`).
- Every page was laid beside Bench's screen at 1440, 1024 and 390 px wide and
  matched block by block: position, size, type, colour, borders, spacing.
- A header with a rule under it; on a phone, the logo, "Post a job" and a menu
  button. Signed in, the header shows the account's own links (a company:
  Overview, Find jobs, Settings) and no "Post a job".
- The home page's example card runs from the top of the headline to the free
  line, as Bench draws it, in place of the alignment in the entry below.
- Find jobs has Bench's split hero and an "Open jobs" heading with the number
  beside it; the "See N open jobs ↓" link is gone.
- A site's job page and a company's pages use Bench's workspace: chapters that
  open and close, a "Job progress" stepper and a "Who sees your details" panel
  beside them.

What stayed as it was:

- The wording of everything a site or a company agrees to, the Privacy
  Policy, the Terms, the Questions answers and the cookie text.
- How every page works, every route and every rule in `AGENTS.md`. Where
  Bench folded away something a rule says a site sees without a press (what
  companies read, the quick questions, the first look before responses), it
  stays open.
- Bench's marketing lines were taken where they are true of the service (for
  example the home page's three steps and "U.S. sites only for now"); where
  not, ours stayed (for example the Find jobs lead).
- Nothing from the design's sample data ships: no made-up companies, dates or
  "Example only" lines. Features Bench drew that we don't have were left out.

## 2026-12-11: one look for the whole website, and a simpler staff console (owner)

The owner felt the site looked machine-made next to other startups' sites
while liking how simple it is to use. Four directions were mocked (A
"Finished", B, C and D). The owner picked A: "lets go with A: Finished -
throughout the whole website". These are the choices made for this piece of
work; they are a record, not a new set of rules.

What A is, as built:

- One typeface, Schibsted Grotesk, in place of DM Sans, Barlow, Barlow
  Condensed and IBM Plex Mono. Its files and licence are in the repo.
- White paper, a dark green for the main button, links and the closing band,
  amber for small marks only (never as text on white), ink for text.
- One corner radius of 8 px (4 px on tags), no pills, no drop shadows, no
  arrow after a button's words, no small capital-letter labels above headings.
- The colours, the radius and the font are named once, as `--site-*` on
  `:root` in `client/src/index.css`. Each page's own names (`--pp-*`,
  `--ms-*`, `--bare-*`, `--ws-*` and the rest) point at them.
- No `tabular-nums` anywhere: in this typeface it also widens commas and full
  stops, which opens gaps in ordinary sentences.

What the owner said along the way:

- About the example job on the home page: "can we keep the size/all 6
  looping/showing in the hero? ... the change in UI is fine tho". The card
  keeps its six clips and their controls and the clip keeps its size; only
  the styling changed.
- About where that card sits: "can we not make the example jobs/videos card
  on the right the same 'height' as where Post a job starts? without making
  the section taller/longer? ... still want same dimensions on video", and
  then "dont we need to make the example card larger? so that its bottom now
  matches the bottom of the 2nd button row of options?". Side by side (960 px
  and wider) the card's top edge is level with the top of the headline's
  capital letters and its bottom edge is level with the bottom of the second
  row of example buttons. The clip is the same size; the three response rows
  share the extra height. The hero is no taller. Before, the card's bottom
  was level with the left column's bottom.
- "keep the open now strip". Under the home hero a strip shows the newest
  public job, or only "See open jobs" when there is none.
- About the staff console: "do the admin console too - it needs to be made
  MUCH more simplistic and same branding as rest of page - its too convoluted
  today". The console now has three pages in the site's look: Jobs, Companies
  and Numbers. The dark look it had is gone.
- Asked which of four console tools to remove (Site measurements, Evidence
  questions, Robot fit and the Outreach page), the owner said "delete all
  four". They are gone from the console's screens. The server code and the
  stored data behind them were left alone. `/admin/outreach` now goes to
  `/admin/jobs`.

Not changed in this work: emails, the PDF, link-preview images, the favicon,
the files in `client/public/brand/` and the 3D viewer.

One thing was guessed and is the agent's own reading: the Jobs page of the
console shows three numbers, and which three the owner wants was not on
record. It shows the first three in the order the old page had (video to first
response, video to first Apply, shared jobs with at least one Apply, over the
last 7 days). All the numbers are on the Numbers page.

## 2026-12-11: the home hero's placeholder types itself out (owner)

The owner asked for the placeholder in the home hero's job box to type itself
out like a prompt box on a landing page, and to change much more often than the
example clip (about every 10 seconds). Two speeds were recorded: steady (about
5 to 7 seconds a prompt) and quick (about 3 to 4 seconds). The owner picked
steady. The placeholder no longer follows the clip; it types the six examples'
starter sentences in turn (`useTypingPlaceholder`). The owner then asked for
more sentences, as real jobs AI robots are deployed to today; six were added
from the reference list, twelve in all, interleaved. It stops and shows the whole
sentence while the box has focus, shows whole sentences that swap every 4
seconds under reduced motion, and pauses while the tab is hidden.

## 2026-12-11: "I deploy robots" on the home hero is an outlined button (owner)

The owner asked to make "I deploy robots" stand out, because many visitors may
be deployment companies. Four options were mocked: an outlined button beside
Continue, a pill above the headline, a strip under the box, and a header
button. The owner picked the outlined button. The link in the hero's job box
(`.hero-box-link`, same address and words as before) is now a green-outlined
button the height of Continue, beside it, and full width under it on a phone.

## 2026-12-10: the home page's How it works switches between the two sides (owner)

How it works on the home page switches between "For sites" (the default, the
site's three steps and "Add a video any time") and "For deployment companies"
(a company's three steps, with a small "Apply →" link to the application on
Find jobs, `/jobs#partner-application`). It shows three steps at a time; the
two panels share one grid cell, so the section keeps its height. The step
wording is unchanged. This replaces item 3 of 2026-12-09, which showed only the
site's three steps on the home page. The hero changed the same day: the
"Describe the job" box and six illustrated example buttons sit in it, the
"Start from an example" section and the hero's United States line are gone
(the posting form still says it).

## 2026-12-10: Find jobs shows one list of open jobs (owner)

Find jobs shows one list of open jobs, each a card with its kind's drawing; the
Live jobs box and the Open now counts are gone; the count line says how many
more are shown only to approved companies. The same job no longer shows three
times in three ways. The hero is copy and buttons in one column; "Open jobs"
follows it with one count line ("1 open job", "N open jobs", and "+ N more
shown only to approved companies" when jobs are listed to companies without a
public page). Each job is a card: the drawing of its kind (never a site photo),
the real title as the link, the meta line, the site's own words in two lines
(its answers to the labelled questions in one line when it wrote no words), and
"See job". A filter shows only when it has two or more options, or when the
address sets it. The "more" number is counted on the server (`/jobs.json`,
`moreForApprovedCompanies`) by the rule "Open now" used, a total only. The
endpoints `/api/public/live-jobs` and `/api/public/open-now` stay in place.

## 2026-12-09: six changes to the public pages after a phone comparison (owner)

The owner compared tryblueprint.io on an iPhone with a more finished-looking
site and agreed to six changes, each removing, fixing or re-using something;
the details are the agent's call. What was done:

1. **What read as unfinished.** The example card keeps one height as it
   rotates (its three panels share one grid cell); the brand's mark and name
   are drawn inline, so they are in the first paint (`BrandLogo.tsx`); the
   illustration on /sign-in fits its band on a phone, so its pause button
   shows; the footer links "Deployment companies" only while /companies lists
   at least one company, asked once a page when the footer comes near the
   screen.
2. **The example card.** The site's job page shows no count of views or
   responses (2026-12-01), so the card's "6 views · 3 responses" went; its
   tags take the job page's look. The aliases stay.
3. **How it works on the home page** shows the site's three steps; a
   deployment company's three are on Find jobs, beside its application.
4. **The header.** One row on a phone: the brand, Sign in or Your account,
   and "Post a job". "How it works" left the header; Find jobs stays in it
   from 641 px up and is in the footer at every width.
5. **Pictures.** The example tiles show the line drawing of their kind of job
   that Find jobs uses, in place of the Lucide icons; the three cards on
   privacy, approval and cost lost their icons and are a plain list on
   hairlines.
6. **Spacing.** One gap above every section's rule on the public pages, the
   first after the hero, the closing band and the footer included.

## 2026-12-09: the deployment record and a profile for each side (owner)

The owner: "lets do B recorded facts - go ahead and implement it in FULL from
first principles/questioning everything and new wording", then: "keep all
info/datapoints that will be necessary but i think everything just looks too
similar/blends together with teh ui elements".

What was built (design: `docs/superpowers/specs/2026-12-09-deployment-record-and-profiles-design.md`):

- **Final terms with "If it stops".** The company's final terms carry an
  optional "If it stops" term (who answers, who comes on site, pay while
  stopped), prefilled from the company's own statement, under the new
  final-terms statements `final-terms-company-2026-12-09.2` and
  `final-terms-site-2026-12-09.2`. The `.1` statements stay in force.
- **Marks with an ending.** Under `.2` terms "Stopped" asks how it ended (ran
  its agreed length, or stopped early with one reason from a fixed list), kept
  in two new fields on the outcome record; the old `reason` field keeps its
  type.
- **Problems.** Either side can report a problem on an agreed deployment (six
  kinds, an optional note); the other side is emailed once and can press
  "We're on it"; either side can press "Mark as fixed". At most 30 per
  deployment.
- **The end questions.** Each side is asked once, when the deployment stops or
  its agreed length ends: the site whether the success rule was met and
  whether it would work with the company again; the company whether it would
  work with the site again. An answer waits for both sides, or 14 days,
  before the other side sees the success-rule answer or any count takes it
  in. Under the statements `deployment-review-site-2026-12-09.1` and
  `deployment-review-company-2026-12-09.1`.
- **Fewer calendar emails.** The 14, 45 and 90-day question is skipped once
  final terms are agreed, or for a side that recorded an answer or a mark
  since the previous date. The 180-day question, built and switched off, was
  removed.
- **The deployment record on both job pages.** Once terms are agreed it leads
  the company's card on the site's job page and the company's job page: where
  it stands, what has happened, open problems, what was agreed and "How did it
  go?".
- **Four site facts.** "The space" on the site's job page: floor space by the
  work, power, network, conditions where the work is. One tap each, none
  asked at posting, none required. Companies read them in the site block of
  the job. They are not in the fit rule.
- **A company's own statements.** Insurance (and the month it is valid to),
  risk assessment, "If a robot stops", remote operation and camera footage,
  saved with their own press under `company-statements-2026-12-09.1`, shown
  on its page and beside its offer or application as its own statement, and
  "Not stated" where it said nothing. A company that states nothing can still
  apply.
- **A company's record and the rebuilt company page.** "Track record on
  Blueprint": meetings, site visits and deployments agreed, reached "Doing the
  job", working past 90 days, finished as agreed, stopped early, "Typically
  working N days after terms are agreed" once three deployments have it, and,
  once three sites have answered, how many said the success rule was met and
  how many would work with them again. The record is present only where it
  was counted; without it the page shows the three numbers it showed before.
  The page is made of six block types so what Blueprint recorded and what the
  company says about itself look different.
- **Terms and Privacy Policy 2026-12-09.1**, trimmed to what exists before
  anything went live; the previous versions are frozen at `TermsOutmoded.tsx`
  and `PrivacyOutdated.tsx` and the chains moved one place.
- **A typed US address** (the entry "less to answer, and a typed address"
  below).
- Every new sentence of wording (the statements, the Terms and Privacy
  sentences, the page and email words) is the agent's draft, reported to the
  owner, and not live until the owner accepts it.
- **The agent's calls, not the owner's** (the spec's "After the builder
  check"): a company's statements have their own press and statement, with no
  offer statement `.5`; one number is called "Deployments agreed" on a
  company's page (agreements both sides pressed on Blueprint); the minimum of
  three answers before a count is shown stays, and the words under the
  question say an answer is never shown on its own; Terms 2026-12-09.1 does
  not ask companies to accept again; agreeing terms writes the sweep's due
  time for the agreed end, and after a site withdraws nothing new is queued;
  "Stopped" asks for an ending only under `.2` terms; the ending and its reason
  are new fields; every end-question answer waits for the same reveal rule and
  records the version of the words under the question. The parts of that list
  about a site's record (which Terms version it reads, withdrawn jobs,
  "Usually answers within", the `.2` site statement) apply to the site's
  record, which is parked (entry "only what the core needs first").
- Code: `client/src/lib/deploymentRecord.ts`, `client/src/lib/ifItStops.ts`,
  `client/src/lib/standsBehind.ts`,
  `client/src/lib/finalTerms.ts`, `client/src/lib/jobFacts.ts`,
  `client/src/components/site/DeploymentRecord.tsx`,
  `client/src/components/site/IfItStopsFields.tsx`,
  `client/src/components/site/RecordBlocks.tsx`,
  `client/src/components/site/CompanyProfile.tsx`,
  `client/src/components/workspace/CompanyStatementsBlock.tsx`,
  `server/utils/deploymentProblems.ts`, `server/utils/deploymentReviews.ts`,
  `server/utils/companyStatements.ts`, `server/utils/finalTerms.ts`,
  `server/utils/jobOutcomeGate.ts`, `server/utils/companyProfiles.ts`,
  `client/src/lib/legalAcceptance.ts`.

## 2026-12-09: AI speed-ups that never trade accuracy for speed (owner)

The owner: "is there any way we can use AI/LLMs to make this overall process
more swift/much quicker? … i wouldnt want to ever reduce accuracy, but i also
want to make getting all this sensitive/necessary info in as streamlined a way
possible", then, on the order C, A, B: "yes lets do and implement and then
test these".

- **C, a company's offer drafted from its own website.** Designed in the spec.
  Built and reviewed on this branch (`4d7791b`), and taken out of the first
  merge by the revert commit `47a44f5`: its review was not clean, because the
  draft could keep money words in a robot's name and could reach a provider
  the Privacy Policy does not name for it. It comes in a second merge.
- **A, three site facts read from the description.** Designed in the spec.
  Built and reviewed on this branch (`be49b49`, `d2233d1`, `e412f98`), and
  taken out of the first merge by the revert commit `0ab4add`: after two
  rounds of review it still gave wrong readings, because words alone cannot
  tell whether a sentence describes the work area. It comes in a second
  merge. Until then the site answers the four questions of "The space" by
  tapping.
- **B, likely answers for "The space".** Designed in the spec and parked, not
  built.
- **The evaluation sets** for C and A (plan Task 18) are designed in the spec
  and come in a second merge, not built yet.
- **The agent's calls, not the owner's:** floor space is not read from the
  description; the draft reads up to three pages of the company's own site;
  two trial groups for B, not three; funding's blocked "not approved yet"
  reading is reported, not changed; the repo's test pages for C are invented
  companies.
- **The agent's call, not the owner's: three sentences about the draft stay
  in Terms and Privacy 2026-12-09.1.** Terms: "If you ask us to, we read your
  public website to draft your offer for you to check; nothing is published
  until you publish it." Privacy Policy: "to read a deployment company's
  public website, when it asks us to, to draft its offer for it to check;"
  and, in the OpenAI row, "or asks us to draft its offer". They stay because
  the draft is deferred to the second merge, not parked; they say more than
  happens and never less; and the owner can have them taken out.
- Code: none. No code for C, A or B is on the branch after the two reverts;
  the commits stay in history for the second merge.

## 2026-12-09: AI in the middle, and a door for agents (owner)

The owner asked whether Blueprint uses AI "to the fullest extent of their
capabilities as of Dec 2026 … from our goal of actually becoming the platofrm
that we want", was shown the gaps, and said of four of them: "lets implement,
enable and test all of these gaps".

- **D, why an offer fits and what to check on the visit.** Designed in the
  spec as plain code with no model (a model would only choose among at most
  six of the company's own lines that code can already filter by kind of
  job). It comes in a second merge, not built yet.
- **E to I are designed in the spec and parked, not built:** final terms that
  open filled in (E), facts from a site's reply offered back to the site (F),
  reminders for the waits after the meeting (G), a brief for the owner's
  approval press (H), and the door for other people's AI agents: keys, the
  interface, the MCP endpoint (I). So the 2026-12-08 lines "Options for later,
  not built: applying by agent, posting by agent, agent keys, an MCP
  connector" still stand.
- **The agent's calls, not the owner's,** for the parts designed here: D, E
  and G use no model; an agent key with the widest scope may send an
  application; agent reading follows the site's own Terms version; the agent
  packet is text only; F uses a model to point at the reply's words; H reads
  the applicant's own site only; the offer's pay line is not shown beside the
  final-terms money field; stall waits of 7, 5, 3 and 2 days. None of them is
  in the code.
- Code: none on this branch.

## 2026-12-09: less to answer, and a typed address (owner)

The owner asked whether posting a job and answering one are "as simple as
possible/as easy/streamlined as any service", was shown the counts from the
code and the options, and said: "yes lets do 1, 2 and 3".

- **J, the questions that matter open and the rest folded.** Designed in the
  spec and comes in a second merge, not built yet. When it is built it amends
  the 2026-12-07 line that on the job page the business questions are "always
  asked, one at a time, after the fit questions"; until then that line stands.
  What stands either way: the taps after posting (only their order would
  change), and at most three fit taps.
- **K, a typed US address.** Built. It amends the 2026-12-02 line that a typed
  address is "taken when no provider answers". With suggestions showing, a
  typed address is now also taken without a pick when it gives a US state and
  a ZIP code that agree, at least one suggestion is known to be in the US
  (unknown is not US; a Google suggestion is known to be in the US when its
  text ends in "USA", "United States" or a US state's two-letter code, which
  was not checked against a live Google response), and the text did not
  change while it was being looked up; otherwise the site is asked to choose
  from the list, and the message names the other way: "Choose your address
  from the list, or add its state and ZIP code." With no provider answering,
  a ZIP code in a US state is still enough. On both paths a typed address that
  names another country is refused ("Paris, France 75001" was read as Texas
  before), unless a US state typed beside the ZIP code agrees with it
  ("Lebanon, PA 17042"); a country named after the ZIP code always refuses it.
  Companies still see only the city and state.
- **Counts, measured again from the code** (the dated section at the end of
  `docs/strategy/friction-review-2026-12/README.md`): posting is still three
  required fields; with a typed address carrying its state and ZIP code it is
  one press ("Post my job") instead of two. A company's offer page gains one
  optional block of its own statements (8 optional fields, one Save). No other
  flow changed in presses or required fields. The folded questions are not
  in these counts, since they are not built.
- **The agent's calls, not the owner's:** with suggestions showing, a ZIP code
  alone is not enough and a state must be typed beside it; the other-country
  check is a fix to the existing rule, made here because the same reader
  changed; a Google suggestion ending in a US state's code counts as known to
  be in the US; names of places whose postcodes are never five digits
  ("England", "Wales" and others) are not in the fixed list of countries; the
  server still trusts the region the page sends, as before this branch,
  reported to the owner. For J, when it is built: three questions open, the
  five business questions folded with the rest, the taps only reordered.
- Code: `client/src/lib/typedUsAddress.ts`,
  `client/src/components/site/LocationAutocomplete.tsx`,
  `client/src/components/site/SiteCaptureStart.tsx`.

## 2026-12-09: only what the core needs first (owner)

The owner, mid-build: "i dont want to overbuild/overcomplicate our
website/service - only exactly what is needed to solve our core problem/niche
at first". Then, on the three piles the agent put forward: "yes park those and
finish the deployment record screens". Later the same day: "can we merge all
the work we've done? why is this taking forever?", and, offered three ways:
"yes lets do A".

- **Parked, designed in the spec and not built:** a site's record shown to
  companies and the site profile; likely answers for the space (B); final
  terms that open filled in (E); facts in a site's reply (F); reminders for
  the waits after the meeting (G); a brief for the owner's approval press
  (H); the door for other people's AI agents (I). Nothing is built for them:
  no stub, no switch, no model lane, no sentence in the Terms or the Privacy
  Policy.
- **Built and in the first merge:** the deployment record (final terms with
  "If it stops", marks with an ending, problems, the end questions, the
  emails), the four site facts, a company's own statements, a company's
  record and the rebuilt company page, the deployment record on both job
  pages, a typed US address, and Terms and Privacy Policy 2026-12-09.1
  trimmed to what exists.
- **The work is merged in two steps.** The first merge holds what is on the
  branch. Taken out of it by revert commits, and kept in history: the offer
  draft (C; `47a44f5`) and the reading of three site facts from the
  description (A; `0ab4add`). The second, smaller merge brings those two back
  once clean, with the evaluation sets, why an offer fits and what to check
  on the visit (D), and the folded questions (J).
- **Terms and Privacy Policy 2026-12-09.1** lost the parked parts' sentences
  before anything went live (a site's record, agent reading and agent keys,
  first looking at an application, suggested answers, facts from a site's
  reply, reading four pages of an applying company's site, reminders). The
  company's end question stays, with words that say its answer is shown to
  nobody.
- **Not decided:** after a plain "Apply", one press that opens the offer form
  filled in from what the company typed; "Send my offer" as the one main
  press when a company's offer fits; watching real sites and companies use
  the flows once they are live.
- **The agent's calls, not the owner's:** keeping the company's end question
  while its answer is shown to nobody, and the reworded words under it
  (`deployment-review-company-2026-12-09.1`); the reworded Privacy Policy
  sentence on that answer; taking "and how they went" out of the site's
  final-terms words `.2`; a company's record optional rather than
  zero-filled; taking
  the offer draft and the description reading out of the first merge rather
  than looping on their fixes; and keeping the three sentences about the
  draft in Terms and Privacy 2026-12-09.1 (entry "AI speed-ups" above).

## 2026-12-08: a site visit between meeting and final terms (owner)

The owner: "ok build this version", on the site visit as proposed to them, and: "im sure a lot of visit times will be discussed and agreed to on
a call/meeting (that happens OFF Blueprint) - if so, then isnt there some
friction to 'accept/confirm' the visit time/place back on Blueprint?".

- **Three ways, none required.** The company proposes up to three start times
  (shown in the site's time zone), a length (1 hour, 2 hours, half a day),
  people, what it will check (prefilled from its answer) and what it will
  bring, and the site picks one or says none work and suggests up to three; or
  either side records a time already agreed on a call. Nothing gates final
  terms on a visit.
- **"We already agreed a time" needs no confirmation press.** The time was
  agreed between the two people off Blueprint, so one entry by one side is the
  record: it is confirmed at once and nothing is asked of the other side. The
  other side is emailed it with a "Wrong? Change it" link, which is the check.
  A second press would be the friction the owner named.
- **Only between sides that met** on the job (a meeting on record, not
  cancelled, the job not withdrawn).
- **Rules for visitors**: one card per job, edited by the site any time; shown
  only to a company it met on the job, whether or not a visit is planned (visits
  can be arranged off Blueprint); never public,
  never in `/jobs.json`, never to the Pipeline. The site's address is only in
  the calendar invite.
- **Invite, reminder, question.** A calendar invite (`.ics`, request, stable
  UID, sequence raised on a change, cancel on cancel) is attached to the
  confirmation email; one reminder the day before; one "Did the visit
  happen?" the day after with signed one-press answers, and the same buttons
  on both pages. "Yes" records the existing outcome state `site_visit` and the
  company's page then leads with "Send final terms". No new outcome states.
  Blueprint keeps no calendar of anyone's availability and syncs none.
- Code: `siteVisit.ts` (client lib and server), `siteVisitCalendar.ts`,
  `siteVisitToken.ts`, `routes/site-visit.ts`.

## 2026-12-08: dates and a rough budget on the job (owner)

The owner: "i dont want to charge at all yet ... money doesnt need to go through
us". So the job carries what a company needs to judge a start, and no money
moves through Blueprint.

- **Dates.** Optional start and end date under "Add details" on the posting
  form, editable later in Job settings, stored as ISO YYYY-MM-DD through the
  intake and the signed-in route. Only the format and end-not-before-start are
  checked. With a start date the "when" question is not asked; its bucket is
  worked out by plain code at read time. Companies read "Dates: 5 Jan 2027 to
  2 Feb 2027" or "Start: 5 Jan 2027" on the job page and the Find jobs card. The
  dates are the site's own words: not in the brief, the Pipeline, the first look
  or the fit rule.
- **Rough budget.** A fifth business question, "Rough budget to get started",
  with fixed choices (Under $10,000, $10,000 to $50,000, $50,000 to $250,000,
  Over $250,000, Not sure yet). Shown to companies as "Site's rough budget". It
  is the site's own figure, not read from the description, not in the fit rule
  or the brief, and no email carries it. The money guard names the four bands
  as the site's budget choices; Blueprint states no price.

## 2026-12-08: final terms and deployment history on Blueprint; money stays outside (owner)

The owner: "i dont want to charge at all yet - but i want the process of
piloting/deploying to be made much more streamlined and reduce friction
through our platform - so money doesnt need to go through us - but we should
have the option of basically everything else" and "maybe even so you can see a
site's/robot team's previous deployments/pilots in their profile on
Blueprint".

- **Final terms.** After an introduction the company sends final terms: start
  and end date or weeks, robots (count and which), the work and success rule
  (prefilled from the job), what the site provides, the company's own figure
  (labelled as paid directly to the company, not through Blueprint), what
  follows, an optional contract link and note. No gate on a visit. A new
  version replaces the open one; an agreed version stays on record and a new
  one needs agreeing again; the company can withdraw open terms.
  Code: `finalTerms.ts` (client lib and server), routes in `site-worlds.ts`
  and `site-task-brief.ts`.
- **The site answers on its job page**, on that company's card: "Agree to
  these terms", "Ask for a change" (a note) or "Not going ahead" (a reason from
  the existing list). The same owner-link authorization as the introduction
  progress marks; no new gate. Agreeing records the statement version and date,
  the progress mark "Deployment agreed" and the site's outcome answer.
- **Marks once running.** Either side marks "Robots on site", "Doing the job"
  or "Stopped" with a date, recorded as its outcome answer in the existing
  states. No new states.
- **Statements, both approved by the owner on 2026-12-08, exactly as given.**
  The company's, beside "Send final terms" (`final-terms-company-2026-12-08.1`),
  and the site's, beside "Agree to these terms" with the company's name filled
  in (`final-terms-site-2026-12-08.1`). Pinned in
  `client/tests/finalTerms.pinned.test.ts`; each press records the version it
  was shown.
- **Emails.** The site is emailed when terms are sent or changed; the company
  when the site agrees, asks for a change (with the note) or is not going
  ahead. No amount in any email.
- **Deployment history.** Only deployments agreed under both v1 statements.
  The company's public page lists "Deployments agreed on Blueprint" (count;
  per deployment the kind of job, length, robots, month and year, the latest
  mark and whose it is; never anything of the site). A site's card for a
  company shows "<n> deployments agreed on Blueprint" with a link to its page;
  a company sees "This site has agreed <n> deployments through Blueprint"
  counted by the same proven poster, never naming other companies.
- **Money.** None goes through Blueprint, no payment record exists and no
  Blueprint price is stated. Amounts are typed numbers in the existing
  labelled components; the money guard tests pass unchanged.
- **Open for the owner.** `Terms.tsx` says the site and the deployment
  company "agree the physical pilot's dates, scope and any price directly".
  The Terms and Privacy pages were not changed. The owner decides whether the
  Terms need a sentence about terms recorded on Blueprint.

## 2026-12-08: AI agents can search open jobs (owner)

The owner: Blueprint is pro-AI-agent, the opposite of LinkedIn and Indeed (like
Shopify, not Amazon). Teams will use AI agents to find opportunities, and agents
should be able to search, find and apply for them. For v1 he chose the bare minimum.

- **v1 offers search only.** `/jobs.json` (the public open-jobs feed) can be
  filtered by `robot`, `state` and `kind` (the kind of job); the options are listed in
  its `filters`. It answers browser-based agents (`Access-Control-Allow-Origin: *`,
  GET only, this route only). `llms.txt` and `llms-full.txt` have a "For AI agents"
  section. Each job's `url` is its public page; a person at the deployment company
  applies there.
- **Options for later, not built:** applying by agent, posting by agent, agent
  keys, an MCP connector.
- The training-crawler lines in `robots.txt` (GPTBot, ClaudeBot, Google-Extended)
  are a separate decision and are unchanged.

## 2026-12-08: public pages per job, with identity removed (owner)

The owner: "Public pages per job, with identity removed: showing only the screened
summary, kind of robot and state, plus 'Apply to see the full job'. Each page goes
in the sitemap. Best practices and best UX — no need to reinvent the wheel on how
this works." The aim: open jobs can be found from Google and AI search, as LinkedIn
and Indeed jobs are.

- **New wording at posting.** The statement under "Post my job" gains one sentence:
  "We also list your job on Blueprint's public jobs page, without your business's
  name, address or contact details." It is description authority `2026-12-08.v10`
  (`SITE_START_CONSENT_DESCRIBED_V10`), pinned in
  `client/tests/recordedStatements.guard.test.ts`. v7 and the older statements stay
  valid and their jobs are shared with approved companies as before. **Only a job
  posted (or agreed on its page) under v10 gets a public page.**
- **What a page shows.** The title as companies read it, the kind of robot the site
  wants, the state, the screened summary, a few fact values (heaviest item, how
  often, hours, size, pickup; values, never quotes), "Posted N days ago", and the
  button "Apply to see the full job", which goes to the company application with
  the job's return path (`/jobs?next=/jobs/<reference>#partner-application`); an
  approved, signed-in company goes straight to its company page for the job. A few
  "More open jobs" links. Never the site's name, a person's name, a street, a
  city, contact details, a link, the video, or an internal id.
- **Screening is the gate.** A page exists only when the job is listed to
  companies by the one rule they and "Open now" use, is in the United States, is
  under v10, and its words read "shown" (`siteWordsStateForCompany`). Pending, held
  at a limit or failed: no page yet, never a raw fallback. The model name check must
  be on.
- **Address.** `/jobs/j-<32 hex>`, an HMAC of the job id under the server's signing
  secret. Not the job id.
- **Closed jobs.** A job that is withdrawn, closed or unlisted answers 410 with a
  friendly page and noindex; an unknown reference answers 404.
- **Structured data.** schema.org `Demand` with `itemOffered` a `Service`,
  `areaServed` the state, and a `BreadcrumbList`. Not `JobPosting`: that markup is
  for hiring people, and these are requests for a robot deployment.
- **Cost and abuse.** One cached index of every such job (ten minutes, shared in
  flight), read by the pages, `/jobs.json`, the sitemap and the site's own "Your
  job's public page" link; per-address limits on the routes. A withdrawal forgets it
  at once.
- **Open question for the owner:** whether a site that posted under v7 may later
  agree to v10 on its job page to get a page (not built; the page's agreement is
  offered only to jobs with no described statement yet).

## 2026-12-07: eight changes from LinkedIn and Indeed's workflows (owner)

The friction review (`docs/strategy/friction-review-2026-12/README.md`) found
that no outside company could see a job (G1) and one press too many after the
code (G7). The owner then had LinkedIn's and Indeed's workflows analysed and
asked for the proven parts: "lets tackle and build each of these from first
principles - best practices - we dont need to reinvent the ui/ux wheel here
either - these are proven systems/workflows". Two choices were the owner's, each
marked below.

- **Approved means in.** The approval email's link opens one screen
  (`client/src/pages/RobotTeamSignUpFlow.tsx`): the company, the approved email,
  name and company prefilled and editable, and one button, "Accept and see
  jobs", which creates the passwordless account, records the Terms, signs in and
  opens Find jobs. "Continue with Google" stays. **Terms, owner's choice B:** the
  sign-in-wrap LinkedIn uses. The sentence beside the button reads "By pressing
  Accept and see jobs or Continue with Google, you agree to the Terms and
  Privacy Policy and confirm you are authorized to create this company's
  account." There is no tick box; the same `TERMS_VERSION` and `PRIVACY_VERSION`
  are recorded. The wording is pinned as "terms and privacy acceptance v3"
  (`client/tests/recordedStatements.guard.test.ts`). A lapsed or used link offers
  "Email me a new link" (`POST /api/account-invitations/renew`,
  `requestAccountInvitationAgain` in `server/utils/accountInvitations.ts`): it
  goes only to the invitation's own address and only while that address is still
  approved, as a fresh invitation or, when the account exists, a sign-in link;
  at most one per address in 5 minutes; no owner press. The decisions file holds no
  earlier Terms tick-box entry to supersede (searched for tick, check box and
  Terms).
- **Approve more on arrival.** An application whose work email and website are
  both at the registrable domain of a group A, B or C company in
  `docs/reference/ai-robot-deployment-companies.md` is approved at once, tie
  `reference_list` (`server/utils/referenceCompanyDomains.ts`,
  `server/data/aiRobotDeploymentDomains.json`, 27 domains, `assessCompany` in
  `server/utils/companyCheck.ts`). No page is read and no model is asked;
  personal email providers never qualify. Left out: Eden Robotics (no company
  site) and Hexagon Robotics (hexagon.com is too broad). Why: the page-reading
  rule had approved none of the first 4 applications (a production read of
  status codes only): three were never checked and one was a model "no"
  (`not_a_robot_company`). This adds to, and does not replace, 2026-11-23's
  "approval in minutes" rule and 2026-12-02's "faster not looser" tie rule; both
  still apply to every application the list does not settle, and the owner still
  decides the rest.
- **The site saw your application.** When the site's own job page is visible and
  reads its status after a company applied, and before any introduction with
  that company, Blueprint records it once (`siteSeenAtIso`,
  `server/utils/siteSawApplication.ts`), like LinkedIn's "Application viewed".
  The company's job page says "The site saw your application on <date>."; its
  /app overview marks the row "Seen"; one email (outbox kind
  `company_application_seen`) goes to the company's own address unless
  suppressed. Not for Not a fit or Need more details, and nothing identifies the
  site.
- **Answer speed.** The site's offer card and applicant card show one label:
  "Usually answers within a day", "within 3 days" or "within a week"
  (`server/utils/companyAnswerSpeed.ts`, `ANSWER_SPEED_LINES` in
  `client/src/lib/pilotOffers.ts`), like Indeed's Responsive Employer badge and
  LinkedIn's "Review time". It is the 90-day median of answered "Ask to meet"
  requests. No label unless at least 3 are answered and at least half of settled
  requests are answered; none slower than a week, none for a company that agrees
  to meet at once, none for the internal test company. A label only: never
  counts or views.
- **No second press after the code (G7).** After a site types its proof code, the
  press it had made (Ask to meet, introduce) is carried out
  (`ProofRefusal`'s `retry` in `client/src/components/site/ProofCode.tsx`, used
  by `PilotOffers.tsx` and `SiteAnswer.tsx`). This ends the second press that
  2026-11-30's proof rule left.
- **Booking-link nudge.** The site's introduction email and job page say "Book a
  call with <Company>" (`bookCallLabel` in `client/src/lib/pilotOffers.ts`),
  replacing the earlier "Book a time" label (2026-11-28; a CSS comment in
  `client/src/components/site/marketplace-jobs.css` still names it, and this file
  has no entry with that label). A company with a published offer and no booking
  link sees one nudge on /app and on its offer form, linking to the field
  (`BOOKING_NUDGE`); the /app checklist row drops its own link while it shows.
- **A second job keeps the email.** After a successful post, the site's email is
  kept in this browser (`client/src/lib/rememberedJobEmail.ts`, key
  `bp-last-job-email`); the start form prefills it when the field is empty
  (`SiteCaptureStart.tsx`).
- **Open now on /jobs.** A public section of counts only
  (`GET /api/public/open-now`, `server/utils/openNowDemand.ts`,
  `client/src/components/site/OpenNow.tsx`): each kind of job with its count, US
  jobs only. **States named, owner's choice:** a state is named under a kind only
  where that kind has at least 3 listed jobs; the rest show as "Elsewhere in the
  US". No words of a site, city, date or id; no section when there are none; a
  withdrawn job leaves at the next read (`private, no-cache`). It sits beside the
  public "Live jobs" list (`server/routes/public-live-jobs.ts`, owner
  2026-11-23: kind, country, day shared, simulation ready), which is unchanged.

## 2026-12-07: the business questions after posting, and read from the description (owner)

Companies answer a job without knowing whether the site is approved to go
ahead, who decides, when it wants the job, or how many people do it today,
because those four were asked only on the site's job page once a company had
applied (2026-12-02, "fewer questions"). The owner: "in the job page/card anyone
should be able to see this info", and chose both changes below.

- **Asked right after posting (A).** In the "A few taps" step, after the
  up-to-three fit taps and before the brief's up-to-two own questions, the four
  business questions (`BUSINESS_JOB_FACT_KEYS`: when, approved to go ahead, the
  site's part in the decision, people on a shift) come on ONE screen (owner's
  word, same day): up to four rows in that order, each the question with its
  existing choices, "Not sure" and its short why line. A choice saves at once
  (the same body and route as any tap, one key per tap); one "Next" moves on
  whether or not every row is answered. A row already answered or read from
  the description is left off, and with none left there is no screen. The
  screen is one step in the "N of M" count, so the step has at most six screens
  in all. "Skip for now" still ends the whole step in one press. A row left
  unanswered is asked on the job page. On the job page they are always asked,
  one at a time, after the fit questions, whether or not a company has
  applied; each is asked once, though when is also in many kinds' own lists.
- **Read from the description (B).** The job brief's one model call names the
  exact words of the description that state each of the four, as it does for
  the fit facts; plain code (`descriptionFacts.ts`) keeps a value only when
  those words are in the description word for word and the value parses from
  them alone, with a few plain phrases per code, a negation flipping or
  blocking ("not approved yet" is never "approved"), a maybe ("if", "might")
  blocking, and a count only of people who do the job (never cartons, robots
  or shifts). It is stored as the site's answer with `fromDescription`, shown
  as "We read" with Change and Remove, never over an answer the site gave, and
  a fact named twice is not read. The brief never asks these four as rows of
  its own, and the model is shown neither the questions nor the site's answers
  to them. They stay out of the brief's rows, summary and title, the Pipeline,
  the first look and the fit rule.
- **What companies see.** On the company page's "At a glance" the four are rows
  like the others: shown when answered, named on the "Not stated yet" line when
  skipped. On the Find jobs card, after the up-to-three fit facts and without
  taking their place, each answered one is shown (never "Not sure" or "Not
  stated" there).
- **What it replaces.** The timing part of 2026-12-02's "fewer questions": the
  four are no longer held back until a company applies. The rest of that entry
  (at most three fit taps first, nothing waits for the brief) stands.

## 2026-12-07: after the fact taps, up to two of the brief's own questions (owner)

The owner asked whether the optional questions adapt to the job ("what if its
mostly a navigation task? do we use AI here at all?") and chose both: plain-code
question sets per kind on the posting form, and AI-written questions after
posting, in the "A few taps" step.

- **No new model call.** The job brief's one call already writes job-specific,
  choices-only questions (its `ask_site` rows, and the catalog rows it picks,
  such as the route and what is on the way for a moving job). They were asked
  only on the job page. After the up-to-three fact taps, up to two of them now
  follow in the taps (`postingBriefTapQuestions`), in the brief's own order,
  skipping what is answered or read from the description, with no follow-ups
  (the job page keeps those).
- **Nothing waits for the brief.** A brief that is current when the step opens
  is asked at once; one that lands while the site is still in the step is
  appended to the end (the count grows, the bar never moves back); one that
  lands after the site has finished, or never lands, is asked on the job page as
  before. A brief written again while the site taps refuses the tap (409) and its
  questions are dropped quietly.
- **Same answers, same place.** A tap saves with the job page's own body
  (`tapSaveBody`, with the brief's version) under `job_facts` and
  `job_facts.custom`, so a company reads it exactly as an answer given on the
  job page ("At a glance"). Nothing new for companies.
- **The prompt** asks the model to put first the questions that matter most for
  how the job is done. Its wording is not part of the brief's digest, so no
  existing brief is written again.
- **What it changes.** Part of the 2026-12-02 "fewer questions" decision, at the
  owner's word: "no question of the brief's own" in the taps after posting no
  longer holds. The fact taps are still at most three, and everything else in
  that decision stands.

## 2026-12-07: the Find jobs page's sample jobs are six recent real deployments (owner)

The owner disliked the stock-footage sample (a Mixkit clip) and asked: "can we
actually get a few options that we show - and then you can click through ? just
real world examples of successful deployments", and "if no video can use images
instead - but the job NEEDS visuals of some kind". Later the same day: "some of
the samples are kinda outdated".

- **Six samples, with tabs, the newest first picked.** Pack orders (Ultra
  Robotics, a warehouse in Pennsylvania, video August 2026), portion meals (Chef
  Robotics at Project Open Hand, San Francisco, video July 2026), sequence
  parts (Figure AI, Figure 03 at BMW Group Plant Spartanburg, June 2026,
  the first demonstration of that workflow there), palletize cases (Tutor
  Intelligence at Productiv, Dallas, video July 2026), move totes (Humanoid at
  Siemens' electronics factory in Erlangen, Germany, April 2026, a two-week
  on-site deployment) and feed the sorter (ROBOTERA with China Post,
  Guangdong, China, video November 2026). Each is worded as a site would post
  it and built only from sentences on the company's own page or in its official
  video's description; no price, saving or staffing figure, no target given as
  a result (Humanoid's figures are the target metrics its page says were met,
  and the sample shows them as what the job asks). Every meta line carries the month and year.
- **The sweep.** Researchers went through the 13 group A, 3 group B and 12
  group C companies on the reference list and kept the newest strong ones.
  Dropped: Dyna Robotics' laundromat (no recent named customer; its video is
  generic), Agility Robotics at GXO (the video is 2024 footage), Chef
  Robotics at Cafe Spice (the video is from August 2025; Project Open Hand
  replaces it) and Figure 02 sheet metal (November 2025; Figure 03 replaces it).
  Mecka was checked: no named deployment to show.
- **Each leads with the company's official YouTube video,** through YouTube's
  own player (youtube-nocookie.com), loaded only when the visitor presses
  play; before that only YouTube's thumbnail shows (a portrait video's is shown
  whole; Figure's is a title card, so YouTube's own still of the robot at work
  shows instead). Project Open Hand's thumbnail is an interview; the robots are
  in the video. Captions say what the video is where it is not this deployment. The
  page links to the company's story, or to the video where there is no story
  page (Ultra; ROBOTERA's own site is an empty page). We host no copy of any
  company's video or image. Record: `client/public/licenses/sample-jobs/README.txt`.
- **The site is named only in the source line.** The job words and the meta
  line show the kind of site and the place (city and state, or city and
  country), as a live job does. "Not a live job"; the companies are not
  connected with Blueprint.
- **The right column is shared** and unchanged ("A live job can also include",
  "How you answer", the meeting line, "Apply to see jobs").
- Code: `SAMPLE_JOBS` and `SAMPLE_JOB` in `client/src/lib/publicCopy.ts`,
  `SampleJob.tsx`, `SampleVisual.tsx`.

## 2026-12-06: the focus is AI robots; a reference list of deployment companies (owner)

The owner, after a round of research went to traditional automation:
"remember we're focusong on new-age AI robots + policies/brains (not
traditional robotics) ... we mean stuff that mecka and new age AI companies
(that are using new AI stuff - fixed arms, humanoids, wheeled humanoids,
etc.) are doing". And, asking for a list to keep: "so we can always use it
for reference when we do research/base our criteria/findings on real
deployment companies we might have in mind? we often forget that we're not
focused on traditional automation jobs which waste time and money and
tokens".

- **The list.** `docs/reference/ai-robot-deployment-companies.md`: 46
  companies in five groups, each checked on its own website on 2026-12-06.
  None has agreed to anything.
- **What was there before.** No such list. The seed list
  (`server/data/robotTeamSeed.ts`, 11 entries), the first look's evidence
  (`server/data/deploymentEvidence.v2.json`, 30 rows) and the 114 company
  research records came mostly from traditional automation.
- **Not a rule.** The focus is for our own research, examples and outreach.
  Who may post a job and how a company is approved are unchanged.
- **Models.** The owner's preference the same day: the most capable model for
  planning and analysis only, the next model down for the working.
- For agents: `AGENTS.md`, "Working with the owner".

## 2026-12-05, later: no rules for outreach (owner)

The owner, on seeing how many sites the entry below had turned away: "i said
we should have an OPTION of reaching out with a job/task specifically in mind
... NO RULES - different A/B testing/ways of reaching out".

- The "Outreach, cut down" bullet below is withdrawn wherever it sets a
  requirement. A site does not need two named companies, a named person, an
  opening on its own careers page, or to be in Texas or California, and there
  is not one message only. Those were an agent's reading, not the owner's
  words. Texas and California first is a preference about order.
- Outreach is a set of ways to reach out, tried side by side and compared: a
  message with a job in mind, a message with none, a short one, a call first,
  and others as they come up. The Playbook tab of the private CRM sheet lists
  them.
- Still standing: the hard stops (privacy, rights, money).
- For agents: `AGENTS.md`, "Working with the owner".
- The owner's words, as `CLAUDE.md` quoted them: "you always take it way too
  far and reate a strict rule about stuff - NO RULES - different A/B
  testing/ways of reaching out" and "STOP WITH THE RULES". What set this off:
  the owner wanted "an OPTION of reaching out with a job/task specifically in
  mind". An agent made it a requirement, added more of its own (a named
  person, two matched companies, the opening on the site's own page) and
  turned away most of the sites it found. It was said about outreach; that it
  holds for all work for this owner is the agent's own reading.
  Carried over from `CLAUDE.md`, removed 2026-12-12.

## 2026-12-05: free for both sides; outreach cut down (owner)

- **Free for now.** The owner: "this will be completely free service at first
  while we figure out hte business model later". The guides and the shared
  doctrine no longer say that deployment companies will pay, and no longer
  call the company "the customer": the service is free for sites and for
  deployment companies, the business model is decided later, and no price is
  stated anywhere. The long-term model of 2026-11-13 is out of `VISION.md`; it
  is in the git history of `BlueprintCapturePipeline/doctrine/vision.md`.
  Not changed: the code still writes one record for each introduction
  (`billableEvents.ts`, no price on any), which is how introductions made are
  counted; and the Terms' own sentences about money, which are the owner's
  wording and change only with a new version.
- **Old playbooks removed.** `docs/runbooks/outreach-playbook.md` (2026-11-26)
  and `docs/qa/stress-next-prompt.md` are deleted; both are in git history.
  The live outreach playbook is the Playbook tab of the private CRM sheet. No
  target is named in git.
- **Outreach, cut down.** Sites in Texas and California first. A site goes in
  a batch only when two deployment companies its job would go to can be
  named. The owner calls the same people on the day their email goes. One
  message, no versions in rotation; every reply is read. A job is guessed only
  where the site's own careers page shows it. The only check on send day is
  the do-not-contact list. No more stress testing before the first send: the
  owner posts one job through the live form and withdraws it.
- **A link that carries the job.** `/contact/site-operator?job=<words>` opens
  the start form with the words in the description box (`jobFromLink`,
  `client/src/lib/jobLink.ts`), under one line: "Filled in from your link.
  Change anything that isn't right." It fills only an empty box: never over a
  saved draft, a saved job or what was typed. Nothing is posted by opening the
  link; the person presses "Post my job" themselves, so the agreement is
  theirs. The link is kept with the job (`context.sourcePageUrl`), so a `ref`
  beside `job` says which message it came from.

## 2026-12-02: remove friction (owner)

The owner asked to remove friction from the service, from first principles,
keeping only the hard stops (privacy, rights, money). What changed, and why:

- **Jobs are listed when posted.** Proof of the poster (the emailed link or its
  6-digit code) guarded the listing, but before an introduction a company reads
  only the city, the state and the name-screened words, so that proof was
  anti-spam, not privacy. Proof now guards only the presses that share contact
  details or record a billable event, as it already did. Companies read whether
  the poster's email is verified. The first email is a receipt; the 24-hour
  link reminder is gone. "Email me a code" works from any browser, so Accept
  works on a second device. The site's answer emails name the company once the
  poster is proven (before that the address may not be the site's).
- **Fewer questions.** The brief's one call now also names the words that state
  the facts offers are matched on; plain code keeps a value only when those
  words are in the description. At most three fit questions follow posting;
  "when" and the three decision questions wait until a company has applied.
- **Intake.** The platform-wide limit of five jobs a day rested on a cost of
  "~$40-70 a job" that a described job no longer has; the per-job cap and the
  monthly limit protect money. It is gone; `BLUEPRINT_INTAKE_DAILY_LIMIT=0`
  stays as the way to close intake. Sites outside the United States are told
  before they type. A typed address is taken when no provider answers, only
  with a ZIP code in a US state (a state's name alone also names places
  elsewhere: Georgia, WA). Videos are limited to 1 GB, checked in the browser,
  since frame extraction stops there.
- **Company approval, faster not looser.** Registrable domains match; a
  website's own home page naming the email's domain is a tie. An email domain
  that only redirects to the website is not, since its owner alone sets the
  redirect: it goes to the owner. One-press Approve/Decline from the owner's
  email, a reminder each working day, a receipt and status page for the
  applicant, and a declined company may apply again.
- **Company side.** The "Agree to meet as soon as a site asks" switch sits at
  the top and a changed offer asks to keep it on. An offer listing no robots is
  unknown on robots, not ruled out. New-job emails carry the job's first lines
  (the screened text). A simulation request shows the one true bound ("ready by
  <date> at the latest") where the grant sets it, and nothing about time
  otherwise, since no build duration is recorded; a video that cannot be
  prepared says so; two re-issue refusals that protected neither money nor
  rights are gone. The $40 cap is unchanged.
- **Wording.** A press under an earlier wording is accepted while those words
  still cover what happens; the version pressed is recorded. A pressed
  introduction is not cancelled because a company's Terms version lapsed.
- **Older jobs.** Jobs under statements that never said "we share your job"
  are shown only as far as their own agreement went: an anonymized job card
  where Terms 2026-11-02.1 or 2026-11-25.1 authorized one ("Footage,
  reconstruction, exact location, contacts and sensitive operating details
  remain restricted"). The others, and cards with a video, get one email asking
  the site to accept the current statement, once a company can see jobs.
- **This guide** keeps only the rules that stand; the dated history moved
  here.

## Up to 2026-12-01: the guide as it stood

The full text of `AGENTS.md` as of commit `f33d7b1` (2026-12-01), kept
verbatim. Its headings are demoted one level.

### Blueprint-WebApp Agent Guide

This guide applies to everyone working here, human or agent (Claude, Codex,
Hermes). `CLAUDE.md` is a pointer to it.

#### Mission

A site posts one recurring job by describing it (owner, 2026-11-29); a video is
optional. Blueprint turns it into a **job packet** from which any robot
deployment company can tell whether a site visit is worth making, and the
visit confirms (owner, 2026-11-30; company-facing words say so, `VISIT_WORTH_IT_LINE`),
sends it to deployment companies Blueprint has approved, and tells the site
who will take the job and on what evidence. The site is the user and pays
nothing. The deployment company is the customer. Deployment companies will
pay; how is not decided, and no price is stated anywhere. Each introduction is recorded as a billable event. Nothing is charged and no price is stated until the owner sets one.

The packet holds the site's own description of the job, its answers and its
constraints, the video when the site adds one, with the site's rights
recorded, the first look on paper (which kinds of robot most likely fit, from
published specifications and a cited track record), the simulation of the site
with the job's object in it, built when a deployment company asks for it and
the job has a video (owner, 2026-11-28), and the success rule.
Blueprint no longer runs robot software in the simulation: the
owner dropped the early trial of openly available robot software on
2026-11-14. A scripted run only checks our own simulation.

The site's answer is the responses of deployment companies: who will take the
job, who will not, and why. Until responses exist the site sees the first look
and the deployment offers that fit its job on paper, and is told plainly where the
job stands: not yet sent, sent and waiting, or no response yet. Nothing promises a response
that has not been given. Inside Applicants, what waits on the site comes first
(an application to Accept, a company that sent its offer included, and a
question to Reply to), above the stepper, the comparison table and the
companies already met (owner, 2026-11-30). A job is posted from its description (owner,
2026-11-29): a description, as detailed as the site likes (owner, 2026-11-30),
the place, an email and a few taps. The start form asks the site to "Describe
the job" in a box that grows with the text (from three lines, with the short
placeholder "What should the robot do?"), says what helps (what the robot
handles, where it picks up and puts down, how often and for how long, anything
unusual; never required) and a worked example behind one quiet line under the
box, "What helps ›", which opens them in place, so "Post my job" is above the
fold on a phone (owner, 2026-11-30), and shows a counter only near the 5,000-character
limit; nothing a site or a company reads asks for one sentence
(`client/tests/jobDescriptionWords.guard.test.ts`). The worked example stands out
as an example (owner, 2026-12-07): an "Example" caption over the words, quoted
with a left rule on a light tint, a sentence a line, under "What helps ›". The
description box holds only the site's own words (owner, 2026-12-07: the labels
are the form's, not the site's words): a "Start from an example" press, or a
home tile's `?job=` link, puts just the job's one sentence in it, with no
labelled lines and no brackets. Once the box has text, four optional labelled
fields appear under it, "What the robot handles", "Where it picks up and puts
down", "How often, and for how long" and "Anything unusual", under "Tell
companies more", each with a grey hint written as an example (a placeholder
only, never a value). The four questions change with the kind of job (owner,
2026-12-07: "what if it's mostly a navigation task?"), in plain code on the form
with no model call before posting: the example pressed (or the tile's
`&example=<key>`), else the kind the words say (`jobKindFromWords`, re-read as
the site types), else the generic four. The kinds are the offer kinds
(`OfferJobType`); moving things between places asks what it carries, where it
starts and goes, what is on the way (doors, elevators, ramps, people) and how
often. A quiet line, "Questions for: <kind> · Change", names the kind and lets
the site pick another; once an answer is typed or the site picks, the kind no
longer changes by itself, and answers keep their places when it does. Posting joins them to the description:
the box's words, then for each filled field a blank line and "Label: answer",
in that order, empty ones left out, each part ending in a full stop (so the
rule-based name check keeps the labels), using the kind's labels; the server still gets one description, the
5,000-character limit counts the combined text, and the draft keeps the details
apart from the box (`jobDetails.ts`). Posting is never blocked by empty details. A company reads the
description whole on the job's page under "The job, in the site's words",
folded after about six lines with "Show the whole description", never cut
silently (`FoldedDescription`); the site's "What companies read" folds it the
same way, and the Find jobs card shows four lines. A video is
optional: the site can add one any time, and a company can ask for one ("Ask
for a video"); the simulation is built when a company asks and a video exists.
A job reaches companies once its site agreed to share it, its poster is proven
(signed in with a verified email, or opened the link we emailed, or typed the
6-digit code that email carries on the job page) and its description passes the
screening (`server/utils/describedJob.ts`); a video, when added, joins the job
sound-free. While its poster is unproven, the page the job was posted from shows
the address the link went to, in full, with the 6-digit code field under it
("Use code" its one solid press) and the quiet links "Didn't get it? Send it
again" and "Wrong address? Change it", each within the limits one address has
(owner, 2026-11-30); a link proves only for the
address the job holds, and once the poster is proven the address cannot change
there (owner, 2026-11-30; `server/utils/siteLinkEmail.ts`). The first email's
subject says the job is not in front of companies until its link is opened, and
its first lines are the code and the link (owner, 2026-11-30);
if it is still unopened a day after posting, one reminder goes, within the
same limits (`server/utils/jobLinkReminder.ts`). A first email that the daily
limit for an unproven address held back goes as soon as that address is proven
on another of its jobs, by its link or its code, within the same limits; each
job is still proven on its own, and a page whose first email was held offers no
6-digit code, since none was sent (owner-approved 2026-11-30, X2-2;
`releaseHeldFirstEmails` in `server/utils/siteLinkEmail.ts`). A listed described job's words get the name check a video job's words get
(owner, 2026-11-29): the same model pass, under the same limits and the job's
one cap, and nobody reads them until that pass succeeds. It and the job brief
(below, with the lesson a company's answer on the job teaches the next brief)
are the only things a described job spends on (owner, 2026-11-30), with the
private reading of its company's website (owner, 2026-12-01, below), each under
the job's one $40 cap. A job's description may run to 5,000 characters (owner,
2026-11-30; `JOB_DESCRIPTION_MAX_LENGTH`), and the hold and the name check read
every character before anyone else does. A pass is still held at the adapters'
input ceiling, which a description stays far below, so what a pass is held at and
a job's pass limits are unchanged; a longer description is settled a little
higher per pass (at most about $0.0003 more for 3,000 more characters on the
lane's default model). `BLUEPRINT_DESCRIBED_JOB_NAME_CHECK` set to exactly
`off` turns it off (`describedJobModelScreening`); a described job's words then
pass the rule-based screening alone. It misses a name typed in lower case, a
name in a script written without capitals (Chinese, Arabic) and a lone name
first in a sentence, and it takes out German nouns and words in capitals as if
they were names; that stays the fallback, since a missed name is the worse
error.

The job's summary line (owner, 2026-11-29): each listed job is also shown in
one standard shape, as four chips (action, item, from, to) labelled "Summary
by Blueprint, from the site's words", beside the site's own sentence, never in
its place, on the company's job page, its Find jobs card and the PDF; its
action and item ("Stack sealed cartons") are the job's title for companies
when the brief's title is not cleared (below). It is
picked, not written: the `job_summary_line` lane reads only the sentence
exactly as companies already read it (after the name check), and plain code
keeps the four phrases only when every word is a word of that text
(`checkJobSummaryFields` in `client/src/lib/jobSummaryLine.ts`); anything else
and there is simply no summary. Each phrase must also read as a short label
(one sentence, no small word at either end, a few words, a place that is not a
weight or a time): a place that fails is dropped, an action or item that fails
leaves no summary (`jobSummaryCheck`). A second small-model pass,
`job_summary_review`, reads the same text and those phrases, and plain code
drops each one it rejects (owner, 2026-12-01: "AI/agents ... for checking as
well as doing work"; `server/utils/jobSummaryReview.ts`), held against the
job's one cap once per pick; when it is off (`BLUEPRINT_JOB_SUMMARY_REVIEW` set
to exactly `off`), unavailable, over the cap, failing or late, the plain-code
result stands. The site sees it under "What companies read"
and "Wrong? Remove it" removes it for that sentence for every company at once;
a changed sentence gets a new one. The lane is the small tier at low effort
with an 800-token output ceiling; every pass is held against the job's one cap,
one successful pass per text, at most 20 passes per job
(`server/utils/jobSummaryLine.ts`). `BLUEPRINT_JOB_SUMMARY_LINE` set to exactly
`off` turns it off: no pass, nothing shown.

No deployment company is required to test in the simulation. When
several are interested the site decides which of them to meet. After an introduction both sides are asked, at 14, 45 and 90 days, what happened; the answer is recorded on the job.
The site gets one email per round per job, listing every company it was
introduced to there, and its job page's marks ("Site visit", "Deployment
agreed") and its emailed answers are one record: an answer given in either
place shows in the other (owner-approved 2026-11-30; `server/utils/jobOutcomes.ts`).

Sharing is the service. A site that posts a job agrees once, in the statement
it accepts (description statement `2026-11-29.v7` for a job posted from its
description, or recording statement `2026-11-12.v4` or later with a video),
that Blueprint shares the job with the deployment companies it has approved:
the site's description and answers, the city and state, any video without its
sound, the simulation built from it when one is built, and the success rule;
the first look stays with the site (2026-11-25). Pressing "Post my job" under
that line also confirms the description as the job: the start form shows no
confirmation line of its own (owner, 2026-12-01), and the confirmation is
recorded under the line's own version and words (task confirmation
`2026-11-29.v7`, or `2026-11-30.v9` under "Save my job"), only beside that same
description authority; a job posted before keeps `2026-11-21.v2`. Adding a video keeps its own
recording agreement at that moment. There is no share button, no
share setting and no pause. A job under an older statement is not shown to any
company until its site accepts the current one. A site's name, street address
and contact details are never shared without asking the site first. A
withdrawal removes the job from every company's view at once. A copy a company
already saved cannot be taken back; the company is asked to delete it.

No person at Blueprint stands between a site's job and an introduction. When a job is ready it is shown to every approved deployment company, and each is emailed about it unless it turned job emails off; a company may choose in Settings only the jobs that fit its published deployment offer on paper (with no published offer it gets every job, and is told why) and one email a day listing the day's new jobs instead of one per job (owner-approved, 2026-11-30; `server/utils/jobDigest.ts`). People act only where their own decision is the point: a site sends, confirms, asks for an introduction and can withdraw; a company publishes and sends its deployment offer, applies and answers; Blueprint approves a company once. The site asks for an introduction with one press for each company it wants to meet; Blueprint then gives each side the other's name and contact details by email. Nothing else shares them. Only the browser that opened a link we emailed to the job's address, or typed the 6-digit code from that email on the job page (single use, at most 24 hours, stored as a keyed hash, five wrong tries per job an hour; owner, 2026-11-30, `server/utils/posterEmailCode.ts`), may press what shares contact details or records a billable event (Accept, Ask to meet, Accept this offer); a job proven by its signed-in account needs no such browser, and a deployment request recorded before this rule waits for the site to ask again (owner, 2026-11-29 and 2026-11-30; `server/utils/siteProof.ts`, `pressedBeforeEmailedLinkRule`). The website works this way: a job goes to the
approved companies on its own, the site presses Accept (or "Ask to meet", or
"Accept this offer"), and the follow-up questions are sent.

Owner direction, 2026-11-23: approval in minutes, not days. Blueprint still
approves a company once, now by a published rule checked automatically
(`server/utils/companyCheck.ts`): a new deployment company is approved at once
when its work email is at its website's domain and that website shows it
deploys robots (a model reads the page; plain code checks the domain, the
model's quote on the page and a daily cap). The owner decides, with one press,
every application the rule does not settle, with the check's reasons in front
of them. A technology partner is never approved by the rule.

Owner decision, 2026-12-01, private use only: when a listed site job's poster
has a work email (never a personal or throwaway provider, never an internal
test job), Blueprint reads that company's public home page once, the same way
(`server/utils/siteCompanyResearch.ts`, run by the ops monitor's sweep; a
recent reading of the same domain, within 30 days, is reused). The model sees
only the page and its host and returns its name, industry, what it makes or
does, rough size and the places it names, each with a quote; plain code keeps
a field only when its quote is on the page, and works out two flags:
`looks_operating` (read on the domain, with a name and what it does) and
`place_matches` (the job's city or state among the places named). It is
stored encrypted on the job (`site_company_research`), staff see the flags on
the admin job page, and they hold nothing. Companies never see any of it, and
none of it goes to the Pipeline; the name found, when it fits the email's
domain, is only taken out of what companies read (`knownSiteIdentity`, not the
task context), so an affected job's words get a new name check. One small
model call per company, held against the job's one cap and at most 50 a day
and 2 a day per domain, counted only when the model is next. The switch,
`SITE_COMPANY_RESEARCH_ENABLED`, is on unless set to 0, false, no or off: the
owner, 2026-12-01, knowing the Privacy Policy of 2026-11-29.1 does not yet
list reading a site's company website, said "switch on by default".

Owner direction, 2026-11-28: the goal is more deployments, with fewer steps.
The pages say "deployment", never "pilot", and "job" stays the main word; the
code keeps its first names (`pilotOffers`, `PilotOffers`).
Pages and emails say "meet" ("Ask to meet", "Agreed to meet"), never "introduction" (owner, 2026-12-01); code names and records keep "introduction" (`client/tests/meetWords.guard.test.ts`).
An approved
deployment company publishes up to three standing deployment offers, one per
kind of job (owner, 2026-11-30), each with the kinds of job it takes, its limits
and its own terms (`client/src/lib/pilotOffers.ts`, `server/utils/pilotOffers.ts`,
`server/utils/companyOffers.ts`); each is matched on its own, and for one job a
site sees the one offer of a company that fits (if two fit, the one whose kinds
match the job's kind, else the first). A site's job page shows the offers that fit its
job on paper (`client/src/lib/pilotOfferFit.ts`: only what the site said and
what the company says it takes; an answer the site has not given never rules an
offer out). A site may say which kinds of robot it wants (owner, 2026-12-01:
optional, picture tiles under "Add details" and in Job settings, "Any kind of
robot" by default; stored as `robot_kinds_wanted`): then an offer fits only if
the robots it lists (`offerRobotKinds`, per offer, else the company's) include
one of them, and an offer that lists no robots does not fit such a job.
Companies read the preference as "Robot wanted: …" with the site's other
answers, only when the site chose one. An offer whose company's answer on the job is "Not a fit" cannot be
requested: its card says "Said not a fit", with the company's reason once it is
cleared for the site, in place of the button, and the server refuses the press;
a changed answer brings the button back (owner, 2026-11-30). An introduction needs two agreements: the site's press under the
introduction sentence, and the company's Apply under its response line
(`company-response-2026-12-01.1`, the shorter line, from 2026-12-01, owner;
an answer under an earlier line keeps it, and a form opened before may still send it). The
site presses "Ask to meet" ("Request this deployment" until 2026-12-01) and the company presses Confirm; or the
company presses "Send my offer" on a job that fits and the site presses "Accept
this offer". Whoever presses second, the introduction is made the way Accept
makes it, with the same billable event (`requestIntroduction`, nowhere else).
After it both pages show a deployment sheet: a summary of what each side said,
not an agreement. A company's terms are its own, given before a site visit: not
a quote, and Blueprint does not check or guarantee them. A site is emailed once
per job when an offer first fits it, with no company's name and no figure,
unless it opened its job page after the fit was found and before the email
goes (`server/utils/siteOfferNotice.ts`). The simulation of a site is built when an
approved company asks for it on a job with a video (`server/utils/simulationRequest.ts`);
one request builds it for every company, and until then the job has its
sound-free video. A company can ask while the job is listed: the first request
starts a spending window of its own (owner, 2026-11-28). When the job's grant
has ended or has less than three days left, that request re-issues the same
grant, same scope and caps, with a new issue time and expiry
(`reissueWebsiteSceneSponsorshipForSimulationRequest`); nothing widens a cap.
It is refused, and nothing is written, when that cannot be proven safe: a
second request, a changed policy or task, a recorded ending, a scene intake, a
reservation or an owner's amendment under the old grant. A job with no video
cannot ask for one.

Fewer steps to a first conversation (owner, 2026-11-28; 2026-11-29). A posted
job sees the offers that fit, and its quick questions, at once; asking for an
offer needs the job to be listed, never a video. Every job is also asked three
things a company's first call asks: whether the job is approved to go ahead,
the site's part in the decision and how many people do the job on a shift
(`DECISION_JOB_FACT_KEYS`: fixed choices, never a figure or a name, and never
in the task context, the brief or anything sent to the Pipeline).

The quick questions adapt to the job (owner, 2026-11-30). When a job is posted,
with or without a video, its job brief (`server/utils/jobBrief.ts`) is started at
once from the site's description, after the identity pass, and its city and
state; the post never waits for it. The brief, one small-tier model call, reads
the kind of job and its main object from the description (a video reading,
when it lands, wins and the brief is written again), chooses two to five
questions (a catalog question wherever one fits, since offers are matched on
those answers; its own where none does; nothing the description already says),
each of its own with one line on why companies ask it, at most two follow-ups
asked only after the choice that asks them, and a concise title for companies,
screened like the brief's other words. The same call names the line drawing a
job's picture shows while it has no frame of its own, from a closed list of
common kinds of job (owner, 2026-12-01: more drawings, never a generated image
per job); plain code keeps only a kind in the list that does not clearly
disagree with the job's words and kind, records a disagreement on the brief's
run for staff, and otherwise today's rules draw it
(`client/src/lib/jobDrawings.ts`). A job has one title wherever a company reads
it (owner-approved 2026-11-30; `server/utils/companyJobTitle.ts`): the
brief's title once cleared by the name check, else the summary line's action
and item, else the category title, settled when the job is sent (the send
waits a few seconds for a brief still being written) and stored, so the
new-job email and the daily digest, the Find jobs card, the job's page and its
PDF, the introduction email, and the site's request to a company and its
reminder all name it the same way (the request's and the reminder's subject
name the job, never a company, and their first line names the job and the
offer the site asked for: "Job: <title>. Your offer: <its kinds>."; neither
gives the site's city or state); it changes only when the description
changes, when the site removes the summary line it came from, or once, when a
title settled from the summary line or the category title (the brief was later
than the send's wait) gives way to the brief's title cleared since, the same
rule in every reader. The site is
asked when it wants the job first (no model needed), then the brief's
questions, then the three above (`adaptiveTapSequence` in
`client/src/lib/adaptiveTaps.ts`); a brief not ready a few seconds after that
first question leaves today's questions for the visit, and the job page asks the
brief's once it lands. Choices only, never free text. Each run is held against
the job's one $40 cap; a run from a description alone for a poster not yet
proven also counts against a daily limit across such jobs
(`BLUEPRINT_JOB_BRIEF_UNPROVEN_DAILY_LIMIT`, 40 by default); past either, or with
`BLUEPRINT_JOB_BRIEF_AT_POSTING` set to exactly `off`, the site gets today's
fixed questions for the job's kind and companies the catalog's rows. A company's
"Need more details" or "Not a fit" on a job with no video teaches the next job
of the kind the brief read (`server/utils/jobBriefLessons.ts`). The first
look is one sentence with the rest behind "Why"; the deployment sheet is
folded. A company may give a booking link with its offer (its own website's
host or a listed scheduling service, `acceptedBookingUrl`); the site gets it
only through an introduction, with the company's contact details. Blueprint
hosts no meeting and holds no calendar. A site that is being introduced to a
company is not also emailed "a company applied" about it
(`companyNoticeStillTrue`). A company may switch on "Agree to meet as soon as a
site asks" ("Introduce me as soon as a site asks" until 2026-12-01, kept as the
record under its own `autoIntroduceStatementVersion`, and still acting): its
Apply given in advance, under its response line and for the
offer as it stood, so the site's press is the introduction; a changed offer
waits for Confirm again (`autoIntroduceAgreement`). A switch saved over the
2026-11-25 response line keeps acting under that line; from 2026-12-01 it is
saved over the shorter one (`agree-to-meet-switch-2026-12-01.2`). The offer statement says
so, and says a site sees the company's website icon (owner, 2026-11-28). The
icon is fetched by Blueprint's server from the company's own website through
the SSRF guard, cleaned to a 96 by 96 PNG, stored (`companyMarks/{companyId}`)
and served from Blueprint beside that company's offer (`server/utils/companyMark.ts`);
a site's browser never calls a company's server, and the initials show whenever
there is no clean copy.

Waits on the other side's press (owner-approved, 2026-11-30). An application
(or a sent offer) the site has not acted on 3 days after it was given gets one
reminder email to the site, naming how many companies wait, once per job per
waiting set; none for a job withdrawn, held or an internal test job, or once
the site acted on the job (`server/utils/siteApplicationReminders.ts`). A
site's "Ask to meet" that the company has not answered (no Confirm,
question or "not a fit") gets one reminder email to the company 3 days after the
request, with its one-use sign-in link to the job; still unanswered 14 days
after the request, the request ends: the site's card says the company did not
answer and that it can ask another company, and the company is told nothing
more (`server/utils/pilotRequestWaits.ts`). When another company's offer fits
the job and the site has not asked it, the site gets one email then, "A company
did not answer your request" (naming no company, as no site email does before an
introduction), linking to the offers on its job page; none when
no other offer fits, and none once the job is withdrawn (owner-approved
2026-11-30, X2-8). A company that applies is told the site decides, that the
site is reminded after three days and that it is emailed if the site accepts;
fourteen days after its Apply with no introduction, its Find jobs card and job
page say "No answer from the site yet." (owner-approved 2026-11-30, C2-10;
`noSiteAnswerYet`). The site's email about a company's
answer says in its subject what the answer is; the first goes at once, and the
answers given in the 15 minutes after it go as one email at the end of that
window (`server/utils/siteAnswerDigest.ts`). That email carries the answers
that are ready then: a question whose name check has not succeeded leaves it
and goes as its own email once the site's page shows it, at most three days
after it was asked, never sent unread (owner-approved 2026-11-30, X2-4).

A site with many jobs (owner, 2026-11-28; `server/utils/sitePoster.ts`). Two jobs
are the same site's only when they have the same proven poster: the same
account, or the same contact email once the poster has opened that job from a
link that went only to that address, or typed the code that went with it
(`poster_email_proof`; a typed address proves nothing). Keys are compared on the server and never sent or logged;
never a place, a video or a name. A company sees, on a listed job, "This site
has N other jobs", how many share its stored place, and small cards, and on
Find jobs a "1 of N from one site" chip and filter, keyed by a per-company
reference; only jobs that company could open itself are ever counted, never
the site's name or address, and internal test jobs are never linked. A site's
job page says once that companies see its listed jobs side by side. A site
without an account presses "Your jobs" on any of its job pages, or types its
email in the sign-in page's one box, "Your email" and "Email me a link", at the
top for any address (owner-approved 2026-11-30, `emailMeALink.ts`): an approved
deployment company's address gets its sign-in link, an address with jobs its
"Your jobs" email, both when both, and any other address nothing; the answer's
words, status and time are the same for every address, and each email keeps its
own per-address and per-network limits (`yourJobsByEmail.ts`). We email its own
address a sealed 30-day link to the list of all its jobs
(`posterJobsToken.ts`, `posterJobsList.ts`, `/your-jobs/:token`); one job's link
never opens the list, and each "Open" makes a fresh link to that one job.

Company pages (spec 10, 2026-11-28): a deployment company that publishes under
the second offer statement (`deployment-offer-2026-11-28.2`, approved by the
owner on 2026-11-29), the third (`deployment-offer-2026-12-01.3`, the second in
"meet" words) or the fourth (`deployment-offer-2026-12-01.4`, the shorter one,
"Anyone can see your company page: …", which the form records from 2026-12-01,
owner) (`.1` stays as it was and lists nobody) is listed for anyone to
see at `/companies` and `/companies/:slug` (an opaque slug, never its id): its
name, website and icon, the jobs it takes, where it works, the robots it uses
and its own past work, labelled as its own claim. Its terms stay for a site
whose job fits, on the card and on the company page that card opens
(`client/src/lib/companyProfiles.ts`, `server/utils/companyProfiles.ts`). No
contact detail of a company appears before an introduction; each robot model
and past-work line is refused at save when the screening reads a contact
detail or a name in it, and read through it again before it is shown. "On
Blueprint" counts, for one company across all jobs, the introductions that
stand and the ones sites marked "Site visit" and "Deployment agreed", read
from the billable events (numbers only, never a job, a place or a date).

Optional text alerts (owner, 2026-11-28). Email stays the record and the
sign-in. A site may also get a text when a company applies and when an offer
fits, and a company when a site asks for its offer; a site that lost its link
can have it texted to its verified number (`server/utils/textAlerts.ts`,
`server/utils/textOutbox.ts`, words in `client/src/lib/textAlerts.ts`). A phone
number is a contact detail: stored encrypted, shown back only as its last two
digits, never given to the other side and never in an email, a log, a URL, the
brief, the task context or anything sent to the Pipeline. It is texted only
after its consent sentence, a press and a code; STOP stops it; every send is
capped. All of it is dark unless Twilio is configured and
`BLUEPRINT_TEXT_ALERTS=on`; the Privacy Policy must say Blueprint texts, and a
sender must be registered, before the switch is turned on.

This repo is the site side: post a job with a description, the place and an
email, answer a few taps, see the first look, the deployment offers that fit,
where the job stands and the responses, and add a video any time. A person who
works at the site films the job on their own phone through this repo when it
adds a video; no capture app, outside capturers or Blueprint filming visits
("How Capture Works" in `PLATFORM_CONTEXT.md`).

Owner direction, 2026-11-12. It replaces the direction of 2026-11-11.

Shared doctrine: `PLATFORM_CONTEXT.md` (read its preamble). The shared block is
generated from `BlueprintCapturePipeline/doctrine/`; never edit inside it here.

Words to use with sites and companies: "deployment company" (not vendor,
integrator or OEM), "job packet", "first look", "simulation of your site",
"responses". Say **job** to customers; keep **task** for the
technical robot action and its contract.

#### The Only Hard Stops

Fail closed only for:

- **Privacy:** the site's consent is respected, including its withdrawal.
  Faces are blurred in the frames sent to World Labs only for a job started
  under an earlier Privacy Policy. Footage of a job started under the current
  policy is not blurred. People in captures are not otherwise screened or
  blurred.
- **Rights:** capture permissions, revocation, and licenses.
- **Money:** spending stays inside its budget: one cap per job, $40 for
  everything a job spends across every provider and every retry (owner decision
  2026-11-19; `contracts/pipeline/website-job-spend-cap.v1.json`, mirrored from
  the Pipeline's `config/website_job_spend_cap.v1.json`), and the account's
  monthly limit on top. Nothing raises a job's cap; at the cap the job ships
  what it has, flagged. Internal budgets are Blueprint's controls, never a step
  for the site.

Everything else keeps going. If something is missing, ambiguous or
unverified, flag it where the person can see it and continue the same job;
ask at most one question at a time, inside that job. Fixing a failure means
fixing its cause; do not add a gate, approval step, review stage or readiness
check unless it protects privacy, rights or money. Delete checks that protect
none of the three.

Contacting a company that Blueprint has not approved is outreach and needs the owner's word first. Ask the owner first before sending email
by hand to outside people, charging money, or deleting retained data. `docs/architecture/command-safety-matrix.md` lists
commands with live side effects.

#### Two Truths

- Don't make things up: no invented figures, customers, results or readiness.
  Public figures carry their source (`client/src/data/deploymentMarket.ts`).
- Simulation results are bounded estimates; they never certify physical
  performance or safety.

#### Stack

Firebase, Firestore, Render, Redis, Resend, Notion and Paperclip. Don't add a
new primary service without the owner's OK.

#### Repo Map

- `client/src/pages/`, `client/src/components/`, `client/src/lib/`: the site
- `server/`: backend routes and integrations
- `scripts/`: checks, smoke tests, launch tooling
- `e2e/`: Playwright coverage

#### Commands

```bash
npm install
npm run dev
npm run check            # typecheck
npx vitest run <paths>   # tests for what you changed
npm run test:e2e         # Playwright
npm run build
```
