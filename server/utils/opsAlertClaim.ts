/**
 * The "already told" marker of an ops alert, as `withdrawalNoticeAlerts.ts` keeps its own: claimed before the send and
 * marked delivered (`delivered_at_iso`) only once Slack or the email took it, so an alert neither took goes out again.
 * The claim is a short lease: two passes in the same minute do not both send.
 */
export const OPS_ALERT_CLAIM_MS = 4 * 60 * 1000;

type Marker = Record<string, any>;

/**
 * -1 when the alert was delivered already (a marker written before leases has no `claimed_at_ms` and counts);
 * 0 when another pass claimed it moments ago; otherwise which send this is, 1 the first time.
 * `live` says whether a stored marker still speaks for this alert (false starts it afresh).
 */
export async function claimOpsAlert(db: { runTransaction: (run: (tx: any) => Promise<number>) => Promise<number> },
  ref: unknown, fields: Marker, nowMs: number, live: (marker: Marker) => boolean = () => true): Promise<number> {
  return db.runTransaction(async tx => {
    const stored: Marker | undefined = (await tx.get(ref)).data();
    const marker = stored && live(stored) ? stored : undefined;
    if (marker && (marker.delivered_at_iso || marker.claimed_at_ms === undefined)) return -1;
    if (marker && nowMs - Number(marker.claimed_at_ms) < OPS_ALERT_CLAIM_MS) return 0;
    const sends = Number(marker?.sends || 0) + 1;
    tx.set(ref, { ...fields, claimed_at_ms: nowMs, delivered_at_iso: null, sends }, { merge: true });
    return sends;
  });
}

/** The rate limiter drops a repeated key for 15 minutes, and a send that failed is no duplicate. */
export const opsAlertSendKey = (key: string, send: number) => send > 1 ? `${key}:${send}` : key;
