#!/bin/bash
# Path-traced clip of one registered scene: export every frame of its loop, render, encode.
#   pathtrace/clip.sh <scene-id> [export|render|encode|all]
# Resumable at every step: frames already on disk are skipped (written as .part, then renamed).
# Settings via env: FPS=24 RES=730x450 SAMPLES=16 THREADS=4 VERSION=B EXTRA="--grime --no-jitter" TAG=_v2 (frames and mp4 get the suffix: a re-render beside the current clip)
#   MODE=static (default): one static.glb + small per-frame files, Blender sets the scene up once (out/<scene>/static)
#   MODE=perframe: one full GLB per frame (out/<scene>/glb, about 35 MB a frame), set up anew every frame
# Run long jobs as:  nohup nice -n 10 pathtrace/clip.sh pack-orders > pathtrace/out/pack-orders/clip.log 2>&1 &
set -euo pipefail
SCENE=${1:?scene id}; STEP=${2:-all}
HERE=$(cd "$(dirname "$0")" && pwd)
PY=${PY:-/home/user/spike-realistic-examples/pathtrace/.venv/bin/python}   # bpy 5.3.1 venv
FPS=${FPS:-24}; RES=${RES:-730x450}; SAMPLES=${SAMPLES:-16}; THREADS=${THREADS:-4}; VERSION_ENV=${VERSION:-}
EXTRA=${EXTRA:---grime --no-jitter}; MODE=${MODE:-static}
# per-scene settings (version, hdri, fixture gain, ...) from scenes.json; flags given in EXTRA come later and win
read -r SVER SARGS < <(node -e '
  const s = (require(process.argv[1])[process.argv[2]]) || {}; const a = [];
  for (const [k, v] of Object.entries(s)) if (k !== "version" && !k.endsWith("note")) { a.push("--" + k.replace(/_/g, "-")); if (v !== true) a.push(Array.isArray(v) ? v.join(",") : String(v)); }
  console.log(s.version || "-", a.join(" "));' "$HERE/scenes.json" "$SCENE")
VERSION=${VERSION_ENV:-$([[ $SVER != - ]] && echo "$SVER" || echo B)}
OUT=$HERE/out/$SCENE; GLB=$OUT/glb; ST=$OUT/static; FR=$OUT/frames_${RES}${TAG:-}
mkdir -p "$FR"
echo "== $SCENE $STEP mode=$MODE fps=$FPS res=$RES samples=$SAMPLES threads=$THREADS version=$VERSION settings=[$SARGS] extra=$EXTRA $(date -Is)"
if [[ $STEP == export || $STEP == all ]]; then
  if [[ $MODE == static ]]; then node "$HERE/export/export2_run.mjs" "$SCENE" "$ST" "static:$FPS"
  else mkdir -p "$GLB"; node "$HERE/export/export2_run.mjs" "$SCENE" "$GLB" "loop:$FPS"; fi
fi
if [[ $STEP == render || $STEP == all ]]; then
  if [[ $MODE == static ]]; then DRV=("$HERE/blender/render_static.py" "$ST"); else DRV=("$HERE/blender/render_seq.py" "$GLB"); fi
  "$PY" "${DRV[@]}" "$FR" -- --version "$VERSION" --res "$RES" --samples "$SAMPLES" \
    --threads "$THREADS" --log "$SCENE.render.log" $SARGS $EXTRA 2>&1 | grep --line-buffered -E "^FRAME|^SETUP|Traceback|Error:|HDRI"
fi
if [[ $STEP == encode || $STEP == all ]]; then
  W=${RES%x*}; H=${RES#*x}
  ffmpeg -loglevel error -y -framerate "$FPS" -i "$FR/%04d.png" -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p \
    -movflags +faststart "$OUT/${SCENE}_${W}x${H}_${FPS}fps${TAG:-}.mp4.part.mp4"
  mv "$OUT/${SCENE}_${W}x${H}_${FPS}fps${TAG:-}.mp4.part.mp4" "$OUT/${SCENE}_${W}x${H}_${FPS}fps${TAG:-}.mp4"
  echo "clip: $OUT/${SCENE}_${W}x${H}_${FPS}fps${TAG:-}.mp4"
fi
echo "== done $(date -Is)"
