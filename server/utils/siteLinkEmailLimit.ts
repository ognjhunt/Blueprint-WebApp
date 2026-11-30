/**
 * The emails one press on a job's page sends to an address (stress test B-3, I-3 and I-4, owner-approved 2026-11-30):
 * "Your jobs", "Email me a new link" and "Send the filming link". Together they reach one address at most three times an
 * hour, counted across every job and all three kinds, so one stranger's job cannot keep emailing a real address.
 *
 * The password-reset pattern (`routes/password-reset.ts`): express-rate-limit's store, shared in Redis when it is
 * configured (`createRateLimitRedisStore`, failing open like every rate limit here) and in the process otherwise, keyed
 * by a hash of the address, never the address. The address is known only once the job is read, so each route takes its
 * slot here at the point it would queue or send, and gives it back when no email went (the job's link for this hour was
 * queued already, or the send failed): what is counted is emails, not presses. Each route answers exactly the same
 * whether its email was sent, held back here, or not owed at all, so a press tells nobody anything about an address.
 *
 * Not the intake's daily caps (`betaAbuseCaps.ts`): a site whose first email those held back can always get its link
 * this way. Each route keeps its own limit per job (one new link an hour, one "Your jobs" each twenty minutes, 25
 * filming links).
 */
import { createHash } from "node:crypto";
import { MemoryStore, type Options, type Store } from "express-rate-limit";
import { mailboxSubject } from "./betaAbuseCaps";
import { createRateLimitRedisStore } from "./rate-limit-redis";

export const SITE_LINK_EMAILS_PER_HOUR = 3;
const WINDOW_MS = 60 * 60 * 1000;

let store: Store | null = null;
function emailStore(): Store {
  if (!store) {
    store = createRateLimitRedisStore("rl:site-link-email:") ?? new MemoryStore();
    void store.init?.({ windowMs: WINDOW_MS } as Options);
  }
  return store;
}

/** One mailbox's key: a hash of the address as one inbox receives it (`mailboxSubject`), never the address. */
const keyOf = (address: string) => createHash("sha256").update(`blueprint.site-link-email.v1\n${mailboxSubject(address)}`).digest("hex");

/**
 * Take one of this address's emails for the hour. Null when three have gone to it in this hour: send nothing, and answer
 * as if sent. Otherwise a function that gives the slot back, for a press that ends up sending nothing.
 */
export async function takeSiteLinkEmail(address: string): Promise<(() => Promise<void>) | null> {
  const key = keyOf(address);
  const { totalHits } = await emailStore().increment(key);
  if (totalHits > SITE_LINK_EMAILS_PER_HOUR) return null;
  return async () => { await emailStore().decrement(key); };
}

export function resetSiteLinkEmailLimitForTests(): void {
  store?.shutdown?.();
  store = null;
}
