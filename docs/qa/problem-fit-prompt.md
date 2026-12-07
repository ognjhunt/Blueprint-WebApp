# Prompt: are we achieving the goal, with the least friction for both sides?

Paste everything below the line into a new Claude Code cloud session on `ognjhunt/Blueprint-WebApp` (with
`ognjhunt/BlueprintCapturePipeline` attached). Written 2026-12-07.

---

Review Blueprint from first principles. One question: **does the product, as built, achieve its stated goal, and does
it make getting a robot deployed easier for both sides than the way it happens today, with no step either side does
not need?** If not, say exactly what is missing or in the way, and the smallest change that fixes it.

**Read first.** `AGENTS.md`, `CLAUDE.md` and `PLATFORM_CONTEXT.md` (the goal and the owner's rules). Then
`docs/decisions/owner-decisions.md` (start at "2026-12-02: remove friction") and `docs/qa/first-principles-audit/`
(`summary.md`, `journeys.md`). Then the stress tests: `docs/qa/stress-2026-12-03/` and `docs/qa/stress-2026-12-04/`.
If the second is not on `main`, read it on branch `claude/confident-tesla-ea6ohd`. Cite their findings; do not redo
them.

**Do this:**

1. **State the goal** in one sentence, from the owner's own words, and say what "achieved" would look like at launch,
   in numbers Blueprint can read.
2. **Today without Blueprint.** How a site with a repetitive job gets a robot deployed in December 2026, and how a
   deployment company finds and qualifies such a site. Give the steps, who does each, the time and the cost, and where
   deals stall. Use public sources (integrators' and robot makers' own process pages, filings, industry bodies, trade
   press). Cite and date each one.
3. **Today with Blueprint.** Walk both sides through the product on the local harness:
   - a site posts a job and waits;
   - a company applies, publishes an offer and answers;
   - they meet.

   For each side, count the steps, presses, fields, emails and waits, and note what each side knows at each point.
   Read production counts (read-only, through the operator door) to see whether the loop runs for real: companies
   that may see jobs, jobs, answers, meetings.
4. **Compare, step by step.** For each step of the real-world process, does Blueprint remove it, shorten it, move it
   to the other side, add to it, or leave it untouched? Does the job packet let a company decide whether a visit is
   worth making? Line it up against what deployment companies actually ask before a visit.
5. **First principles on every Blueprint step.** For each step, either it protects privacy, rights or money, or it
   gives one side something it needs. If neither, it is friction: name it.
6. **Verdict and fixes.** Say whether the goal is met, partly met or not met, with your confidence. Then rank the
   gaps by their effect on deployments. For each gap give:
   - the evidence;
   - the side it hurts;
   - the smallest fix;
   - whether it needs an owner decision, with your recommendation.

**Rules.**
- Contact no outside party: desk research only.
- Production is read-only, counts and timestamps only, through the Pipeline repo's `scripts/operator_door.py`.
- Use the harness only with `*.example.test` addresses.
- Change no product code.
- Owner decisions are the design under test: if one causes a gap, say so as an owner item; do not change it.
- Never weaken a hard stop (privacy, rights, money), and never propose a price.
- Don't make things up: every claim needs a source, a file and line, or a count. Mark inference as inference.

**Deliver** `docs/strategy/friction-review-2026-12/README.md`:
- the goal;
- the two side-by-side journeys, before and with Blueprint, for the site and for the company;
- the step-by-step comparison;
- the friction list;
- the verdict;
- the ranked gaps;
- sources.

Push it in one pull request. Then tell the user, in plain words and in a few lines, whether the goal is being met and
the three things that matter most.
