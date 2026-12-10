#!/bin/bash
# Render every photoreal clip that is still missing, in order, then portion-food once more (v2, re-shaded arm caps).
# Safe to rerun after any stop: finished clips are skipped and a half-rendered clip resumes at its next frame.
# Each finished clip is copied to example-scenes/clips/photoreal/<scene>.mp4; with AUTOPUSH=1 it is committed and pushed.
#   cd example-scenes && AUTOPUSH=1 nohup pathtrace/queue.sh >> pathtrace/out/queue.log 2>&1 &
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/.." && pwd); DEST=$ROOT/clips/photoreal
LIST=${LIST:-"pack-orders portion-food move-totes cafe-cups palletize hospital-carts fold-towels datacentre-cables grocery-restock pharmacy sort-parcels greenhouse-tomatoes"}
mkdir -p "$DEST" "$HERE/out"

keep() {  # keep <mp4 path> <file name in clips/photoreal>
  cp "$1" "$DEST/$2" || return
  [[ ${AUTOPUSH:-0} == 1 ]] || return 0
  ( cd "$ROOT" && git add "clips/photoreal/$2" \
    && git commit -q -m "Photoreal clip: $2 (rendered by the queue, not yet reviewed)" \
         -m "Co-Authored-By: Claude <noreply@anthropic.com>" \
    && git push -q origin HEAD ) || echo "commit or push failed for $2 $(date -Is)"
}

for s in $LIST; do
  mp4=$HERE/out/$s/${s}_730x450_24fps.mp4
  if [[ ! -f $mp4 ]]; then
    echo "start $s $(date -Is)"; mkdir -p "$HERE/out/$s"
    nice -n 10 "$HERE/clip.sh" "$s" >> "$HERE/out/$s/clip.log" 2>&1 || { echo "FAILED $s $(date -Is)"; continue; }
    echo "done $s $(date -Is)"
  fi
  [[ -f $DEST/$s.mp4 ]] || keep "$mp4" "$s.mp4"
done

s=portion-food; mp4=$HERE/out/$s/${s}_730x450_24fps_v2.mp4
if [[ ! -f $mp4 ]]; then
  echo "start $s v2 $(date -Is)"
  TAG=_v2 nice -n 10 "$HERE/clip.sh" "$s" >> "$HERE/out/$s/clip_v2.log" 2>&1 || echo "FAILED $s v2 $(date -Is)"
fi
[[ -f $mp4 && ! -f $DEST/${s}_v2.mp4 ]] && keep "$mp4" "${s}_v2.mp4"
echo "queue done $(date -Is)"
