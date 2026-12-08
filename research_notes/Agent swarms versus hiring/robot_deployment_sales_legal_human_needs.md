# AI robot deployment companies: how they sell in 2026, and where law, safety, insurance and contracts need a human or legal entity

Written 2026-12-08. Not legal advice. Most facts below come from WebSearch result summaries, not from full page reads; items are marked where only a vendor blog or one listing supports them. Test set = companies in docs/reference/ai-robot-deployment-companies.md.

## (a) How AI-robot deployment companies find and win site deployments in 2026

### Takeaway
Within the test set, selling is mostly inbound forms plus founder/field-led pilots that convert to usage or monthly fees. Large humanoid makers run pilot-to-multi-site expansions with a few big logistics/manufacturing customers (GXO, Toyota Canada). Headcount and sales-team size are poorly documented; I found almost no sales-cycle data beyond company claims.

### Cited Findings
- Tutor Intelligence: raised a $75M Series B led by a16z (Nov 2026 per the article), total $117M; customers pay by the hour or per pick, no upfront purchase, no long-term contract. Headcount conflicts: a LinkedIn post cites 85 people, LinkedIn profile lists 51-200. Nearly a third of orgs receiving robots in the past 12 months were existing customers adding robots; target is 1,000+ robots under contract by end of 2027 (Sacra) — [Robotics 24/7](https://www.robotics247.com/article/tutor-intelligence-raises-75m-series-b-to-scale-frontier-robotics-model-training-manufacturing-and-deployment), [Sacra](https://sacra.com/c/tutor-intelligence/), [LinkedIn](https://linkedin.com/company/tutorintelligence)
- Tutor's own site (read 2026-12-06 in the reference doc) says about forty days signing-to-live, $14-18 per robot-hour, 80 h/month minimum, month to month — [reference doc](/home/user/Blueprint-WebApp/docs/reference/ai-robot-deployment-companies.md), [tutorintelligence.com/pricing](https://tutorintelligence.com/pricing)
- Dyna Robotics: customers pay monthly per robot instead of buying hardware (Sacra); a 2025 Fortune piece said ~30 employees, a directory lists 11-50 so current size is unclear — [Sacra](https://sacra.com/research/dyna-robotics), [Fortune](https://fortune.com/2025/03/25/exclusive-instacart-smart-cart-startup-350m-google-deepmind-low-cost-robots/)
- Agility Robotics: GXO pilot began as proof of concept at Flowery Branch, GA; multi-year RaaS agreement June 2024; Oct 2026 expansion to North Carolina and Tennessee sites; GXO rollout to two e-commerce sites from early 2027 (Digit 4 then Digit 5). Reported 30+ prospective customers in paid programs, AGCO pilot in Kansas starting 2027, Toyota Canada commercial deal after earlier pilot, >$300M committed Digit 5 orders (company-sourced; sources disagree on whether the GXO pilot started 2023 or 2025). Implied pilot-to-expansion span: roughly 2-3 years for the flagship account — [Robotics & Automation News 2026-11-02](https://roboticsandautomationnews.com/2026/11/02/agility-robotics-says-more-than-30-companies-considering-digit-humanoid-robot/106595/), [Robot Report](https://www.therobotreport.com/agility-gxo-logistics-plan-expanded-deployment-digit-humanoid/), [DC Velocity](https://www.dcvelocity.com/material-handling/robotics/gxo-to-expand-use-of-humanoid-robots-from-agility)
- Standard Bots: $200M Series C at $1B valuation (June 2026), funds Long Island factory expansion and engineering hires; customers from Fortune 100 to small/mid manufacturers; no unit/revenue disclosure — [SiliconANGLE 2026-06-09](https://siliconangle.com/2026/06/09/standard-bots-raises-200m-1b-valuation-revolutionize-ai-native-industrial-robotics/)
- Formic (group B): raised $50M (article undated in result); says hundreds of robots at 100+ facilities in 30+ states, no upfront capital; no sales headcount stated — search result via [Robot Report coverage search](https://www.therobotreport.com/standard-bots-raises-200m-expand-u-s-manufacturing-footprint/) (this URL is the Standard Bots piece; the Formic claim came in the same search summary without its own link, so treat as unverified and check formic.co)
- Per the reference doc (company sites, 2026-12-06): inbound channels are contact forms with one-business-day reply (Weave, Robot.com, Formic), "get a robot" forms that ask for task video links (Ultra, Generalist), demo/pilot forms (Dyna, Avatar), and Robot.com's own process is site visit -> lab data capture -> onsite capture with teleoperation -> autonomy — [reference doc](/home/user/Blueprint-WebApp/docs/reference/ai-robot-deployment-companies.md)

### Inferences
- Several test-set sellers already ask for task videos or site visits, so a packet with video and a clear job fits their intake; a marketplace's value is qualified, specific inbound that saves a site visit.
- Small sites matter to group A (usage pricing, month-to-month) but not to group C (large-customer pipelines), so match logic should differ by group.
- Because pilots and early sales are founder/field-led and small teams, speed of response ("one business day") suggests they will answer a well-formed job quickly.

### Gaps
- No reliable data found on sales-team size, field staff, or job postings for Tutor, Dyna, Chef, Ultra, Weave, Cobot, Mecka, Formic. Only Tutor and Dyna have rough headcounts (conflicting).
- No sales-cycle durations from independent sources except the Agility/GXO timeline; Tutor's ~40 days is a company claim.
- Channel-partner mechanics (Physical Intelligence partners, Formic-Robot.com referral) were not researched beyond the reference doc.
- Chef Robotics, Mecka, Ultra, Weave, Cobot got no 2026 search results on acquisition.

## (b) What sites need before letting a robot on site: standards, risk assessment, insurance

### Takeaway
The employer (site) carries the OSHA duty; consensus standards (ISO 10218:2025 / ANSI-A3 R15.06) are the benchmark, and humanoid-specific standards are still in draft. Insurance for commercial humanoids exists in China and is emerging elsewhere; I found no US RaaS humanoid product.

### Cited Findings
- ISO 10218-1:2025 (robot) and -2:2025 (integration/cells) are published; A3 says the 2025 editions make functional safety explicit and fold in manual load/unload and end-of-arm tooling guidance — [Automation World](https://www.automationworld.com/factory/safety/news/55271049/a3-updates-industrial-robot-safety-standards), [ISO 10218-1](https://www.iso.org/standard/73933.html), [ISO 10218-2](https://www.iso.org/standard/73934.html)
- A vendor blog (Mitsubishi Electric) says TS 15066 content moved into ISO 10218, "cobot" term dropped, Class I/II robots, and a cybersecurity requirement referencing IEC 62443; ISO's page wording on TS 15066 differs, so check the text — [Mitsubishi Electric blog](https://si-fa.mitsubishielectric.com/fa/news/blog/avoid-getting-into-trouble-with-safety)
- R15.06 is the US adoption of ISO 10218; ISO 10218:2025 is available to US buyers through A3. I did not confirm formal R15.06-2025 publication — [Automation World](https://www.automationworld.com/factory/safety/news/55271049/a3-updates-industrial-robot-safety-standards)
- ISO 25785-1 (industrial mobile robots with actively controlled stability: legged, wheeled, balancing, i.e. humanoids) is at Committee Draft stage per ISO; one source says still a working draft in early 2026 after an Oct 2025 Barcelona session; no publication date confirmed. Part 2 (integration) to follow. ISO 10218 does not address mobility risks; ISO 13482 excludes industrial settings — [ISO project page](https://www.iso.org/standard/91469.html), [i-SCOOP](https://www.i-scoop.eu/iso-25785-1-explained-and-what-it-means-for-humanoid-robot-safety/)
- OSHA has no robot-specific standard; commonly cited are LOTO 1910.147, machine guarding 1910.212 and the General Duty Clause 5(a)(1). OSHA guidance splits responsibility among manufacturer, integrator and employer; employer covers training, testing, maintenance, site acceptance testing. Employers may require third parties to do job hazard analyses; modifying a robot setup can shift liability or void contractual protections (secondary sources) — [Automate.org](https://www.automate.org/editorials/are-you-at-risk-of-osha-citations-for-robot-safety), [Nationwide](https://www.nationwide.com/business/risk-management/services-resources/resource-library/articles/robotics-safety-in-the-workplace), [AJG](https://www.ajg.com/news-and-insights/automation-safety-robotic-systems/)
- UL 3300 covers Service, Communication, Information, Education and Entertainment (SCIEE) robots; a 2026 edition is listed at ANSI (publication date 2026-08-14 from one retailer listing, unverified at UL). OSHA's NRTL program added UL 3300 to appropriate test standards (Federal Register 2025-12-31). UL 3115 is a separate AI-safety standard — [ANSI webstore](https://webstore.ansi.org/standards/ul/ansiul33002026), [Federal Register](https://www.govinfo.gov/content/pkg/FR-2025-12-31/pdf/2025-24076.pdf), [UL](https://www.ul.com/services/consumer-and-commercial-robots)
- Insurance: China Pacific Insurance sells commercial humanoid cover by day/week/month (first launched Oct 2025); PICC P&C pairs body-loss and third-party liability; Zurich/YAS embedded robotics micro-insurance in Hong Kong; Adrian Flux/Tokio Marine HCC UK home humanoid cover (late Oct 2026, reported); Tokio Marine & Nichido AI robot insurance in Japan (Nov, reported). Under RaaS the insurance cost is typically bundled into the rental (secondary). No US/Western RaaS humanoid product found — [Reinsurance News](https://www.reinsurancene.ws/tokio-marine-hcc-international-and-adrian-flux-develop-specialist-insurance-for-domestic-humanoid-robots/), [PYMNTS](https://www.pymnts.com/insurance/2026/insurers-price-robots-by-the-day-robotaxis-by-the-mile/), [Reinasia](https://reinasia.com/cpic-launches-first-dedicated-insurance-for-humanoid-robots-in-china/), [Insurance Business](https://www.insurancebusinessmag.com/asia/news/technology/zurich-yas-launch-embedded-robotics-insurance-in-hong-kong-579330.aspx)

### Inferences
- A site operator will ask a deployer for: risk assessment against ISO 10218 (or the draft humanoid work), a certificate of insurance (GL, product, maybe cyber), site acceptance testing plan, training and e-stop/lockout arrangements. This is likely what "is the visit worth it" screens for.
- Humanoids operating near people sit in a standards gap in 2026, so site-specific risk assessment (a human or company must sign) matters more than a certificate.

### Gaps
- NDAs, union/worker considerations: no sources found in this pass.
- General liability / product liability requirements typical in US site contracts: not sourced.
- ANSI/A3 R15.06-2025 formal status; ISO/TS 15066 current status; humanoid standard timeline (ISO 25785-1 publication) unconfirmed.

## (c) Liability of an introduction marketplace and what comparable platforms do

### Takeaway
I found little directly on introduction-platform liability. The one actionable signal: vetting or attesting to users can reduce Section 230-type protection and raise exposure, so how Blueprint words "approved" matters.

### Cited Findings
- Buchalter's analysis of Roland v. Letgo says involvement in vetting users/content and attesting to information could create greater exposure; advises care with vetting, attestation and suggestions — [Buchalter](https://www.buchalter.com/insights/communications-decency-act-developments-in-light-of-roland-taamneh-and-gonzalez/)
- Section 230 is read broadly for third-party content, but Amazon-style marketplaces lost some protection for product liability after Oberdorf — [Harvard JOLT PDF](https://journals.law.harvard.edu/jol/wp-content/uploads/sites/86/2019/05/HLL108_crop.pdf), [Bloomberg Law](https://news.bloomberglaw.com/us-law-week/analysis-online-verification-may-not-get-section-230-immunity)

### Inferences
- Section 230 protects hosting others' content; a job packet Blueprint itself generates from a site's description/video is arguably Blueprint's own content, so 230 may not cover it (my inference; ask counsel).
- "Approved deployment companies" implies vetting; the terms should state what approval does and does not check, and that the site and deployer contract directly.

### Gaps
- Negligent-referral case law, B2B marketplace terms/disclaimers, and enforceability of disclaimers: not found. Needs a lawyer or a targeted search of state cases and comparable platform terms.

## (d) Legal/regulatory items needing a human or legal person in 2026

### Takeaway
Most obligations attach to the legal entity, not to a person typing; I found no 2026 law that bars AI agents from acting for a company, only disclosure rules for bots. Signing contracts, privacy/biometric compliance and emails remain the company's responsibility.

### Cited Findings
- CAN-SPAM: FTC guide says it covers all commercial email including B2B (no exception); opt-out regime; honest headers, postal address, working unsubscribe; secondary sources say opt-outs honored within 10 business days and penalties up to $53,088 per email (figure's date conflicts across sources; verify on FTC page) — [FTC guide](https://www.ftc.gov/business-guidance/resources/CAN-SPAM-act-compliance-guide-business)
- California bot law (Bus. & Prof. Code 17941): bars using a bot to mislead about its artificial identity in commercial/political persuasion; no liability if disclosed clearly. Expansion bills discussed (AB 410, 2025); enactment unconfirmed — [Cal. Code text](https://california.public.law/codes/ca_bus_and_prof_code_section_17941), [AB 410 tracker](https://agora.eto.tech/instrument/4955)
- California SB 243 (companion chatbots) effective 2026-01-01 with private right of action; AB 1609 customer-service chatbot law reportedly signed 2026-09-28, applies 2027-01-01 to businesses over $500M revenue; California AI Transparency Act effective 2026-08-02 (per Latham 2026-10 alert; AB 1609 detail from a search summary, verify) — [Latham](https://www.lw.com/en/insights/2026/10/newest-slate-of-ai-laws-keeps-california-at-the-forefront-of-us-regulation), [FPF](https://fpf.org/blog/understanding-the-new-wave-of-chatbot-legislation-california-sb-243-and-beyond/), [KTLA](https://ktla.com/news/california/new-california-law-targets-ai-chatbots-in-customer-service-requires-access-to-humans/amp/)
- CCPA regulations (ADMT, cybersecurity audits, risk assessments) took effect 2026-01-01; risk assessments for ongoing processing due by 2027-12-31; submissions to the agency by 2028-04-01; ADMT date reported as 2027-01-01 or 2027-04-01 (sources conflict); systematic observation of workers may trigger a risk assessment — [Mayer Brown 2026-01-27](https://www.mayerbrown.com/en/pdf/insights/publications/2026/01/updates-to-the-ccpa-regulations-what-businesses-need-to-know-now-about-automated-decision-making-cybersecurity-audits-and-risk-assessments), [MoFo](https://www.mofo.com/resources/insights/251007-ccpa-regulations-on-cybersecurity-risk-assessments), [Squire Patton Boggs](https://www.squirepattonboggs.com/media/q3cjrluz/california-employers-face-new-challenges-for-hr-data-processing.pdf)
- BIPA: Seventh Circuit in Clay v. Union Pacific (2026-04-01) held the 2024 amendment limiting damages to one recovery per person applies retroactively; compliance duties unchanged. Whether site video counts as a biometric identifier was not addressed in what I found — [DLA Piper](https://privacymatters.dlapiper.com/2026/04/seventh-circuit-holds-bipas-2024-damages-amendment-applies-retroactively/), [ABA](https://www.americanbar.org/groups/business_law/resources/business-law-today/2026-may/7th-circuit-holds-bipa-damages-remedy-applies-retroactively)
- Colorado AI Act delayed from 2026-02-01 to 2026-06-30 (signed 2025-08-28); an EPIC snippet dated 2026-05-14 says the legislature amended it again, details unconfirmed. Federal preemption pressure on state AI laws is described, outcome unconfirmed — [Reed Smith](https://www.reedsmith.com/our-insights/blogs/viewpoints/102l0wf/colorado-ai-act-delayed-further-revisions-likely/), [Akin](https://www.akingump.com/en/insights/ai-law-and-regulation-tracker/colorado-postpones-implementation-of-colorado-ai-act-sb-24-205)
- EU AI Act: provisional Digital Omnibus deal 2026-05-07 would move stand-alone high-risk obligations to 2027-12-02 and product-embedded (Annex I) to 2028-08-02; AI-generated-content marking to 2026-12-02 per one source; machinery covered by sectoral law rather than AI Act high-risk rules (Linklaters). Formal adoption status after May 2026 not verified — [Gibson Dunn](https://www.gibsondunn.com/eu-ai-act-omnibus-agreement-postponed-high-risk-deadlines-and-other-key-changes/), [Linklaters](https://techinsights.linklaters.com/post/102ms10/omnibus-agreement-how-the-eu-ai-act-changes), [Taylor Wessing](https://www.taylorwessing.com/de/insights-and-events/insights/2026/05/the-eu-digital-omnibus-on-ai-what-the-political-deal-means)

### Inferences
- Outreach emails from Blueprint are covered by CAN-SPAM even to businesses; a human or legal entity must own the sender identity, address and unsubscribe handling.
- Any AI-written message to a person should disclose that it is automated; this is cheap and aligns with 17941 and the newer chatbot laws, even though none clearly bans AI acting for a company.
- If site videos show workers, BIPA/CCPA exposure falls on whoever collects/processes; Blueprint should avoid face/voice analysis of people and offer blur/removal, and have counsel review notice and consent.
- EU is not material unless EU sites or deployers (Humanoid UK, Theseus Zurich) are served; GDPR was not researched.

### Gaps
- GDPR obligations, state biometric laws beyond Illinois (Texas, Washington), other state privacy laws, a firm answer on whether any 2026 law restricts AI agents acting as company representatives, contract-signing/e-signature authority rules: not researched or not found.
- Whether the 2026 federal executive action on state AI law preemption exists: unconfirmed.

## (e) What a tiny team can outsource versus must own

### Takeaway
No sources were found on fractional professionals specifically; the following is inference from the sections above.

### Cited Findings
- None sourced.

### Inferences
- Outsource: a startup/technology lawyer for terms of service, privacy policy, DPA, marketplace disclaimers and a CCPA/BIPA read of the video pipeline; an insurance broker for the company's own E&O/cyber/GL (and to learn what certificates sites ask for); an accountant/bookkeeper; a safety consultant (robot risk assessment to ISO 10218) offered to sites or deployers as a referral, not performed by Blueprint.
- Must own: the legal entity and its signatories, decisions on consent to share a site's identity, the sender identity for email, incident handling and privacy requests.
- Blueprint is not the integrator or employer, so OSHA/site risk assessment duties stay with site and deployer; keep that boundary clear in terms.

### Gaps
- Costs, availability and typical scope of fractional counsel/brokers for robotics marketplaces: not researched.
