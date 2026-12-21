/**
 * A site address typed, not picked, read as one in the United States (owner, 2026-12-02: "typed address when the search
 * fails"). Used when no address provider could answer for the text (`SettledPlace` "unanswered": Google and Photon
 * both failed or found nothing), so a site whose address the search does not know can still post, and, since 2026-12-09,
 * with suggestions showing when a state is typed beside the ZIP code (`stateWithZip`, below). It overrides the rule of
 * 2026-12-01 that the country comes only from a picked address, for these cases only: any other typed address with
 * suggestions to choose from is still chosen from the list.
 *
 * The text is taken as a US address only when it ends with a 5-digit ZIP code in one of the 50 states or DC, optionally
 * after the state's two-letter code or its name and optionally followed by the country ("..., Austin, TX 78701",
 * "... 78701", "..., Ohio 43215, USA"). The ZIP code's first three digits give the state (`zipState`); a state typed beside
 * it must be that same state. A state alone is not enough: "Tbilisi, Georgia", "Perth, WA" and "Milano MI" name places
 * outside the United States, and jobs are listed only from sites inside it, so a typed address without a ZIP code that
 * agrees is not read, and the form keeps asking the site to choose its address from the list or add its ZIP code.
 *
 * Companies see the city and state only (`companyPlaceOf`), so what this reads is shaped to keep a site's name and street
 * out of them: the state and country always come from a closed list; a city is read only from the place a city takes in
 * a full address, after a street part ("12 Testfield Road, Austin, TX"), and only when it reads as a city's name (letters
 * only, a few words, no street or business word). "Austin, TX" alone gives the state and no city: there, the first part
 * could as well be the site's own name. A postcode written before its city, as much of Europe writes one ("20121
 * Milano"), is not read as a US address.
 *
 * Owner, 2026-12-09: a typed address is also taken with suggestions showing, without a pick, when a state is typed beside
 * its ZIP code and agrees with it (`stateWithZip`): there a ZIP code alone is not enough. A typed address that names a
 * country other than the United States, as a whole comma-separated part or as the last words before the ZIP code
 * ("Paris, France 75001", where 75001 is a ZIP code in Texas), is never read as a US address when no state is typed beside
 * the ZIP code, with or without the option: jobs are listed only from sites inside the United States. A state beside the
 * ZIP code that agrees with it settles the address as a US one ("Mexico, MO 65265"); a country after the ZIP code always
 * refuses it.
 */
import { US_STATE_NAMES } from "./pilotOffers";
import type { SiteLocationParts } from "./placeParts";

/** The parts a typed US address gives: always the state's name and the country, a city when one reads as one. */
export type TypedUsPlace = SiteLocationParts & { source: "typed"; state: string; country: "US" };

/**
 * The state of a ZIP code's first three digits, as the USPS assigns them to the 50 states and DC. Territories, military
 * mail and prefixes in no state's range give none.
 */
const ZIP3_RANGES: readonly (readonly [number, number, string])[] = [
  [5, 5, "NY"], [10, 27, "MA"], [28, 29, "RI"], [30, 38, "NH"], [39, 49, "ME"], [50, 54, "VT"], [55, 55, "MA"],
  [56, 59, "VT"], [60, 69, "CT"], [70, 89, "NJ"], [100, 149, "NY"], [150, 196, "PA"], [197, 199, "DE"], [200, 200, "DC"],
  [201, 201, "VA"], [202, 205, "DC"], [206, 219, "MD"], [220, 246, "VA"], [247, 268, "WV"], [270, 289, "NC"],
  [290, 299, "SC"], [300, 319, "GA"], [320, 339, "FL"], [341, 349, "FL"], [350, 369, "AL"], [370, 385, "TN"],
  [386, 397, "MS"], [398, 399, "GA"], [400, 427, "KY"], [430, 459, "OH"], [460, 479, "IN"], [480, 499, "MI"],
  [500, 528, "IA"], [530, 549, "WI"], [550, 567, "MN"], [570, 577, "SD"], [580, 588, "ND"], [590, 599, "MT"],
  [600, 629, "IL"], [630, 658, "MO"], [660, 679, "KS"], [680, 693, "NE"], [700, 714, "LA"], [716, 729, "AR"],
  [730, 732, "OK"], [733, 733, "TX"], [734, 749, "OK"], [750, 799, "TX"], [800, 816, "CO"], [820, 831, "WY"],
  [832, 838, "ID"], [840, 847, "UT"], [850, 865, "AZ"], [870, 884, "NM"], [885, 885, "TX"], [889, 898, "NV"],
  [900, 961, "CA"], [967, 968, "HI"], [970, 979, "OR"], [980, 994, "WA"], [995, 999, "AK"],
];

