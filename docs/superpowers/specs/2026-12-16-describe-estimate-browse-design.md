# Describe, estimate, browse: design

Date: 2026-12-16. Owner's direction, on the mockup of the three screens: "I
LIKE THIS NEW UI/UX A LOT - LETS ADD IT EXACTLY HOW IT LOOKS". On past
deployments: "build it from best practices/first principles (only exactly
what's needed) - needs to look professional tho".

This is the record of what was built and why. Where the owner left a choice
open, the choice is marked **(agent's call)** so the owner can overrule it.

## Why

A site deciding whether to post has two questions before it gives an email:
"would a robot save me money on this job?" and "who would do it?" Until now
it could answer neither without posting. The home page's line now says what
the site can do before posting: "Describe your job, estimate your savings and
find companies that could help."

A deployment company with years of work behind it joined with an empty page.
Past deployments let it bring that history with it.

## What a site sees

1. **Home.** The headline stays. Under it, the new line and three steps:
   Describe your job, Estimate savings, Browse companies. The job box's
   button reads "See my estimate" (owner, 2026-12-16; it read "Continue"). The example card
   under the pack-orders clip shows one worked estimate (what the job costs
   today and three example companies), marked "Example figures". A company
   whose robot is slower than the job says how many robots ("Company C · 2
   robots at $2,900 a month"), and the note gives the job's pace ("1 person
   packing 40 orders an hour, …"). Later the same day every one of the six
   examples got its own estimate, each for one person doing that job (owner,
   2026-12-16: "Build the figures"); the pack-orders example moved to $17 an
   hour and 80 hours a week, so its Company C row now reads "Company C · 2
   robots at $18 an hour". See the owner decisions log.
2. **Post page**, one page in three parts.
   - *Describe your job.* The same box as before. Under it, the kind of job
     we read from the words, with "Change".
   - *Estimate your savings.* Four numbers: people on the job, hours a week,
     pay an hour, and how many an hour. They start on example numbers for
     the kind of job read (owner, 2026-12-16: "BLS pay, empty pace"): one
     person, 40 hours a week, the kind's median pay from the Bureau of Labor
     Statistics, and the pace box empty with a hint "e.g. 40". A box the
     person has not changed follows the kind; a changed box keeps its number.
     People, hours a week and the pace are also read from the words typed in
     the box and the details under it (owner, 2026-12-16: "Add all four"):
     typed in the box, else read from the words, else the example. A number
     read from the words is the person's own (it goes with the job, and the
     company list shows it) and follows the words; never the pay, and nothing
     unclear (two values, a range, a bound, a day form) is read.
     The band shows what the job costs a month now, the hourly rate below
     which a robot saves money, and, once a pace is typed, the same per item.
   - *Companies that take this kind of job.* Each company that has published
     an offer for the kind: its rate, its pace against the site's, what that
     comes to a month for this job, and what it saves or costs. "Ask to meet"
     picks one; the page's button then reads "Post my job and ask to meet".
     Under the list, the companies not on Fullshift yet.
3. **Company list** (`/companies`), now in the header for everyone. A bar "For
   your job" carries the described job, tagged "Example numbers" while
   people, hours a week or pay is still the example's (the post page's own
   rule; owner, 2026-12-16). Rates show on cards only for a
   described job of the kind being looked at. A section "Not on Fullshift yet"
   lists companies that do this kind of work and have not joined, each with
   what it says on its own website, the date we read it, and no button; its
   "Is this your company? Request access" link carries a key for that
   listing, and the application prefills the company's name and website from
   our own list (empty fields only; kept through a sign-in). The
   list is not filtered by state; with a state picked and a company listed,
   its intro adds "We have not checked whether they work in {state}."

## What a deployment company sees

- **Pace** on its offer: "up to N an hour". It lets a site's estimate say
  whether one robot keeps up.
- **Its job list**: a tag "Asked to meet you" on jobs whose site picked it,
  those jobs first, and one line of what the job would come to at the
  company's own hourly rate.
- **Past deployments**, a page of its own (`/settings/past-deployments`): up
  to 20 deployments it ran before or outside Fullshift, each with the kind of
  job, the robot, the kind of site, the state, the year, how long it ran and
  one line about the work. The page gives the reasons to fill it in and a
  "Your record" block: a link to the public page and a printout.

## The owner's decisions (2026-12-16)

