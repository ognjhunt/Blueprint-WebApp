#!/usr/bin/env bash
# The stress lanes (`e2e/qa-stress/*.spec.ts`, the matrix aside), each file in its own emulator session.
#
# Each lane is written for a fresh emulator: some say so ("posters before any company is approved"), and every one that
# posts as a guest expects its site's first email, which the intake's daily email limits (`betaAbuseCaps.ts`: 40 a day
# in all, 2 to one address) stop once earlier lanes have spent them. Run together in one session (the whole folder under
# one `emulators:exec`) the later lanes read the earlier lanes' companies, offers and jobs, and the day's limits they
# used (baseline 2026-12-03: 57 failed, 38 did not run). One session per file gives each lane the emulator it was
# written for. Sessions are serialized with every other emulator run (`flock`), and each file's Playwright output goes
# to its own folder, so nothing else under test-results/ is emptied.
#
#   bash scripts/qa/run-qa-stress-lanes.sh                     # every lane
#   bash scripts/qa/run-qa-stress-lanes.sh qa-b-4-withdraw ...  # the named lanes (file names, with or without .spec.ts)
#
# Two lanes skip themselves unless the harness is set for them, as their headers say: `qa-b-7-caps` (the caps lowered)
# and `qa-c-d-gates` (an internal test company inbox). Run with their defaults they reported "0 passed, 0 failed" and
# exit 0, which read as a pass (stress test 2026-12-03: the baseline's 2 skipped). Each now gets its settings, and the
# summary counts skips, so a lane that tested nothing says so.
#
# Writes test-results/qa-stress-lanes/<lane>.log and summary.tsv (lane, exit, seconds, passed, failed, skipped); exits 1
# if any lane failed.
#
# Options (stress test 2026-12-04), each off unless set:
#   QA_LANES_OUT=<dir>       the logs and Playwright's output there instead (keep raw evidence under output/qa-<date>/)
#   QA_LANES_CONFIG=<file>   another config whose projects the lanes run on (playwright.qa-webkit.config.ts,
#                            playwright.qa-firefox.config.ts); the default is playwright.qa-stress.config.ts
#   QA_LANES_MATRIX=1        the matrix parts too (`qa-matrix-*`), each in its own session, its evidence in <out>/matrix
#   QA_PACE=person, QA_THROTTLE=fast3g, QA_PHONE=390, QA_CLIENT_DIST=<dir>: passed through (e2e/helpers/personPace.ts)
set -uo pipefail
cd "$(dirname "$0")/../.."
OUT=${QA_LANES_OUT:-test-results/qa-stress-lanes}
CONFIG=${QA_LANES_CONFIG:-playwright.qa-stress.config.ts}
mkdir -p "$OUT"
LOCK=${BLUEPRINT_EMULATOR_LOCK:-/tmp/blueprint-audit-emulators.lock}

lanes=()
if [ "$#" -gt 0 ]; then
  for name in "$@"; do lanes+=("e2e/qa-stress/${name%.spec.ts}.spec.ts"); done
else
  while IFS= read -r file; do lanes+=("$file"); done < <(ls e2e/qa-stress/*.spec.ts | grep -v '/qa-matrix-' | sort)
  if [ "${QA_LANES_MATRIX:-}" = 1 ]; then
    while IFS= read -r file; do lanes+=("$file"); done < <(ls e2e/qa-stress/qa-matrix-*.spec.ts | sort)
  fi
fi

summary="$OUT/summary.tsv"
printf 'lane\texit\tseconds\tpassed\tfailed\tskipped\n' > "$summary"
status=0
for file in "${lanes[@]}"; do
  [ -f "$file" ] || { echo "no such lane: $file" >&2; status=1; continue; }
  lane=$(basename "$file" .spec.ts)
  log="$OUT/$lane.log"
  # The settings a lane's header asks for (harness pass-throughs; synthetic `example.test` addresses only).
  case "$lane" in
    qa-b-7-caps) lane_env=(QA_INTAKE_PER_IP_DAILY_LIMIT=2 QA_INTAKE_PER_EMAIL_DAILY_LIMIT=1) ;;
    qa-c-d-gates) lane_env=(QA_INTERNAL_TEST_COMPANY_EMAIL=internal-test@blueprint-internal.example.test) ;;
    *) lane_env=() ;;
  esac
  # A matrix part keeps its evidence beside the logs; on the default config it runs on the matrix's own.
  config=$CONFIG
  case "$lane" in
    # Parts 1 and 6 post more jobs than the day's 40 first emails (`betaAbuseCaps.ts`); each row proves its poster by the
    # emailed link, so the harness's limit is raised for them (`example.test` addresses only). Part 3 tests the 40 itself.
    qa-matrix-1-post|qa-matrix-6-more) lane_env+=(QA_MATRIX_DIR="$OUT/matrix" QA_INTAKE_EMAIL_DAILY_LIMIT=500)
      [ "$CONFIG" = playwright.qa-stress.config.ts ] && config=playwright.qa-matrix.config.ts ;;
    qa-matrix-*) lane_env+=(QA_MATRIX_DIR="$OUT/matrix")
      [ "$CONFIG" = playwright.qa-stress.config.ts ] && config=playwright.qa-matrix.config.ts ;;
  esac
  start=$(date +%s)
  env "${lane_env[@]}" flock "$LOCK" npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
    --project demo-blueprint-reliability --config firebase.json \
    "npx playwright test --config $config $file --trace off --reporter=line --output $OUT/_playwright/$lane" \
    > "$log" 2>&1
  code=$?
  # Every escape sequence out, not only colours: the line reporter's cursor moves ("ESC[1A ESC[2K") sit before its totals.
  clean=$(sed 's/\x1b\[[0-9;]*[A-Za-z]//g' "$log")
  passed=$(grep -oE '^ +[0-9]+ passed' <<<"$clean" | grep -oE '[0-9]+' | tail -1)
  failed=$(grep -oE '^ +[0-9]+ failed' <<<"$clean" | grep -oE '[0-9]+' | tail -1)
  skipped=$(grep -oE '^ +[0-9]+ skipped' <<<"$clean" | grep -oE '[0-9]+' | tail -1)
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$lane" "$code" "$(( $(date +%s) - start ))" "${passed:-0}" "${failed:-0}" "${skipped:-0}" \
    | tee -a "$summary"
  [ "$code" -eq 0 ] || status=1
done
exit "$status"
