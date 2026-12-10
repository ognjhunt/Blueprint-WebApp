# Photoreal example clips: handover

Written 2026-12-10, 14:05 UTC, so that another session can finish this work without the first one.
Branch: `claude/vigilant-meitner-xyrfp2`. Read the repo's `CLAUDE.md` and `AGENTS.md` first; they apply.

## What the work is

The home page has an "Example job" card that shows a flat line-art animation. The owner wants it replaced or
joined by short, realistic, code-made clips of AI robots doing real kinds of jobs in real kinds of places.
There are twelve scenes in `example-scenes/src/scenes/` (registry: `src/scenes/index.js`). Each is an
11-second loop. Each is path traced with Blender Cycles into a 730x450, 24 fps clip (264 frames).
The owner chose this path-traced look. How the renderer works: `pathtrace/README.md`. Per-scene settings:
`pathtrace/scenes.json`.

## Where each clip stands

Finished clips are in `example-scenes/clips/photoreal/<scene>.mp4`.

| Scene | State | Known weak points |
|---|---|---|
| pack-orders | Done, reviewed | Warehouse floor is a photo, softer than the conveyor |
| portion-food | Done, reviewed; renders again as v2 | Grey blotches on the arm's joint caps (fixed for v2 by `renormal_by` in scenes.json). Rice reads as powder |
| move-totes | Done, reviewed | Far racks a little flat |
| cafe-cups | Done, reviewed | Window is a plain bright panel; foreground jar milky |
| palletize | Done, reviewed; owner's pick open | At about 9.5 s (frames 229 to 230) two cases vanish as the stack resets |
| hospital-carts | Done, reviewed | Wall scuffs too even |
| fold-towels | Rendering; 211 of 264 frames when the container restarted | |
| datacentre-cables | Queued (24 samples) | |
| grocery-restock | Queued | |
| pharmacy | Queued | |
| sort-parcels | Queued | |
| greenhouse-tomatoes | Queued | |

A clip that the queue commits by itself says "not yet reviewed" in its commit message. Review it before calling
it done: look at frames 17, 79, 144 and 216 and at the loop seam (frame 263 against frame 0), and say plainly
what works and what is weak.

Open decision for the owner, palletize: keep the pop (`palletize.mp4`), use the half-second fade
(`palletize_fade.mp4`), or change the scene so the cases do not have to vanish and render it again
(recommended, about 1.2 hours). The owner has not answered.

When `portion-food_v2.mp4` exists and looks right, it replaces `portion-food.mp4`.

## Carry on in the same container

If `example-scenes/pathtrace/out/` still holds frames, nothing needs setting up. Check whether the queue runs:

```bash
pgrep -af "pathtrace/queue.sh|render_static" ; tail -5 example-scenes/pathtrace/out/queue.log
```

If it does not, start it. It skips finished clips and resumes a half-rendered one at its next frame:

```bash
cd example-scenes && AUTOPUSH=1 nohup pathtrace/queue.sh >> pathtrace/out/queue.log 2>&1 &
```

A container restart kills it; start it again the same way. Measured speed at 16 samples and 4 threads:
15 to 24 seconds per frame, so 1.2 to 1.8 hours per clip (datacentre-cables at 24 samples about 2.6 hours).

## Start in a fresh container

Rendered frames are not in git, only the finished clips. To render the missing clips from nothing:

```bash
cd example-scenes && npm install
python3 -m venv pathtrace/.venv && pathtrace/.venv/bin/pip install bpy pillow
PY=$PWD/pathtrace/.venv/bin/python AUTOPUSH=1 nohup pathtrace/queue.sh >> pathtrace/out/queue.log 2>&1 &
```

- `mkdir -p pathtrace/out pathtrace/assets/hdri pathtrace/assets/tex` first. Without `assets/hdri` the renderer's own
  download of a backdrop photo fails with FileNotFoundError and the queue marks the clip FAILED within a minute.
- Faster and surer: fetch every file in `pathtrace/assets/downloads.json` with curl before starting. Backdrop photos
  (`.hdr`) go in `assets/hdri/`; each texture goes in its own folder, `assets/tex/<name>/<name>_diff_2k.jpg` (and
  `_nor_gl_2k`, `_rough_2k`), not loose in `assets/tex/`.
- `clip.sh` defaults `PY` to a path from the first container; pass `PY=$PWD/pathtrace/.venv/bin/python`.
- The queue renders only scenes with no mp4 in `pathtrace/out/`. In a fresh container copy the finished clips
  back first so they are skipped: for each file in `clips/photoreal/`, copy it to
  `pathtrace/out/<scene>/<scene>_730x450_24fps.mp4`. Do not copy the `_v2` or `_fade` files.
- The renderer downloads a scene's backdrop photo from Poly Haven if it is missing (host `dl.polyhaven.org`
  must be allowed). Every file used is listed in `pathtrace/assets/downloads.json` and `pathtrace/LICENSES.md`.
- The scene export runs in the pre-installed headless Chromium (Playwright); do not install another.

## Second container (2026-12-10, from 14:10 UTC)

A second session renders the missing clips in reverse order (greenhouse-tomatoes, sort-parcels, pharmacy, ...) on
branch `claude/sharp-thompson-sm351l`, and copies in whatever the first container pushes to
`claude/vigilant-meitner-xyrfp2`. It does not push to that branch: the first container's queue pushes without pulling,
so any other push there would make every later push of its own fail.

The renderer on `claude/vigilant-meitner-xyrfp2` fails on frame 1 of greenhouse-tomatoes and sort-parcels
(KeyError in `render_static.py`: a mesh that both moves and changes shape is moved after it was swapped out). Fixed
in commit `cc07fa3` on `claude/sharp-thompson-sm351l`. The other ten scenes are not affected.

## After all twelve are rendered

1. Show the owner every clip with what works and what is weak. The owner has asked to see each one as soon
   as it is ready.
2. Then the placement on the website. Nothing goes on the home page without the owner's go. Offer two or
   three ways side by side (for example: one clip in the hero card that rotates through the twelve; a clip
   that matches the example job shown; a small gallery lower on the page) and let the owner pick. Find the
   current card by searching `client/src` for "Example job".
3. For any public-copy change run `npm run check`, `npx vitest run client/tests` and the affected `e2e/`
   specs. The first two passed on this branch on 2026-12-10; the browser e2e suites have not been run.
4. No pull request unless the owner asks for one.

## Things already decided (do not undo without the owner)

- The arms are real, popular models; the humanoids are original designs in the class of current humanoids,
  not copies of any maker's robot.
- No maker names, logos, brand names, shop names, carrier names or readable invented names in any scene.
- Every clip stays labelled "Example job". The pages say "deployment", never "pilot". No price anywhere.
- Backdrop photos are CC0 from Poly Haven and are listed in `pathtrace/LICENSES.md`. Third-party reference
  photos were for study only and are never committed or published.
- 16 light samples per frame (datacentre-cables 24). 30 looked the same in a side-by-side test.

## Flagged, not asked for

- The clips add about 30 MB to the repo, and `example-scenes/` is large; trim before any merge to main.
- Draft preview clips on local `scene/*` branches are out of date and were never pushed; they are not needed.
