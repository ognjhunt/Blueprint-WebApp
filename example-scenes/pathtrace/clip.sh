#!/bin/bash
# Path-traced clip of one registered scene: export every frame of its loop, render, encode.
#   pathtrace/clip.sh <scene-id> [export|render|encode|all]
# Resumable at every step: frames already on disk are skipped (written as .part, then renamed).
# Settings via env: FPS=24 RES=730x450 SAMPLES=30 THREADS=3 VERSION=B EXTRA="--grime --no-jitter"
# Run long jobs as:  nohup nice -n 10 pathtrace/clip.sh pack-orders > pathtrace/out/pack-orders/clip.log 2>&1 &
set -euo pipefail
SCENE=${1:?scene id}; STEP=${2:-all}
HERE=$(cd "$(dirname "$0")" && pwd)
PY=${PY:-/home/user/spike-realistic-examples/pathtrace/.venv/bin/python}   # bpy 5.3.1 venv
FPS=${FPS:-24}; RES=${RES:-730x450}; SAMPLES=${SAMPLES:-30}; THREADS=${THREADS:-3}; VERSION=${VERSION:-B}
EXTRA=${EXTRA:---grime --no-jitter}
OUT=$HERE/out/$SCENE; GLB=$OUT/glb; FR=$OUT/frames_${RES}
mkdir -p "$GLB" "$FR"
echo "== $SCENE $STEP fps=$FPS res=$RES samples=$SAMPLES threads=$THREADS version=$VERSION extra=$EXTRA $(date -Is)"
if [[ $STEP == export || $STEP == all ]]; then
  node "$HERE/export/export2_run.mjs" "$SCENE" "$GLB" "loop:$FPS"
fi
if [[ $STEP == render || $STEP == all ]]; then
  "$PY" "$HERE/blender/render_seq.py" "$GLB" "$FR" -- --version "$VERSION" --res "$RES" --samples "$SAMPLES" \
    --threads "$THREADS" --log "$SCENE.render.log" $EXTRA 2>&1 | grep --line-buffered -E "^FRAME|Traceback|Error|HDRI"
fi
if [[ $STEP == encode || $STEP == all ]]; then
  W=${RES%x*}; H=${RES#*x}
  ffmpeg -loglevel error -y -framerate "$FPS" -i "$FR/%04d.png" -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p \
    -movflags +faststart "$OUT/${SCENE}_${W}x${H}_${FPS}fps.mp4.part.mp4"
  mv "$OUT/${SCENE}_${W}x${H}_${FPS}fps.mp4.part.mp4" "$OUT/${SCENE}_${W}x${H}_${FPS}fps.mp4"
  echo "clip: $OUT/${SCENE}_${W}x${H}_${FPS}fps.mp4"
fi
echo "== done $(date -Is)"
