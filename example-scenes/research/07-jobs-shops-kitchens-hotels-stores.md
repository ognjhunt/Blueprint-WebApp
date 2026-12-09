## Report: AI robots doing manipulation jobs in places the public walks into (checked 2026-12-09, read-only)

Images I viewed are saved in /tmp/claude-0/s/546752682601/scratchpad/ in folders dl1 (Telexistence), dl2 (Galbot pharmacy), dl3 (AgiBot store) and dl4 (Theseus).

Overall: the strongest public-space finds are **pharmacies** (Galbot), **convenience stores** (AgiBot, Telexistence, Galbot), **grocery stores at night** (Theseus, HIVE) and the **back room of a restaurant** (Dyna, folding napkins). I found nothing solid for hotel rooms, gyms, bars, bakeries or cafés apart from your matcha example. Every hotel housekeeping item was a claim, a plan or a competition.

### 1. Catalogue

| Kind of place | Job | Who deploys / robot form | Paid, pilot or demo | Status | Source |
|---|---|---|---|---|---|
| Pharmacy, Shanghai (Lao Baixing Pharmacy, Hongcao Rd, Xuhui) | Pick medicine boxes from shelves, bag them, put the bag in a pickup locker for couriers; also restock and count stock. About 90 s per order, 400–500 orders a day | Galbot G1, wheeled two-arm robot | Regular operation since Sept 2026 | Press report (thepaper.cn). Galbot's own news headline names the store: Confirmed | https://m.thepaper.cn/newsDetail_forward_34179567 ; https://www.galbot.com/ |
| Pharmacy, Beijing Haidian, about 70 m², about 5,000 products | Same job, 24/7; pharmacists keep prescription review | Galbot G1 | Called a "pilot program" by regulators | Press report (CGTN, 2026-03-13) | https://news.cgtn.com/news/2026-03-13/China-s-first-pharmacy-robot-goes-into-service-in-Beijing-1LtZ7juLcZ2/p.html |
| Robot-run kiosk shop (about 9 m², Beijing ART PARK, Summer Palace; Shanghai Lujiazui) | Customer orders on a tablet; robot takes the drink, snack or medicine off the shelf and hands it over | Galbot G1 | Running shops | Press report (people.cn 2025-09-28; shanghai.gov.cn 2026-01-23) | https://en.people.cn/n3/2025/0928/c90000-20372165.html ; https://english.shanghai.gov.cn/en-Latest-WhatsNew/20260123/fd37e5488dd24b928deac020f468effa.html |
| Convenience store, Shanghai Xuhui | 24-hour trial covering customer help, shelf checks, restocking, coffee (147 orders), checkout and hot food, table cleaning. 1,730 tasks; 4 of 6 robots passed | AgiBot, six G2 wheeled humanoids (two arms) | Trial, livestreamed, 2–3 Nov 2026 | Confirmed (agibot.com news post-134) | https://www.agibot.com/news/newsroom/post-134 |
| Convenience-store checkout counter, Japan | Scan an item with a handheld scanner and put it in a carrier bag; pick from shelves. Runs on learned vision-language-action models trained on teleoperated demonstrations | Telexistence, TX-G2 two-arm humanoid upper body | AWS blog says it is in "live stores, every day"; no store is named | Company's own claim (AWS blog co-written by Telexistence's CTO, 2026-09-09). Seen in image | https://aws.amazon.com/blogs/physical-ai/bringing-a-frontier-world-model-to-the-convenience-store-inside-telexistences-dreamzero-experiment-on-aws/ |
| Convenience store, chilled back room behind the drinks fridge | Refill drink shelves from behind | Telexistence TX Ghost (form not described) | Pilot at 7-Eleven Tokyo stores; FamilyMart rollout from Jan 2027 | Confirmed (tx-inc.com). The FamilyMart rollout is a headline on that page; the details are a press report | https://tx-inc.com/?p=12519 ; https://kz.kursiv.media/?p=7181648 |
| Grocery store at night, Zürich and San Francisco | Restock gaps from the stockroom, scan shelves, move older stock forward, pick online orders before opening | Theseus Robotics, Theo, wheeled two-arm humanoid | Live in about 2 stores (press). Its own site names no store | Confirmed (theseus.bot, today). Seen in image | https://theseus.bot/ |
| Supermarket at night (føtex, near Copenhagen) | Put cans and pasta on shelves | HIVE Robots on Unitree humanoids; teleoperated through a VR headset, with demonstrations recorded for learning | Trial since June 2026; working alone is aimed for early 2027 | Press report | https://magica.com/news/salling-group-hive-unitree-humanoids-overnight-restocking |
| Restaurant back room (Din Tai Fung, US branches) | Fold cloth napkins into a basket with 10 (or 5) stack positions. Target 1,500 per robot per 18-hour shift; Dyna-2 does about 95 an hour at 93% quality | Dyna Robotics | Rolling out across the chain; announced 2026-08-27 | Press report. Dyna's own news page does not mention Din Tai Fung | https://unwire.hk/2026/09/01/dyna-robotics-din-tai-fung-napkin/fun-tech/ |
| Same, Din Tai Fung New York | Napkin folding with a "Taku" robot | Credited to Robostrategy, whose CEO said it on CNBC. The relationship to Dyna is unclear | Deployed | Press report | https://humanoid.guide/robostrategy-ceo-says-taku-robot-folds-napkins-at-din-tai-fung/ |
| Golf course clubhouse (Harbor Links, Port Washington, New York) | Pack food orders and load them onto delivery robots | Robot.com R-noid, wheeled humanoid with two 7-DoF arms | Live | Company's own claim: Robot.com's blog says "golf course" without naming it. The name comes from a press report | https://www.robot.com/blog/robot-com-launches-r-noid-humanoid ; https://www.digitaltoday.co.kr/en/view/73975/robot-com-expands-commercial-deployment-of-workplace-humanoid-robots-in-us |
| Matcha shop counter | Fill cups from a tap dispenser | Dexmate, two-arm robot | Pilot | Your source, not reopened | moonlakeai.com case study |
| Commercial kitchen | Line cooking (stirring, sautéing), batch cooking, packing | CloudChef: two-arm trolley robot ($12/h), mobile robot ($16/h), "pro" ($20/h) | No site named. Its early test kitchen in Palo Alto was its own | Prices Confirmed on cloudchef.co; deployments Unverified | https://www.cloudchef.co/ ; https://latent.space/reading/cloudchef-robot-chef-tour/ |
| Grocery, Long Island City (Foodcellar Market) | Mainly moving carts; one report says shelf restocking | MUSE Armo (form unclear) | Live since Aug 2026 | Press report | https://dealroom.co/news/170106-muse-raises-11m-to-scale-its-retail-robot-from-japan-to-the-us/ |
| Hotel, Singapore (Novotel/Mercure on Stevens) | Delivery and cleaning robots first; humanoid housekeeping is "phase 2" | YYForce | Planned | Press report. Not a manipulation job yet | https://vir.com.vn/yyforce-deploys-humanoid-service-robots-at-singapore-hotel-complex-162841.html |
| Hotel rooms (any) | "Cleans and prepares rooms from checkout to the next guest" | Dyna Taku | No hotel named; the Best Western link could not be confirmed | Confirmed claim on dyna.co; no site named | https://www.dyna.co/ |

