# Research brief: what happens after robot software is "solved enough"

Written 2026-12-16 with the owner, to hand to an outside AI research assistant.

> **For agents (any):** this is the owner's hypothesis, written as a brief for
> outside research. It is not a plan, a decision, a rule or a task, and nothing
> in it changes how Fullshift works today; `AGENTS.md` does. The evidence
> behind the "already checked" section is in
> `docs/strategy/later-if-small-operators-run-through-fullshift.md`.
> Everything below the line is the brief to paste.

---

## What I want from you

I run Fullshift, a service that introduces sites that have repetitive physical
work to companies that deploy AI robots. I have a hypothesis about the next
few years of robotics and about the companies that will put robots to work. I
want you to test it, not agree with it.

Work in two passes. First reason from first principles: who the players are,
what each one wants, and what each will do when the others act in their own
interest. Then check that reasoning against evidence and against what happened
in comparable markets. Where the two disagree, say so and say which you trust.

Today is 2026-12-16. Much of what matters happened in the last few months, so
search for current sources where you can, and give links and dates. Where you
rely on memory, say so. Mark each fact as a company's own claim, independent
evidence, or your own inference. Write "unknown" where something is unknown.
If something essential is unclear, state your assumption and carry on.

## Terms

- **AI robot:** a robot run by a learned model, not hand-programmed for one
  task.
- **Deployment company:** a company, a small team or one person that puts AI
  robots to work at someone else's site and answers for the work being done.
  It may or may not make the robot or the model.
- **Site:** a plant, warehouse, kitchen, laundry or similar business with
  repetitive physical work.
- **Solved enough:** for robot arms, nearly any repetitive job that does not
  need fine finger work can be done at a speed and accuracy a site accepts.

## My hypothesis

1. **Timing.** Robot software becomes solved enough for arms within 6 to 18
   months, so by about mid-2028 at the latest. Humanoids take longer.
2. **Cost.** It may be expensive at first. A year later it is ten times
   cheaper or more.
3. **Hardware lags.** When the software is ready, there are not nearly enough
   robots.
4. **An application layer forms.** Deployment companies are to robot models
   what applied-AI companies, often called wrappers, are to language models.
   The model is the base. The deployment company is the business that knows a
   customer's job and makes the model do it.
5. **Many of them are small.** Alongside funded fleets, thousands of small
   teams and individuals buy or lease arms and set up at sites near them.
6. **The big makers do not need a middleman. The small operators do.** Makers
   that deploy their own robots, such as Tesla and Figure, sell direct to
   large accounts. Small operators need a central place that brings them jobs.
7. **Running a small fleet can be made as simple as hosting.** It could be as
   simple as renting out a home on Airbnb or offering a GPU to a GPU cloud, if
   one service takes care of demand, trust, counting the work, insurance and
   financing.

## What Fullshift is today

- A site posts a job in its own words, with a video if it has one.
- Approved deployment companies see the job and answer with their own offer
  and price.
- Fullshift introduces the two only when both agree. The site's name, address
  and contact details stay private until then.
- It records the terms the two agree and what happened next, up to "robot
  doing the job" and how the job ended. That record is each company's track
  record.
- It is free for both sides. No money passes through it. It makes no claims
  about what robots can do, and it runs no robot software.
- It is early. It is live, with very few deployment companies on it yet.

My current leaning on how it earns, which I want tested: a very small monthly
fee per working robot, about $50, and no cut of the contract. Separately,
lenders, insurers and robot makers might pay for a record of which robots work
where and on what jobs.

## What I have already checked, as of 2026-12-15

Verify these, but do not spend your effort rebuilding them.

- **The trigger.** OpenAI released Skydive on 2026-12-14, a feature that lets
  ChatGPT operate a Mac in real time. One outside demo used it to move a robot
  arm by clicking on-screen buttons and put a block in a box in about 66
  seconds, with no robot code. Jack Clark of Anthropic said on 2026-12-15: "We
  now have signs that AI is about to do to science and robotics what it has
  done within coding." I found no named lab leader putting a 6-to-18-month
  date on "solved".
- **Where the software is.** The best published results are companies' own:
  96.4% autonomy on one full packing shift, 96% on a parts-kitting pilot, and
  83% on a new task after about five minutes of demonstrations. Fine,
  tight-fit work is still poor. People still step in on roughly 1.5% to 4% of
  actions. One deployer still quotes about 40 days from signing to production.
- **Hardware.** The world installed 603,307 industrial robots in 2025; the US
  installed 38,428. More than 95% of humanoids shipped are Chinese, and the US
  barred new Chinese humanoid models in July 2026.
- **Price.** Published prices are $12 to $18 per robot-hour, at or below a US
  hand packer's median wage of $17.44.
- **Sites.** In the latest US census survey by firm size (2018), 93.7% of
  companies used no robots. Small sites name budget, an unclear business case,
  missing expertise and integration as the barriers.
