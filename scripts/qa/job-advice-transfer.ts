// Second independent cohort. No industries, IDs or outcomes selected from model
// responses. The long jobs include incident histories from fictional sites.
import type { Scenario } from "./job-advice-cases";

function notes(stations: string[], history: string[]) {
  return stations.map((station, i) => history.map((line, j) =>
    "Bay " + station + ", week " + (j + 1) + " — " + line + " Logged by crew " + (1 + (i + j) % 3) + "."
  ).join("\n")).join("\n");
}

export const transfer: Scenario[] = [
  { id: "bouquets", kind: "packing_kitting", goal: "quality",
    words: "Put paper wraps around cut flowers. We want fewer crushed blooms. Two people, 24 hours a week each at $20/hr. They both stay on payroll.",
    ledger: { people: 2, hours: 24, wage: 20, payroll: 4160, unchanged: true, examples: false },
    focus: "Fragility matters, two paid workers remain." },
  { id: "kennel", kind: "cleaning", goal: "nights", siteState: "AZ",
    words: "Our kennel in Arizona needs overnight coverage. Scrub the corridors. No dogs in there at night, but there's nobody to clear a jam either.",
    ledger: { examples: false }, focus: "Keep working without a person." },
  { id: "bales", kind: "palletizing", goal: null,
    words: "Stack bales of shredded paper on pallets. We can pay up to $19 an hour for the robot. No wrapping.",
    ledger: { examples: false, rate: 19 }, focus: "Ceiling only, wrapping excluded." },
  { id: "faucets", kind: "sorting", goal: "quality", siteState: "AL",
    words: "Our Alabama plant separates scratched faucets from good ones after polishing. We want fewer scratches slipping through. Three inspectors check them together, each making $21 an hour for 30 hours a week. We would spend up to $0.18 per item checked. Glare on the chrome looks like a scratch. Leave anything uncertain in a tray.",
    ledger: { people: 3, hours: 30, wage: 21, payroll: 8190, item: 0.18, examples: false },
    preserve: ["Glare on the chrome", "uncertain in a tray"], focus: "Glare and ambiguity, no throughput assumption." },
  { id: "skids", kind: "transport", goal: "staffing", siteState: "GA",
    words: "Here in Georgia we move empty steel skids from the saw to storage. We need coverage because the runner position is always vacant. We won't be automating the saw. There's a ramp shared with trucks. A dealer mentioned $40 an hour, but we haven't set a budget. Hours vary every week.",
    ledger: { examples: false }, focus: "Empty skids only, quoted amount is unapproved." },
  { id: "kitchen-pasta", kind: "food_portioning", goal: "output",
    words: "We portion pasta into trays at a central kitchen. Two cooks together complete 180 trays per hour. The goal is 240 trays per hour without hiring. Each earns $20 an hour, working 35 hours per week. Neither will lose any paid hours. Sauce tends to cling to the spoon. Service must stay under $30 an hour, installation under $9,000.",
    expected: { perHour: 180, targetPace: 240 }, ledger: { people: 2, hours: 35, wage: 20, payroll: 6067, rate: 30, setup: 9000,
      unchanged: true, monthlyService: 4550, combined: 10617, incremental: 0.5, examples: false },
    focus: "Increase team volume with unchanged payroll." },
  { id: "washcloths", kind: "laundry_folding", goal: "quality", siteState: "VA",
    words: `We supply clean washcloths to care homes from a laundry in Virginia. The drivers bring us bags of used linen and collect the clean bundles at the other door. Collection isn't the problem. The portion of work we're interested in is folding the clean washcloths into quarters. There are three main fabrics and the thick ones sometimes have a decorative ridge. Everything reaches the folding table dry and a little warm.

Sometimes cloths cling together coming out of the dryer. A folded pair looks right at first but then a home is short on its delivery. We need anything that might be doubled over to go into a separate bin for the supervisor. She checks it on her normal rounds. If she has left for lunch nobody can stop and help. The stacker should also leave embroidered cloths on the separate cart. We don't want the machine cutting loose threads.

Our main goal is fewer folding errors. We have a 5% error rate today and want it under 1%. A single employee does this for 25 hours per week at $24 an hour. She will still be employed for all those hours. We can spend up to $4,500 on installation. There is no approved hourly limit for service. A separate operation in Maine might eventually want help unloading the dryers.`,
    expected: { errors: [5,1], noPace: true }, ledger: { people: 1, hours: 25, wage: 24, payroll: 2600, setup: 4500, unchanged: true, examples: false },
    preserve: ["separate bin", "left for lunch"], focus: "Detect doubled fabric without immediate assistance." },
  { id: "castings", kind: "machine_tending", goal: "output", siteState: "PA",
    words: `We make small cast aluminum housings in Pennsylvania. A customer in New York is asking for a bigger shipment every week. The bottleneck is loading the housings into our existing drilling machine and getting the finished housing back onto its rack. Another person delivers the rack of rough parts at the start of each run. We do not want any changes to the cutting program or to our existing interlocks.

The part has an offset rib which faces the back. A casting can sit crooked if there is a chip trapped under the rib. The machine's own clamp sensor can't tell whether the casting is fully seated so the operator currently wipes down the seat and checks by feel. We would want questionable parts put aside. Somebody from finishing can check them, but only when their own line is clear. They cannot be relied on to keep the drill running.

Two people work together here for 40 hours a week at $18 an hour each. We're currently averaging 50 housings per hour as a team and need to reach 70 housings per hour. Both workers will remain on payroll. The maximum we can justify is $24 per hour for service and another $11,000 to set it up. Future projects like washing the castings or putting them into cartons are separate.`,
    expected: { perHour: 50, targetPace: 70 }, ledger: { people: 2, hours: 40, wage: 18, payroll: 6240, rate: 24, setup: 11000,
      unchanged: true, monthlyService: 4160, combined: 10400, incremental: 1.2, examples: false },
    preserve: ["existing interlocks", "offset rib"], focus: "Do not conflate clamp sensing with seating." },
  { id: "returns-dock", kind: "unloading", goal: "staffing", siteState: "MO",
    words: `Our site is a garden supply returns depot in Missouri. We have difficulty staffing the trailer unloading job. We're not looking for a robot to decide which products can be resold. Our people already handle that further down the line. We're looking at getting the boxed items out of the trailers onto a roller conveyor. Some are short boxes of fittings and some are much longer cartons that have lightweight garden tools inside. A few may have hand holes cut in them.

Sometimes when the door opens the cartons have shifted and there's a leaning column at the back. A supervisor is there to open the door and could take care of anything unsafe before the first box comes out. After that he has to supervise the next dock and we can't assume that he's available to help. There is a beam across the top of each trailer. Our crew is told to leave anything with a wet bottom alone for a manager.

Today we use temporary workers and the hourly wage ranges from $17 to $26. The number of people and the weekly schedule vary. We have no savings estimate. We have agreed to a maximum robot service charge of $29 per hour. No decision on installation yet. Next year we might add a wrapping machine in the shipping department.`,
    ledger: { examples: false, rate: 29 }, preserve: ["wet bottom", "next dock"], focus: "Unloading after initial supervisor check. No fixed wage." },
  { id: "fabric-rolls", kind: "transport", goal: "nights", siteState: "SC",
    words: ["Our mill has a night coverage gap. We need to move carts loaded with fabric rolls from the inspection room to shipping. I've included the notes from the different loading points. Ignore the old crew assignments, the new plan follows.",
      notes(["Linen", "Jacquard", "Printed cotton", "Rib knit", "Wool", "Canvas", "Denim", "Terry", "Fleece", "Flannel"], [
        "The roll overhangs the end of the platform when the wide sizes are on the cart. Check clearance on both sides of the corner.",
        "The stop line was painted again after the regular end of day sweep. The cart must be completely clear of the pedestrian crossing.",
        "The corner guard on the second cart was replaced. All of the loaded carts have the same steel frame but the coupling can face either way.",
        "The receiving clerk had nowhere to park another loaded cart. He waved the driver off rather than leave the load in the walkway.",
        "Tyre marks were found on the floor near the wall. The inside of the bend is shared with the paper recycling bins on collection days."]),
      "Our site is in South Carolina. These are the new requirements. Wait in the inspection room when shipping is full. Nobody is available to reset the machine until morning. We have approved $13,000 for installation only. No fixed schedule or wage information yet."].join("\n"),
    ledger: { examples: false, setup: 13000 }, preserve: ["Wait in the inspection room", "until morning"],
    focus: "Night coverage despite blocked destination and load overhang." },
  { id: "lamp-parts", kind: "packing_kitting", goal: "output", siteState: "IL",
    words: ["We sell lighting repair kits. Please help us put a washer, a short cable and a bulb holder in each carton and close the flap. We are interested in getting more kits out, not automating repair work. These are our current exceptions by product.",
      notes(["Desk", "Porch", "Reading", "Work", "Bedside", "Travel", "Wall", "Studio", "Pendant", "Display"], [
        "The washer slipped into a fold of the flap. It must go into the carton before the cable, where it can be seen against the base.",
        "A cable sprang back over the edge of the carton. The associate tucked it under the holder to keep the flap from trapping the cable.",
        "The supplier has changed the color of its holder but that part still has the right specification. Use the printed reference on the supply tray.",
        "Someone dropped a spare washer into a finished kit. The check at the end of the line caught it. Keep the scale at that end as a backup.",
        "We moved the quarantine shelf next to the station. If there is any doubt about a kit, put it there and continue with another order."]),
      "This is in Illinois. The two packers each earn $25 an hour and work 36 hours per week on this job. As a team they complete 90 kits per hour now. Our goal is 120 kits per hour. Both people stay on payroll. We can spend at most $27/hr on robot service and $6,500 on setup. Do not seal a box with a trapped wire."].join("\n"),
    expected: { perHour: 90, targetPace: 120 }, ledger: { people: 2, hours: 36, wage: 25, payroll: 7800, rate: 27, setup: 6500,
      unchanged: true, monthlyService: 4212, combined: 12012, incremental: 0.9, examples: false },
    preserve: ["trapped wire", "quarantine shelf"], focus: "Keep cables inside the carton and divert unresolved work." },
  { id: "reel-grading", kind: "sorting", goal: "quality", siteState: "OR",
    words: ["We rent cable reels to event crews. We need to separate cracked reels from serviceable ones at the return counter. Worn paint is fine. The reason for doing this is to miss fewer cracks. Don't wind or unwind the cables. Some notes from the last lot follow.",
      notes(["Concerts", "Marquees", "Ballroom", "Staging", "Lights", "Sound", "Screens", "Rigging", "Outdoors", "Trade shows"], [
        "Grey paint on the flange looks like a fine line under the overhead fixture. The mark changed when we turned the reel under the desk lamp.",
        "The hub is partly obscured by the loose end of the cable. Leave the reel on the counter when the inside surface is not visible.",
        "Two reels came back with adhesive residue where the rental labels had been. The glue is next to the inside corner of the handle.",
        "A hairline mark runs across the screw hole on the handle. The crew leader red tagged this reel for a second look before release.",
        "We cleaned a trail of dirt from the outer edge. The customer will collect the replacement from another site so keep its ticket separate."]),
      "The actual job is in Oregon. A technician can turn the reel and take anything uncertain. Our current miss rate is 6%. We need it below 2%. One inspector spends 30 hours a week at $22 per hour. We will keep paying for all of those hours. We can pay up to $0.42 per completed item checked."].join("\n"),
    expected: { errors: [6,2], noPace: true }, ledger: { people: 1, hours: 30, wage: 22, payroll: 2860, unchanged: true, item: 0.42, examples: false },
    preserve: ["Don't wind or unwind", "technician can turn"], focus: "Crack detection despite obscured surfaces and cosmetic marks." },
];
