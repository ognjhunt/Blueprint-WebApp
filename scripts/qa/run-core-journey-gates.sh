#!/usr/bin/env bash
# The core journey's gates (owner, 2026-12-09): six stress lanes, each file in its own Firebase emulator session on the
# core journey's harness (`ANSWER_JOURNEY_PART=gates` in playwright.answer-journey.config.ts).
#   qa-b-7-caps      the intake's daily limits as a site meets them (money)
#   qa-c-d-gates     companies that may not see jobs see nothing of one (who sees what)
#   qa-i-tokens      forged, expired and deleted links reach nothing (privacy)
#   qa-i-csrf        every state-changing press refuses a request without its CSRF pair (privacy)
#   qa-b-4-withdraw  a withdrawn job leaves every company's view and email
#   qa-i-companies   a company's sign-in cannot use a site's routes (who sees what)
#
# Why a session per file: each lane was written for a fresh emulator (its companies, its day's email limits), and two
# need the harness set for them: qa-b-7-caps the caps lowered, qa-c-d-gates an internal test company inbox. Both settings
# change the harness for every spec in its session, so neither can share the journey's. A lane that skips counts as a
# failure here: a gate that tested nothing must not read as a pass.
#
#   bash scripts/qa/run-core-journey-gates.sh               # all six
#   bash scripts/qa/run-core-journey-gates.sh qa-i-csrf     # the named lanes
#
# Evidence and Playwright output go under test-results/core-journey-gates/<lane>/. Exits 1 if any lane failed or skipped.
set -uo pipefail
cd "$(dirname "$0")/../.."
OUT=test-results/core-journey-gates
mkdir -p "$OUT"

lanes=("$@")
[ "${#lanes[@]}" -gt 0 ] || lanes=(qa-b-7-caps qa-c-d-gates qa-i-tokens qa-i-csrf qa-b-4-withdraw qa-i-companies)

status=0
for name in "${lanes[@]}"; do
  lane=${name%.spec.ts}
  file="e2e/qa-stress/$lane.spec.ts"
  [ -f "$file" ] || { echo "no such lane: $file" >&2; status=1; continue; }
  # The settings a lane's header asks for (harness pass-throughs; synthetic `example.test` addresses only).
  case "$lane" in
    qa-b-7-caps) lane_env=(QA_INTAKE_PER_IP_DAILY_LIMIT=2 QA_INTAKE_PER_EMAIL_DAILY_LIMIT=1) ;;
    qa-c-d-gates) lane_env=(QA_INTERNAL_TEST_COMPANY_EMAIL=internal-test@blueprint-internal.example.test) ;;
    *) lane_env=() ;;
  esac
  log="$OUT/$lane.log"
  echo "== $lane"
  start=$(date +%s)
  env "${lane_env[@]}" ANSWER_JOURNEY_PART=gates QA_EVIDENCE_DIR="$PWD/$OUT/$lane/evidence" \
    npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
    --project demo-blueprint-reliability --config firebase.json \
    "npx playwright test --config playwright.answer-journey.config.ts $file --trace off --reporter=list --output $OUT/$lane/playwright" \
    2>&1 | tee "$log"
  code=${PIPESTATUS[0]}
  clean=$(sed 's/\x1b\[[0-9;]*[A-Za-z]//g' "$log")
  passed=$(grep -oE '^ +[0-9]+ passed' <<<"$clean" | grep -oE '[0-9]+' | tail -1)
  skipped=$(grep -oE '^ +[0-9]+ skipped' <<<"$clean" | grep -oE '[0-9]+' | tail -1)
  echo "== $lane: exit $code, ${passed:-0} passed, ${skipped:-0} skipped, $(( $(date +%s) - start )) s"
  if [ "$code" -ne 0 ] || [ "${skipped:-0}" -ne 0 ] || [ "${passed:-0}" -eq 0 ]; then status=1; fi
done
exit "$status"
