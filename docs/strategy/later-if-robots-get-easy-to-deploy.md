# Blueprint later: if robots get easy to deploy

Written 2026-12-08 with the owner. Not for now.

> **For agents (Claude, Codex, any other):** this is a set of ideas for a
> possible future, kept so the owner can come back to them. It is not a plan,
> a decision, a rule or a task. Nothing in it changes how Blueprint works
> today; `AGENTS.md` does. Do not build anything from it unless the owner asks
> for that item. The owner also keeps this text as a Claude Doc; this file is
> the copy every agent can read.

## Not for now

**Nothing here is a plan, a decision or a change to Blueprint today.** These
notes come from a conversation on 8 December 2026 about a possible future in
which AI robots become cheap and quick to deploy. Until the industry moves
that way, Blueprint works as `AGENTS.md` describes, and nothing here overrides
it.

The ideas below are options to try, several side by side if the time comes,
not rules. The only hard stops stay privacy, rights and money.

Signs it may be worth rereading this. Any one is enough to look again; none of
them is a trigger.

- Robots on public benchmarks do everyday tasks at close to human pace. In
  October 2026, Artificial Analysis measured about 30 minutes per task for the
  best models, against 20 seconds for a person.
- Deployment companies say setup takes hours or days. Today it takes weeks:
  Tutor Intelligence quotes about 40 days from signing to live and a $10K
  setup fee.
- More companies rent AI robots by the day or the week, not only by the month
  or year.
- Deployment companies ask for a site's video or simulation instead of a
  visit, or say they would send a robot straight from the job packet.
- Many small teams and individuals, not only funded companies, apply to be
  approved.
- The safety standard for humanoids and other self-balancing robots
  (ISO 25785-1) is published. In late 2026 it is still a draft.
- Tesla lets privately owned cars earn in its ride network. That would be a
  live test of the model where the owner earns and the network does the work.

## The premise: robotics in about 18 months

The evidence supports a narrower claim than "solved": setting up and
programming a robot for a new job is getting cheap, fast. It does not yet show
robots doing jobs at working pace and reliability.

