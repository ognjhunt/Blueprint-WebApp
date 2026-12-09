## Robot arms that robot-learning startups and model makers train and test on (2024–2026): findings

I did all research read-only on 2026-12-09. The pi.website blog returned HTTP 429 on every try, so the π0.5, π*0.6 and partner blog posts were not opened. For Physical Intelligence I used their arXiv papers instead.

### 1. Ranked table

| # | Arm (maker + model) | Who trains or tests on it | Published price | Where it shows up | Status |
|---|---|---|---|---|---|
| 1 | Franka Panda / FR3, incl. FR3 Duo (two arms) | Most common arm in Open X-Embodiment (OXE) by dataset count ([arxiv 2310.08864](https://arxiv.org/html/2310.08864)). DROID uses the Panda at all 13 institutions ([droid](https://droid-dataset.github.io/)). PI π0 has a "Franka" set-up ([2410.24164](https://arxiv.org/html/2410.24164)). Gemini Robotics uses a bi-arm Franka ([2503.20020](https://arxiv.org/html/2503.20020)). UMI runs on Franka ([umi](https://umi-gripper.github.io/)). Franka's own CES 2026 page: "Gemini Robotics 2.5 runs natively on Franka FR3 Duo" and a live GR00T N1.6 demo on FR3 Duo; Franka also sells data collection from "large-scale robot farms" ([franka](https://franka.de/news/franka-ces-2026-powering-the-future-of-embodied-ai)). | Not published | Lab data collection, evaluation, paid data farms | Confirmed |
| 2 | Trossen ViperX 300 / WidowX 250 / WidowX AI (ALOHA family) | ALOHA 2 fleet is Gemini Robotics' main data source ([2503.20020](https://arxiv.org/html/2503.20020)). π0 has bimanual and mobile Trossen ViperX set-ups. BridgeData V2 is all WidowX 250 ([bridge](https://rail-berkeley.github.io/bridgedata/)). Mobile ALOHA uses Dynamixel arms on an AgileX Tracer base ([repo](https://github.com/MarkFzp/mobile-aloha)). | WidowX AI from $4,545.95; WidowX Core from $2,995 ([store](https://store.trossenrobotics.com/collections/trossen-ai)). Stationary AI kit $23,995.95 (search summary only, Unverified). | Lab data collection, evaluation | Confirmed |
| 3 | Universal Robots UR5e / UR7e (UR3e as leader arms) | π0 single and bimanual UR5e. π0.7 (Apr 2026) uses a "bimanual UR5e system with Robotiq grippers" ([2604.15483](https://arxiv.org/html/2604.15483v1)). UMI runs on UR5e. New UR AI Trainer with Scale AI: 2× UR3e leaders, 2× UR7e followers, Robotiq 2F-85 grippers, Orbbec cameras ([UR](https://www.universal-robots.com/products/ur-ai-trainer/)). The Rho VLA paper names "UR AI Trainer" as one of its three test robots ([2609.38164](https://arxiv.org/abs/2609.38164)). | Not published | Lab data collection, evaluation, and widely at customer sites | Confirmed |
| 4 | ARX (X5/R5 class) 6-DoF | π0: bimanual ARX, mobile ARX, and "Mobile Fibocom" (two ARX arms on a holonomic base) | X5 $8,333 at a reseller ([roboticscenter](https://www.roboticscenter.ai/store/product/arx-arm-x5)), Press report | Lab data collection, evaluation | Confirmed (PI use) |
| 5 | I2RT YAM (YAM, Pro, Ultra; "YAM Box", "YAM Cell") | Rho VLA uses "YAM Box". The UMI-Live paper ships dual-YAM software. Search summaries also list SARM/SARM2 (Abbeel co-author), EyeRobot 2.0, Exploratory Midtraining, Learning Beyond What Humans Can Demonstrate and Agentic World Action Models as using bimanual YAM. I opened the SARM abstract; it does not name hardware. | Follower $2,999 at a reseller, Press report. Not published by I2RT ([readme](https://raw.githubusercontent.com/i2rt-robotics/i2rt/main/README.md)). | Lab data collection (2025–26 papers) | Rho and UMI-Live: Confirmed. Others: Unverified |
| 6 | AgileX PiPER (also the Cobot Magic mobile ALOHA clone) | π0 bimanual AgileX. AgileX's FAQ says PiPER "can be integrated with" π0/π0.5, GR00T and Gemini Robotics (a vendor claim, not proof of use) ([agilex](https://global.agilex.ai/products/piper)). | Not published by AgileX. About $2,999–3,500 at resellers, Press report. | Lab data collection | Confirmed (PI use) |
| 7 | UFACTORY xArm 6/7 | Gives the most OXE trajectories (with the Google Robot) "due to a few large datasets" ([2310.08864](https://arxiv.org/html/2310.08864)) | xArm 6 $8,899–9,500; xArm 7 $10,499–11,000 ([ufactory](https://www.ufactory.us/xarm)) | Lab | Confirmed |
| 8 | SO-100 / SO-101 (TheRobotStudio / Hugging Face LeRobot) | LeRobot's "flagship robot" ([HF docs](https://huggingface.co/docs/lerobot/so101)). Community Dataset v1, used to pretrain SmolVLA: 128 datasets from 55 contributors, all SO-100. | DIY about $300–500, Press report | Hobby and education; not startup production | Docs: Confirmed. Dataset numbers: Unverified |
| 9 | Galaxea R1 / R1 Pro (wheeled, two 6-DoF arms, torso) | Default robot for the Stanford BEHAVIOR Challenge (NeurIPS 2025); BRS paper | Not found | Lab, simulation benchmark | Unverified |
| 10 | AgiBot G1 (dual-arm humanoid) | AgiBot World: 1M+ trajectories from 100 robots | Not found | Lab data collection (China) | Unverified |

Not found in what I opened: Kinova Gen3, Flexiv Rizon, Realman, Dobot, used by any of the named model makers. Not named in what I found or opened:
- **Generalist (GEN-0):** says only "6DoF, 7DoF, 16+DoF semi-humanoid"; custom hardware.
- **Dyna:** "industrial arms", then custom hardware. The brand was not found.
- **Skild:** search summaries cite a UR partnership, but no model is named (Unverified).
- **GR00T N1:** real robot is the Fourier GR-1 humanoid; Franka appears in simulation only.

### 2. My read

**What a founder would instantly recognise as "what AI robot startups use":**
1. Trossen ViperX/WidowX ALOHA rig
2. Franka (Panda/FR3)
3. UR5e
4. The cheap 6-DoF Chinese/indie bimanual arms. In 2024 PI used ARX and AgileX PiPER; in 2026 papers it is mostly I2RT YAM. Pick YAM or ARX as the face of this group.

**Which of these plausibly do paid work at a customer's site:**
- **UR (UR5e/UR7e):** clearly yes. It is an industrial cobot, and its maker now sells an AI data-collection kit.
- **Franka FR3:** possible but mostly lab. Franka itself pitches data farms, not site work.
- **xArm:** plausible as a low-cost industrial cobot.
- **ALOHA/ViperX, YAM, PiPER, ARX, SO-101:** lab and data-collection arms. I found no evidence of paid site work.

### 3. Set-ups worth copying in a scene
- **ALOHA bench:** two 6-DoF arms facing the operator across a table on an aluminium frame. Parallel-jaw grippers with grip tape. Small RealSense D405 cameras on each wrist, plus an overhead camera and a low "worm's-eye" camera. Leader arms sit behind for teleoperation.
- **Mobile two-arm robot (π0.5 style):** two 6-DoF arms on a holonomic wheeled base with a torso lift. Wrist camera on each arm, plus forward- and backward-facing cameras mounted between the arms.
- **Industrial two-arm cell (UR AI Trainer):** two UR7e with Robotiq 2F-85 grippers on an Item24 frame, four synchronised Orbbec cameras, and UR3e leader arms beside them.
- **Single-arm lab:**
  - DROID: Franka with two side ZED 2 stereo cameras plus a ZED Mini on the wrist.
  - Bridge: WidowX with a fixed RGBD camera over the shoulder plus a wrist camera.
- **Grippers:** "All manipulators use parallel-jaw grippers" (π0.7). Dexterous hands appear mainly on humanoids (Apollo, AgiBot G1).

### 4. Surprises
- **PI stopped naming its arms after π0.** π0.5 says only "two 6 DoF arms"; π0.7 calls its static set-up "BiPi" with "lightweight 6 DoF arms" and names only the UR5e.
- **Arm makers now sell turnkey two-arm data-collection kits:** UR + Scale AI (AI Trainer), Franka (FR3 Duo, GELLO Duo, data farms), Trossen (Stationary AI), I2RT (YAM Box/Cell).
- **I2RT YAM has quickly become the most frequent arm in late-2026 papers,** going by search results.
- **Generalist collects data mostly with wearable "data hands",** not robot arms (Press report).
- **No tracker found:** I found no survey that tallies arms across robot-learning papers.
