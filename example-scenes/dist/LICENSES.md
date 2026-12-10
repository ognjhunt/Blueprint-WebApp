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
| `assets/industrial_workshop_foundry_1k.hdr` | Industrial Workshop Foundry (HDRI, 1k): light for the "Stack cases on a pallet" scene (place `plant-end-of-line`) | Dimitrios Savva (photography), Jarod Guest (processing) | https://polyhaven.com/a/industrial_workshop_foundry | CC0 1.0 |
| `assets/unfinished_office_night_1k.hdr` | Unfinished Office Night (HDRI, 1k): image-based light for the grocery-night place (scene grocery-restock) | Sergej Majboroda | https://polyhaven.com/a/unfinished_office_night | CC0 1.0 |
| `assets/hospital_room_2_1k.hdr` | Hospital Room 2 (HDRI, 1k): environment light for the "Move a supply cart into its bay" scene (place `hospital-corridor`) | Dimitrios Savva (photography), Jarod Guest (processing) | https://polyhaven.com/a/hospital_room_2 | CC0 1.0 |
| `assets/hospital_room_1k.hdr` | Hospital Room (HDRI, 1k): light for the food-plant place (scene "portion-food") | Oliksiy Yakovlyev | https://polyhaven.com/a/hospital_room | CC0 1.0 |
| `assets/unfinished_office_1k.hdr` | Unfinished Office (HDRI, 1k): image-based light for the data hall ("Move a fibre patch cord") | Sergej Majboroda | https://polyhaven.com/a/unfinished_office | CC0 1.0 |
| `assets/kloofendal_overcast_puresky_1k.hdr` | Kloofendal Overcast (Pure Sky) (HDRI, 1k): sky light and background of the glasshouse place (scene "Pick ripe tomato trusses") | Greg Zaal | https://polyhaven.com/a/kloofendal_overcast_puresky | CC0 1.0 |
| `assets/smooth_concrete_floor_diff_1k.jpg`, `assets/smooth_concrete_floor_nor_gl_1k.jpg`, `assets/smooth_concrete_floor_rough_1k.jpg` | Smooth Concrete Floor (1k) | Dimitrios Savva | https://polyhaven.com/a/smooth_concrete_floor | CC0 1.0 |
| `assets/gear_store_1k.hdr` | Gear Store (HDRI, 1k): light for the pharmacy back room (scene `pharmacy`) | Dimitrios Savva (photography), Jarod Guest (processing) | https://polyhaven.com/a/gear_store | CC0 1.0 |
| `assets/wood_floor_diff_1k.jpg`, `assets/wood_floor_nor_gl_1k.jpg`, `assets/wood_floor_rough_1k.jpg` | Wood Floor (1k): the wood-look vinyl floor of the pharmacy back room, lightened in code | Dimitrios Savva | https://polyhaven.com/a/wood_floor | CC0 1.0 |
| `assets/storeroom_1k.hdr` | Storeroom (HDRI, 1k): light for the "Fold towels and linens" scene | Greg Zaal | https://polyhaven.com/a/storeroom | CC0 1.0 |
| `assets/concrete_floor_painted_diff_1k.jpg`, `assets/concrete_floor_painted_nor_gl_1k.jpg`, `assets/concrete_floor_painted_rough_1k.jpg` | Concrete Floor Painted (1k): laundry room floor, colour shifted to grey in code | Rob Tuytel | https://polyhaven.com/a/concrete_floor_painted | CC0 1.0 |
| `assets/curly_teddy_natural_nor_gl_1k.jpg` | Curly Teddy Natural (1k normal map only): tiled small as the terry loop surface of the towels | Rico Cilliers | https://polyhaven.com/a/curly_teddy_natural | CC0 1.0 |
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
- `clips/palletize.mp4`: a frame-by-frame recording of the "Stack cases on a pallet at the end of a packaging line" scene. Its mobile
  base, shipping cases, 48 x 40 in pallet, dolly and marker tags, stretch-wrapped loads, hand pallet jack, case sealer, scrap bin,
  clipboard, dock door and bollards are modelled in code; the wood grain, case prints and labels are drawn in code.
- `clips/pharmacy.mp4`: a frame-by-frame recording of the "Pick a medicine box for a pickup order" scene. Its shelving, medicine cartons (colour blocks and shapes only, no words), paper bags, lockers, bench, kick stool, dome camera, room and the wheeled humanoid are modelled in code.
- `clips/hospital-carts.mp4`: a frame-by-frame recording of the "Move a supply cart into its bay" scene. Its hospital
  corridor (sheet vinyl, skirting, bumper rails, corner guards, doors, ceiling grid and LED panels, supply room, side
  passage), the wire supply cart, supplies, sanitiser dispenser, pin board, wet-floor sign, linen hamper and
  extinguisher are modelled in code with procedural canvas textures; notices and labels are plain colour blocks.
