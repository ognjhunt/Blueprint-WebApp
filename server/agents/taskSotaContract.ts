// Server-only tool contract. V1 uses the same file with its local import path.
// No raw customer wording, evidence prose, media, credentials or action verbs
// are accepted as model arguments. Nulls leave unobserved facts unknown.
import { z } from 'zod/v4'
import { emptyWork, workLabels } from '../../client/src/lib/managedContract'

export const toolName = 'get_task_sota'
export const toolVersion = 'fullshift.task-sota.v1'
export const description =
  'Find the best known physical AI evidence for ONE task. Use the structured V1 work fields. Never send names, free text or links. Use null and [] for unknowns. Results cover the indexed evidence only. Keep trials, time and AI cost on the same setup. Only an approved live match can support a customer yes. Never promise site performance or act on this lookup.'

// Optional research-only topics cover tasks not expressible by the standard
// production fields. Never use a topic to override a customer requirement.
export const topics = [
  'cap_pen',
  'insert_pen',
  'remember_color',
  'sort_toys_and_markers',
  'paper_to_bin',
  'store_in_safe',
  'pack_and_pour',
  'pack_backpack',
  'cap_bottle',
  'container',
  'envelope',
  'padlock',
  'ziplock',
  'press_button',
  'draw_triangle',
  'cross_obstacle',
  'play_xylophone',
  'screw_in_bulb',
  'load_toaster',
  'towel_to_washer',
  'plug_cable',
  'unplug_cable',
  'join_ethernet',
  'clip_cable',
  'uncap_marker',
] as const
const choice = <K extends keyof typeof workLabels>(name: K) => {
  type Code = keyof (typeof workLabels)[K] & string
  return z.enum(Object.keys(workLabels[name]) as [Code, ...Code[]])
}
const positive = z.number().positive().finite()
export const fields = z.strictObject({
  task: choice('task')
    .nullable()
    .describe('Main physical action. tray means fill, clearTable means clear onto a tray.'),
  item: choice('item').nullable().describe('Object being manipulated. A towel is fabric.'),
  feed: choice('feed')
    .nullable()
    .describe('Starting presentation. table is a work surface, nest is fixed positions.'),
  variation: z
    .array(choice('variation'))
    .max(10)
    .describe('Observed variations. fixed only if nothing varies.'),
  finish: z
    .array(choice('finish'))
    .max(10)
    .describe('Completed output requirements. up means label facing up.'),
  unit: choice('unit').nullable().describe('One independent output. One complete stack is one cycle.'),
  units: positive.int().max(1e9).nullable().describe('Good outputs required in the entire time window.'),
  windowHours: positive.max(744).nullable().describe('Deadline in hours. Never assume a shift length.'),
  minimumSuccess: positive
    .max(100)
    .nullable()
    .describe('Required independent success as a percent, for example 98.'),
  topic: z
    .enum(topics)
    .nullable()
    .describe(
      'Normally null. Use a named topic only for a research-only query about an otherwise unspecified operation.',
    ),
})
export type TaskQuery = z.infer<typeof fields>
export function taskQuery(raw: unknown): TaskQuery {
  const query = fields.parse({ ...emptyWork(), topic: null, ...fields.partial().parse(raw) })
  if ([query.finish, query.variation].some((values) => values.length !== new Set(values).size))
    throw new Error('Duplicate work conditions')
  if (query.topic && query.task && query.task !== 'other')
    throw new Error('Use either task or research topic')
  return query
}

