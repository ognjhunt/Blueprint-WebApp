# Robot learning: state of the art and the "robotics solved in 6-18 months" claim (as of 2026-12-15)

Notes for the report writer. Every number is the company's own claim unless marked "independent". Most primary company pages (pi.website, deepmind.google) returned errors or were not reachable, so many figures come from trade press quoting the company; this is marked. Searches ran 2026-12-15.

## 0. The trigger: what OpenAI "Skydive" actually is, and what was said in the last 24 hours

### Takeaway
Skydive (released 2026-12-14) is a ChatGPT desktop computer-use product, not a robotics model. Its robotics link is one informal demo by the CEO of Tutor Intelligence: it put one block in a box in about 66 seconds through a button interface. I could not confirm a wave of credible "robotics solved in 6-18 months" posts. I found one fringe post and Hacker News comments. Jack Clark's 2027 remark is real in substance, but I could only read it in secondary coverage.

### Cited Findings
- OpenAI's own page, dated 2026-12-14: Skydive is an interface in the ChatGPT macOS desktop app that "turns words into actions". It sees the screen and clicks and types in real time. The page does not mention robots. It is 17x faster (Default tier) or 26x faster (Fastest tier) than existing ChatGPT computer use. On OSWorld 2.1, average time per task fell from about 11 minutes to about 2 minutes at similar accuracy; the median human time is 1.6 hours per task. It is built on the GPT-6 family. Rollout is to Pro users outside the EEA, Switzerland and the UK, and to Business Premium users. (Company claim.) — [OpenAI, "Meet Skydive"](https://openai.com/index/meet-skydive/); [SiliconANGLE, 2026-12-14](https://siliconangle.com/2026/12/14/openai-launches-skydive-a-faster-real-time-way-for-chatgpt-to-operate-a-mac/)
- Josh Gruenstein, CEO of Tutor Intelligence, posted: "Skydive is a robot foundation model! If you can take in video and generate computer use actions at 5hz, you can probably control a robot ... Skydive can zero-shot control our robots on a simple task from a voice instruction." — [X post](https://x.com/joshgruenstein/status/2132690652102037679)
- Demo details:
  - Setup: four camera feeds and on-screen buttons (forward, back, left, right, up, down, gripper open or close); each press moves the arm 40 mm.
  - Task: put an orange block into a box. It succeeded on the first attempt in about 66 seconds.
  - Coverage says it would likely fail at force-control or fine-motor tasks and is "far from being ready for factory use".
  — [KuCoin/MarsBit, 2026-12-15](https://www.kucoin.com/news/flash/openai-skydive-controls-real-robotic-arm-in-66-seconds); [TokenPost](https://www.tokenpost.com/news/technology/75414)
- Reaction: a post from @zephyr_z9 claims "OpenAI will solve robotics within 6 months", citing Skydive and "Astra 6.3". A Hacker News commenter said real-time robotics through LLMs is "likely possible within the next 1-2 years". I could not open the zephyr post itself; it is reported in a search summary. — [Hacker News thread](https://news.ycombinator.com/item?id=50895017)
- Jack Clark (Anthropic co-founder), per coverage of a Sky News interview and an X post: 2027 will "feel like 10 times this year"; "We now have signs that AI is about to do to science and robotics what it has done with coding." The Yahoo page returned 403, so I could not read the original wording. — [Yahoo Tech](https://tech.yahoo.com/ai/claude/articles/anthropic-co-founder-ai-10-151748474.html); [WorldAttention](https://worldattention.com/stories/jack-clark-2027-ai-science-and-robotics-forecast-0481ae1a61)
- Context that supports the "general models run robots" thesis: on 2026-11-13 Fortune reported that OpenAI folded its standalone robotics team into core research and Applied. OpenAI's stated reason was that general models such as GPT-6 Astra "can be applied to robots directly". A first public humanoid demo is still targeted for 2027. OpenAI staff disputed the word "disbanded" and pointed to 15 open robotics roles. — [Humanoids Daily](https://www.humanoidsdaily.com/news/openai-robotics-team-reorganized-gpt-6-astra); [N Globe](https://nglobenews.com/en/article/us-openai-disbands-robotics-team-gpt6-astra-2026-11-14)
- GPT-6 Astra (launched 2026-09-03) driving robots, as reported. Most of the strong numbers are from simulation.
  - RoboCurve: 95% on gross pick-and-place, but only 2 of 20 precision insertions.
  - MolmoSpaces (200-episode subset): 70.5%.
  - NVIDIA study (simulated): an Astra-based agent scored 74.8% against 51.0% for the best specialist robot models.
  - Two-arm tasks: Astra plus a learned policy raised success from 26% to 48%.
  - Anthropic reported its own top general model at 64.9% on the RoboDojo two-arm simulation, against 29.8% for Astra in Anthropic's own runs.
  - Google said on 2026-11-17 that its general model Gemini 4 Hydrogen beats its dedicated Gemini Robotics ER 2.
  — [Humanoids Daily](https://www.humanoidsdaily.com/news/openai-robotics-team-reorganized-gpt-6-astra)
- Guanya Shi (CMU), via Fortune: OpenAI sees robotics as "no longer a special problem", but small on-robot models still matter because frontier models are slow and run in the cloud. Russ Tedrake (MIT): robot companies keep a data advantage from deployed fleets. — [Humanoids Daily](https://www.humanoidsdaily.com/news/openai-robotics-team-reorganized-gpt-6-astra)

### Inferences
- The real signal in the last 24 hours is narrower than "robotics solved". Frontier general models that take in streaming video can now drive an arm at coarse level with no robot-specific training. That collapses the time to a first demo, not the time to 99.9% production reliability. (Inference.)
- Two converging trends matter for planning: (a) frontier multimodal models as high-level controllers and planners; (b) dedicated learned policies (VLAs) for low-level motion. Precision insertion and force control remain weak for (a). (Inference from the Astra numbers.)

### Gaps
- I could not verify a large volume of credible "solved in 6-18 months" posts in the last 24 hours. Only one fringe claim and Hacker News comments were found.
- I could not read Jack Clark's original interview or post.

## 1. Latest generalist policies and their measured performance

### Takeaway
On their own chosen tasks, leading models report about 90%+ success on tasks they were trained on. They report about 50-80% on new tasks or new robots with zero or one demonstration, rising to about 83-96% after minutes to weeks of task data. The best endurance claims are about 50-200 hours of autonomous package sorting (Figure) and one-hour workflows (Dyna). Almost nothing is independently measured.

### Cited Findings

**Physical Intelligence (pi-0.6, pi-0.7, Pi API)**
- pi-0.7 (2026-04-16):
  - An air-fryer task rose from about 5% to about 95% success after roughly half an hour of plain-language coaching, with no new data.
  - First-attempt shirt folding on an unfamiliar UR5e arm matched experienced teleoperators.
  - The lead researcher declined to forecast deployment; it is described as a research model.
  — [TechCrunch](https://techcrunch.com/2026/04/16/physical-intelligence-a-hot-robotics-startup-says-its-new-robot-brain-can-figure-out-tasks-it-was-never-taught/); [Technology.org](https://www.technology.org/2026/04/17/physical-intelligences-%CF%800-7-robot-brain-tackles-tasks-it-was-never-trained-on/)
- pi-0.7 headline rates conflict between sources:
  - A paper-based reading gives seen tasks often above 90% and unseen tasks or unseen task-robot pairs at 60-80%. It says the widely repeated 85-90% figure is not in the paper.
  - Another summary gives 82.1% on trained tasks and 47.3% on held-out tasks (unverified).
  — [DClaw analysis](https://dclawai.com/en/reports/physical-intelligence-physics-ai-2026/); [claru.ai](https://claru.ai/blog/pi-0-7-steerable-emergent-robot-capabilities)
- pi-0.6 at Ultra: 96.4% autonomy for one reported full customer packing shift, which "describes the reported shift, rather than a guarantee across its fleet". Fine-tuning on Ultra's field data raised packing throughput, but no units per hour were published. Ultra says it has packed more than 500,000 orders across New York, Georgia, New Jersey and Texas. — [Humanoids Daily, 2026-10-09](https://www.humanoidsdaily.com/news/ultra-50-million-series-a-warehouse-robots-physical-intelligence)
- Pi API beta (2026-10-13): outside teams upload robot data, fine-tune, and run cloud inference on their own robots. Price, limits and schedule were not disclosed. pi-0, pi-0-FAST and pi-0.5 weights are open (Apache-2.0). — [AI Insider](https://theaiinsider.tech/2026/10/14/physical-intelligence-opens-pi-api-beta-for-robot-model-training-and-deployment/); [PI blog](https://www.pi.website/blog/api-beta) (returned HTTP 429 when fetched)

**Google DeepMind Gemini Robotics 2.5 (about 2026-11-10)**
- Evaluated on more than 200 tasks.
- Success rates 30-100% higher and tasks 20-30% faster than Google's previous baselines.
- Safe task completion up 33% near obstacles and 43% near people.
- Runs Apptronik Apollo 2 (22-degree-of-freedom hand) and Franka Duo grippers, so one model spans two robot bodies.
- Mercedes-Benz pilot (Kecskemét, Sindelfingen): kitting metal parts from bins into trays at a reported 96% success, trial count not stated.
- Apptronik's CEO said the models "improved significantly within a few weeks of post-training".
- Released to partners only. All figures are Google's own.
— [The Decoder](https://the-decoder.com/google-deepminds-gemini-robotics-2-5-scores-96-percent-sorting-metal-parts-in-a-mercedes-benz-assembly-pilot/); [Interesting Engineering](https://interestingengineering.com/ai-robotics/google-gemini-robotics-2-5-humanoid-factory-trial)

**Generalist AI GEN-1.5 (2026-08-21/24)**
- One 3-12 second demonstration gave 59% average success (±10%) across 10 tasks, with no gradient updates.
- Ten gradient steps on about 5 minutes (about 50 demonstrations) per task gave 83% (±9%).
- Pretrained over more than 8 months on more than 500,000 hours of real data, with no simulation.
- No technical paper and no external access; the test tasks are described as relatively simple.
— [MarkTechPost](https://www.marktechpost.com/2026/08/24/generalist-ai-releases-gen-1-5-a-robot-foundation-model-that-learns-new-tasks-from-one-3-12-second-demo/); [TechTimes](https://www.techtimes.com/articles/325174/20260821/generalist-ai-gen-15-learns-new-robot-tasks-single-demo-no-retraining.htm)

**Skild AI (Skild Brain, S1)**
- 96% on seen tasks and 66% on new tasks after one demonstration video (company claim).
- More than $100M annual recurring revenue about 10 months after first deployment, with 60+ customers (8 at the start of 2026).
- About 90% of revenue is manipulation.
- Sells robots as a service and reportedly charges 60-70% of the value each robot creates.
- Named work: Foxconn and NVIDIA server assembly, Sumitomo wire harnesses.
— [Silicon UK](https://www.silicon.co.uk/ai-2/skild-ai-revenue-631503); [AI Magazine](https://aimagazine.com/news/skild-ai-omni-bodied-robot-brain-passes-us-100m-arr); [PivotNews](https://pivotnews.ai/five/skild-ai-puts-its-robot-brain-at-more-than-60-customers)

**Figure (Helix 02)**
- Endurance runs, all the company's own claims and reported differently across outlets:
  - 50 continuous hours, about 50,000 package sorts, about 3 seconds per package ("roughly human parity"), "zero teleoperation", per CEO Brett Adcock (about 2026-05-15).
  - Later runs reported as 191 hours and 238,000 packages, and as 200 hours and about 250,000 packages.
  - Unknown: error or jam rate, physical resets, and whether the site was modified.
  — [AI Weekly](https://aiweekly.co/alerts/figure-ai-helix-02-runs-50-hours-autonomous-zero-teleoperation); [AlphaSignal](https://alphasignal.ai/news/figure-ai-s-helix-02-robots-sort-238-000-packages-over-191-autonomous-hours); [Venture Atlas](https://www.ventureatlas.org/company/figure-ai)
- BMW Spartanburg pilot (Figure 02): about 1,250 operating hours over 10 months, 30,000+ X3 production runs supported, 90,000+ parts handled (BMW account, February 2026). — [Humanoids Daily](https://www.humanoidsdaily.com/robots/figure)

**Dyna Robotics (Dyna-2.1, Taku)**
- Released 2026-09-29 with an uncut, about one-hour autonomous hotel-laundry workflow.
- Three layers: a vision-language model planner, the Dyna-2 policy, and a 100 Hz whole-body controller.
- One run only, with no success rate or throughput. Customer-site deployment is "the next milestone".
- Earlier Dyna-2 napkin task: about 95 napkins an hour, 93% passing quality checks (third-party summary).
— [Humanoids Daily](https://www.humanoidsdaily.com/news/dyna-taku-dyna-2-1-autonomous-laundry); [Latent Space](https://swyx.substack.com/p/dyna)

**NVIDIA GR00T**
- GR00T N2 / "GR00T 2", a world-action model, was previewed at GTC on 2026-03-16 and presented at CoRL on 2026-11-09. NVIDIA claims more than 2x the success of leading VLAs on new tasks in new places.
- Secondary coverage: 95% on a 50-task benchmark after five demonstrations per task (unverified against NVIDIA).
- No weights on Hugging Face as of 2026-12-09. GR00T 1.7 is available under a commercial license.
— [THG News](https://thehumanoidgroup.com/news/article/nvidia-gr00t-n2-preview-gtc-2026); [physicalailab.io](https://physicalailab.io/en/nvidia-groot-n2-vs-n17/)

**Toyota Research Institute (Large Behavior Models)**
- Pretraining cut the task data needed by about 3-5x, trained on about 1,700 hours.
- Pretraining alone, without task fine-tuning, did not consistently beat single-task models.
- A co-training study reached 90.2% average completion on long dexterous tasks with 200 demonstrations.
- TRI spinout Walden is deploying at Toyota plants.
— [Robotics & Automation News (2025)](https://roboticsandautomationnews.com/2025/07/14/toyota-research-institute-unveils-breakthrough-in-large-behavior-models-that-requires-80-percent-less-data/93039/); [alphaXiv 2602.01067](https://www.alphaxiv.org/abs/2602.01067); [Xenospectrum](https://xenospectrum.com/en/walden-robotics-toyota-lbm-factory-deployment/)

**Sunday Robotics (Memo)**
- About 10 million household episodes from more than 500 homes, collected with a roughly $200 glove; 2,000+ gloves distributed.
- Claims about 90% success on complex tasks (unverified). Home only.
— [Korthos](https://korthosrobotics.com/research/sunday-emerges-from-stealth-with-memo-a-home-robot-trained-on-10-million-household-episodes); [Humanoids Daily](https://www.humanoidsdaily.com/news/sunday-unveils-memo-a-wheeled-domestic-robot-that-learns-from-200-gloves)

**1X (NEO)**
- No verified customer delivery as of late November 2026.
- Remote "Experts" supervise unfamiliar tasks; about 60-70% autonomy (vendor estimate, unverified).
— [1X order page](https://www.1x.tech/order); [The Planet Tools](https://theplanettools.ai/blog/1x-neo-first-consumer-humanoid-dated-priced-teleop-caveat-may-2026)

**Tesla Optimus**
- First-generation lines installed at Fremont (Q2 2026 filing).
- Secondhand reports of hundreds of units a week by August are unverified.
- No evidence of autonomous production work; first units are reportedly for data collection, with external customers around end-2027.
— [Tesla 10-Q](https://www.sec.gov/Archives/edgar/data/0001318605/000162828026066775/tsla-20260930.htm); [packetnebula](https://packetnebula.com/articles/tesla-optimus-v3-production-unrevealed-robot/); [optimusk.blog](https://optimusk.blog/blog/tesla-optimus-production-timeline/)

**OpenAI**
- Robotics division announced 2026-05-31 and reorganized 2026-11-13. Humanoid demo targeted for 2027. Builds its own actuators. No robot product. (See section 0.)
— [TechTimes](https://www.techtimes.com/articles/329197/20261019/openai-confirms-humanoid-robot-2027-demo-competing-companies-it-once-backed.htm)

### Inferences
- Running one model on several robot bodies is now normal: Gemini (Apollo and Franka), pi-0.7 (UR5e transfer), Skild ("omni-bodied").
- On their own tasks, new-task success with little or no data sits around 50-80%. That is two or more "nines" short of production.

### Gaps
- No independent audit of any headline number above.
- No published speed-versus-human ratio except Figure's "about 3 s per package" and Gemini's "20-30% faster than our last model".

## 2. What changed in the second half of 2026

### Takeaway
Three things happened. Frontier general models started driving robots directly. Data and fine-tuning costs fell further (one-demonstration prompting, APIs). Robot companies began earning real revenue. Reliability evidence is still single runs reported by the companies themselves.

### Cited Findings
- Jul-Oct 2026: frontier multimodal models directly controlling real arms on six RoboDojo tasks improved with a 53.9-day performance doubling time. Best execution rate rose 4.4x and lowest cost fell 6.2x. The models are still "not yet precise or efficient enough to complete them within a practical action budget." This is an arXiv workshop paper, independent of the vendors but small (9 models, 6 tasks, 4 months). — [Leet et al., arXiv 2610.25287, 2026-10-18](https://arxiv.org/abs/2610.25287)
- Releases and announcements:
  - 2026-08: GEN-1.5 (one-demonstration learning).
  - 2026-09-03: GPT-6 Astra; 2026-09-29: Dyna-2.1.
  - 2026-10-13: Pi API beta; 2026-10-09: Ultra $50M Series A.
  - 2026-11-09: GR00T 2; about 2026-11-10: Gemini Robotics 2.5.
  - 2026-11-13: OpenAI reorganization; 2026-11-17: Google says Gemini 4 Hydrogen beats its dedicated robotics model.
  - Skild passed $100M annual recurring revenue.
  - 2026-12-14: Skydive.
  — sources in sections 0 and 1
- Ken Goldberg (sceptic of the data-scaling path) shifted in November 2026. On "agentic robotics" (agents writing and testing robot programs): "It's a way forward that doesn't require any additional data ... My sense is that it's a true paradigm shift." — [Berkeley News, 2026-11-09](https://news.berkeley.edu/2026/11/09/recent-advances-in-ai-are-creating-a-paradigm-shift-for-robotics/)

### Inferences
- The center of gravity moved from "collect more teleoperation data" toward "general models plus a little task data plus self-improvement". That shortens customization time more than it raises reliability. (Inference.)

### Gaps
- Live RoboArena standings for H2 2026 were not retrieved.

## 3. Time to teach a new job at a customer site

### Takeaway
Claims range from minutes of demonstrations (GEN-1.5, Skild, GR00T 2) to weeks of post-training (Gemini at Mercedes). In commercial practice it is still roughly 30-40 days from contract to production (Tutor Intelligence). It is falling, but the demonstration-count gains have not yet shown up as shorter commercial lead times.

### Cited Findings
- GEN-1.5: one 3-12 s demonstration gives 59%; about 50 demonstrations (5 minutes) give 83%. — [MarkTechPost](https://www.marktechpost.com/2026/08/24/generalist-ai-releases-gen-1-5-a-robot-foundation-model-that-learns-new-tasks-from-one-3-12-second-demo/)
- Skild: 66% on new tasks after one demonstration video. — [Silicon UK](https://www.silicon.co.uk/ai-2/skild-ai-revenue-631503)
- GR00T 2: 95% after five demonstrations per task (secondary, unverified). — [physicalailab.io](https://physicalailab.io/en/nvidia-groot-n2-vs-n17/)
- pi-0.7: about 30 minutes of language coaching took one task from 5% to 95%. — [Technology.org](https://www.technology.org/2026/04/17/physical-intelligences-%CF%800-7-robot-brain-tackles-tasks-it-was-never-trained-on/)
- Gemini Robotics 2.5 at Mercedes: "improved significantly within a few weeks of post-training". — [The Decoder](https://the-decoder.com/google-deepminds-gemini-robotics-2-5-scores-96-percent-sorting-metal-parts-in-a-mercedes-benz-assembly-pilot/)
- Tutor Intelligence: median of about 40 days from signing to production (own pricing page). Other coverage says delivery 30 days after signing and running one day after delivery, and that the latest Cassie "can be deployed in two days". — [Tutor pricing](https://tutorintelligence.com/pricing); [Automated Warehouse](https://www.automatedwarehouseonline.com/tutor-intelligence-raises-34m-scale-warehouse-robot-fleet/); [Robotics International](https://www.roboticsintl.com/article/tutor-intelligence-deploys-robot-foundation-models-in-second-gen-warehouse-fleet)
- TRI: pretraining cuts task data 3-5x. — [alphaXiv](https://www.alphaxiv.org/abs/2602.01067)
- Robot.com's process: site visit, then lab data capture, then onsite teleoperated data capture, then autonomy. — [Robot.com](https://www.robot.com/r-noid)

### Inferences
- The bottleneck in time to production is moving from data collection to integration, safety sign-off and reliability tuning. (Inference.)

### Gaps
- No published industry series of time-to-production over time; no rate of decline can be computed.

## 4. What remains hard, and how it maps to common arm jobs

### Takeaway
Reliability (from 95% to 99.9%), precision insertion and force control, fine dexterity, and safety near people remain the hard parts. Pick-and-place, packing, sorting, kitting and palletizing are closest. Laundry folding and food portioning have working deployments with caveats. Precise assembly and multi-fingered dexterity are furthest away.

### Cited Findings
- Practitioner guides put the production bar at about 99.9%, while current VLAs reach about 60-80% in the real world. This is a commonly cited target, not a verified standard. — [Robo2U guide](https://blog.robo2u.com/posts/foundation-models-vla-robotics-ultimate-guide/); [layernorm.dev](https://layernorm.dev/posts/robotics/3-vla-models/)
- Sergey Levine: reinforcement learning can "fine-tune those last few percentage points to make it go from 95 to actually 100%"; the last stretch "requires not just really good models, but also new innovations in technology." — [Developing.dev, 2026-08-24](https://www.developing.dev/p/sergey-levine-current-state-of-humanoid)
- Precision: GPT-6 Astra succeeded on 2 of 20 precision insertions against 95% on gross pick-and-place. — [Humanoids Daily](https://www.humanoidsdaily.com/news/openai-robotics-team-reorganized-gpt-6-astra)
- Long multi-step tasks: Dyna notes that each step needs about 99% success, or full-cycle success falls below 50% without a planner (secondary). — [Atlectica](https://atlectica.com/blog/autonomous-robot-task-automation/)
- Edge control rates of 10-20 Hz fall short of the 20-100 Hz that manipulation often needs (secondary). — [Robo2U](https://blog.robo2u.com/posts/foundation-models-vla-robotics-ultimate-guide/)
- Safety: Brooks says walking humanoids are "currently unsafe for humans to be close to", with danger "roughly cubicly proportional to the weight". Gemini 2.5 claims gains of 33% (near obstacles) and 43% (near people) in safe completion. — [Brooks scorecard 2026-01-01](https://rodneybrooks.com/predictions-scorecard-2026-january-01/); [The Decoder](https://the-decoder.com/google-deepminds-gemini-robotics-2-5-scores-96-percent-sorting-metal-parts-in-a-mercedes-benz-assembly-pilot/)
- Job by job, what is deployed:
  - Packing: Ultra/pi-0.6, 96.4% autonomy on one shift.
  - Package sorting: Figure, 3 s per package, 50+ hours.
  - Kitting: Gemini/Apollo, 96%.
  - Palletizing and case pick: Tutor, $14-18 per robot-hour.
  - Food placing: Chef Robotics, 150M+ servings (company counter).
  - Laundry folding: Weave, 2,000+ hours a week; Dyna, one-hour demo.
  — sources above; Chef and Weave from [reference list](docs/reference/ai-robot-deployment-companies.md) citing https://www.chefrobotics.ai/ and https://www.weaverobotics.com/business

### Inferences
- For bounded pick, place, pack and sort jobs with tolerance for occasional human help, learned policies are already commercial. The open question is the nines and the unit cost, not feasibility. (Inference.)
- Machine tending needing tight insertion and portioning by exact weight sit in between. (Inference.)

### Gaps
- No published per-job success-rate table from independent testing.

## 5. A METR-like trend for robots?

### Takeaway
No METR-style "task length doubles every N months" measure exists for robot manipulation. The closest is one small study showing frontier-model robot-control scores doubling about every 54 days in July-October 2026, a different and much noisier metric.

### Cited Findings
- METR software agents: the task-length horizon doubled about every 7 months (2019-2025); the post-2023 doubling is 131 days (Time Horizon 1.1, January 2026). A secondary report of a November 2026 update at about 3.6 months is unconfirmed. — [METR TH1.1](https://metr.org/blog/2026-01-29-time-horizon-1-1/); [pebblous (secondary)](https://blog.pebblous.ai/report/metr-time-horizon-eval-cost-2026-11/en/)
- Robots: a 53.9-day doubling of RoboDojo task performance (not task length). — [arXiv 2610.25287](https://arxiv.org/abs/2610.25287)
- RoboArena: distributed real-world evaluation on the DROID platform, running through December 2026. Its 2025 paper reported r=0.98 agreement with an oracle ranking. pi-0-FAST-DROID was strong on pick-and-place and cloth, weak on tools and multi-step tasks. — [RoboArena](https://robo-arena.github.io/); [arXiv 2506.18123](https://arxiv.org/abs/2506.18123)
- Proxy for horizon: autonomous run lengths went from a 24-hour napkin evaluation (Dyna-1, 99.4%) to 50-200 hour sort runs (Figure) and a one-hour multi-step workflow (Dyna-2.1). These are not comparable measurements. — [Humanoids Daily](https://www.humanoidsdaily.com/news/dyna-taku-dyna-2-1-autonomous-laundry); [AI Weekly](https://aiweekly.co/alerts/figure-ai-helix-02-runs-50-hours-autonomous-zero-teleoperation)

### Gaps
- No longitudinal benchmark gives a defensible robot doubling time. Any "robotics will follow coding" claim is extrapolation.

## 6. Experts: sceptics and optimists (dated)

### Cited Findings
**Sceptics**
- Rodney Brooks (2026-01-01):
  - "Deployable dexterity will remain pathetic compared to human hands beyond 2036."
  - "current learning based approaches to getting dexterous manipulation will not get there anytime soon."
  - Dexterous hands generally available not earlier than 2030; by 2040 "I hope!"
  - Suction grippers are "much better than any articulated robot hands" at bin picking.
  — [Brooks scorecard](https://rodneybrooks.com/predictions-scorecard-2026-january-01/)
- Yann LeCun (2026-05-18): VLAs "basically now being seen as a failure", scaling a "dead end"; a paradigm shift will be "completely obvious to people by early 2027"; "How is it that a 17-year-old can learn to drive in a dozen hours?" — [Humanoids Daily](https://www.humanoidsdaily.com/news/yann-lecun-predicts-paradigm-shift-in-robotics-by-2027-dismisses-llms-as-intrinsically-unsafe)
- Ken Goldberg: a "100,000-year data gap" (Science Robotics, August 2025). By November 2026 he had moved to calling agentic robotics "a true paradigm shift". — [TechXplore 2025](https://techxplore.com/news/2025-08-year-gap-robots-lag-ai.html); [Berkeley News 2026-11-09](https://news.berkeley.edu/2026/11/09/recent-advances-in-ai-are-creating-a-paradigm-shift-for-robotics/)

**Optimists**
- Sergey Levine (published 2026-08-24): wide deployment is "in the single-digit years rather than the double-digit years"; structured tasks "might be happening now or next year"; less structured ones "a few more years out, but probably not like a decade". His earlier median for a fully autonomous household robot was 2030 (Dwarkesh interview, pre-2026). — [Developing.dev](https://www.developing.dev/p/sergey-levine-current-state-of-humanoid); [Dwarkesh](https://www.dwarkesh.com/p/sergey-levine)
- Jim Fan (NVIDIA, about April-May 2026): a physical Turing test in "maybe 2 to 3 years"; 95% confident the full tech tree is reached by 2040. A critic notes NVIDIA sells the hardware involved. — [BigGo](https://finance.biggo.com/news/95faa1ffb96304d2); [Humanoids Daily](https://www.humanoidsdaily.com/news/the-great-parallel-nvidia-s-jim-fan-outlines-the-robotics-end-game-strategy)
- Jack Clark (December 2026): AI is "about to do to science and robotics what it has done with coding" (secondary). — [WorldAttention](https://worldattention.com/stories/jack-clark-2027-ai-science-and-robotics-forecast-0481ae1a61)
- Leopold Aschenbrenner's fund expects a robotics "ChatGPT moment" by 2027. — [Peradaban](https://peradaban.id/en/aschenbrenner-robot-labor-ai)

### Gaps
- I found no dated 2026 timeline quotes from Chelsea Finn, Karol Hausman or Pieter Abbeel.

## 7. Remote operators and interventions

### Takeaway
Most deployed "AI robots" still have humans in the loop. Published rates are sparse and come from the companies. The best numbers are pi-0.6 at 96.4% autonomy on one shift (about 1 intervention per 28 units of work, if measured per task) and Figure's "zero teleoperation" claims.

### Cited Findings
- pi-0.6/Ultra: 96.4% autonomy for one shift. At thousands of orders a day that means dozens to hundreds of interventions. — [Humanoids Daily](https://www.humanoidsdaily.com/news/ultra-50-million-series-a-warehouse-robots-physical-intelligence); [note.com analysis](https://note.com/kagawatomo/n/n43dab543a484?hl=en)
- Japanese convenience-store robots: one remote operator in Manila per about 50 robots, stepping in about 4% of the time. — [Six Degrees of Robotics](https://sixdegreesofrobotics.substack.com/p/the-geopolitics-of-teleoperated-robots)
- Planning ratios (vendor): one remote supervisor per 30-50 robots in a mature fleet and per 10-20 during rollout; about one intervention per robot-hour, rising to 3-4 during software releases. — [Adamo](https://adamohq.com/blog/scaling-managed-robot-teleoperation-for-robot-fleets-in-2026)
- Plus One Robotics: 3.8M interventions over 250M picks (about 1.5%). — [Evlo](https://evlo.ai/blog/human-in-the-loop-robotics-where-deployed)
- Teleoperation cost fell from about $340 to about $120 per operator-hour (2024 to early 2026; secondary, unsourced). — [Evlo](https://evlo.ai/blog/5-trillion-robotics-boom-nobodys-talking)
- Business models that rely on remote help: Avatar Robotics ("operators step in when AI isn't ready yet"), Formic ("teleoperation intervention as necessary"), 1X Experts. — [reference list](docs/reference/ai-robot-deployment-companies.md)

## 8. Cost of running the models

### Cited Findings
- On NVIDIA Jetson AGX Thor, per-call latency ranges from 77 ms (X-VLA) to 6.3 s (VLA-0). Parameter count barely correlates with latency. — [VLA-HWBench, arXiv 2610.34717](https://arxiv.org/html/2610.34717)
- pi-0.5 on Thor: about 72-132 ms in BF16, about 41-49 ms in FP8, and 26 ms with the APXInf engine (third-party). — [GPTS24](https://www.gpts24.com/en/news/open-source-apxinf-hits-38hz-on-jetson-thor-closing-the-robot-deployment-latency-gap); [dexorarobotics](https://dexorarobotics.com/vla-hardware-benchmark)
- Server inference over WiFi can beat on-device Thor: pi-0 at 38.7 ms on an RTX 4090 over WiFi 6, against 52.6 ms on Thor (roofline estimates). — [VLA-Perf](https://arxiv.org/html/2602.18397v1)
- Frontier general models are slow and cloud-only (Guanya Shi). Execution cost fell 6.2x in Jul-Oct 2026 for frontier-model robot control. — [Humanoids Daily](https://www.humanoidsdaily.com/news/openai-robotics-team-reorganized-gpt-6-astra); [arXiv 2610.25287](https://arxiv.org/abs/2610.25287)
- Prices customers see: Tutor $14-18 per robot-hour; CloudChef from $12 an hour; Agility about $8,500 a month plus about $25,000 deployment (from a filing). — [reference list](docs/reference/ai-robot-deployment-companies.md)

### Gaps
- No public per-hour inference price (the Pi API has none).

## 9. Verdict on "a non-dexterous arm job at human speed and accuracy by mid-2027 to mid-2028"

### Takeaway (source-supported where cited; the rest is inference)
- **Likely.** For bounded pick, place, pack, sort, kitting and palletizing jobs, learned-policy arms will reach roughly human speed with at least 95-97% autonomy and remote help covering the rest. Customization will take days rather than months.
  - Basis: 96.4% on a packing shift, 96% kitting, about 3 s per package, minutes of demonstrations for 83-95% on new tasks.
- **Uncertain.** "Nearly any" non-dexterous job, unattended, at 99.9% across varied sites. Long multi-step jobs without a human for a full shift. Precision insertion in machine tending.
  - Basis: no independent 99.9% evidence; 2 of 20 precision insertions for Astra; one-run demonstrations; Levine's "95 to 100%" needs new innovations.
- **Unlikely in this window.** Fine multi-fingered dexterity at human level (Brooks: beyond 2036). Humanoids safe to walk near people at scale. Zero remote operators across the fleet.
- **Hardware.** The binding constraint for this window is likely units and integration, not models. Evidence: Optimus is still ramping, 1X has no verified deliveries, Ultra and Skild do not disclose fleet counts, and Skild's revenue is concentrated in a few named customers. (Inference; no source gives total deployed learned-policy arm counts.)

### Gaps
- No total count of deployed learned-policy robots worldwide was found.
- No independent field reliability data for any vendor.