| Question | Answer |
|---|---|
| The three screens | "LETS ADD IT EXACTLY HOW IT LOOKS" |
| Companies that have not joined, on the list | "YES" |
| Rates shown to anyone, or only once a job is described | "START w/ SECOND" |
| Number boxes blank, or example numbers | "USE EXAMPLE" |
| Example pay by kind, and the pace box empty | "BLS pay, empty pace" |
| A past customer confirming a deployment | "yes drop the customer confirm step for now" |
| Rates before posting: a new offer statement, or read the current one as covering it | "new one" |
| The Terms sentence on who sees a company's terms | "yes approve the terms sentence" |

Two earlier lines are reversed by the first answer. The 2026-12-14 record
listed "wages" and "calculators" under what we do not ask for or build. The
approved screens ask for pay an hour and work out an estimate. The pay is
optional, is used only in the browser, and is never sent.

The last two answers settle rates before posting. Companies had agreed that
their terms are shown to sites whose job fits the offer, and a person who
has described a job but not posted it is not plainly such a site. The owner
chose a new statement, `deployment-offer-2026-12-16.6`: statement `.5` word
for word except its second sentence, which is now "Anyone who describes a
job of a kind you take sees this offer's terms, before or after they post
it." The owner approved the matching Terms sentence, published as Terms
2026-12-16.1 (`docs/legal/terms-rates-before-posting-2026-12-16.md`). A
company's rate shows before posting once that company publishes under `.6`.
An offer published under `.1` to `.5` stays hidden before posting until its
company publishes again.

## What holds

**Privacy.**
- Pay an hour never leaves the browser. The server refuses a request that
  carries it.
- Of the other three numbers, only those the person changed from the example
  are sent with the job, and only when the job is posted. They are stored as
  the site's own answers, which the posting statement already covers.
- A described job (its kind and the four numbers) is kept in the browser. It
  reaches the server only as part of a job the person posts.
- The company a site picks travels in the browser tab, not the server. The
  request to meet is made from the job page, once, after the job is listed
  and the browser has shown it is the poster's. The sentence the request
  records is the one shown beside the button on the post page: the pick
  keeps that sentence's version, and the job page asks for the site only
  when the version it would record is the same. Otherwise it does not ask,
  forgets the pick and says the site can ask from the offers on the page.

**Rights.**
- One offer statement (`.6`) and one Terms sentence (Terms 2026-12-16.1)
  were added, both approved by the owner on 2026-12-16. The Privacy Policy
  did not change.
- A company's offer is shown before a job is posted only if the statement the
  company published it under says so, read from the statement's own words
  (`pilotOfferStatementShowsBeforePosting`). Only `.6` says so: a company's
  rate shows before posting once that company publishes under `.6`.
- What we say about a company that has not joined comes from its own website,
  with the date read. Its published rate shows only for a described job of a
  kind it takes.
- A past deployment is shown as "The company's own claim. Fullshift has not
  checked it." It names no customer.

**Money.**
- Fullshift states no price of its own. Every figure is worked out from a
  company's own terms and the site's own numbers, and the list says the rates
  are "each company's own terms, not a quote".

## Approaches considered

1. **A separate estimate page** before the form. One more page and one more
   click before posting; the numbers would have to be carried across.
2. **The estimate inside the posting page** (built). The description the
   site types is the job it posts; nothing is typed twice.
3. **An estimate only after posting**, on the job page. Keeps everything
   behind an email, which is the thing the new line promises not to do.

For past deployments: entries on the existing offer form (crowded, and capped
at a few), or a page of their own (built), or an upload of a spreadsheet
(more than is needed for 20 rows).

## Agent's calls

- The description box keeps its label "Describe the job" (the mockup says
  "What should the robot do?"): about twenty end-to-end checks find the box by
  that label.
- The posting consent line is unchanged; "Your pay is never shared." is a
  separate line under it.
- "Agree to meet" on a company's job card opens the job page at the response,
  where the agreement is recorded.
- A company's per-item rate reads "$0.46 an order" on the estimate and keeps
  the offer's existing wording elsewhere.
- The year figure in the band is the best saving among companies that have
  joined, less that company's one-time set-up.
- A company's past deployments beyond six sit behind "Show all N" on its
  public page.

## Not built

- A past customer confirming a deployment. It was designed and then dropped
  by the owner. It would have had Fullshift email people who never gave us
  their address, which the Privacy Policy does not yet describe.
- The mockup's switch "Show my rate to anyone browsing companies". Rates show
  only for a described job.

## Open with the owner

Nothing at the moment. Rates before posting was settled on 2026-12-16; see
"The owner's decisions".
