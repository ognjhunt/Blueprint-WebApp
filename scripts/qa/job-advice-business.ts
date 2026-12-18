// Manager decisions, written separately from the prompt. These considerations
// guide a reviewer and are never sent to the model answering the customer.
import type { Scenario } from "./job-advice-cases";
import type { Ledger } from "./job-advice-quality";

type Case = [string, Scenario["kind"], Scenario["goal"], string, string,
  Omit<Ledger, "examples"> & { state?: string; daily?: number; pace?: number; outcome?: string }];

const practice: Case[] = [
  ["signs", "other", "staffing",
    "We run a sign shop in Tennessee and make vinyl decals for work trucks and storefronts. One of our employees spends about 3 hours a day peeling away the excess vinyl after it comes off the cutter. We do around 120 decals a day, but every design is different. The smaller lettering is especially tedious because sometimes the letters come up with the waste vinyl and we have to start over. We pay her $21 an hour and work Monday through Friday. I'd rather have her helping with installations because we're getting backed up there. Could a robot handle the peeling without ruining the decals?",
    "The cutter is already there. Explain which peeling work might release installation time and how fine-letter rework could erase it. The full time on this job is only an upper bound.",
    { state:"TN", people:1, hours:15, wage:21, payroll:1365, unchanged:true, daily:120, pace:40, outcome:"redeploy" }],
  ["deli", "food_portioning", "cost",
    "Two people scoop chicken salad together for 2 hours a day, Tuesday through Saturday. They make $18 an hour each. We portion 300 tubs a day. Could this help cut overtime? The chunks stick in the scoop.",
    "Only overtime actually avoided matters. Discuss sticky portions and time to clear or clean the dispenser. No overtime premium was supplied.",
    { people:2, hours:10, wage:18, payroll:1560, daily:300, pace:150 }],
  ["launder", "laundry_folding", "staffing",
    "One attendant folds 180 towels a day. Takes 90 minutes every weekday. $20/hr. I'd keep paying her to do rooms if we could get the towels off her plate. Bath mats get mixed in.",
    "How much room service time survives sorting and loading? Account for mats in a mixed load.",
    { people:1, hours:7.5, wage:20, payroll:650, daily:180, pace:120, unchanged:true, outcome:"redeploy" }],
  ["parts", "sorting", "quality",
    "Our problem is wrong bolts in the bins, not speed. The heads look identical. Can a robot fix this?",
    "Sorting on the visible head alone may fail. What measurable feature actually distinguishes the parts?", {}],
  ["dock", "unloading", "nights",
    "Our trucks get in at 2am. Loose cartons, no pallets. Can't get anybody here until 6. Can a robot empty them on its own?",
    "A jam or inaccessible carton can halt unattended unloading. Explain the consequence without assuming a night operator.", {}],
  ["salon", "cleaning", "cost",
    "One cleaner spends 2 hours a day on floors, at $23/hr. We're open seven days but she only comes when needed. Is a machine cheaper? Chairs have to move.",
    "Open days do not establish paid days. Explain what paid time disappears after moving chairs and cleaning edges.", { people:1,wage:23 }],
  ["coil", "packing_kitting", "staffing",
    "I pay a packer $19 per hour for 25 hours a week to bag small springs. They tangle. I need to grow without hiring a second packer.",
    "Separating springs may be the actual constraint. Compare residual manual work with the avoided extra hire.", { people:1, wage:19, hours:25, payroll:2058 }],
  ["plant", "transport", "output",
    "Parts carts back up going to assembly. I need more trips but the only freight elevator is usually tied up. Can robots speed us up?",
    "Explain whether adding movers can help if elevator access still sets the pace.", {}],
  ["roaster", "palletizing", "staffing",
    "One worker stacks 240 coffee cases a day in 4 hours. We run Monday, Wednesday and Friday. He's at $25/hr. We'd move him to roasting on the same pay. He also swaps the full pallets out.",
    "Who swaps pallets once the worker is roasting? Explain how that affects time released.", { people:1,hours:12,wage:25,payroll:1300,daily:240,pace:60,unchanged:true,outcome:"redeploy" }],
  ["night-shift", "machine_tending", "nights",
    "Can we keep a lathe fed on nights if nobody's here to clear chips? We cannot restart automatically after a fault.",
    "The value depends on safe runtime between stops. No unattended fault recovery.", {}],
  ["pouch", "packing_kitting", "quality",
    "I need fewer leaky pouches. We fill them fine but powder sometimes gets in the seal. We can't slow the line.",
    "Prevent powder in the seal or detect a bad seal without claiming a visible check proves leak tightness.", {}],
  ["paper", "other", "cost",
    "One person trims paper Monday through Friday for 3 hours a day at $22/hr. That's within an 8 hour shift. I want to spend less but short runs change sizes constantly.",
    "Only trimming time counts. Changeover time and removable paid hours determine value.", { people:1,hours:15,wage:22,payroll:1430 }],
];

