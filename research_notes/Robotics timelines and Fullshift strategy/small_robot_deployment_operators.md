# Small robot deployment companies and individual owner-operators, and what a central marketplace means for them

Researched 2026-12-15. Web sources were searched and, where noted, opened on that date. Many 2026 robotics sources are secondary blogs or aggregators of uneven quality; each such case is flagged. "Actual" = reported figure; "target/projection" = forward-looking; "own arithmetic" = calculated here.

## Q0. What the repository already says (Step 1, repository only)

### Takeaway
The owner already discussed this exact idea on 2026-12-08: `docs/strategy/later-if-robots-get-easy-to-deploy.md` says "thousands of small teams: likely", "passive income: no", and that the money goes to whoever holds the jobs, the sites and the record of who delivers. No current rule bars small teams or individuals from applying, but the approval rules in practice require a company work email at a company website that shows it deploys robots, and personal email providers never qualify for auto-approval.

### Cited Findings
- Status of the document: "this is a set of ideas for a possible future ... It is not a plan, a decision, a rule or a task" — docs/strategy/later-if-robots-get-easy-to-deploy.md:5-10.
- Listed sign to reread it: "Many small teams and individuals, not only funded companies, apply to be approved." — same file :36-37. Other signs: day/week rental (:32-33), setup in hours (:29-31), Tesla letting private cars earn in its network (:40-41).
- Working assumption: "Robots cost about as much as a car, so small teams and individuals can own them." — :102-105.
- "Many small deployment teams is plausible. Passive income is not: a cybercab owner is passive only because a network does the active work, and nothing does that work for a robot at a site." — :109-111.
- "Thousands of small teams: likely. Today a deployment company's edge is engineering. If an agent does the setup in minutes, that barrier falls for everyone." — :113-115. Hardware cited: Unitree G1 from $13,500, R1 from $4,900, UR5e about $30,000-48,000 at dealers (:117-121).
- Precedent table already in the file: trucking (91-96% of US trucking companies run 10 or fewer trucks; brokers arrange over 20% of freight, up from 6% in 2000), vending (~14,800 US operators; location commissions often 10-15%), staffing agencies — :123-150.
- "Humanoid as a Service calls itself a 'robotics staffing agency', from $2,500 a month per robot on 1-3 year terms. On 6 December 2026 its site named no customer or robot at work." — :152-155.
- "Once anyone can deploy, prices fall toward cost. Owning the robot alone then earns about what lending the money would. The money goes to whoever controls the scarce input: the jobs, the sites, and the record of who delivers." — :157-160.
- Small-team economics already sketched: Tutor Intelligence $14-18/robot-hour with 80-hour monthly minimum = $1,120-1,440/month; robot $13,500-36,000 over three years = $375-1,000/month; "That leaves little room for weeks of selling and a visit to each small site." — :178-183. Repairs: "Robots spread across a city make a repair business, not passive income, and teams with many robots close together win." — :188-191.
- "A site that can't tell good teams from bad will either buy from a big name or do nothing." — :213-216.
- Options already listed for a world of many small teams: outcome track record per company (option 5, :343-360), trust labels on small teams' cards — insurance certificate, safety standard, repair response, travel distance — "A new team with none of these can still apply; its card just says so." (option 6, :362-372), match on distance and dates and route-style clustering (option 7, :374-383), help fill a robot's hours across jobs/sites (option 8, :385-391), concentrate in metros (option 9, :393-398), agent access via API/MCP (option 2, :298-306). "Three to pick first": packet as send-the-robot decision, outcome track record, agent access (:425-432).
- Keep: free for both sides, no person between job and introduction, site private until it presses, no money through Blueprint, no robot software; "A network of repair partners is worth looking at later." — :413-423.
- Business model hint: "the money tends to go to whoever holds the jobs and the record of who delivers, as with freight brokers. A deployment that reached 'doing the job' may be a better thing to count than an introduction" — :434-438.
- Who may apply: the reference list says it "is not a rule about who may post a job, apply or be approved; that is in `AGENTS.md`, 'The deployment company', and is unchanged." — docs/reference/ai-robot-deployment-companies.md:22-24. NOTE: the current AGENTS.md contains no section titled "The deployment company" (searched); it says only that the focus on AI robots "is not a rule about who may post a job or apply" (AGENTS.md, "Working with the owner"). The cross-reference looks stale.
- Approval rule (2026-11-23): "a new deployment company is approved at once when its work email is at its website's domain and that website shows it deploys robots ... The owner decides, with one press, every application the rule does not settle" — docs/decisions/owner-decisions.md:1531-1538.
- Reference-list auto-approval: "personal email providers never qualify" — docs/decisions/owner-decisions.md:1039-1045. "Company approval, faster not looser ... a declined company may apply again." — :1330-1335.
- Who pays is undecided. The guide as it stood up to 2026-12-01 said "The deployment company is the customer. Deployment companies will pay; how is not decided" (docs/decisions/owner-decisions.md:1373-1375); the owner withdrew that on 2026-12-05: free for both sides, business model later (docs/decisions/owner-decisions.md:1271-1283).
- Agent applying is a listed later option: "applying by agent, posting by agent, agent keys, an MCP connector" — docs/decisions/owner-decisions.md:738-740, :963.
- No hits in docs/decisions/owner-decisions.md, docs/reference/ai-robot-deployment-companies.md or AGENTS.md for "individual", "solo", "owner-operator", "franchise" or "long tail" in the sense of deployers (searched 2026-12-15). Other docs/strategy content is only docs/strategy/friction-review-2026-12 (no hits).

