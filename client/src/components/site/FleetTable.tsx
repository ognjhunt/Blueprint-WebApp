import { cameraHeld, type CameraView } from '@/lib/fleetCamera'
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
}
type Cell = { name: string; active: boolean; added: number }
export type Row = Omit<Cell, 'added'> & {
  id?: string
  role?: 'technician' | 'viewer' | 'local'
  pairing?: boolean
  camera?: CameraView
  live: { state: string; current: Report | null } | null
  received: number | null
  history: Report[]
}
export const siteOf = (name: string) => (name.includes(' / ') ? name.split(' / ')[0] : 'Main site')
const titleOf = (name: string) => name.split(' / ').at(-1)!
const duration = (s: number) =>
  s < 60 ? s + 's' : Math.floor(s / 60) + 'm' + (s % 60 ? ' ' + (s % 60) + 's' : '')
function status(r: Row, now: number, lost: boolean) {
  if (r.pairing) return 'Waiting for code'
  if (!r.active) return 'Disconnected'
  if (lost) return 'Unknown'
  if (r.camera && now * 1000 - r.camera.at >= 180000) return 'Check camera feed'
  if (cameraHeld(r.camera)) return 'Review hold'
  if (r.camera?.stage === 'pending') return 'Awaiting checks'
  if (r.received == null) return 'Awaiting report'
  if (r.role === 'local' && now - r.received >= 90) return 'Saved report'
  if (now - r.received >= 180) return 'Offline'
  if (r.role === 'local' && r.live?.state === 'unknown') return 'Unknown'
  return (
    (
      {
        running: 'Running',
        fault: 'Fault',
        idle: 'Idle',
        calibration: 'Check calibration',
        unknown: 'Reporting',
      } as Record<string, string>
    )[r.live?.state ?? ''] ?? 'Unknown'
  )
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
function attentionFor(row: Row, now: number, lost: boolean) {
  const label = status(row, now, lost)
  const r = row.live?.current,
    c = r?.coverage
  if (!row.active || lost) return ''
  if (label === 'Check camera feed') return 'Check connection'
  if (cameraHeld(row.camera) || label === 'Awaiting checks') return 'Camera review'
  if (label === 'Offline') return 'Check connection'
  if (label === 'Fault') return 'Check controller'
  if (label === 'Check calibration') return 'Check alignment'
  if (c?.missing || c?.unexpected || c?.unresolved) return 'Review orders'
  if (r?.pending) return 'Review attempts'
  if (r?.checks && Object.values(r.checks).some((ok) => !ok)) return 'Review setup'
  return ''
}
function Details({
  row,
  label,
  change,
  busy,
}: {
  row: Row
  label: string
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
            <RobotAI r={h} />
          </div>
        ))}
      </div>
    </div>
  )
}

export function FleetTable({
  rows,
  now,
  lost,
  busy,
  change,
  filter,
  select,
  loading,
}: {
  rows: Row[]
  now: number
  lost: boolean
  busy: boolean
  change: (name: string, active: boolean, id?: string) => void
  filter: string
  select: (site: string) => void
  loading: boolean
}) {
  const sites = [...new Set(rows.map((r) => siteOf(r.name)))]
  const local = rows.length === 1 && rows[0].role === 'local'
  const visible = rows.filter((r) => !filter || siteOf(r.name) === filter)
  const attention = visible.filter((r) => attentionFor(r, now, lost)).length
  const [onlyIssues, setOnlyIssues] = useState(false)
  const shown = onlyIssues && attention ? visible.filter((r) => attentionFor(r, now, lost)) : visible
  return (
    <>
      {!local && (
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
            <button className="textlink" aria-pressed={onlyIssues} onClick={() => setOnlyIssues((v) => !v)}>
              {onlyIssues ? 'Show all' : 'Needs attention only'}
            </button>
          )}
        </div>
      )}
      {lost && !local && (
        <p role="alert">Server unreachable. Showing last known counts. Retrying automatically.</p>
      )}

      {!visible.length && !lost && (
        <p>{loading ? 'Loading stations…' : 'Add your first station to see reports here.'}</p>
      )}
      {!!visible.length && (
        <div className="fleetTable">
          <div className="fleetRow fleetHead">
            {['Station', 'Status', 'Delivered', 'Failed', 'Pending', 'Downtime', ''].map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
          {shown.map((row) => {
            const r = row.live?.current
            const label = status(row, now, lost)
            const action = attentionFor(row, now, lost)
            return (
              <details key={row.id ?? row.name} open={local || undefined}>
                <summary className="fleetRow">
                  <span>
                    <b>{titleOf(row.name)}</b>
                    {action && <small>{action}</small>}
                    <small>
                      {siteOf(row.name)}
                      {row.received != null
                        ? ' · ' + duration(Math.max(0, Math.floor(now - row.received))) + ' ago'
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
