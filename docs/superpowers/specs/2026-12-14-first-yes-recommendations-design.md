# The "first yes" recommendations: design

Date: 2026-12-14. Owner's direction: "I LIKE ALL OF THESE RECS/SUGGESTIONS
FROM CHATGPT. - lets add them from first principles - no extra stuff - just
what it recs/suggests to do".

The recommendations come from an outside review that compared two pieces of
research on how AI-robot deployment companies win a site's first yes, then
read our live pages and code. This document turns its list into what we
build. Where the review left a choice open, the choice is marked **(agent's
call)** so the owner can overrule it.

## Why

A deployment company's first question about a job is "is there enough real
work here to justify pursuing this?" A site's first question about a company
is "what would they do, and what am I agreeing to?" Each change below either
removes something that gets in the way of posting or answering, or adds one
fact that answers one of those two questions.

## Goals

The review's twelve priorities, plus its homepage line:

| # | Priority | Change |
|---|---|---|
| 1 | P0 | An offer's unstated terms never read as free |
| 2 | P0 | Accepting a sent offer reads as agreeing to meet |
| 3 | P1 | A shorter posting form |
| 4 | P1 | A company's job preferences, apart from a published offer |
| 5 | P1 | Hours a week the job is done |
| 6 | P1 | "What counts as done", asked after posting in the job's own words |
| 7 | P1 | A short proposed approach is required to apply |
| 8 | P1 | A complete, realistic example job leads Find jobs |
| 9 | P2 | Where else the same job is done |
| 10 | P2 | What the site is open to next |
| 11 | P2 | No robot choice on the posting form |
| 12 | P2 | "Request access" for joining; "Apply" only for a job |
| 13 | — | The home page's line under the headline |

## Not goals

The review says not to ask for these, and we don't: wages, yearly labour
spend, floor plans, network details, insurance, a required video, an exact
budget, the number or model of robots. No calculators, no new home page
sections, no redesign. No review timeline is published yet.

## What must stay true

- Privacy, fail closed. The new answers from a site (hours a week, where else,
  open to) are read only by approved companies, like the other business
  answers. None of them goes on a public job page. A company's job
  preferences are read only by that company and Blueprint.
- Rights. The Terms, the Privacy Policy and every recorded statement keep
  their text. Where a button's name changes, the sentence a person agrees to
  beside it does not.
- Money. No new model call. The new answers are not inputs to the job brief,
  so answering them never rewrites a brief. Saving "what counts as done"
  after posting does rewrite the brief once, as changing it has always done,
  inside the job's existing cap.
- Offers already saved keep their stored shape, their revision and how they
  read. A published offer is a record a site may already have agreed to.
- The guard tests and pinned tests carry the wording rules ("meet", never
  "introduce"; no price words in the wrong places; and so on). When one
  fails, its message says what to do.

## Approach

Each change is built into the structure that already carries the nearest
thing, rather than beside it:

- New single-answer questions are new job facts (`client/src/lib/jobFacts.ts`),
  in the business group, so the existing screens, job page, save route and
  company views pick them up.
- "Open to" allows several answers, which a job fact cannot hold. It is
  stored the way the robot preference is: its own field and its own save.
- "What counts as done" keeps its one stored place
  (`successCriteria.successDefinition`); only where it is asked moves.
- Unstated offer terms become real stored values ("not stated"), not
  defaults that look like answers.
- Job preferences reuse the offer's fit rules for kinds, states and weight.

Two alternatives were set aside. Replacing the shift question with hours a
week would change the public job page and the offer fit rule for no gain the
review asks for (it says "replace or supplement"). Building job preferences
as a hidden, unpublished offer would mix the two things the review says to
separate.

## The changes

### 13. Home page line

