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
# Writes test-results/qa-stress-lanes/<lane>.log and summary.tsv (lane, exit, seconds, passed, failed); exits 1 if any
# lane failed.
set -uo pipefail
cd "$(dirname "$0")/../.."
OUT=test-results/qa-stress-lanes
mkdir -p "$OUT"
LOCK=${BLUEPRINT_EMULATOR_LOCK:-/tmp/blueprint-audit-emulators.lock}

lanes=()
if [ "$#" -gt 0 ]; then
  for name in "$@"; do lanes+=("e2e/qa-stress/${name%.spec.ts}.spec.ts"); done
else
  while IFS= read -r file; do lanes+=("$file"); done < <(ls e2e/qa-stress/*.spec.ts | grep -v '/qa-matrix-' | sort)
fi

summary="$OUT/summary.tsv"
printf 'lane\texit\tseconds\tpassed\tfailed\n' > "$summary"
status=0
for file in "${lanes[@]}"; do
  [ -f "$file" ] || { echo "no such lane: $file" >&2; status=1; continue; }
  lane=$(basename "$file" .spec.ts)
  log="$OUT/$lane.log"
  start=$(date +%s)
  flock "$LOCK" npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
    --project demo-blueprint-reliability --config firebase.json \
    "npx playwright test --config playwright.qa-stress.config.ts $file --trace off --reporter=line --output $OUT/_playwright/$lane" \
    > "$log" 2>&1
  code=$?
  # Every escape sequence out, not only colours: the line reporter's cursor moves ("ESC[1A ESC[2K") sit before its totals.
  clean=$(sed 's/\x1b\[[0-9;]*[A-Za-z]//g' "$log")
  passed=$(grep -oE '^ +[0-9]+ passed' <<<"$clean" | grep -oE '[0-9]+' | tail -1)
  failed=$(grep -oE '^ +[0-9]+ failed' <<<"$clean" | grep -oE '[0-9]+' | tail -1)
  printf '%s\t%s\t%s\t%s\t%s\n' "$lane" "$code" "$(( $(date +%s) - start ))" "${passed:-0}" "${failed:-0}" | tee -a "$summary"
  [ "$code" -eq 0 ] || status=1
done
exit "$status"
