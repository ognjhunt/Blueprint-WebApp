import type { CameraView } from '@/lib/fleetCamera'
import { rowNeed, totalsOld } from '@/lib/stationNeed'
import { stationTime, type WatchFacts, type WatchView } from '@/lib/stationWatch'
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
type Report = {
  day: string
  hours: string
  delivered: number
  failed: number
  pending: number
  ai_error?: boolean
  controller_time?: { human_s: number; offline_s: number | null }
  ai?: {
    provider: string
    model: string
    tracked: number
    calls: number
    errors: number
    cloud_calls: number
    cloud_attempts: number
    elapsed_ms: number
    micros: number | null
    human_s: number | null
    offline_s: number | null
    unassisted: number | null
  } | null
  coverage?: {
    assigned: number
    accepted: number
    rejected: number
    missing: number
    unresolved: number
    unexpected: number
  } | null
  causes: Record<string, number>
  operations: { seconds: number; fault: number; intervention: number } | null
  checks: Record<string, boolean> | null
  checked: string | null
  watch?: WatchFacts
}
type Cell = { name: string; active: boolean; added: number }
export type Row = Omit<Cell, 'added'> & {
  id?: string
  role?: 'technician' | 'viewer' | 'local'
  pairing?: boolean
  camera?: CameraView
  watch?: WatchView
  oldHold?: number
  live: { state: string; current: Report | null } | null
  received: number | null
  history: Report[]
}
export const siteOf = (name: string) => (name.includes(' / ') ? name.split(' / ')[0] : 'Main site')
const titleOf = (name: string) => name.split(' / ').at(-1)!
const duration = (s: number) =>
  s < 60 ? s + 's' : Math.floor(s / 60) + 'm' + (s % 60 ? ' ' + (s % 60) + 's' : '')
// While the page cannot reach the server nobody knows how a station is.
function words(r: Row, now: number, lost: boolean) {
  const need = rowNeed(r, now)
  return lost && r.active ? { ...need, status: 'Unknown', todo: '' } : need
}
const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 6,
})
const money = (micros: number) =>
  micros > 0 && micros < 1 ? '<$0.000001' : dollars.format(micros / 1_000_000)

function RobotAI({ r }: { r: Report }) {
  const ai = r.ai
  const times = r.controller_time
  const attempts = r.delivered + r.failed + r.pending
  if (!ai || ai.tracked !== attempts)
    return (
      <>
        {times && (
          <p>
            Human help {duration(times.human_s)} · Connection downtime{' '}
            {times.offline_s === null ? '—' : duration(times.offline_s)}
          </p>
        )}
        {r.ai_error && <p role="alert">AI usage unavailable. Check ai.csv or run.json in Station.</p>}
        {ai && (
          <p>
            Robot AI · Usage logged for {ai.tracked} of {attempts} attempts. Shift metrics incomplete.
          </p>
        )}
      </>
    )
  const human = times?.human_s ?? ai.human_s
  const offline = times?.offline_s ?? ai.offline_s
  const accepted = r.coverage?.accepted
  const mode = !ai.calls
    ? ''
    : ai.cloud_calls === ai.calls
      ? 'Cloud'
      : ai.cloud_calls
        ? 'Local + cloud'
        : 'Local'
  const metrics = [
    ['AI per accepted order', accepted && ai.micros !== null ? money(ai.micros / accepted) : '—'],
    ['Total AI cost', ai.micros === null ? '—' : money(ai.micros)],
    [
      'Unassisted orders',
      accepted && ai.unassisted !== null ? ((100 * ai.unassisted) / accepted).toFixed(1) + '%' : '—',
    ],
    ['Avg response', ai.calls ? (ai.elapsed_ms / ai.calls).toFixed(1) + ' ms' : '—'],
    ['Attempts using cloud', ai.cloud_attempts + ' / ' + attempts],
    ['Call errors', ai.errors + ' / ' + ai.calls],
    ['Human help', human === null ? '—' : duration(human)],
    ['Connection downtime', offline === null ? '—' : duration(offline)],
  ]
  return (
    <section className="robotAI">
      <b>{['Robot AI', ai.provider, ai.model, mode].filter(Boolean).join(' · ')}</b>
      <dl>
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <small>Includes retries. A dash means the figure is unavailable.</small>
    </section>
  )
}

const span = (s: number) =>
  s < 3600 ? duration(s) : Math.floor(s / 3600) + 'h' + (s % 3600 >= 60 ? ' ' + Math.floor((s % 3600) / 60) + 'm' : '')
