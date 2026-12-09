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
- `setBasePose(x, z, yaw, wheelState?)`: place the base; `wheelState` = `[{steer, spin}] x4` (FL, FR, RL, RR).
- `drive(t, path)`: `path(t) -> {x, z, yaw}`. Places the base at `path(t)` and sets each wheel's steer and spin by integrating the path from 0 to t in fixed steps (so it is a pure function of t). Returns the wheel state.

The upper body (pelvis up) never reads the lower body; legs and the wheeled base are interchangeable under `pelvis`.
Looks best with an environment map (PMREM), ACES tone mapping, soft shadows and some ambient occlusion (the preview uses GTAO).
Preview: `preview/humanoid.html?shot=front` (`&base=wheels&shot=wthreequarter`), shots via `node tools/shoot-humanoid.mjs <round>` (`w…` rounds = wheeled).
