"""Camera-ish post after denoising: slight lens softness, faint lateral chromatic aberration, sensor grain.
usage: .venv/bin/python blender/post.py in.png out.png [--grain 0.012] [--soft 0.5] [--seed N] [--half out_half.png]
"""
import argparse
import numpy as np
from PIL import Image, ImageFilter

ap = argparse.ArgumentParser()
ap.add_argument('inp'); ap.add_argument('out')
ap.add_argument('--grain', type=float, default=0.006)
ap.add_argument('--soft', type=float, default=0.4, help='gaussian radius in px, blended 60%')
ap.add_argument('--ca', type=float, default=0.6, help='lateral CA at the corners, px')
ap.add_argument('--seed', type=int, default=1)
ap.add_argument('--half', default='')
a = ap.parse_args()

im = Image.open(a.inp).convert('RGB')
W, H = im.size
if a.soft > 0:
    im = Image.blend(im, im.filter(ImageFilter.GaussianBlur(a.soft)), 0.6)
x = np.asarray(im).astype(np.float32) / 255.0
if a.ca > 0:  # scale R up and B down slightly about the centre
    def scale(ch, s):
        c = Image.fromarray((ch * 65535).astype(np.uint16).astype(np.int32), 'I')
        nw, nh = int(round(W * s)), int(round(H * s))
        r = c.resize((nw, nh), Image.BICUBIC)
        l, t = (nw - W) // 2, (nh - H) // 2
        r = r.crop((l, t, l + W, t + H))
        return np.asarray(r).astype(np.float32) / 65535
    k = a.ca / (0.5 * np.hypot(W, H))
    x[..., 0] = scale(x[..., 0], 1 + 2 * k); x[..., 1] = scale(x[..., 1], 1 + k)  # only enlarge: no empty border
if a.grain > 0:
    rng = np.random.default_rng(a.seed)
    lum = x.mean(axis=2, keepdims=True)
    amp = a.grain * (0.55 + 0.9 * np.sqrt(np.clip(lum, 0, 1)) * (1 - 0.6 * lum))  # photon-ish: more in mids
    g = rng.normal(0, 1, (H, W, 1)).astype(np.float32)
    c = rng.normal(0, 0.35, (H, W, 3)).astype(np.float32)
    n = Image.fromarray(np.clip((g + c) * 40 + 128, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.45))
    n = (np.asarray(n).astype(np.float32) - 128) / 40 * 1.6
    x = x + amp * n
out = Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8))
out.save(a.out)
if a.half:
    out.resize((W // 2, H // 2), Image.LANCZOS).save(a.half)