### Inferences
- The new question (marketplace mainly for small deployers, not makers) is a sharpening of what the 2026-12-08 file already argued, not a new direction.
- An individual with a personal email and no website showing deployments would today go to the owner's one-press manual decision, not auto-approval. That is the practical gate for one-person operators.

### Gaps
- No owner decision states whether a sole trader without a company website should be approved.

## Q1. Is the long tail of small operators starting in robotics (as of December 2026)?

### Takeaway
Yes in China, for entertainment/event humanoids and robot dogs: a large, fragmented rental market of individuals and small firms exists, and prices crashed 70%+ in a year as supply flooded in. In the US, there is no visible population of independent operators of AI robots doing productive work; what exists is funded RaaS companies, small cobot "robot staffing" outfits, and maker-run rental platforms (AgiBot, AIxCrypto RoboShare) that recruit local partners.

### Cited Findings
**China rental market (the furthest-along long tail)**
- Humanoid daily rental rates fell more than 70% in about a year; a year earlier Unitree G1 rented for ¥8,000-15,000/day (peak above ¥20,000); now U2 about ¥3,000/day and G1 about ¥2,000/day; some Xianyu (secondhand platform) sellers rent at ¥200-300/day; robot dogs as low as ¥100/day. Companies involved in robot rental rose 55.7% in a year (no absolute count). iiMedia projects the market exceeds ¥10 billion by end-2026, about 10x the ~¥1 billion of 2025 (projection) — [Seoul Economic Daily, 2026-10-21](https://en.sedaily.com/international/2026/10/21/china-humanoid-robot-rental-rates-plunge-over-70-percent-in)
- Sellers include individual and business sellers on Xianyu; platforms include Qingtianzu (AgiBot-backed open rental platform) and JD.com; uses are tourist sites, corporate events and university projects (i.e. mostly entertainment, not productive work) — same source.
- STAR Market Daily (2026-10-09): rates fell from five-figure yuan in early 2025 to ¥2,000-3,000 in early 2026; some Unitree Xianyu listings from ¥289/day (advertised start, inclusions unclear); JD.com rentals from ¥1,796/day including an engineer (Economic Observer, March 2026); Qingtianzu's ¥999 offer described by its strategy chief as a demand test, not profit-making. Historical platform data: ~10 bookings per robot per month at ~¥2,500 per booking (not current). Chimelong Hengqin theme park: 300+ robots; AgiBot says ~3 robots per human operator now, target 10, ideal 20 — [Humanoids Daily, Oct 2026](https://www.humanoidsdaily.com/news/china-humanoid-robot-rental-prices-service-costs)
- Search summaries (not opened) also report "more than 153,000 rental businesses" in China in one 2026 source and that "many robots sit idle"; unverified — [CNN, 2026-06-30](https://edition.cnn.com/2026/06/30/tech/china-humanoid-robot-ai-rental-intl-hnk-dst) (blocked, HTTP 451); [Notebookcheck](https://www.notebookcheck.net/Humanoid-robot-rental-prices-crater-as-dedicated-exchanges-appear.1421009.0.html) (not opened).

**Maker-run rental platforms going abroad**
- AgiBot launched a global online store and rental program at MWC 2026: one-day minimum, from €899, ~17 markets including North America; BGR says request-to-on-site can be two working days; US platform was due later in March 2026 (launch not confirmed) — [AgiBot release](https://agibot.com/article/231/detail/44.html); [BGR](https://bgr.com/2115577/agibot-robot-rental-program-price-release-date/). Only a Chinese-language report says AgiBot works with local partners for delivery through operations and maintenance — [iFeng](https://tech.ifeng.com/c/8rC8YoVy6AQ).

**US: owner marketplaces and small rental/staffing outfits**
- AIxCrypto (Nasdaq: AIXC) launched RoboShare, "on-demand robot sharing and matchmaking marketplace connecting robot owners with enterprises", publicly 2026-06-22; owners list robots and earn use fees; "City Partner" local operators deploy and fulfil orders; first paid order 2026-08-15 (six robots, three product types, an event in Malibu); company used ~$7.9M operating cash in H1 2026. All company-reported — [Robotics & Automation News, 2026-07-07](https://roboticsandautomationnews.com/2026/07/07/aixcrypto-launches-roboshare-robot-rental-platform-and-autonomous-asset-network/103123/); [AIxCrypto Q2 2026 results](https://www.prnewswire.com/news-releases/aixcrypto-holdings-reports-second-quarter-2026-results-302846387.html)
- Small cobot rental / "robotic staffing" offers exist: Lend-An-Arm "RoboticStaffing" bills hourly, 15% down, one-year lease — [Lend-An-Arm](https://www.lendanarm.com/roboticstaffing); Service Robot Co. monthly cobot rentals with deployment, training and backup units — [Service Robot Co.](https://servicerobotco.com/robots/cobot); Rapid Robotics machine-tending kit $2,100/month, 3-month minimum; Formic $8-24/hour — [cobotfinder](https://www.cobotfinder.com/guides/robotics-as-a-service-companies) (directory, not opened). These are mostly traditional or lightly-AI cobot cells (contrast, not the subject).
- Funded "deployment" companies, not the long tail, absorb capital: Mind Robotics raised $400M (2026-05-13, Kleiner Perkins lead, $3.4B valuation), with funds going to "deployment infrastructure (fleet, field service, integrator partnerships)"; target fabricators and job shops under $10M revenue — [ManufacturingMag, 2026-05-14](https://www.manufacturingmag.com/article/mind-robotics-400m-cobot-lease-smb-job-shop-battleground) (editorial byline, trade site).

### Inferences
- The China rental story is the best natural experiment: when cheap hardware meets easy setup, individuals do pile in, and then prices fall toward cost within ~12 months, idle capacity appears, and service quality/insurance become the differentiators. This matches the repo's "prices fall toward cost" thesis.
- Crucially, the China long tail grew around a task (shows/events) that needs no site-specific engineering. Productive work (picking, packing, machine tending) has not yet produced a comparable long tail anywhere found.
- Maker-run rental platforms (AgiBot, RoboShare) are themselves trying to be the "central place" for small operators. They are potential competitors to, or suppliers into, a neutral job marketplace.

### Gaps
- No count of US individuals or micro-firms deploying AI-policy robots for paid productive work was found.
- No reliable China idle-rate figure (CNN blocked).
- Universal Robots' total partner/integrator count and Standard Bots' reseller terms were not found (searches returned only old regional announcements and end-customer prices).

## Q2. Can a small operator get the pieces (hardware, AI, insurance, service)?

### Takeaway
Hardware: yes, at car-like prices. AI: partly — older generalist models are open (π0/π0.5, GR00T N1.7, SmolVLA/LeRobot), but the newest frontier models (π0.6/π0.7, Gemini Robotics 2 VLA, Skild, Figure Helix) are behind partner/OEM gates or a waitlisted API. Insurance: available but contract-driven, and 2026 generative-AI exclusions in standard general liability are a real hazard for small operators. Service: no shared repair network found.

### Cited Findings
**Hardware**
- Standard Bots RO1 widely cited at $37,000 base; third-party listings give Spark/Core/Thor at roughly $29,500/$39,500/$49,500 (another page $29,900/$39,900/$49,900); RaaS leasing offered; installation via the company and certified partners — [The Conveyor](https://www.theconveyor.co/p/standard-bots-series-c-200m-robot-arm); [whataidoineed](https://whataidoineed.com/tool/standard-bots) (secondary; figures approximate).
- Public cobot lease floor about $5/hour; Standard Bots RO1 from about $5/hr, monthly plans typically $1,000-3,000; Universal Robots offers leasing — [ManufacturingMag, 2026-05-14](https://www.manufacturingmag.com/article/mind-robotics-400m-cobot-lease-smb-job-shop-battleground)
- Hobby/entry arm: Hugging Face SO-101 from ~$100 parts; assembled ~$299 at Seeed; $100-500 depending on supplier — [TechCrunch, 2025-04-28](https://techcrunch.com/2025/04/28/hugging-face-releases-a-3d-printed-robotic-arm-starting-at-100); [Seeed](https://www.seeedstudio.com/SO-101-Assembled-Kit-Pro-p-6691.html). Not a production arm.
- Unitree G1 from $13,500, R1 from $4,900 (research/education) — repo file :117-120 (Unitree pages, read 2026-12-08).

**AI models a third party can use**
- openpi repository (Physical Intelligence): π0, π0-FAST, π0.5 base checkpoints for fine-tuning plus DROID/ALOHA/LIBERO fine-tunes; repository licence Apache-2.0 plus a separate LICENSE_GEMMA.txt; no explicit weights licence or commercial-use statement on the page; examples for ALOHA, DROID (Franka) and UR5; latest update entry September 2025 — [GitHub openpi, opened 2026-12-15](https://github.com/Physical-Intelligence/openpi)
- Pi API beta opened 2026-10-13 (upload data, company-managed fine-tuning, hosted gateway; by invitation/sign-up; some partners reported connectivity problems); π0.6/π0.7 no public weights — [HumanoidRobots.com, pub. 2026-10-01, upd. 2026-12-02](https://humanoidrobots.com/blog/comparing-helix-gr00t-rt-2-pi-zero-robot-models) (secondary).
- NVIDIA GR00T N1.7: code and weights public, "open, commercially licensed", early access 2026-04-17, listed as generally available; GR00T 2 code due December, no weights date — same source. Licence caveats (NVIDIA Open Model License terminates if safety guardrails are disabled; licensee indemnifies NVIDIA; one report of stale non-commercial LICENSE text) are from search summaries of secondary sources — [embodiedwire](https://embodiedwire.com/robot-foundation-models-compared) (not opened).
- Gemini Robotics 2: ER 2 reasoning model in Google AI Studio/Gemini API (released 2026-07-30); the VLA/On-Device action models limited to early-access partners/trusted testers; Gemini Robotics 2.5 (2026-11-10) partner rollout only — [HumanoidRobots.com](https://humanoidrobots.com/blog/comparing-helix-gr00t-rt-2-pi-zero-robot-models)
- Figure Helix: no public route; runs on Figure robots only — same source.
- Runway Praxis-1: code and weights downloadable, Apache 2.0, tested on Franka — same source.
- Skild AI: pricing not public; reports conflict (per-robot monthly with data upload back to Skild; or 60-70% of value created; or custom enterprise); go-to-market described as licensing to OEMs and integrators; company says $100M run rate and 60+ customers — [Dealroom news](https://app.dealroom.co/news/feed/skild-ai-valued-at-14b-is-building-chatgpt-for-robots-and-has-topped-100m-in-run-rate); [Earnings TLDR](https://earningstldr.substack.com/p/skild-ai-wants-to-be-the-brain-inside) (secondary).
- OpenAI: a search for an OpenAI robotics model release with developer/hardware access returned nothing relevant (2026-12-15). The repo file cites GPT-6.2 Astra in Codex driving robots on Robocurve (docs/strategy/later-if-robots-get-easy-to-deploy.md:57-60), i.e. general coding agents, which any operator can buy by API.

**Insurance and liability**
- No law requires robotics liability insurance except auto and workers' comp; the requirement comes through customer contracts (certificate requests) — [Coverwatch](https://coverwatch.com/blog/guides/robotics-ai-startup-product-liability-tech-eo) (search summary).
- Standard-form generative-AI exclusions for general liability took effect January 2026 and can carve out AI-attributable bodily injury/property damage, pushing cover to product liability or dedicated robotics policies — search summary of [Koop blog](https://www.koop.ai/blog/robot-insurance) / [Brooks Brief](https://marcustbrooks.substack.com/p/insuring-the-machine) (not opened; verify).
- Koop (insurer) reports aggregate robotics liability limits it deployed rose from $80M (2022) to $572M (2025) and a 69% drop in robot liability cost since it began underwriting (self-reported) — [Koop, "In Bots We Trust 2026"](https://www.koop.ai/news/robots-are-earning-the-worlds-trust-and-koop-has-the-data-to-prove-it) (search summary).
- Example limits for a humanoid deployment: GL $1M per occurrence / $2M aggregate (broker illustration) — [Risklytics](https://www.risklytics.com/guides/humanoid-robot-insurance/) (search summary).

**Service**
- Benchmark a site will compare: Formic 99.3% uptime over 12 months — repo file :188-191. AgiBot reportedly pairs local partners for maintenance abroad (iFeng, above). No independent multi-brand robot repair network serving small operators was found.

### Inferences
- The open-model tier is roughly one generation behind the frontier. If "general" robot software arrives through closed APIs or OEM licences (Pi API, Gemini Robotics partners, Skild), small operators depend on the model maker's willingness to sell to them; if it arrives through general coding agents (the Robocurve/Codex route in the repo file), it is open to anyone with an API key.
- Insurance is the most likely hard gate for a one-person operator entering someone else's workplace, especially with the 2026 AI exclusions. A marketplace that standardises the certificate and the contract terms addresses a real gap.

### Gaps
- Primary licence text for GR00T N1.7 weights and SmolVLA not opened.
- No named US insurer program for small robot operators found.
- Generalist AI access terms not found. Pi API pricing not found.
- Lead times and minimum orders for arms not found.

## Q3. Will robot makers and model makers sell to small operators or keep deployment?

### Takeaway
Mixed: US humanoid makers are direct/enterprise and lease-first (Tesla Optimus not sold externally until late 2027 at the earliest, and likely leased); model makers sell to OEMs and integrators; Chinese makers (Unitree, AgiBot) sell through retail, rental platforms and local partners and are the natural hardware source for a long tail. Arm makers (Universal Robots) have always used dealers and integrators.

### Cited Findings
- Tesla: on the Q3 2026 call (Oct 2026) Musk said external Optimus deliveries will not begin until end-2027; The Information reported Tesla plans to lease, not sell, to a short list of companies first; first customers industrial — [livemediapost](https://livemediapost.com/article/tesla-delays-optimus-external-sales-to-late-2027-citing-hand-and-ai-hurdles/); [teslanewswire tracker](https://teslanewswire.com/optimus-tracker) (secondary; date of call reported as Oct 21 or 24).
- Humanoid makers (Figure, Agility, Apptronik, 1X): only low-quality secondary sources describe channels — enterprise-first, integrators and RaaS; dealers/retail mostly by Chinese makers (UBTech, Xiaomi) — [thehumanoidrace.com](https://thehumanoidrace.com/news/two-personas-one-body-how-humanoid-makers-tailor-messaging-channels-and-pricing--mt145jy1) (possibly AI-generated; not relied on).
- Skild: licenses to OEMs and integrators rather than end customers (secondary, above).
- Mind Robotics budgets "integrator partnerships"; trade article flags channel conflict with integrators such as JR Automation and Genesis Systems — [ManufacturingMag](https://www.manufacturingmag.com/article/mind-robotics-400m-cobot-lease-smb-job-shop-battleground)
- Universal Robots builds its sales reach through certified system integrators and distributors, including small and mid-sized firms, announced in regional batches — [Universal Robots (DE)](https://www.universal-robots.com/de/nachrichten-und-medien/news-center/drei-neue-unternehmen-erhalten-siegel-certified-system-integrator/)
- AgiBot sells/rents direct online in ~17 markets with local partners (above); RoboShare recruits "City Partner" local operators (above).

### Inferences
- Precedent from other capital equipment (cars, farm equipment, UR cobots): once a product is standard, makers stop deploying themselves and use local dealers/installers to reach small customers. Humanoid makers are not at that stage. Arm makers and Chinese makers already are.
- The most likely suppliers to a US long tail in 2027 are Chinese hardware plus open or API models plus coding agents; not Tesla or Figure.

### Gaps
- No primary statements from Figure, 1X, Agility, Apptronik, Tutor Intelligence, Physical Intelligence, Generalist or Dyna on dealer or small-partner programs were found in this pass.
- Comparison detail for farm-equipment dealers, HVAC/solar installers, Coca-Cola bottlers, MSPs was not researched with sources (out of budget).

## Q4. Precedents: owner-operators and the central places that serve them

### Takeaway
Small owner-operators persist in large numbers where entry is cheap and a central place supplies demand (trucking, Turo, Xometry, Amazon DSPs). But the central place usually captures pricing power, and when one buyer controls demand (Amazon DSPs) operators become replaceable "pawns". Neutral multi-sided places (load boards, Xometry) leave operators more independent than captive single-buyer programs.

### Cited Findings
**Trucking**
- ~385,000 active motor carriers; carriers with fewer than five tractors operate 23% of tractors; five largest fleets hold 4% of tractors; new carrier certificates rose to ~70,000/year in the pandemic; owner-operator average net income about $70,000/year (ATRI); paid-off owner-operators can run below $0.80/mile; DAT spot rate May 2025 $1.72/mile deadhead-adjusted; "barriers to entry and exit ... are low"; active brokerages up 79% Dec 2016-Dec 2022, still 44% above 2016; load boards such as Uber Freight enable instant booking — [Oliver Wyman, 2025-09-21](https://www.oliverwyman.com/our-expertise/insights/2025/sep/future-us-trucking-why-owner-operators-are-key.html)
- OOIDA 2022 survey: respondents booked loads via load boards (43%) and brokers (36%); only 30% via shipper contracts — [FleetOwner / OOIDA](https://www.ooida.com/wp-content/uploads/2022/05/2022-Owner-Operator-Survey.pdf) (search summary). OOIDA noted owner-operators thought Uber Freight and Convoy were load boards when they were signing broker-carrier agreements — [FreightWaves](https://www.freightwaves.com/news/ooida-survey-points-2-ways-on-independent-truckers-digital-brokerage-use) (search summary).

**Amazon Delivery Service Partners (captive single buyer)**
- 4,400+ DSP firms; Amazon has invested $16.7B; startup cost from ~$10,000 (Amazon brochure); Amazon says ~80% of 648 contractors earned ≥$100,000 profit; Bloomberg interviewed 23 DSPs, 5 had quit; one owner's vehicle insurance rose fivefold to ~$500,000/yr; van repairs up to $20,000 per vehicle; one-year contracts give Amazon veto over business sales; owner quote: Amazon "wants a bunch of pawns and they keep a bunch of extra pawns on the bench"; Amazon says fewer than 10% have quit — [Insurance Journal / Bloomberg, 2025-10-20](https://www.insurancejournal.com/news/southcentral/2025/10/20/844455.htm); [Amazon DSP brochure](https://m.media-amazon.com/images/G/01/DSP2022/assets/desktop/DSP_Brochure_English_V8-v4.pdf)

**Turo (peer-to-peer equipment rental)**
- 340,000+ active vehicles (last 12 months from Nov 2025); $6.6B cumulative host earnings to 2025-10-31; average US host earnings $10,489 per car per year (2025 monthly average ×12, before ownership costs) — [Turo owners page](https://turo.com/owners); [Turo list your car](https://turo.com/list). ~140,000 active hosts (third-party estimate) — [Sacra](https://sacra.com/c/turo).

**Xometry (manufacturing marketplace for small shops)**
- 4,996 active suppliers at 2025-12-31 (+17% YoY); 81,821 active buyers (+20%); 2025 marketplace revenue $629.6M; marketplace gross margin ~35% (35.3% in Q4) — a proxy for take rate, up from ~25% four years earlier — [Xometry FY2025 results, 2026-02-24](https://finviz.com/news/319957/xometry-reports-record-fourth-quarter-and-strong-full-year-2025-results); [Yahoo earnings summary](https://finance.yahoo.com/news/xometry-inc-q4-2025-earnings-213306491.html). Xometry sets the price to the buyer and pays the shop, keeping the spread.

**Home services (lead-gen to small pros)**
- Angi: average monthly active professionals fell 19% to 122,000 in 2025; new pro acquisition down 36% to 90,000; monthly pro churn ~5.9-6.0%; pros pay per lead priced by expected value or by subscription — [Angi Q3 2025 shareholder letter](https://ir.angi.com/static-files/af4b2655-6627-482c-9f63-2e8a0fe5d5b0); [Panabee summary](https://www.panabee.com/news/angi-earnings-2025-annual) (secondary).

**Drones**
- Zeitview (ex-DroneBase) calls its pilot network the largest in the US but publishes no count; 400,000+ licensed US commercial drone pilots (Flying, c.2020) — [Flying](https://www.flyingmag.com/drone-pilot-networks) (search summary).

**Vending** (repo): ~14,800 US operators; location commissions often 10-15% — docs/strategy/later-if-robots-get-easy-to-deploy.md:123-149.

### Inferences
- Pattern: the central place succeeds first by supplying demand (loads, renters, part orders, leads), then layers on pricing, payment, insurance (Turo bundles protection plans; Amazon sets insurance standards) and reputation. Take rates rise once operators depend on it (Xometry ~25% → ~35%; Angi lead pricing).
- Neutral, many-buyer places (load boards, Xometry) keep operators independent; single-buyer programs (Amazon DSP) turn them into replaceable contractors. A free introduction marketplace sits at the neutral end.
- Lead-gen models where operators pay for uncertain leads produce high churn (Angi ~6%/month). Charging small robot operators per introduction risks the same.

### Gaps
- Vast.ai host counts, EnergySage installer counts and fees, crypto hosting, ATM/laundromat routes, FedEx Ground contractor counts, DroneUp, Craftcloud/Hubs: not researched with sources in this pass.
- No figure for the share of US freight hauled by one-truck carriers via load boards.

## Q5. Economics for one operator

### Takeaway
On own arithmetic, one person cannot live on one or two robots at minimum-commitment utilisation; at two-shift utilisation, roughly 3-6 robots across a few nearby sites could clear a trucker-like net income, but only if setup and selling costs collapse and repair is handled. Route density matters as in vending.

### Cited Findings (inputs)
- RaaS rates $14-18/robot-hour with 80-hour monthly minimum (Tutor Intelligence) — repo :178-181; public cobot lease floor ~$5/hour — [ManufacturingMag](https://www.manufacturingmag.com/article/mind-robotics-400m-cobot-lease-smb-job-shop-battleground); hourly cobot rates $8-24 (Formic) — [cobotfinder](https://www.cobotfinder.com/guides/robotics-as-a-service-companies).
- Arm $29,500-49,500 (Standard Bots range) — above. Owner-operator trucker net ~$70,000 — [Oliver Wyman](https://www.oliverwyman.com/our-expertise/insights/2025/sep/future-us-trucking-why-owner-operators-are-key.html). Turo ~$10,489 gross per car per year — [Turo](https://turo.com/list). China historical ~10 bookings × ¥2,500 per robot per month — [Humanoids Daily](https://www.humanoidsdaily.com/news/china-humanoid-robot-rental-prices-service-costs).

### Inferences (own arithmetic, estimates)
- Cost per robot: assume ~$50,000 all-in for an arm plus gripper, cameras, stand and compute (assumption, not sourced) over 36 months = ~$1,390/month, plus insurance, model/API fees, spares (unsourced; say $300-600/month) → ~$1,700-2,000/month.
- At the 80-hour minimum and $15/hour: $1,200/month revenue → loss of ~$500-800/month per robot. Minimum-commitment utilisation does not pay at these hardware prices.
- At one full shift (≈ 8h × 22 days = 176h) × $15 = $2,640/month → ~$650-950 margin per robot; ~6-9 robots to net $70,000/year, before travel and selling time.
- At two shifts (352h) × $15 = $5,280/month → ~$3,300-3,600 margin; ~2 robots reach $70,000/year, ~3-4 with a margin for idle months and repairs.
- With a $13,500 humanoid or a cheaper Chinese arm at ~$15,000 all-in (assumption), cost falls to ~$700/month and one-shift robots clear ~$1,900/month each.
- Compared: Turo ~$875/month gross per car; China event rental historical ~¥25,000 (~$3,500) gross per robot-month, since collapsed 70%+. Hours of paid work per robot, not hourly rate, decides the business — which is why job density near the operator and multi-task jobs at one site matter most.

### Gaps
- No actual P&L of a small AI-robot operator found.

## Q6. What small operators lack, which a marketplace can fill, risks and early signs

### Takeaway
Small operators most lack nearby demand with enough hours, job descriptions they can price without a visit, a delivery record that makes sites trust an unknown, and insurance/contract paperwork. Successful central places started with demand and standard job definitions, then added trust and money services. The risk is building for a long tail that may instead be captured by maker-run rental platforms or by funded RaaS fleets.

### Cited Findings
- Trust gap: "A site that can't tell good teams from bad will either buy from a big name or do nothing." — repo :213-216.
- Demand-first precedents: 43% of surveyed owner-operators booked via load boards — [OOIDA 2022](https://www.ooida.com/wp-content/uploads/2022/05/2022-Owner-Operator-Survey.pdf); Xometry grew suppliers 17% and buyers 20% in 2025 — [Xometry](https://finviz.com/news/319957/xometry-reports-record-fourth-quarter-and-strong-full-year-2025-results).
- Insurance is contract-driven and AI exclusions arrived January 2026 (above). Amazon DSP insurance costs rose up to fivefold (above).
- Price collapse when supply floods in: China rental rates down 70%+ in a year — [Seoul Economic Daily](https://en.sedaily.com/international/2026/10/21/china-humanoid-robot-rental-rates-plunge-over-70-percent-in). Commentators expect liability insurance and service standards, not low prices, to decide winners (search summary of rental-market coverage; not opened).
- Competitors for the "central place" role exist: AgiBot's rental platform (direct, one-day minimum, 17 markets), RoboShare's owner marketplace with City Partners, JD.com and Xianyu in China (above).

### Inferences
- Gaps a free introduction marketplace can fill without touching money or robot software: (1) nearby demand, filtered by distance; (2) jobs written to be priced without a visit (hours/month, success rule, site readiness); (3) an outcome record per operator; (4) standard first-week terms; (5) trust labels for insurance certificate and safety standard; (6) bundling small sites' hours. Gaps it should not fill directly (per repo's keep-list): financing, payments, repairs — candidates for partners.
- Early signs to watch: applications from sole traders or personal-email operators; any US maker launching a dealer/partner or "operator" program for AI-robot arms or humanoids (AgiBot US rental, Unitree dealers); open-weight release of a frontier-grade policy (π0.6/0.7-class, GR00T 2 weights); insurers launching small-fleet robot programs; RoboShare order volume in its filings; US day-rental prices for productive (not event) robots; Tesla letting private owners earn in its network (repo :40-41).
- Risks: the long tail may stay entertainment-only (China); makers may keep frontier models OEM-only; funded RaaS fleets with field service (Mind Robotics, Formic) may out-compete individuals on uptime; prices fall to cost so small operators churn; a marketplace that charges operators per lead may see Angi-like churn.

### Gaps
- No survey of what small robot operators themselves say they need.
- Founder/marketplace literature on cold-starting small-supplier marketplaces not gathered in this pass.
