# generic humanoid

```js
import { createHumanoid } from './src/humanoid/index.js';
const bot = createHumanoid();                    // legs (default)
const wbot = createHumanoid({ base: 'wheels' }); // same upper body on a wheeled base
scene.add(bot.root);
```

Everything is built in code at load (no files), in metres. `root` has the feet (or the base) on y = 0, facing +z.
Robot's left is +x. Pure: no randomness, no clock. Same inputs, same pose.

| member | |
|---|---|
| `root`, `height` | THREE.Group; 1.72 m (legs) / 1.75 m at full lift (wheels) |
| `joints` | named nodes: `pelvis, waist, chest, neck, head`; per side `_L`/`_R`: `shoulder, elbow, forearm, wrist, hand, grip`, fingers `index|middle|ring|little_S_1..3`, `thumb_S_0..3`; legs: `hip, knee, ankle, foot`. Wheels: `base, liftAnkle, liftKnee, liftHip, wheel_FL|FR|RL|RR_steer / _spin` |
| `limits` | per joint `{x:[min,max], ...}` radians |
| `setJoint(name, x, y, z)` | set a joint's Euler angles, clamped to its limits |
| `reachTo(side, pos, quat?, elbowHint?)` | analytic two-bone arm IK. Puts the `grip_S` point (inside the palm) at `pos`. `quat` = world orientation of the hand frame (identity: fingers -y, palm toward the midline, thumb +z). If the wrist would leave its limits the hand takes the nearest reachable orientation and the position is re-solved. Returns `{reached, error}` (reached = within 1.5 cm). `side`: `'L'|'R'|'left'|'right'` |
| `setGrip(side, 0..1, 'pinch'|'wrap')` | finger curl; the thumb pose is solved once per style so it opposes the index |
| `lookAt(pos)` | neck yaw/pitch toward a world point (clamped) |
| `setTorso(yaw, lean)` | waist yaw, forward lean (radians) |
| `idle(t)` | tiny breathing settle (chest, head; and the lift link on wheels). Call after posing |
| `restPose()` | relaxed stance (knees ~15 deg, hips back, torso a few degrees forward, arms slightly away from the body) |
| `setStance(crouch 0..1, {sway, shift, yaw}?)` | legs: feet stay planted, knees/hips take the bend (0 = relaxed stand, 1 = deep squat); pelvis tips forward and goes back. Wheeled: same as `setLift(1 - crouch)`. Returns `{reached, error}` |
| `setFeet(leftAnkle?, rightAnkle?)` | move the planted ankle targets (root-local) and re-solve |
| `solveLeg(side, ankleWorld, footYaw)` | legs only: analytic leg IK, sole kept flat |

For a reach or place, call `setStance(0.3..0.4)` and a smaller `setTorso` lean first, then `reachTo`.

Rotation conventions (rest frames are world-aligned): shoulder `XZY` (x<0 raises the arm forward), elbow x<0 flexes, forearm y rolls, wrist `XZY` (z flexes toward the palm), hip `YZX`, knee x>0 flexes, ankle `XZY`, waist/neck `YXZ`.

Wheeled extras:
- `setLift(0..1)`: 0 folded (about 1.25 m tall), 1 full (about 1.75 m). The hip stays straight above the base centre.
- `setLiftForward(m)` / `getLiftForward()`: carry the hip, and the whole upper body with it, `m` metres forward of the base centre (+z), pelvis level, height unchanged. Use it to stand close and upright at a counter, shelf or rack instead of leaning the torso over the base front. Default 0 (the pose above). Clamped to 0..0.26 m, and per lift to what is clean: 0.26 from lift 0.6 up (0.257 at lift 1), about 0.16 at lift 0.5, 0.05 at 0.3, 0 at lift 0. Kept across `setLift`; `getLiftForward()` returns the offset in effect at the current lift.
- `setBasePose(x, z, yaw, wheelState?)`: place the base; `wheelState` = `[{steer, spin}] x4` (FL, FR, RL, RR).
- `drive(t, path)`: `path(t) -> {x, z, yaw}`. Places the base at `path(t)` and sets each wheel's steer and spin by integrating the path from 0 to t in fixed steps (so it is a pure function of t). Returns the wheel state.

The upper body (pelvis up) never reads the lower body; legs and the wheeled base are interchangeable under `pelvis`.
Looks best with an environment map (PMREM), ACES tone mapping, soft shadows and some ambient occlusion (the preview uses GTAO).
Preview: `preview/humanoid.html?shot=front` (`&base=wheels&shot=wthreequarter`), shots via `node tools/shoot-humanoid.mjs <round>` (`w…` rounds = wheeled).

## Walking and two-hand carry (legs; additive, older names unchanged)

