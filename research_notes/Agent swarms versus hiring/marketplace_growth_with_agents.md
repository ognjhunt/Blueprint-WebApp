# Starting and growing two-sided B2B marketplaces with AI agents (2025-2026), and which functions still need people

Research date: 2026-12-08. Scope note: this was a time-boxed pass (about 16 tool calls). Several primary pages (Gartner press release, GeekWire, Lenny's Newsletter, Google's sender page) could not be fetched in full; where a claim comes from a search-result summary rather than the page itself, it says so. Context tested against: new-age AI-robot deployment companies (Tutor Intelligence, Dyna, Ultra, Robot.com, Chef Robotics etc. in `docs/reference/ai-robot-deployment-companies.md`), not traditional automation. Nearly all of those companies list a contact or demo form as the way in, which matters for the outreach questions below.

## 1. Cold start / liquidity: what experts say and what has worked

### Takeaway
The classic playbook (win the constrained side first, start in one narrow market, do things that don't scale, use a tool or piggyback on an existing network) is unchanged by AI; 2025-26 commentary says AI mainly lowers the cost of intake, matching and vetting, and that it helps demand more reliably than supply. Pieces I read do not claim AI removes the need for hands-on early supply work, and a16z explicitly says scarcity-bound and trust-dependent markets stay hard.

### Cited Findings
- a16z (Olivia Moore, 2025-11-13) argues many failed marketplaces died on customer acquisition cost being too high because matching took too much time, cost or effort; AI can lower this by handling intake, matching and customer management. (Read in full via fetch; the article does not use the term "cold start".) — [a16z, "Marketplaces in the age of AI, take two"](https://a16z.com/marketplaces-in-the-age-of-ai-take-two-graveyard-to-greenfield/)
- Same piece: an AI interview might cost "a few dollars" per match versus "hundreds of dollars (if not more)" of human labor (a16z's own estimate, no source data shown); AI voice agents (examples: Jack and Jill, Dex) interview both sides, collect preferences, make matches and re-engage candidates. — [a16z](https://a16z.com/marketplaces-in-the-age-of-ai-take-two-graveyard-to-greenfield/)
- Same piece, on limits: "AI won't fix marketplaces where the fundamental constraint is scarcity"; trust-dependent categories may be unsolvable by AI "for now". Suggests marketplaces that reached millions in revenue but stalled below $50M ARR are good AI targets; those that died near $1M ARR likely have deeper problems. — [a16z](https://a16z.com/marketplaces-in-the-age-of-ai-take-two-graveyard-to-greenfield/)
- a16z earlier piece (per search summary, not read in full): AI's effect on demand is fairly consistent and mostly positive; effect on the supply side is trickier. — [a16z, "Marketplaces in the age of AI"](https://a16z.com/marketplaces-in-the-age-of-ai/)
- NFX (Pete Flint; page dated Oct 2023 with a 2026 update note, so not a fresh 2025-26 piece): a tool that "attracts demand immediately" can fund later monetization (Indeed cited as spinning up liquidity at very low cost); AI can expand supply where demand is clear but supply is the bottleneck; "Agents can become supply"; co-pilots augment human providers first; warns of a race to the bottom ("effective price will trend to zero") for easily automated services; protection comes from hard-to-unlock supply or data (Moov equipment data). The page does not discuss concierge. — [NFX, AI-first marketplace](https://nfx.com/post/ai-first-marketplace)
- NFX separate piece (search summary only): incumbent labor marketplaces unlikely to adapt to agents quickly because they risk undermining their own supply. — [NFX, AI agent marketplaces](https://nfx.com/post/ai-agent-marketplaces)
- Lenny Rachitsky's marketplace series (2019, so background, via third-party summaries; Lenny's own pages were paywalled or index-only): nearly every marketplace solved cold start by focusing on one side, usually the constrained (supply) side; pay one or both sides early (early Uber/Lyft driver pay, rider credits); get critical mass in one market; piggyback on an existing network. — [Lenny's Newsletter Q&A](https://www.lennysnewsletter.com/p/q-and-a-tackling-the-chicken-and); [Sharetribe podcast ep. 1](https://www.sharetribe.com/twosided/ep1-lenny-rachitsky-build-something-people-want/); [28 ways to grow supply (on Andrew Chen's site)](https://andrewchen.com/grow-marketplace-supply/)
- B2 Venture and others have 2025-26 "Marketplaces x AI" series (titles only seen; not read). — [B2 Part I](https://b2venture.vc/stories/part-i---marketplaces-x-ai-the-end-of-marketplaces-as-we-know-them); [Part II](https://www.b2venture.vc/stories/part-ii---marketplaces-x-ai-the-great-discontinuity)

### Inferences
- For this site-posts-a-job marketplace, the "tool" side is the job packet (it has standalone value to a site even before supply responds), which matches NFX's pre-transaction-tool idea; the constrained side is probably supply (few AI-robot deployment companies, each with limited capacity), so Lenny's "win the constrained side first" points at deployment companies.
- Scarcity of deployment capacity (a16z's "hard constraint") is a real risk: more jobs posted does not help if few companies can take them.

### Gaps
- Original Andrew Chen, Bill Gurley and a 2025-26 Lenny post on AI + cold start were not retrieved; I have no direct quotes from them for 2025-26. The "come for the tool, stay for the network" framing was not verified in any 2025-26 source I opened.
- No data on concierge/manual-first approaches specifically in 2025-26 (the one concierge reference found was an unattributed Learning Loop article, not read).

## 2. Which marketplace operations are being automated with agents, with examples and numbers

### Takeaway
Intake/interviewing, matching, coordination, quoting and routine calls are being automated, and a few small or bootstrapped teams report running operations on agents. Most numbers are vendor or founder self-reports; I found no audited data and no B2B-industrial/robotics marketplace headcount figures.

### Cited Findings
- Human-plus-AI hybrids named by a16z (Nov 2025): Honey Homes (human handyman, AI coordinates), Counsel Health (AI intake, human doctor treats), Lawhive (AI with human lawyers), Paraform (independent recruiters use AI to scale), Remi (roofing: contractor matching, permitting, scheduling, inspection). No figures given. — [a16z](https://a16z.com/marketplaces-in-the-age-of-ai-take-two-graveyard-to-greenfield/)
- Fetchlist (Portland delivery startup): founder says AI "virtual employees" cost about $100 a month on Claude Pro (from search snippet of a GeekWire article dated 2026; page returned 403, so details on traction and headcount are not verified). — [GeekWire](https://www.geekwire.com/2026/the-100-a-month-workforce-how-an-entrepreneur-bootstrapped-a-portland-delivery-startup-with-ai-bots/)
- Fleek (online wholesale marketplace) named a founding head of talent in April 2026 while its co-founder described internal operations as agents and tools with humans in the loop (search summary only). — [Daily/bdaily, Apr 2026](https://www.bdaily.co.uk/articles/2026/04/05/fleek-appoints-head-of-talent)
- Freight brokerage (vendor claims, unaudited): Vooma says Whitewater Freight, a 10-person team, books 86% of posted loads without adding headcount; Parade says 20 loads/day/employee, some customers 50; Pallet claims 3x loads per operator. — [Vooma/FreightWaves coverage, "AI virtual agents making the call"](https://www.freightwaves.com/news/ai-virtual-agents-making-the-call); [Parade CoDriver](https://www.parade.ai/resources/how-codriver-is-reshaping-brokerage-operations-for-four-early-adopters)
- Freight trade coverage frames the goal as automating "the transaction, not the relationship" (McLeod chief AI officer); carrier sales with negotiation is described as the harder case. — [FreightWaves](https://www.freightwaves.com/news/ai-virtual-agents-making-the-call); [TT News, "AI takes the call"](https://ttnews.com/articles/ai-takes-call-2026)
- Trust and safety: SafetyKit sells AI-based T&S to marketplaces (vendor); OpenRouter is hiring a 0-to-1 Trust & Safety Lead covering sanctions, fraud and enforcement. — [SafetyKit YC jobs](https://www.ycombinator.com/companies/safetykit/jobs/fg68qhB-growth-lead); [OpenRouter T&S posting](https://www.tealhq.com/job/trust-and-safety-lead_7ea1af5540ef007584ea041046024d1fc5685)
- Robotics RaaS: Formic (Chicago) rents robots to factories for one monthly fee including software, maintenance and financing; $50M Series B reported; claims robots go into production about three times faster than a year ago (company claim). Xometry runs a manufacturing marketplace and has a robotics-components page. Search found no link between them and no data on either's sales or ops headcount. — [The Next Web](https://thenextweb.com/news/formic-50m-series-b-general-purpose-factory-robots); [Xometry robotics](https://www.xometry.com/industry/robotics)
- Listing creation and payments ops: no usable sources found.

### Inferences
- The most transferable pattern for this marketplace is a16z's: AI does intake and packaging (here, turning a description/video into a job packet), humans handle skilled delivery and trust moments. This is already roughly the platform's design.

### Gaps
- No headcount/traction numbers for AI-native B2B industrial or robotics marketplaces; no Formic or robot-RaaS-broker sales/ops team sizes; no Uber Freight or Loadsmart data (searched, nothing specific).
- Nothing found on AI for payments ops or listing creation in marketplaces.
- Small-team marketplace examples with verified headcount and traction: none found (Fetchlist page unreadable; Palisade, a one-person YC company, sells to marketplace operators and is not itself a marketplace).

## 3. AI outbound at scale: reply rates, sender rules, reputation, LinkedIn, and what works better

### Takeaway
Typical cold-email reply rates are low single digits (0.45% to 4.5% depending on methodology); claims of 15-26% for AI personalization come from vendors. Mailbox providers enforce authentication and spam-rate limits, and vendors and practitioners say domain damage is the main way AI outbound fails. I found no 2026 data comparing AI outbound to founder-led or warm-intro selling.

### Cited Findings
- Instantly (vendor, platform data, labeled 2026 benchmark): average reply rate 3.43%; top quartile 5.5%+; top 10% 10.7%+ (all cold email, not AI-specific). — [Instantly benchmark](https://instantly.ai/cold-email-benchmark-report-2026)
- Hunter.io: 31 million emails sent by its users in 2025, average sequence reply rate 4.5% (4.1% in 2024). — [Hunter, State of Cold Email 2025](https://hunter.io/the-state-of-cold-email-2025)
- Belkins: 0.45% average reply rate across 2025 campaigns on strict net-new cold outreach; stricter methodology than the two above. — [Belkins 2026 study](https://belkins.io/blog/cold-email-response-rates)
- Vendor claims on AI personalization: Folderly 26.4% for AI-personalized vs 3.2% generic; Overloop 15-25%. Methodology not verified. — [Folderly](https://generate.folderly.com/blog/cold-email-statistics-2025); [Overloop](https://overloop.com/blog/benchmarks)
- Mailshake survey (508 professionals, 2025): most cold emails get under 5% reply. — [Mailshake 2025 report](https://assets.mailshake.com/wp-content/uploads/2025/04/16091740/Cold-Email-Report-2025-Mailshake.pdf)
- Google: bulk senders should keep user-reported spam rate below 0.1% and never reach 0.3%; above 0.3% a sender is ineligible for mitigation; enforcement described as gradual. — [Google support](https://support.google.com/a/answer/14229414)
- Bulk-sender definition of 5,000+ messages/day to Gmail or Yahoo, and Microsoft enforcement from 2025-05-05 (requires SPF, DKIM, DMARC at least p=none), per vendor blogs only; one vendor reports Google moved to permanent 550 rejections of non-compliant traffic from Nov 2025. Verify against provider docs. — [Mailgun](https://mailgun.com/resources/research/yahoogle-bulk-senders); [PowerDMARC](https://powerdmarc.com/ko/bulk-email-sender-requirements)
- Failure modes (vendor blogs, many sell outbound tools): domain reputation collapse is called the top killer of AI SDR programs; agents can send thousands of messages before bounce alerts are seen; keep hard bounces below 1%; use secondary domains at least 30 days old with SPF/DKIM/DMARC and a roughly three-week ramp; human-in-the-loop (AI drafts, human approves) becoming the norm. — [Instantly](https://instantly.ai/blog/ai-sdr-email-deliverability-guide/); [Single Grain](https://www.singlegrain.com/artificial-intelligence/ai-sdr-what-breaks/); [FirstSales](https://firstsales.io/blog/why-ai-sdrs-fail/); [Apollo](https://www.apollo.io/insights/what-are-the-limitations-of-current-ai-sdr-tools)
- LinkedIn: sued Proxycurl (Jan 2025; Proxycurl shut down; permanent injunction and data deletion) and ProAPIs (Oct 2025, N.D. Cal. 3:25-cv-8393, alleging millions of fake accounts; parties exploring early resolution per a Dec 2025 filing). Enforcement described targets fake accounts and unauthorized scraping; I found no LinkedIn policy banning AI agents as such. — [LinkedIn news](https://news.linkedin.com/2025/linkedin-takes-legal-action-to-defend-member-privacy); [Bloomberg Law](https://news.bloomberglaw.com/artificial-intelligence/linkedins-war-against-bot-scrapers-ramps-up-as-ai-gets-smarter)

### Inferences
- With the ICP being a short list of known AI-robot deployment companies (tens, mostly with contact forms), volume outbound is neither needed nor safe for domain reputation; the numbers above argue for small, hand-reviewed sends or using those companies' own intake forms.
- Note the project's own guidance that outreach needs the owner's word; this section is fact base only.

### Gaps
- No 2025-26 data comparing AI outbound with founder-led sales, warm intros or events (searched; vendor sources do not test this).
- Microsoft's numeric spam threshold and Yahoo's own docs not confirmed. LinkedIn's user-agreement text on automation not read.

## 4. High-trust B2B: need for a human counterpart; buyer trust in AI vendors

### Takeaway
Gartner data show buyers like self-serve research but still turn to people to validate AI output and to move deals forward; Gartner predicts a rise in human-first preference. For robots on a customer's premises, public vendor and press material shows pilot-first, on-site deployment engineers and a named customer-side owner, with safety as the gate.

### Cited Findings
- Gartner (press release 2026-05-20; survey of 645 B2B buyers, Aug-Sep 2025): 69% turn to sales reps to validate AI-generated insights; same survey: 67% prefer a rep-free experience, 70% a fully digital self-service one. Via search summaries; the release itself returned 403. — [Gartner](https://www.gartner.com/en/newsroom/press-releases/2026-05-20-gartner-survey-finds-sixty-nine-percent-of-b-two-b-buyers-turn-to-sales-reps-to-validate-ai-generated-insights); [Demand Gen Report](https://www.demandgenreport.com/industry-news/news-brief/gartner-ai-is-reshaping-b2b-buying-but-human-sellers-still-close-the-confidence-gap/53046/)
- Gartner (2025-06-25): 61% prefer a rep-free experience; buyers were 28 percentage points more likely to say a rep rather than GenAI helped them advance to the next purchase step; buyers seek seller input on contextual questions such as fit. — [Gartner](https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-sales-survey-finds-61-percent-of-b2b-buyers-prefer-a-rep-free-buying-experience)
- Gartner prediction (2025-08-25, a forecast not a measurement): by 2030, 75% of B2B buyers will prefer sales experiences that prioritize human interaction over AI. — [Gartner](https://www.gartner.com/en/newsroom/press-releases/2025-08-25-gartner-says-by-2030-that-75-percent-of-b2b-buyers-will-prefer-sales-experiences-that-prioritize-human-interaction-over-ai)
- Agility Robotics' public process (vendor): cordoned pilot zone, deployment engineers on site, training for the customer's team, a named internal owner (facilities, operations or IT) required before a pilot. — [Agility](https://agilityrobotics.com/content/agilitys-humanoid-deployment-process)
- Press/analyst (mixed quality): safety is "the real deployment gate" (eWeek); humanoid standards and certification incomplete (ARC); buyers ask who supports the robot when it fails; most deployments still pilots (Automate.org). — [eWeek](https://eweek.com/news/7-things-enterprises-should-know-before-hiring-humanoid-robots/); [McKinsey](https://www.mckinsey.com/industrials/our-insights/humanoid-robots-crossing-the-chasm-from-concept-to-commercial-reality); [Automate.org](https://www.automate.org/robotics/blogs/what-hurdles-remain-for-widespread-humanoid-adoption)
- a16z: skilled delivery and trust-dependent categories keep humans in the loop. — [a16z](https://a16z.com/marketplaces-in-the-age-of-ai-take-two-graveyard-to-greenfield/)

### Inferences
- Gartner's finding is about buying software and services in general, not robots near workers; the physical-access case likely needs more human contact than these numbers show, but I found no survey that measures it.
- The platform's design (introduction by email once the site asks, the two sides then talk directly) leaves the trust-bearing conversation to people, consistent with the above.

### Gaps
- No Forrester data found; no survey specifically on trust in AI-run vendors or AI sales reps; no data on how much human contact a site wants before admitting a robot company.

## 5. Roles AI-native marketplaces still hire first

### Takeaway
I found little direct evidence. The few signals point to people-and-trust roles (talent, trust and safety) and to humans kept in loops around agent-run operations.

### Cited Findings
- Fleek: founding head of talent hired April 2026 with operations described as agents plus humans in the loop. — [bdaily](https://www.bdaily.co.uk/articles/2026/04/05/fleek-appoints-head-of-talent)
- OpenRouter hiring a 0-to-1 Trust & Safety Lead (sanctions, fraud, enforcement). — [posting](https://www.tealhq.com/job/trust-and-safety-lead_7ea1af5540ef007584ea041046024d1fc5685)
- Freight vendors describe agents handling routine calls while humans take negotiation and relationship work. — [FreightWaves](https://www.freightwaves.com/news/ai-virtual-agents-making-the-call)

### Inferences
- Weak evidence overall; do not present as a trend. Plausible first human roles for this marketplace are supply-side relationship owner, a field/ops person for site visits and safety questions, and trust/vetting of deployment companies, but this is inference.

### Gaps
- No source confirming head-of-supply, founding sales or community hires at AI-native marketplaces in 2026; no founder interviews with headcount found.
