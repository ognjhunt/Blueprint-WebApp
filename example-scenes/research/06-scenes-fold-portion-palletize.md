Scene sheets for the fold, portion and palletize jobs. Research was read-only on 2026-12-09.

Statuses: **C** = Confirmed (I opened the company's or customer's own page today). **P** = Press report. **S** = Seen in image (I downloaded and viewed it; the page is named). **U** = Unverified. **GP** = General practice (my own knowledge, not evidence).

## 1. Fold towels and linens

**Real deployments**
- **Weave Isaac 0.** Weave calls it "a stationary laundry folding robot": two arms on a central column, a head camera, and a white base on casters. Weave says "Businesses across California already run Isaac 0 every day and night" and lists laundromats, hotels and gyms. It folds "towels, linens, and garments"; 2,000+ hours and 1,000+ lbs a week. No business customer is named. (C, weaverobotics.com/business and the home page)
- **Weave limits and remote help.** The robot doesn't do large blankets or bed sheets. A Weave specialist takes over remotely for 5–10 second fixes, using the head and wrist cameras. (P, eweek.com/news/weave-8k-laundry-robot-needs-humans/)
- **Weave images.**
  - isaac-0-front.webp: orange two-finger grippers, a stereo camera bar on a mast, a lift column. (S)
  - isaac-folding.png: the robot set behind a plain desk-height table, with a shirt being folded, a canvas laundry hamper on a chair to its right and folded stacks nearby, in an office/loft. (S)
  - isaac-0-thumbnail.jpg: a home laundry room, front-load washers behind a wooden table, an unfolded pile on the right. (S)
  - Business-page image isaac0.webp: four home-type scenes; one panel shows a white plastic folding table in a wood-panelled room. (S)
  - I found no photo from a commercial site.
- **Dyna Taku (Dyna-2.1).** A wheeled semi-humanoid with two 7-DoF arms, a folding lower body and four steerable wheels. In the laundry workflow it loads and unloads the dryer into a basket, "snap[s] towels flat, fold[s] them," stacks them by size and shelves them at low and high heights. Dyna says it is "deploying in hotels, laundromats, and restaurants"; no site is named. (P, roboticstomorrow.com 2026-09-29 release; humanoidsdaily.com/news/dyna-taku-dyna-2-1-autonomous-laundry)
  - dyna.co itself only shows the towel prompt as an example. (C)
- **Dyna napkin folding.** Napkin folding at Din Tai Fung, with a figure of 1,590 napkins a shift. (U, search summaries of runtimewire and humanoid.guide; I could not open the articles)
- **Dyna at a laundromat.** A Sacramento laundromat install is reported without a source. (U, trycents.com)

**Recommended scene**
- **Place:** the back-of-house laundry room of a hotel or laundromat (GP). Front-load commercial dryers on one wall, a wire shelf rack, painted concrete or vinyl floor, fluorescent light.
- **Robot:** a two-arm station on a column (Weave form) behind a table about 75 cm high and about 150 × 75 cm (GP). Or Taku on wheels as the alternative.
- **Work cell:** the laundry cart or basket to the robot's left (GP: about 90 × 60 × 75 cm canvas cart), the table in front, folded stacks by size on the right.
- **Items:** white bath towels (GP: about 70 × 135 cm) and hand towels (about 40 × 75 cm).
- **Cycle, about 11 s:**
  1. Grab a corner from the cart.
  2. Lift it and shake it so it hangs from one corner.
  3. Regrasp the second corner and lay it flat (the "snap flat").
  4. Fold in half, then in half again.
  5. Place it on the matching stack.

**Five details that read as real**
- Two small orange-tipped grippers.
- The camera bar on a mast.
- A canvas hamper/cart.
- Uneven, slightly crumpled stacks of white towels.
- Dryers and a shelf rack in the background, with a person loading dryers nearby.

**Looks fake or like traditional automation**
- A flatwork folding tunnel or feeder.
- A caged cell.
- Towels that fold crisp and perfect.
- An empty white void.

**Hard to show in code**
- Cloth. Weave's stills frame a medium shot at about table distance, with the cloth half-folded on the table between the grippers.
- Show the before (a rumpled pile in the hamper) and the after (a soft rectangular stack). Cut or hide the shake.
- The table-level medium shot that the Weave images use reads best.

## 2. Portion food into trays

