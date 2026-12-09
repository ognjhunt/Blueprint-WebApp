## Scene sheets: Pack orders, Sort, Move totes (research done 2026-12-09, read-only)

Status labels: **C** = Confirmed (I opened the company's or customer's own page today), **P** = Press report, **I** = Seen in image (I downloaded the image or video frames from the named page and viewed them), **U** = Unverified, **GP** = General practice (my own knowledge of such sites, not evidence). I contacted no one and filled in no forms.

The frames I viewed are kept in `/tmp/claude-0/s/546752682601/scratchpad/dl/`. The most useful are `ultra_cta_tile.jpg`, `ultra_cta_big.jpg`, `ultra_vJnbQO32a0Faq7UhsCS0bhx5iM.jpg`, `dyna_pack_big.jpg`, `av_all.jpg`, `av_big.jpg`, `cb_big.jpg`, `cbv_all.jpg` and `ag_pair.jpg`.

---

### 1. PACK ORDERS

**Real deployments**
- **Ultra OP1.**
  - Its site lists "Order packaging", "Bulk polybagging with an autobagger" and "Padded mailer packing from totes". It says the robot splits one shift between two tasks, and names deployments in NY, GA, NJ and TX. **C** (ultra.tech)
  - Highline Commerce, a 3PL in Industry City, Brooklyn, fills "up to 30%" of its order volume with OP1. **P** (humanoidsdaily, 2026-07-26)
  - OP1 packs cosmetics, vitamins, apparel, electronics and home goods, and Ultra says it has packed more than 500,000 orders. **P** (AlleyWatch, 2026-10)
- **Avatar.**
  - Packs into "pouches, boxes, mailers, retail clamshells", has packed for "a global beauty retailer", and works "Inline with humans on the same conveyor".
  - Published rate: **600–1,000 units/hour per robot**. **C** (/solutions/packing, /solutions)
- **Dyna Taku.** Its site says it "packs products for shipment, from picking to sealing the carton"; no customer is named. **C** (dyna.co)
- **Robot.com.** A "live Packer deployment at a golf course"; no other details. **C**
- **Figure.** Catalyst Brands' Reno DC names "sorting and packing tasks". **C** (jcpenney corporate page, 2026-05-26)
- **No published per-hour rate for OP1.** "Over 1,000 orders per shift" (trade press) and "1,000 items per day" (vendor claim) conflict. **U**

**What I saw** (**I**: ultra.tech hero and CTA videos, plus 8 page photos)
- **The robot.** A black two-arm upper body with a head stereo camera (a RealSense/ZED-style bar on a pan bracket) and parallel grippers with orange fingertips. The upper body is carried on a large white 6-axis arm with orange end rings, which stands on a black steel caster frame with a red E-stop.
- **The site.**
  - Real 3PL floors: a loft with large steel-framed windows, and a high-bay warehouse with orange-beam pallet racking and grey sectional dock doors.
  - Around the station: gravity roller conveyor, white wire shelving holding flat-pack cartons, Akro-style stack bins (red, blue, yellow, green), a thermal label printer and an autobagger.
  - Open cartons of orange product packs, polybags, loose cables and cardboard scraps.
  - People work at nearby benches (a red shirt is visible).
- **Dyna** (**I**: dyna.co factory-packing video). A white wheeled two-arm robot with a round head. Its cycle: open a corrugated carton, place chip bags and small boxes, fold the flaps, apply a barcode label, carry the box. Around it: flat-pack cartons and bubble mailers on shelves, a label printer, a scanner and a wire basket of items, with a yellow mesh partition and blue/orange racking behind.

**Recommended scene**
- **Place:** a 3PL pack station in a mid-bay warehouse.
- **Robot:** a stationary two-arm station, OP1-like. Ultra's site gives a 5×5 ft footprint, a work area up to 10×10 ft, reach 0–10 ft, up to 10 lb per arm and a 120 V plug. **C**
- **Layout:**
  - Left: a roller conveyor at about 32–36 in (**GP**) carrying a grey tote, 24×16 in (**GP**).
  - Front: a bench with a stack of padded mailers, about 10×13 in (**GP**).
  - Right: an autobagger and a label printer, with the outbound conveyor behind.