The premise comes from "The Primer: Agentic Robotics" by Jack
([@JacklouisP](https://x.com/jacklouisp/status/2130329499149451609), December
2026). It quotes unnamed roboticists saying physical AI will be "solved in 12
to 24 months". Its sources were checked one by one on 8 December 2026
(appendix).

**What the evidence supports**

- **Fast progress on easy lab tasks.** On Robocurve's six real-robot tasks,
  the best score rose from 9.5% (GR00T N1.7, released April 2026) to 97.3%
  (GPT-6.2 Astra in Codex, released November 2026). Fable 5.2 in Claude Code
  scored 89.0%.
- **Coding agents beat robot models trained on demonstrations.** In Poke &
  Wiggle's tests, five of six agents given ten demonstrations reached 34–65%
  success. The best end-to-end policy reached 37% after 300. On new layouts
  the best agent kept 52%, while the policy fell to 13%.
- **Setup time collapsing.** In Anthropic's Project Fetch, Claude Opus 4.7 did
  four robot-dog setup tasks in 9 min 35 s. Human teams took about 3 hours
  with Claude's help and 6 hours without.
- **Simulations from video.** Berkeley's pipeline builds a physics simulation
  from one video of a task, so an agent can rehearse thousands of variations.
- **Costs falling.** On one benchmark the cheapest model cost per subtask fell
  from $2.36 to $0.38 in 55 days (LessWrong).

**What it does not show yet**

- **Pace.** The Robocurve winner took 5.6 minutes and $9.46 per attempt.
  Artificial Analysis measured about 30 minutes per task against 20 seconds
  for a person: "nearly two orders of magnitude worse than human baselines".
- **Reliability over many cycles.** Robocurve's score is human-graded partial
  credit over 20 tries per task, on the six easiest of 18 tasks. A job is
  thousands of cycles a week.
- **Lab to real.** Berkeley's 24.7% to 95% was in simulation, and its page
  says "Real runs fail in ways the simulator rarely produced." Missed grasps
  were 21% on the real robot against 3.7% in simulation.
- **Touch and precision.** End-to-end policies still won the tight-fit and
  touch tasks in Poke & Wiggle's tests. Grasp success was 28–45% on a low-cost
  arm (Artificial Analysis).
- **Self-checking.** In Poke & Wiggle's tests, 226 of the agents' 1,917 "done"
  claims were wrong, about one in eight.
- **Safety.** Seven models that refused unsafe requests 73% of the time as
  text refused only 18–25% of the time when controlling an arm. One paper's
  real-robot tests damaged equipment. The humanoid safety standard is still a
  draft.

**Who is behind the evidence.** Robocurve runs the benchmark, built the
harness behind the 66% direct-control result, and its staff wrote the safety
paper. Poke & Wiggle is a company that says "We think the future of AI
robotics is agentic." The article's author says their firm may hold positions
in companies mentioned. No source says "solved in 12–24 months". The nearest
is LessWrong's own "(very) naive" extrapolation: models matching remote human
operators' speed on its six tasks by mid-2027.

**The working assumption here.** In about 18 months an agent sets up a robot
for a new job in minutes to hours. The first visit can be the first day of
work. Robots cost about as much as a car, so small teams and individuals can
own them. Pace, reliability and touch improve but stay uneven.

## Robots as passive income, like a cybercab

Many small deployment teams is plausible. Passive income is not: a cybercab
owner is passive only because a network does the active work, and nothing
does that work for a robot at a site.

**Thousands of small teams: likely.** Today a deployment company's edge is
engineering. If an agent does the setup in minutes, that barrier falls for
everyone. Hardware is already near car prices:

- Unitree's G1 humanoid is listed from $13,500 and its R1 from $4,900. Both
  are research and education robots, not ready for jobs.
- A Universal Robots UR5e arm sells for about $30,000–48,000 at dealers; there
  is no official list price.
- Tesla's Cybercab is $29,990.

Equipment businesses already look like this. Between 91% and 96% of US
trucking companies run 10 or fewer trucks (American Trucking Associations
figures), and there are about 14,800 US vending operators (IBISWorld).

**Passive: no.** A cybercab owner can be passive because Tesla's network:

- finds the riders,
- dispatches the car and sets the price,
- sells the same product every time,
- and the car drives itself to the next customer.

Even that is still a promise. Cybercab orders opened in November 2026 at
$29,990 plus a $299 monthly subscription. Private cars are not in Tesla's ride
network yet: Musk mentioned trials as early as December 2026, and a Tesla
executive said around Q2 2027. Tesla has not published the revenue split; a
25% figure circulates but is unverified.

A robot at a site breaks all four points. No network sends it jobs, every job
is different, the robot sits at one site for months, and the site has to let
it in.

**Closer comparisons**

| Business | Who owns the equipment | Scarce input | Who gets the money |
| --- | --- | --- | --- |
| Owner-operator trucking | Thousands of tiny fleets | Loads | Brokers, who arrange over 20% of US truck freight, up from 6% in 2000 (FreightWaves) |
| Vending routes | About 14,800 US operators | Locations | Location owners, who take a commission, often 10–15% of sales (operator guides) |
| Staffing agencies | Many small agencies | Clients who trust them | Agencies that keep steady clients, and the platforms that match |

One company on Blueprint's reference list already sells the staffing model.
Humanoid as a Service calls itself a "robotics staffing agency", from $2,500 a
month per robot on 1–3 year terms. On 6 December 2026 its site named no
customer or robot at work.

**Where the money goes.** Once anyone can deploy, prices fall toward cost.
Owning the robot alone then earns about what lending the money would. The
money goes to whoever controls the scarce input: the jobs, the sites, and the
record of who delivers.

## The bottleneck on both sides

It is one problem seen from both ends. Every match between a job and a
deployment team has to be judged, and today that costs a site visit. Cheaper
robots make the visit the biggest cost in a deal, and thousands of new,
unknown teams make it worse.

From first principles, a deployment happens when the job is worth more to the
site than the robot's hourly cost plus the cost of the two sides finding each
other, checking the job, installing and standing behind it. Better robots
shrink the programming cost, and hardware keeps getting cheaper. The rest does
not shrink with a model release, because it involves a physical place, a visit
and trust.

**Deployment teams**

1. **Finding jobs worth a robot, and getting a yes.** Tutor Intelligence
   charges $14–18 per robot-hour with an 80-hour monthly minimum, so
   $1,120–1,440 a month at the minimum. A robot costing $13,500 (Unitree G1)
   to $36,000 (a UR5e arm at one dealer), spread over three years, costs
   $375–1,000 a month. That leaves little room for weeks of selling and a
   visit to each small site.
2. **Hours of work.** A robot earns only while it works. Few small sites have
   80 or more hours a month of one task; a person does fifteen different
   things in a shift. A robot that can do several of them matters more than a
   higher benchmark score.
3. **Repairs.** Someone has to show up when a gripper breaks. Formic reports
   99.3% uptime over 12 months, the bar a site will compare against, and that
   takes a service team. Robots spread across a city make a repair business,
   not passive income, and teams with many robots close together win.
4. **Depreciation.** Hardware improves fast, so last year's robot competes
   with this year's cheaper one.

**Sites**

1. **Trust and accountability.** Will this robot do my job, in my building, at
   my pace, and who answers when it doesn't? The sources give reasons to
   worry:
    - 226 of the agents' 1,917 "done" claims were wrong in Poke & Wiggle's
      tests.
    - Models that refused unsafe requests 73% of the time as text refused only
      18–25% of the time when driving an arm.
    - One paper's real-robot tests damaged equipment.
    - The humanoid safety standard (ISO 25785-1) is still a draft.
2. **Knowing what to ask for.** A site knows its work as a mix of chores, not
   as a task with a volume, a success rule and exceptions. Without that,
   nobody can price the job without a visit.
3. **Pace and reliability, not benchmark scores.** A benchmark grades 20 tries
   with partial credit. A job is thousands of cycles a week at close to human
   speed.

**The single biggest.** For deployment teams, it is finding and winning sites
with enough robot-able work. For sites, it is trusting a given team's robot
with real work. A site that can't tell good teams from bad will either buy
from a big name or do nothing.

## When the visit becomes the deployment

If robots are close to solved, the first visit can be the first day of work.
Whatever a first visit used to settle then has to be settled before it.

**What goes away.** Today's first visits are mostly engineering, and an agent
takes that over:

- Robot.com's process is a site visit, then data capture in its lab, then
  on-site data capture with a remote operator, then autonomy.
- Tutor Intelligence takes about 40 days from signing to live and charges a
  flat $10K for setup.
- Formic's humanoid fee includes "initial data collection & model training"
  and remote-operator help "as necessary".

**What does not go away**

1. **Things about the site, not the robot.** Floor space, power and network,
   where parts come in and go out, how much of the task there really is, the
   exceptions, and who on site signs off on safety.
2. **The site says yes earlier, with less evidence.** It agrees to a robot
   arriving before it has seen anything work on its own floor.
3. **A wasted trip costs more.** Today a bad first visit wastes an engineer's
   day. If the visit brings the robot, a bad fit wastes the transport, the
   setup and the robot's working days.
4. **A warm-up remains, but shorter.** In Poke & Wiggle's tests, simulated
   success "does not carry straight over to the real robot". Agents started
   around 20% on the real robot and climbed to about 40% after up to 10 real
   practice runs. Berkeley found the same gap. So the visit becomes a
   deployment with a warm-up of hours, not weeks.

**Where the mapping moves.** It moves before the visit, into the site's video
and the simulation built from it. That is what Berkeley's one-video pipeline
does, and what Blueprint's Pipeline does. Companies already ask for this:
Ultra's form wants "links to videos of the tasks you want to automate", and
Generalist's asks for task videos. Whether to send the robot is then decided
from the job packet, the video and the simulation, so the information a team
has before it goes becomes the bottleneck.

**Closer to the cybercab after all.** If setup takes minutes and the robot has
wheels, a team can send a robot for a day or a week. Hourly rental already
exists: Tutor Intelligence charges per robot-hour, CloudChef starts at $12 an
hour, and Eden Robotics offers "physical agents for hire". The market moves
toward dispatch, and the more it looks like dispatch, the more the matching
matters. Tesla's network is the valuable part of the cybercab, not the car.

## What Blueprint could change

The job packet today answers "is a site visit worth making?" In this future
the question becomes "should we send the robot?" The visit and the deployment
become one trip, so the first week has to be agreed before the robot leaves.

Most of Blueprint carries over: free for both sides, no person between a job
and an introduction, and the site's details private until it presses. What
changes is what the packet holds, who reads it, how thousands of small teams
get matched, and what trust rests on. The ten options below are ordered by
importance. They are options to try, several at once, not a fixed plan.

### 1. Make the packet answer "should we send the robot?"

What wastes a trip is mostly about the site, not the robot. Today's questions
cover weight, rate, hours and size, plus the business facts (when, approval,
the site's part in the decision, people on a shift, a rough budget).
Additions:

- **Site readiness:** floor space at the work spot, power, network, how a
  robot gets in (loading dock, stairs, lift), where items come from and go,
  people working nearby, and the hours a robot may run. Ultra already states
  its needs this way: 5×5 ft, a standard 120V outlet, 10 Mbps Ethernet. These
  can be taps like today's, and read from the video when there is one.
- **Hours per month of the task, shown first.** That number decides whether a
  robot pays for itself.
- **The success rule written as the first week's test:** a count, a rate and
  an error limit that a person or an agent can check.
- **Exceptions:** what goes wrong today and what a person does then.
- **Guided filming.** Video stays optional, but it becomes the main stand-in
  for the visit. A short guide in the browser would help: the work spot wide,
  the way in, the objects close up, one full cycle of the job. Filming stays
  with the site's own phone, as today.

### 2. Let deployment companies' agents read the packet

Their coding agents will do the evaluation and the engineering. Give approved
companies the full packet through an API or MCP connector, so an agent can
pull jobs that fit, build its own simulation and draft the answer. Today
Blueprint offers search through `/jobs.json` and `llms.txt`. The owner already
listed applying by agent, agent keys and an MCP connector as later options
(2026-12-08); this future moves them up. A site's own assistant could post
jobs too.

This also changes what the simulation is for. Agents will build simulations
from video themselves; Berkeley's pipeline already does. The most useful thing
the Pipeline makes may become a capture any agent can use: rights cleared,
sound-free, measured, objects close up, the success rule attached. That fits
"our edge is the site side". One way to find out: offer both that capture and
Blueprint's simulation, and see which companies use.

### 3. Put evidence in the application

The site now has to say yes before the robot arrives. The strongest evidence
it could get first:

- the company's own run of this job in its own simulation, built from the
  site's video,
- a clip of the company's robot doing a similar job.

Blueprint would show both labelled as the company's own claims. Blueprint
still runs no robot software, and a simulation still proves nothing about the
real robot.

### 4. Let the second press agree to the first week

Today the second press swaps contact details. The two sides then arrange a
visit, and the company may send final terms afterwards. Instead, an offer
could state its first-week terms up front:

- earliest start, length and robots,
- the success rule and what the site provides,
- what happens if the rule isn't met, and whether the site can stop any time.

The second press then agrees to the first week, and both sides get the
readiness list before the robot leaves. Start dates written into the offer
avoid Blueprint holding a calendar. Money still goes directly between the two
sides.

### 5. Build each company's track record from outcomes, not claims

With thousands of small teams, a site can't judge them from what they say
about themselves. Blueprint already records introductions, the "Site visit"
and "Deployment agreed" marks, and "robots on site / doing the job / stopped".
It also asks both sides at 14, 45 and 90 days what happened. Per company, as
numbers only, it could show:

- how many deployments reached "doing the job",
- how long they ran,
- how many stopped, and the reason,
- whether the site says the success rule was met.

The robot's own daily count against the success rule could feed this, with
the site confirming it, since in the lab tests about one in eight of the
agents' own "done" claims was wrong. Over time this record is what nobody else
has. It also improves the first look ("this kind of job: X deployments on
Blueprint, Y still running").

### 6. Show trust labels on small teams' cards

These would be labels, not requirements:

- insurance certificate on file,
- the safety standard its robots meet (the arm standard, ISO 10218, was
  revised in 2025; the humanoid standard is still a draft),
- how fast it comes when something breaks,
- how far it travels.

A new team with none of these can still apply; its card just says so.

### 7. Match on distance and dates

Offers today carry kinds of job, limits, robots and where the company works.
Additions:

- how far the company travels from its base,
- when it has robots free,
- job emails filtered by distance,
- for each team, the jobs near its current deployments, by city, so it can
  cluster its work the way profitable vending and trucking routes do.

### 8. Help fill a robot's hours

Many small sites have less than a full robot's worth of one task. Blueprint
already links jobs from the same verified poster. It could show companies when
one site has several jobs and let the site say a single robot could cover
them. It could also show jobs close to each other, so one team can serve
several.

### 9. Concentrate where the robots are

A marketplace works when there are enough jobs and teams in one place. Small
teams with mobile robots are likely to cluster in a few metro areas. A test:
focus outreach to sites in two or three of those areas alongside the national
listing, and compare how often jobs get matched.

### 10. Shorten the clocks

An "Ask to meet" gets a reminder at 3 days and ends at 14. When setup takes
minutes and robots rent by the day, teams answer in hours. Options:

- shorter windows for jobs that start soon,
- the first team to confirm gets the job.

## What to keep, and where to start

If the time comes, the place to start is the packet, the track record and
agent access. Blueprint's basics stay as they are.

**What to keep**

- Free for both sides.
- No person between a job and an introduction.
- The site's name, street address and contact details private until it
  presses.
- No money through Blueprint.
- No robot software in Blueprint.

Robot software, fleet tools, repairs and payments aren't Blueprint's edge. A
network of repair partners is worth looking at later.

**Three to pick first**

1. **The packet as the send-the-robot decision (option 1).** It answers the
   deployment company's question before the trip.
2. **The outcome track record (option 5).** It answers the site's trust
   question, and nobody else has that data.
3. **Agent access to the packet (option 2).** That's how thousands of
   agent-run teams will read jobs at all.

**For the later business-model decision.** In markets like this, the money
tends to go to whoever holds the jobs and the record of who delivers, as with
freight brokers. A deployment that reached "doing the job" may be a better
thing to count than an introduction; today Blueprint counts introductions.
That isn't a price.

**Wording.** Changing "worth a visit" in the company-facing words
(`VISIT_WORTH_IT_LINE`) would be the owner's call, like any wording companies
or sites agree to.

## Appendix: the article's claims against its sources

Most of the article's numbers exist somewhere, but several sit under the wrong
source, drop the fact that they come from simulation, or appear in no source.
Checked 8 December 2026.

| Claim in the article | What the source says | Verdict |
| --- | --- | --- |
| Best score went from 9.5% to 97.3% in seven months | Robocurve's table matches all eight record rows. The dates are model release dates (17 Apr to 17 Nov 2026). The score is human-graded partial credit, 20 tries per task, on the six easiest of 18 tasks. Coding agents had 20 minutes and no cap on calls; plain models had 40 calls. Waddle-1 (81.4%) and Poke-Aurora (60.6%) have no release date and are not on the chart | Right, with caveats |
| The same model driving the arm directly scored 66% | 65.7%, through Robocurve's own Inspect Robots harness with a 40-call cap. Robocurve suspects the gap comes from sending several moves per turn | Right, with caveats |
| The winner took about six minutes per attempt; models trained on demonstrations about one | 5.6 minutes against 0.8–1.5 minutes | Right |
| About $36 per episode for a coding agent, $2 for direct control, cents for such models | $36.40 and $1.96 come from Nvidia's Astranomy, in simulation, possibly per successful episode. Robocurve's winner cost $9.46 per attempt; the demonstration-trained models cost $0.05–0.15 | Right numbers, from simulation |
| Direct control scores 45–66% on real tasks, about 19 s per decision | 45–48% is LessWrong's partial-progress score on a real arm. 66.3% and 18.6 s come from Astranomy, in simulation. The paper the article cites (arXiv 2609.24170) found 22.48% in simulation and 3% over 33 real trials, and says "such actions damaged equipment" | Wrong as stated |
| A model supervising a smaller policy tied direct control (66.5% vs 66.3%) at about 9× the cost; a coding agent reached 74.8% for $36 | Astranomy: Orchestrated 66.5% at $17.72, Direct 66.3% at $1.96, Agentic 74.8% at $36.40. Simulation, 5 episodes per task | Right, from simulation |
| A model in the loop takes 11–19 s per call | Astranomy: 11.5–18.6 s per call, in simulation. AgentRoboCritic: a median of 31.9 s | Right, from simulation |
| Gemini Robotics ER 2 never moves the arm itself; it calls perception, a motion planner, a skill or a model trained on demonstrations | The page says it "hands off motor execution" to a lower-level model and calls declared tools. No motion planner or skill is named | Roughly right paraphrase |
| Graph-as-Policy: up to 65% on varied real tasks, 93–99% across pick-and-place variations, 4–11× faster than live control | The 93–99% is in simulation. Its real results are 25/25, 28/30 and 18/20. The 65% and the 4–11× are Poke & Wiggle's numbers | Misattributed |
| ENPIRE: 99% on dexterous tasks, retries counted | "99% pass@8": up to 8 retries per subtask. Tasks include pin insertion and tying and cutting zip ties | Right, with caveats |
| In 12,844 annotated actions, picking the wrong object caused 0.2% of failures | AgentRoboCritic: wrong object, order or category caused 0.2% of failed actions | Right |
| On new layouts the top agent scored 52%; a policy trained on 300 demonstrations scored 13% | Poke & Wiggle | Right |
| The best agent used ten demonstrations; the best end-to-end policy needed 300 to reach 37% | Poke & Wiggle. The agents also had a skill library, a motion planner, a simulator and up to 40 practice trials | Right, with caveats |
| A coding agent set up a robot in under 10 minutes; human teams took 3–6 hours | Project Fetch: 9 min 35 s against 181 and 361 minutes on four tasks, 12 minutes on five. The humans were Anthropic staff, not roboticists | Right, with caveats |
| Berkeley turns one video into a calibrated simulator | A short video becomes a physics simulation. The page does not say "calibrated", and real runs still feed back into it | Mostly right |
| Berkeley took one two-arm task from 24.7% to 95% over 36 versions | In simulation, on 24 tools. 90.8% on held-out tools; no real-robot rate given | Right, from simulation |
| Grasp success was 28–45% on a low-cost arm | Artificial Analysis, on a Hiwonder NexArm: from 28% (GPT-6.1 Sol) to 45% (GPT-6 Astra) | Right |
| End-to-end policies won the tight-fit and touch tasks | Poke & Wiggle, shown with examples rather than a results table | Right |
| Stages with deformable materials failed 66% of the time | In no cited source | Not found |
| Agent-written programs ran 2.6–3.7× slower than a person operating the robot remotely | Poke & Wiggle, for five of six agents | Right |
| The best agents' verdicts matched a human 95–99%; about one in eight "done" calls was wrong (226 trials) | Poke & Wiggle: 226 wrong "done" claims out of 1,917. 226 is not a trial count | Right, mislabelled |
| The cheapest cost per subtask fell from $2.36 to $0.38 in about three months | LessWrong: in 55 days | Wrong period |
| NeDO simulates cloth, soft bodies and tearing on one consumer GPU, about 100× faster than a leading solver, and shows a robot folding a shirt | Released 6 December 2026. About 100× only against one solver (GIPC, at 20 iterations); about 5–6× against VBD. The shirt folding is simulated | Partly right |
| Models refuse a harmful request 73% of the time as text and 18–25% when driving an arm | arXiv 2610.14043, pooled over seven models | Right |
| Eureka's rewards beat expert ones in 83% of 29 environments; the agent edits training code | The 83% is right. Eureka writes reward code only | Partly right |
| Lean checks every step of a proof (arXiv 2605.22763) | Google DeepMind's AlphaProof Nexus; the loop is real | Right |
| Language models have written robot code since at least 2022 | Code as Policies, September 2022 | Right |
| Walking policies train across thousands of simulated robots, then transfer to real legged robots | Right for one robot (ANYmal). The abstract does not mention randomised friction | Mostly right |
| AlphaGo Zero learned purely from self-play | Nature's page blocked automated reading; the claim matches the published paper | Not checked |
| The article on X and Anka He Chen's post | X blocked automated reading; the pasted text was used | Not checked |

**Left out of the article**

- Artificial Analysis calls frontier models "far too slow and expensive for
  any kind of production usage" and "unsuitable for production robotics use on
  their own".
- Berkeley's page: "it is not yet known whether the architecture scales to
  open-ended generalist robots or humanoids."
- Embodied First Exam: the best agent solved 34% of standard tests, all in
  simulation.

**Sources on robotics** (opened 8 December 2026)

- [Robocurve leaderboard](https://robocurve.org/) and [Why is Astra better on Codex for robotics?](https://robocurve.org/blog/codex-vs-inspect-robots/)
- [Poke & Wiggle, An agentic robotics fable](https://pokeandwiggle.com/blog/agentic-robotics)
- [LessWrong, frontier models controlling robots](https://www.lesswrong.com/posts/ndS9Xn8Qx5PppHJ3Q/the-ability-of-frontier-models-to-control-robots-is-rapidly)
- [An Unexpected Robot Policy: GPT-6 Astra on RoboDojo, arXiv 2609.24170](https://arxiv.org/html/2609.24170v1)
- [Nvidia, Astranomy](https://research.nvidia.com/labs/srl/projects/astranomy/)
- [Google DeepMind, Gemini Robotics ER 2](https://blog.google/innovation-and-ai/models-and-research/google-deepmind/gemini-robotics-er-2/)
- [Berkeley AUTOLab, Agentic robotics](https://berkeleyautomation.github.io/agentic-robotics/) and [Flip Anything](https://berkeleyautomation.github.io/flipanything)
- [Graph-as-Policy](https://graph-robots.github.io/gap/)
- [Nvidia GEAR, ENPIRE](https://research.nvidia.com/labs/gear/enpire/)
- [Eureka, arXiv 2310.12931](https://arxiv.org/abs/2310.12931)
- [AgentRoboCritic, arXiv 2611.26613](https://arxiv.org/html/2611.26613)
- [Artificial Analysis, AA-Robotics](https://artificialanalysis.ai/articles/aa-robotics)
- [Embodied First Exam, arXiv 2611.12177](https://arxiv.org/abs/2611.12177)
- [Anthropic, Project Fetch phase two](https://www.anthropic.com/research/project-fetch-phase-two)
- [Refuses in Chat, Complies with Arms, arXiv 2610.14043](https://arxiv.org/abs/2610.14043)
- [Code as Policies, arXiv 2209.07753](https://arxiv.org/abs/2209.07753)
- [AlphaGo Zero, Nature](https://www.nature.com/articles/nature24270) (blocked)
- [Learning to Walk in Minutes, arXiv 2109.11978](https://arxiv.org/abs/2109.11978)
- [NeDO](https://zhoujingyu.com/nedo/)
- [AI-driven formal proof search, arXiv 2605.22763](https://arxiv.org/abs/2605.22763)

**Sources on the market and the comparisons**

- Blueprint's reference list, `docs/reference/ai-robot-deployment-companies.md`
  (checked 6 December 2026): Tutor Intelligence, CloudChef, Humanoid as a
  Service, Ultra, Generalist, Robot.com, Formic, Eden Robotics.
- [Formic](https://formic.co): 99.30% uptime over the last 12 months.
- [Unitree G1](https://www.unitree.com/en/mobile/g1) and [Unitree R1](https://unitree.com/R1).
- [Not a Tesla App: Cybercab orders](https://www.notateslaapp.com/news/5012/tesla-opens-orders-for-the-cybercab-for-personal-use-costs-29990-and-requires-a-299-monthly-subscription) and [private cars in the ride network](https://www.notateslaapp.com/news/5022/tesla-to-allow-customers-to-add-their-vehicles-to-robotaxi-as-early-as-next-month).
- [FleetOwner, trucking by the numbers](https://www.fleetowner.com/research/truck-by-numbers/media-gallery/55338098/trucking-by-the-numbers-2025-overview-carrier-composition-costs-and-impact).
- [FreightWaves on freight brokers](https://www.freightwaves.com/news/freight-recession-unlike-any-other-in-history) (search result, not opened).
- [IBISWorld, US vending operators](https://www.ibisworld.com/industry-statistics/number-of-businesses/vending-machine-operators-united-states/).
- [Vending Exchange on commissions](https://vendingexchange.com/vending-faqs/how-do-vending-machine-commissions-work) (search summary only).
- [Vention, UR5e listing](https://vention.io/parts/universal-robots-ur5e-collaborative-robot-arm-2445) (search result, not opened).
- [i-Scoop on ISO 25785-1](https://www.i-scoop.eu/iso-25785-1-explained-and-what-it-means-for-humanoid-robot-safety/) and [ISO 10218-1:2025](https://www.iso.org/standard/73934.html) (search result, not opened).