/** The two-letter code of the state a ZIP code is in, from its first three digits; null when none is known. */
export function zipState(zip: string): string | null {
  if (!/^\d{5}(?:-\d{4})?$/.test(zip)) return null;
  const prefix = Number(zip.slice(0, 3));
  return ZIP3_RANGES.find(([from, to]) => prefix >= from && prefix <= to)?.[2] ?? null;
}

/** State names in lower case, the longest first, so "West Virginia" is never read as "Virginia". */
const STATE_NAMES: readonly (readonly [string, string])[] = Object.entries(US_STATE_NAMES)
  .map(([code, name]) => [name.toLowerCase(), code] as const).sort((a, b) => b[0].length - a[0].length);

/** A part that is the country alone, and the country written after the rest of the last part. */
const COUNTRY_PART = /^(?:u\.?\s?s\.?(?:\s?a\.?)?|united states(?: of america)?)$/i;
const COUNTRY_AFTER = /\s+(?:u\.?s\.?a\.?|u\.s\.|united states(?: of america)?)$/i;
const ZIP_AT_END = /^(?:(.*?)\s+)?(\d{5}(?:-\d{4})?)$/;
const CODE_AT_END = /^(?:(.*?)\s+)?([A-Za-z]{2})$/;

/** A street's last word: a city's name does not end with one. */
const STREET_LAST = new Set(["street", "st", "avenue", "ave", "av", "road", "rd", "boulevard", "blvd", "drive", "dr", "lane",
  "ln", "way", "court", "ct", "place", "pl", "parkway", "pkwy", "highway", "hwy", "terrace", "ter", "circle", "cir", "trail",
  "trl", "plaza", "square", "sq", "loop", "alley", "pike", "expressway", "freeway", "route", "rte", "ne", "nw", "se", "sw"]);
/** Words that name a unit, a building or a business: a part holding one is not read as a city. */
const NOT_A_CITY_WORDS = new Set(["suite", "ste", "unit", "apt", "apartment", "building", "bldg", "floor", "room", "dock",
  "inc", "llc", "ltd", "corp", "co", "company", "group", "bakery", "restaurant", "cafe", "café", "kitchen", "shop", "store",
  "warehouse", "factory", "depot", "facility", "lab", "labs", "laboratory", "hotel", "hospital", "clinic", "logistics",
  "foods", "industries", "manufacturing", "distribution", "office", "campus"]);

