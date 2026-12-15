# OpenAI "Skydive" (2026-12-14) and the "robotics solved in 6-18 months" claims

Research date: 2026-12-15. Every item below comes from a search result or page opened on that date. Several primary pages (Yahoo, FourWeekMBA, AGI Hunt) returned HTTP 403 and could not be opened. Where a quote comes only from a search-result summary, it is marked "(search summary, not opened)".

## 1. What OpenAI released as "Skydive", and how it relates to GPT-6.3 Astra

### Takeaway
Skydive is real and launched on 2026-12-14. It is **not a robotics product**. It is a voice- and text-controlled, real-time **computer-use** feature in the ChatGPT macOS desktop app. It watches the screen as continuous video and drives the mouse and keyboard. Its robotics link comes from a **third-party hack**: Tutor Intelligence's CEO had it press on-screen jog buttons to move a real robot arm through one block-into-box task. OpenAI itself made no robotics claim in the coverage I found.

### Cited Findings
- Launched 2026-12-14 (Monday, 11:00 AM PT livestream) as a feature of the ChatGPT desktop app that lets users control their computer by talking to OpenAI's models — [TechCrunch, 2026-12-14](https://techcrunch.com/2026/12/14/openais-skydive-offers-high-speed-voice-controlled-computer-use/); [VentureBeat](https://venturebeat.com/orchestration/openai-unveils-skydive-a-persistent-audio-visual-agent-that-controls-your-entire-computer-by-voice-in-near-realtime); [SiliconANGLE, 2026-12-14](https://siliconangle.com/2026/12/14/openai-launches-skydive-a-faster-real-time-way-for-chatgpt-to-operate-a-mac/); [The National, 2026-12-15](https://www.thenationalnews.com/future/technology/2026/12/15/openai-launches-skydive-as-fastest-way-for-ai-to-operate-a-computer/)
- Availability: macOS ChatGPT app only. Initially for ChatGPT Pro subscribers outside the EEA, UK and Switzerland, and for Business Premium customers globally. Windows, Enterprise and EU Pro come later, with no dates given — [VentureBeat](https://venturebeat.com/orchestration/openai-unveils-skydive-a-persistent-audio-visual-agent-that-controls-your-entire-computer-by-voice-in-near-realtime)
- Usage caps: about 5 hours/week on the $100/month plan and about 25 hours/week on the $500/month plan. Ari Weinstein (who leads frontier interfaces) called it a "bit compute-intensive to run" — [TechCrunch](https://techcrunch.com/2026/12/14/openais-skydive-offers-high-speed-voice-controlled-computer-use/)
- Underlying model: VentureBeat says Skydive "runs exclusively on GPT-6.1 Terra" and not on GPT-6.3 Astra. It quotes Sottiaux: "No, there are no plans to allow a model choice" — [VentureBeat](https://venturebeat.com/orchestration/openai-unveils-skydive-a-persistent-audio-visual-agent-that-controls-your-entire-computer-by-voice-in-near-realtime). Latent Space agrees ("based on GPT-6.1 Terra" per the livestream; Vals AI lists it as "GPT Skydive (6.1 Terra)") — [Latent Space AINews](https://latent.space/p/ainews-template-substack-style-6ccd999f58f86e89/). TechCrunch says only that the feature requires "a highly capable model like Astra", without saying it runs on Astra — [TechCrunch](https://techcrunch.com/2026/12/14/openais-skydive-offers-high-speed-voice-controlled-computer-use/). **This is a minor conflict. The weight of evidence says Terra.**
- Vendor-reported speed figures:
  - action response is 17x faster (Default tier) and 26x faster (Fastest tier) than the same model through ChatGPT's existing computer use;
  - up to 300 clicks per minute in "fastest" mode (Hanson Wang, research);
  - on OSWorld 2.1 it matches Terra's computer-use accuracy while finishing tasks more than 5x faster (about 2 minutes per task against about 11).

  Sources: [VentureBeat](https://venturebeat.com/orchestration/openai-unveils-skydive-a-persistent-audio-visual-agent-that-controls-your-entire-computer-by-voice-in-near-realtime); [TechCrunch](https://techcrunch.com/2026/12/14/openais-skydive-offers-high-speed-voice-controlled-computer-use/). Latent Space flags the speedups as vendor-reported — [Latent Space](https://latent.space/p/ainews-template-substack-style-6ccd999f58f86e89/)
- OpenAI staff quotes. Ryan Hileman: "I think we're entering a completely new era where we are now faster than the keyboard and mouse." Weinstein: "Skydive is a whole new interface for your computer." — [TechCrunch](https://techcrunch.com/2026/12/14/openais-skydive-offers-high-speed-voice-controlled-computer-use/); [VentureBeat](https://venturebeat.com/orchestration/openai-unveils-skydive-a-persistent-audio-visual-agent-that-controls-your-entire-computer-by-voice-in-near-realtime)
- Neither TechCrunch, VentureBeat nor Latent Space mentions robotics in OpenAI's launch material — same three sources.
- **Robot-arm demo (third party).** Josh Gruenstein, co-founder and CEO of Tutor Intelligence (an industrial robotics company), posted an unedited, real-speed video.
  - The task was "Put the block into the box", on a dual-arm robot. It took about 66 seconds and succeeded on the first try.
  - The team wrote no motion-control code. Skydive watched four camera feeds and clicked on-screen buttons for forward, back, left, right, up, down and gripper open/close.
  - Each press moved the arm 40 mm.
  - Gruenstein: "Skydive is essentially a foundational robot model." He argues that a model which can watch video and operate an interface about 5 times per second is enough for basic robot control.
  - The coverage says the setup would fail at force-control or fine-motor tasks and is not factory-ready.

  Sources: [KuCoin News flash, 2026-12-15 (from MarsBit)](https://www.kucoin.com/news/flash/openai-skydive-controls-real-robotic-arm-in-66-seconds); [EconoTimes](https://econotimes.com/OpenAI-s-Skydive-Guides-Dual-Arm-Robot-Through-66-Second-Task-1786766); [TokenPost](https://www.tokenpost.com/news/technology/75414); [Interesting Engineering](https://interestingengineering.com/ai-robotics/openai-skydive-chatgpt-desktop-control)
- GPT-6.3 Astra: announced Friday 2026-12-11 as OpenAI's flagship model, three days before Skydive. It is in ChatGPT, Codex and the API as `gpt-6.3-astra`.
  - It adds native audio and video perception and a "persistent mode" for long-running tasks.
  - Priced at $8/$40 per million tokens.
  - Artificial Analysis ranks it #2, 1 point behind the top-ranked model.
  - It came about a month after GPT-6.2 Astra, which drew criticism.

  Sources: [OpenAI](https://openai.com/index/introducing-gpt-6-3-astra/); [9to5Mac, 2026-12-11](https://9to5mac.com/2026/12/11/openai-gpt-6-3-astra-announcement/); [VentureBeat](https://venturebeat.com/ai/openai-launches-gpt-6-3-astra-with-native-audio-video-perception-and-24-hour-persistent-mode); [NewsBytes](https://www.newsbytesapp.com/news/science/openai-launches-gpt-6-3-astra-its-most-advanced-model-yet/story) (details via search summary; OpenAI page not opened in full)

### Inferences
- The "robotics" story is a reading by the robotics community, not an OpenAI claim. A fast, continuous video-in/action-out general model can crudely teleoperate an arm through a GUI. That is a signal about **latency and perception of a general model**, not a learned manipulation policy. It used 40 mm discrete jogs, with no force control and no dexterity.
- The two releases together (Astra 6.3 with native video and audio on 12-11, and real-time Skydive on 12-14) are what people point to as "the ingredients for robotics".

### Gaps
- I could not open OpenAI's own Skydive page or the original Gruenstein X post. The demo details come via crypto-news aggregators (KuCoin/MarsBit, TokenPost, EconoTimes), so they are only partly verified.
- No OpenAI robotics product, robotics benchmark or robotics statement tied to Skydive was found.

## 2. Who said robotics will be "solved" in about 6-18 months (2026-12-14 to 12-15)

### Takeaway
I could trace only a handful of such claims, and the loudest is from a pseudonymous X account. The specific "6-18 months" range could not be traced to any named researcher, founder or lab leader. The claim looks like **X-sphere extrapolation from one demo, not a consensus of robot-learning experts**.

### Cited Findings
- **@zephyr_z9** (pseudonymous X account; markets/AI commentary; no verified affiliation): post headlined "OpenAI will solve robotics within 6 months." It cites Skydive's low latency, a new audio model and Astra 6.3. Surfaced via Techmeme around 2026-12-14/15 — [Techmeme](https://www.techmeme.com/) (search summary, not opened; exact text and link not verified)
- **Josh Gruenstein** (CEO, Tutor Intelligence; robotics founder): "Skydive is essentially a foundational robot model." This is not an explicit timeline — [KuCoin](https://www.kucoin.com/news/flash/openai-skydive-controls-real-robotic-arm-in-66-seconds)
- **aravindr93** (X handle; probably Aravind Rajeswaran, a robot-learning researcher, but **identity not verified**): reportedly showed Skydive controlling a simulated robot and called latency "almost solved". He reportedly said pick-and-place and navigation are essentially solved *given* a specialised robotics model and faster internet — search summary of [AGI Hunt: "Full-duplex models nearly solve robot control…"](https://agihunt.info/en/p/1a2777b983cbb90921397d223a2) (page returned 403; not opened, so this is unverified)
- **"Prof" (@TheProfInvestor**, investor/hype account): "OpenAI just shocked the world with Skydive 🤯 … continuous screen perception" (about computer use, not a robotics timeline) — [X](https://x.com/TheProfInvestor/status/2132701214479659243)
- **Dan Shipper** (CEO of Every, which had early access): "I may not ever use a computer the same way again." This is about computer use, not robotics — [X](https://x.com/danshipper/status/2132552072709206345)

### Inferences
- What "solved" means here is narrow: slow, coarse, vision-guided pick-and-place, with control latency no longer the bottleneck. It does not mean dexterous, force-controlled, reliable, production-rate manipulation.
- I found no robot-learning lab leaders (Physical Intelligence, Google DeepMind Robotics, Skild, Figure) making a 6-18-month "solved" call in the 72-hour window. That absence is itself a signal.

### Gaps
- The search tools cannot enumerate X posts, so how widespread the claim is cannot be measured. Other posts making the claim may exist that I did not surface.
- Exact wording, dates and links for @zephyr_z9 and aravindr93 are unverified.

## 3. Pushback and sceptical arguments

### Takeaway
The pushback I found is mostly from press and commentators, not from named roboticists. It makes four points: the demo is coarse, there is no force control, the speed figures come from the vendor, and reliability matters more than speed.

### Cited Findings
- Each button press moved the arm 40 mm, which makes the setup "unsuitable for tasks requiring force control or highly precise movements". Skydive "lacks the precision required for industrial applications" — [KuCoin](https://www.kucoin.com/news/flash/openai-skydive-controls-real-robotic-arm-in-66-seconds); [EconoTimes](https://econotimes.com/OpenAI-s-Skydive-Guides-Dual-Arm-Robot-Through-66-Second-Task-1786766)
- The 17x and 26x speedups are vendor-reported and measured against OpenAI's own earlier computer use — [Latent Space](https://latent.space/p/ainews-template-substack-style-6ccd999f58f86e89/)
- @scaling01 said reliability, not speed, is the open question. In the ThursdAI live test (@thursdai_pod), Skydive opened Google when asked to win GeoGuessr and at first picked the wrong person (2026-12-14) — [Latent Space](https://latent.space/p/ainews-template-substack-style-6ccd999f58f86e89/)
- A general point from the literature: for continuous high-frequency manipulation, network latency and jitter can destabilise cloud-hosted control — [arXiv 2603.19418](https://arxiv.org/html/2603.19418) (via search summary)
- Hacker News discussion of the launch — [HN item 50895017](https://news.ycombinator.com/item?id=50895017) (not opened)

### Inferences
- The strongest technical counter is that clicking jog buttons at about 5 Hz is teleoperation by a VLM. Commercial manipulation needs continuous control, contact handling and high reliability over thousands of cycles, and none of these was shown.

### Gaps
- I found no named robot-learning researcher (such as Levine, Finn or Hausman) publicly rebutting the claim in this window.

## 4. Jack Clark on robotics and 2027

### Takeaway
The asker's recollection is close. In a **Sky News interview published 2026-12-15** (interviewer Rowland Manthorpe), Clark said: "We now have signs that AI is about to do to science and robotics what it has done within coding," and "Next year, it's going to feel like ten times this year." He did **not**, in the quotes I found, put a specific "robotics solved" date or say "huge breakthroughs in robotics in 2027" in those words. Separately, in Import AI 476 he moved his forecast for full recursive self-improvement up to 2027.

### Cited Findings
- Verbatim quotes:
  - "Next year, it's going to feel like ten times this year,"
  - "We now have signs that AI is about to do to science and robotics what it has done within coding"
  - "So next year will feel like a very different year to ones we've had so far."
  - "So get some sleep over Christmas. I'm gonna do the same."

  Source: [OfficeChai, 2026-12-15](https://officechai.com/ai/next-year-will-feel-10x-of-this-year-ai-is-about-to-do-to-science-and-robotics-what-its-done-to-coding-anthropic-co-founder-jack-clark/), which links an X clip from @vitrupo.
- The outlet was Sky News (technology correspondent Rowland Manthorpe), published 15 December 2026; the full video is on Sky's YouTube. In the same interview Clark called biology "one big danger area", walked back his earlier extinction "non-zero chance" remark as "overly flippant", and said AI will let humans "scale up science" — search summaries of [Yahoo Tech](https://tech.yahoo.com/ai/claude/articles/anthropic-co-founder-ai-10-151748474.html), [FourWeekMBA](https://fourweekmba.com/ai-jack-clark-ai-in-2027-will-feel-like-10-times-this-year/) and [whatfinger, 2026-12-15](https://worldnews.whatfinger.com/2026/12/15/anthropic-co-founder-ai-in-2027-will-feel-like-10-times-this-year) (pages returned 403 or were not opened)
- Import AI 476: Clark wrote that full recursive self-improvement is more likely to become possible in 2027, a year earlier than his previous 2028 call — [mindpattern summary, 2026-10-13](https://mindpattern.ai/s/2026-10-13-jack-clark-moved-his-forecast-for-full-recursive-self-improvement-up-a-year-to-2027)
- Import AI 466, "The bitter lesson for robotics", covered robotics scaling (content not opened) — [Import AI 466](https://importai.substack.com/p/import-ai-466-the-bitter-lesson-for)

### Inferences
- Clark's statement is directional ("signs… about to"), not a deadline. It was not a reaction to Skydive specifically, since the interview ran the day after. Robotics is paired with science.

### Gaps
- I did not obtain the Sky News transcript or video. The quotes rest on OfficeChai's transcription.

## 5. Other leaders' robotics timelines (last ~3 months)

### Takeaway
I found no primary, dated quotes in the last three months from Altman, Hassabis, Huang, Musk, Levine, Hausman, Finn, Groom, Bornich or Abbeel. The secondary material shows bullish founders (Adcock) and cautious industry forecasters.

### Cited Findings
- Brett Adcock (Figure CEO) predicted humanoids working autonomously in 2026, including unsupervised multi-day tasks in unfamiliar homes (an earlier 2026 prediction, not dated in the last 3 months) — [Interesting Engineering](https://interestingengineering.com/ai-robotics/science-fiction-become-reality-in-2026)
- Elon Musk: Optimus production at "thousands" in 2026 and "millions" by 2029 (secondary report) — [singularitymoments](https://www.singularitymoments.com/ai-robotics-guide-2026/)
- Smart Analytics Global cut its 2027-2028 humanoid shipment forecasts, citing slow commercialization, AI model limits, regulation and China's export controls. It expects 60,200 humanoids to ship in 2026 — [humanoidmegahub](https://www.humanoidmegahub.com/news/2027-and-2028-humanoid-robot-forecasts)
- ABI Research expects 115,000 humanoid shipments in 2027 — [ABI Research](https://www.abiresearch.com/news-resources/chart-data/humanoid-robot-market-size-outlook)
- Spirit AI's co-founder says robots could follow natural-language multi-step instructions by mid-2027, but "this does not mean home-ready robots"; the near-term opportunity is controlled workplaces — [TechRepublic](https://www.techrepublic.com/article/news-humanoid-robots-chatgpt-moment-2027-spirit-ai-china-apac/)
- Agility expects early customer access in H1 2027 and general availability at the end of 2027 — [TechRepublic](https://www.techrepublic.com/article/news-humanoid-robots-2027-real-world-deployment/)

### Gaps
- No verified recent quotes for the named lab leaders. This needs targeted per-person searches, which I did not run because of the tool-call budget.

## 6. Forecasting sites and prediction markets

### Takeaway
I did not find this. My searches returned no Metaculus, Polymarket or Manifold robotics questions, so I report no odds.

### Cited Findings
- None. The search returned only industry forecasts (ABI, Bain, McKinsey) — see [McKinsey](https://www.mckinsey.com/industries/industrials/our-insights/will-embodied-ai-create-robotic-coworkers/) and [Bain](https://www.bain.com/insights/humanoid-robots-at-work-what-executives-need-to-know/)

### Gaps
- Current market odds need direct checks on metaculus.com, manifold.markets and polymarket.com.