const unknown = 'not known'
function ShiftFacts({ f }: { f?: WatchFacts }) {
  if (!f) return null
  const { help, time, back } = f
  const list = (parts: (string | false)[]) => parts.filter(Boolean).join(' · ')
  const steps = help && help.here + help.afar + help.unsaid
  const known = time && Object.values(time).reduce((sum, s) => sum + s, 0) - time.unknown
  // Unknown time may have been work, so the figure is the least it can be, or nothing at all.
  const dark = !!time && time.unknown > 0 && (!time.working || time.unknown > known!)
  const metrics = [
    [
      'Good without help',
      f.alone === null ? unknown : f.alone.toLocaleString(),
      f.needed === null ? 'Wanted by the site: not known' : 'of ' + f.needed.toLocaleString() + ' the site wanted',
    ],
    ['Finished by a person', f.by_person.toLocaleString()],
    [
      'Times somebody stepped in',
      steps === null ? unknown : steps.toLocaleString(),
      help && steps
        ? list([
            !!help.here && help.here + ' at the robot',
            !!help.afar && help.afar + ' from afar',
            !!help.unsaid && help.unsaid + ' not said where',
            span(help.seconds) + ' in all',
          ])
        : '',
    ],
    ['Held for a person', f.held.toLocaleString(), (f.held === 1 ? 'unit' : 'units') + ', because of trouble'],
    [
      'Back to work after a stop',
      !back ? unknown : back.times ? 'usually ' + span(back.middle) : 'no stops',
      back?.times ? list(['longest ' + span(back.longest), back.times + (back.times === 1 ? ' stop' : ' stops')]) : '',
    ],
    [
      'Time working',
      !time || dark ? unknown : (time.unknown ? 'at least ' : '') + span(time.working),
      time
        ? list([
            dark && !!time.working && span(time.working) + ' working',
            !!time.site && span(time.site) + ' waiting for the site',
            !!time.idle && span(time.idle) + ' idle',
            !!time.stopped && span(time.stopped) + ' stopped',
            !!time.by_hand && span(time.by_hand) + ' by hand',
            !!time.planned && span(time.planned) + ' planned stop',
            !!time.unknown && span(time.unknown) + ' not known',
          ])
        : '',
    ],
  ]
  return (
    <section className="robotAI">
      <b>Work and help</b>
      <dl>
        {metrics.map(([label, value, more]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
            {more && <small>{more}</small>}
          </div>
        ))}
      </dl>
    </section>
  )
}

function Outcomes({ r }: { r: Report }) {
  const c = r.coverage
  return (
    <p>
      {c ? (
        <>
          {c.accepted} of {c.assigned} orders accepted · {c.rejected} rejected · {c.missing} missing ·{' '}
          {c.unresolved} unresolved · {c.unexpected} unlisted
        </>
      ) : (
        'No site list · Order coverage unknown'
      )}
    </p>
  )
}
function Details({
  row,
  label,
  old,
  change,
  busy,
}: {
  row: Row
  label: string
  old: boolean
  change: () => void
  busy: boolean
}) {
  const [confirm, setConfirm] = useState(false)
  const r = row.live?.current
  const ops = r?.operations
  const issues = Object.entries(r?.checks ?? {})
    .filter(([, ok]) => !ok)
    .map(([k]) => k)
  return (
    <div className="fleetDetail">
      <div>
        {row.role === 'local' && label === 'Unknown' && <p>No recent controller reading in this report.</p>}
        {label === 'Saved report' && <p>Last saved numbers. Current robot state is unknown.</p>}
        {label === 'Offline' && (
          <p>No report for three minutes. Check the station connection. Robot state is unknown.</p>
        )}
        {label === 'Status unavailable' && (
          <p>No trouble report for three minutes. Nobody can say from here whether anything is wrong.</p>
        )}
        {label === 'Gone quiet' && (
          <p>No report although a shift was on. The robot may still be running. Is anybody there?</p>
        )}
        {label === 'Not in a shift' && (
          <p>No shift is on, so Station may simply be switched off. The robot’s state is unknown.</p>
        )}
        {old && (
          <p>
            Trouble reports still come, but the shift totals stopped. These are as of{' '}
            {stationTime(row.received! * 1000)}.
          </p>
        )}
        {label === 'Fault' && <p>The controller reported a fault. Check the controller before resuming.</p>}
        {label === 'Check calibration' && (
          <p>Have the site lead check alignment and repeat the arm check before resuming.</p>
        )}
        {label === 'Reporting' && <p>Station is connected. No recent controller reading.</p>}
        {r && (
          <>
            <b>
              {r.day} · {r.hours} local
            </b>
            <p>
              {r.pending} pending review
              {ops
                ? ' · ' + ops.fault + ' faults · ' + ops.intervention + ' interventions'
                : ' · No operations log'}
            </p>
            <Outcomes r={r} />
            <ShiftFacts f={r.watch} />
            <RobotAI r={r} />
            {r.failed > 0 && (
              <p>
                Failures ·{' '}
                {Object.entries(r.causes)
                  .map(([k, n]) => k + ' ' + n)
                  .join(', ')}
              </p>
            )}
            <p>
              {r.checks
                ? issues.length
                  ? 'Review ' + issues.join(', ')
                  : 'All four setup checks passed'
                : 'No setup check reported'}
              {r.checked && ' · ' + new Date(r.checked).toLocaleString()}
            </p>
          </>
        )}
        {row.role && (
          <p>{row.role === 'local' ? 'Private report · Read only' : 'Shared with you · ' + row.role}</p>
        )}
        {row.role && (row.role !== 'technician' || row.active) ? null : row.active && confirm ? (
          <div className="actions">
            <button className="textlink" onClick={change} disabled={busy}>
              Stop reports and keep history
            </button>
            <button onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        ) : (
          <button
            className="textlink"
            disabled={busy}
            onClick={() => (row.active ? setConfirm(true) : change())}
          >
            {row.active ? 'Disconnect' : row.pairing ? 'New code' : 'Reconnect'}
          </button>
        )}
      </div>
      <div>
        <b>Shift history</b>
        {!row.history.length && <p>No completed shifts yet.</p>}
        {row.history.map((h) => (
          <div key={h.day + h.hours}>
            <p>
              {h.day} · {h.hours} · {h.delivered} delivered · {h.failed} failed · {h.pending} pending ·{' '}
              {h.operations ? duration(h.operations.seconds) + ' down' : 'No downtime data'}
            </p>
            <Outcomes r={h} />
            <ShiftFacts f={h.watch} />
            <RobotAI r={h} />
          </div>
        ))}
      </div>
    </div>
  )
}

