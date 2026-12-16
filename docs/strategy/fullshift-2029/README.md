# Fullshift 2029: the source files

Kept 2026-12-16 beside the memo
`docs/strategy/later-website-if-the-market-runs-in-reverse.md`, which reads
them. Not for now.

An assistant in another tool wrote these three files for the owner on
2026-12-16. The owner told it to take the owner's seven premises as given
(broad arm capability by June 2028, costs down at least tenfold by June 2029,
a severe hardware shortage, application specialists, thousands of small
operators, makers selling direct to large accounts, operating as easy as
hosting) and to reason forward from there. The files are copied byte for byte
from the owner's upload; only the hash prefixes of their names were dropped.

| File | What it is |
|---|---|
| `Fullshift-2029.pdf` | The report, 13 pages, dated 16 Dec 2026: "If robot arms can do the work". Each claim carries a label: C for a company's own claim, I for independent evidence, A for the other assistant's analysis or assumption. |
| `Fullshift-2029.html` | The same report as one interactive page, with forecasts and operator figures a reader can edit. |
| `Fullshift-Compare.html` | A working prototype of a calculator with three views: "Find a company" (a site compares two offers for one shift), "Operator view" (an operator works out its own rate) and "Outreach draft" (a first email built from the calculator). Its arithmetic is in the script at the end of the file. |

Read them with these limits in mind:

- **All projected figures are illustrative.** The report says so on page 1:
  "All projected figures are illustrative, including the date the shortage
  ends." The counts of companies and robots, the revenue at $50 per working
  robot and the shortage queue are the other assistant's assumptions.
- **The companies in the Compare prototype are fictional.** "Company A" and
  "Company B", their rates, outputs, setup fees, service areas and dates are
  invented. The page says "Fictional offers" and "Example providers only. No
  live inventory, actual quotes or confirmed production dates."
- **Nothing in them was checked in this repository.** The report links about
  98 outside sources; none was opened here. Its statements about named
  companies, prices and markets are its own claims.
- **The other assistant could not test the interactive pages in a browser.**
  Its words: "I verified the PDF layout and calculator arithmetic
  programmatically, although I couldn't visually test the interactive version
  in a browser."
- The Compare prototype's outreach draft is signed with a first name. It is
  kept as uploaded; nothing in these files has been sent to anyone.

Both HTML files are single pages with their own styles and script, and load
nothing from outside; the report's page links out to its sources. Open them in
a browser from a local checkout.