**Real deployments**
- **Chef Robotics.** "More than a dozen customer facilities across the US, Canada, and Europe." Case studies: Amy's Kitchen, Cafe Spice, Project Open Hand. The NSF/ANSI 169 module. (C, chefrobotics.ai)
- **Cafe Spice, Beacon NY.** Two lines, 16 robots planned; two-compartment trays of rice and curry; 10–15 trays a minute raised to about 30; 8–10 workers per line down to 3–4; a custom curry utensil; changeovers under 10 minutes. (C, chefrobotics.ai/case-studies/cafe-spice)
- **Multi-deposit.** Up to three utensils at once; it picks from "the hotel pan" and places into 2–3 trays; lines run 15–20 trays a minute (consistency) or 30+ (throughput); a camera view of the conveyor. (C, chefrobotics.ai/post/how-our-new-multi-deposit-feature-doubles-throughput)
- **Amy's Kitchen, Santa Rosa.** UR5e arms; "34 bowls per minute per conveyor lane"; utensils swapped by food class; the module is stripped and cleaned in under 10 minutes; 120 V power plus an air line. (P, automationworld.com/.../55131189/)
- **Dyna Taku.** "portions, plates, and serves meals, from the food line to the table." (C, dyna.co; no site named)
- **CloudChef** (commercial kitchens): from the reference list only. I did not re-check it.

**Images I viewed**
- **Industrial Robotic Meal Assembly Line, chefrobotics.ai home (S).** Four stainless-steel gantry frames over a blue belt. Each arm hangs from the frame inside a cream fabric sleeve. Silver hotel pans of peas, corn and rice sit beside the belt at belt height. White rectangular trays go by single file. Workers wear blue disposable gowns and red or blue hairnets. A light concrete floor, white walls, cardboard cases and speed racks behind.
- **Multi-deposit close-up (S).** Three stainless utensil holders with blue plastic scoop-tongs, stainless frame, white wall.
- **Curry thumbnail (S).** Two full-size hotel pans of curry in front. A blue clamshell utensil over a line of white trays with yellow rice. A worker in a white coat behind.
- **Cafe Spice Image2 (S).** A grid of overhead camera views: black, white and teal trays on the belt, hotel pans alongside.
- **Cafe Spice Image6 (S).** Heatmaps of the food spread across trays.

**Recommended scene**
- **Place:** a food-plant assembly room. Cold, white wall panels, bright LED light, sealed grey concrete floor with drains (GP).
- **Robot:** one to three arm modules in sleeves, each on a stainless gantry over the belt, the camera above.
- **Work cell:** belt about 90 cm high (GP). Hotel pans (GP: full size about 53 × 32.5 × 10 cm) in a rack alongside. Trays about 20 × 15 cm (GP), 30 cm apart.
- **Cycle, about 10 s:**
  1. A tray enters.
  2. The utensil dips into the pan.
  3. Lift.
  4. Swing over the moving tray.
  5. Open and deposit.
  6. The tray moves on to the next station, where a gowned worker adds or checks.

**Five details that read as real**
- The cream arm sleeves.
- Stainless hotel pans with a dented food surface.
- Blue gowns and hairnets.
- Steady single-file white trays on a blue belt.
- Cardboard cases and speed racks behind.

**Looks fake or like traditional automation**
- A depositor hopper or waterfall filler.
- Bare arms with no sleeve.
- No people.
- Food that is perfect and lumpless.

**Hard to show in code**
- Scooped food. The footage frames a close side view at belt height, with the utensil full of food over the tray at the moment it opens.
- Show the before (an empty compartment) and the after (a mound in the compartment). Model the pan surface with a scooped hollow.

## 3. Palletize

**Real deployments**
- **Tutor Intelligence Cassie.** "Works the end of your line, stacking cases to the spec on the clipboard"; a vacuum gripper with multiple suction cups; "at line rate"; customers range from family-owned plants to 3PLs. (C, tutorintelligence.com)
- **Cassie speed and named customers.** Up to 14 cases a minute; boxes up to 50 lb; lidar zones; washdown-ready. Named customers: BetterBody Foods (Lindon, Utah) and Productiv (Richmond, Va.), palletizing after kitting. About 45–50 remote "tutors" supervise. (P, therobotreport.com/tutor-intelligence-builds-data-factory...)
- **Cassie, newer model.** On-board vacuum, two 3D lidars plus a 2D lidar, four-wheel base. (P, roboticsandautomationnews.com 2026-09-26)
- **Cassie images (S).**
  - cassie.webp: a white box base with yellow trim and the "tutor" wordmark. A white six-axis arm wrapped in cable sleeve, a rectangular blue-cup suction tool, a mast with stack light and cameras, a tablet. Yellow pallet dollies on red casters with fiducial tags. Brick warehouse, kraft cases.
  - Hero image: a row of blue bellows cups on the tool.
- **Standard Bots.** The palletizing kit is a Thor arm (30 kg, 2 m) on a mobile palletizing base, a foam vacuum gripper, dual pallet bays, safety scanners, an operator station, and an optional roller infeed. It has a wrist camera that "locate[s] and classif[ies] objects." No customer is named. (C, standardbots.com/palletizing)
- **Standard Bots images (S).**
  - Kit render: a black arm on a black base between two pallets, a roller conveyor, a two-stack light.
  - Application photo: a black arm stacking teal strapping coils at an EAM-Mosca site, yellow bollard, white block wall, open-truss ceiling.

