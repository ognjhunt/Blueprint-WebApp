# Marketplace precedents: scarce supply and a capability that turns into a commodity fast

Researched 2026-12-15. 15 web searches and fetches. Many results were secondary blogs and aggregators. Each item says how strong its source is. Company figures are company claims. Items found only through a search summary, with no page opened, are marked "(search summary)". The marketplace under study is described generically: work sites post jobs, approved AI-robot deployment companies answer, and the two are introduced only when both agree.

## 1. When supply is scarce, who holds power and what does the scarce side want from a middleman?

### Takeaway
In the GPU shortage (2023 to about early 2025), suppliers held the power. The money went to whoever could get supply and finance it: CoreWeave's take-or-pay contracts and GPU-backed debt, and Lambda's reserved clusters. Matching was worth little. Pure brokers with no balance sheet, like Convoy in freight, died when the cycle turned. Brokers that last own a scarce asset, financing, or trust. Matching on its own is not enough.

### Cited findings
- **GPU scarcity, 2023:**
  - Investors Nat Friedman and Daniel Gross bought thousands of Nvidia GPUs and made them available to their startups during the 2023 shortage. Access to supply became the selling point. — [Business Insider, 2023](https://www.businessinsider.in/tech/news/nvidia-gpus-are-so-hard-to-get-that-rich-venture-capitalists-are-buying-them-for-the-startups-they-invest-in/amp_articleshow/100975223.cms) (search summary)
  - Nvidia was reported to be allocating chips to emerging clouds like CoreWeave ahead of the big clouds that build their own chips. The supplier chose which middlemen got scarce goods. — [VentureBeat, 2023](https://venturebeat.com/ai/nvidia-gpu-shortage-is-top-gossip-of-silicon-valley) (search summary)
- **CoreWeave contracts and debt:**
  - In July 2023 CoreWeave borrowed $2.3bn from Magnetar and Blackstone, secured on H100s. It was one of the first GPU-backed loans. The same source dates the scarcity era from 2023 to March 2025. — [Chiltern Capital](https://chilterncap.substack.com/p/coreweave-the-end-of-the-ai-trade) (analyst blog)
  - Backlog reached $132.5bn at the end of Q3 2026, up 138% year on year. 98% of Q3 revenue came from committed take-or-pay contracts. — [CNBC, 2026-12-11](https://www.cnbc.com/2026/12/11/the-coreweave-panic-is-overdone-heres-why.html)
  - Contract lengths grew from about 3 years to 4 years to mostly 5 years over roughly 24 months. — [junweif2.com](https://www.junweif2.com/ai/coreweave-the-benchmark/) (analyst blog)
  - H100 rents fell about 28% in late 2025 before a new squeeze. Renewal data were gathered during a shortage, so the sample is small and may flatter the contracts. — [Chiltern Capital](https://chilterncap.substack.com/p/coreweave-the-end-of-the-ai-trade)
  - "Insatiable" demand had left 2026 capacity broadly sold out. — [Yahoo Finance](https://finance.yahoo.com/news/coreweave-conference-insatiable-ai-demand-040315348.html) (search summary)
- **Lambda:** won small and mid-size AI teams with lower prices, reserved clusters and engineer-led support. In late 2023 neoclouds were often about half AWS's price per H100 hour. — [Sacra](https://sacra.com/chat/h/39f7e479-7bc6-4140-841c-da942d2bfc7e) (search summary)
- **SF Compute:** a marketplace for H100 and H200 cluster time, with contracts from one hour to years that buyers can resell.
  - It raised a $40M Series A at a reported $300M valuation. It manages over $100M of hardware without owning GPUs. — [DCD](https://www.datacenterdynamics.com/en/news/sf-compute-raises-40m-for-ai-compute-marketplace-offering/)
  - Its stated long-term goal is cash-settled futures. I found no confirmation that futures are live. — [Latent Space](https://latent.space/p/sfcompute/); [explainx.ai](https://explainx.ai/blog/sf-compute-evan-conrad-programmable-data-center-gpu-order-book-physical-settlement-claims-2026) (says the CEO's economics figures are unverified)
- **Vast.ai:** a peer-to-peer rental marketplace where GPU owners list idle cards. — [Vast.ai explainer, 2023](https://vast.ai/article/understanding-the-GPU-supply-shortage) (company source; no price data found)
- **Convoy (freight brokerage):** shut down in October 2023.
  - The CEO blamed a "massive freight recession" plus monetary tightening. — [CNBC, 2023-10-19](https://www.cnbc.com/2023/10/19/bezos-backed-freight-firm-convoy-shuts-down-read-ceo-memo-here.html)
  - No strategic buyer came forward, because the natural acquirers were also hurt by the freight collapse. — [FreightWaves](https://www.freightwaves.com/news/its-over-convoy-shutting-operations-no-strategic-white-knight-to-the-rescue)
  - It raised about $1bn at a $3.8bn valuation. Analysts point to thin brokerage margins valued like software, and to dependence on volume in a market where carriers were interchangeable. — [Art of Procurement](https://artofprocurement.com/blog/supply-supply-chain-post-mortem-convoy)
  - Its technology was reportedly sold to Flexport and DAT. — [Venture Atlas](https://www.ventureatlas.in/articles/convoy-how-a-38-billion-trucking-startup-collapsed-despite-backing-from-billionaires) (not checked against a primary source)
- **Xometry (contract-manufacturing marketplace):** still growing in Q3 2026.
  - Marketplace revenue was $238M, up 43%. Marketplace gross margin was 36.0%, with a long-term target of 35–40%. Active suppliers were about 5,000, up from 3,429 in 2023. Advertising fell to 3.0% of marketplace revenue. Q3 was the company's first GAAP profit. — [Xometry Q3 2026 release](https://investors.xometry.com/node/13341/pdf); [StockTitan](https://www.stocktitan.net/news/XMTR/xometry-reports-record-third-quarter-2026-1y7cdf23d1va.html)
  - Xometry quotes the price, takes the buyer's payment and stands behind the part. It is the seller of record, not an introducer. That is how a 36% margin holds up.

### Inferences
- **(Inference) What scarce suppliers want from a middleman:**
  - Committed, prepaid or financed demand that lowers their risk. Take-or-pay contracts let CoreWeave borrow.
  - Qualified demand that wastes none of their scarce engineering time.
  - Capital to buy hardware.
  - They do not want more leads. If robot deployment capacity is scarce, a free introduction service gives a deployer little it does not already have.
- **(Inference) What the abundant side wants in a shortage:** access and a place in the queue. Lambda's reserved clusters and SF Compute's guaranteed blocks sold certainty, not discovery.

### Gaps
- No primary sources were found for these cases:
  - Lambda's 2023 waitlist terms.
  - Vast.ai spot prices.
  - Fictiv and Hubs/Protolabs Network numbers.
  - Uber Freight and Flexport margins.
  - EnergySage's model (it is generally described as installer-paid lead fees, but that was not checked this session).
  - Early Uber and Airbnb supply-side incentives in supply-short cities.
  - Staffing-agency margins in the 2021–22 tight labour market.
  - These cases are left out, not invented.

## 2. Which allocation mechanisms were used, and how did they work out?

### Takeaway
In the compute shortage, these worked: long take-or-pay contracts that suppliers can borrow against, reserved blocks, and resale or secondary markets for committed capacity. Non-binding letters of intent and conditional "up to N units" deals are common in humanoids. Analysts treat them as weak signals.

### Cited findings
- **Long take-or-pay contracts:** contract lengths stretched to 5 years. 96–98% of CoreWeave's revenue comes from them, and they made GPU-backed debt possible. — [CNBC, 2026-12-11](https://www.cnbc.com/2026/12/11/the-coreweave-panic-is-overdone-heres-why.html); [junweif2.com](https://www.junweif2.com/ai/coreweave-the-benchmark/)
- **Resale and futures:** SF Compute sells hour-to-year contracts that can be resold, and aims at futures. Its pitch is that this clears idle reserved capacity. — [yespress.io](https://yespress.io/san-francisco-compute-company) (promotional); [DCD](https://www.datacenterdynamics.com/en/news/sf-compute-raises-40m-for-ai-compute-marketplace-offering/)
- **Refundable deposit plus a usage minimum, in AI robots today:** Tutor Intelligence charges $14–18 per robot-hour with an 80-hour monthly minimum, an $8K refundable deposit and $10K implementation. — `docs/reference/ai-robot-deployment-companies.md` (company site, read 2026-12-06)
- **Conditional letter of intent:** GXO signed an LOI for up to 1,000 Apptronik Apollo robots over four years, contingent on agreed performance targets, under a robots-as-a-service framework. — [newmarketpitch](https://newmarketpitch.com/blogs/news/humanoid-robotics-biggest-order-book); [humanoidsdaily](https://www.humanoidsdaily.com/companies/apptronik) (search summary)
- **Concentrated backlog:** Agility's reported backlog rests largely on one 1,000-unit robots-as-a-service agreement with a related party. Agility says it "does not represent current-period revenue." — [theheirspath substack](https://theheirspath.substack.com/p/humanoid-robots-read-the-fine-print) (search summary; check against Agility's Nasdaq filings)
- **Narrow pilots before scale:** Formic runs humanoid pilots scoped to one task, one cell and one shift, and widens them only once the economics are shown. — [The Next Web, 2026-10](https://thenextweb.com/news/formic-50m-series-b-general-purpose-factory-robots)
- **Commission design affects leakage:** in a ride-type platform, introducing commissions raised leakage by about 4 percentage points, doubling it. Theory suggests subscription fees beat transaction fees when buyers are unsure what they need. — [MPRA paper 126803](https://mpra.ub.uni-muenchen.de/126803/1/MPRA_paper_126803.pdf); [PKU/Christmann & Rösch](https://english.phbs.pku.edu.cn/info/3882/48882.htm) (search summary)

### Inferences
- **(Inference) Pooled demand:** combining many sites' identical jobs by region and type into one standard package is the robot-world equivalent of a reserved block. It lets a deployer amortise data collection and travel. No precedent for this was found in robots, so this is untested.
- **(Inference) Deposits:**
  - A refundable deposit taken from sites converts browsing into a queue position. Tutor already uses one directly.
  - Money handling is a hard stop in this project, so any deposit would need a separate design decision.

### Gaps
- Not researched this session:
  - Evidence on auctions for physical services capacity.
  - How Tesla's refundable reservations converted.
  - Aircraft order-book cancellation rates.

## 3. Do robot marketplaces or directories already exist, and how have they fared?

### Takeaway
The existing ones are small. They serve traditional automation and make money from subscriptions, advertising or financing, not commission on matches. No source was found for a marketplace that matches sites with AI-robot or humanoid deployment companies. The closest players are deployers or integrators themselves (Formic, Mecka AI, Humanoid as a Service), not neutral marketplaces.

### Cited findings
- **HowToRobot:**
  - Self-reported Q1 2026 revenue was $756.1K, gross margin above 94%, and EBITDA $267.1K.
  - Manufacturers pay. Revenue comes from consulting and sourcing support, plus "Managed Automation," a joint venture with Holman offering robots on monthly terms. The company frames every sourcing engagement as a possible financing conversion.
  - It names Nestlé, ZF and others. It does not say it deploys humanoids.
  - It is fundraising.
  - Source: [GlobeNewswire paid release via Yahoo, 2026-06-17](https://finance.yahoo.com/technology/ai/articles/howtorobot-announces-record-q1-revenue-113000799.html) (promotional, unaudited)
  - Dealroom describes revenue from supplier subscriptions for access to buyer requests. Preqin describes transaction-based pricing tiered by how much support the client wants. — [Dealroom](https://app.dealroom.co/companies/_howtorobot); [Preqin](https://www.preqin.com/data/profile/asset/howtorobot/784838)
- **Qviro:**
  - A free review and comparison site paid for by advertising, sponsored content and premium listings.
  - It raised about €1M, then was acquired by GlobalSpec in November 2025.
  - Sources: [Dealroom](https://app.dealroom.co/companies/qviro_com_robotics_reviewed); [Robotics & Automation Magazine](https://www.roboticsandautomationmagazine.co.uk/news/funding/qviro-online-marketplace-for-industrial-robotics-raises-e1m-in-growth-capital.html); [CB Insights](https://www.cbinsights.com/company/qviro)
- **Formic:**
  - Robots as a service: equipment, software, field operations, maintenance, financing and monitoring for one monthly fee with no upfront capital.
  - It raised $50M on 2026-10-22: a Series B led by Mercato plus debt from S2G, with Citi participating.
  - It reports 99.6% uptime and 97% renewal (company claims).
  - It is reportedly a deployment partner for Physical Intelligence models in factories.
  - Sources: [The Next Web](https://thenextweb.com/news/formic-50m-series-b-general-purpose-factory-robots); [Humanoid Global release](https://ca.finance.yahoo.com/news/humanoid-global-highlights-portfolio-company-133000893.html)
- **Humanoid as a Service:** calls itself a "robotics staffing agency," from $2,500 per month per robot on 1–3 year terms. No customer was found. — `docs/reference/ai-robot-deployment-companies.md` (site read 2026-12-06)
- **Mecka AI:** says "we're the integrator," and raised a $60M Series B led by Sequoia. No deployment is named. — same reference file
- **Search result:** a generic search for a 2026 marketplace matching sites with humanoid or AI-robot deployers turned up only landscape lists and no such company. — [search, 2026-12-15](https://www.3genrobotics.com/humanoid-robot-companies-2026)

### Inferences
- **(Inference)** Both the robot "marketplace" survivors went to financing (HowToRobot with Holman, Formic with S2G debt) or to media and advertising (Qviro, which then sold). Neither lives on match fees. This fits the scarce-supply pattern: the money is in carrying the robot's cost for the site.
- **(Inference)** The lack of a direct competitor means the space is open, or that the demand is not yet there. The evidence here cannot tell which.

### Gaps
- Not checked this session:
  - Vention's marketplace model and traction.
  - RobotShop's status.
  - The Automate/A3 integrator directory.
  - Any "robot labour" marketplace beyond Humanoid as a Service.

## 4. Disintermediation: do suppliers go direct, and what kept marketplaces in the loop?

### Takeaway
Measured leakage is often lower than founders fear: about 1 in 83 relationships on a home-cleaning app, and about 5.4% of Airbnb stays in Austin. Leakage grows with commissions and repeat business. Marketplaces that kept high take rates did it by owning the transaction: Xometry about 36%, OpenRouter 5–5.5% on huge volume. Introduction-only models leak at the second job.

### Cited findings
- **Home cleaning:** no more than about 1 in 83 relationships formed on the app ended in disintermediation. — [Astashkina, Bray, Momot, Salikhov, SSRN](https://papers.ssrn.com/abstract=4244111); [Kellogg PDF](https://www.kellogg.northwestern.edu/faculty/bray/doc/disintermediation/disintermediation.pdf)
- **Airbnb:** an estimated 5.4% of transactions in Austin are taken offline. Disintermediation has been cited as a partial cause of Homejoy's failure. — [UCLA Anderson Review](https://anderson-review.ucla.edu/a-renter-and-property-owner-meet-on-airbnb-will-they-ditch-the-site)
- **Commissions:** they double leakage in a ride-type market. — [MPRA 126803](https://mpra.ub.uni-muenchen.de/126803/1/MPRA_paper_126803.pdf)
- **Upwork:** treats off-platform payment as "circumvention" and charges a conversion fee to take a relationship off platform. — [INFORMS reference list](https://pubsonline.informs.org/doi/references/10.1287/opre.2025.2046) (search summary)
- **Xometry:** keeps about 36% because it is the seller of record. Its supplier count grows while advertising falls. — [Xometry Q3 2026](https://investors.xometry.com/node/13341/pdf)
- **OpenRouter:** charges about 5.5% on routed inference spend and 5% for bring-your-own-key.
  - Analysts warn the fee becomes a tax that big buyers and labs want to bypass. — [Sacra](https://sacra.com/c/openrouter/) (estimates)
  - The deal value given in the next section (more than $7B) is reported, not confirmed. — [acquiry.com](https://www.acquiry.com/deal-intelligence/stripe-acquires-openrouter/) (unverified)

### Inferences
- **(Inference)** In a model where both sides agree and are then introduced, the first job is the only one the marketplace reliably touches. Keeping later jobs requires one of these:
  - payment or escrow
  - the job record and specification standard
  - financing
  - insurance or verification
  - a subscription that does not penalise repeat work
- **(Inference)** Under scarcity, deployers have even more reason to go direct for repeat jobs. Under abundance, sites have more reason to.

### Gaps
- No take-rate data was found for:
  - Uber Freight
  - Thumbtack
  - Angi
  - EnergySage

## 5. What happens to middlemen when the capability becomes a commodity fast? (AI coding and AI services, 2023–2026)

### Takeaway
General freelance marketplaces lost buyers of simple tasks as AI did them for free. Their AI-related and higher-value work grew. The middleman that thrived was the aggregator that made many fast-changing suppliers interchangeable behind one interface and billing relationship (OpenRouter). Thin per-task brokers shrank.

### Cited findings
- **Fiverr, Q2 2026:**
  - Revenue was about $97.8M, down about 10% year on year.
  - Annual active buyers fell from 3.4M to 2.7M.
  - Marketplace revenue fell 15.5%.
  - Management is moving toward high-value projects and larger clients, away from simple tasks AI now does.
  - Sources: [digidai.github.io, 2026-08-01](https://digidai.github.io/2026/08/01/fiverr-upwork-ai-freelance-value-split/); [Wikipedia](https://en.wikipedia.org/wiki/Fiverr) (secondary; check against Fiverr's Q2 2026 release)
- **Upwork, Q2 2026:**
  - Gross services volume was $966.4M, down 4%.
  - Active clients fell to 763K.
  - AI-related work grew more than 22%, to about a $330M annualised run rate (August 10, 2026 filing, as reported).
  - Freelancers doing AI work earn 34% more per hour.
  - Sources: [digiko.io](https://digiko.io/money/ai-freelance-pay-in-2026-what-upwork-and-fiverr-actually-report); [digidai](https://digidai.github.io/2026/08/01/fiverr-upwork-ai-freelance-value-split/) (secondary)
  - A reported Q3 drop of about 10% was not confirmed.
- **OpenRouter:**
  - Estimated annualised revenue went from about $50M at end-2025 to about $140–160M by July–August 2026.
  - It raised a $113M Series B at $1.3B in May 2026, led by CapitalG.
  - Stripe reportedly agreed to acquire it in August 2026 for more than $7B (unconfirmed by the companies in these results).
  - Sources: [Sacra](https://sacra.com/c/openrouter/); [Contrary](https://research.contrary.com/company/openrouter); [acquiry.com](https://www.acquiry.com/deal-intelligence/stripe-acquires-openrouter/)

### Inferences
- **(Inference) The robot analogy:** if robot software becomes a commodity across many deployers and models, the lasting middleman role is the OpenRouter one.
  - It offers one job specification, one contract and payment relationship, and switching between deployers as their quality and price change.
  - It is not the Fiverr-style one-off introduction.
  - The aggregator gains when suppliers multiply and change fast. It is weakest when one supplier dominates.
- **(Inference)** Fiverr's loss was in simple, fixed-price tasks. The robot equivalent is single, easy pick-and-place jobs that deployers will sell directly through self-serve pricing pages. Tutor and CloudChef already publish hourly rates.

### Gaps
- Not covered:
  - Development-shop and agency margins in 2025–26.
  - AWS and Azure marketplace fees.

## 6. The value of collecting demand before supply arrives

### Takeaway
Order books matter to suppliers and investors when they are binding or performance-linked. Analysts discount non-binding LOIs and related-party backlogs heavily. A middleman's list of qualified, specified, site-verified jobs is worth more than a list of names. Its value depends on conversion evidence.

### Cited findings
- Apptronik and GXO: conditional "up to 1,000 over four years" LOI. — [newmarketpitch](https://newmarketpitch.com/blogs/news/humanoid-robotics-biggest-order-book) (search summary)
- Agility's backlog is concentrated in one related-party agreement. — [theheirspath](https://theheirspath.substack.com/p/humanoid-robots-read-the-fine-print) (search summary)
- Figure reported more than 350 third-generation robots delivered from BotQ, reportedly to internal research and development. — [newmarketpitch](https://newmarketpitch.com/blogs/news/humanoid-robotics-biggest-order-book) (search summary)
- CoreWeave's committed backlog let it borrow. This is the strongest example of demand collected ahead of supply becoming financeable. — [Chiltern Capital](https://chilterncap.substack.com/p/coreweave-the-end-of-the-ai-trade); [CNBC](https://www.cnbc.com/2026/12/11/the-coreweave-panic-is-overdone-heres-why.html)

### Inferences
- **(Inference)** A pooled book of standardised jobs could be shown to deployers or their financiers as demand evidence, but only once it has conversions. Under this project's privacy rule, a site's identity cannot be shared without the site agreeing. Aggregated, anonymised counts by job type and region are compatible with that.

### Gaps
- No sourced figures for:
  - Tesla reservation conversion.
  - Aircraft backlog cancellation rates.
  - Marketplaces that built the demand side first.

## 7. The data angle: are robot companies paying for real-world task data in 2026?

### Takeaway
Yes, at scale and from many vendors (one tracker counts 73). The money flows to collection vendors who pay workers $1 to $50+ per hour. Buyer prices are almost never published. Consent terms are thin. Footage of real job sites taken with permission is a recognised asset class.

### Cited findings
- **Scale of the market:**
  - A November 2026 vendor tracker lists 73 vendors.
  - Scale AI says it receives over 1,000 demonstration hours a day.
  - Buyers named include Physical Intelligence, Generalist and Cobot (via Scale), Genesis AI (200,000 hours from Maxinsights), 1X (micro1), and Figure (its own "Index" home footage, which it says raised zero-shot success in 30 homes from 9% to 56%).
  - Contract volumes: Robo.ai to DaBoss.AI, 30,000 hours over 12 months.
  - No buyer prices are published.
  - Source: [robottraining.jobs, November 2026](https://robottraining.jobs/research/robot-training-data-vendors/2026-11)
- **Worker pay:**
  - Claru: $15/hr for US chores, $6/hr in Latin America.
  - Firsthand: $38/hr base, plus $12/hr in construction, clinical and agricultural settings.
  - HireArt: $32–36/hr for SF teleoperation.
  - Human Archive: $1/hr in India.
  - Instawork: about $80 for about 2 hours of chore video.
  - DoorDash Tasks: up to $25/hr for filming chores.
  - Sources: [robottraining.jobs](https://robottraining.jobs/research/robot-training-data-vendors/2026-11); [Washington Post, 2026](https://www.washingtonpost.com/technology/interactive/2026/robot-chores-video-data/)
- **Demand growth:** Shift reportedly pays more than 35,000 people with about $10M in 2026 payouts. Encord says demand is about 10x a year earlier. — [TradersUnion](https://tradersunion.com/news/billionaires/show/3826925-robot-training-data-market-expansion/) (secondary)
- **Consent:** vendors say little. Phrases seen are "with consent and releases handled" and "rights-cleared". — [robottraining.jobs](https://robottraining.jobs/research/robot-training-data-vendors/2026-11)

### Inferences
- **(Inference)** Workplace footage (construction, clinical, agricultural) earns a premium in worker pay (Firsthand's +$12/hr), which suggests buyers value real work sites.
- **(Inference)** A jobs marketplace holds plain-language task descriptions and, potentially, site video. With explicit site consent this could feed deployers' data collection. Privacy and rights are hard stops here, so any such use needs the site's agreement.

### Gaps
- No published buyer price per hour or per episode was found.
- No US regulatory guidance on workplace video consent was found.

## 8. Options for a small new marketplace, by phase (all inference unless cited)

### Takeaway
The evidence supports moving from free introductions toward owning something scarce: standard job specifications and pooled demand now; queue, financing or contract management during scarcity; and aggregation across deployers after prices fall.

### Cited findings
- Pure matching brokers die in cycles; balance-sheet and financing players survive:
  - Convoy shut down. — [CNBC](https://www.cnbc.com/2023/10/19/bezos-backed-freight-firm-convoy-shuts-down-read-ceo-memo-here.html)
  - CoreWeave grew on take-or-pay debt. — [CNBC](https://www.cnbc.com/2026/12/11/the-coreweave-panic-is-overdone-heres-why.html)
  - Formic raised equity plus debt. — [The Next Web](https://thenextweb.com/news/formic-50m-series-b-general-purpose-factory-robots)
  - HowToRobot tied sourcing to financing. — [Yahoo release](https://finance.yahoo.com/technology/ai/articles/howtorobot-announces-record-q1-revenue-113000799.html)
- Aggregators of many fast-changing suppliers captured value as the capability spread. — [Sacra on OpenRouter](https://sacra.com/c/openrouter/)
- Simple-task freelance brokers shrank. — [digidai](https://digidai.github.io/2026/08/01/fiverr-upwork-ai-freelance-value-split/)

### Inferences (options with trade-offs)
- **Before capability arrives (now):**
  - **(a) Standardise job specifications** (task, volume, objects, shifts, site constraints). This makes pooled packages a deployer can price. Cheap to do, and it builds the data asset. Risk: specifications may change as models improve.
  - **(b) Build a demand book by job type and region,** shown to deployers only in anonymised, aggregated form. Value depends on conversion proof.
  - **(c) Stay free** to maximise liquidity. The leakage studies suggest commissions raise circumvention, so the fee decision can wait.
- **During scarcity:**
  - **(d) Sell place in the queue to sites,** through a refundable deposit or priority subscription. This gives deployers qualified, committed demand, which they value. Money is a hard stop here and needs its own design.
  - **(e) Partner with a financier** for robots-as-a-service, as HowToRobot did with Holman. This turns introductions into revenue but adds credit risk.
  - **(f) Pool sites into regional batches** so one deployer's crew serves several sites. This lowers the cost to serve when people and hardware are scarce. Untested in robots.
  - **(g) Charge deployers a subscription,** not a commission. Theory suggests this tolerates leakage better.
- **After prices fall:**
  - **(h) Become the aggregator, like OpenRouter:** one contract and payment relationship with sites, with routing to whichever deployer is best and cheapest. A thin percentage on large volume.
  - Risk: large sites and deployers bypass the aggregator, as analysts warn for OpenRouter.
  - Keeping them requires owning payment, job records and performance data.

### Gaps
- No evidence was found on how any marketplace performed through a shift from scarce supply to abundant supply in physical robots specifically. That transition has not happened yet.
