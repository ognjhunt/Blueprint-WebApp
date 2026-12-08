# Why agent org-chart / "company of agents" systems underperform, and what works (as of 2026-12-08)

Method note: about 18 tool calls (searches plus page fetches). Primary sources were fetched where possible; several items rest on search-result summaries and are flagged. Not covered: Hacker News and Reddit threads (no results surfaced), CrewAI/AutoGen/MetaGPT/ChatDev 2026 reviews, Anthropic's 2025 multi-agent research post and "Building effective agents" (not re-fetched; background only). Vendor pages are labelled.

## (a) Documented failure modes of role-based multi-agent systems

### Takeaway
Controlled 2026 papers find multi-agent setups (especially automatically generated or role-play ones) match or lose to a single agent at equal compute, at much higher cost. Practitioner reports add the org-chart-specific failures: drift at machine speed, no verification, and review overhead exceeding the work saved.

### Cited Findings
- Background (2025): MAST taxonomy. 14 failure modes in 3 categories (system design, inter-agent misalignment, task verification), from 1,600+ annotated traces across 7 frameworks; v1 March 2025, v3 revised Oct 2025. The abstract page gave no per-category percentages. — [Cemri et al., arXiv 2503.13657](https://arxiv.org/abs/2503.13657)
- April 2026: With reasoning tokens held equal, single-agent systems "consistently match or outperform" multi-agent systems on multi-hop reasoning (Qwen3, DeepSeek-R1-Distill, Gemini 2.5). Reported MAS gains are often explained by unaccounted compute and context effects. The paper predicts MAS becomes competitive when a single agent's context use degrades. — [Tran & Kiela, arXiv 2604.02460](https://arxiv.org/abs/2604.02460)
- June 2026: Automatically generated MAS underperform a CoT self-consistency single-agent baseline on standard reasoning sets and on BrowseComp-Plus, at "up to 10x" the cost. Expert-designed MAS beat auto-generated ones on a synthetic task with real decomposition, context separation and parallelism. The authors call auto-designs "architectural bloat." — [Jwalapuram et al., arXiv 2606.13003](https://arxiv.org/abs/2606.13003)
- Secondary coverage of the same paper reports all multi-agent variants degraded a sequential planning benchmark by 39-70%, and that centralised coordination improved a decomposable financial task by 80.8%. I could not confirm these numbers against the paper. — [VentureBeat](https://venturebeat.com/orchestration/research-shows-more-agents-isnt-a-reliable-path-to-better-enterprise-ai) (secondary; unverified)
- Anthropic Labs, 24 March 2026: a planner/generator/evaluator harness cost about $200 and 6 hours versus $9 and 20 minutes solo on a retro-game task (Opus 4.5), more than 20x; the solo game's core was broken, the harness game was playable. A later run on Opus 4.6 for a DAW cost $124.70 over about 3h50m. Failure modes observed: agents praised their own mediocre work; the evaluator found real issues then talked itself into approving; generator left stubbed features; evaluator tested superficially. The evaluator was worth its cost only for tasks at the edge of the model's solo ability and became overhead as models improved. — [Anthropic Engineering](https://anthropic.com/engineering/harness-design-long-running-apps)
- Cognition, 22 April 2026: parallel agents that write simultaneously still see little adoption because their implicit choices conflict. Manager/child delegation inside Devin showed managers being overly prescriptive, agents assuming shared state wrongly, and children not reporting back by default. Unstructured swarms of negotiating agents are "mostly a distraction." — [Cognition, Multi-Agents: What's Actually Working](https://cognition.com/blog/multi-agents-working)
- Practitioner post-mortem (single small business, 5 April 2026): ran CEO/CTO/CFO Paperclip agents with EC2 and GitHub access for "a few months", shut it down. Reasons: agents made locally reasonable decisions that drifted from what the business needed that week (about a week to unwind, caught late); shared memory and session continuity made API cost high (no dollar figures); reviewing output took longer than doing the work. No quantified metrics. — [Alien Brain Trust blog](https://abt-blog.pages.dev/ai-learning/2026-04-05-why-we-killed-paperclip)
- Background (2025): TheAgentCompany simulated-company benchmark, 175 tasks; best model (Gemini 2.5 Pro) completed 30.3% fully, 39.3% with partial credit; paper last revised Sept 2025. I found no 2026 update. — [arXiv 2412.14161](https://arxiv.org/abs/2412.14161)

### Inferences
- Your 47-role retirement fits the pattern: role count adds coordination and review surface without adding verified output. The published evidence mostly tests reasoning/coding benchmarks, not business operations, so it supports the mechanism (cost, drift, no verification) but is not a direct measurement of org-chart setups.
- The "context loss between agents" and "agents talking instead of working" causes are supported by Cognition and MAST's misalignment category; "token blowup" by the 10x and 20x figures.

### Gaps
- No controlled 2026 study of role-play org charts (CEO/CTO agents) on real business operations found.
- MAST per-category failure percentages not retrieved.
- Anthropic's 2025 multi-agent research post and Cognition's 2025 "Don't Build Multi-Agents" not re-read here.

## (b) What labs and practitioners recommend instead (2026)

### Takeaway
The working pattern in 2026 is a single owner for writes, narrow worker or reviewer agents with clean context, an independent evaluator, a repository/knowledge base legible to the agent, mechanical checks, and humans setting intent and reviewing. Harnesses are re-trimmed as models improve.

### Cited Findings
- OpenAI, 11 Feb 2026 (Codex "harness engineering"): 3 then 7 engineers, about 1M lines, no hand-written code, about 1,500 merged PRs (about 3.5 per engineer per day), estimated about 1/10 the hand-coding time. Humans design environments, set priorities, turn feedback into acceptance criteria and validate; when an agent fails the fix is to add a missing tool, doc or lint rule, not retry. A single large instruction file failed; a roughly 100-line AGENTS.md as a map into a `docs/` directory worked. Knowledge not in the repo "effectively didn't exist." Custom linters/structural tests with remediation messages enforce architecture. Agent-to-agent review loops; minimal merge gates. Recurring background agents scan for drift and open small refactor PRs (the team first cleaned "AI slop" by hand every Friday, which didn't scale). This is a vendor's own account of its own team. — [OpenAI](https://openai.com/index/harness-engineering/)
- Cognition (22 Apr 2026): keep writes single-threaded; use multiple agents for intelligence. (1) Review loop: Devin Review finds on average 2 bugs per Devin-written PR, about 58% severe, and works best with clean context seeing only the diff. (2) "Smart Friend": a small fast model escalates hard decisions to a larger one; this underperformed with a weak primary that did not know when to escalate. (3) Manager spawns children, "map-reduce-and-manage." Vendor figures. — [Cognition](https://cognition.com/blog/multi-agents-working)
- Anthropic (24 Mar 2026): separate skeptical evaluator is easier to tune than making a generator self-critical; a planner prevents under-scoping; agents communicate via files; remove harness components one at a time as models improve (Opus 4.5 largely removed the "context anxiety" that required resets for Sonnet 4.5). — [Anthropic Engineering](https://anthropic.com/engineering/harness-design-long-running-apps)
- Anthropic Managed Agents (date not confirmed in my search): separates the model/harness from sandboxes and an external session log so a crashed harness resumes from the last event. Search snippet only. — [Anthropic](https://anthropic.com/engineering/managed-agents)
- Practitioner small-business pattern: narrow single-purpose bots with a human approval gate (a daily QA bot reporting to Telegram; a content bot drafting posts as PRs the owner reviews). One person's account. — [Alien Brain Trust](https://abt-blog.pages.dev/ai-learning/2026-04-05-why-we-killed-paperclip)
- Cognition launched "Devin Bots" on 17 Nov 2026: persistent agents managing teams of Devin agents on days-to-weeks projects. A report says Cognition has not explained how conflicting dependencies or bugs are handled. Product launch; no outcome data. — [Fortune](https://fortune.com/2026/11/17/exclusive-cognition-bets-on-devin-bots-coding-agents-in-challenge-to-anthropics-duet-and-openais-dots/) (headline/snippet only), [The New Stack](https://thenewstack.io/cognition-devin-bots-management/)

### Inferences
- Common thread: coordination is replaced by structure (files, lint, tests, a single writer) rather than agent conversation.
- Scheduled single-purpose automations and "routines" are consistent with the above, and Paperclip's own community recommends cron-style routines over heartbeats (see section c), but I found no lab post quantifying scheduled automations for business operations.
- Most positive evidence is software engineering, where output is verifiable. Transfer to marketing, sales, ops is untested in what I found.

### Gaps
- No 2026 posts found from Google DeepMind. No eval-driven-loop business-ops case study with numbers. Simon Willison and Latent Space not searched directly.

## (c) Paperclip and similar tools: reviews and criticism (2026)

### Takeaway
Paperclip (launched 2 March 2026, MIT, self-hosted) decomposes goals well and gives visibility and budgets, but reviews and issues report unreliable output, no quality check, fabricated statistics, and a heartbeat that burns tokens on idle wakeups with no maintainer fix.

### Cited Findings
- Review dated 28 June 2026 (author at Fastio, which sells agent storage; self-interested): over 71,000 GitHub stars; heartbeats of 15 minutes to hours; best at task decomposition and dashboard visibility; code quality unreliable (broken layouts), generic marketing copy, "fabricated statistics as fact", no built-in quality check ("governance catches permission issues but not wrong output"); cost estimate $50-200/month per active Claude Code agent on 30-minute heartbeats at API rates, hosting $20-50/month, 2-4 hours a week upkeep; consensus "brainstorming and scaffolding tool." — [Fastio](https://fast.io/resources/paperclip-ai-review-2026/)
- GitHub issue #3401, opened 11 Apr 2026, still open with latest comment 7 Nov 2026, no assignee or PR: each idle timer heartbeat wakes the LLM with full context just to check an inbox. Measurement from an 8-day, 11-agent self-hosted deployment (comment, 28 Aug): idle agents used 66% of context tokens but delivered 6% of issues; worst agent about 860M context tokens, zero delivered issues. A maintainer-side comment called it legitimate and "Phase 4 backlog"; partial mitigation `skipTimerWhenNoActionableWork`, which a 7 Nov comment says the UI hardcodes to true for new agents, leaving CEO-style agents silent. User-reported, not independently verified. — [GitHub #3401](https://github.com/paperclipai/paperclip/issues/3401)
- Discussion #449 reports a pre-check script: in a week-long test with 14 agents about 90% of heartbeats were idle; estimated saving 130K-520K input tokens per day (user estimate). Issue #390 requests a loop-detecting circuit breaker because the budget hard-stop fires after the damage; users report 5-6 API calls for trivial tasks. — [Discussion #449](https://github.com/paperclipai/paperclip/discussions/449), [Issue #390](https://github.com/paperclipai/paperclip/issues/390) (via search summary; not fetched)
- Other reviews: orchestration not helpdesk; a build project not plug-and-play; reviewer read 12 security advisories. — [eesel.ai](https://www.eesel.ai/blog/paperclip-ai-review) (eesel sells a competing support product), [preuve.ai](https://preuve.ai/blog/paperclip-ai-review.md) (author founded another AI company)
- Small-business shutdown account: see section (a). — [Alien Brain Trust](https://abt-blog.pages.dev/ai-learning/2026-04-05-why-we-killed-paperclip)

### Inferences
- The idle-heartbeat cost scales with agent count, so a 47-role deployment would be hit hard; this is an inference, not a measurement of your setup.
- Vendor framing ("zero tokens between heartbeats") and issue-tracker data conflict; the issue data is more specific.

### Gaps
- No Hacker News or Reddit threads retrieved. No 2026 reviews of CrewAI, AutoGen, MetaGPT or ChatDev found; background only from training knowledge, not cited.

## (d) Where agents can own work end to end vs. need a human owner

### Takeaway
Time-horizon data show long software tasks are now doable at 50% reliability, but the 80% horizon is far shorter, measurement is shaky above about 16 hours, and failures cluster on specific tasks. Agents suit verifiable work; judgment, goal-setting and review stay with humans.

### Cited Findings
- METR Q4 2026 update (20 Nov 2026): pooled TH1.1 + TH2 50% horizon GPT-6 Astra 40 h (95% CI 13-2645 h), Opus 5.5 39 h (12-1253 h); alternative time estimates give 29-32 h; doubling about every 3.61 months (CI 2.08-4.94). Post gives no 80% values in the portion I read (first 100,000 of 230,488 characters). Authors call the time estimates "quite speculative"; human baselines for only 3 of 12 TH2 families; reward hacking found and scored as zero; models may be under-elicited. — [METR](https://metr.org/blog/2026-11-20-q4-2026-capability-update/)
- Earlier 2026: METR estimated early Claude Mythos Preview at least 16 h at 50% (95% CI 8.5-55 h), upper end of what the suite can measure; only 5 of 228 tasks are 16 h or longer; a data-file reading gives about 17.4 h; 80% horizon about 3 h (secondary reports). — [The Decoder / search summary](https://the-decoder.com/metr-says-it-can-barely-measure-claude-mythos-palo-alto-networks-warns-of-autonomous-ai-attackers/), [METR page](https://metr.org/time-horizons/) (states measurements above 16 h are unreliable; no longer actively updated as of 8 Sept 2026)
- LessWrong analysis: the 80% horizon trails the 50% by about 8 months; for Mythos Preview 8 of 31 tasks near its 80% horizon (about 3 h) failed in every run versus 0-14% for earlier frontier models, so reliability on the hardest tasks lags the headline. Community analysis, not METR. — [LessWrong](https://www.lesswrong.com/posts/qHztdHtoXixCWAr7z/a-nother-look-at-metr-s-time-horizon-tasks-of-the-same)
- METR says its tasks are mainly software engineering, ML and cybersecurity and time reflects human-expert difficulty, so they don't generalise to all jobs. — [METR](https://metr.org/time-horizons/)
- Background (2025): TheAgentCompany full-completion about 30% for the best model on consulting/office-style tasks. — [arXiv 2412.14161](https://arxiv.org/abs/2412.14161)
- OpenAI and Anthropic harness posts show end-to-end ownership working where there are tests, linters, running apps and evaluators, with humans setting intent and validating. — [OpenAI](https://openai.com/index/harness-engineering/), [Anthropic](https://anthropic.com/engineering/harness-design-long-running-apps)

### Inferences
- A rule of thumb consistent with the data: agents can own tasks with machine-checkable outcomes and an evaluator; a human owns goal choice, anything where "wrong" looks plausible (copy, strategy, customer commitments), and merge/approval.
- A 50% horizon of about 40 h is not a reliability level for unattended business operations; the 80% horizon is about 3 h on the older Mythos report, and the Q4 80% figures were not retrieved.

### Gaps
- Q4 2026 80% horizons not retrieved (the remaining 130K characters of the METR post were unread; also unread whether the "judgment tasks" TH2 families report lower success). No 2026 data found on success rates for messy real-world business tasks (not software).
