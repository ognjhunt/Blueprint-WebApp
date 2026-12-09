# Third-party files in this page

A comparison page. Every scene is an invented example; no real site, company or result is shown.

## Robot meshes (modified)

| File | Contents |
|---|---|
| `assets/ur5e.glb` | Universal Robots UR5e arm, visual meshes, one node per URDF link |
| `assets/ur10e.glb` | Universal Robots UR10e arm, visual meshes, one node per URDF link |
| `assets/robotiq_2f85.glb` | Robotiq 2F-85 gripper and the UR-to-gripper adapter, visual meshes, one node per URDF link |

**These meshes are modified from the originals.** `tools/convert-meshes.mjs` loaded the COLLADA files below with
three.js ColladaLoader, put each into its URDF link frame (visual origins from `config/<model>/visual_parameters.yaml`),
merged it per material and re-computed creased normals. It then made two changes:

- **Marks removed.** The makers' marks were levelled into the surrounding surface: the embossed logo on every arm joint
  cap and the inlaid wordmark on both sides of the gripper body. Only shallow relief on the large flat faces was
  levelled. Nearby small details changed slightly; for example, two corner screw heads on one side of the gripper body
  are flattened.
- **Simplified.** The meshes were reduced to about 50 % of their triangles, quantised and compressed with gltfpack
  (meshopt).

The page's materials are made in code; the source files carry no textures.

| Source repository | Commit | Paths used | Licence |
|---|---|---|---|
| https://github.com/UniversalRobots/universal_robots_ros2_description | d2d53bb3dd80ff343852c01464474fd2aee18453 | `meshes/ur5e/visual/*.dae` and `meshes/ur10e/visual/*.dae` (`base`, `shoulder`, `upperarm`, `forearm`, `wrist1`, `wrist2`, `wrist3`); joint origins from `config/ur5e/default_kinematics.yaml` and `config/ur10e/default_kinematics.yaml` | BSD-3-Clause, see `LICENSE` at the repository root. `package.xml` names separate Universal Robots terms only for the ur20 and newer mesh folders, which are not used. Copy: `licenses/universal_robots_ros2_description.LICENSE.txt` |
| https://github.com/PickNikRobotics/ros2_robotiq_gripper | 5cede13bf15d66c016931e9b1da559599c982f9e | `robotiq_description/meshes/visual/2f_85/` (`ur_to_robotiq_adapter`, `robotiq_base`, `left_/right_knuckle`, `left_/right_finger`, `left_/right_inner_knuckle`, `left_/right_finger_tip`, all `.dae`); linkage origins from `robotiq_description/urdf/robotiq_2f_85_macro.urdf.xacro` | BSD-3-Clause, Copyright (c) 2022, PickNik Robotics. Copy: `licenses/ros2_robotiq_gripper.LICENSE.txt` |

To rebuild the files: run `node tools/convert-meshes.mjs` with checkouts of both repositories at these commits.
The `--keep-marks` switch leaves the marks in place; do not ship its output.

## Poly Haven assets (CC0)

| File | Asset | Author | Source | Licence |
|---|---|---|---|---|
| `assets/empty_warehouse_01_1k.hdr` | Empty Warehouse 01 (HDRI, 1k): light for every backdrop | Sergej Majboroda | https://polyhaven.com/a/empty_warehouse_01 | CC0 1.0 |
| `assets/empty_warehouse_01_6k.jpg` | Empty Warehouse 01, the tonemapped 8k JPG from Poly Haven (`.../HDRIs/extra/Tonemapped JPG/empty_warehouse_01.jpg`), resized to 6144 x 3072: the visible plate of the Photo backdrop | Sergej Majboroda | https://polyhaven.com/a/empty_warehouse_01 | CC0 1.0 |
| `assets/smooth_concrete_floor_diff_1k.jpg`, `assets/smooth_concrete_floor_nor_gl_1k.jpg`, `assets/smooth_concrete_floor_rough_1k.jpg` | Smooth Concrete Floor (1k) | Dimitrios Savva | https://polyhaven.com/a/smooth_concrete_floor | CC0 1.0 |
| `assets/comfy_cafe_1k.hdr` | Comfy Café (HDRI, 1k): environment light for the café counter place (scene `cafe-cups`) | Sergej Majboroda | https://polyhaven.com/a/comfy_cafe | CC0 1.0 |
| `assets/wood_floor_worn_diff_1k.jpg`, `assets/wood_floor_worn_nor_gl_1k.jpg`, `assets/wood_floor_worn_rough_1k.jpg` | Wood Floor Worn (1k): café floor | Dimitrios Savva | https://polyhaven.com/a/wood_floor_worn | CC0 1.0 |
| `assets/wood_table_worn_diff_1k.jpg`, `assets/wood_table_worn_nor_gl_1k.jpg`, `assets/wood_table_worn_rough_1k.jpg` | Wood Table Worn (1k): café worktops | Dimitrios Savva (photography), Rico Cilliers (processing) | https://polyhaven.com/a/wood_table_worn | CC0 1.0 |

## Code

| File | Contains | Licence |
|---|---|---|
| `js/main.js` | three.js r187 (including its meshopt decoder, GroundedSkybox and post-processing examples), bundled with esbuild | MIT, copy: `licenses/three.js.LICENSE.txt` |

## Made for this page

- `today.png`: a crop of the current home page card's line drawing (Blueprint's own art).
- `clips/arms.mp4`: a frame-by-frame recording of the "Pack orders into cartons" scene.
- `clips/cafe-cups.mp4`: a frame-by-frame preview recording of the "Fill cups from a tap dispenser" scene (the wheeled humanoid and the café are modelled in code; tap tower, paper cups, lids, dispenser, espresso machine, grinder, shelves, jars, tins, syrups, pastry case, menu board of plain colour blocks, lamps and furniture carry no marks or words).
- Everything else in the scenes is modelled in code in `src/`: the station frame, casters, cameras, the suction tool,
  cables, totes, stack bins, wire shelving, flow rack, side tables, cartons, flat-packs, tape, label printer, labels,
  conveyor, bottles, jars, product boxes, pallets, the cart, the building and the studio sweep. Labels and product
  prints are blank, using plain colour fields and barcode-style stripes. No brand, logo or readable name is used.
