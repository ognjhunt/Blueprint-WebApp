import { useLayoutEffect, useRef, useState } from "react";
import { fetchRetryingCsrf } from "@/lib/csrfFetch";
import type { MatchDetails } from "@/lib/matchDetails";
import type { Criterion } from "@/lib/taskUpdates";

export type SavedAnswers = { details: MatchDetails; criterion?: Criterion; state?: string; city: string | null };
export type EstimateReceipt = { token: string; headers: Record<string, string>; initial: string };
type Status = "idle" | "saving" | "saved" | "failed" | "invalid" | "expired";

// Each message is a complete, allow-listed snapshot. The server records the
// highest sequence on the lease, so a late request cannot undo newer edits.
// Keep tokens and answers in memory only. Nothing is posted before signup.
export function useEstimateSave(receipt: EstimateReceipt | null, answers: SavedAnswers) {
  const snapshot = JSON.stringify(answers);
  const [status, set] = useState<Status>("idle");
  const changed = useRef<(next: string) => void>();
  const flush = useRef<() => void>();
  useLayoutEffect(() => {
    if (!receipt) return;
    if (!receipt.token) {
      set("expired");
      return;
    }
    let last = receipt.initial;
    let sequence = 0;
    let timer: number | undefined;
    let pending = false,
      mounted = true,
      expired = false;
    function report(id: number, state: Status) {
      if (!mounted || id !== sequence) return;
      if (state === "failed") pending = true;
      if (state === "expired") expired = true;
      set(state);
    }
    const send = () => {
      window.clearTimeout(timer);
      if (!pending || expired) return;
      pending = false;
      const id = ++sequence;
      if (mounted) set("saving");
      void fetchRetryingCsrf("/api/task-updates/estimate", {
        method: "POST",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        keepalive: true,
        headers: receipt.headers,
        body: JSON.stringify({ token: receipt.token, sequence: id, ...JSON.parse(last) }),
      })
        .then(async (response) => {
          if (response.status === 409) return report(id, "expired");
          if (response.status === 400) return report(id, "invalid");
          report(id, response.ok && (await response.json()).ok === true ? "saved" : "failed");
        })
        .catch(() => report(id, "failed"));
    };
    changed.current = (next) => {
      if (next === last || expired) return;
      last = next;
      ++sequence; // Ignore old responses even during the debounce window.
      pending = true;
      set("saving");
      window.clearTimeout(timer);
      timer = window.setTimeout(send, 300);
    };
    flush.current = send;
    const hidden = () => {
      if (document.hidden) send();
    };
    window.addEventListener("online", send);
    window.addEventListener("pagehide", send);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      mounted = false;
      window.removeEventListener("pagehide", send);
      window.removeEventListener("online", send);
      document.removeEventListener("visibilitychange", hidden);
      changed.current = flush.current = undefined;
      send();
    };
  }, [receipt]);
  useLayoutEffect(() => {
    changed.current?.(snapshot);
  }, [snapshot, receipt]);
  return { status, flush: () => flush.current?.() };
}
