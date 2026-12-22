/** A company's note typed on a job and not sent yet (`CompanyJob`), kept for the tab under the account that typed it. */
export const COMPANY_NOTE_DRAFT_PREFIX = "company-answer-note:";

/** At sign-out: the words leave the tab with the account. */
export function clearCompanyNoteDrafts(): void {
  try {
    Object.keys(window.sessionStorage).filter(key => key.startsWith(COMPANY_NOTE_DRAFT_PREFIX))
      .forEach(key => window.sessionStorage.removeItem(key));
  } catch { /* storage is blocked: nothing was kept */ }
}
