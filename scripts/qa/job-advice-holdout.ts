// Held-out businesses, separate from practice, paraphrases and existing benchmarks.
// Operational attachments are independent of the answer key, with live constraints
// before and after the pasted material. Never send labels or scores with prompts.
import type { Scenario } from "./job-advice-cases";

const workOrders = (items: string[], notes: string[]) => items.flatMap((item, i) => notes.map((note, j) =>
  "Work order " + String.fromCharCode(65 + i) + (j + 1) + " — " + item + ". " + note)).join("\n");

const windows = `I run an architectural salvage store in New Mexico. We get old wooden window frames with glass still fitted. We need to photograph each frame on a table and separate the ones with broken panes from intact ones. The person measuring them already wheels the racks over and puts each piece down. Our sales offices in Florida will receive the photos but all the handling takes place here.

The real problem is glare. In the afternoon you can see the ceiling lights reflected as bars across the glass. There's also tape left over from removal and an awful lot of scratched paint. None of those on their own are reasons to reject a window. A physical crack in a pane is. I don't want the machine picking up broken glass. If it can't tell, leave the frame where it is and call the attendant. She is always close enough to check before anything moves. She'll lift the frame to the appropriate rack once she sees a signal.

Improving accuracy is the priority. Today 8% of broken panes slip through. Our goal is below 2%. We've never counted the windows per hour and have no production target. The two people doing these checks each work 25 hours per week at $24 per hour. Both keep their paid hours. There's no service price ceiling yet, just a hard installation limit of $7,500. The shop down the road quoted us $46 an hour for unrelated repair work.`;

const mats = `We're a small floor mat rental business in Kansas. After a wash someone has to roll the long mats face in and secure each roll with a reusable strap. All the washing is already automatic. We don't need a vehicle to deliver mats or a robot to wash floors. Our immediate problem is increasing output before our afternoon trucks leave.

The mat corners curl and the rubber backing can still be damp even after drying, so getting a straight roll started is what takes time. If the binding has torn it needs to stay out of the rolling equipment. The attendant can put that mat on the repair cart. Straps arrive in the same tote each day but the buckles don't face the same direction. There is working room on one side of the table only. We can't have any moving equipment blocking the exit behind us.

Currently a team of three rolls 150 mats per five-hour shift. We run four shifts every week. We want 200 mats per shift. Each person makes $20 per hour. One person would stay at the roller and the others would take on truck loading with no change in pay or hours. The most we'd spend on the robotic service is $16 per hour. Installation is separate and must stay under $5,000.`;

const tags = `At our Colorado costume jewelry workshop the job we need help with is putting a paper price tag on a thin chain and closing the adhesive tab so that only the paper sticks to itself. Our customers return pieces if there is any glue on the metal. A stamp on the backing card has already been checked, and we don't want to change the way the pieces are packed. Tags with a crease should be held for someone to replace. We have a clerk only during the first half of the shift, so anything held after that has to wait until the next morning.

The first thing we need is fewer damaged chains. We damage 4% today and want that below 1%. Some chains have a wider clasp and some have stones near one end. An operator lays them on a board with grooves but can't always get the clasp to lie flat. The job can wait if the board isn't ready. During the season we sometimes run two shifts and sometimes only one. I can't give you fixed hours, so please don't assume a weekly schedule.

Our maximum price is $0.35 per completed item. Next year we'll look at an automatic bagger. That team has a $30,000 budget. It doesn't belong to this job.`;

