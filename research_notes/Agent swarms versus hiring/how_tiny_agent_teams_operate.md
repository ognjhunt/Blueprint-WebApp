# How tiny AI-native teams actually operate in 2026 (notes dated 2026-12-08)

Method note: about 15 tool calls. Fetched pages are cited; some search-result summaries are secondary and marked. Many fetched pages (Swan newsletter, Fortune) contain little operational detail. That thinness is itself a finding.

## 1. The a16z interview: what did Altman say, and were any mechanics described?

### Takeaway
The interview exists: "Sam Altman: 'We're on the Eve of the Singularity'", The a16z Show, with Horowitz and Torenberg, dated Dec 6, 2026 (not Dec 7) on the transcript page. The "three founders and a gigantic fleet of agents" remark is in the transcript at [35:07], not 36:28 (timestamps may differ by player). Altman gave NO operational mechanics. He framed these startups as something to study for the future shape of the economy.

### Cited Findings
- Episode dated Dec 6, 2026, about 46 minutes; the passage is in the [35:07] to [35:56] paragraphs. Horowitz asks; Altman answers. — [Whipscribe transcript](https://podcasts.whipscribe.com/the-a16z-show/sam-altman-were-on-the-eve-of-the-singularity)
- Altman [35:07]: "These startups that are kind of the mega users of AI, you know, three founders and like a gigantic fleet of agents." — [Whipscribe transcript](https://podcasts.whipscribe.com/the-a16z-show/sam-altman-were-on-the-eve-of-the-singularity)
- Altman [35:56]: "I think there's something very interesting to study about the future shape of the economy by studying them" and "even a year ago, even the most AI-pilled startups weren't quite there. And now some of them really are." — [Whipscribe transcript](https://podcasts.whipscribe.com/the-a16z-show/sam-altman-were-on-the-eve-of-the-singularity)
- The surrounding discussion is about M&A being "way, way up" and Horowitz's reluctance to lock capital up for 10 years. It is not about how the teams work. — [Whipscribe transcript](https://podcasts.whipscribe.com/the-a16z-show/sam-altman-were-on-the-eve-of-the-singularity)
- Apple Podcasts lists the episode; secondary coverage mentions Altman describing a fleet of ~10,000 coordinated agents as a "new and additional vector of scaling laws". I did not verify that in the transcript. — [Apple Podcasts](https://podcasts.apple.com/us/podcast/sam-altman-were-on-the-eve-of-the-singularity/id842818711?i=1000805992589); [Briev](https://briev.ai/story/altman-says-tiny-founder-teams-with-swarms-of-ai-a39bf3c9)

### Inferences
- Altman is pointing at the phenomenon, not describing a method; he names no company and no mechanics, so he is not a source for operating detail.

### Gaps
- The fetch tool summarised the page; I did not read the full transcript around 36:28 myself. A direct read of the transcript or YouTube audio is needed to rule out additional remarks.
- Which companies Altman has in mind is not stated in what I saw.

## 2. Per-team setups

### Takeaway
Detail varies widely. Only Every publishes real mechanics (plugin, loops, review gates, automations). Fathom AI, KNOWIDEA, Swan and Medvi disclose headcount, outcomes and a few agent roles but not architectures. "Agent counts" are mostly marketing counts of roles, not orchestration topologies.

### Cited Findings

**Fathom AI (Austin; medical-aesthetics sales software; not the Fathom notetaker)**
- Fortune, Apr 18, 2026: three partners (Ben Hooten CEO, Sam Brown president/finance, Dan Crump), 12 agents with "real operational roles". Only two agents are described: one runs customer success for a national sales force; one wakes every two hours, scans the competitive landscape and files a briefing. The other ten, the models and the tools are not described. — [Fortune](https://fortune.com/2026/04/18/ai-layoff-became-founder-team-of-3-instant-profit/)
- Started with $300, no outside funding; declined a VC term sheet; ~$300K estimated ARR within 12 weeks; gross margin >90%, operating costs <10% of revenue (Fortune says per records it reviewed); projected $5M across 15-18 enterprise customers by year end (a projection). — [Fortune](https://fortune.com/2026/04/18/ai-layoff-became-founder-team-of-3-instant-profit/)
- Product behaviour: reps enter a zip code and get nearby accounts ranked by fit; Google search data on what patients search for; new hires practise against an AI trainer. A rep did not realise a support call was handled by AI. No failures reported in the article. — [Fortune](https://fortune.com/2026/04/18/ai-layoff-became-founder-team-of-3-instant-profit/)
- Sales is partner-led (Hooten comes from sales; "closed $440,000 on his first day using the tool in the field", a Fortune-reported claim). Same source.

**KNOWIDEA (Toronto; predictive intelligence for executives)**
- Fortune, Apr 18, 2026: founders Yatharth Sejpal (CEO, 23) and Brian Zhengyu Li; the article describes a three-person company; ~$500K ARR in six months from six enterprise clients. Fortune says it ingests data and filters out predictions that deviate sharply from market norms. Sejpal's pay was delayed to spring 2026. He wants to hire only forward-deployed engineers and consultants ("I don't want to ever hire an account executive or a customer success manager"); "Our job is to give clarity. Your job is to make the judgment." Note: the user's lead said "2 founders"; Fortune text as summarised says three-person. No agent architecture disclosed. — [Fortune](https://fortune.com/2026/04/18/ai-layoff-became-founder-team-of-3-instant-profit/)

**Medvi (Matthew Gallagher; telehealth GLP-1)**
- NYT (Apr 2, 2026, via secondary sources): launched Sept 2024 with $20K; $401M sales in first full year, 250K customers, 16.2% net margin; one employee (brother Elliot) added; NYT reportedly saw financials. — [Moneywise](https://moneywise.com/news/top-stories/a-18-billion-startup-with-just-2-employees-was-hailed-as-the-future-now-the-negative-allegations-are-piling-up); [The Star](https://www.thestar.com.my/tech/tech-news/2026/04/11/how-ai-helped-1-man-and-his-brother-build-a-us18-billion-company)
- Tools per Gallagher (unverified): ChatGPT, Claude, Grok for code/copy; Midjourney/Runway for ad creative; ElevenLabs for voice; chatbot for support; custom agents to glue systems together. — [DEV Community](https://dev.to/euzharkov/the-18b-telehealth-company-built-with-ai-what-the-playbook-actually-looks-like-4n8k)
- Outsourced: CareValidate and OpenLoop Health supply physicians, prescriptions, pharmacy, shipping, compliance; Medvi is an MSO. AI "did not prescribe a single medication". — [DEV Community](https://dev.to/euzharkov/the-18b-telehealth-company-built-with-ai-what-the-playbook-actually-looks-like-4n8k)
- Broke: chatbot invented drug prices Medvi had to honour and described products it did not sell (Gallagher, via that article); >5,000 Meta ads with fabricated physician personas (largely affiliates); a researcher-reported insecure-URL patient data exposure fixed in 90 minutes; FDA warning letter Feb 2026; class action. These are third-party article claims, not verified by me. — [DEV Community](https://dev.to/euzharkov/the-18b-telehealth-company-built-with-ai-what-the-playbook-actually-looks-like-4n8k)
- One aggregator quoted $180M revenue, conflicting with $401M; treat as an error or earlier figure. — [KuCoin](https://www.kucoin.com/news/flash/ai-powered-startup-medvi-hits-180m-revenue-with-just-two-employees)

**Swan AI (Amos Bar-Joseph; "autonomous business")**
- Self-description: "$30M ARR autonomous business with 3 founders, zero employees, and dozens of AI agents" (undated marketing; the $30M is a target in other sources, not verified revenue). — [Swan newsletter](https://swan-ai.beehiiv.com/); [Indie Hackers/Calcalist summaries via search](https://www.calcalistech.com/ctechnews/article/b1c7ym30011g)
- Raised $6M (Feb 24, 2026 post); said 200+ customers with "just the 3 founders and AI agents. Zero employees. Zero SDRs." — [Calcalist](https://www.calcalistech.com/ctechnews/article/b1c7ym30011g)
- Spend: Swan's CEO posted an Anthropic receipt of $113,421.87 (reported April 2026); April invoice more than double Feb/March; he said AI spend historically exceeded total payroll. Swan's own blog: "We spent $217,000 on AI compute in four months" (Apr 18, 2026), "Four people", 800+ companies ran workflows the previous month; Bar-Joseph "runs Swan's entire go-to-market. Alone." — [Pulse](https://www.pulse.bot/entrepreneurship/news/startup-ceo-says-hes-proud-his-4-person-team-racked-up-a-113000-monthly-ai-bill-4e67df14-c34f-40bc-b7e4-7ee01d8021f9); [Swan blog](https://www.getswan.com/blog/ai-token-margin-pricing-mistake)
- Note the headcount shows 3 founders in some copy and 4 people in others (five names appear in a May 2026 post caption area). Treat as inconsistent. — [Swan newsletter, May 4 2026](https://swan-ai.beehiiv.com/p/you-ve-been-building-ai-wrong-so-were-we-here-s-the-proof)
- Newsletter headlines (teasers only, bodies unread): Mar 3 "We spent $400 on AI. It drove $3M in pipeline"; Sep 11 "We cut our AI bill by $100k a month" (74% over three months); Oct 22 win rate "from 20% to 45%" with a private website built per buyer after first call; Oct 29 "Why our three-founder bet broke, and the rule we run on now"; Nov 17 "Stop babysitting your AI agents. Swan V3 is live"; Dec 3 "AI agents can only run what you've written down." — [Swan newsletter](https://swan-ai.beehiiv.com/)
- Stated principle: "Manual First, Automate Last" - do the workflow by hand for 2-3 days before automating judgment calls; "AI on its own gets you to mediocre, fast." — [Swan newsletter, May 4 2026](https://swan-ai.beehiiv.com/p/you-ve-been-building-ai-wrong-so-were-we-here-s-the-proof)

**Every / Dan Shipper**
- Compound engineering loop: plan, work, review, compound; Every says planning and review should take ~80% of an engineer's time. Review command runs 14+ parallel specialist agents; plan spawns 3 research agents; "deepen-plan" 40+; an "lfg" command 50+. Work happens in isolated git worktrees with tests/lint/type checks; findings ranked P1-P3, a human triages each (approve/skip/edit); lessons written to docs/solutions and CLAUDE.md. — [Every guide](https://every.to/guides/compound-engineering)
- Structure: five products run by "primarily single-person engineering teams"; one owner per feature who writes the plan, monitors the AI, reviews, merges; owner of the PR is accountable "regardless of who (or what) wrote the code"; "Silence is not approval". — [Every guide](https://every.to/guides/compound-engineering)
- Claimed: "first attempts have a 95 percent garbage rate"; second attempts ~50% poor; 5-10x faster iteration (self-reported). — [Every guide](https://every.to/guides/compound-engineering)
- Non-engineering (podcast transcript May 6, 2026): a "suite of six agents in our Slack" (specialised, not one master agent); a "Growth OS" folder with keys and instruction files; Codex connected to Gmail, Slack, Notion, Stripe; daily reply-sweep drafting replies; email triage set to "only draft" with an audit 72 hours later; KPI tracker refreshing every six hours; reviewer agents forked for strategic/data accuracy instead of security; rule "don't send, post, archive, or modify without explicit approval"; agents "still break occasionally"; first KPI build "maybe 5-10% off" so numbers are verified by hand ("We can't run a business where the source of truth is even 3% off"). No costs given in this transcript. — [Every transcript](https://every.to/podcast/transcript-why-we-switched-from-claude-code-to-codex)
- Tool mix: Claude Code is Every's main surface for compound engineering, with Codex/Droid used by some; one speaker says ~80% of time in the Codex desktop app. — [Every transcript](https://every.to/podcast/transcript-why-we-switched-from-claude-code-to-codex); [search summary](https://every.to/guides/compound-engineering)
- A "$13k/month Codex" story exists (Business Today, Jun 1, 2026), but I did not open it and cannot confirm it is Shipper. — [Business Today](https://www.businesstoday.in/amp/technology/startups/story/this-startup-ceo-spent-13000-ai-bill-on-openais-codex-in-a-single-month-534203-2026-06-01)
- Every is a media/software company of roughly a dozen-plus people; it is a "tiny team" but not a three-founder startup. Size not verified here.

**Turbo AI**
- Business Insider first-person (July 2026, via reprints/search summaries): cofounder Sarthak Dhawan, 21; Claude Code token bill hit ~$30K in April vs usual ~$20K monthly dev-tool spend; cause reportedly fast mode on and no token budgets; fixed via settings, model defaults, cost telemetry; he said it was worth it. Turbo had 5M users and ~$750K funding as of Oct 2025 (TechCrunch). I could not open the original article. — [letsdatascience](https://letsdatascience.com/news/startup-founder-reports-30000-ai-token-spend-e47c3437); [Business Insider JP](https://www.businessinsider.jp/article/2607-startup-cofounder-accidentally-spent-30-000-ai-tokens-worth-it/); [TechCrunch](https://techcrunch.com/2025/10/23/20-year-old-dropouts-built-ai-notetaker-turbo-ai-to-5-million-users)
- IBTimes headline text garbled the figure; ignore. — [IBTimes](https://www.ibtimes.co.uk/turbo-ai-founder-30000-token-bill-1808314)

**Base44 / Maor Shlomo**
- Wix bought Base44 for $80M cash about six months in (mid-2025, so not 2026 material); reports conflict on "solo": one says eight employees and $25M retention for staff, another says six. He handled sales, engineering and support early, and said AI wrote ~90% of his code on Lenny's Podcast. No agent architecture found. — [TechCrunch 2025](https://techcrunch.com/2025/06/18/6-month-old-solo-owned-vibe-coder-base44-sells-to-wix-for-80m-cash/); [Lenny's Newsletter](https://www.lennysnewsletter.com/p/the-base44-bootstrapped-startup-success-story-maor-shlomo?open=false)

### Inferences
- Where details exist, "agents" are single-purpose workers (competitive briefing every 2 hours, reply drafting, KPI refresh), not an org chart.
- Fortune's Fathom/KNOWIDEA claims rest on records Fortune reviewed and founder statements; no independent technical audit.
- Tiny-team economics include large inference spend (Swan $113K in a month against a handful of people), so "tiny team" is not "cheap".

### Gaps
- Full text of Swan posts (Oct 29 "three-founder bet broke"; Dec 3 "only run what you've written down"; Nov 17 V3), the Indie Hackers post (403) and the Lenny's/Latent Space transcripts: not read. These are the best next fetches.
- Agent counts for Medvi, KNOWIDEA, Turbo: not found. Fathom's other ten agents: not found.
- Original Business Insider Turbo piece and NYT Medvi piece: not read directly.
- Other 2026 tiny teams, YC/Lightcone talks, Anthropic/OpenAI customer stories: not researched (call budget).

## 3. Structure: one founder per function vs central orchestrator; org-chart frameworks vs task-scoped agents

### Takeaway
Evidence favors human owners per function/feature with task-scoped agents. I found no team using Paperclip/CrewAI/AutoGen/MetaGPT-style CEO/CTO agents.

### Cited Findings
- Every: one human owner per feature and per PR; specialist sub-agents spawned inside a command; "specialized agents rather than one master agent" (modeled on Claire Vo's approach). — [Every guide](https://every.to/guides/compound-engineering); [Every transcript](https://every.to/podcast/transcript-why-we-switched-from-claude-code-to-codex)
- Fathom: partners split by background (sales/product, finance, senior tech-sales); agents have named operational roles. — [Fortune](https://fortune.com/2026/04/18/ai-layoff-became-founder-team-of-3-instant-profit/)
- Swan: Bar-Joseph runs GTM alone (Swan blog bio); stated model "humans in their zone of genius, amplified by AI agents". — [Swan blog](https://www.getswan.com/blog/ai-token-margin-pricing-mistake); [Swan newsletter](https://swan-ai.beehiiv.com/p/you-ve-been-building-ai-wrong-so-were-we-here-s-the-proof)

### Inferences
- Absence of evidence for org-chart frameworks is from a small sample and searches I did not run for those frameworks; treat as unconfirmed, not proven.

### Gaps
- No team I found names its orchestration framework (LangGraph, n8n, etc.). Swan V3 internals unknown.

## 4. Sales, customers and support: do founders still sell personally?

### Takeaway
Yes where evidence exists: founders sell and own relationships; agents handle research, drafting and personalisation.

### Cited Findings
- Fathom: Hooten, a sales veteran, closes deals himself; AI handles account ranking and rep coaching; some support calls handled by AI. — [Fortune](https://fortune.com/2026/04/18/ai-layoff-became-founder-team-of-3-instant-profit/)
- KNOWIDEA plans forward-deployed engineers/consultants as the only hires, with humans doing judgment and client work. — [Fortune](https://fortune.com/2026/04/18/ai-layoff-became-founder-team-of-3-instant-profit/)
- Swan: founder runs GTM; teasers cite first calls followed by a bespoke site per buyer (Oct 22, 2026) and win rate 20% to 45%; a Nov 5 post on outbound meeting AI filters. — [Swan newsletter](https://swan-ai.beehiiv.com/)
- Every: agents draft; humans send from Gmail/Slack. — [Every transcript](https://every.to/podcast/transcript-why-we-switched-from-claude-code-to-codex)
- Medvi: clinical work and fulfilment outsourced; AI chatbot for support. — [DEV Community](https://dev.to/euzharkov/the-18b-telehealth-company-built-with-ai-what-the-playbook-actually-looks-like-4n8k)

### Inferences
- "Tiny" often means regulated or heavy work is bought from vendors (Medvi) or from forward-deployed humans (KNOWIDEA).

### Gaps
- Hours per day, call counts and founder calendars: not found for any team.

## 5. What does not work yet / what they refuse to delegate

### Takeaway
Stated failures cluster around accuracy, runaway spend, un-written-down process, and compliance.

### Cited Findings
- Accuracy: Every's KPI numbers 5-10% off at first, verified by hand; agents "still break occasionally". — [Every transcript](https://every.to/podcast/transcript-why-we-switched-from-claude-code-to-codex)
- First attempts 95% poor, second ~50% (Every's own claim). — [Every guide](https://every.to/guides/compound-engineering)
- Send/post/archive/modify requires explicit human approval at Every; email set to draft-only. — [Every transcript](https://every.to/podcast/transcript-why-we-switched-from-claude-code-to-codex)
- Swan headlines: "AI can only run what you've written down"; "three-founder bet broke"; manual-first rule; $113K/$217K spend and later 74% cut (bodies unread). — [Swan newsletter](https://swan-ai.beehiiv.com/)
- Turbo: unbudgeted Claude Code fast mode produced a $30K month. — [letsdatascience](https://letsdatascience.com/news/startup-founder-reports-30000-ai-token-spend-e47c3437)
- Medvi: chatbot hallucinated prices and products; compliance and ad fraud risks (article claims). — [DEV Community](https://dev.to/euzharkov/the-18b-telehealth-company-built-with-ai-what-the-playbook-actually-looks-like-4n8k)
- Judgment is kept human: KNOWIDEA's "Your job is to make the judgment". — [Fortune](https://fortune.com/2026/04/18/ai-layoff-became-founder-team-of-3-instant-profit/)

### Inferences
- Consistent pattern: agents draft/prepare; humans approve outward actions and own accuracy and accountability; process must be documented before it is automated; spend needs budgets.

### Gaps
- Specific failures of Swan's "three-founder bet" are not known from what I read. Nothing on the user's Paperclip experience from any team.