Under "Post a job for robots.": **"Describe one repetitive job. See which
companies are interested and what they can offer."** The description search
engines read keeps the sentence it has today **(agent's call)**: it names
"companies that deploy AI robots", which the new line does not.

### 3 and 11. The posting form

The first screen is: **Describe the job**, **Site address**, **Your email**,
**Post my job**. A video stays optional and is added after posting, as it
is today.

- Once the box has words, one closed section, **Add more about the job**,
  holds what used to spread across the page: the "Questions for: …" line with
  its Change button, the four optional boxes, and the start and end dates
  **(agent's call: the dates go here; the review does not mention them)**.
  It opens by itself when a restored draft has something in it or a date
  needs fixing.
- "Add details" is gone. "What helps" stays as it is.
- The "What counts as success?" box leaves the form (see 6).
- The twelve robot tiles leave the form. A new job takes any robot. The
  choice stays on the job page under Job settings, "Kind of robot", and shows
  there whether or not anything was ever chosen.
- "Filled in from your link. Change anything that isn't right." shows only
  for a shared `?job=` link, not when the words came from our own home page.

### 5, 9 and 10. Three more questions after posting

All three can be skipped, can be answered later on the job page, and are
read only by approved companies.

**About how many hours a week is someone doing this job?**
Under 10 · 10–20 · 20–40 · 40–80 · More than 80 · Not sure.
Fact key `hoursPerWeek`, values `under_10`, `10_to_20`, `20_to_40`,
`40_to_80`, `over_80`, `unsure`. It joins the "A few more questions" screen.
The shifts question stays.

**Where else is this same job done?**
Just this workstation · Other workstations here · Other locations we operate
· Both · Not sure. Fact key `elsewhere`, values `only_here`,
`other_stations`, `other_locations`, `both`, `unsure`. When the answer is one
of the middle three, a second question asks **About how many?** (fact key
`elsewhereCount`; a whole number if the fact screens can take one, otherwise
bands) **(agent's call on the wording)**.

**If a company looks like a good fit, what would you be open to?**
A conversation · A demonstration · A visit to our site · Trying a robot here
· Just exploring for now. Several can be chosen; "Just exploring for now"
stands alone. Stored on the job as `open_to` with values `conversation`,
`demonstration`, `site_visit`, `trial`, `exploring`.

The last two share one screen after "A few more questions" **(agent's
call)**. The three answers are not read from the description and are not
inputs to the brief.

### 6. What counts as done

Asked after posting, as the last screen of the quick questions, and shown as
its own block on the job page where it can be answered or changed later. The
question changes with the job:

| Job | Question |
|---|---|
| Packing | What needs to be finished before an order is ready to ship? |
| Folding | How should each piece be folded and stacked? |
| Palletizing | What should a finished pallet look like? |
| Food portioning | How much goes in each tray, and how close does it need to be? |
| Sorting | What happens if an item goes into the wrong bin? |
| Machine tending | What does the worker do between removing one part and starting the next? |
| Any other job | What counts as success? |

The review's folding question says "the towels"; ours says "each piece" so it
is right for napkins and sheets too **(agent's call)**.

The answer is saved to the place it has always been stored, through the
route that already takes it without undoing the site's confirmation of the
job. Companies read it as before, screened, under "What counts as done".

It is last because saving it rewrites the brief, and a rewritten brief drops
the brief's own questions that are still on screen.

**The draft.** The review says "Ideally, Blueprint drafts an answer from the
description and asks the site to confirm or correct it." The brief's one
model call gains one output: a one-sentence draft of what counts as done,
from the site's own words only, or nothing when the description does not
say. The site sees it already typed in the box, with a line saying we
drafted it from their description. It becomes the job's answer only when the
site saves it; until then no company reads it. No job's brief is rewritten
just to get a draft.

### 1. An offer's unstated terms

A new deployment offer starts with nothing assumed:

| Field | Starts as | Reads to a site as |
|---|---|---|
| First stage (weeks) | empty | To be discussed |
| Earliest start | not chosen | To be confirmed |
| Where you deploy | not chosen | Unspecified |
| What the site pays | not chosen | Determined after reviewing the job |

- **Free** shows only when the company picks "Nothing" itself. Robot rates
  left empty, an amount that cannot be read, and a draft still being typed
  all read "Determined after reviewing the job", never Free.
- Stored: a new pay kind for "after reviewing the job"; weeks and earliest
  start may be absent; states may be "not stated".
- Fit: an offer with no states stated does not rule a job out; the region is
  unknown, as it is when the job's state is unknown.
- Final terms (what the two sides record after meeting) never take "after
  reviewing the job" as an amount, and their form no longer starts on
  "Nothing": the company chooses.
- Offers saved before today keep reading as they did **(agent's call)**. An
  old offer that reads Free cannot be told apart from one where the company
  chose Nothing, and a site may have agreed to meet on it.

### 2. Agree to meet

The button on an offer a company sent to a job changes from "Accept this
offer" to **Agree to meet** **(agent's call among the review's three; "Ask
to meet" is already the name of a different button, and "Agreed to meet" is
already what the page says afterwards)**. Beside it, next to the unchanged
sentence about exchanging details: **"You haven't committed to a
deployment."** Emails and status lines that said the site "accepted the
offer" say it agreed to meet. "Accept" on an application stays. The Terms
are not touched.

### 7. A proposed approach

On a job, choosing **Apply** asks **How would you handle this job?** and the
answer is required (a few words are enough; the server refuses an empty
one). Everything else on the form stays optional. The site reads it on the
company's card as it reads the note today. Where two or more companies
applied, the compare table gains "How they'd handle it" and "Needs to
confirm", from what companies already give us; it gains no column we have no
answer for.

Sending a published offer to a job with one press stays one press **(agent's
call)**: the offer is the proposal.

### 12. Request access

| Was | Is |
|---|---|
| Apply to see jobs | Get access to jobs |
| Apply (on the sign-up form) | Request access |
| Apply (on a job) | Apply |
| Get approved | We verify your company |

Every place that calls joining an "application" calls it a request: pages,
emails, the public job page's button. After sending the form the company
reads what happens next: we check that the company deploys robots, then
email a link to accept the Terms and see every listed job. No timeline. The
recorded sentence a company agrees to on entering is unchanged.

### 8. The example that leads Find jobs

A seventh example, first in the row, marked as made up like the others:
a fulfilment centre in Texas packing personal care orders. It uses the
packing drawing we already have (cartons, so the title says cartons
**(agent's call)**), and shows a full packet in the same labels an approved
company really reads: how many an hour, hours a week (40–80), people on a
shift (two), heaviest item (3 lb), items per order (1–4), when (within three
months), approved, a video on file, four similar facilities. Then **What
counts as done**, **What a visit needs to confirm**, and the three answers a
company can give: Apply · Need more details · Not a fit.

### 4. Job preferences

After a company is approved it lands on Find jobs and can browse at once.
Above the list a card asks **What jobs should we send you?**

| Preference | Answer |
|---|---|
| Jobs you take | any of the job kinds an offer can name |
| Where you deploy | states, or all U.S. states |
| Minimum workload | hours a week |
| Item limits | heaviest item, in lb or kg |
| When you can start | within a month · one to three months · over three months |

Every row can be left empty; **Skip** closes the card. Preferences are
edited later in Settings. They are private: no site and no public page reads
them, and they are deleted with the account.

- New-job emails gain a third choice, **Only jobs that match my job
  preferences**, chosen for the company when it saves preferences. The other
  two choices stay.
- A job matches unless a stated preference rules it out. An answer the site
  has not given never rules a job out. Minimum workload rules out a job only
  when the top of its hours-a-week band is under the minimum. "Over three
  months" rules out a job whose site wants to start now or within three
  months.
- The company home's "new jobs that fit" list works from preferences when
  there is no published offer.
- **Publish a deployment offer** stays, as its own optional action, no longer
  the first thing a new company is told to do.

## Left out, and why

- A column for "human assistance" in the compare table: companies are not
  asked for it.
- Reading the three new answers out of the description: the review asks for
  questions; reading them would change the brief's model call.
- A review timeline: the review says to publish one only once we can keep it.

## Work packages

Built in parallel, one package each, then merged:

- **A** Posting form and home page line (3, 11, 13).
- **B** After-posting questions (5, 9, 10, 6 and the draft).
- **C** Offer terms and "Agree to meet" (1, 2).
- **D1** Request-access wording and the lead example (12, 8).
- **D2** Job preferences (4).
- **E** Proposed approach and the compare table (7).
