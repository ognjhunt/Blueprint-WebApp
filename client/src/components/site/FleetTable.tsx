import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
type Report = {
  day: string
  hours: string
  delivered: number
  failed: number
  pending: number
  causes: Record<string, number>
  operations: { seconds: number; fault: number; intervention: number } | null
  checks: Record<string, boolean> | null
  checked: string | null
}
type Cell = { name: string; active: boolean; added: number }
export type Row = Omit<Cell, 'added'> & {
  pairing?: boolean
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
  if (r.received == null) return 'Awaiting report'
  if (now - r.received >= 180) return 'Offline'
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
        {row.active && confirm ? (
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
          <p key={h.day + h.hours}>
            {h.day} · {h.hours} · {h.delivered} delivered · {h.failed} failed ·{' '}
            {h.delivered + h.failed > 0 &&
              ((h.delivered / (h.delivered + h.failed)) * 100).toFixed(1) + '% success · '}
            {h.operations ? duration(h.operations.seconds) + ' down' : 'No downtime data'}
          </p>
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
  change: (name: string, active: boolean) => void
  filter: string
  select: (site: string) => void
  loading: boolean
}) {
  const sites = [...new Set(rows.map((r) => siteOf(r.name)))]
  const visible = rows.filter((r) => !filter || siteOf(r.name) === filter)
  const attention = visible.filter((r) =>
    ['Fault', 'Check calibration', 'Offline'].includes(status(r, now, lost)),
  ).length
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
      </div>
      {lost && <p role="alert">Server unreachable. Showing last known counts. Retrying automatically.</p>}

      {!visible.length && !lost && (
        <p>{loading ? 'Loading stations…' : 'Add your first station to see reports here.'}</p>
      )}
      {!!visible.length && (
        <div className="fleetTable">
          <div className="fleetRow fleetHead">
            {['Station', 'Status', 'Delivered', 'Failed', 'Success', 'Downtime', ''].map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
          {visible.map((row) => {
            const r = row.live?.current
            const label = status(row, now, lost)
            const total = r ? r.delivered + r.failed : 0
            return (
              <details key={row.name}>
                <summary className="fleetRow">
                  <span>
                    <b>{titleOf(row.name)}</b>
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
                  <span data-unit="Success">
                    {r && total ? ((100 * r.delivered) / total).toFixed(1) + '%' : '—'}
                  </span>
                  <span data-unit="Downtime">{r?.operations ? duration(r.operations.seconds) : '—'}</span>
                  <ChevronDown size={17} />
                </summary>
                <Details
                  key={String(row.active)}
                  row={row}
                  label={label}
                  change={() => void change(row.name, !row.active)}
                  busy={busy}
                />
              </details>
            )
          })}
        </div>
      )}
      <small>
        Current shift · Success excludes pending attempts. A dash means no data. Select a station for checks
        and history.
      </small>
    </>
  )
}