export const holdout: Scenario[] = [
  { id: "sleeves", words: "Slide a paper sleeve onto each soap bar. Two people at $21 an hour each, 35 hours a week. Payroll stays the same.", kind: "packing_kitting", goal: null,
    ledger: { people: 2, wage: 21, hours: 35, payroll: 6370, examples: false, unchanged: true }, focus: "Sleeving with no wage reduction." },
  { id: "garment-rails", words: "Move loaded garment rails to dispatch in Virginia. We need night coverage. The wheels catch in the elevator gap.", kind: "transport", goal: "nights", siteState: "VA",
    ledger: { examples: false }, focus: "Elevator transfer risk." },
  { id: "shapes", words: "Separate warped lids from flat ones. Fewer mistakes please. We can pay up to $26/hour for robot service.", kind: "sorting", goal: "quality",
    ledger: { examples: false, rate: 26 }, focus: "A machine price without staff pay." },
  { id: "dowels", kind: "machine_tending", goal: "output", siteState: "WI",
    words: "Load dowels into our existing lathe in Wisconsin. Two machinists do it together now, 32 hours a week, each earning $30 an hour. The line makes 60 dowels per hour. We need 80 dowels per hour. One stays with the machine and one transfers to maintenance. Nobody loses paid hours. For service we could spend up to $25/hr and $8,500 upfront for installation. Bowed stock can jam the feed.",
    expected: { perHour: 60, targetPace: 80 }, ledger: { people: 2, hours: 32, wage: 30, payroll: 8320, examples: false, rate: 25, setup: 8500, unchanged: true, monthlyService: 3467, combined: 11787, incremental: 1.25 },
    preserve: ["Bowed stock", "maintenance"], focus: "Avoid jamming the lathe and distinguish reassignment." },
  { id: "porcelain", kind: "unloading", goal: "quality",
    words: "Take boxed plates out of a trailer. Two handlers work 25 hours per week for $18 an hour each. We want fewer broken plates. Somebody mentioned $29 an hour for robot hire but it's just a quote. We have approved up to $4,200 for setup only.",
    ledger: { people: 2, hours: 25, wage: 18, payroll: 3900, examples: false, setup: 4200 }, focus: "Fragility and quoted versus approved figures." },
  { id: "stairwell", kind: "cleaning", goal: "staffing",
    words: "We can't fill the open cleaning position. Scrub the flat landings between flights of stairs. A person can lift the machine to the next landing. The pay range is $17 to $23 an hour and we can't promise a regular schedule. Don't take on the steps.",
    ledger: { examples: false }, focus: "Confine cleaning to landings with staff transfer." },
  { id: "salvage", words: windows, kind: "sorting", goal: "quality", siteState: "NM",
    expected: { errors: [8,2], noPace: true }, ledger: { people: 2, hours: 25, wage: 24, payroll: 5200, examples: false, unchanged: true, setup: 7500 },
    preserve: ["leave the frame where it is"], focus: "Distinguish glare from cracks without robotic lifting." },
  { id: "mat-roller", words: mats, kind: "other", alternateKinds: ["packing_kitting","laundry_folding"], goal: "output", siteState: "KS",
    expected: { perHour: 30, targetPace: 40 }, ledger: { people: 3, hours: 20, wage: 20, payroll: 5200, examples: false, unchanged: true, rate: 16, setup: 5000, monthlyService: 1387, combined: 6587, incremental: 1.6 },
    focus: "Handle curling, torn edges and constrained floor space." },
  { id: "necklaces", words: tags, kind: "other", alternateKinds: ["packing_kitting"], goal: "quality", siteState: "CO",
    expected: { errors: [4,1], noPace: true }, ledger: { examples: false, item: 0.35 }, focus: "Adhesive control and delayed exceptions." },
  { id: "glass-racks", kind: "transport", goal: "staffing", siteState: "CA",
    words: ["Our California studio wants help moving loaded glass racks to the cooling area so the runner can do other work. Keep the racks upright. Here are the shift notes for context.",
      workOrders(["Fluted vases","Amber shades","Clear tumblers","Etched bowls","Glass bells","Wide plates","Colored beads","Frosted panels","Glass lids","Wall tiles"],[
        "Strap replaced before dispatch. No change needed on the cooling side, use the same bay.",
        "Freight elevator was busy when the rack arrived. The person at dispatch cleared a waiting space by the screen.",
        "The rack rocked at the expansion joint. We set aside a spare rack while someone checked the casters.",
        "Floor was still damp after the wash. The driver waited until the supervisor lifted the temporary closure.",
        "A visitor came through the fire doors and everyone had to stop. Please leave the yellow walkway empty."]),
      "Our own runner earns $24 per hour and works 30 hours a week. Only one person does this job. We will keep that employee at the same pay and hours. Service ceiling is $22 an hour. No glass unloading. The tight corner by the kiln must stay clear."].join("\n"),
    ledger: { people: 1, hours: 30, wage: 24, examples: false, payroll: 3120, unchanged: true, rate: 22 },
    preserve: ["tight corner by the kiln"], focus: "Stable travel across joints with pedestrian access, never unload." },
  { id: "photo-archive", kind: "sorting", goal: "quality", siteState: "TN",
    words: ["Separate photographic negatives by whether the edge number matches the sleeve. Our biggest problem is filing errors. The scan team already scans them. This is last week's archive report.",
      workOrders(["Weddings","Landscape","Yearbooks","Studio portraits","Postcards","Wildlife","School sports","News desk","Sheet film","Contact prints"],[
        "The paper envelope has a handwritten mark that could be a correction. Leave that one for the archivist to decide.",
        "We sent this back because someone read a reflection as part of the number. The sleeve was intact when it left.",
        "The same family has several orders. Matching last names are a useful reminder but never enough for release.",
        "There is tape at the corner and adhesive on the flap. The film must always remain inside the protective sleeve.",
        "The first image is very dark and the edge printing has faded. Do not adjust the exposure of any of the originals."]),
      "The work takes place in Tennessee. A person is available for unreadable numbers. Three clerks do this today, 20 hours per week each at $17.50 an hour. All three keep their hours. Our maximum is $0.12 per item for the service and $3,000 for installation."].join("\n"),
    ledger: { people: 3, hours: 20, wage: 17.5, examples: false, payroll: 4550, unchanged: true, item: 0.12, setup: 3000 },
    focus: "Do not take the negatives out. Handle unreadable numbers separately." },
  { id: "wax-packs", kind: "packing_kitting", goal: "output", siteState: "NV",
    words: ["We put ski wax and a scraper in a zip pouch at our Nevada workshop. Our main goal is more kits per hour. Uneven zipper closures cause a backup. The buyer sent this list of exceptions from a previous run.",
      workOrders(["Touring","Racing","Spring","Rental","Youth","Classic","Alpine","Nordic","Club","Backcountry"],[
        "Check the paper insert is facing forward so customers can see the right temperature range through the window.",
        "The scraper caught the seam next to the closure. We put the damaged pouch in the returns bin for inspection.",
        "The wax wrapper was tacky where the sun came through the skylight. Keep the open tote under the awning.",
        "The club logo is partly hidden by the printed price. Our packing staff dealt with the insert separately.",
        "The sample went back to the front office because we could not confirm the color. The zipper closes normally."]),
      "We have two packers working together at $20 an hour each. We run 30 hours a week. Our actual average is 50 kits per hour. We need 75 kits per hour. Both packers will stay on payroll. Set aside failed zippers without stopping. Our hourly limit for the robot is $25 per hour. Setup cannot exceed $10,000."].join("\n"),
    expected: { perHour: 50, targetPace: 75 }, ledger: { people: 2, hours: 30, wage: 20, payroll: 5200, examples: false, rate: 25, setup: 10000, unchanged: true, monthlyService: 3250, combined: 8450, incremental: 1 },
    preserve: ["Set aside failed zippers"], focus: "Resolve zipper obstruction while keeping other kits moving." },
];
