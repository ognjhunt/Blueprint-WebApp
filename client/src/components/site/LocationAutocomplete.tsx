/**
 * Google Places (New), using a browser Maps key or a private server credential.
 *
 * The start form asks for the site's street address (owner, 2026-12-01: "we should just be asking specifically for the
 * address"; it replaces the rule of 2026-11-20 that asked for a city or region and never a street): suggestions are
 * addresses, as Google's autocomplete gives them with no type restriction and the US bias, and Photon's houses and
 * streets as well as its places, each labelled with its house number and street; "Use my location" fills the nearest
 * street address. The address stays with the site: companies see the city and state only. A picked place reports its
 * city, state and country from the provider's own structured parts (`placeParts.ts`), never its street, postal code,
 * place id or coordinates. This field reads no country from typed text: the form does that from what `settle` finds
 * (owner, 2026-12-02 and 2026-12-09; `typedUsAddress.ts`).
 */
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { LineIcon } from "@/components/site/BenchArt";
import { getGoogleMapsApiKey } from "@/lib/client-env";
import { NEARBY_RADIUS_METERS, US_LOCATION_BIAS, rankLocations, type LocationOrigin } from "@/lib/location-preferences";
import { googlePlaceParts, photonPlaceParts, type PlaceParts, type SiteLocationParts } from "@/lib/placeParts";
import { US_STATE_NAMES } from "@/lib/pilotOffers";

interface Suggestion {
  label: string;
  /** ISO 3166-1 alpha-2, upper case, when the provider knows it. */
  countryCode: string | null;
  /** Photon's structured city and state; Google's arrive when the suggestion is picked. */
  city?: string | null;
  state?: string | null;
  placeId?: string;
  mainText?: string;
  secondaryText?: string;
  distanceMeters?: number | null;
  googlePrediction?: google.maps.places.PlacePrediction;
}

/** What the form is told when a suggestion is picked. */
export interface ChosenPlace {
  label: string;
  countryCode: string | null;
  /** The provider's structured city and state, when it gave them (`placeParts.ts`). */
  city?: string | null;
  state?: string | null;
  source?: SiteLocationParts["source"] | null;
}

/**
 * What the field holds when the form is sent (`settle`): nothing; a place the person picked (a suggestion or "Use my
 * location"); typed text with suggestions to choose from (`countries`: the suggestions' known country codes; Google's only
 * from its text, `googleCountryCode`), or typed on while it was looked up (`changed`); or typed text no provider could answer for (Google and
 * Photon both failed or found nothing). The form decides from these whether to take a typed US address (owner,
 * 2026-12-02 and 2026-12-09).
 */
export type SettledPlace = { kind: "empty" } | { kind: "picked"; place: ChosenPlace }
  | { kind: "choose"; changed?: true; countries?: string[] } | { kind: "unanswered" };

/** What the form may ask of the field (`fieldRef`). */
export interface LocationFieldHandle {
  /** Waits for a pick still being resolved, else looks the typed text up once more, and says what the field holds. */
  settle(): Promise<SettledPlace>;
  /** Focuses the field with the suggestions `settle` found open under it. */
  showSuggestions(): void;
}

/** How long a lookup waits for the keyless provider before it counts as not answering. */
const PHOTON_WAIT_MS = 4000;

/** Build one readable line from a Photon feature's address parts. */
function photonLabel(props: Record<string, unknown>): string {
  const str = (key: string) => (typeof props[key] === "string" ? (props[key] as string) : "");
  const street = [str("housenumber"), str("street")].filter(Boolean).join(" ");
  const name = [street, str("street")].includes(str("name")) ? "" : str("name");
  const parts = [name, street, str("city"), str("state"), str("country")].filter(Boolean);
  // Drop an immediate duplicate (name === city is common for a city result).
  return parts.filter((part, index) => part !== parts[index - 1]).join(", ");
}

/** Photon's layers for an address: houses and streets first, a named place, then the place a street is in (no country). */
const PHOTON_ADDRESS_LAYERS = ["house", "street", "other", "locality", "district", "city", "county", "state"] as const;

