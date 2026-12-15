# Robot hardware supply, production capacity and cost (as of 2026-12-15), and what happens if software becomes general while hardware stays scarce

Research date: 2026-12-15. All 2026 figures come from searches run on that date. Each figure is labelled **actual**, **target** (a company's goal), **forecast** (an analyst's projection) or **estimate** (a third party's count of something that happened). Many 2026 humanoid figures come only from trackers and secondary blogs; where that is so it is said. Search queries did not name the reader's company.

---

## 1. Arms: annual installations, installed base, makers, what AI-robot companies use

### Takeaway
About 603,000 industrial robots were installed worldwide in 2025 (actual), only 38,428 of them in the US. The world has about 5.08 million in service. China installed 59% of them, and Chinese brands now make more than half of China's installs and about 55% of the world's collaborative arms. The US market is small: roughly 11,000 robots ordered a quarter in North America, about 1,800 of them collaborative arms.

### Cited Findings
- **Global installations 2025: 603,307 units, +11% (actual).** The previous record was 552,946 (2022). Market value of installed robots was US$18.6bn in 2025 — [IFR World Robotics 2026 Executive Summary, Industrial Robots, released 2026-09-24](https://ifr.org/img/worldrobotics/Executive_Summary_WR_2026_-_Industrial_Robots.pdf); [IFR press release, 2026-09-24](https://ifr.org/ifr-press-releases/five-million-robots-now-operate-in-factories-globally)
- **Operational stock: 5,079,078 units at end-2025, +9% (actual).** IFR expects it to exceed 6 million in 2028 (forecast) — [IFR Executive Summary WR 2026](https://ifr.org/img/worldrobotics/Executive_Summary_WR_2026_-_Industrial_Robots.pdf)
- **IFR forecast:** 655,000 installs in 2026 (+9%), 806,000 in 2029, about 7% a year from 2026 to 2029 (forecast) — same source.
- **China: 354,226 installs in 2025, +20% (actual).** "Since 2024, more than half of the Chinese installations are from Chinese brands", up from about 30% in 2019–2021 — same source.
- **Americas: 57,044 installs (+14%). US: 38,428 installs (+12%), 67% of the Americas (actual).** The US passed Japan (36,219, −19%) to become the #2 market — same source; Japan figure from [Design Engineering coverage, 2026-09](https://www.design-engineering.com/ifr-releases-world-robotics-2026-report-1004049481/)
- **By industry, 2025:** electronics 142,235; automotive 138,429; metal and machinery 108,571 (actual) — [IFR Executive Summary WR 2026](https://ifr.org/img/worldrobotics/Executive_Summary_WR_2026_-_Industrial_Robots.pdf)
- **IFR on AI robots:** "General-purpose Physical AI systems and learning from simulation and experience, are not yet industry-grade." "Most humanoids remain prototypes or pilot-stage technologies" — same source (2026-09-24).
- **North American orders, Q3 2026: 10,989 robots worth $723.5M, +24.8% in units (actual).** First nine months of 2026: 28,984 robots, +9.6%. Collaborative arm orders: 1,831 units in Q3 (+56% YoY), 16.7% of units. Food and consumer goods orders fell 23.7% — [A3 via Business Wire, 2026-10-28](https://www.businesswire.com/news/home/20261028129309/en/North-American-Robot-Orders-Increase-24.8-in-Third-Quarter-of-2026); [The Robot Report](https://www.therobotreport.com/north-american-robot-orders-climb-24-8-q3-2026-says-a3/)
- **Collaborative arms worldwide:** about 57,000 shipped in 2025 (+14.5%). China's share of shipments 54.7% (28.9% in 2018), forecast 61.4% by 2030. Market about $1.2bn in 2025 (estimate). Interact forecasts 17.3% a year growth 2025–2030 (forecast) — [Interact Analysis, via search summary; page body did not load](https://interactanalysis.com/strong-growth-forecast-collaborative-robot-shipments/); headline echoed by [The SCXchange](https://www.thescxchange.com/editorial/featured/cobot-shipments-to-rise-more-than-17-by-2030-china-maintains-market-dominance). Unverified against the full Interact text.
- **Chinese collaborative arm makers:** Dobot, AUBO, JAKA, Elite and Fairino together are said to make "well over half" of global unit shipments (estimate) — [Future Markets](https://www.futuremarketsinc.com/the-global-market-for-collaborative-robots-cobots-2027-2037/). Universal Robots is said to still lead global brand share at about 15% (estimate, low-quality source) — [EVS ranking](https://www.evsint.com/top-collaborative-robot-brands/)
- **China industrial robot output 2025: about 773,000 units, +28%** (National Bureau of Statistics, as cited by a secondary outlet; this counts production, not installs, and is higher than IFR's China install count) — [CNBizInsight](https://cnbizinsight.com/industrial-robots-and-smart-manufacturing-the-backbone-of-chinas-factory-of-the-future/). Estun about 10.5% of China's market in H1 2025; Inovance shipped more than 20,000 industrial robots in 2025; Fanuc's China share fell to about 9% in Q1 2026 (estimates, secondary sources) — [robots-maker.com](https://robots-maker.com/how-estun-beat-fanuc-in-q1-2025-a-market-share-breakdown/); [Robot Belt](https://robotbelt.com/fanuc-lost-two-thirds-of-its-china-share-so-it-bought-a-brai-11/)
- **Arms used by AI-robot and robot-learning teams (list prices, aggregator data):** i2RT YAM $2,999 / Pro $3,499 / Ultra $4,299 — [i2RT product page](https://i2rt.com/products/yam-6-dof-arm); ARX X5 / R5 about $8,300; Trossen WidowX $2,500–$4,996; Franka Research 3 about $30,000–$50,000; UR5e (renamed UR7e) from about $35,000, used units about $24,000 — [Robotics Center arm comparison](https://www.roboticscenter.ai/compare/robot-arms); [Robot Price Index](https://www.roboticscenter.ai/reports/robot-price-index). "Most large-scale foundation model datasets include significant Franka data" — [Robotics Center, Physical AI 2026](https://www.roboticscenter.ai/blog/physical-ai-2026)
- **Research reliance on Chinese hardware:** UC San Diego's Henrik Christensen says 60–80% of US university humanoid research runs on Unitree or AgiBot platforms, and that Boston Dynamics' Atlas costs about 10 times more than Chinese robots. NVIDIA's standard research robot (June 2026) uses a Unitree body and Sharpa hands — [Seoul Economic Daily, 2026-12-14](https://en.sedaily.com/world/2026/12/14/china-has-100-robot-schools-and-us-firms-are-nervous)

### Inferences
- The US installs about 38,000 industrial robots a year and orders about 7,000 collaborative arms a year (4 × ~1,800). Even doubling that is small next to millions of manual jobs (section 6). The arm itself is not scarce worldwide (China makes about 770,000 robots a year and has spare reducer capacity, section 4). For a US buyer the limits are integration, trade rules, and arms that are good enough and cheap enough for learned control.
- AI-robot companies mostly use cheap research-grade arms ($3,000–$9,000, often Chinese-made or Chinese-sourced) or standard collaborative arms (UR, Franka). Fanuc, ABB, Yaskawa and KUKA ship hundreds of thousands of arms a year, but they serve programmed cells. If learned control becomes general, a large existing fleet and supply of industrial arms could be retrofitted. That would ease the hardware limit for arm work much faster than for humanoids.

### Gaps
- No primary production-capacity figures were found for Fanuc, ABB, Yaskawa, KUKA, Universal Robots or Standard Bots. The often-quoted "Fanuc 11,000 a month" was not confirmed.
- The US installed base (operational stock) and the number of collaborative arms installed in the US were not in the IFR executive summary text that could be read.
- No source names which arms each deployment company in the reference list uses.

---

## 2. Humanoids and wheeled two-arm robots: 2026 shipments vs targets, 2027 targets, how reliable past targets have been

### Takeaway
About 38,000 humanoids shipped worldwide in the first nine months of 2026, and about 50,000 are forecast for the year. Chinese makers account for more than 95% of them. Most went to research, education and entertainment; Counterpoint puts manufacturing at 13% of H1 shipments and warehousing at 5%. US makers shipped hundreds. Their stated targets have been missed by roughly 10 to 100 times: Tesla aimed for 5,000–10,000 Optimus in 2025 and built a few hundred, and Agility's plant is designed for 10,000 a year but its 2025 revenue was $1.78M.

### Cited Findings
- **H1 2026 global shipments: over 22,000 units, about +300% YoY (estimate).** AgiBot about 9,700 (43%), Unitree over 7,000 (31%), Galbot over 1,100 (5%), UBTECH about 1,000 (4.4%), Leju 650 (2.9%); top five 86%. By use: entertainment, performance, data collection and research above 60%; service and guidance about 19%; manufacturing 13%; warehousing and logistics 5%. Full-year forecast over 50,000 — [Counterpoint Research, 2026-08-20](https://counterpointresearch.com/en/insights/global-humanoid-robot-shipments-soar-nearly-300-percent-yoy-in-h1-2026)
- **IDC: nearly 25,000 in H1 2026 (+432%), more than 95% from Chinese vendors (estimate)** — [Forbes, 2026-09-30](https://www.forbes.com/sites/johnkoetsier/2026/09/30/humanoid-robot-shipments-jump-432-china-has-95-market-share/)
- **Q3 2026: over 16,000, bringing the year to over 38,000 (estimate, Counterpoint as reported)** — [Chip Dispatch](https://chipdispatch.com/articles/humanoid-robot-shipments-pass-16-000-in-a-quarter). Secondary source.
- **US makers:** Figure, Agility, Boston Dynamics and Tesla together shipped about 600 in H1 2026 (estimate, one secondary source) — [TechFastForward](https://techfastforward.com/articles/humanoid-robot-shipments-break-25000-as-china-dominates). Unverified.
- **Unitree (from its IPO filing):** about 5,500 humanoids in 2025 (5,511 per Forbes; 5,215 per another source). Average price about 166,400 yuan (~$24,500), down 36.1%. 73.6% of 2025 humanoid revenue came from research and education buyers. Priced its IPO at a ~$9bn valuation, 2026-08-06 (actual) — [CNBC, 2026-08-06](https://www.cnbc.com/2026/08/06/chinese-humanoid-robot-maker-unitree-prices-ipo-at-9-billion-valuation.html); [Forbes, 2026-08-07](https://www.forbes.com/sites/ywang/2026/08/07/unitree-ipo-turns-36-year-old-founder-into-chinas-first-humanoid-robot-billionaire/); [BigGo Finance](https://finance.biggo.com/news/8a4522d4-0d8e-411d-972a-8d16a81a04e0); [PacketNebula](https://packetnebula.com/articles/unitree-ipo-9b-valuation-humanoids-to-labs/)
- **Tesla Optimus:** 2025 internal goal 5,000; Musk publicly said "roughly 10,000" in January 2025. A few hundred were built by about August 2025 (The Information, as reported). Hands and forearms were the bottleneck (target vs actual) — [Quartz](https://qz.com/tesla-optimus-delay); [heise](https://www.heise.de/en/news/Optimus-Bot-Tesla-cancels-ambitious-production-targets-10742468.html). On the Q3 2026 call (2026-10-21) Musk said most equipment for a ~1 million-a-year line is in Fremont. He expects reaching 20,000 a week to take "at least a year, maybe a little longer", with a "shallow slope and … bumpy" early ramp. Delivery to outside companies is planned around end-2027 (targets) — [Not a Tesla App recap](https://www.notateslaapp.com/news/4867/tesla-q3-2026-earnings-call-recap-everything-you-need-to-know); [Yahoo transcript](https://finance.yahoo.com/markets/stocks/articles/tesla-tsla-q3-2026-earnings-075846970.html). Tesla's written report lists Optimus capacity as "-" — [note.com commentary](https://note.com/yaman19/n/ne1bfda9dd814?hl=en)
- **Figure:** BotQ reached one Figure 03 per hour (from one per day earlier in 2026), announced 2026-04-29, with more than 350 delivered, mostly to its own fleet (company claim, reported secondarily). Long-run targets are reported as 12,000/yr or 50,000/yr; sources conflict — [Emergent](https://emergent.sh/news/figure-03-production-hits-1-robot-per-hour); [Axis Intelligence](https://axis-intelligence.com/figure-ai-statistics/)
- **Agility Robotics (S-1, filed 2026-11-10, primary):**
  - RoboFab in Salem, Oregon, is "designed to produce up to 10,000 Digits annually". No actual output is reported.
  - Net sales: $310K in FY2024, $1,782K in FY2025, $174K in H1 2026 (vs $625K in H1 2025). Cost of goods sold was $4,473K in FY2025; gross margin was negative in every period.
  - Net loss: $138.1M in FY2025, $361.9M in H1 2026. Going-concern doubt; $14.7M cash at 2026-06-30, plus $100M raised through SAFEs in July 2026.
  - Digit v4 is "deployed or committed" across nine customer facilities, with 65,000+ operating hours. Customer Acceleration Program fee about $500,000 per participant; four signed by May 2026, 30+ prospects. One customer committed to $300M of Digit 5 over several years, subject to milestones.
  - Digit 5 early access in H1 2027, with broader availability 6–9 months later (target).
  - Sources: [Agility S-1, SEC, 2026-11-10](https://www.sec.gov/Archives/edgar/data/0002074973/000121390026118025/ea0311220-s1_agility.htm) (the nine-facility and 65,000-hour figures came from a search summary of the same filing, not from the pages read)
- **1X NEO:** Hayward factory reported opened 2026-04-30, with capacity up to 10,000/yr (target). As of 2026-11-21 one guide found no confirmed delivery to a paying customer; the CEO said customer shipments start before end-2026 (target) — [Physical AI Guide](https://physicalaiguide.com/guides/humanoid-robots-2026-availability/); [HumanoidHub tracker](https://www.humanoidhub.ai/production-tracker). Unverified.
- **2027 forecasts:** TrendForce about 150,000 globally (forecast, one secondary source) — [Longbridge](https://longbridge.com/en/news/308170451); SAG about 86,000 (forecast) — [Axis Intelligence](https://axis-intelligence.com/china-humanoid-robot-statistics/). Counterpoint gives no number but says manufacturing and warehouse uses are still at proof-of-concept — [Chip Dispatch](https://chipdispatch.com/articles/humanoid-robot-shipments-pass-16-000-in-a-quarter)

### Inferences
- Treat US humanoid targets as capacity claims, not shipments. Over 2025–2026 the gap was 10–100×. Chinese volume is real but mostly goes to labs, data-collection "robot schools" and demonstrations, not paid factory work.
- Through 2027 a US work site is unlikely to get a US-made humanoid unless it is a large enterprise. Agility's $300M commitment from one customer and its $500K program fee show who is served first.

### Gaps
- No primary 2026 unit counts from Figure, Apptronik, 1X, Galbot or UBTech. Tesla publishes no Optimus production figures.
- No reliable counts of wheeled two-arm robots (Dyna, Ultra, Galbot's wheeled models) as a separate category.

---

## 3. Unit prices and price trends; robots-as-a-service pricing

### Takeaway
Prices are falling fast at the Chinese low end. A 5 kg collaborative arm from Universal Robots' Shanghai unit is quoted at about 10,000 yuan (~$1,400). Research arms cost $3,000–$9,000, and Unitree humanoids list from $4,900 (R1) to $13,500 (G1). The average industrial robot is about $31,000 for the robot alone. US robots-as-a-service rates sit around $10–30 per robot-hour, but few rate cards are public.

### Cited Findings
- **Industrial robot average (derived):** 2025 market value $18.6bn ÷ 603,307 units ≈ $30,800 per robot. This is the robot only, without integration — derived from the [IFR Executive Summary WR 2026](https://ifr.org/img/worldrobotics/Executive_Summary_WR_2026_-_Industrial_Robots.pdf)
- **Collaborative arm, China:** Universal Robots' Shanghai unit quoted a 5 kg collaborative arm at 10,000 yuan; four years earlier the presenter doubted 20,000 yuan was possible. A Paxini high-end touch sensor cost 100,000 yuan in 2020–21; an entry model now costs 200 yuan — [Seoul Economic Daily, 2026-12-14](https://en.sedaily.com/world/2026/12/14/china-has-100-robot-schools-and-us-firms-are-nervous)
- **Marketplace prices:** Chinese 6-axis light collaborative arms list at $3,000–$6,000 FOB (Dobot $3,000–$3,500; AUBO-C5 $3,000–$4,000), without freight or duty (listings, not verified sales) — [Alibaba Dobot listing](https://www.alibaba.com/product-detail/cobot-small-dobot-six-axis-robot_1600847922883.html); [Accio](https://www.accio.com/plp/collaborative-robot-arms). A vendor guide gives Chinese 10 kg 6-axis arms at $15,000–$25,000 in 2026, down from $18,000–$30,000 in 2025 (about −17%), and conflicts with the marketplace prices — [Grabarobot](https://www.grabarobot.com/blog/robot-arm-price-guide/)
- **Humanoids, list prices (2026):** Unitree R1 Air $4,900, R1 $5,900, G1 $13,500, H2 $29,900; US resellers charge more (G1 $17,990–$21,500). AgiBot X2 Neo $25,600 (raised from $24,240); A2 Lite $44,560 — [Robotics Center Unitree price list](https://www.roboticscenter.ai/blog/unitree-price-list-2026); [OpenELab AgiBot guide](https://openelab.com/blogs/learn/how-much-does-the-agibot-cost-a-price). Unitree's average humanoid price fell 36.1% in 2025 to about $24,500 — [BigGo](https://finance.biggo.com/news/8a4522d4-0d8e-411d-972a-8d16a81a04e0)
- **Humanoid price forecast:** IDTechEx: average price $114,700 in 2024, forecast to fall to $37,000 by 2030. Roland Berger (April 2026): operating cost about $2/hour at scale, excluding the purchase (forecasts, via secondary summary) — [HumanoidHub economics](https://www.humanoidhub.ai/insights/humanoid-robot-economics)
- **Robots-as-a-service:** reported range about $10–30 per operating hour (estimate). UBTECH Walker S2 about $5,000/month vs about $180K to buy; 1X NEO consumer subscription $499/month (secondary, unverified) — [HumanoidHub RaaS guide](https://www.humanoidhub.ai/blog/raas-buyer-guide-humanoid-robots). Published US terms read 2026-12-06 (company websites):
  - Tutor Intelligence: $14–18 per robot-hour, 80 h/month minimum, $8K refundable deposit, $10K implementation.
  - CloudChef: "starts at $12 an hour".
  - Humanoid as a Service: from $2,500/month per robot on 1–3 year terms.
  - Agility (from a filing): ~$8,500/month + ~$25,000 deployment.
  - Source: `docs/reference/ai-robot-deployment-companies.md` (checked 2026-12-06)
- **Hourly comparison:** median US wage for hand laborers/material movers is $40,240/yr (~$19.35/hr), for packers $36,280 (~$17.44/hr), and for food preparation workers $16.98/hr (May 2025, before benefits) — [BLS OOH hand laborers](https://www.bls.gov/ooh/transportation-and-material-moving/hand-laborers-and-material-movers.htm); [BLS OOH food prep](https://www.bls.gov/ooh/food-preparation-and-serving/food-preparation-workers.htm)

### Inferences
- The arm is no longer the main cost of an AI robot job. A $3,000–$15,000 arm plus a gripper, camera and computer is small next to integration, deployment fees and the margin on hourly service. Robot-hour prices of $12–18 already sit just under US wages for these jobs, so they track labour cost, not hardware cost. If hardware gets 10× cheaper, the hourly price will not fall 10× as long as robots are scarce. Providers keep the gap.
- No source found tracks how robots-as-a-service hourly rates have moved over time.

### Gaps
- No primary price lists for grippers or multi-fingered hands, or for a complete two-arm workstation (Ultra OP1, Dyna). Hand prices are only in low-quality aggregators.
- No published per-pick prices except Tutor's "10–50% below site cost".

---

## 4. Components that limit output; export controls, tariffs, lead times

### Takeaway
For arms, the gearboxes (reducers) are no longer the bottleneck: China's leading maker ran at about 68% of capacity in 2025. The real exposures for a US buyer are:
- China's April 2025 licensing of rare-earth magnets, which is still in force.
- China's new export licensing for legged robots and high-torque joints, starting 2026-12-29.
- The FCC's July 2026 ban on new Chinese humanoid models.
- A pending Section 232 action that could bring tariffs or quotas.

Hands, not arms, are the hardware bottleneck for humanoids.

### Cited Findings
- **Strain-wave reducers:** Leaderdrive sold 425,158 reducers in 2025 (+72%) at 67.76% utilisation. Its capacity target of about 1.44M a year by end-2026 is a Goldman estimate, and sources conflict on the timeline. Japan's Harmonic Drive Systems has about 2.14M a year of capacity (2025). No US maker produces at volume. Schaeffler plans mass production of a humanoid strain-wave gearbox from 2027 (mostly secondary sources) — [404K Research on Leaderdrive](https://404kresearch.substack.com/p/leader-harmonic-deep-dive-80-90-humanoid); [CoreMatter](https://corematter.com/topics/robot-actuators-reducers); [Humanoid.guide supplier landscape](https://humanoid.guide/humanoid-actuator-supplier-landscape/)
- **Rare-earth magnets:**
  - China's 2025-04-04 licensing of seven rare earths and their magnets remains in force.
  - The broader October 2025 controls were suspended; most sources say until 2026-11-10, one says 2027-01-10 (conflict).
  - China makes about 94% of sintered magnets. New non-China capacity (MP Materials, USA Rare Earth) starts commissioning in 2028.
  - Sources: [Rare Earth Exchanges](https://rareearthexchanges.com/news/chinas-november-rare-earth-magnet-cliff-america-has-92-days-to-prepare-for-a-risk-it-cannot-yet-engineer-away/); [Humanoid.guide magnets](https://humanoid.guide/rare-earth-magnets-humanoid-robot-joints/)
  - Musk said China's magnet restrictions affected Optimus production — [Seoul Economic Daily, 2026-12-14](https://en.sedaily.com/world/2026/12/14/china-has-100-robot-schools-and-us-firms-are-nervous)
  - The current status of the suspension after November 2026 was not confirmed from an official text.
- **China legged-robot export controls:**
  - MOFCOM/GACC Announcement No. 63 (2026-11-30) requires dual-use export licences from **2026-12-29**.
  - Covered: legged and wheel-legged robots that meet any one of seven thresholds (weight, speed, jump, temperature tolerance and others); integrated joints above 200 N·m peak torque and 100 N·m/kg; related software.
  - Excluded: single-leg and two-leg units that cannot be assembled into a controlled configuration.
  - Sources: [RobotShop Robotics Daily](https://roboticsdaily.robotshop.com/capsules/china-mofcom-legged-robot-export-controls-2026-11/); [Seoul Economic Daily](https://en.sedaily.com/world/2026/12/14/china-has-100-robot-schools-and-us-firms-are-nervous) (says multi-legged robots are controlled at ≥80 kg, ≥20 km/h, ≥60 cm jump, or extreme temperatures)
  - Thresholds differ across sources (80 kg vs 65 kg). The official text was not read.
  - Wheeled arms and fixed arms are not named.
- **US side:**
  - The FCC banned imports of *new* Chinese-made humanoid and quadruped models (and power inverters), effective immediately, announced 2026-07-28/29. Already-authorised models are grandfathered, though the FCC can revoke approvals. Arms are not mentioned — [Al Jazeera, 2026-07-29](https://www.aljazeera.com/economy/2026/7/29/us-bans-imports-of-new-chinese-robots-over-security-concerns)
  - The Pentagon designated Unitree under Section 1260H on 2026-06-08 (one source) — [RobotToday](https://robottoday.com/article/us-restrictions-on-chinese-humanoid-robots-the-full-map)
  - The GUARD Act (H.R. 9129, introduced 2026-06-03) would cover Chinese humanoid and quadruped robots and their software. It is in committee — [Humanoids Daily](https://www.humanoidsdaily.com/news/the-guard-act-bipartisan-bill-seeks-to-ban-chinese-robots-threatening-the-us-research-baseline)
  - Agility's S-1 lists the GUARD Act, tariffs and "Buy American" rules as risks — [Agility S-1](https://www.sec.gov/Archives/edgar/data/0002074973/000121390026118025/ea0311220-s1_agility.htm)
- **Section 232 (robots and industrial machinery):**
  - A presidential proclamation on 2026-10-28 found a national-security threat but imposed **no new duties for now**. It directs negotiations, keeps tariffs and quotas in reserve, and requires a Commerce report within 180 days (by about late April 2027).
  - Steel, aluminium and copper 232 tariffs still apply to machinery containing those metals.
  - Sources: [EY Tax News](https://taxnews.ey.com/news/2026-2306-us-concludes-section-232-investigation-into-robotics-and-industrial-machinery-imports-and-directs-trade-negotiations); [Thompson Hine](https://www.thompsonhinesmartrade.com/2026/10/president-directs-section-232-negotiations-on-robotics-and-industrial-machinery-imports-defers-tariffs-or-quotas/)
- **Lead times:**
  - Collaborative arm purchase order to delivery: 8–16 weeks; turnkey cells with vision or custom safety: 12–24 weeks, because integration engineering sets the schedule (vendor guides, unverified) — [DEV Community guide](https://dev.to/pointl4/collaborative-robot-for-small-business-5-cobots-compared-4f2n); [Sentao 2026 price guide](https://sentaogroup.com/industrial-robot-cost-complete-2026-price-guide/)
  - Chinese marketplace sellers quote about 15 working days. Universal Robots' "two-week lead time" claim dates from 2022 — [automation.com](https://www.automation.com/article/universal-robots-ships-cobots-two-week-lead-tax)
- **Hands:** hand and forearm parts were Tesla's main bottleneck in 2025 — [Quartz](https://qz.com/tesla-optimus-delay). US firms say a humanoid hand is "impossible" to build without Chinese supply chains — [Seoul Economic Daily](https://en.sedaily.com/world/2026/12/14/china-has-100-robot-schools-and-us-firms-are-nervous)

### Inferences
- For US arm deployments the risk is policy, not capacity: a Section 232 tariff or quota in 2027, or magnet licensing tightening again. For humanoids the US path is narrowing. New Chinese models cannot get FCC authorisation, and high-torque Chinese joints need Chinese export licences from 2026-12-29. A US humanoid supply that does not depend on China, including magnets, is unlikely before about 2028.
- Wheeled two-arm robots and fixed arms appear to fall outside both the Chinese legged-robot controls and the FCC humanoid ban (as reported). That could make them the form that can actually be supplied to US sites through 2027–2028. This needs checking against the official texts.

### Gaps
- No primary data on planetary roller screw capacity, force/torque sensor supply, on-robot computer (Jetson Thor) allocation or battery limits.
- The official MOFCOM Announcement 63 text and the FCC order text were not read.

---

## 5. How fast can production scale? Forecasts for 2027–2030, and analogues

### Takeaway
Forecasts for humanoids:
- 2026: 50,000–75,000 units.
- 2027: about 86,000–150,000.
- 2030: Goldman ~890,000 global; Morgan Stanley 446,000 China-only.

IFR expects industrial arms to grow only about 7% a year (806,000 in 2029). Every analogue (solar, batteries, GPUs) shows the same pattern: Chinese capacity scales fast and ends in a glut. Scarcity lasted about 12–24 months, and prices then collapsed.

### Cited Findings
- **Goldman Sachs (Physical AI report, ~Aug–Sep 2026):** 2026 global humanoid shipments raised from 51,000 to 75,000; 2030 from 256,000 to 890,000; 2035 from 1.4M to 6.5M (~$138bn), with China 51% of 2035. Widespread commercial scaling may only come after 2030 (forecasts, via press) — [24/7 Wall St., 2026-09-13](https://247wallst.com/investing/2026/09/13/robots-everywhere-goldman-sachs-now-sees-6-5-million-humanoid-robots-by-2035/); [Yahoo Finance](https://finance.yahoo.com/technology/ai/articles/goldman-sachs-just-supercharged-humanoid-135551371.html)
- **Morgan Stanley (2026-06-24):** China 2026 humanoid forecast raised to 50,000 (from 28,000; January estimate 14,000). China 2030: 446,000 units, $15bn. External sales only (forecasts) — [CNBC, 2026-06-24](https://www.cnbc.com/2026/06/24/morgan-stanley-china-humanoid-robot-market-forecast.html). Longer-run: more than 1 billion humanoids installed globally by 2050 — [Morgan Stanley Insights](https://www.morganstanley.com/insights/articles/humanoid-robot-market-5-trillion-by-2050)
- **TrendForce:** 2026 over 50,000 (+700%); 2027 about 150,000 (forecasts, secondary) — [Longbridge](https://longbridge.com/en/news/308170451)
- **IFR (arms):** 655,000 (2026) → 806,000 (2029), about 7% a year (forecast) — [IFR Executive Summary WR 2026](https://ifr.org/img/worldrobotics/Executive_Summary_WR_2026_-_Industrial_Robots.pdf). Interact: collaborative arms +17.3% a year 2025–2030 — [Interact Analysis](https://interactanalysis.com/strong-growth-forecast-collaborative-robot-shipments/)
- **Capacity claims:** Tesla equipment for ~1M/yr in Fremont, 20,000/week target ≥1 year out; Agility RoboFab 10,000/yr designed; 1X 10,000/yr; Figure 12,000–50,000/yr (targets; see section 2 sources).
- **Analogue: solar.** Module prices fell about 50% and battery pack prices about 30% from 2023 to 2026 — [IEA Energy Technology Perspectives 2026](https://www.iea.org/reports/energy-technology-perspectives-2026/energy-technology-manufacturing-and-trade). Global solar manufacturing ran at about 50% utilisation in 2024 — [pv magazine, 2024-05-07](https://pv-magazine.com/2024/05/07/global-solar-manufacturing-sector-now-at-50-utilization-rate-says-iea). More than 90% of China's major solar makers report net losses — [pv magazine, 2026-11-11](https://www.pv-magazine.com/2026/11/11/over-90-of-chinas-solar-supply-chain-is-reporting-losses-says-iea/). China held 84.6% of module and 98% of wafer production in 2023 — [pv-tech](https://www.pv-tech.org/iea-pvps-pv-manufacturing-situation-unsustainable-despite-growth/)
- **Analogue: GPUs.** H100 server lead times reached up to 52 weeks in 2023 (Omdia). Nvidia rationed H100s by customer profile, model size and infrastructure. Meta and Microsoft were the largest buyers. Waits fell from 8–11 months to 3–4 months by early 2024 (UBS), and buyers later resold H100s as supply eased — [HPCwire, 2023-11-07](https://www.hpcwire.com/2023/11/07/nvidia-h100-gpu-capacity-increasing-usage-prices-could-get-cheaper/); [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/wait-times-for-nvidias-ai-gpus-eases-to-three-to-four-months-suggesting-peak-in-near-term-growth-the-wait-list-for-an-h100-was-previously-eleven-months-ubs); [Tom's Hardware, resale](https://www.tomshardware.com/tech-industry/artificial-intelligence/nvidia-h100-buyers-are-reportedly-reselling-their-h100s-as-supply-issues-ease). CoreWeave ordered 35,000–40,000 H100s and resold capacity to Microsoft (secondary) — [Sacra](https://sacra.com/chat/h/48ea1184-d99f-4231-989b-16345cdc659f/)

### Inferences
- If software works in 2027, China can likely make hundreds of thousands of arms and humanoids within 12–24 months: it already makes about 770,000 robots a year and its reducer makers have spare capacity. The US is short not of robots in the world but of robots it can legally and cheaply import, plus people to install them. Following the GPU pattern, expect 12–24 months of tight supply in which large buyers and well-funded resellers lock up units. After that comes a Chinese glut and falling prices.
- In the GPU shortage, value went to the scarce-hardware maker (Nvidia) and to whoever held allocation (CoreWeave as a reseller). The equivalent here is whoever holds robots and installation capacity in the US: deployment companies with fleets, not the job board.

### Gaps
- No Citi, Bank of America or Bernstein 2027–2030 unit figures were found in this pass.
- No sourced EV-battery or drone scale-up timelines were gathered.

---

## 6. Demand side: US jobs and sites vs plausible robot supply

### Takeaway
About 9 million US workers are in manual jobs a capable arm could address:
- hand material movers 2.94M
- stockers 2.80M
- assemblers 1.80M
- food prep 0.91M
- hand packers 0.56M

US industrial robot installs are about 38,000 a year, and US-available humanoids number in the hundreds to low thousands a year. Even replacing 1% of those jobs would take about 90,000 robots, more than twice a year of US industrial robot installs.

### Cited Findings
- **Jobs and median wages (2025 jobs, May 2025 wages):** laborers and freight, stock and material movers, hand 2,940,300 ($40,240); stockers and order fillers 2,804,300 ($37,330); packers and packagers, hand 555,500 ($36,280); cleaners of vehicles and equipment 419,500; machine feeders and offbearers 41,800 — [BLS Occupational Outlook Handbook, hand laborers](https://www.bls.gov/ooh/transportation-and-material-moving/hand-laborers-and-material-movers.htm)
- Food preparation workers 908,500 ($16.98/hr; 55% in restaurants, 21% in grocery) — [BLS OOH food preparation workers](https://www.bls.gov/ooh/food-preparation-and-serving/food-preparation-workers.htm)
- Assemblers and fabricators 1,799,500 ($45,450), of which miscellaneous assemblers 1,403,500 — [BLS OOH assemblers](https://www.bls.gov/ooh/production/assemblers-and-fabricators.htm)
- Fast food and counter workers 3.9M — [BLS OEWS largest occupations, May 2025](https://www.bls.gov/oes/2025/may/largest1.htm)

### Inferences
- Sum of the five arm-addressable groups ≈ 9.0M workers. At one robot per worker-shift, replacing 1% needs ~90,000 robots. US supply in 2027 is roughly 40,000–45,000 industrial robots plus perhaps 8,000–10,000 collaborative arms plus a few thousand humanoids. Under a "software solved" scenario, demand would exceed available supply by more than 10× for several years. This is an order-of-magnitude estimate, not a forecast.

### Gaps
- The counts of US manufacturing establishments and warehouses (Census County Business Patterns 2023, NAICS 31–33 and 493) could not be retrieved; the BLS and Census file downloads were blocked from this environment.
- No figures were collected for machine-tool operators, packaging machine operators or cooks.

---

## 7. When robots are scarce, who gets them? Are deployment companies limited by robots, field engineers or customers?

### Takeaway
Today the evidence points to customers and field deployment as the limit, not robots:
- Agility had nine sites, $1.78M of revenue and a 10,000-a-year plant.
- Most Chinese humanoids go to labs.
- Food and consumer goods robot orders fell in Q3.

Large customers already get priority: Agility's $300M single-customer commitment and $500K program fee; Nvidia's rationing by customer profile during the GPU shortage. Minimums (Tutor: 80 h/month, $10K implementation) set the floor for small sites.

### Cited Findings
- **Agility:** one customer committed $300M of Digit 5 over multiple years; the Customer Acceleration Program costs about $500,000 per participant; revenue is "concentrated with a limited number of customers". Agility says it may need to build training, implementation support and account management capabilities it does not yet have (2026-11-10) — [Agility S-1](https://www.sec.gov/Archives/edgar/data/0002074973/000121390026118025/ea0311220-s1_agility.htm)
- **Unitree:** 73.6% of humanoid revenue came from research and education buyers — [PacketNebula](https://packetnebula.com/articles/unitree-ipo-9b-valuation-humanoids-to-labs/)
- **Counterpoint:** manufacturing 13% and warehousing 5% of H1 2026 humanoid shipments — [Counterpoint](https://counterpointresearch.com/en/insights/global-humanoid-robot-shipments-soar-nearly-300-percent-yoy-in-h1-2026)
- **Minimums at small-site providers:** Tutor Intelligence requires an 80 h/month minimum, an $8K deposit and $10K implementation. Humanoid-as-a-Service has 1–3 year terms. Boston Dynamics takes a "select number of early adopters" — `docs/reference/ai-robot-deployment-companies.md` (company websites read 2026-12-06)
- **GPU precedent:** Nvidia "rationing" H100s by model size, infrastructure and customer profile — [HPCwire, 2023-11-07](https://www.hpcwire.com/2023/11/07/nvidia-h100-gpu-capacity-increasing-usage-prices-could-get-cheaper/)

### Inferences
- In a scarcity phase, makers will allocate to large enterprise buyers with multi-year commitments, as Agility and Nvidia did. Deployment companies with their own fleets (Tutor, Formic) will put robots where use per robot is highest. Small sites get robots either through a pooling layer that bundles their demand, or later in the cycle.
- For a matching service, the scarce thing to match on changes. Today it is customers. Under the scenario it becomes robot-hours and installer capacity.

### Gaps
- No direct evidence found of current waitlists for AI arms (as distinct from humanoids) at US deployment companies.

---

## 8. Field labour: integrators and field engineers

### Takeaway
Integration, not the arm, often sets the schedule: 12–24 weeks for a turnkey cell. Robotics field engineers take months to hire and months more to train. But no solid count of US integrators or field engineers was found.

### Cited Findings
- **Robotics job openings:** 3,113 open robotics roles tracked in January 2026, 61.6% in the US. Field service engineers 299, automation and robotics technicians 633, controls engineers 345 (recruiter tracking) — [CareersInRobotics](https://careersinrobotics.com/guides/most-in-demand-robotics-jobs)
- **Hiring times:** 4–6 months to hire experienced integrators; its "340,000+ open positions" headline is unverified — [National Robotic Association](https://nationalrobotic.org/news/robotics-job-openings-record-high/)
- **Training time:** 6–12 months of manufacturer-specific onboarding for new field service engineers (semiconductor equipment, an analogue) — [TPD](https://tpd.com/blog/the-field-service-engineer-shortage-is-getting-worse-heres-what-equipment-companies-are-doing-about-it/)
- **Pay gap:** robotics software and AI firms pay a median ~$198K for robotics talent vs ~$102K at industrial manufacturers — [Talenbrium](https://www.talenbrium.com/reports/01-industrial-automation-robotics)
- **IFR:** regionalisation "increases the importance of local production, engineering, system integration, and service and support infrastructure". Simpler programming and faster commissioning reduce integration costs — [IFR Executive Summary WR 2026](https://ifr.org/img/worldrobotics/Executive_Summary_WR_2026_-_Industrial_Robots.pdf)

### Inferences
- If learned policies cut per-task programming, integration time falls. Site surveys, safety, fixtures, power, network and changes to the line remain. Installer capacity could stay the binding limit even after hardware loosens, especially for small sites, where install overhead per robot is highest.

### Gaps
- No count of US robot system integrators (A3/CSIA) or field engineers was found. No source compares deployment time for a learned-policy arm with a programmed cell.

---

## 9. Historical cases where software outran hardware

### Takeaway
GPUs (2023–24): rationing to the biggest buyers, 52-week lead times, then easing within about 12 months and resale. Solar and batteries: Chinese capacity overshot, prices fell 30–50% in about three years, and makers lost money. In each case value went to whoever controlled the scarce input during the shortage, and to buyers and installers after the glut.

### Cited Findings
- GPU lead times, rationing, easing and resale — see section 5 ([HPCwire](https://www.hpcwire.com/2023/11/07/nvidia-h100-gpu-capacity-increasing-usage-prices-could-get-cheaper/); [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/wait-times-for-nvidias-ai-gpus-eases-to-three-to-four-months-suggesting-peak-in-near-term-growth-the-wait-list-for-an-h100-was-previously-eleven-months-ubs))
- Solar and batteries: module prices −50% and battery packs −30% since 2023; about 50% utilisation; more than 90% of Chinese solar makers losing money — see section 5 ([IEA ETP 2026](https://www.iea.org/reports/energy-technology-perspectives-2026/energy-technology-manufacturing-and-trade); [pv magazine](https://www.pv-magazine.com/2026/11/11/over-90-of-chinas-solar-supply-chain-is-reporting-losses-says-iea/))
- Robots already show the price pattern: Unitree's average humanoid price fell 36.1% in a year; Chinese 5 kg collaborative arm at 10,000 yuan; touch sensors from 100,000 to 200 yuan — sections 2–3.

### Inferences
- Plan for two phases:
  1. Scarcity, roughly 2027–2028 if software arrives. Allocation goes to large accounts, robot-hour prices hold near labour cost, and deployment companies with fleets and installers capture the margin.
  2. Glut, roughly 2029 onward, led by China, possibly delayed for US buyers by tariffs and the FCC and GUARD Act rules. Hardware becomes cheap and plentiful, and the value moves to finding demand, site readiness and installation.

### Gaps
- No sourced study of smartphone supply-chain allocation or EV battery allocation (2021–22) was gathered in this pass.
