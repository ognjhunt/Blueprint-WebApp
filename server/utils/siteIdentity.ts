/**
 * What the job record holds that names or reaches the site, decrypted (the site's name, its organisation, the contact
 * and submitter names, the typed address and its parts, email and phone). Read only to REMOVE it from the site's own
 * words before they leave the website: from the sentence a deployment company reads (`companyJobPage.ts`) and from the
 * task context the Pipeline reads (`websiteTaskContext.ts`). For what companies read now, also the business name the
 * private research of the site's company found (`researchedBusinessName`); never for the task context. Never logged,
 * never returned to anyone.
 */
import type { KnownSiteIdentity } from "../../client/src/lib/contactRedaction";
import { decryptFieldValue } from "./field-encryption";

/**
 * The start form's stand-ins for a name a guest site did not give (`inbound-request.ts`: first name "there", for the
 * email's "Hi there", and last name "—"). They name no one, and as names they took every "there" out of a site's words
 * (the round 2 friction audit, C2-1, 2026-11-30: "power is there too" read "power is the site too"). Left out of the
 * identity, except for the Pipeline's task context (`placeholderNames: "keep"`), whose digests are bound to its text.
 */
const NAME_PLACEHOLDERS = new Set(["there", "—"]);

/** The job record's one field for the private research of the site's company (`siteCompanyResearch.ts`). */
export const SITE_COMPANY_RESEARCH_FIELD = "site_company_research";

export async function knownSiteIdentity(record: Record<string, any>,
  options: { placeholderNames?: "keep" } = {}): Promise<KnownSiteIdentity> {
  const read = async (value: unknown): Promise<string | null> => {
    if (value === null || value === undefined || value === "") return null;
    // A stored field that cannot be decrypted is unknown, not absent: removing identity with it missing would let
    // the name through. Fail closed: the caller retries later (the Pipeline's projection) or shows nothing (a page).
    try { return String(await decryptFieldValue(value as never) ?? "").trim() || null; }
    catch { throw new Error("site_identity_unreadable"); }
  };
  const contact = record.contact ?? {}, request = record.request ?? {}, place = request.siteLocationMetadata ?? {};
  // In parallel: each field may be one key-service call, and some callers read this inside a transaction.
  const [first, last, company, email, phone, siteName, siteLocation, formatted, city, postal, researched] = await Promise.all([
    read(contact.firstName), read(contact.lastName), read(contact.company), read(contact.email), read(contact.phone),
    read(request.siteName), read(request.siteLocation), read(place.formattedAddress), read(place.city), read(place.postalCode),
    options.placeholderNames === "keep" ? null : researchedBusinessName(record, read)]);
  const plain = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
  const placeholder = (value: string | null) => value === "Untitled site" || value === "Location pending" ? null : value;
  const named = (value: string | null) => options.placeholderNames === "keep" || !value || !NAME_PLACEHOLDERS.has(value.toLowerCase())
    ? value : null;
  const [given, family] = [named(first), named(last)];
  return {
    names: [placeholder(siteName), company, given && family ? `${given} ${family}` : null, given, family,
      plain(record.siteName), named(plain(record.submitterName)), named(plain(record.contactFirstName)), named(plain(record.contactName)),
      researched],
    // The site's and the organisation's own names: their distinctive words are removed alone too, when capitalised. A site
    // name that is only the place the start form sent (it sends the place as the name) names no organisation: its words are
    // a street's and a city's, and taken alone they took "Park" out of "Park the cart" for a site on Park Ave (owner,
    // 2026-12-01: the form asks for the street address). The whole place is still removed, as an address. The Pipeline's
    // task context, whose digests are bound to its text, reads it as before (`placeholderNames: "keep"`).
    organisations: [options.placeholderNames !== "keep" && siteName && siteLocation && siteName === siteLocation ? null : placeholder(siteName),
      company, plain(record.siteName), researched],
    addresses: [placeholder(siteLocation), formatted, city, postal, plain(record.site_address)],
    contacts: [email, phone, plain(record.contactEmail), plain(record.contactPhone)],
  };
}

/**
 * The business name the private research of the site's company found on its website (owner, 2026-12-01), when it fits
 * the email's domain (`identity_name`): taken out of what companies read like the organisation's own name, so "At Acme
 * Foods we…" loses the name when the email is @acmefoods.com. Left out of the Pipeline's task context
 * (`placeholderNames: "keep"`, `taskContextSiteIdentity`), whose digests are bound to its text byte for byte. A profile
 * that cannot be read fails closed, as every other field here (`site_identity_unreadable`).
 */
async function researchedBusinessName(record: Record<string, any>, read: (value: unknown) => Promise<string | null>):
  Promise<string | null> {
  const research = record[SITE_COMPANY_RESEARCH_FIELD];
  if (!research || research.identity_name !== true || !research.profile) return null;
  const json = await read(research.profile);
  let name: unknown;
  try { name = json ? (JSON.parse(json) as { business_name?: { value?: unknown } | null })?.business_name?.value : null; }
  catch { throw new Error("site_identity_unreadable"); }
  return typeof name === "string" && name.trim() ? name.trim() : null;
}