async function photonSuggestions(query: string, signal: AbortSignal, origin: LocationOrigin | null): Promise<Suggestion[]> {
  const params = new URLSearchParams({ q: query, limit: "5" });
  for (const layer of PHOTON_ADDRESS_LAYERS) params.append("layer", layer);
  if (origin) { params.set("lat", String(origin.lat)); params.set("lon", String(origin.lng)); }
  const url = `https://photon.komoot.io/api/?${params}`;
  const response = await fetch(url, { signal });
  if (!response.ok) return [];
  const data = (await response.json()) as { features?: { properties?: Record<string, unknown> }[] };
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const feature of data.features ?? []) {
    const properties = feature.properties ?? {};
    const label = photonLabel(properties);
    if (label && !seen.has(label)) {
      seen.add(label);
      const parts = photonPlaceParts(properties);
      out.push({ label, countryCode: parts.country, city: parts.city, state: parts.state });
    }
  }
  return out;
}

let googleMapsLoad: Promise<boolean> | null = null;

function googlePlaces() {
  return typeof window !== "undefined" ? window.google?.maps?.places : undefined;
}

function loadGoogleMaps(key: string): Promise<boolean> {
  if (googlePlaces()?.AutocompleteSuggestion) return Promise.resolve(true);
  // Share the loader's script with other map components using the same key.
  googleMapsLoad ??= import("@googlemaps/js-api-loader")
    .then(({ Loader }) => new Loader({ apiKey: key, version: "weekly", libraries: ["places"] }).load())
    .then(() => Boolean(googlePlaces()?.AutocompleteSuggestion))
    .catch(() => false);
  return googleMapsLoad;
}

/**
 * A Google suggestion's country, from its own text: "US" when any of its texts (its description, its secondary text)
 * ends either with "USA" or "United States", or with a US state's two-letter code in capitals, alone or with its ZIP
 * code ("Springfield, IL", "Springfield, IL 62701"). Both Google requests ask for region "us", and Google then leaves the
 * country off a place in the United States and keeps it on a place anywhere else ("Trento, TN, Italy"), so a state's
 * code at the end means a US place. Anything else is unknown (null): a state's full name ("Tbilisi, Georgia") or a code
 * in lower case is not enough. Google's predictions carry no country of their own, and the form takes a typed address
 * only beside a suggestion known to be in the United States, so unknown is never read as US.
 */
export function googleCountryCode(...texts: (string | null | undefined)[]): "US" | null {
  return texts.some((raw) => {
    const text = (raw ?? "").trim();
    if (/(?:^|[\s,])(?:usa|united states)$/i.test(text)) return true;
    const last = /(?:^|,)\s*([A-Z]{2})(?:\s+\d{5}(?:-\d{4})?)?$/.exec(text);
    return Boolean(last && US_STATE_NAMES[last[1]]);
  }) ? "US" : null;
}

async function browserSuggestions(input: string, sessionToken: google.maps.places.AutocompleteSessionToken, origin: LocationOrigin | null): Promise<Suggestion[] | null> {
  const places = googlePlaces();
  if (!places?.AutocompleteSuggestion) return null;
  const result = await within(places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input, sessionToken, region: "us",
    locationBias: origin ? { center: origin, radius: NEARBY_RADIUS_METERS } : US_LOCATION_BIAS,
    ...(origin ? { origin } : {}),
  }), 1200, null);
  return result?.suggestions.flatMap(({ placePrediction }) => placePrediction ? [{
    label: placePrediction.text.toString(),
    mainText: placePrediction.mainText?.toString(),
    secondaryText: placePrediction.secondaryText?.toString(),
    distanceMeters: placePrediction.distanceMeters,
    countryCode: googleCountryCode(placePrediction.text.toString(), placePrediction.secondaryText?.toString()),
    googlePrediction: placePrediction,
  }] : []).slice(0, 5) ?? null;
}

const NO_PARTS: PlaceParts = { city: null, state: null, country: null };

async function browserPlaceParts(prediction: google.maps.places.PlacePrediction): Promise<PlaceParts> {
  try {
    const result = await within(prediction.toPlace().fetchFields({ fields: ["addressComponents"] }), 1500, null);
    return googlePlaceParts(result?.place.addressComponents);
  } catch { return NO_PARTS; }
}

/**
 * Google's result types, the most precise first: the street address "Use my location" fills, else the nearest it has
 * (a building, the street, then the city or region it is in). Never a plus code.
 */
const GOOGLE_PLACE_TYPES = ["street_address", "premise", "subpremise", "route", "locality", "postal_town", "sublocality",
  "administrative_area_level_3", "administrative_area_level_2", "administrative_area_level_1"];