/** A part that reads as a city's name: letters only, one to four words, no street or business word. */
function cityName(part: string | undefined): string | null {
  const text = (part ?? "").trim();
  if (!text || text.length > 40 || !/^\p{L}[\p{L}\s.'’-]*$/u.test(text)) return null;
  const words = text.toLowerCase().replace(/\./g, "").split(/[\s-]+/).filter(Boolean);
  if (!words.length || words.length > 4 || STREET_LAST.has(words[words.length - 1])) return null;
  return words.some((word) => NOT_A_CITY_WORDS.has(word)) ? null : text;
}

/**
 * How the last part ends: a state's name or code and an optional ZIP code, or a ZIP code alone, with what comes before it
 * in the same part (`lead`, as "Austin" in "Austin TX 78701"). A code after only a space, with no ZIP code after it,
 * counts only in capitals ("Austin TX"), so "Oak Ct" and "Acme Co" are not read as states; a code right after a street's
 * last word is the street's ("Peachtree St NE"); and a state's name or code right after a house number alone is the
 * street's name ("1600 Pennsylvania"), never a state.
 */
function readEnd(part: string): { lead: string; state: string | null; zip: string | null } | null {
  const zipped = ZIP_AT_END.exec(part);
  const zip = zipped ? zipped[2] : null;
  const rest = zipped ? (zipped[1] ?? "").trim() : part;
  const lower = rest.toLowerCase();
  const street = (lead: string) => /^\d+[a-z]?$/i.test(lead);
  const named = STATE_NAMES.find(([name]) => lower === name || lower.endsWith(` ${name}`));
  if (named) {
    const lead = rest.slice(0, rest.length - named[0].length).trim();
    if (!street(lead)) return { lead, state: named[1], zip };
    return zip ? { lead: rest, state: null, zip } : null;
  }
  const coded = CODE_AT_END.exec(rest);
  const leadWords = (coded?.[1] ?? "").toLowerCase().replace(/\./g, "").split(/\s+/);
  const afterStreet = STREET_LAST.has(leadWords[leadWords.length - 1]) || street(coded?.[1] ?? "");
  if (coded && US_STATE_NAMES[coded[2].toUpperCase()] && !afterStreet
    && (!coded[1] || zip || coded[2] === coded[2].toUpperCase())) {
    return { lead: (coded[1] ?? "").trim(), state: coded[2].toUpperCase(), zip };
  }
  return zip ? { lead: rest, state: null, zip } : null;
}

/**
 * Names people type for a country that the region list misses or words otherwise; none is a US state's name. Names of
 * places whose postcodes are never five digits, which are also US towns ("Holland", "New Britain", "East Palestine"),
 * are left off.
 */
const TYPED_COUNTRY_NAMES = ["UK", "U.K.", "Great Britain", "Deutschland", "The Netherlands", "Korea", "Czech Republic", "Turkey",
  "Burma", "Myanmar", "Hong Kong", "Ivory Coast", "Italia", "España", "Espana", "Brasil", "Swaziland", "UAE", "México"];

/**
 * The English names of the countries other than the United States, in lower case, from the ISO region codes
 * (`Intl.DisplayNames`), less every name that is also a US state's ("Georgia"), and the names people type
 * (`TYPED_COUNTRY_NAMES`). A runtime without a working `Intl.DisplayNames` gives the typed names only.
 *
 * Built the first time a typed address needs it (a ZIP code with no state beside it) and kept from then on, not when
 * the module loads: asking `Intl.DisplayNames` for every two-letter code took about 73 ms of a 4x-throttled phone's main
 * thread on each page load that imports this module, and most addresses never need the list.
 */
let otherCountryNamesBuilt: ReadonlySet<string> | null = null;
function otherCountryNames(): ReadonlySet<string> {
  if (otherCountryNamesBuilt) return otherCountryNamesBuilt;
  const names = new Set<string>();
  try {
    const regions = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (const first of letters) for (const second of letters) {
      const code = first + second;
      if (code === "US") continue;
      const name = regions.of(code);
      if (name && name !== code) names.add(name.toLowerCase());
    }
  } catch {
    names.clear();
  }
  for (const state of Object.values(US_STATE_NAMES)) names.delete(state.toLowerCase());
  for (const name of TYPED_COUNTRY_NAMES) names.add(name.toLowerCase());
  otherCountryNamesBuilt = names;
  return names;
}

/** The country as a bare "US" after the ZIP code. In capitals only: "us" is a word. */
const US_AFTER_ZIP = /(\d{5}(?:-\d{4})?)\s+US\.?$/;
/** Full stops in a state written before its ZIP code or at the end of its part ("D.C. 20500", "TX. 78701"). */
const DOTTED_STATE = /\b(?:(D)\.\s?(C)|([A-Z]{2}))\.?(?=(?:\s+\d{5}(?:-\d{4})?)?$)/;
const undotted = (part: string) => part.replace(DOTTED_STATE, (_match, d: string | undefined, c: string, code: string) => d ? d + c : code);

/**
 * A ZIP code alone in the last part, with its state written in the part before ("Austin, TX, 78701"), joined to it, so
 * the two are read as one and must agree. A state's name that disagrees is joined only after a city, so a city named for
 * a state ("12 Main St, Delaware, 43015") is left to its ZIP code.
 */
function joinStateAndZip(parts: string[]): string[] {
  const last = parts[parts.length - 1] ?? "";
  if (parts.length < 2 || !/^\d{5}(?:-\d{4})?$/.test(last)) return parts;
  const before = undotted(parts[parts.length - 2]);
  const end = readEnd(before);
  if (!end?.state || end.zip) return parts;
  const named = !/\b[A-Z]{2}$/.test(before);
  if (named && end.state !== zipState(last) && !cityName(end.lead || parts[parts.length - 3])) return parts;
  return [...parts.slice(0, -2), `${before} ${last}`];
}

/**
 * The typed text as a US address (`TypedUsPlace`, source "typed"), or null when it does not end the way one does.
 * "Washington" alone gives nothing: it names the state and the capital alike.
 */
export function typedUsAddress(typed: unknown, options?: { stateWithZip?: boolean }): TypedUsPlace | null {
  if (typeof typed !== "string" || typed.length > 300) return null;
  const written = typed.split(",").map((part) => part.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (written.length > 1 && COUNTRY_PART.test(written[written.length - 1])) written.pop();
  if (written.length) {
    written[written.length - 1] = written[written.length - 1].replace(COUNTRY_AFTER, "").replace(US_AFTER_ZIP, "$1").trim();
  }
  const parts = joinStateAndZip(written);
  const last = undotted(parts[parts.length - 1] ?? "").replace(/\bD\.\s?C\.?$/i, "DC").replace(/\.+$/, "").trim();
  if (!last || COUNTRY_PART.test(last)) return null;
  // A postcode before its city, after the first part ("Via Roma 1, 20121 Milano MI"): not how a US address is written.
  if (parts.slice(1).some((part) => /^\d{4,5}\s+\p{L}/u.test(part))) return null;
  const end = readEnd(last);
  // A ZIP code in a state, and any state typed beside it the same one: a state's name or code alone also names places
  // outside the United States.
  if (!end?.zip || (options?.stateWithZip && !end.state)) return null;
  const code = zipState(end.zip);
  if (!code || (end.state && end.state !== code)) return null;
  // With no state beside the ZIP code, a part that is another country's name ("Paris 75001, France"), or any run of the
  // last words before the ZIP code ("Paris, France 75001", "San José, Costa Rica 10101"), refuses it. A state that agrees
  // with the ZIP code settles the address as a US one, so a city named for a country reads ("Mexico, MO 65265",
  // "Albuquerque, New Mexico 87102"). A country after the ZIP code ("..., CA 92101, Mexico") leaves no ZIP code at the
  // end, so it is never read.
  if (!end.state) {
    const words = (ZIP_AT_END.exec(last)?.[1] ?? "").trim().split(" ").filter(Boolean);
    const runs = words.map((_, from) => words.slice(from).join(" "));
    const countries = otherCountryNames();
    if ([...parts, ...runs].some((text) => countries.has(text.toLowerCase()))) return null;
  }
  const state = US_STATE_NAMES[code];
  if (!state) return null;
  // The city, only where a full address puts it, after a street part: in the last part ("12 Main St, Austin TX 78701") or
  // as the part before it ("12 Main St, Austin, TX").
  const city = parts.length >= 2 && end.lead ? cityName(end.lead)
    : parts.length >= 3 && !end.lead ? cityName(parts[parts.length - 2]) : null;
  return { source: "typed", ...(city ? { city } : {}), state, country: "US" };
}
