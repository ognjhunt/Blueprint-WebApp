## Robot arms at AI-robot deployment companies: research findings (read-only, 2026-12-09)

**Bottom line:** Only one AI-native company in groups A and B names a bought-in arm: Dexterity uses Kawasaki. Three say the arms are their own. Five say they use "off-the-shelf" hardware but never name the maker. The named brands (FANUC, KUKA, Yaskawa, Kawasaki) show up almost entirely in group E and conventional cells.

"Opened" means I loaded the page today. "(search)" means it came only from a search-result summary and I did not open the page.

### 1. Table
| Company | Arm | Arms / base | Gripper | Status | Source |
|---|---|---|---|---|---|
| Tutor Intelligence (Cassie) | Bought in, maker not named. Globe: "most everything else is off-the-shelf hardware, largely made in China" | 1 large arm on a "box with wheels"; now mobile (it was stationary in 2025) | Vacuum, suction-cup array; the gripper is Tutor's own design | Arm and base Confirmed (site alt text); sourcing is Press report | tutorintelligence.com ; bostonglobe.com/2025/12/16/business/tutor-intelligence-ai-robotics-employment/ ; siliconangle.com/2026/09/16/tutor-intelligence-launches-second-generation-… |
| Tutor (Sonny) | Not found | 2 arms, mobile | Not found | Confirmed (alt text) | tutorintelligence.com |
| Dyna (Taku) | "Proprietary semi-humanoid hardware"; started on off-the-shelf arms | 2 arms on a torso; base with four steerable wheels | "parallel-jaw grippers or dextrous hands" | Company's own claim (press release) | roboticstomorrow.com/news/2026/09/29/dyna-robotics-launches-dyna-21-… |
| Ultra (OP1) | "Reliable off-the-shelf hardware"; maker not found | 2 arms, 10 lb each; fixed station on locking casters | 2-finger (third-party guide) | Payload and base Confirmed; sourcing Company's own claim (YC page); gripper Press report | ultra.tech ; ycombinator.com/companies/ultra ; humanoid.guide/product/operator-op1/ |
| Weave (Isaac 0 / Isaac 1) | Own design ("custom actuators") | Isaac 0: 2 arms × 6-DoF, desk-mounted. Isaac 1: 2 arms, wheeled | Isaac 0: one-axis hands. Isaac 1: two-finger parallel | Press report (search); the site says nothing | therobotreport.com/weave-robotics-launches-isaac-first-mobile-humanoid-robot/ |
| Chef Robotics | Off-the-shelf 6-DoF "articulated cobot arm"; maker not found | 1 arm per module on a conveyor line | Not found | Press report (search) | automationworld.com/33011913 |
| Cobot (Proxie) | Not found. Gen 2 arms are "research-grade manipulators", with "industrial-hardened versions" promised | 2 arms (optional); swerve-drive base | "Flex Grasp" | Arms, base and gripper Confirmed; arm grade Press report | co.bot/proxie ; therobotreport.com/cobots-proxie-gen-2-… |
| Standard Bots | Own design: Spark 7 kg, Core 18 kg, Thor 30 kg, Bolt "Droid" (beta); "Designed and assembled in Glen Cove, NY" | 1 arm, fixed | Not stated | Confirmed | standardbots.com |
| Avatar Robotics | Not found | "Humanoid form factor"; one source says wheeled, unresolved | 2-finger (third-party guide) | Confirmed (form) / Press report | avatarrobotics.com ; humanoid.guide/product/avatar/ |
| Dexterity (Mech) | **Kawasaki**, co-developed; now the **RL030N**, 8-DoF | 2 arms, 29 kg each, on a rover with four steerable wheels | Not found | Company's own claim (Kawasaki release) / Press report | roboticstomorrow.com/news/2026/06/23/kawasaki-robotics-and-dexterity-… ; therobotreport.com/dexterity-launches-mech-… |
| Robot.com (R-noid) | Maker not stated | Dual 7-DoF arms, 0.82 m reach, 4 kg each; 4-DoF torso; holonomic wheeled base | "Modular" end effector | Confirmed (spec PDF) | lp.robot.com/rnoid/specs.pdf |
| CloudChef | Bought: "sources general-purpose robots or off-the-shelf parts"; maker not found | Lite: 2 arms on a trolley. Standard: mobile. Pro: mobile, 30 lb | "Two sufficiently strong fingers" | Form Confirmed; sourcing Press report | cloudchef.co ; latent.space/reading/cloudchef-robot-chef-tour/ |
| Theseus (Theo) | Not found. Press says it buys off-the-shelf wheeled humanoids | 2 arms, 5 kg each; wheeled base with two lidars | Not stated | Form Confirmed; sourcing Press report (search, unverified) | theseus.bot |
| Eden Robotics | Not found | — | — | Not found | ycombinator.com/companies/eden-robotics |
| Mecka AI | None of its own (integrator) | — | — | From reference list | mecka.ai |
| Formic | Conventional cells: **KUKA** (alt text "Formic-branded white KUKA arm"). Humanoid and bimanual pilot makers not named | — | — | Confirmed | formic.co/solutions/humanoids |
| Humanoid as a Service / Asylon | Leased humanoids / Agility Digit (legged, left to the humanoid researcher) | — | — | From reference list | — |
| GrayMatter (E) | **FANUC CRX-10iA/L**; M-710iC in a second cell | Fixed cell | Sander | CRX Confirmed (FANUC page); M-710iC Press report (search) | fanucamerica.com/case-studies/performance-composites |
| Path (E) | **Yaskawa** partner (no model named) | Fixed weld cell | Torch | Confirmed partner (Yaskawa page); model Not found | motoman.com/en-us/integration/partners/path-robotics |
| Ambi (E) | **Yaskawa** partner (no model named) | Fixed | Vacuum (AmbiStack) | Confirmed partner; model Not found | motoman.com/integration/partners/ambi-robotics |
| Pickle (E) | "Modified Kuka arm" | 1 arm on a custom mobile base | Large foam-tipped vacuum head, 65 lb | Press report (TechCrunch 2023) | techcrunch.com/2023/03/20/pickle-launches-its-truck-unloading-robot-arm/ |
| Mowito (E) | Runs on other makers' cobots; none named (DENSO logo on the page, role unclear) | — | — | Confirmed (no maker) | mowito.ai |

