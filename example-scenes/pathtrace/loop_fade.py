"""Dissolve a clip's loop seam: the last K frames fade into the first K, and the clip gets K frames shorter.

For a scene whose loop jumps at the seam (greenhouse-tomatoes: the trolley rolls on to the next plant and is back at
its stop when the loop starts again). Frame j < K of the result is frame N-K+j blended into frame j (smoothstep
weight); frames K..N-K-1 are the rendered frames unchanged. The last frame (N-K-1) runs on into the first (close to
frame N-K), so the loop has no cut; for the K frames of the dissolve the moving parts show faintly in both places.

    python pathtrace/loop_fade.py <frames dir> <out dir> [K=12]
    ffmpeg -framerate 24 -i <out dir>/%04d.png -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -movflags +faststart <clip>.mp4
"""
import os
import sys

from PIL import Image


def main(src: str, out: str, k: int = 12) -> None:
    frames = sorted(f for f in os.listdir(src) if f.endswith('.png'))
    n = len(frames)
    os.makedirs(out, exist_ok=True)
    for j in range(n - k):
        dst = os.path.join(out, f'{j:04d}.png')
        if j < k:
            x = (j + 0.5) / k
            w = x * x * (3 - 2 * x)
            a = Image.open(os.path.join(src, frames[n - k + j])).convert('RGB')
            b = Image.open(os.path.join(src, frames[j])).convert('RGB')
            Image.blend(a, b, w).save(dst)
        else:
            Image.open(os.path.join(src, frames[j])).save(dst)
    print(f'{n - k} frames in {out} ({k}-frame dissolve at the seam)')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 12)
