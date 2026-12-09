# Third-party files in this page

Throwaway comparison page. Every scene is an invented example; no real site, company or result is shown.

## Robot meshes: `assets/ur5e_2f85.glb`

One GLB holding the visual meshes of one Universal Robots UR5e arm and one Robotiq 2F-85 gripper, one node per URDF link
(the page uses it twice). Made by `tools/convert-meshes.mjs`: the COLLADA files below were loaded with three.js
ColladaLoader, put into their URDF link frames, merged per material, given re-computed creased normals, then
simplified to about 50 % of the triangles, quantised and compressed with gltfpack (meshopt). Materials in the page are
re-made in code; the source files carry no textures.

| Source repository | Commit | Paths used | Licence |
|---|---|---|---|
| https://github.com/UniversalRobots/universal_robots_ros2_description | d2d53bb3dd80ff343852c01464474fd2aee18453 | `meshes/ur5e/visual/base.dae`, `shoulder.dae`, `upperarm.dae`, `forearm.dae`, `wrist1.dae`, `wrist2.dae`, `wrist3.dae` | BSD-3-Clause (`LICENSE` at the repository root; `package.xml` names separate Universal Robots terms only for the ur20 and newer mesh folders, which are not used). Copy: `licenses/universal_robots_ros2_description.LICENSE.txt` |
| https://github.com/PickNikRobotics/ros2_robotiq_gripper | 5cede13bf15d66c016931e9b1da559599c982f9e | `robotiq_description/meshes/visual/2f_85/ur_to_robotiq_adapter.dae`, `robotiq_base.dae`, `left_knuckle.dae`, `right_knuckle.dae`, `left_finger.dae`, `right_finger.dae`, `left_inner_knuckle.dae`, `right_inner_knuckle.dae`, `left_finger_tip.dae`, `right_finger_tip.dae` | BSD-3-Clause, Copyright (c) 2022, PickNik Robotics. Copy: `licenses/ros2_robotiq_gripper.LICENSE.txt` |

Kinematics (joint origins and axes) follow `tests/fixtures/body_kinematics/universal_robots_ur5e_robotiq_2f85_sim/robot.urdf`
in the Blueprint pipeline repository.

Note: the source meshes carry the makers' marks as geometry: an embossed logo on the arm's joint caps and an
embossed wordmark on the gripper body. They are not readable at card size.

## Poly Haven assets (CC0)

| File | Asset | Author | Source | Licence |
|---|---|---|---|---|
| `assets/empty_warehouse_01_1k.hdr` | Empty Warehouse 01 (HDRI, 1k) | Sergej Majboroda | https://polyhaven.com/a/empty_warehouse_01 | CC0 1.0 |
| `assets/smooth_concrete_floor_diff_1k.jpg`, `assets/smooth_concrete_floor_nor_gl_1k.jpg`, `assets/smooth_concrete_floor_rough_1k.jpg` | Smooth Concrete Floor (1k) | Dimitrios Savva | https://polyhaven.com/a/smooth_concrete_floor | CC0 1.0 |

## Code

| File | Contains | Licence |
|---|---|---|
| `js/main.js` | three.js r187 (including its meshopt decoder and post-processing examples), bundled with esbuild | MIT, copy: `licenses/three.js.LICENSE.txt` |

## Made for this page

- `today.png`: a crop of the current home page card's line drawing (Blueprint's own art).
- `clips/arms.mp4`: frame-by-frame recording of the "Real arms" scene.
- Everything else in the scenes (station frame, casters, cameras, totes, flow racks, cartons, tape, labels, conveyor,
  bottles, jars, shelving, building, studio sweep) is modelled in code in `src/`. Labels are blank with plain
  barcode-style stripes; no brand, logo or readable name is used.