/** The site filter, how many need somebody, and the switch that leaves only those. */
export function FleetBar({
  rows,
  now,
  lost,
  filter,
  select,
  only,
  setOnly,
}: {
  rows: Row[]
  now: number
  lost: boolean
  filter: string
  select: (site: string) => void
  only: boolean
  setOnly: (only: boolean) => void
}) {
  const sites = [...new Set(rows.map((r) => siteOf(r.name)))].sort()
  const visible = rows.filter((r) => !filter || siteOf(r.name) === filter)
  const attention = visible.filter((r) => words(r, now, lost).todo).length
  return (
    <>
      <div className="fleetBar">
        <select aria-label="Filter by site" value={filter} onChange={(e) => select(e.target.value)}>
          <option value="">All sites</option>
          {sites.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <span>
          {visible.length} {visible.length === 1 ? 'station' : 'stations'} ·{' '}
          {lost
            ? 'Status unavailable'
            : attention + ' ' + (attention === 1 ? 'needs' : 'need') + ' attention'}
        </span>
        {!!attention && (
          <button className="textlink" aria-pressed={only} onClick={() => setOnly(!only)}>
            {only ? 'Show all' : 'Needs attention only'}
          </button>
        )}
      </div>
      {lost && <p role="alert">Server unreachable. Showing last known counts. Retrying automatically.</p>}
    </>
  )
}

/** The rows in the order they are given. */
export function FleetTable({
  rows,
  now,
  lost,
  busy,
  change,
  loading,
}: {
  rows: Row[]
  now: number
  lost: boolean
  busy: boolean
  change: (name: string, active: boolean, id?: string) => void
  loading: boolean
}) {
  const local = rows.length === 1 && rows[0].role === 'local'
  return (
    <>
      {!rows.length && !lost && (
        <p>{loading ? 'Loading stations…' : 'Add your first station to see reports here.'}</p>
      )}
      {!!rows.length && (
        <div className="fleetTable">
          <div className="fleetRow fleetHead">
            {['Station', 'Status', 'Delivered', 'Failed', 'Pending', 'Downtime', ''].map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
          {rows.map((row) => {
            const old = totalsOld(row, now)
            const r = old ? null : row.live?.current
            const { status: label, todo, tone } = words(row, now, lost)
            const worst = row.active ? row.watch?.incidents[0] : undefined
            return (
              <details key={row.id ?? row.name} open={local || undefined}>
                <summary className="fleetRow">
                  <span>
                    <b>{titleOf(row.name)}</b>
                    {todo && <small data-tone={tone}>{todo}</small>}
                    {worst && (
                      <small>
                        {worst.title} · since {stationTime(worst.opened)}
                      </small>
                    )}
                    <small>
                      {siteOf(row.name)}
                      {row.received != null
                        ? ' · ' + span(Math.max(0, Math.floor(now - row.received))) + ' ago'
                        : ''}
                    </small>
                  </span>
                  <span className="fleetStatus" data-status={label}>
                    {label}
                  </span>
                  <span data-unit="Delivered">{r?.delivered.toLocaleString() ?? '—'}</span>
                  <span data-unit="Failed">{r?.failed ?? '—'}</span>
                  <span data-unit="Pending">{r?.pending ?? '—'}</span>
                  <span data-unit="Downtime">{r?.operations ? duration(r.operations.seconds) : '—'}</span>
                  <ChevronDown size={17} />
                </summary>
                <Details
                  key={String(row.active)}
                  row={row}
                  label={label}
                  old={old}
                  change={() => void change(row.name, !row.active, row.id)}
                  busy={busy}
                />
              </details>
            )
          })}
        </div>
      )}
      <small>
        Attempts this shift · A dash means no data. Open a station for site acceptance, checks and history.
      </small>
    </>
  )
}