/** Resolve the clicked position once to the nearest street address, keeping structured country data. */
async function currentPlace(origin: LocationOrigin, browserKey: string | null, signal: AbortSignal): Promise<(ChosenPlace & { source: SiteLocationParts["source"] }) | null> {
  if (browserKey) {
    const place = await within((async () => {
      try {
        await loadGoogleMaps(browserKey);
        if (signal.aborted || !window.google?.maps?.importLibrary) return null;
        const { Geocoder } = await google.maps.importLibrary("geocoding") as google.maps.GeocodingLibrary;
        const response = await new Geocoder().geocode({ location: origin });
        const result = GOOGLE_PLACE_TYPES.map((type) => response.results.find((item) => item.types.includes(type))).find(Boolean);
        if (!result?.formatted_address) return null;
        const parts = googlePlaceParts(result.address_components);
        return { label: result.formatted_address, countryCode: parts.country, city: parts.city, state: parts.state, source: "google_places" as const };
      } catch { return null; }
    })(), 1500, null);
    if (place || signal.aborted) return place;
  }
  // The existing keyless provider also supports reverse lookup. A denied Maps
  // geocoding key must not turn a successful GPS result into an empty field.
  return within((async () => {
    try {
      const params = new URLSearchParams({ lat: String(origin.lat), lon: String(origin.lng), limit: "5", radius: "0.2", lang: "en" });
      const response = await fetch(`https://photon.komoot.io/reverse?${params}`, { signal, cache: "no-store" });
      if (!response.ok) return null;
      const data = await response.json() as { features?: { properties?: Record<string, unknown> }[] };
      const candidates: Record<string, unknown>[] = (data.features ?? []).map(({ properties = {} }) => ({
        ...properties,
        street: properties.street || (properties.type === "street" ? properties.name : undefined),
        city: properties.city || (properties.type === "city" ? properties.name : undefined),
      }));
      const hasText = (properties: Record<string, unknown>, key: string) => typeof properties[key] === "string" && Boolean((properties[key] as string).trim());
      const properties = candidates.find((item) => hasText(item, "housenumber") && hasText(item, "street"))
        ?? candidates.find((item) => hasText(item, "street"))
        ?? candidates.find((item) => hasText(item, "city")) ?? candidates.find((item) => hasText(item, "state"));
      if (!properties) return null;
      // A nearby bus stop or business can be the first result: fill its address parts, without that point of interest's
      // own name.
      const label = photonLabel({ ...properties, name: "" });
      const parts = photonPlaceParts(properties);
      return label ? { label, countryCode: parts.country, city: parts.city, state: parts.state, source: "photon" as const } : null;
    } catch { return null; }
  })(), 2000, null);
}

/** Bound provider latency; clear the timer when the request finishes. */
function within<T>(request: Promise<T>, milliseconds: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(fallback), milliseconds);
    request.then(resolve, () => resolve(fallback)).finally(() => window.clearTimeout(timer));
  });
}

async function googleSuggestions(
  input: string,
  sessionToken: string,
  signal: AbortSignal,
  origin: LocationOrigin | null,
): Promise<Suggestion[] | null> {
  try {
    const query = new URLSearchParams({ input, sessionToken });
    if (origin) { query.set("lat", String(origin.lat)); query.set("lng", String(origin.lng)); }
    const result = await within((async () => {
      const response = await fetch(`/api/location-autocomplete?${query}`, { signal, cache: "no-store" });
      if (!response.ok) return null;
      const data = await response.json() as { suggestions?: Omit<Suggestion, "countryCode">[] };
      return Array.isArray(data.suggestions)
        ? data.suggestions.map((suggestion) => ({ ...suggestion, countryCode: googleCountryCode(suggestion.label, suggestion.secondaryText) })).slice(0, 5)
        : null;
    })(), 1500, null);
    return result;
  } catch {
    return null;
  }
}

/** The selected place's details terminate the same Google billing session: its city, state and country only. */
async function googleDetailsParts(placeId: string, sessionToken: string): Promise<PlaceParts> {
  const controller = new AbortController();
  try {
    return await within((async () => {
      const query = new URLSearchParams({ placeId, sessionToken });
      const response = await fetch(`/api/location-autocomplete/country?${query}`, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) return NO_PARTS;
      const data = await response.json() as { countryCode?: unknown; city?: unknown; state?: unknown };
      return googlePlaceParts([
        { types: ["country"], shortText: typeof data.countryCode === "string" ? data.countryCode : null },
        { types: ["locality"], longText: typeof data.city === "string" ? data.city : null },
        { types: ["administrative_area_level_1"], longText: typeof data.state === "string" ? data.state : null },
      ]);
    })(), 1500, NO_PARTS);
  } catch {
    return NO_PARTS;
  } finally {
    controller.abort();
  }
}

