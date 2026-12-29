// Versioned wire vocabulary shared with the front door. No equipment, supplier terms,
// benchmark scores or customer content belongs in this file.
export const contractVersion = 'fullshift.first-robot.v1' as const
export const activeRate = 3
export const workLabels = {
  task: {
    tray: 'Fill a tray or kit',
    clearTable: 'Clear a table onto a tray',
    microwave: 'Remove a bowl from a microwave',
    pack: 'Pack an order',
    transfer: 'Pick and place',
    size: 'Sort by size',
    color: 'Sort by color',
    code: 'Sort by printed code',
    stack: 'Stack',
    unstack: 'Unstack',
    load: 'Tend a machine',
    fold: 'Fold',
    portion: 'Portion',
    insert: 'Assemble or insert',
    label: 'Apply a label',
    sweep: 'Sweep a surface',
    drawer: 'Put away in a drawer',
    route: 'Route a cable',
    fasten: 'Fasten a part',
    wipe: 'Wipe a surface',
    other: 'Another physical task',
  },
  item: {
    bag: 'Flexible packs or bags',
    setting: 'Tableware and utensils',
    box: 'Boxes',
    block: 'Rigid parts',
    round: 'Round parts',
    sheet: 'Flat sheets',
    bottle: 'Bottles',
    bowl: 'Bowls',
    cup: 'Cups or mugs',
    tray: 'Trays',
    screw: 'Screws or fasteners',
    cable: 'Cables',
    tool: 'Hand tools',
    garment: 'Garments',
    tote: 'Totes',
    fabric: 'Fabric',
    bulk: 'Loose material',
    other: 'Another item',
  },
  feed: {
    separate: 'Separated items',
    bin: 'Loose in a bin',
    belt: 'Moving belt',
    pile: 'In a pile',
    nest: 'Fixed positions',
    hopper: 'Hopper',
    table: 'On a work surface',
    appliance: 'Inside an appliance',
    other: 'Another presentation',
  },
  variation: {
    fixed: 'Nothing changes',
    pose: 'Position or orientation',
    mix: 'Known products or sizes',
    unseen: 'New products the robot hasn’t seen',
    packaging: 'Packaging or appearance',
    shape: 'Shape or folds',
    scene: 'Layout or surroundings',
    exception: 'Exceptions or defects',
    other: 'Another change',
  },
  finish: {
    place: 'Correct destination',
    single: 'Exactly one per position',
    up: 'Label facing up',
    aligned: 'Precise alignment',
    grade: 'Correct category',
    intact: 'No damage',
    sealed: 'Pack sealed',
    count: 'Correct quantity',
    folded: 'Correct fold',
    upright: 'Standing upright',
    stable: 'Stable stack',
    clear: 'Surface is clear',
    closed: 'Drawer or door closed',
    other: 'Another requirement',
  },
  unit: {
    tray: 'Trays',
    kit: 'Kits',
    order: 'Orders',
    item: 'Items',
    part: 'Parts',
    box: 'Boxes',
    pack: 'Packs',
    cycle: 'Cycles',
    table: 'Tables',
    other: 'Another unit',
  },
} as const
export type WorkField = keyof typeof workLabels
export type WorkValue<K extends WorkField> = keyof (typeof workLabels)[K] & string
export type Work = {
  task: WorkValue<'task'> | null
  item: WorkValue<'item'> | null
  feed: WorkValue<'feed'> | null
  variation: WorkValue<'variation'>[]
  finish: WorkValue<'finish'>[]
  unit: WorkValue<'unit'> | null
  units: number | null
  windowHours: number | null
  minimumSuccess: number | null
}
// Anonymous, transient counts. Earlier public posts are suggestions only.
// No raw job text, private costs, identifiers or contact details in these groups.
export type DemandGroup = { source: 'review' | 'watch' | 'posted'; work: Work; count: number }
export type Demand = {
  version: typeof contractVersion
  groups: DemandGroup[]
  partial: boolean
  postsUnavailable: boolean
}
export type Economics = {
  monthlyLaborHours: number | null
  hourlyCost: number | null
  avoidedHours: number | null
  activeHours: number | null
  management: number | null
  upkeep: number | null
  months: number | null
  extraContribution: number | null
}
export const emptyWork = (): Work => ({
  task: null,
  item: null,
  feed: null,
  variation: [],
  finish: [],
  unit: null,
  units: null,
  windowHours: null,
  minimumSuccess: null,
})
export const blankEconomics = (): Economics => ({
  monthlyLaborHours: null,
  hourlyCost: null,
  avoidedHours: null,
  activeHours: null,
  management: null,
  upkeep: null,
  months: null,
  extraContribution: null,
})
export function missingWork(w: Work) {
  const fields: string[] = []
  if (!w.task || w.task === 'other') fields.push('task')
  if (!w.item || w.item === 'other') fields.push('item')
  if (!w.feed || w.feed === 'other') fields.push('presentation')
  if (
    !w.variation.length ||
    w.variation.includes('other') ||
    (w.variation.includes('fixed') && w.variation.length > 1)
  )
    fields.push('what changes')
  if (!w.finish.length || w.finish.includes('other')) fields.push('what counts as finished')
  if (!w.unit || w.unit === 'other') fields.push('unit')
  if (!w.units || !w.windowHours) fields.push('output and deadline')
  return fields
}
export type MatchReason = 'matched' | 'missing' | 'no_evidence' | 'pace' | 'quality' | 'offline'
export type RunClip = {
  id: string
  source: string
  href: string
  title: string
  difference: string
  format: 'video/mp4' | 'video/webm' | 'image/gif'
}
export type PublicRun = {
  setup?: string
  source: string
  href: string
  arms: string[]
  gripper: string
  cameras: string
  successes: number
  attempts: number
  elapsedSeconds: number
  clips: RunClip[]
}
export type Answer = { reason: MatchReason; run?: PublicRun }
// Only incremental contribution from orders outside the payroll saving belongs here.
// Avoided hours are the actual net payroll reduction after residual staff work.
// Use the same conservative rounding in the estimate, quote and buyer view.
// Keep the raw fractional months for decisions.
export function paybackMonths(months: number) {
  return Math.ceil(months * 10 - 1e-9) / 10
}

