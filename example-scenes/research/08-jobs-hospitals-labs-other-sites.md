Research report: AI robots doing hands-on jobs in places other than factories, warehouses, shops and kitchens (checked 2026-12-09)

**Summary.** Both Moonlake case studies are mostly simulation work. Bottle sorting ran at a table in an office, not at a plant. Cable repatching ended with a test on a customer's real rack. In my territory, a robot with arms doing a hands-on job at a real site under a learned policy is rare. The strongest evidence is:
- data-centre cabling (Moonlake/Anvil; Watney at Meta),
- a hospital cart-moving robot (Proxie at Mayo Clinic),
- a recycling-line humanoid still in training (TeknTrash at Sharp Group),
- airport ground handling and office trials in Japan (control method not disclosed),
- greenhouse tomato pickers (pilots; a learned policy is clear only for Polybot).

Most other leads are plans or research.

---

## 1. The two Moonlake case studies (both pages opened today; status Confirmed, Moonlake's own words)

### A. "Bottle Sorting at a Recycling Plant" — https://moonlakeai.com/case-studies/bottle-sorting
- **Date and plant:** September 2026. No plant is named and no customer is named.
- **What the page says it is:** "a simplified case study … It is not a production deployment." The task is simplified from a PET bottle-to-bottle recycling line. Moonlake says such a plant "turns used PET bottles back into food-grade material, and that only works if the incoming bottles are sorted well."
- **The place it actually ran (Seen in image, `projector-layout-staged.jpg` on that page):** an office room. I saw:
  - grey carpet and a whiteboard wall;
  - a light wood-grain desk with a power strip and cables underneath;
  - a black ribbed waste-basket used as the bin;
  - two arms on an aluminium rail at the back edge of the desk, each with a wrist camera.
- **Hero image (Seen in image; credit "Waste & Recycling"):** a real plant. Two workers in caps, dust masks and long green gloves hand-sort clear PET bottles from a dark belt. The belt has steel side rails, a blue incline conveyor, overhead pipes and a yellow guard rail.
- **Robot:** "Two YAM arms with three cameras: one overhead and one on each wrist." The page does not name the maker. Gripper type is not given.
- **The job, step by step:**
  1. Bottles of several brands start on a counter, some upright and some on their side.
  2. The robot picks each bottle and releases it inside the bin.
  3. Success means every bottle is in the bin and the bin is upright.
  - Layouts: 40 have a single bottle; the rest have 3 to 5 bottles.
- **Real or simulation:** mostly simulation. Selected policies were checked on the physical robot in supervised sessions. The page says this is "supervised development, not unattended deployment."
- **Headline numbers:**
  - 4× faster policy development.
  - 68% lower cost for the same reliability.
  - 3.4× higher success rate for a given data budget.
  - Simulation built in under 24 hours.
- **Real-robot loop (one iteration, about 7 days):**
  - Define the task: 3 days (one-time).
  - Teleoperated demonstrations with a VR headset: 2 days, 437 usable episodes.
  - Training: 1 day.
  - Evaluation on 200 layouts: 2 days, mostly manual staging.
  - Reviewing recordings: 2 days.
- **Simulation loop:**
  - About 1,000 generated demonstrations in 3 hours on 64 RTX 5090 GPUs.
  - Evaluation: 1,000 runs (200 layouts × 5) in about 5 hours.
  - Failure review by agents: about 3 hours.
  - Real layouts were staged with a projector that draws the bin and bottle footprints on the table.
- **Results (80 layouts, 5 runs each):**
  - Layouts cleared at least once: sim-v1 59 of 80; sim-v4 80 of 80; real-v1 34.
  - Full-counter success in a single run: sim-v1 43%; sim-v4 81%; real-v1 24%.
  - Bottles in the bin (sim-v4): 84%.
  - Each revision added 9 to 15 points.
  - Five-bottle layouts (60 × 5 runs, 90-second limit): v1 11.0%, v2 26.0%, v3 40.3%, v4 56.3%, real-v1 2.3% (7 of 300 runs).
  - Single-bottle layouts: real-v1 clears about two thirds.