- **Items:** 1–3 small items, such as a cosmetic box, a vitamin bottle or polybagged apparel.
- **Cycle (11 s):**
  1. The tote rolls in.
  2. The head camera tilts and one arm picks the item.
  3. Both arms bring it to the autobagger mouth and drop it in.
  4. The bag is sealed, labelled and dropped.
  5. The arm pushes the packed bag onto the outbound conveyor and the empty tote moves on.

**Five details that make it look real**
1. Visible cables, an E-stop, and a caster frame instead of a pedestal.
2. Flat-pack cartons and mailer stacks on wire shelving within reach.
3. A thermal label printer and/or autobagger next to the robot.
4. People at adjacent benches doing the same job.
5. A slightly messy floor and bench: cardboard scraps, mixed bin colours, product with printed graphics.

**What would look fake or like traditional automation:** a caged or fenced cell; a suction-cup gantry; identical boxes on a spotless white void; speed that is too high (real footage runs near human pace).

**Hard to show in code-built 3D:** padded mailers and polybags. The real footage shows bags being handled by a machine: Ultra drops items into an autobagger, and Dyna packs into rigid cartons. Use a rigid-mouth autobagger or a carton for the hero shot, and keep the mailers as static stacks.

---

### 2. SORT

**Real deployments**
- **Avatar.**
  - "Induct packages and apparel into sortation machines. Currently sorting packages for leading apparel and lifestyle brands."
  - Published rate: **400 to 1000 items per hour**, with "Label Orientation … up or down".
  - Best fit: "Parcel induction lines", returns, apparel DCs. **C** (/solutions/sorting)
- **Figure.** Rotates packages so the barcode faces down for scanning: polybags, padded envelopes and boxes on a moving conveyor, **4.05 s per package** (the body text also says 4.31 s), about 95% correctly oriented. **C** (figure.ai/news/scaling-helix-logistics, 2025-06-07)
- **Figure 03 at Catalyst Brands, Reno.** The first focus is "Joey Pouch sorting system sequencing". **C** (customer page)
- **Robotera (China Post, Guangdong).**
  - M7 upper-body humanoids with five-finger hands "pick up small parcels and place them onto sorting conveyors" at the Jianggao centre. **P**
  - Published rates conflict: 800/h (government site), 1,200/h (eWeek), and the company's own figure of 1,500 inductions/h. **P**
- **Ultra** lists "Sorting". I saw no sorting footage from Ultra.

**What I saw** (**I**: avatarrobotics.com home-page videos)
- **The robot.** A white semi-humanoid (black visor head, two white arms, parallel grippers with wrist cameras and green status LEDs) on a white console that has a tablet screen and an andon stack light (red/amber/green).
- **The work.** It inducts polybagged apparel and parcels onto a long belt conveyor with yellow guard brackets. A second scene shows a **put wall** of wooden cubbies; the overlay labels the items "tracked" and "picked". A third shows bins of cosmetics.
- **The site.** A huge DC: high-bay LED lights, columns painted yellow at the base, orange-beam racking, blue totes on wire racks, a grey floor, workers in orange hi-vis vests nearby. Product brands are blurred. There is a fisheye head-camera view.

**Recommended scene**
- **Place:** the parcel induction station of a sorter in a large DC.
- **Robot:** a semi-humanoid on a console.
- **Layout:**
  - Left: an incline chute or gaylord-fed tote at about 36 in (**GP**) holding mixed polybags and small boxes.
  - Front: the induction belt at about 30–34 in, about 3 ft away (**GP**).
  - Optional alternative: a put wall of 4×6 cubbies, each about 12×12 in (**GP**).
