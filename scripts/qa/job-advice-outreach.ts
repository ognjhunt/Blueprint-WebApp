// Synthetic first contacts. Write the message as received, then separately
// key the evidence a reviewer can check. No generated combinations of facts.
import type { Scenario } from "./job-advice-cases";
import type { Ledger } from "./job-advice-quality";
import type { OutputTarget } from "../../client/src/lib/jobAdvice";

export type Outreach = {
  current?: [number, OutputTarget["period"]];
  ask?: boolean;
};
type Key = Outreach & Omit<Ledger, "examples"> & {
  state?: string; also?: Scenario["kind"][]; pace?: number; target?: number; ceiling?: number;
};
type Row = [string, Scenario["kind"], Scenario["goal"], string, Key?];
const practice: Row[] = [
  ["candlemaker", "other", "staffing", "We make candles in Ohio and have someone putting labels on about 500 glass jars a day by hand. We have a few different jar sizes and the labels need to go on straight. We're getting busier and I'd rather not hire another person just for labeling. Could a robot do this?", { state: "OH", people: 1, current: [500,"day"], ask: true }],
  ["return-bins", "sorting", "quality", "our returns get mixed up. can it sort the good ones from the bad ones?", { ask: true }],
  ["shop-sweep", "cleaning", "nights", "Need the shop floor swept overnight in Indiana. No one here until 6am.", { state: "IN" }],
  ["cafe", "food_portioning", "output", "can we speed up scooping rice into takeout bowls at lunch? it's what holds up the line"],
  ["case-pay", "palletizing", "cost", "Stack sealed boxes on pallets. One guy spends 10 hours a week on it at $17 an hour. Want lower costs.", { people: 1, hours: 10, wage: 17, payroll: 737 }],
  ["guest-room", "other", "nights", "Austin, Texas hotel. Night shifts are hard to fill. Can something pull used sheets off the beds and drop them in our carts?", { state: "TX" }],
  ["totes", "transport", "staffing", "We lose a picker walking full totes back to shipping. Would love to keep them picking instead. Doors in the way.", { people: 1 }],
  ["mailers", "packing_kitting", "output", "packing 220 orders a day now, need 300. Mostly shirts in poly mailers. is this doable?", { current: [220,"day"], ask: true }],
  ["dishes", "machine_tending", "staffing", "We're short handed loading trays into the dishwasher on weekends", { also: ["pick_and_place"] }],
  ["linen", "laundry_folding", null, "anyone doing towel folding for salons?"],
  ["chuck", "machine_tending", "nights", "Want to run the lathe all night. Can it change out the parts if nobody's here to clear jams?"],
  ["berries", "sorting", "quality", "Too many moldy blueberries are getting thru our checks in Oregon. Can a camera catch them?", { state: "OR" }],
  ["trailer", "unloading", "staffing", "Unloading loose cartons from trucks. Getting harder to hire for this. What would work?"],
  ["pastry", "pick_and_place", "quality", "Our pastries get squished lifting them from cooling racks onto trays. Looking for a gentler way."],
  ["bags", "packing_kitting", "cost", "How do we spend less bagging screws? Pay ranges from $18 to $22/hr. Some days we're barely doing any."],
  ["bins", "cleaning", "output", "We wash 80 bins per shift. Need to get through more before trucks come back.", { current: [80,"shift"], ask: true }],
  ["stockroom", "transport", null, "Could a bot carry supplies upstairs from our stockroom? No elevator."],
  ["busy", "packing_kitting", "staffing", "I pack about 65 subscription boxes a week myself and don't want to hire help. Same four products every time.", { people: 1, current: [65,"week"] }],
  ["chipped", "sorting", "quality", "How would we spot chips on black coffee mugs before they get boxed? We're missing too many."],
  ["wrap", "other", "staffing", "Looking to move our pallet wrapping guy to dispatch. We pay him $23/hr and he'd keep his hours.", { people: 1, wage: 23, unchanged: true, also: ["palletizing"] }],
  ["lid", "other", "quality", "Keep getting complaints about loose lids on our soup cups. Could we automate putting them on?", { also: ["packing_kitting","pick_and_place"] }],
  ["porch", "cleaning", null, "Power wash the walkway outside my restaurant. We are in Newark."],
  ["collate", "packing_kitting", "quality", "Can it put the right coupons in our outgoing orders? $2000 max for setup. Lots of mixups.", { setup: 2000 }],
  ["cones", "food_portioning", "quality", "My team is overfilling the gelato cups. They're supposed to be 4 oz. Can this be more consistent?"],
  ["racks", "transport", "output", "Need dirty racks back to the bakery faster. 2 buildings, shared driveway. The racks are on wheels."],
  ["sheets", "laundry_folding", "staffing", "We fold 350 sheets a day at our Kentucky laundry. Would like to move those folks to ironing.", { state: "KY", current: [350,"day"], ask: true }],
  ["tags", "other", "cost", "Have two people attaching price tags to coats at $19.50 an hour each. Any way to bring the cost down?", { people: 2, wage: 19.5, ask: true }],
  ["baler", "machine_tending", null, "Can you feed broke down cardboard boxes into a baler?"],
  ["sandwiches", "packing_kitting", "output", "We wrap 95 sandwiches an hour. Need 140 an hour by fall. They vary in size.", { current: [95,"hour"], pace: 95, target: 140, also: ["other"] }],
  ["deposit", "sorting", null, "sort empty beer bottles by color for us, no washing or removing labels"],
  ["stacking", "palletizing", "staffing", "Can't find people to stack bags of mulch on pallets here in Iowa. Some rip.", { state: "IA" }],
  ["returns", "unloading", "cost", "Offload big rolls of fabric from trailers. We could pay $26 per robot hour max if it cuts overtime.", { rate: 26 }],
  ["lab", "pick_and_place", "quality", "Need fewer dropped vials moving them from one rack to the next. Empty glass, no liquid."],
  ["bands", "other", null, "We band flyers in bundles of 100 and ship to Nevada. Could a robot do the banding?", { also: ["packing_kitting"] }],
  ["mop", "cleaning", "cost", "One person mops the lobby for 15 hours a week at $20/hour. I'd like to cut that expense.", { people: 1, hours: 15, wage: 20, payroll: 1300 }],
  ["kitchen", "food_portioning", "staffing", "Don't want to hire for another prep shift. We're filling 600 salsa cups per day and orders keep coming.", { current: [600,"day"], ask: true }],
  ["router", "machine_tending", "output", "Load blanks in the router. 40 pieces per hour today, need 50 per hour. The cutter tops out at 45 pieces per hour.", { pace: 40, target: 50, ceiling: 45, current: [40,"hour"] }],
  ["flowers", "sorting", "quality", "Could something grade cut roses by stem length? We keep putting short ones with the long ones."],
  ["cooler", "transport", "nights", "overnight cooler runs with carts. need coverage in Maine. no staff til morning", { state: "ME" }],
  ["caps", "packing_kitting", null, "Pack hats in boxes for shipping. Our carrier charges $7 a box. No idea what a robot costs."],
];

