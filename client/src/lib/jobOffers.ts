/**
 * The deployment offers a person sees once they have described a job of a kind (`GET /api/public/job-offers?kind=`,
 * `server/utils/publicJobOffers.ts`).
 *
 * owner, 2026-12-16: a company's rate shows once a person has described a job of a kind the company takes; the public
 * company list (`/api/public/companies`) still carries no terms.
 *
 * One row per listed company with a published offer of that kind: its public slug, name, icon, the offer's robots and the
 * offer itself (kinds, limits, terms: the company's own terms, not a quote; Fullshift does not check them). Never an id
 * but the slug, never a contact detail, never a booking link, never anything of a site.
 */
import { COMPANY_SLUG, ROBOT_KINDS, type RobotKind } from "./companyProfiles";
import { sanitizePilotOfferBody, type OfferJobType, type PilotOfferBody } from "./pilotOffers";

export interface JobOfferRow {
  /** The company's public page slug (`COMPANY_SLUG`). */
  slug: string;
  name: string;
  /** Its icon on Fullshift, as the list card gives it. */
  markUrl?: string;
  /** The offer's own robot kinds, else the company's as saved (`offerRobotKinds`). */
  robots: RobotKind[];
  /** The company's first published offer (by offer number) that takes the kind. */
  offer: PilotOfferBody;
  /** How many of the company's shown past-work entries are of this kind. */
  pastWorkOfKind: number;
  /** Past work of this kind its customer confirmed; 0 until that is read. */
  pastWorkConfirmed: number;
}

export interface JobOffersResponse { companies: JobOfferRow[] }

export const jobOffersUrl = (kind: OfferJobType): string => `/api/public/job-offers?kind=${encodeURIComponent(kind)}`;

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isMarkUrl = (value: unknown): value is string => typeof value === "string" && /^\/api\/[\w/%.-]+\?v=[a-f0-9]{64}$/.test(value);

/** Only well-formed rows; a malformed one is dropped, never shown in part. */
export function sanitizeJobOfferRows(value: unknown): JobOfferRow[] {
  const list = Array.isArray(value) ? value
    : value && typeof value === "object" && Array.isArray((value as { companies?: unknown }).companies)
      ? (value as { companies: unknown[] }).companies : [];
  return list.flatMap((item): JobOfferRow[] => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const raw = item as Record<string, unknown>;
    if (typeof raw.slug !== "string" || !COMPANY_SLUG.test(raw.slug)) return [];
    if (typeof raw.name !== "string" || !raw.name.trim()) return [];
    if (!Array.isArray(raw.robots) || !raw.robots.every(kind => typeof kind === "string" && (ROBOT_KINDS as readonly string[]).includes(kind)))
      return [];
    if (!isCount(raw.pastWorkOfKind) || !isCount(raw.pastWorkConfirmed)) return [];
    const offer = sanitizePilotOfferBody(raw.offer);
    if (!offer) return [];
    return [{ slug: raw.slug, name: raw.name.trim(), ...(isMarkUrl(raw.markUrl) ? { markUrl: raw.markUrl } : {}),
      robots: [...new Set(raw.robots as RobotKind[])], offer, pastWorkOfKind: raw.pastWorkOfKind, pastWorkConfirmed: raw.pastWorkConfirmed }];
  });
}
