/**
 * The United States state of a job whose place was typed, not picked from a suggestion. Only the state is read here
 * from free text, never a city: typed text can hold a site's name or street, and a company must never be shown those.
 * The state is taken only when the typed place ends with a state's name or its two-letter code as a whole
 * comma-separated part, optionally followed by a country part ("Austin, Texas", "Austin, TX", "Austin, TX, USA",
 * "Texas"). A closed list; nothing else matches.
 *
 * One other reading of typed text exists (owner, 2026-12-02): a US address the start form sent as typed because no
 * address provider could answer for it (`siteLocationMetadata.source` "typed"). The server reads that text itself with
 * the form's own rule (`typedPlaceMetadata`, `client/src/lib/typedUsAddress.ts`) and keeps its state and country, never a
 * city: the site's own page may show what it typed, but no company or model provider reads a city out of typed text.
 */
import type { PlaceLocationMetadata } from "../types/inbound-request";
import { typedUsAddress } from "../../client/src/lib/typedUsAddress";

/**
 * The stored place for a US address typed when no provider could answer for it (source "typed"): only what the server
 * itself reads from the typed place (`typedUsAddress`): the state and the country, never a city, whatever else the
 * browser sent. Text that does not read as a US address gives no place. Any other source
 * is unchanged.
 */
export function typedPlaceMetadata(metadata: PlaceLocationMetadata | null, typedPlace: string): PlaceLocationMetadata | null {
  if (metadata?.source !== "typed") return metadata;
  const read = typedUsAddress(typedPlace);
  // No city from typed text: a name can stand where a city does ("Warehouse B, Acme Robotics, CA 94103"), and every approved
  // company would read it on the job before any introduction. The state and the country only.
  return read ? { source: "typed", placeId: null, formattedAddress: null, lat: null, lng: null, city: null,
    state: read.state, country: read.country, postalCode: null } : null;
}

/**
 * The stored city as a company, a model provider or the match run may read it: none for a typed place (source "typed"),
 * whatever is stored, since typed jobs stored before the start route dropped the city can still hold a name there. Any
 * other source gives the stored value as it is (encrypted or not). Writes nothing.
 */
export function storedCityOf<T>(metadata: { source?: unknown; city?: T | null } | null | undefined): T | null {
  if (!metadata || metadata.source === "typed") return null;
  return metadata.city ?? null;
}

export const US_STATES: Readonly<Record<string, string>> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

const STATE_BY_NAME = new Map<string, string>([
  ...Object.values(US_STATES).map((name) => [name.toLowerCase(), name] as [string, string]),
  ["washington dc", "District of Columbia"], ["washington d.c.", "District of Columbia"],
  ["d.c.", "District of Columbia"],
]);
const COUNTRY_PARTS = new Set(["us", "u.s.", "usa", "u.s.a.", "united states", "united states of america"]);

/**
 * The state the typed place ends with, or null. "Washington" alone gives nothing: it names the state and the capital
 * alike, and the two are different states. After another part ("Seattle, Washington") it is the state.
 */
export function usStateFromTypedPlace(typed: unknown): string | null {
  if (typeof typed !== "string" || typed.length > 300) return null;
  const parts = typed.split(",").map((part) => part.trim().replace(/\s+/g, " ")).filter(Boolean);
  if (parts.length > 1 && COUNTRY_PARTS.has(parts[parts.length - 1].toLowerCase())) parts.pop();
  const last = parts[parts.length - 1];
  if (!last) return null;
  const state = /^[A-Za-z]{2}$/.test(last) ? US_STATES[last.toUpperCase()] ?? null : STATE_BY_NAME.get(last.toLowerCase()) ?? null;
  if (state === "Washington" && parts.length === 1 && !/^WA$/i.test(last)) return null;
  return state;
}

/**
 * The stored place for a job in the United States that arrived with no structured state: the state the typed place
 * ends with (`usStateFromTypedPlace`), and nothing else from the text. A job is in the United States when its structured
 * country says so, or, with no structured country, when the site chose the United States. Anything else is unchanged.
 */
export function withTypedUsState(metadata: PlaceLocationMetadata | null, typedPlace: string,
  captureRegion: unknown): PlaceLocationMetadata | null {
  const country = typeof metadata?.country === "string" ? metadata.country.trim().toUpperCase() : "";
  const inUnitedStates = country ? country === "US" : captureRegion === "us";
  if (!inUnitedStates || metadata?.state) return metadata;
  const state = usStateFromTypedPlace(typedPlace);
  if (!state) return metadata;
  return { ...(metadata ?? { source: "typed_state" }), state };
}
