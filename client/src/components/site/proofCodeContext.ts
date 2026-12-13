/**
 * Whether the site's job page can take the 6-digit code from the job's link email (`ProofCode.tsx`), apart from the code's
 * form: the page provides it on every load, and the form (`ProofRefusal`) is downloaded only once a press is refused.
 */
import { createContext } from "react";

export type SiteProofCode = { token: string; offered: boolean; onProven: () => void;
  /** Where the code goes, in full: only on the page the job was posted from (the site typed it there). */
  to?: string | null;
  /** The job's first email was held back by the daily limits: no code went yet. */
  held?: boolean };
export const SiteProofCodeContext = createContext<SiteProofCode | null>(null);
