"""Render a GLB sequence in one process. usage: render_seq.py <glbdir> <outdir> [first] [last] [--animseed] -- <render.py args>"""
import os, sys, runpy, time
here = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[1:]
extra = argv[argv.index('--') + 1:] if '--' in argv else []
argv = argv[:argv.index('--')] if '--' in argv else argv
anim = '--animseed' in argv; argv = [a for a in argv if a != '--animseed']
glbdir, outdir = argv[0], argv[1]
files = sorted(f for f in os.listdir(glbdir) if f.endswith('.glb'))
first = int(argv[2]) if len(argv) > 2 else 0
last = int(argv[3]) if len(argv) > 3 else len(files) - 1
os.makedirs(outdir, exist_ok=True)
for i in range(first, last + 1):
    out = os.path.join(outdir, f'{i:04d}.png')
    if os.path.exists(out): continue
    sys.argv = ['render.py', '--glb', os.path.join(glbdir, files[i]), '--out', out] + (['--seed', str(i)] if anim else []) + extra
    t = time.time()
    runpy.run_path(os.path.join(here, 'render.py'), run_name='__main__')
    print(f'FRAME {i} {time.time() - t:.1f}s', flush=True)
