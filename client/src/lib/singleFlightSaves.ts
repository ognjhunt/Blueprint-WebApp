/**
 * One save in flight per job, the latest answer winning (stress test, 2026-12-08: the business screen's four rows saved at
 * once, queued on the one job document, and the tail was refused after 15 seconds). A tap queues its save under its
 * question; a newer tap on the same question replaces the one still waiting; the saves then run one after another, in the
 * order the questions were first tapped. The save already running is never cut short, and a save that throws does not stop
 * the ones behind it (each save handles its own errors).
 */
export interface SingleFlightSaves {
  /** Queue `run` for `key`, replacing a waiting save of the same key; starts the line when idle. Resolves when the line is empty. */
  push(key: string, run: () => Promise<void>): Promise<void>;
  /** Whether a save is running or waiting. */
  busy(): boolean;
}

export function singleFlightSaves(): SingleFlightSaves {
  const waiting = new Map<string, () => Promise<void>>();
  let line: Promise<void> | null = null;
  async function drain() {
    while (waiting.size) {
      const [key, run] = waiting.entries().next().value as [string, () => Promise<void>];
      waiting.delete(key);
      try { await run(); } catch { /* each save reports its own failure */ }
    }
  }
  return {
    push(key, run) {
      // A replaced save goes to the back of the line with its newer answer: its own question's latest tap is the newest.
      waiting.delete(key);
      waiting.set(key, run);
      if (!line) line = drain().finally(() => { line = null; });
      return line;
    },
    busy: () => line !== null,
  };
}