export function businessCase(e: Economics, installed?: number) {
  const {
    monthlyLaborHours: team,
    hourlyCost: wage,
    avoidedHours: hours,
    activeHours,
    management,
    upkeep,
    months,
    extraContribution: extra,
  } = e
  const labor = team !== null && wage !== null ? team * wage : null
  const inference = activeHours !== null ? activeHours * activeRate : null
  const fees = inference !== null && management !== null ? inference + management : null
  const recurring = fees !== null && upkeep !== null ? fees + upkeep : null
  const avoided =
    hours === 0 ? 0 : team !== null && hours !== null && wage !== null && hours <= team ? hours * wage : null
  const benefit = avoided !== null && extra !== null ? avoided + extra : null
  const monthly = benefit !== null && recurring !== null ? benefit - recurring : null
  const ceiling = monthly !== null && months ? Math.max(0, monthly * months) : null
  const breakEvenHours =
    recurring !== null && extra !== null && wage ? Math.max(0, (recurring - extra) / wage) : null
  const targetHours =
    installed !== undefined && installed > 0 && months && wage && recurring !== null && extra !== null
      ? Math.max(0, (recurring + installed / months - extra) / wage)
      : null
  const payback =
    installed !== undefined && installed > 0 && monthly !== null && monthly > 0 ? installed / monthly : null
  return {
    labor,
    inference,
    fees,
    recurring,
    avoided,
    monthly,
    ceiling,
    breakEvenHours,
    targetHours,
    payback,
  }
}
export type Referral = {
  shownSetup?: string
  version: typeof contractVersion
  reference: string
  revision: number
  confirmedAt: number
  approvedAt: number
  approvedBy: string
  task: string
  requirements: string[]
  work: Work
  economics?: Economics
  payment: 'buy' | 'finance' | 'unknown'
}