**Contrast, not counted:**
- Richtech ADAM bartender at arenas: a two-arm kiosk, near the line.
- Artly barista arm at a Muji in Portland: one arm, learned from motion capture, near the line.
- Armstrong dishwashing robot at a restaurant chain: AI vision, form not stated.
- Keenon XMAN-R1: greeter or front desk only (McDonald's Shanghai, Shangri-La).
- Pudu robot hotel in Shenzhen: trial planned for late 2026.
- Hotel bed-making at the World Humanoid Robot Games: a competition, not a job.
- Chef Robotics at Project Open Hand, a nonprofit meal line in San Francisco: food-plant style line.

### 2. Scene sheets

**A. Pharmacy back room for delivery orders (Galbot G1)**
- **Place:** an aisle about 1.2 m wide between white metal shelf units, 6–7 shelves up to about 2 m. Small medicine boxes stand face-out. Blue-edged price strips, "OTC 非处方药" header signs. Wood-look floor, ceiling panel lights, a dome camera. *Seen in image* (thepaper.cn photos). The night scene is the delivery stockroom behind the closed shop (Press report). Pharmacists in white coats work at a desk.
- **Robot and sizes:**
  - 4-wheel base, 600×600 mm.
  - Lifting legs and torso; total height 1,730 mm.
  - Two 7-DoF arms with 710 mm reach, wrist reach 0–2,100 mm high, 5 kg per arm.
  - Gripper, suction cup or hand (Confirmed, galbot.com/g1).
  - The base reads "G1" (Seen in image).
- **Cycle (one pick of a 68-second order):**
  1. Roll to the shelf bay.
  2. Raise the torso.
  3. Pinch one box off a high shelf.
  4. Turn to the packing station.
  5. Drop it in a paper bag.
  6. Place the bag in a pickup locker.
- **Five "real one" details:** dense boxes with many colours; price strips; the OTC sign; a locker bank with small doors; the robot leaning its torso to reach the top shelf.
- **Looks fake if:** boxes are uniform or the shelves are tidy and sparse. Packaging blister packs and syrup bottles is hard.

**B. Shanghai convenience store (AgiBot G2, 24-hour trial)**
- **Place, as Seen in image:**
  - Light wood shelves of snacks; a counter.
  - A robot wearing a scarf and a staff badge on a lanyard.
  - A "BRIGHT 9…" sign overhead.
  - Camera tripods (the trial was livestreamed); customers at the counter.
- **Jobs (Confirmed):** shelf checks, restocking, coffee, breakfast service, table wiping.
- **Tests set during the trial:** regular versus sugar-free Coke; putting moved gum packs back in their slots; getting past an aisle blocked by a person and a box.
- **Cycle:**
  1. Customer asks for a Coke.
  2. Robot rolls to the drinks shelf.
  3. Picks the right can.
  4. Returns.
  5. Hands the can over the counter.
- **Real-one details:** gum and candy racks next to the till; the staff badge; Coke and Coke Zero side by side; a hot-food warmer; a coffee machine.
- **Looks fake if:** the store is empty of people. Coffee liquid and hot food are hard to show.

**C. Grocery store at night (Theseus Theo)**
- **Place, as Seen in image (theseus.bot):**
  - Black shelving of yogurt cups and dairy with orange price rails.
  - An open chest freezer with sliding glass lids.
  - A black plastic stock crate set on the freezer rim.
  - A wooden display of coffee bags under dim blue night light.
  - No people: the store is closed.
- **Robot:** wheeled two-arm robot; head and wrist cameras; 5 kg per arm; 0.8 m reach; charges from a wall outlet (Confirmed).
- **Cycle (about 9 s per unit at the claimed 400 units an hour):**
  1. Scan the shelf for a gap.
  2. Take an item from the crate.
  3. Bend at the waist.
  4. Place the item in the gap with the label facing out.
  5. Square it up with the item beside it.
  6. Move on.
- **Real-one details:** price rails; dead shelf lights at night; a crate on the floor; older stock pulled to the front; an empty-slot tag.
- **Looks fake if:** shelves are fully lit in daytime, or every item is identical.

**D. Restaurant back room: napkin folding (Dyna, Din Tai Fung)**
- **Place:** not described in any source; a back-of-house table is **General practice**.
- **Known (Press report):**
  - Folded napkins go into a basket with 10 stack positions (5 at some branches).
  - Target 1,500 napkins per robot per 18-hour shift.
  - About 95 an hour, which is about 38 s per napkin.
- **Robot form:** a two-arm station is the general Dyna setup (press on its laundry station), not confirmed for Din Tai Fung.
- **Cloth napkin of about 50×50 cm:** General practice.
- **Cycle (needs a sped-up clip or a partial fold):**
  1. Pull one napkin from the bin of clean napkins.
  2. Flatten it.
  3. Fold it in half.
  4. Fold it again.
  5. Place it on the right stack.
- **Real-one details:** a laundry-service bag of clean napkins; uneven stacks; a staff member taking a stack to the floor; a steel prep table; a sound of the kitchen nearby (sound is not shown in our clips).
- **Hardest of the five:** cloth simulation is the hard part.

**E. Checkout counter (Telexistence TX-G2)**
- **Seen in image (AWS Fig. 1):**
  - A white two-arm humanoid upper body behind a dark counter.
  - Left hand: a corded handheld barcode scanner.
  - Right hand: a PET bottle of milk tea (500 ml is General practice).
  - An open thin white carrier bag; two onigiri (rice balls).
  - A ribbed metal shutter behind it, so this may be a mock-up and not a live store.
- **Cycle:**
  1. Pick up a bottle.
  2. Scan it with the handheld scanner.
  3. Put it in the bag.
  4. Pick up an onigiri.
  5. Scan it.
  6. Bag it.
- **Looks fake if:** the bag stays rigid. The thin plastic bag is the hard part.

### 3. Jobs a small business could post, in its own words
- Pharmacy: "Pick the medicines for each online order off the shelves, bag them and put the bag in the pickup locker."
- Convenience store: "Refill the shelves and drinks fridge and hand customers what they ask for at the counter."
- Grocery: "Restock the shelves from the back room overnight so we're full when we open."
- Restaurant: "Fold our cloth napkins into stacks before service."
- Golf clubhouse: "Pack the food orders from our kitchen for delivery around the course."
- Café: "Fill cups from the dispenser and set them on the counter."
- Checkout: "Scan and bag items at the till."

### 4. What contradicts or adds to the reference list
- **Galbot:** the list says "Model pages only", Press report. galbot.com now carries a 2026-09-28 headline naming the Lao Baixing Pharmacy in Shanghai (Confirmed), and /g1/ gives full specs.
- **Dyna:**
  - The list says no customer is named on its site. dyna.co/news names Monster Laundry, a Sacramento laundromat (Confirmed).
  - Din Tai Fung is still press only. There is also a second claimant to the Din Tai Fung napkin job (Robostrategy) whose relationship to Dyna is unclear.
- **Telexistence:** the list says "not checked".
  - It runs learned vision-language-action models at convenience-store checkouts (company's claim).
  - TX Ghost is in a 7-Eleven pilot, and a FamilyMart rollout starts January 2027.
  - Its site lists a June 2025 partnership with Physical Intelligence.
  - It belongs in group A or C.
- **HIVE:** the list says "no company site found". HIVE Robots (Denmark) runs a supermarket restocking trial with føtex. It is mainly teleoperated today.
- **Dexmate:** dropped from the list as "sells to researchers". Its own site still shows only labs, but your matcha case puts a Dexmate robot in a shop. The deployer there appears to be Moonlake, not Dexmate.
- **AgiBot:** the trial had a weaker side. Two of the six robots failed, the ones on cleaning and shelf inspection, and on restocking.
- **Robot.com:** the golf course is named in the press as Harbor Links, New York. Its task is packing food orders and loading them onto delivery robots.
- **Not found:** a named hotel, gym, bar, bakery or event venue where an AI robot with arms does a manipulation job.

### Reference images saved (absolute paths)
- /tmp/claude-0/s/546752682601/scratchpad/dl1/tx.png (Telexistence TX-G2 at checkout counter; AWS blog Fig. 1)
- /tmp/claude-0/s/546752682601/scratchpad/dl2/img1.jpeg (Galbot G1 reaching a high pharmacy shelf; thepaper.cn)
- /tmp/claude-0/s/546752682601/scratchpad/dl2/img3.jpeg (Galbot G1 in a pharmacy aisle, OTC signs; thepaper.cn)
- /tmp/claude-0/s/546752682601/scratchpad/dl2/img4.jpeg (Galbot G1 with regulators and licence in a pharmacy; thepaper.cn)
- /tmp/claude-0/s/546752682601/scratchpad/dl2/img2.png (Galbot data-infrastructure slide; not a scene)
- /tmp/claude-0/s/546752682601/scratchpad/dl3/ag.jpg (AgiBot G2 at the Shanghai convenience-store trial; Interesting Engineering thumbnail)
- /tmp/claude-0/s/546752682601/scratchpad/dl4/S-waist-ZRH-T01-650c46f0.webp (Theseus Theo at a chest freezer in front of dairy shelves; theseus.bot)
- /tmp/claude-0/s/546752682601/scratchpad/dl4/S-arms-LF-V6-89159b49.webp (Theseus Theo restocking coffee bags at night; theseus.bot)
- Downsized copies sit beside each image with the suffix `.s.jpg` or `.jpg`.