**Recommended scene**
- **Place:** the end of a packaging line in a mid-size plant or 3PL. Concrete floor with yellow tape, high-bay LED light, stretch-wrapped pallets in the background, a forklift parked (GP).
- **Robot:** Cassie-type mobile single arm with a suction-cup tool. This is the most AI-typical form.
- **Work cell:** a roller conveyor end about 75–85 cm high (GP). The robot beside it. A pallet (GP: 48 × 40 in / 122 × 102 cm wood) on a yellow dolly about 1 m away. Cases about 40 × 30 × 25 cm, under 50 lb.
- **Cycle, about 6 s, two per loop:**
  1. A case stops at the end of the conveyor.
  2. The tool comes down and the cups seal.
  3. Lift and turn.
  4. Place it into the layer pattern.
  5. Release and return.

**Five details that read as real**
- The suction tool with blue cups.
- A stack light.
- Fiducial tags on the dolly.
- A slight skew in the layer.
- Taped kraft cases with labels facing out.

**Looks fake or like traditional automation**
- A fenced cell with a light curtain.
- A gantry layer-former.
- Perfectly identical cases.
- An empty void.

**Hard to show in code**
- Little is hard here. The suction seal reads best in a close side shot as the cups touch the case top.
- Show the pallet growing between the before and after shots.

## Shared props for a warehouse packing scene
- Concrete floor with yellow tape.
- High-bay lights.
- Kraft cases.
- Wooden pallets and dollies.
- Roller conveyor.
- Stack light and tablet stand.
- Cardboard and speed racks; the speed racks also show in the food plant.
- Wire shelving, shared with the laundry room.
- A worker in a hi-vis vest.

## Contradictions with the reference list
- **Chef counter.** The Chef home page counter read 98,578,982 servings today, against 156,795,080 in the reference list. It is probably an animated counter caught mid-count. Not settled.
- **Weave linens.** The press says Isaac 0 doesn't do bed sheets, so "linens" is weak for Weave; towels hold. Weave's business page names laundromats, hotels and gyms but no customer.
- **Weave form.** "Stationary" in the reference list matches Weave's own word, but the robot sits on a wheeled base.
- **Dyna.** Laundry and Din Tai Fung napkin work are press or unverified only; Dyna's own site names no site.
- **Standard Bots.** Its palletizing kit looks like conventional end-of-line palletizing with a vision wrist camera. It is nearer the line than Tutor and is better used as contrast.
- **pulse.bot.** The domain is blocked in this session, so I could not open it.

Viewed images are in /tmp/claude-0/s/546752682601/scratchpad/img/.

## Reference images saved (viewed)
These are in the scratchpad, which can be cleared.

- /tmp/claude-0/s/546752682601/scratchpad/img/weave.png (Weave business page, isaac0.webp)
- /tmp/claude-0/s/546752682601/scratchpad/img/v_i0front.png (Weave home, isaac-0-front.webp)
- /tmp/claude-0/s/546752682601/scratchpad/img/v_i0folding.png (Weave home, isaac-folding.png)
- /tmp/claude-0/s/546752682601/scratchpad/img/v_i0thumb.png (Weave home, isaac-0-thumbnail.jpg)
- /tmp/claude-0/s/546752682601/scratchpad/img/chefline.png (Chef home, Industrial Robotic Meal Assembly Line)
- /tmp/claude-0/s/546752682601/scratchpad/img/md1.png (Chef multi-deposit post, close-up)
- /tmp/claude-0/s/546752682601/scratchpad/img/v_curry.png (Chef curries post, thumbnail)
- /tmp/claude-0/s/546752682601/scratchpad/img/v_cs2.png (Chef Cafe Spice case study, Image2)
- /tmp/claude-0/s/546752682601/scratchpad/img/v_cs6.png (Chef Cafe Spice case study, Image6)
- /tmp/claude-0/s/546752682601/scratchpad/img/cassie_aisle.png (Tutor home, cassie.webp)
- /tmp/claude-0/s/546752682601/scratchpad/img/v_cassie_hero.png (Tutor home, cassie-studio-hero-v2.jpg)
- /tmp/claude-0/s/546752682601/scratchpad/img/cassie_nav.png (Tutor home, navbar-cassie.webp)
- /tmp/claude-0/s/546752682601/scratchpad/img/v_sbkit.png (Standard Bots palletizing, Palletizing Kit.jpg)
- /tmp/claude-0/s/546752682601/scratchpad/img/v_sbpal.png (Standard Bots palletizing, application image)
