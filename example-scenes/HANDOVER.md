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
| portion-food | Done, reviewed; v2 in (2026-12-10) | v1's grey blotches on the arm's joint caps are gone in v2 (`renormal_by` in scenes.json); loop clean (seam 3.12 against median 2.8). Rice still reads as powder |
| move-totes | Done, reviewed | Far racks a little flat |
| cafe-cups | Done, reviewed | Window is a plain bright panel; foreground jar milky |
| palletize | Done, reviewed; owner kept the pop | At about 9.5 s (frames 229 to 230) two cases vanish as the stack resets |
| hospital-carts | Done, reviewed | Wall scuffs too even |
| fold-towels | Done, reviewed | Warm, flat cast over the room; more frame-to-frame noise than the others (faint shimmer on the dryer glass) |
| datacentre-cables | Done, reviewed (24 samples) | The right hand covers the plug, so the unplug and plug-in are not seen; the wheeled base is below the frame |
| grocery-restock | Done, reviewed | The single pot added is small among hundreds; a plastic band on the floor reads as a stray bright line |
| pharmacy | Done, reviewed | The open container reads as a small cardboard box, not a paper bag; the drop is seen from behind |
| sort-parcels | Done, reviewed | Far background a soft photo with a smear at the left; around 9 s the lifted box passes very close to the box beside it |
| greenhouse-tomatoes | Done, reviewed; half-second fade at the seam (owner's pick), 10.5 s | During the fade the trolley and arm show faintly in two places; the truss in the tool is small; busy frame |

A clip that the queue commits by itself says "not yet reviewed" in its commit message. Review it before calling
it done: look at frames 17, 79, 144 and 216 and at the loop seam (frame 263 against frame 0), and say plainly
what works and what is weak.

Decided by the owner on 2026-12-10: palletize keeps the pop (`palletize.mp4`; `palletize_fade.mp4` is not
used). Greenhouse gets a half-second dissolve at the loop seam: `pathtrace/loop_fade.py` fades the last 12 frames
into the first 12, so `greenhouse-tomatoes.mp4` is 252 frames (10.5 s). The version without the fade is
`pathtrace/out/greenhouse-tomatoes/greenhouse-tomatoes_730x450_24fps_pop.mp4` (not committed).

Portion-food v2 replaced `portion-food.mp4` on 2026-12-10 after review (joint caps clean, seam clean).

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

Five helper cloud sessions rendered sort-parcels, pharmacy, grocery-restock, fold-towels and datacentre-cables, each
pushing its clip to its own branch (`claude/photoreal-<scene>`); a sync script copied them onto
`claude/sharp-thompson-sm351l`. All twelve were in by 17:24 UTC on 2026-12-10.

## Where the clips go on the website (owner, 2026-12-10)

Option A of the three shown: the hero's "Example job" card plays the clips instead of the line drawing. The twelve
are split: the home page card has the six kinds of the "Start from an example" tiles (pack-orders, fold-towels,
palletize, portion-food, move-totes, sort-parcels); the Find jobs page (`/jobs`) shows the
other six (pharmacy, grocery-restock, hospital-carts, cafe-cups, datacentre-cables, greenhouse-tomatoes) in place of
the five real sample jobs, which are gone (owner: replace them). Each keeps the sample-job layout, with made-up
details written for it and labelled as made up (owner: "writing made up details is fine"); copy in
`client/src/lib/publicCopy.ts` (`SAMPLE_JOBS`). The site serves web copies from
`client/public/example-clips/` with posters in `client/public/example-clip-posters/`, encoded from the masters here.
The portion-food web copy and poster were re-encoded from v2. If a master changes, re-encode its web copy
(`-crf 23`, no audio, `+faststart`) and its poster (first frame) the same way.

Live since 2026-12-10 (pull requests 1550 and 1551). The owner found the hero too tall with the clip (751 px at
1440x900, against 595 before) and chose the "full frame" card of two shown: one head row (the tag with "Computer-made,
not a real site" under it, previous / "1 of 6" / next, pause), one-line titles and lines, tighter spacing, the clip
uncropped; the hero is 594 px again. The other, a 16:9 crop, stayed about 27 px taller. The card's example answers
carry the tags a site's job page shows today (`siteResponseTag`: Sent its offer, Confirmed your request, Applied, Need
more details); the owner chose them over the three plain answers, so the home card shows no "Not a fit".

## After all twelve are rendered (as it was planned)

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