- `clips/fold-towels.mp4`: a frame-by-frame recording of the "Fold towels and linens" scene. Its towels, canvas cart,
  dryers, wire rack, detergent drum, drain, clock, light battens, column stand and table are modelled in code
  (`src/props/towel.js`, `src/props/laundry.js`, `src/environments/laundry-room.js`, `src/scenes/fold-towels.js`).
- `clips/cafe-cups.mp4`: a frame-by-frame preview recording of the "Fill cups from a tap dispenser" scene (the wheeled humanoid and the café are modelled in code; tap tower, paper cups, lids, dispenser, espresso machine, grinder, shelves, jars, tins, syrups, pastry case, menu board of plain colour blocks, lamps and furniture carry no marks or words).
- `clips/datacentre-cables.mp4`: a frame-by-frame recording of the "Move a fibre patch cord to another port" scene.
- The data hall is modelled in code too: racks, rails, switches, SFP modules, patch panels, lacing bars, cable managers,
  LC uniboot plugs, patch cords, hook-and-loop straps, link lights, raised-floor tiles (drawn in code), cable trays,
  light fittings, cooling units, a step stool and a crash cart. Port labels are bars and dots; nothing is readable.
- `clips/greenhouse-tomatoes.mp4`: a frame-by-frame preview recording of the "Pick ripe tomato trusses" scene. The glasshouse, the tomato plants, trusses, leaves, crates, pipe rail, gutters, the trolley and the harvesting tool in it are modelled in code (`src/props/greenhouse.js`, `src/props/harvest-trolley.js`, `src/environments/glasshouse.js`).
- `clips/portion-food.mp4`: a frame-by-frame recording of the "Portion food into meal trays" scene. Its food-plant room, arm
  covers, clamshell scoop, stainless frames, modular belt, meal trays, hotel pans, rice and vegetables, speed racks,
  sink, hose reel and the rest are modelled in code (`src/environments/food-plant.js`, `src/props/food-plant.js`,
  `src/scenes/portion-food.js`). No brand, logo or readable name is used.
- `clips/sort-parcels.mp4`: a frame-by-frame preview recording of the "Feed parcels onto a sorting belt, label up" scene.
  Its induction belt, gravity chute with metering flap, receiving tray, parcels (poly mailers, padded mailers, small
  boxes, the heap drawn instanced), station post with stack light and colour-block screen, columns, racks,
  totes and the humanoid are modelled in code (`src/props/parcels.js`, `src/props/induction.js`,
  `src/environments/parcel-induction.js`, `src/scenes/sort-parcels.js`). Shipping labels are bars, blocks and
  barcode-style stripes only; no brand, carrier, logo, readable name or address is used.
- `clips/grocery-restock.mp4`: a frame-by-frame recording of the "Restock the dairy shelves overnight" scene. Its light grey
  multideck case, white price strips and shelf tags, yogurt cups, tubs, cartons, bottles and jugs, crates, dolly, roll
  cage, chest freezers, dry-goods gondola, ceiling pendants, exit sign and the store are modelled in code
  (`src/props/grocery.js`, `src/environments/grocery-night.js`, `src/scenes/grocery-restock.js`). Product prints and tags
  are plain colour blocks and bars: no brand, store name, price or readable word.
- `clips/move-totes.mp4`: a frame-by-frame preview recording of the "Move totes from a cart lane onto a conveyor" scene.
  Its gravity flow lane cart with escapement, belt conveyor, scan tunnel, photo eyes, divided totes with hand-holds and
  polybagged goods, plain autonomous carts, fiducial tags, guard rails, rack rows and the legged humanoid are modelled
  in code (`src/props/transfer.js`, `src/environments/warehouse-transfer.js`, `src/scenes/move-totes.js`). Labels,
  tags and screens are colour blocks; no brand, logo or readable name is used.
- Everything else in the scenes is modelled in code in `src/`: the station frame, casters, cameras, the suction tool,
  cables, totes, stack bins, wire shelving, flow rack, side tables, cartons, flat-packs, tape, label printer, labels,
  conveyor, bottles, jars, product boxes, pallets, the cart, the building and the studio sweep. Labels and product
  prints are blank, using plain colour fields and barcode-style stripes. No brand, logo or readable name is used.