### 2. Tally
- **Named bought-in arms:**
  - KUKA ×2 (Pickle, Formic's conventional cells)
  - Yaskawa ×2 (Path, Ambi; partner pages only, no model)
  - FANUC ×1 (GrayMatter: CRX-10iA/L, M-710iC)
  - Kawasaki RL030N ×1 (Dexterity)
- **Repeats:** only KUKA and Yaskawa, and all of those are in group E or conventional cells. No model repeats.
- **Own design:** Standard Bots, Dyna and Weave (3). Tutor designs its own suction gripper but buys the arm.
- **Bought, maker unnamed:** Tutor, Ultra, Chef, CloudChef, Theseus (5).
- **Not found:** Avatar, Eden, Cobot, Robot.com.
- UR5e, Franka, ARX and Trossen appear only as arms in Physical Intelligence's π0 training data (search summary; pi.website returned 429). I found none of them at a deployment site.

### 3. Which arms would read as "real" in a 3D scene
1. **Two slim 6–7-DoF arms with two-finger parallel grippers on a wheeled torso, about 1.7 m tall.** This is Dyna Taku, Robot.com R-noid, Theseus Theo, CloudChef, Proxie and Weave Isaac 1. It is the dominant look, but no one sells it as a named arm; each is a company's own machine or an unnamed bought one.
2. **A stationary two-arm packing station on casters** (Ultra OP1, Weave Isaac 0). Also each company's own machine.
3. **One large arm with a suction-cup array on a wheeled box** (Tutor Cassie). A company's own machine built on an unnamed off-the-shelf arm.
4. **Standard Bots Core/Thor.** A real product sold by its maker.
5. **Kawasaki RL030N 8-axis pair on a rover** (Dexterity Mech). A real Kawasaki product.

For traditional-automation contrast: FANUC CRX, the orange/white KUKA, and Yaskawa.

### 4. Surprises and contradictions with the reference list
- AI-native deployers almost never name their arm. The usual line is "off-the-shelf", and Tutor's is "largely made in China".
- Avatar's form is unresolved: the reference list says "semi-humanoid", Dealroom says wheeled, and humanoid.guide implies legs.
- Tutor's Cassie was stationary in 2025 (Globe) and is mobile now.
- Cobot's Gen 2 arms are still "research-grade".
- Theseus reportedly buys its robot rather than building it; its site does not say this.
- Dexterity's arm has become a sold Kawasaki product, the RL030N.
- Formic's humanoid page shows a KUKA arm.

The reference list's "two-arm" and "wheeled" labels all held where I could check.