const validation: Case[] = [
  ["garden", "packing_kitting", "staffing",
    "Our cashier packs seed kits for two hours a day. We do 80 kits a day. She's paid $18/hr. We're in Iowa and work Tuesday through Saturday. I'd move her back to the register with the same pay. Custom kits have handwritten notes.",
    "Routine kits versus custom work. Explain whether the cashier can actually leave the station.", { state:"IA",people:1,hours:10,wage:18,payroll:780,daily:80,pace:40,unchanged:true,outcome:"redeploy" }],
  ["mats", "cleaning", "cost",
    "I pay one person $24 an hour to wash our rubber mats. Four days a week, 3 hours a day. Heavy when wet and have to be hung up. Can we cut that bill?",
    "A washer alone may leave wet lifting and hanging labor. Which paid hours are removable?", { people:1,hours:12,wage:24,payroll:1248 }],
  ["fish", "sorting", "quality",
    "Can we sort cracked trays from good ones before shipping? Clear plastic and tiny hairline cracks. Customers are complaining.",
    "Explain what would make fine cracks visible and the cost of misses or false rejects.", {}],
  ["records", "transport", "staffing",
    "One clerk moves files to our storage room 90 minutes a day, Mon-Fri. She gets $22/hr. I'd put her on reception instead with no cut to her hours. There's a locked door on the way.",
    "Door access and handoffs could keep pulling the clerk away. Consider how much time is available for reception.", { people:1,hours:7.5,wage:22,payroll:715,unchanged:true,outcome:"redeploy" }],
  ["shirts-peak", "laundry_folding", "cost",
    "Trying to cut costs folding uniforms. We pay $24/hr. Takes one person three hours on days we have orders. The shop is open Mon-Fri but orders are irregular.",
    "No weekly estimate without actual frequency. Folding still requires handling irregular items.", { people:1,wage:24 }],
  ["ceramic", "pick_and_place", "quality",
    "How can I move fragile greenware from a conveyor to trays without leaving finger marks? Shape changes with every order.",
    "Account for contact pressure and variation, and distinguish a repeatable subset from what remains difficult.", {}],
  ["night-pallet", "palletizing", "nights",
    "No forklift operator after midnight. Can something keep stacking the cartons until morning? Floor space only fits two pallets.",
    "Once both pallet positions fill, stacking may stop. Workload versus buffer capacity matters.", {}],
  ["lids", "other", "staffing",
    "One worker applies lids to 600 cans a day, 3 hours a day. Paid $16/hr. We do this Monday to Thursday. I'd have her run the counter instead on the same wages. Dented cans don't fit.",
    "Explain what happens to dented cans and whether a worker could stay on the counter.", { people:1,hours:12,wage:16,payroll:832,daily:600,pace:200,unchanged:true,outcome:"redeploy" }],
  ["bags", "unloading", "staffing",
    "Need to grow without adding people to unload sacks off the trucks. Torn ones spill as soon as you lift them.",
    "Consider intact sacks separately and the cost of handling torn sacks or cleaning up spills.", {}],
  ["press", "machine_tending", "output",
    "Our press cycles nonstop right now. Sales wants more parts an hour. Would putting a robot on the loading end help?",
    "With no waiting between cycles, faster loading alone may not help. No invented machine rates.", {}],
  ["pita", "food_portioning", "cost",
    "Can we lower the labor bill for scooping hummus? Two employees together do 480 cups a day. Takes 2 hours a day, Wednesday through Sunday. Each makes $21/hr. Product sticks to the nozzle.",
    "The pace is a team rate. Cleanup and clearing clogs could consume paid time.", {people:2,hours:10,wage:21,payroll:1820,daily:480,pace:240}],
  ["cable", "packing_kitting", "staffing",
    "One person packs cords 5 hours a day. We run three days a week in Maine. We pay $20/hr and would reassign her to testing at the same pay. Most cords are identical but mixed orders need different adapters.",
    "Can standard orders release testing time while mixed orders still need hands-on work?", { state:"ME",people:1,hours:15,wage:20,payroll:1300,unchanged:true,outcome:"redeploy" }],
];

export function businessCases(reserved: boolean): Scenario[] {
  return (reserved ? validation : practice).map(([id,kind,goal,words,focus,key]) => {
    const { state, daily, pace, outcome, ...ledger } = key;
    return { id, kind, goal, words, focus, siteState: state ?? null, ledger: { ...ledger, examples:false },
      expected: { perHour: pace }, outreach: { current: daily ? [daily,"day"] : undefined },
      business: { redeploy: outcome === "redeploy" } };
  });
}