// Each lookup can be billed: asked only once typing pauses, and for enough to mean something.
const LOOKUP_DELAY_MS = 300;
const LOOKUP_MIN = 3;

export function LocationAutocomplete(props: {
  id: string;
  /** The form's handle on the field (`LocationFieldHandle`). */
  fieldRef?: Ref<LocationFieldHandle>;
  name: string;
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
  defaultValue?: string;
  /** Called when a suggestion is picked, never on plain typing. */
  onSelect?: (place: ChosenPlace) => void;
  /** Reports both a picked place and its later invalidation by manual editing. */
  onSelectionChange?: (place: ChosenPlace | null) => void;
  /** Reports plain typing after invalidating any earlier picked place. */
  onInputChange?: (text: string) => void;
  /** The field is refused (its error is said under it by the form). */
  invalid?: boolean;
  /** The form's own helper and error ids, read with the field's location hint. */
  describedBy?: string;
}) {
  const [value, setValue] = useState(props.defaultValue ?? "");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const debounce = useRef<number | null>(null);
  /** The last lookup that found places: what `settle` uses when the field and the nearby place are still those. Gone once
   * a place is taken: that ends Google's session, and a result of a closed session has no city or state to give. */
  const found = useRef<{ text: string; origin: LocationOrigin | null; results: Suggestion[] } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const selectionGeneration = useRef(0);
  const sessionToken = useRef<string | null>(null);
  const browserSessionToken = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const focused = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const locationButton = useRef<HTMLButtonElement>(null);
  const allowRefresh = useRef(false);
  const nearbyOrigin = useRef<LocationOrigin | null>(null);
  const locationGeneration = useRef(0);
  const locationFillGeneration = useRef(0);
  const addressAbort = useRef<AbortController | null>(null);
  const [locationStatus, setLocationStatus] = useState<"idle" | "loading" | "resolving" | "nearby" | "denied" | "unavailable">("idle");
  const [locationFeedback, setLocationFeedback] = useState<"nearby" | "filled" | "not-found">("nearby");
  const [addressSource, setAddressSource] = useState<SiteLocationParts["source"] | null>(null);
  // The place the person picked while the field still reads its label, and a Google pick whose parts are still coming.
  const chosen = useRef<ChosenPlace | null>(null);
  const pendingChoice = useRef<Promise<ChosenPlace | null> | null>(null);
  // Until when a scroll leaves the list open: the scroll that brings the field into view as `showSuggestions` focuses it
  // (on a phone, from the button below) must not close the list it opens.
  const keepOpenUntil = useRef(0);
  /** Where the field stood on the screen, and the page's offset, when last typed in, focused or scrolled. */
  const heldAt = useRef<{ top: number; offset: number } | null>(null);
  const noteWhereFieldIs = () => heldAt.current = inputRef.current
    ? { top: inputRef.current.getBoundingClientRect().top, offset: window.scrollY } : null;
  const browserKey = getGoogleMapsApiKey();
  // Text typed before the page's script ran (the start form is in the prerendered page): the field keeps it as typed.
  // Held only in the input until now, it would be drawn over with the empty value on the next render.
  useLayoutEffect(() => {
    const input = inputRef.current;
    const typed = input?.value ?? "";
    if (typed === value) return;
    setValue(typed);
    // Still in the field (no focus event reached the script): looked up now as if just typed, or the person waits on a
    // list that never comes (CI, 2026-12-06: a page opened from a link and typed into at once). A field already left is
    // kept as typed; sending the form looks it up (`settle`).
    if (input && document.activeElement === input) {
      if (browserKey) void loadGoogleMaps(browserKey);
      focused.current = true;
      allowRefresh.current = true;
      if (typed.trim().length >= LOOKUP_MIN) debounce.current = window.setTimeout(() => void query(typed.trim()), LOOKUP_DELAY_MS);
    }
  }, []);

  // Google's script (about 337 KB over 8 requests, measured 2026-12-02) loads when the field is first focused, not on
  // every view of the form: a site that never reaches the place field never pays for it. Until it is ready the field
  // is a plain text box; a lookup waits for it briefly, then asks Photon (`lookUp`), and "Use my location" and sending
  // the form load it themselves.

  function cancelQuery() {
    if (debounce.current !== null) window.clearTimeout(debounce.current);
    debounce.current = null;
    abort.current?.abort();
  }

  /**
   * The providers' suggestions for the text: Google's, else (Google denied or unavailable) Photon's. `photonWhenEmpty`
   * also asks Photon when Google found nothing (`settle`: no provider could answer only when neither did). Null when no
   * provider answered, or the lookup was cancelled.
   */
  const lookUp = useCallback(
    async (text: string, controller: AbortController, photonWhenEmpty = false): Promise<Suggestion[] | null> => {
      let results: Suggestion[] | null = null;
      if (browserKey) {
        if (!googlePlaces()?.AutocompleteSuggestion) await within(loadGoogleMaps(browserKey), 800, false);
        if (controller.signal.aborted) return null;
        const places = googlePlaces();
        if (places?.AutocompleteSuggestion) {
          browserSessionToken.current ??= new places.AutocompleteSessionToken();
          results = await browserSuggestions(text, browserSessionToken.current, nearbyOrigin.current);
        }
      } else {
        sessionToken.current ??= crypto.randomUUID();
        results = await googleSuggestions(text, sessionToken.current, controller.signal, nearbyOrigin.current);
      }
      if (controller.signal.aborted) return null;
      // A denied or unavailable Google lookup must leave suggestions usable.
      if (results === null || (photonWhenEmpty && results.length === 0)) {
        results = await within(photonSuggestions(text, controller.signal, nearbyOrigin.current), PHOTON_WAIT_MS, null);
      }
      return controller.signal.aborted ? null : results;
    },
    [browserKey],
  );

  const query = useCallback(
    async (text: string) => {
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      const origin = nearbyOrigin.current;
      try {
        const results = await lookUp(text, controller);
        if (controller.signal.aborted) return;
        if (results === null) throw new Error("no provider answered");
        if (results.length) found.current = { text, origin, results };
        if (!controller.signal.aborted) {
          setSuggestions(rankLocations(text, results, Boolean(nearbyOrigin.current)));
          setOpen(focused.current && results.length > 0);
          setActive(-1);
        }
      } catch {
        // A geocoder that is slow, blocked, or down must not break the field.
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setOpen(false);
        }
      }
    },
    [lookUp],
  );

  async function settle(): Promise<SettledPlace> {
    const read = () => (inputRef.current?.value ?? value).trim();
    const text = read();
    if (!text) return { kind: "empty" };
    const pending = pendingChoice.current;
    if (pending) {
      const place = await pending;
      if (place && place.label.trim() === read()) return { kind: "picked", place };
    }
    if (chosen.current && chosen.current.label.trim() === read()) return { kind: "picked", place: chosen.current };
    // Typed and not picked: looked up once more, so a restored draft's text is checked too, unless the last lookup was for
    // this very text and nearby place and found something.
    cancelQuery();
    const controller = new AbortController();
    const origin = nearbyOrigin.current;
    const last = found.current;
    const results = last && last.text === text && last.origin === origin
      ? last.results : await lookUp(text, controller, true).catch(() => null);
    // Typed on while it looked: what the field holds is not settled, so nothing is sent; the list follows the new text.
    if (read() !== text) return { kind: "choose", changed: true };
    if (results?.length) {
      found.current = { text, origin, results };
      allowRefresh.current = false;
      setSuggestions(rankLocations(text, results, Boolean(nearbyOrigin.current)));
      setActive(-1);
      // Closed until the form asks for them (`showSuggestions`): a typed US address the form takes needs no list.
      setOpen(false);
      // The known codes only: a suggestion whose country is unknown is never counted as in the United States.
      const countries = results.flatMap((result) => result.countryCode ? [result.countryCode] : []);
      return { kind: "choose", ...(countries.length ? { countries } : {}) };
    }
    setSuggestions([]);
    setOpen(false);
    return { kind: "unanswered" };
  }

  function showSuggestions() {
    keepOpenUntil.current = Date.now() + 800;
    focused.current = true;
    inputRef.current?.focus();
    setOpen(true);
  }

  useImperativeHandle(props.fieldRef, () => ({ settle, showSuggestions }));

  function refreshSuggestions() {
    cancelQuery();
    setSuggestions([]);
    setOpen(false);
    setActive(-1);
    const text = inputRef.current?.value.trim() ?? "";
    if (document.activeElement === locationButton.current) {
      allowRefresh.current = true;
      inputRef.current?.focus();
    }
    if (text.length >= LOOKUP_MIN && focused.current && allowRefresh.current) void query(text);
  }

  function useMyLocation() {
    if (!navigator.geolocation) { setLocationStatus("unavailable"); return; }
    const generation = ++locationGeneration.current;
    const fillGeneration = locationFillGeneration.current;
    addressAbort.current?.abort();
    cancelQuery();
    setSuggestions([]);
    setOpen(false);
    setActive(-1);
    // Clicking after a scroll is a fresh request even if the input kept focus.
    allowRefresh.current = true;
    inputRef.current?.focus();
    setLocationStatus("loading");
    // Ask only after this click. Use the precise position only for this reverse
    // lookup; keep a rounded search preference in memory, never in a draft.
    try {
      navigator.geolocation.getCurrentPosition(async (position) => {
        if (generation !== locationGeneration.current) return;
        const { latitude, longitude } = position.coords;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
          setLocationStatus("unavailable"); return;
        }
        nearbyOrigin.current = { lat: Math.round(latitude * 1000) / 1000, lng: Math.round(longitude * 1000) / 1000 };
        if (fillGeneration === locationFillGeneration.current) {
          setLocationStatus("resolving");
          const controller = new AbortController();
          addressAbort.current = controller;
          const place = await currentPlace({ lat: latitude, lng: longitude }, browserKey, controller.signal);
          controller.abort();
          if (generation !== locationGeneration.current) return;
          if (fillGeneration === locationFillGeneration.current && place) {
            selectionGeneration.current += 1;
            cancelQuery();
            allowRefresh.current = false;
            sessionToken.current = null;
            browserSessionToken.current = null;
            found.current = null;
            setValue(place.label);
            setSuggestions([]);
            setOpen(false);
            setActive(-1);
            setLocationFeedback("filled");
            setAddressSource(place.source);
            setLocationStatus("nearby");
            const filled: ChosenPlace = { label: place.label, countryCode: place.countryCode, city: place.city, state: place.state, source: place.source };
            chosen.current = filled;
            pendingChoice.current = null;
            props.onSelect?.(filled);
            props.onSelectionChange?.(filled);
            return;
          }
          setLocationFeedback(fillGeneration === locationFillGeneration.current ? "not-found" : "nearby");
        } else setLocationFeedback("nearby");
        setLocationStatus("nearby");
        // A click can scroll the page before the asynchronous GPS callback.
        // Resume after that scroll, but respect a later Escape or selection.
        if (fillGeneration === locationFillGeneration.current) allowRefresh.current = true;
        refreshSuggestions();
      }, (error) => {
        if (generation === locationGeneration.current) setLocationStatus(error.code === 1 ? "denied" : "unavailable");
      }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 });
    } catch { setLocationStatus("unavailable"); }
  }

  function clearMyLocation() {
    locationGeneration.current += 1;
    addressAbort.current?.abort();
    nearbyOrigin.current = null;
    setLocationFeedback("nearby");
    allowRefresh.current = true;
    setLocationStatus("idle");
    refreshSuggestions();
  }

  function onChange(text: string) {
    chosen.current = null;
    pendingChoice.current = null;
    locationFillGeneration.current += 1;
    setAddressSource(null);
    setLocationFeedback("nearby");
    selectionGeneration.current += 1;
    cancelQuery();
    focused.current = true;
    allowRefresh.current = true;
    noteWhereFieldIs();
    setSuggestions([]);
    setOpen(false);
    setActive(-1);
    setValue(text);
    props.onSelectionChange?.(null);
    props.onInputChange?.(text);
    if (text.trim().length < LOOKUP_MIN) {
      setSuggestions([]);
      setOpen(false);
      return;
    }
    debounce.current = window.setTimeout(() => void query(text.trim()), LOOKUP_DELAY_MS);
  }

  async function choose(suggestion: Suggestion) {
    locationFillGeneration.current += 1;
    setAddressSource(null);
    setLocationFeedback("nearby");
    const generation = ++selectionGeneration.current;
    allowRefresh.current = false;
    cancelQuery();
    const pickedSession = sessionToken.current;
    sessionToken.current = null;
    browserSessionToken.current = null;
    found.current = null;
    setValue(suggestion.label);
    setSuggestions([]);
    setOpen(false);
    setActive(-1);
    let place: ChosenPlace = { label: suggestion.label, countryCode: suggestion.countryCode,
      city: suggestion.city ?? null, state: suggestion.state ?? null,
      source: suggestion.placeId || suggestion.googlePrediction ? "google_places" : "photon" };
    chosen.current = null;
    pendingChoice.current = null;
    if (suggestion.googlePrediction || (suggestion.placeId && pickedSession)) {
      // The visible location has already changed. Clear the prior inferred
      // country and parts while structured details are pending, including on failure.
      props.onSelectionChange?.({ label: suggestion.label, countryCode: null });
      const details = (async (): Promise<ChosenPlace | null> => {
        const parts = suggestion.googlePrediction
          ? await browserPlaceParts(suggestion.googlePrediction)
          : await googleDetailsParts(suggestion.placeId!, pickedSession!);
        return selectionGeneration.current === generation
          ? { label: suggestion.label, countryCode: parts.country, city: parts.city, state: parts.state, source: "google_places" } : null;
      })();
      pendingChoice.current = details;
      const resolved = await details;
      if (pendingChoice.current === details) pendingChoice.current = null;
      if (!resolved) return;
      place = resolved;
    }
    chosen.current = place;
    props.onSelect?.(place);
    props.onSelectionChange?.(place);
  }

  useEffect(() => {
    return () => {
      selectionGeneration.current += 1;
      locationGeneration.current += 1;
      addressAbort.current?.abort();
      cancelQuery();
    };
  }, []);

  // The list is absolutely positioned, so it does not scroll with the page:
  // leaving it open while the operator scrolls parks it over whichever field —
  // often the submit button — scrolled beneath it. Closing on any scroll costs
  // one refocus and keeps the form readable; the text stays in the input.
  // Not a scroll of the person's: when content above loads in, the browser moves the page to hold what is on screen where
  // it is. The offset changes and the field does not move (`heldAt`), so the list stays with it.
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      // Scrolling the options must not dismiss them, nor the scroll that brought the field into view to show them.
      if (event.target instanceof Element && document.getElementById(`${props.id}-options`)?.contains(event.target)) return;
      const was = heldAt.current, now = noteWhereFieldIs();
      if (was && now && now.offset !== was.offset && Math.abs(now.top - was.top) < 2) return;
      if (Date.now() < keepOpenUntil.current) return;
      cancelQuery();
      allowRefresh.current = false;
      setOpen(false);
    };
    window.addEventListener("scroll", close, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", close, { capture: true });
  }, [open, props.id]);

  // Because any scroll closes the list, a list that opened below what the screen shows (a long description above the
  // field, a phone's keyboard over the page) closed as it was scrolled to (stress test 2026-12-03). It is brought into
  // view as it opens, as the field's own scroll, never so far that the field itself leaves the screen.
  useLayoutEffect(() => {
    if (!open || suggestions.length === 0) return;
    // Moved without a scroll since the last keystroke (at the top of a page nothing is held in place): noted again.
    if (heldAt.current?.offset === window.scrollY) noteWhereFieldIs();
    const list = document.getElementById(`${props.id}-options`);
    const field = inputRef.current;
    if (!list || !field) return;
    const view = window.visualViewport;
    const top = view?.offsetTop ?? 0;
    const below = list.getBoundingClientRect().bottom - (top + (view?.height ?? window.innerHeight));
    if (below <= 0) return;
    const by = Math.ceil(Math.min(below + 8, field.getBoundingClientRect().top - top - 8));
    if (by <= 0) return;
    keepOpenUntil.current = Date.now() + 800;
    window.scrollBy({ top: by, behavior: "instant" });
    noteWhereFieldIs();
  }, [open, suggestions, props.id]);

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      locationFillGeneration.current += 1;
      cancelQuery();
      allowRefresh.current = false;
      setOpen(false);
      return;
    }
    if (!open || suggestions.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((current) => (current + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => (current - 1 + suggestions.length) % suggestions.length);
    } else if (event.key === "Enter") {
      // Enter picks the highlighted suggestion, or the first one when none is
      // highlighted: "type, press Enter, done". Falling through to the form's
      // submit here was how the open list ended up covering the button being
      // submitted to.
      event.preventDefault();
      void choose(suggestions[active >= 0 ? active : 0]);
    }
  }

  return (
    <div style={{ position: "relative" }}>
      <input
        ref={inputRef}
        id={props.id}
        name={props.name}
        type="text"
        required={props.required}
        maxLength={props.maxLength}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-describedby={[`${props.id}-location-hint`, props.describedBy].filter(Boolean).join(" ")}
        aria-invalid={props.invalid || undefined}
        aria-controls={open ? `${props.id}-options` : undefined}
        aria-activedescendant={open && active >= 0 ? `${props.id}-option-${active}` : undefined}
        placeholder={props.placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => {
          focused.current = false;
          allowRefresh.current = false;
          cancelQuery();
          setOpen(false);
        }}
        onFocus={() => {
          if (browserKey) void loadGoogleMaps(browserKey);
          focused.current = true;
          allowRefresh.current = true;
          noteWhereFieldIs();
          if (suggestions.length > 0) setOpen(true);
        }}
        style={{ width: "100%" }}
      />
      {open && suggestions.length > 0 && (
        <div style={{ position: "absolute", zIndex: 20, top: "100%", left: 0, right: 0 }}>
          <ul
            id={`${props.id}-options`}
            role="listbox"
            aria-label="Location suggestions"
            style={{
              margin: "4px 0 0",
              padding: 0,
              listStyle: "none",
              background: "var(--ms-surface, var(--site-sheet))",
              border: "1px solid var(--ms-border, var(--site-control))",
              borderRadius: "8px",
              boxShadow: "0 6px 20px rgba(0,0,0,0.08)",
              maxHeight: "240px",
              overflowY: "auto",
            }}
          >
            {suggestions.map((suggestion, index) => (
              <li
                key={suggestion.label}
                id={`${props.id}-option-${index}`}
                role="option"
                aria-selected={index === active}
                // Keep focus until a click/tap; a touch scroll must not pick.
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => void choose(suggestion)}
                onMouseEnter={() => setActive(index)}
                style={{
                  padding: "10px 12px",
                  cursor: "pointer",
                  background: index === active ? "var(--ms-hover, var(--site-panel))" : "transparent",
                }}
              >
                {suggestion.mainText ? (
                  <>
                    <span style={{ display: "block", fontWeight: 500 }}>{suggestion.mainText}</span>
                    <span style={{ display: "block", fontSize: "0.85em", color: "var(--ms-muted, var(--site-muted))", marginTop: "3px" }}>
                      {suggestion.secondaryText}
                    </span>
                  </>
                ) : suggestion.label}
              </li>
            ))}
          </ul>
          {suggestions.some((suggestion) => suggestion.placeId || suggestion.googlePrediction) && (
            <div style={{ padding: "8px 12px", background: "var(--ms-surface, var(--site-sheet))", textAlign: "right", borderRadius: "0 0 8px 8px" }}>
              <img src="https://maps.gstatic.com/mapfiles/api-3/images/powered-by-google-on-white3.png" alt="Powered by Google" width={120} height={14} />
            </div>
          )}
        </div>
      )}
      {/* "Use my location" and what it says. The start form sets the button on its field's label row (S2-8,
          `.location-actions` in described-job.css); the line under the box then holds only what it says. */}
      <div className="location-actions" style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "6px 12px", fontSize: "0.85em" }}>
        <button ref={locationButton} type="button" className="ms-text-link location-use" disabled={locationStatus === "loading" || locationStatus === "resolving"}
          data-idle={locationStatus === "nearby" || locationStatus === "loading" || locationStatus === "resolving" ? undefined : ""}
          onPointerDown={(event) => event.preventDefault()}
          onClick={locationStatus === "nearby" ? clearMyLocation : useMyLocation}
          style={{ background: "none", border: 0, padding: "4px 0", cursor: locationStatus === "loading" || locationStatus === "resolving" ? "wait" : "pointer", font: "inherit" }}>
          {locationStatus === "nearby" ? "Clear location preference" : locationStatus === "loading" ? "Finding your location…" : locationStatus === "resolving" ? "Finding your address…" : <><LineIcon name="location" />Use my location</>}
        </button>
        <span id={`${props.id}-location-hint`} role="status" aria-label="Location preference" style={{ color: "var(--ms-muted, var(--site-muted))" }}>
          {locationStatus === "nearby" ? locationFeedback === "filled" ? "Filled in your address. Check it before continuing." :
            locationFeedback === "not-found" ? "Couldn’t fill your address. Type it; nearby matches come first." : "Nearby matches first. You can still choose any address." :
            locationStatus === "loading" || locationStatus === "resolving" ? "You can keep typing while we look it up." :
            locationStatus === "denied" ? "Location permission is off. You can still type your address." :
            locationStatus === "unavailable" ? "Couldn’t find your location. You can still type your address." :
            ""}
        </span>
        {addressSource === "google_places" && <img src="https://maps.gstatic.com/mapfiles/api-3/images/powered-by-google-on-white3.png" alt="Powered by Google" width={120} height={14} />}
        {addressSource === "photon" && <a href="https://www.openstreetmap.org/copyright" style={{ color: "var(--ms-muted, var(--site-muted))", fontSize: "0.85em" }}>© OpenStreetMap</a>}
      </div>
    </div>
  );
}