const fresh: Row[] = [
  ["bakery", "packing_kitting", "staffing", "We bag about 700 rolls a day in our bakery in Vermont. Trying to keep up without hiring another packer. They're pretty soft.", { state: "VT", current: [700,"day"], ask: true }],
  ["drop", "transport", "staffing", "I'd rather have our nurses on the floor than running clean linens between buildings. Could this help?"],
  ["roof", "other", null, "could you automate snapping clips onto the end of our roof rails?", { also: ["pick_and_place"] }],
  ["candy", "sorting", "quality", "We're in Minnesota. Too many broken pieces get through when we check our hard candy. Can we catch them before bagging?", { state: "MN" }],
  ["salt", "palletizing", "output", "We stack 90 bags of salt an hour on pallets now, need to hit 120 per hour. Dusty area.", { current: [90,"hour"], pace: 90, target: 120 }],
  ["rag", "laundry_folding", "cost", "We spend a fortune on folding rags. One person, $16/hr, 12 hours a week. Can you bring that down?", { people: 1, wage: 16, hours: 12, payroll: 832 }],
  ["cans", "unloading", "nights", "Cans come in loose on the night truck. Can it unload if the night crew isn't there?"],
  ["wheels", "machine_tending", null, "load wheels into a balancing machine. 4 sizes, change every few hours"],
  ["chili", "food_portioning", "quality", "We portion out chili by hand at our school kitchen. Want less variation from bowl to bowl."],
  ["gym", "cleaning", "staffing", "Can't keep anyone on staff for cleaning the gym floors. We have 3 gyms in Colorado.", { state: "CO" }],
  ["cups", "pick_and_place", "output", "Move paper cups from the stacks to the belt faster. They stick and we end up pulling two at once."],
  ["remove", "other", null, "could a robot take staples out of old paperwork before we scan it?"],
  ["pub", "transport", "staffing", "Moving kegs from cooler to bar ties up our bartender. Can she stay behind the bar instead?", { people: 1 }],
  ["aprons", "laundry_folding", "output", "We fold 450 aprons a day, would love to do 600 a day. Strings get tangled. Shifts aren't a fixed length.", { current: [450,"day"] }],
  ["crate", "packing_kitting", "quality", "Hi, we build kits of fittings. How can we cut down on missing parts? A lot of the fittings look the same.", { ask: true }],
  ["window", "cleaning", "cost", "One employee washes the inside windows 6 hours a week. $25 an hour. Need to cut costs.", { people: 1, hours: 6, wage: 25, payroll: 650 }],
  ["barrel", "sorting", null, "Separate brass from steel screws, no other metals. Need someone serving Alabama.", { state: "AL" }],
  ["chute", "palletizing", "staffing", "Need help stacking the cartons coming off our chute on pallets. We can't hire another person. We stack 800 cartons a shift.", { current: [800,"shift"], ask: true }],
  ["ink", "machine_tending", "output", "shirts go onto our screen printer by hand. want to speed that up. Tulsa"],
  ["cheese", "food_portioning", "cost", "Cost of putting shredded cheese on pizzas is getting high. We pay $18.75 an hour. Can we automate?", { wage: 18.75, ask: true }],
  ["airport", "unloading", "staffing", "Can a machine unload the bags from luggage carts? We're short on ramp staff every weekend."],
  ["tile", "pick_and_place", "quality", "Too much breakage when we lift our tiles off the racks onto inspection tables. Trying to save more tiles."],
  ["weld", "other", "output", "we need to weld these brackets faster. Usually 60 brackets a day. Thin material, tends to warp.", { current: [60,"day"], ask: true }],
  ["garments", "packing_kitting", "staffing", "Could a robot pack jerseys? We'd keep our two workers on the same hours, just move them to printing. They each make $20/hr and work 30 hours a week.", { people: 2, hours: 30, wage: 20, payroll: 5200, unchanged: true }],
  ["jugs", "other", "quality", "The foil seals on our jugs leak too often. Can something check the seal before it gets a cap?", { also: ["sorting"] }],
  ["hospital", "transport", "nights", "Need meds delivered in sealed bins from our pharmacy to the floors on nights. Badge access elevators. Based in Utah.", { state: "UT" }],
  ["scrub", "cleaning", null, "we clean the paint booths in house. can a robot handle the overspray on the walls?"],
  ["pouch", "packing_kitting", "cost", "Pack spice pouches in cartons. We want it cheaper. Max 12 cents per completed carton for the service.", { item: 0.12 }],
  ["trash", "sorting", "quality", "Our recycling has too much trash mixed in. Could a machine sort this for us?", { ask: true }],
  ["books", "unloading", null, "Taking boxes of books out of the truck at the library in Salem. Truck doesn't have a lift gate."],
  ["slabs", "machine_tending", "quality", "We keep putting the wood in the CNC slightly crooked. Can we prevent that? We make signs in Arizona.", { state: "AZ" }],
  ["poke", "food_portioning", "output", "scoop poke bowls faster during lunch rush. We do 55 bowls an hour and need 85 an hour.", { current: [55,"hour"], pace: 55, target: 85 }],
  ["stone", "palletizing", null, "stack pavers onto pallets. They weigh 14 lbs each. Can you do alternating layers?"],
  ["soap", "pick_and_place", "staffing", "Our soap shop has no one to move bars from molds to cooling racks. They come out loose.", { also: ["other"] }],
  ["boxing", "other", "cost", "Any way to reduce the cost of taping boxes shut? I've been quoted $32/hr by somebody else.", { also: ["packing_kitting"] }],
  ["screen", "cleaning", "staffing", "The cook loses so much time washing the fryer screens. Need him back on prep.", { people: 1 }],
  ["car", "transport", null, "Could it take bins between stations at our auto shop? We ship to Ohio but the shop's in West Virginia.", { state: "WV" }],
  ["lids", "sorting", "quality", "Trying to catch the wrong color lids before ship. Could something compare the lid color to the order?"],
  ["bundle", "laundry_folding", "staffing", "We fold about 900 washcloths a week. Business is growing but we don't want to add headcount.", { current: [900,"week"], ask: true }],
  ["jackets", "other", null, "Can you put hangers in jackets? We do a mix of kids and adults.", { also: ["pick_and_place"] }],
  ["corrugate", "palletizing", "cost", "Paying $21/hr to one person for 20 hours a week just to palletize sealed cases. Need a lower cost. Service can't exceed $15 per hour.", { people: 1, hours: 20, wage: 21, payroll: 1820, rate: 15 }],
  ["noodle", "food_portioning", null, "Portion cooked noodles into little trays, sticky and warm. Weigh each one. Is this something you can do?"],
  ["loose", "unloading", "output", "Usually unload 120 parcels per hour off the van right now. Need to get done faster. No pallets.", { current: [120,"hour"], pace: 120 }],
  ["stamping", "machine_tending", "staffing", "Trying to staff a job feeding flat blanks into a press. Can't find people. Any solutions under $10,000 for installation?", { setup: 10000 }],
  ["greeting", "packing_kitting", "quality", "Card shop. Mixing up cards and envelopes too often. Can you make sure they match when they get packed?"],
  ["rental", "cleaning", "nights", "At the rental place we wash the outside of returned cars. Need to cover nights in Maryland. Here till 10 then no one.", { state: "MD" }],
  ["fill", "other", "output", "Need to fill bottles faster. We fill 150 bottles per shift and want 250. It’s shampoo, not food.", { current: [150,"shift"], ask: true }],
  ["fixture", "pick_and_place", null, "Put rubber rings into slots in our jig. Does it matter that the rings are all tangled together?"],
  ["hay", "transport", "cost", "Looking to save money moving hay bales to the barn. Wages are $16 to $20 an hour. We're in Kansas.", { state: "KS" }],
  ["shirts", "laundry_folding", "quality", "We fold school shirts and they're always coming out creased. Would like them to look more uniform."],
  ["plastic", "sorting", "staffing", "Need to free up the two people sorting plastic scraps by color. Nobody would lose any hours.", { people: 2, unchanged: true }],
  ["lunch", "packing_kitting", "output", "We pack 340 lunches per day right now. School wants 450 a day by next month. Same sandwiches but allergies change the snacks.", { current: [340,"day"] }],
  ["stack", "palletizing", "quality", "Need pallets of our dog food bags to stop leaning over. Could this improve how they're stacked?"],
  ["pots", "machine_tending", null, "Anyone able to load and unload pottery kilns? We only open them once cool."],
  ["apples", "food_portioning", "quality", "Too much fruit in some of our snack cups, too little in others. Looking for consistent portions. We portion 320 cups a day.", { current: [320,"day"] }],
  ["cool", "unloading", "staffing", "Could something get boxes of frozen fries off the trailers? Want to use our crew elsewhere. No change to payroll.", { unchanged: true }],
  ["oven", "other", "staffing", "Would love to get my baker off cutting brownies. Can something cut the trays into squares?", { people: 1 }],
  ["conveyor", "pick_and_place", "output", "Take bottles off one belt onto the next one quicker. The gap is 18 inches. They are empty."],
  ["clinic", "cleaning", "cost", "Spend too much on scrubbing the lobby floor. We pay one cleaner $19 an hour to do it for 30 hours a week.", { people: 1, wage: 19, hours: 30, payroll: 2470 }],
  ["coils", "other", null, "we wind wires into coils for auto parts. Can this be automated?"],
];


export const outreachSuites = ["outreach", "outreach-new", "business", "business-new"];
export function outreach(suite: string): Scenario[] {
  return (suite === "outreach" ? practice : fresh).map(([id, kind, goal, words, key = {}]) => {
    const { state, also, current, ask, pace, target, ceiling, ...ledger } = key;
    return { id, kind, goal, words, siteState: state ?? null, alternateKinds: also,
      outreach: { current, ask }, ledger: { ...ledger, examples: false },
      expected: { perHour: pace, targetPace: target, ceiling }, focus: "Resolve the practical decision without inventing missing inputs." };
  });
}