| member | |
|---|---|
| `pathFromWaypoints([{x, z, yaw?, wait?}], {speed=0.5, turnRate=0.7, start=0, sideStep=0.3})` | timed keyframes `[{t, x, z, yaw}]`: turns in place toward each segment (or to `yaw`), then walks it. Moves shorter than `sideStep` are made without turning (side or back steps) |
| `samplePath(path, t)` | body pose `{x, z, yaw}` at t (eased keyframes, or `path` may be a function of t) |
| `planSteps(path, opts?)` | footstep plan (cached per path and options). Fixed step slots (`stepTime` 0.72 s, swing 70%), steps up to `maxStep` 0.36 m and `maxYaw` 0.4 rad, alternating feet, so a turn on the spot is made of steps. A foot with nothing to do does not step (`minLen` 0.04 m, `minTurn` 0.1 rad); the last step of a run is 30% slower; lift scales with step length. `initFeet {L, R}` starts the feet elsewhere (a seamless loop passes `planSteps(...).end`) |
| `feetAt(path, t, opts?)` | both feet at t: flat footprint `x, z, yaw`, `pitch` (heel up > 0), `ankle {x, y, z}`, `contact`, `phase`, `pivot` (`toe`/`heel`/`flat`), plus `w`, `load {L, R}`, `sway {L, R}` |
| `walk(t, path, {crouch, lean, torsoYaw, arms, sway=0.7, kneeMin=0.17, stepTime, lift, maxStep, maxYaw, width}?)` | pure function of t and path. Feet: the trailing foot rises onto its toe before lift-off (heel up to about 20 deg, toe fixed), the leading foot lands heel first (about 6 deg) and rolls flat; the planted contact point does not move. Body: the loaded knee is about 19 deg at mid-stance (`kneeMin` lets an unloaded leg straighten to about 10 deg), the torso stays within about 1 deg of vertical, the pelvis follows the path at its own pace kept over the loaded feet, leans over the stance foot (and onto the first stance foot before the first step), counter-rotates a little. Arms swing with forward steps only (`arms: false` leaves them alone). Blends from standing into walking and back by itself. Returns `{feet, contacts, w, load, pelvis}` |
| `carryPose(size, {dy=-0.15, gap=0.12}?)` | where a box is held: level, close in front of the belly (near wall `gap` ahead of the chest axis), top edge between navel and lower chest, turning with the body |
| `carry(centre|null, size, {quaternion, open, grip=0.35, handY=0.03, handZ=-0.05, handOut=0.01, handPitch=-0.95}?)` | palms flat on the two long sides (`size.x` across the body), fingers forward and down, upper arms hanging close to vertical, elbows about 95 deg, forearms level. `null` = hold at `carryPose`. Returns the box pose `{position, quaternion, reached}`: put the box there each frame |
| `bendFor(height)` | `{crouch, lean}` that brings the hands to a box resting at `height` |
| `pickUpFrom(height, amount 0..1, size, opts?)` / `setDownAt` (same function) | amount 1 = box on the surface (bottom at `height`), 0 = held at `carryPose`. The box first rises straight up by `opts.clearance` (default 0.12 m) over the first `clearFrac` (0.4) of the move, then travels in; set-down runs it backwards. Knees, hips and waist share the bend. `opts.walk = {t, path, options}` combines it with `walk`; `opts.boxPosition` fixes the surface spot; `opts.open` spreads the hands for approach and release |
| `relaxArms(swing)` | arms hanging, with a swing amount (used by `walk`) |

Recipe, per frame (see `loopScenario()` in `preview/humanoid-carry.js`):
```js
let GAIT = { stepTime: 0.58, maxStep: 0.34, lead: 1.2 };
for (let i = 0; i < 3; i++) GAIT = { ...GAIT, initFeet: bot.planSteps(path, GAIT).end };  // only for a seamless loop
// bend to the cart, hands come in open:  bot.walk(t, path, {...GAIT, ...bendScaled}); bot.carry(PICK, SIZE, {open: 1, quaternion})
// hands close (a visible pause):         bot.carry(PICK, SIZE, {open: 1 - k, quaternion})
// lift clear of the lip, then in:        box = bot.pickUpFrom(0.75, 1 - k, SIZE, {walk: {t, path, options: GAIT}, boxPosition: PICK, quaternion})
// carry while turning and stepping:      bot.walk(t, path, {...GAIT, arms: false}); box = bot.carry(null, SIZE)
// set down (over, then down), let go:    box = bot.setDownAt(0.8, k, SIZE, {walk: {...}, boxPosition: PLACE, quaternion}); then carry(PLACE, SIZE, {open: k})
tote.position.copy(box.position); tote.quaternion.copy(box.quaternion);
```
Blend the arms between `relaxArms` (what `walk` leaves) and the carry pose by slerping joint quaternions, as the demo does.
Parcel feeding at a belt: a short `pathFromWaypoints([{x:0,z:0,yaw:0}, {x:0,z:0,yaw:Math.PI/2,wait:1}, {x:0.15,z:0.1,yaw:Math.PI/2}, {x:0.15,z:0.1,yaw:0}])` gives a quarter turn made of steps and a side shuffle without turning; combine with `pickUpFrom(binHeight, ...)` and `setDownAt(beltHeight, ...)` as above.

Demo: `preview/humanoid-carry.html` is the 11.0 s seamless loop (cart with a gravity roller queue, a quarter turn and two steps, indexing conveyor); `?layout=long` is the earlier 21 s version with a 2 m walk. Camera: `campos`, `camtgt`, `fov`; size: `w`, `h`.
Checks: `node tools/humanoid-gait.mjs measure x [fps] [query]` (contact-point drift, knee change per frame, mid-stance knee, torso tilt, heel angles, pelvis over support, pelvis speed, loop seam), `stills <name> <t,t,...> [query]`, `sheet <name> [fps] [query] [t0] [t1]`, `LOOP=1 ... clip <name> 24 "" 0 11` (clip plus a two-per-second contact sheet from the same frames). `node tools/humanoid-eval.mjs <snippet.js> [query]` runs a snippet in the demo page without rendering.
