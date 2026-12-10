#!/usr/bin/env bash
# Encodes the computer-made example clips and their posters for the site.
#
#   scripts/media/encode-example-clips.sh <clips-dir> <posters-dir> [out-dir]
#
# <clips-dir> holds <slug>.mp4 and <posters-dir> holds <slug>.jpg (or .png). out-dir defaults to
# client/public; it gets example-clips/<slug>.av1.mp4, example-clips/<slug>.mp4 and
# example-clip-posters/<slug>.webp. The input and output directories must differ.
#
# The committed copies were made from the earlier web copies (H.264 730x450, 24 fps, already trimmed), not from the
# masters (example-scenes/clips/photoreal/, not in this repo). Point <clips-dir> at the masters to re-run from them.
#
# Per clip, no audio, faststart (moov first):
#   <slug>.av1.mp4  AV1 (SVT-AV1), served first to browsers that decode it. Tested: pack-orders 1426 KB -> 428 KB at SSIM 0.978.
#   <slug>.mp4      smaller H.264 for Safari on devices without AV1 hardware. It keeps the old name so old links work.
# HEVC was tried and left out (little gain over H.264 at the same quality).
# Poster: WebP, quality 72.
#
# Prints each file's size, duration and SSIM against its source (duration about the source's, SSIM about 0.96 or
# better), then the AV1 profile and level from which the <source> type string is built (see lib/exampleClips.ts).
set -euo pipefail

clips_in="${1:?usage: encode-example-clips.sh <clips-dir> <posters-dir> [out-dir]}"
posters_in="${2:?usage: encode-example-clips.sh <clips-dir> <posters-dir> [out-dir]}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
out="${3:-$root/client/public}"
clips_out="$out/example-clips"
posters_out="$out/example-clip-posters"
mkdir -p "$clips_out" "$posters_out"
if [ "$(cd "$clips_in" && pwd)" = "$(cd "$clips_out" && pwd)" ]; then
  echo "clips-dir and the output example-clips directory must differ" >&2
  exit 1
fi

for src in "$clips_in"/*.mp4; do
  slug="$(basename "$src" .mp4)"
  ffmpeg -y -loglevel error -i "$src" -an -c:v libsvtav1 -preset 4 -crf 44 -g 96 -pix_fmt yuv420p \
    -movflags +faststart "$clips_out/$slug.av1.mp4"
  ffmpeg -y -loglevel error -i "$src" -an -c:v libx264 -preset veryslow -crf 28 -profile:v high -pix_fmt yuv420p -g 96 \
    -movflags +faststart "$clips_out/$slug.mp4"
  for variant in av1.mp4 mp4; do
    f="$clips_out/$slug.$variant"
    dur="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f")"
    ssim="$(ffmpeg -hide_banner -i "$f" -i "$src" -lavfi ssim -f null - 2>&1 | sed -n 's/.*All:\([0-9.]*\).*/\1/p' | tail -1)"
    echo "$slug.$variant  $(( $(stat -c %s "$f") / 1024 )) KB  duration $dur  SSIM $ssim"
  done
done

for src in "$posters_in"/*.jpg "$posters_in"/*.png; do
  [ -e "$src" ] || continue
  base="$(basename "$src")"
  ffmpeg -y -loglevel error -i "$src" -c:v libwebp -quality 72 "$posters_out/${base%.*}.webp"
done

first="$(ls "$clips_out"/*.av1.mp4 | head -1)"
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,profile,level,pix_fmt -of compact "$first"