- **Cost per iteration (Moonlake's estimates; they exclude setup, verification sessions, hardware and engineer oversight):**
  - Real robot: about 7 days and about $4,100, of which about $3,600 is people's time.
  - Simulation: about 35 hours; the three stages other than training take about 11 hours and cost about $800.
  - Training: 1 day on 8 GPUs, about $530 in either loop.
  - Four simulated iterations in one week: about $5,300.
- **Sim-to-real check (one earlier policy, 40 matched layouts):**
  - Simulation was 7 to 21 points more optimistic on the success measures.
  - R² = 0.84 across nine measures; mean maximum rank violation 0.064.
  - The sim-to-real runs were scored from video with a 60-second budget.

### B. "Cable Repatching at a Data Center" — https://moonlakeai.com/case-studies/data-center-cable-repatching
- **Date and customer:** August 2026. "Customer anonymized at their request." No location is given.
- **Robot:** OpenArm, made by Anvil. The customer's team had been teleoperating it "in a small standalone setup."
  - The page does not say how many arms.
  - Gripper: a "compliant gripper carrier"; "each finger is driven independently with a force limit."
  - The page names no connector type (no LC, RJ45 or SFP) and no patch panel.
- **The job:** at a server rack:
  1. Release the connector's latch.
  2. Pull it out of its original port.
  3. Seat it in the destination port so it stays there after the gripper lets go.
  - The test trajectory had two transfers.
- **Process:**
  1. Rebuilt the room and equipment as an editable scene from a single walkthrough video.
  2. Modelled the cables with spring-and-damping joints, using PhysX plus a custom barrier-contact solver so the latch surfaces do not pass through each other.
  3. Rebuilt the rack in Moonlake's office, collected teleoperated demonstrations there and fitted the physics to them. A baseline built with Astra plus Codex was "too floppy" once the cable moved.
  4. Rolled policies out in simulation (Arena, built on Isaac Lab Arena), then tested on the customer's physical rack.
- **Real or simulation:** mostly simulation plus the office replica. The final test was at the customer's real rack. "The on-site robot used a different gripper, so Moonlake readjusted the trajectory." No success rate is reported. "Evaluation across task variations and repeatability is ongoing."
- **Numbers:**
  - Under 12 hours to reconstruct the scene, against about two weeks of manual modelling.
  - Calibration 5× faster.
  - Policy evaluation more than 10× faster than physical trials.
  - Time on the customer's site: the header says "14% less time spent on customer site for policy development", but the body says it was reduced by 10×. **The page contradicts itself.**
- **Image (Seen in image, `technician-thumbnail.png`):**
  - What it shows: a technician at black racks dense with yellow fibre patch cords and some orange and blue ones. There are perforated raised-floor tiles, perforated black walls, a glass or grid ceiling, a wire shelf cart, and a white two-arm robot on a column stand with a monitor beside it.
  - I can't tell whether it is a photo or a rendering.

---

## 2. Catalogue

| Kind of place | Job | Who deploys / robot form | Paid, pilot or demo at the site | Status | Source |
|---|---|---|---|---|---|
| Data-centre rack (customer anonymised) | Unlatch, pull and re-seat a cable connector | Moonlake with Anvil OpenArm; arm count not stated | Test at the customer's real rack; most work in simulation and the office | Confirmed (Moonlake) | moonlakeai.com/case-studies/data-center-cable-repatching |
| Hyperscale data centre (Meta, Altoona IA; Prometheus, New Albany OH) | Pull a network cable from a port and reinsert it; power-cycle servers; reseat parts | Watney (two-arm, 2 units at Altoona since June 2025); Kinova Gen3 single arm (power-cycling); ABB (reseating) | Pilot, human-supervised, slower than people; Watney reportedly also uses low-latency remote control | Press report (WIRED via Decrypt, TechRepublic, 403). Watney's own site is a "Launching Soon" page | decrypt.co/376843/meta-tests-robots-data-center ; humanoidsdaily.com/news/watney-80-million-data-center-robots |
| Hospital (Mayo Clinic; Tampa General named as an early customer) | Move material carts for lab, food-service and equipment workflows; Gen 2 arms "pick, place, and restock" | Collaborative Robotics Proxie, wheeled; optional two arms (research-grade arms for now) | Paid production use (Mayo) | Confirmed: co.bot says "already working in hospitals". Mayo named in a Robot Report article (Press report) and in Cobot's 2024 launch release (Company's own claim, via search summary) | co.bot/proxie ; therobotreport.com/cobots-proxie-gen-2-robot-adds-autotasking-mobile-manipulation/ ; prweb release 302806088 |
| Recycling plant (Sharp Group, Rainham, East London; 2,800 t a week) | Pick waste from a fast conveyor by material and brand | TeknTrash Robotics' ALPHA humanoid, built by RealMan; on rails at the line; trained from workers' Meta Quest 3 VR motion capture → Isaac Lab → GR00T | Pilot; still in training in May 2026, not yet working ("not up to speed") | Press report (tekntrash.com returned 503) | recyclingproductnews.com/article/43317 ; thenextweb.com/news/recycling-humanoid-robots-waste-labour-crisis |
| PET recycling (simplified; ran in an office) | Put bottles from a counter into a bin | Moonlake; two YAM arms | Development only, "not a production deployment" | Confirmed | moonlakeai.com/case-studies/bottle-sorting |
| Airport apron and aircraft (Haneda, JAL Ground Service) | Load and unload baggage and cargo containers, clean cabins | GMO AI & Robotics; legged humanoids (Unitree G1 and UBTech Walker E per press, not named by GMO) | Trial May 2026 to 2028; at the media day a robot pushed a cargo container. GMO "develop[s] motion programs", so the policy type is unclear | Confirmed (GMO page) for the trial; robot model Press report | group.gmo/en/news/article/850/ ; JAL release 403 |
| Office HQ (Mitsubishi Estate, Tokyo) | Carry goods, push carts, place items on desks, hand documents to staff | AgiBot A3 Ultra (legged) and G2 (wheeled two-arm) | Trial 2026-11-16 to late Feb 2027; autonomy not disclosed | Press report (mec.co.jp release not opened) | interestingengineering.com/ai-robotics/agibot-humanoids-take-on-office-duties |
| Greenhouse, vine tomatoes (Germany) | Harvest trusses; later de-leafing and tying | Polybot; arm on a trolley riding the greenhouse rail; learns the motion from human demonstrations | Prototypes tested in several German greenhouses; "full greenhouse rows" Dec 2025; integrated pilot planned summer 2026, not confirmed | Company's own claim (SPRIND, its funder's page) | sprind.org/en/actions/projects/polybot |
| Greenhouse, snack tomatoes (NL and BE growers) | Harvest first; pickers follow | inaho Europe; battery robot on the pipe rail | Daily-production pilots June–Aug 2026; one grower adopting for 2027; pay per kg | Press report. The AI is a vision system; a learned manipulation policy is not shown (near the line) | hortidaily.com/article/9890382 |
| Greenhouse, tomatoes (Germany) | Harvest | Eternal.ag; UR5e on a trolley, "simulation-first" | Grower not named | Company's own claim (Universal Robots case page) | universal-robots.com/case-stories/eternal/ |
| Air-force maintenance depot (Robins AFB, GA) | Aircraft inspection, "hands-on work a drone or a quadruped can't" | Asylon with Agility Digit (legged) | 18-month SBIR test, announced 2026-12-03; tasks unnamed | Confirmed (headline on asylonrobotics.com); details Press report | therobotreport.com/u-s-air-force-to-test-agilitys-digit-humanoid-in-aircraft-inspections/ |
| Clinical lab (US academic medical centres) | Run existing analysers, move samples and reagents, clear first-line faults | Tactus AI Elsie, wheeled two-arm | Choosing 3–5 launch labs; no site live | Press report (newswise 403) | clpmag.com/lab-essentials/lab-automation/tactus-ai-humanoid-lab-assistant-adlm-2026/ |
| Drug-discovery lab (Medra's own 38,000 sq ft Lab 001, SF; Genentech collaboration) | Cell culture, extraction, NGS prep and similar | Medra robotic workcells | Runs mainly in Medra's own lab, so it fails our test; customer on-site labs are offered but none shown | Confirmed (medra.ai) | medra.ai |
| Robotic drug-discovery lab (Insilico LifeStar1, Suzhou) | Humanoid "Supervisor" collects data and gives tours; pipetting is an aim | Insilico; bipedal (AgiBot A2 per a blog guess) | The company's own lab, data collection | Press report | eurekalert.org/news-releases/1075930 |
| Hospital sterile processing (Swiss hospitals) | Handle surgical instruments and sterile containers | ZHAW with Steelco Belimed; humanoids | Project started May 2026; hospital pilots planned | Unverified (search summary) | zhaw.ch (Innosuisse humanoid project) |
| Hospital perioperative areas | Up to 200 humanoids, 2026–27; tasks unnamed | Lightwheel with PeritasAI | "Initial pilot activities underway" with unnamed health systems | Press report (PR Newswire, via search) | prnewswire.com/news-releases/…302738812.html |
| Shipyard (HD Hyundai) | Welding | Persona AI, legged humanoid | Prototype target end of 2026; field tests 2027 | Press report | koreatimes.co.kr/…20260323… |

**Contrast (handles nothing, or not learned):**
- Field AI at Kajima: site rounds, photos and 3D scans at more than 10 sites (Press report).
- Shimizu humanoid: patrols only (Press report).
- Diligent Moxi: delivery.
- AMP and Glacier: AI-vision picking arms at material-recovery facilities; Glacier went live in Sarasota in October 2026 at up to 60 picks a minute (Press report). Near the line, like Ambi.
- Tire changers RoboTire and SmartBay: special-purpose robots.
- Microsoft transceiver robot: research; the page doesn't say where it was tested.
- Apple Daisy: fixed-function disassembly.

**Not found:** an AI-robot pilot in electronics repair or refurbishment, vehicle service with general-purpose arms, nurseries, or building cleaning by a contractor.

**Unverified and probably unreliable:** "Bayer pilot of Figure 02 for HPLC sample preparation in Berlin" appears only on one aggregator (metavert.io).

---

## 3. Scene sheets

### S1. Data-centre cable repatch (Moonlake/Anvil; Watney at Meta)
- **Place:**
  - A cold aisle between rows of black 19-inch racks (about 600 mm wide, about 2 m tall: General practice), with dense yellow fibre patch cords.
  - Perforated raised-floor tiles, white overhead light, constant fan noise (Seen in image for the tiles and cords).
  - One technician working nearby or watching remotely (Meta's robots are supervised).
- **Robot:** a two-arm robot on a column stand or wheeled base, parked facing the rack at chest height.
- **Items:** duplex fibre connectors with a push latch, a port row on a switch face, cable slack hanging down. Connector type is not stated by any source; LC is General practice.
- **One cycle (about 11 s):**
  1. Look at the port label.
  2. The left gripper steadies the cable bundle while the right fingers press the latch.
  3. Pull the connector straight out.
  4. Carry it, cable trailing, to the destination port.
  5. Push until it clicks and let go.
  6. Tug lightly to check it holds.
- **What makes it look real:**
  1. Port labels and the green or amber link lights blinking.
  2. Yellow single-mode cords with velcro ties.
  3. Perforated floor tiles.
  4. Blanking panels in empty rack slots.
  5. The cable sagging and swinging when it moves.
- **What looks fake or is hard to build:**
  - Rigid, straight cables look wrong; cable droop and swing are the hard part, as Moonlake found.
  - Hundreds of thin cords are costly to model.
  - Over-tidy racks look staged.

### S2. Recycling picking line (TeknTrash/Sharp; Moonlake hero image)
- **Place:**
  - A raised picking platform beside a dark conveyor about 1 m wide (General practice) with steel side rails.
  - An incline conveyor feeds it; overhead pipes; yellow guard rail; dusty and loud (thenextweb).
  - Workers in caps, dust masks and long green gloves pick alongside (Seen in image).
- **Robot:** a humanoid standing at the line "like a human worker", moving along rails (Press report).
- **Items:** crushed clear PET bottles with coloured caps and labels; drop chutes or bins below the belt edge.
- **One cycle (about 10 s):**
  1. Bottles flow past.
  2. The robot's head turns to the target.
  3. It reaches and grasps a moving bottle.
  4. Lifts it.
  5. Drops it into the side chute.
  6. Returns to the ready pose.
- **What makes it look real:**
  1. Bottles crushed and deformed, not pristine.
  2. Mixed contamination: film, cans, a shoe.
  3. Belt wear and grime.
  4. Masked workers alongside the robot.
  5. A chute hole in the belt-side plate.
- **What looks fake or is hard to build:**
  - Clean, evenly spaced bottles.
  - Transparent, crumpled PET is hard to render.
  - Belt flow needs many objects moving at once.

### S3. Hospital material cart move (Proxie at Mayo Clinic)
- **Place:**
  - A hospital service corridor and supply or lab back area: vinyl floor, corner guards, handrails, fluorescent or LED panels.
  - Staff in scrubs pass by (General practice).
- **Robot:** wheeled Proxie with a vertical spine, gripping a cart handle ("Flex Grasp … grabbing cart handles"). Gen 2 can move carts up to 1,500 lb and lift 220 lb on its spine. Over 154,000 carts moved across its fleet (Press report).
- **Items:**
  - Wire-shelf supply carts (General practice: about 24×48 in, chrome).
  - Totes; a cart with a small whiteboard label (seen at Maersk, Press report).
- **One cycle (about 12 s):**
  1. Roll up to the parked cart.
  2. Align and grip the handle.
  3. Lift slightly or latch.
  4. Tow it down the corridor.
  5. Park it at the drop-off.
  6. Release and back away.
- **What makes it look real:**
  1. Bins with printed labels.
  2. Wall-mounted hand sanitiser.
  3. Door kick plates.
  4. A pager-style operator screen on the robot (Confirmed: "pause, resume, confirm" on Proxie).
  5. Staff stepping aside.
- **What looks fake:** an empty, glossy corridor; patient areas. The robot works in back-of-house.

### S4. Greenhouse vine-tomato harvest (Polybot; inaho)
- **Place:**
  - A high-wire glasshouse: long crop rows, the heating-pipe rail on the floor, white plastic ground sheet, rockwool slabs in gutters.
  - Plants are about 3–4 m tall, hung on hooks and strings; diffuse daylight or LED/HPS light; warm and humid (General practice).
  - Pickers follow behind the robot (inaho).
- **Robot:** an arm on a battery trolley riding the pipe rail between two rows (Confirmed for Polybot; inaho press).
- **Items:** red tomato trusses at hand height, a harvest crate on the trolley.
- **One cycle (about 12 s):**
  1. The trolley stops.
  2. The camera finds a ripe truss.
  3. The gripper holds the truss.
  4. The cutter snips the stem.
  5. The truss is placed in the crate.
  6. The trolley rolls on.
- **What makes it look real:**
  1. Twisted plant stems with leaves stripped low down.
  2. Plastic truss support clips.
  3. Twin pipe rails.
  4. Crates stacked at the row end.
  5. Condensation on the glass.
- **What looks fake or is hard to build:** dense foliage and fruit clusters, transparent glass roofs. Uniform plants look fake.

### S5. Airport cargo container handling (JAL/GMO, Haneda)
- **Place:**
  - Apron beside a narrow-body or wide-body aircraft: cargo door open, container dollies, tug, belt loader.
  - Ground crew in hi-vis vests and ear defenders; outdoor light (General practice).
- **Robot:** a legged humanoid on the apron next to a dolly train (Press report: Unitree G1 or UBTech Walker E). Runs 2–3 hours per charge (Kyodo via press).
- **Items:** LD3-type unit load devices, about 1.5 m on each side (General practice); baggage on a belt loader.
- **One cycle (about 11 s):**
  1. Walk up to the container.
  2. Place both hands on its side.
  3. Push it along the dolly rollers.
  4. Stop at the lock.
  5. Step back.
  6. Signal to the crew.
- **What makes it look real:**
  1. Container ID codes.
  2. Painted apron stand lines and wheel chocks.
  3. Hi-vis crew keeping their distance.
  4. Dolly roller beds and latches.
  5. Engine covers and inlet plugs on the aircraft.
- **What looks fake:** the robot lifting a full container. Media coverage showed pushing only.
- **Caveat:** "motion programs" suggests the motions may be scripted; the learned-policy status is unclear.

---

## 4. Jobs an organisation could post, in its own words
- **Data centre:** "We need someone to move fibre patch cords between switch ports in our server racks when a link changes, under a technician's eye."
- **Hospital:** "We need supply and lab carts moved from the stockroom to the wards and labs, around the clock."
- **Recycling plant:** "We need bottles and other recyclables picked off our sorting belt by material into the chutes, on every shift."
- **Greenhouse:** "We need ripe tomato trusses picked along our greenhouse rows ahead of our pickers in the peak season."
- **Airport ground handler:** "We need help pushing cargo containers on and off dollies and loading bags at the aircraft."
- **Office building:** "We need parcels and documents carried from the mailroom and handed to staff on each floor."
- **Clinical lab:** "We need samples loaded into our existing analysers and reagents restocked on the night shift."

---

## 5. Contradictions with the reference list (`ai-robot-deployment-companies.md`)
- **Collaborative Robotics:**
  - The list says the $5,000 a month in the notes is not on the site. Cobot's own release (PRWeb, 2026-06-22) says "starting at $5,000 per month" (Company's own claim).
  - Mayo Clinic is named as a site (Press report). The list names no hospital.
  - The arms are optional and research-grade for now. The main job is moving carts, so manipulation is light.
- **Asylon:** the list says "Paid jobs today: aircraft inspection." It is actually an 18-month SBIR test at Robins AFB with no tasks named. It is a pilot, not current work.
- **Field AI:** the Kajima work is rounds, photos and 3D scanning with no manipulation. It belongs in contrast for any hands-on job.
- **Dexmate:** dropped from the list as a seller to researchers. Its site (dexmate.com, opened today) lists Mayo Clinic, Field AI, Lightwheel, LG and Samsung SDS among "Trusted Clients", and the Moonlake matcha study used it. No site deployment is described, so dropping it still holds, with that caveat.
- **AgiBot:** has a further trial beyond the convenience store: Mitsubishi Estate's Tokyo office, 2026-11 to 2027-02 (Press report). Separately, the press says Hyperscale Data plans a fleet of 143 robots from AgiBot for its Michigan campus; production of the first 30 began in June 2026 (Press report).
- **Not on the list:** Watney (data centre), Anvil OpenArm via Moonlake, TeknTrash (recycling), GMO AI & Robotics (airport), Tactus AI (clinical lab), Polybot, inaho and Eternal.ag (greenhouse), Lightwheel/PeritasAI (hospitals). Each needs its own check before adding; Watney's own site has no content yet.

I downloaded the three Moonlake images to `/tmp/claude-0/s/546752682601/scratchpad/img/`:
- `projector-layout-staged.jpg`
- `technician-thumbnail.png`
- `bottle-sorting-line.jpg`

Pages that returned errors and could not be read:
- JAL release (403)
- TechRepublic (403)
- newswise (403)
- DCD (403)
- tekntrash.com (503)

---

## Reference images saved (absolute paths)

- /tmp/claude-0/s/546752682601/scratchpad/img/projector-layout-staged.jpg (Moonlake bottle-sorting station in an office; from moonlakeai.com/case-studies/bottle-sorting)
- /tmp/claude-0/s/546752682601/scratchpad/img/bottle-sorting-line.jpg (workers hand-sorting PET at a recycling plant; Moonlake hero image, credit Waste & Recycling)
- /tmp/claude-0/s/546752682601/scratchpad/img/technician-thumbnail.png (data-centre aisle with technician and two-arm robot; from moonlakeai.com/case-studies/data-center-cable-repatching)