const generated = z.toJSONSchema(fields, { target: 'draft-7' })
const { $schema: _schema, ...parameters } = generated
export const taskSotaTool = {
  type: 'function',
  name: toolName,
  description,
  strict: true,
  parameters,
} as const
export const nextSteps = [
  'clarify',
  'find_task_evidence',
  'verify_attempts',
  'improve_accuracy',
  'verify_speed',
  'improve_speed',
  'verify_ai_cost',
  'lower_ai_cost',
  'verify_availability',
  'review_setup',
  'check_site_economics',
] as const
export const gaps = ['task', 'item', 'feed', 'variation', 'finish', 'unit', 'units', 'windowHours'] as const
export const stages = ['accuracy', 'speed', 'ai_cost', 'availability', 'approved'] as const
const count = z.number().int().nonnegative().max(1e9)
const code = z.string().regex(/^[a-z0-9_-]{1,80}$/)
const runId = z.string().regex(/^run-[a-f0-9]{16}$/)
const day = z.iso.date()
const summary = z.strictObject({
  ref: runId,
  source: code,
  measured: day,
  validUntil: day.nullable(),
  control: z.enum(['agentic', 'hybrid', 'policy']),
  armCount: z.number().int().min(0).max(2),
  model: z.string().max(64).nullable(),
  release: z.string().max(54).nullable(),
  attempts: count.nullable(),
  independent: count.nullable(),
  goodPerHour: z.number().nonnegative().finite().nullable(),
  aiCost: z.enum(['below_limit', 'at_or_above_limit', 'unknown', 'inconsistent', 'not_checked']),
  stage: z.enum(stages),
  next: z.enum(nextSteps),
  reviewed: z.boolean(),
})
const related = z.strictObject({
  source: code,
  task: z.string().max(82),
  model: z.string().max(64),
  controlOrPlatform: z.string().max(88),
  fullScores: count,
  trials: positive.int(),
  tied: count,
  caveat: z.string().max(180),
})
const check = z.strictObject({
  source: code,
  purpose: z.enum(['measured', 'related', 'protocol', 'search_only']),
  // A source from the fixed public registry. Never taken from an upload.
  page: z.string().url().max(500),
  checked: day.nullable(),
  status: z.enum(['not_checked', 'changed', 'unavailable', 'due', 'reviewed', 'unreviewed', 'archive']),
})
export const taskReport = z
  .strictObject({
    version: z.literal(toolVersion),
    query: fields,
    scope: z.enum(['office', 'archive']),
    asOf: z.iso.datetime(),
    archiveIndexed: day,
    archiveRevision: z.string().regex(/^[0-9a-f]{40}$/),
    decision: z.enum([
      'matched',
      'missing',
      'no_evidence',
      'pace',
      'quality',
      'research_only',
      'archive_only',
    ]),
    allowCustomerYes: z.boolean(),
    selectedSetup: runId.nullable(),
    next: z.enum(nextSteps),
    missing: z.array(z.enum(gaps)).max(gaps.length),
    question: z.string().max(180).nullable(),
    need: z.strictObject({
      independentPct: positive.max(100),
      goodPerHour: positive.nullable(),
      secondsPerAttemptAtFloor: positive.nullable(),
      aiUsdPerActiveHourBelow: z.literal(3),
    }),
    measured: z.array(summary).max(3),
    nearby: z
      .array(
        z.strictObject({
          ref: runId,
          source: code,
          measured: day,
          control: z.enum(['agentic', 'hybrid', 'policy']),
          model: z.string().max(64).nullable(),
          attempts: count.nullable(),
          independent: count.nullable(),
          differences: z
            .array(z.enum(['feed', 'variation', 'finish', 'unit']))
            .min(1)
            .max(4),
        }),
      )
      .max(2),
    relatedOnly: z.array(related).max(3),
    protocolsOnly: z
      .array(z.strictObject({ source: code, code: z.string().max(80), name: z.string().max(120) }))
      .max(3),
    sources: z.array(check).max(11),
    excludedOutdated: count,
    caution: z.string().max(300),
  })
  .refine((r) => {
    const selected = r.measured.find((x) => x.ref === r.selectedSetup)
    if (!r.allowCustomerYes) return r.decision !== 'matched' && r.selectedSetup === null
    return (
      r.scope === 'office' &&
      r.decision === 'matched' &&
      !r.missing.length &&
      r.next === 'check_site_economics' &&
      !!selected?.reviewed &&
      selected.stage === 'approved' &&
      selected.aiCost === 'below_limit' &&
      !!selected.validUntil &&
      selected.validUntil >= r.asOf.slice(0, 10) &&
      !!selected.attempts &&
      !!selected.independent &&
      selected.independent <= selected.attempts &&
      selected.independent * 100 >= r.need.independentPct * selected.attempts &&
      !!selected.goodPerHour &&
      !!r.need.goodPerHour &&
      selected.goodPerHour + Number.EPSILON * selected.goodPerHour >= r.need.goodPerHour
    )
  })
export type TaskReport = z.infer<typeof taskReport>
export const notConnected = {
  version: toolVersion,
  decision: 'unavailable',
  allowCustomerYes: false,
  next: 'retry_office',
} as const

// Only call a preconfigured Office. Never follow redirects or accept a URL,
// key or capability from a prompt. Live failures must not fall back to a snapshot.
export async function readTaskSota(
  input: unknown,
  config: { origin?: string; key?: string; writeKey?: string; testLoopback?: boolean; signal?: AbortSignal },
  request: typeof fetch = fetch,
): Promise<TaskReport | typeof notConnected> {
  try {
    const { origin, key } = config
    if (
      !key ||
      key === config.writeKey ||
      !/^[a-zA-Z0-9_-]{43}$/.test(key) ||
      !origin ||
      !(
        /^https:\/\/[a-z0-9.-]+$/.test(origin) ||
        (config.testLoopback && /^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
      )
    )
      return notConnected
    const query = taskQuery(input)
    const response = await request(origin + '/agent/task-sota', {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(query),
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: config.signal ?? AbortSignal.timeout(3500),
    })
    if (
      !response.ok ||
      !response.body ||
      !response.headers.get('content-type')?.startsWith('application/json')
    )
      return notConnected
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let size = 0,
      json = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 16384) {
        await reader.cancel()
        return notConnected
      }
      json += decoder.decode(value, { stream: true })
    }
    const result = taskReport.parse(JSON.parse(json + decoder.decode()))
    if (
      result.scope !== 'office' ||
      JSON.stringify(result.query) !== JSON.stringify(query) ||
      (query.topic && result.allowCustomerYes)
    )
      return notConnected
    return result
  } catch {
    return notConnected
  }
}