- **Cycle (11 s, about 3 items at about 3.5–4 s each, consistent with Figure's 4.05 s):**
  1. The head looks into the pile and one hand grasps a polybag.
  2. The second hand helps flip it so the label is up (or down).
  3. It is placed flat on the belt with a gap.
  4. Repeat with a box.

**Five details that make it look real**
1. Label orientation.
2. One item per gap on the belt.
3. A mix of crinkled polybags, padded envelopes and boxes.
4. A stack light and screen on the robot's console.
5. Hi-vis workers at the next station; yellow column guards.

**What would look fake:** a robot throwing items into coloured bins in an empty room; a tilt-tray or crossbelt sorter doing everything while the robot stands idle; a caged cell.

**Hard to show in code-built 3D:** limp polybags and envelopes. Figure notes the policy "pats down" plastic before scanning. Model the bags as low-poly flattened pillows with a slight sag and a printed label quad.

**Note for the planner:** real AI-robot sorting today is mostly **induction** (the robot singulates and orients; the machine sorts). The put wall is the closest match to the home-page wording "into the right bin".

---

### 3. MOVE TOTES AND CARTS

**Real deployments**
- **Agility Digit at GXO, Flowery Branch GA (Spanx site).** "Over 100,000 totes" moved: picking off an AMR, placing onto a conveyor, and stacking totes at a floor location. **C** (agilityrobotics.com, 2025-11-20)
- **GXO expansion** to Statesville and Lebanon IN, Digit 4 in early 2027. **P** (Robot Report, 2026-10-26)
- **Toyota Motor Manufacturing Canada, Woodstock.** 7 Digits under Robots-as-a-Service, swapping empty totes of parts for full ones on an automated tugger. **P** (2026-02-19)
- **Digit 5 specs:** 50 lb payload, 7.2 ft reach, preliminary. **C**
- **Cobot Proxie.**
  - Moves "Carts, trays, equipment, boxes, totes". The Flex Grasp gripper grabs cart handles. Owens & Minor's VP of distribution operations is quoted. **C** (co.bot/proxie)
  - Gen 2: moves carts up to 1,500 lb, lifts up to 200 lb, $5,000/month. **P** (press release, 2026-06-22)
- **Avatar** lists "Carting", but /solutions/carting returns 404. **C**

**What I saw**
- **Digit at GXO** (**I**: GXO cover photo on Agility's page). Digit wears a red GXO vest and carries a light-blue *divided* tote of polybagged goods, held between its forearms from the sides. Next to it is a 6 River Systems-style AMR cart with a black frame, a tablet, a red E-stop and a green LED strip. Behind are stacks of light-blue totes, grey conveyor lines, yellow guardrails and an AprilTag-style marker on the conveyor frame.
- **Proxie** (**I**: co.bot videos). A low white base with a tall mast and an eye-level sensor head. It tows 4-wheel wire carts of cartons across a vast DC with yellow and green taped cart spots and dock doors. The carts carry fiducial markers. Workers wear hi-vis. There are also hospital corridor and supply-room scenes.

**Recommended scene** (Digit-like legged humanoid)
- **Place:** the GXO-style transfer station.
- **Layout:**
  - An AMR with its tote shelf at about 30 in (**GP**).
  - A belt or roller conveyor about 6–8 ft away at about 30–34 in (**GP**).
  - A tote of 24×16×10 in, light blue or grey (**GP**; the size matches the hint in jobExamples.ts).
- **Cycle (12 s):**
  1. The AMR pulls in.
  2. Digit steps up, bends and clamps the tote's sides.
  3. It turns and walks 3–4 steps.
  4. It sets the tote on the conveyor and pushes it.
  5. It turns back.

**Alternative scene:** a Proxie-style robot hooking a wire cart handle and towing it to a taped spot.

**Five details that make it look real**
1. A divided tote with bagged contents.
2. An AMR with a tablet and E-stop.
3. Fiducial markers on the equipment.
4. Taped floor zones and yellow guardrails.
5. Hi-vis people working within a few metres.

**What would look fake:** robot speed (Digit is slow and deliberate); tote stacks that are perfectly empty; a fenced robot area.

**Hard to show in code-built 3D:** legged gait and weight shift (keep the steps short and the knees backward-bent, as on Digit); cart caster swivel.

---

### Shared props and places (for reuse)
- **Building and floor:** a high-bay DC with LED high-bays, steel columns with yellow-painted bases, orange-beam pallet racking, grey concrete or epoxy floor with yellow and green tape, dock doors.
- **Conveyors:** gravity roller conveyor and belt conveyor at about 32 in (**GP**).
- **Containers and stock:** 24×16 in totes (grey or light blue), corrugated cartons, polybags and mailers.
- **Shelving and equipment:** wire shelving, label printer, stack light.
- **People:** workers in hi-vis vests.
- Pack and Sort can share one hall; Totes needs open floor.

### Differences from the reference list
- **Ultra OP1** is listed as a "stationary two-arm workstation". The images show the two-arm upper body mounted on a big white industrial arm on a lockable caster frame, not a fixed bench. (**I**)
- **Avatar's published rates** are not in the list: packing 600–1,000/h, sorting 400–1,000/h, kitting 600–900/h. Avatar's "carting" page is dead.
- **Cobot's $5,000/month** appears in its June 2026 press release, not on its site; this is consistent with the list's note.
- **Agility's newer customers** are not in the list: GXO's added sites and Toyota's 7-unit RaaS deal.
- **Figure (Catalyst Brands) and Robotera (China Post)** are real sort deployments the planner may add as sort examples.
- **Sort task wording:** real deployments are mainly sorter induction, not sorting into bins.

### Sources
ultra.tech; humanoidsdaily.com/news/highline-commerce-taps-ultra-robotics-to-automate-30-of-fulfillment-in-brooklyn-hub; alleywatch.com/2026/10/ultra-robotics-warehouse-robots-as-a-service-order-packing-logistics-ecommerce-fufillment-automation-jon-miller-schwartz/; dyna.co (factory-packing-30s-mobile.mp4); avatarrobotics.com, /solutions, /solutions/packing, /solutions/sorting, /solutions/kitting, /platform; robot.com/blog/robot-com-launches-r-noid-humanoid; figure.ai/news/scaling-helix-logistics; corporate.jcpenney.com/2026/05/26/catalyst-brands-taps-figure-ai-for-humanoid-automation/; en.by.gov.cn/2026-08/10/c_1204436.htm; eweek.com/news/apac-china-post-robot-sorters/; agilityrobotics.com/content/digit-moves-over-100k-totes; agilityrobotics.com/solutions; agilityrobotics.com/solutions/digit-5; therobotreport.com/agility-gxo-logistics-plan-expanded-deployment-digit-humanoid/; automotivemanufacturingsolutions.com/automation/toyota-canada-signs-humanoid-robot-deal-with-agility/2611551 (search summary only, **U**); co.bot/proxie; roboticstomorrow.com/news/2026/06/22/cobot-announces-second-generation-proxie-bringing-production-tested-physical-ai-to-real-operations/26756/

---

### Reference images saved

These are in the session scratchpad, which can be cleared; copy them somewhere durable if the builders need them.

Ultra (ultra.tech photos and video frames):
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_grid.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_vJnbQO32a0Faq7UhsCS0bhx5iM.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_zFGvEYI7jgt9weMjuPGiZokJc.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_9BNNUZbq14Pd53VxhKOKVmLowOE.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_BTx0TS51fOpBixm3f5RAr8QHNM.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_D6tyGv716skJMbSyQkKzVdFzJE.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_PYw3zirEq4WL4ALG1QgDIjrMzM.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_ePp7sEUwNTi4NupzUZGviRIGY4.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_fNi2juW1iRyqDbF4eVjiP62LAY.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_bg_tile.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_cta_tile.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_cta_big.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_cta_16.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_cta_32.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_cta_40.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ultra_cta_88.jpg

Dyna (dyna.co packing video frames):
- /tmp/claude-0/s/546752682601/scratchpad/dl/dyna_pack_tile.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/dyna_pack_big.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/dyna_pack_1.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/dyna_pack_12.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/dyna_pack_26.jpg

Avatar (avatarrobotics.com video frames):
- /tmp/claude-0/s/546752682601/scratchpad/dl/av_all.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/av_big.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/av3_30.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/av4_5.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/av5_2.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/av5_55.jpg

Cobot Proxie (co.bot photos and video frames):
- /tmp/claude-0/s/546752682601/scratchpad/dl/cb_grid.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/cbv_all.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/cb_big.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/cb/ (11 source images, .img files)

Agility Digit (agilityrobotics.com):
- /tmp/claude-0/s/546752682601/scratchpad/dl/ag_pair.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ag/gxo.jpg
- /tmp/claude-0/s/546752682601/scratchpad/dl/ag/tote.jpg