- **Model access.** Older robot models are open. The newest are available by
  invitation or to partners only.
- **Small operators.** China has many small robot rental firms, almost all
  doing events and shows, and its day rate fell more than 70% in a year. I
  found no visible crowd of small operators doing paid productive work in the
  US.
- **Operator arithmetic, my own estimate.** With an assumed $50,000 all-in per
  robot, a robot costs about $1,700 to $2,000 a month. At $15 an hour and one
  shift it bills $2,640 and clears about $650 to $950.
- **How deployers are paid.** Mostly a flat fee under a term contract, charged
  automatically, and often financed by a lender that takes over the contract.
- **Existing middlemen.** A few robot marketplaces exist for traditional
  automation. I found none that matches sites with AI-robot deployment
  companies.

## The game, from first principles

Take these players: model labs, robot makers, funded deployment fleets, small
operators, large sites, small sites, lenders and insurers, and a neutral
marketplace. For each, say what it wants and what it will do.

1. **Model labs.** Do they sell the best robot models to anyone, as with
   language-model APIs, or keep them for their own and their partners' fleets?
   What do their incentives say, and what have they done so far?
2. **Robot makers.** Do they sell to anyone or deploy themselves? In a
   shortage, who gets robots first?
3. **Fleets against small operators.** Does scale win, through cheaper
   capital, denser service and more data? Or is this a local service business
   where small operators last, as in trucking? What decides it?
4. **Entry and price.** If entry becomes easy, what stops the price falling to
   cost? Who keeps the surplus: sites, labs, makers, lenders, operators or a
   marketplace?
5. **Shortage, then glut.** How long does each last, and who holds power in
   each?
6. **The marketplace.** When does a neutral place between many small sites and
   many small operators hold? When do the two go direct after the first match,
   or use a maker's or a lab's own platform?
7. **The wrapper comparison.** Where does it hold and where does it break? A
   software wrapper has no equipment to buy, no site to visit and little
   liability. What happened to language-model wrappers when the labs moved up
   the stack, and would the same happen here?

## What I want researched

**A. The infrastructure that exists.** For each layer, say who offers it, to
whom (anyone, or partners only), at what price, and what is missing for a team
of one to five people. The layers: model access; robot hardware and ready-made
kits; financing and leasing; insurance; safety assessment; fleet software and
remote help; repair; training; and demand, meaning marketplaces and lead
sources.

**B. Who is already doing this.** Deployment companies today, in bands: funded
fleets, mid-size, small teams, individuals, and traditional integrators adding
AI. For each: robots in the field, customers, pricing, how they find
customers, and which models and hardware they use. Is anyone doing paid
productive work with AI robots as an individual or a tiny team, in the US or
elsewhere?

**C. How many, by when.** Estimate the number of US deployment companies by
size band, and the number of AI robots working, at the end of 2027, 2028 and
2029, under three scenarios:

- my hypothesis holds;
- slower: only bounded jobs work, with remote help;
- gated: the best models stay with the labs' own partners.

Show the reference classes and the arithmetic. Name the early signs that would
tell me which scenario is unfolding.

**D. What deployment companies will need.** At 1 robot, 10, 100 and 1,000. For
each need, say who provides it today. Separate the needs every deployment
company shares, where a shared service makes sense, from the ones that are a
company's own edge.

**E. Why they would use Fullshift, and why not.** Give the strongest reasons
for and against, for a small operator and for a funded fleet. Say what
Fullshift would have to provide to be the default, and who else could become
the default first. Test my pricing leaning. Say what to build first.

## Comparable markets worth checking

Use these for base rates on how many operators appeared, how fast, and who
ended up with the money. Add better ones if you know them.

- Drone service operators after the US small-drone rule of 2016, and the
  marketplaces built for them.
- Solar installers as panel prices fell.
- Trucking owner-operators and load boards.
- Independent ATM and vending machine operators.
- Hosts on GPU marketplaces, and hosts on Airbnb and Turo.
- Machine shops and the marketplaces that route work to them.
- Managed IT service providers and software resellers.
- Applied-AI companies built on language models, 2023 to 2026.
- China's robot rental companies.

## What to hand back

Lead with your answer. Keep it under about 3,000 words plus tables.

1. A verdict on each of my seven claims: likely, uncertain or unlikely, your
   confidence, and the facts that most support and most undercut it.
2. The infrastructure map, as a table.
3. The teams already doing this, as a table with sources.
4. The forecast by year and scenario, with the arithmetic.
5. Needs by stage, as a table.
6. Fullshift: reasons for and against, who could beat it, and what to build
   first.
7. Five to ten signs to watch, each with what it would mean.
8. What you could not verify.

Do not flatter the hypothesis. If the honest answer is that small operators
will not appear, or that they will not need a service like this, say so, and
say what would have to be true for me to be right.
