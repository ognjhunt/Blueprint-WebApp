/**
 * A typed US address, read only when no address provider could answer for it (owner, 2026-12-02): it ends with a 5-digit
 * ZIP code in a state, and any state typed beside it is that same state; a city only where a full address
 * puts it, after a street part, so a site's own name is never read as its city.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { typedUsAddress, zipState } from "@/lib/typedUsAddress";

describe("a typed address read as one in the United States", () => {
  it.each([
    ["12 Testfield Road, Austin, TX 78701", { city: "Austin", state: "Texas" }],
    ["12 Testfield Road, Austin TX 78701", { city: "Austin", state: "Texas" }],
    ["12 Testfield Road, Austin, Texas 78701, USA", { city: "Austin", state: "Texas" }],
    ["12 Testfield Road, Austin, tx 78701, United States", { city: "Austin", state: "Texas" }],
    ["12 Testfield Road, Austin, TX 78701 USA", { city: "Austin", state: "Texas" }],
    ["4 Dock St, Charleston, West Virginia 25301", { city: "Charleston", state: "West Virginia" }],
    ["9 Rock Rd, Little Rock, Arkansas 72201", { city: "Little Rock", state: "Arkansas" }],
    ["350 5th Ave, New York, NY 10118", { city: "New York", state: "New York" }],
    ["1600 Pennsylvania Ave NW, Washington, DC 20500", { city: "Washington", state: "District of Columbia" }],
    ["5 Elm St, St. Louis, MO 63101", { city: "St. Louis", state: "Missouri" }],
    ["Austin, TX 78701", { state: "Texas" }],
    ["Seattle, Washington 98101", { state: "Washington" }],
    ["12 Main St 78701", { state: "Texas" }],
    ["78701", { state: "Texas" }],
    ["12 Main St, 10001", { state: "New York" }],
    // A street's own direction, or a street named for a state, is not a state: the ZIP code gives it.
    ["123 Peachtree St NE 30303", { state: "Georgia" }],
    ["1600 Pennsylvania 20500", { state: "District of Columbia" }],
  ])("%j", (typed, place) => {
    expect(typedUsAddress(typed)).toEqual({ source: "typed", ...place, country: "US" });
  });

  it.each([
    "12 Testfield Road", "Austin", "Washington", "USA", "Perth, WA, Australia", "Via Roma 1, 20121 Milano MI",
    "Hauptstrasse 5, 10115 Berlin", "10 Rue de Rivoli, 75001 Paris", "Toronto, ON M5V 2T6", "Perth WA 6000", "austin tx",
    "12 Oak Ct", "Acme Co", "123 Peachtree St NE", "1600 Pennsylvania", "12 West Virginia", "500 OH", "Austin, Texass", "",
    "   ", ",,,", "12 Main St, 00901",
    // A state alone also names places outside the United States: a ZIP code is needed.
    "Austin, TX", "Austin, Texas", "Ohio", "Tbilisi, Georgia", "Perth, WA", "Milano MI", "12 Testfield Road, Austin, TX",
    // A ZIP code in another state than the one typed.
    "12 Main St, Austin, TX 98101", "Milano MI 20121",
  ])("%j is not read", (typed) => {
    expect(typedUsAddress(typed)).toBeNull();
  });

  // The city a company is shown comes only from where a full address puts it: never the site's own name or a street.
  it.each([
    ["Acme Foods, TX 78701", { state: "Texas" }],
    ["12 Main St, Acme Foods, TX 78701", { state: "Texas" }],
    ["12 Main St, Suite 400, TX 78701", { state: "Texas" }],
    ["12 Main St, Oak Street, TX 78701", { state: "Texas" }],
    ["12 Main St, Smith & Sons, TX 78701", { state: "Texas" }],
    ["Acme Foods, 12 Main Street, Austin, TX 78701", { city: "Austin", state: "Texas" }],
  ])("%j reads no name or street as its city", (typed, place) => {
    expect(typedUsAddress(typed)).toEqual({ source: "typed", ...place, country: "US" });
  });

  it("refuses anything but a string of a typed address's length", () => {
    for (const value of [null, undefined, 12, {}, ["Austin, TX"], `${"a".repeat(300)}, TX`]) expect(typedUsAddress(value)).toBeNull();
  });
});

describe("the state of a ZIP code", () => {
  it.each([
    ["78701", "TX"], ["73301", "TX"], ["73102", "OK"], ["10001", "NY"], ["00501", "NY"], ["02108", "MA"], ["05501", "MA"],
    ["05401", "VT"], ["20500", "DC"], ["20166", "VA"], ["21201", "MD"], ["30301", "GA"], ["39901", "GA"], ["33101", "FL"],
    ["60601", "IL"], ["79901", "TX"], ["88501", "TX"], ["89101", "NV"], ["90001", "CA"], ["96801", "HI"], ["98101", "WA"],
    ["99501", "AK"], ["78701-1234", "TX"],
  ])("%s is in %s", (zip, state) => {
    expect(zipState(zip)).toBe(state);
  });

  it.each(["00901", "09001", "34001", "96201", "96910", "7870", "787011", "abcde"])("%s gives no state", (zip) => {
    expect(zipState(zip)).toBeNull();
  });
});

// Owner, 2026-12-09: with suggestions showing, a typed address is taken without a pick only when a state is typed beside
// its ZIP code (`stateWithZip`). A typed address that names another country is never read as a US one, on either path.
describe("a typed address with its state beside the ZIP code", () => {
  it("reads one with a state that agrees with its ZIP code", () => {
    expect(typedUsAddress("12 Testfield Road, Austin, TX 78701", { stateWithZip: true }))
      .toEqual({ source: "typed", city: "Austin", state: "Texas", country: "US" });
    expect(typedUsAddress("Atlanta, Georgia 30303", { stateWithZip: true })).toEqual({ source: "typed", state: "Georgia", country: "US" });
  });

  it("needs the state with the option, and reads a ZIP code alone as today without it", () => {
    expect(typedUsAddress("12 Main St 78701", { stateWithZip: true })).toBeNull();
    expect(typedUsAddress("12 Main St 78701")).toEqual({ source: "typed", state: "Texas", country: "US" });
  });

  it("refuses a state that disagrees with its ZIP code, as today", () => {
    expect(typedUsAddress("12 Main St, Austin, TX 98101", { stateWithZip: true })).toBeNull();
    expect(typedUsAddress("12 Main St, Austin, TX 98101")).toBeNull();
  });

  it.each(["Paris, France 75001", "Berlin, Germany 10115", "Madrid, Spain 28013", "10 Rue de Rivoli, Paris 75001, France",
    "Berlin Germany 10115"])("%j names another country and is never read", (typed) => {
    expect(typedUsAddress(typed)).toBeNull();
    expect(typedUsAddress(typed, { stateWithZip: true })).toBeNull();
  });

  it("keeps Georgia a US state", () => {
    expect(typedUsAddress("Atlanta, Georgia 30303")).toEqual({ source: "typed", state: "Georgia", country: "US" });
    expect(typedUsAddress("12 Peachtree St, Atlanta, Georgia 30303")).toEqual({ source: "typed", city: "Atlanta", state: "Georgia", country: "US" });
  });
});

// Coordinator's ruling, 2026-12-09: a US state beside its ZIP code, agreeing with it, settles a typed address as a US one,
// and the words before the ZIP code are not tested for country names. A country after the ZIP code still refuses; with
// no state beside the ZIP code the country check stands.
describe("a US state beside the ZIP code settles a typed address", () => {
  it.each([
    ["Albuquerque, New Mexico 87102", "New Mexico"], ["Newark, New Jersey 07102", "New Jersey"], ["Mexico, MO 65265", "Missouri"],
    ["Lebanon, PA 17042", "Pennsylvania"], ["Jamaica, NY 11435", "New York"], ["Peru, IN 46970", "Indiana"],
    ["Cuba, NY 14727", "New York"], ["Poland, OH 44514", "Ohio"], ["Denmark, WI 54208", "Wisconsin"],
    ["Jordan, MN 55352", "Minnesota"], ["Mexico MO 65265", "Missouri"], ["Lebanon PA 17042", "Pennsylvania"],
  ])("%j reads as a US place in %s, with and without the option", (typed, state) => {
    expect(typedUsAddress(typed)).toMatchObject({ source: "typed", state, country: "US" });
    expect(typedUsAddress(typed, { stateWithZip: true })).toMatchObject({ source: "typed", state, country: "US" });
  });

  it("reads a city a country is named for in a full address", () => {
    expect(typedUsAddress("90-01 Sutphin Blvd, Jamaica, NY 11435", { stateWithZip: true }))
      .toEqual({ source: "typed", city: "Jamaica", state: "New York", country: "US" });
    expect(typedUsAddress("100 Gold Ave SW, Albuquerque, New Mexico 87102"))
      .toEqual({ source: "typed", city: "Albuquerque", state: "New Mexico", country: "US" });
  });

  it.each(["123 Main St, San Diego, CA 92101, Mexico", "123 Main St, San Diego, CA 92101 Mexico", "Paris, France 75001",
    "Berlin, Germany 10115", "Madrid, Spain 28013", "Lima, Peru 15001", "Jamaica 11435"])("%j is never read", (typed) => {
    expect(typedUsAddress(typed)).toBeNull();
    expect(typedUsAddress(typed, { stateWithZip: true })).toBeNull();
  });

  it("keeps a United States after the ZIP code", () => {
    expect(typedUsAddress("Mexico, MO 65265, USA")).toMatchObject({ state: "Missouri", country: "US" });
    expect(typedUsAddress("Albuquerque, New Mexico 87102, United States", { stateWithZip: true })).toMatchObject({ state: "New Mexico" });
  });
});

// Fix round 1 (2026-12-09): a country's name of several words before the ZIP code, and the names people type that the
// region list misses, refuse a typed address with no state beside its ZIP code.
describe("a named country in any form", () => {
  it.each(["San José, Costa Rica 10101", "Seoul, South Korea 04524", "Riyadh, Saudi Arabia 12345", "San Salvador, El Salvador 01101",
    "Auckland New Zealand 10101", "Ankara, Turkey 06100", "Seoul, Korea 04524", "London, UK 10101", "London, UK 12345", "Berlin, Deutschland 10115",
    "Rome, Italia 10101"])("%j is never read", (typed) => {
    expect(typedUsAddress(typed)).toBeNull();
    expect(typedUsAddress(typed, { stateWithZip: true })).toBeNull();
  });

  it.each([["Albuquerque, New Mexico 87102", "New Mexico"], ["Newark, New Jersey 07102", "New Jersey"],
    ["Lebanon, PA 17042", "Pennsylvania"]])("%j still reads", (typed, state) => {
    expect(typedUsAddress(typed)).toMatchObject({ state, country: "US" });
    expect(typedUsAddress(typed, { stateWithZip: true })).toMatchObject({ state, country: "US" });
  });

  // What the reader still takes, pinned so it is visible: a state beside a ZIP code that agrees settles an address. With
  // suggestions showing, the form takes it only beside a suggestion known to be in the United States.
  it.each([["Piazza Duomo 1, Trento, TN 38122", "Tennessee"], ["Paris, France, TX 75001", "Texas"]])(
    "%j reads as a US place in the reader itself", (typed, state) => {
      expect(typedUsAddress(typed, { stateWithZip: true })).toMatchObject({ state, country: "US" });
    });
});

// Fix round 2 (2026-12-09): names of places whose postcodes are never five digits are not on the fixed list, so US towns
// that share them read again.
describe("US towns that share a name with a place abroad", () => {
  it.each([["New Britain 06051", "Connecticut"], ["12 Main St, Holland 49423", "Michigan"], ["East Palestine 44413", "Ohio"]])(
    "%j reads as a US place in %s", (typed, state) => {
      expect(typedUsAddress(typed)).toMatchObject({ source: "typed", state, country: "US" });
    });
});

// Perf, 2026-12-12: the list of other countries' names is built the first time an address reaches the country check (a
// ZIP code with no state beside it), not when the module loads: asking for every region's name took about 73 ms of a
// throttled phone's main thread on each page load. It is built once, with the same names and the same fallback.
describe("the list of other countries' names", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("is not built when the module loads, and is built once by the first address that needs it", async () => {
    vi.resetModules();
    const of = vi.spyOn(Intl.DisplayNames.prototype, "of");
    const fresh = await import("@/lib/typedUsAddress");
    expect(of).not.toHaveBeenCalled();
    // A state beside the ZIP code, or no ZIP code at the end, never reaches the country check.
    expect(fresh.typedUsAddress("12 Testfield Road, Austin, TX 78701")).toEqual({ source: "typed", city: "Austin", state: "Texas", country: "US" });
    expect(fresh.typedUsAddress("Paris 75001, France")).toBeNull();
    expect(of).not.toHaveBeenCalled();
    // A ZIP code with no state beside it does: every two-letter code but US is asked for, once.
    expect(fresh.typedUsAddress("Paris, France 75001")).toBeNull();
    expect(of).toHaveBeenCalledTimes(26 * 26 - 1);
    expect(fresh.typedUsAddress("12 Main St, Austin 78701")).toEqual({ source: "typed", city: "Austin", state: "Texas", country: "US" });
    expect(fresh.typedUsAddress("Berlin, Germany 10115")).toBeNull();
    expect(of).toHaveBeenCalledTimes(26 * 26 - 1);
  });

  it("keeps the typed names where Intl.DisplayNames does not work, as before", async () => {
    vi.resetModules();
    vi.spyOn(Intl.DisplayNames.prototype, "of").mockImplementation(() => { throw new RangeError("no region names"); });
    const fresh = await import("@/lib/typedUsAddress");
    expect(fresh.typedUsAddress("London, UK 10101")).toBeNull();
    expect(fresh.typedUsAddress("Rome, Italia 10101")).toBeNull();
    expect(fresh.typedUsAddress("12 Main St, Austin 78701")).toEqual({ source: "typed", city: "Austin", state: "Texas", country: "US" });
  });
});

// A comma or a full stop between the state and its ZIP code, as forms and spreadsheets write them.
describe("a state and a ZIP code written apart", () => {
  it.each([
    ["12 Testfield Road, Austin, TX, 78701", "Austin", "Texas"],
    ["12 Testfield Road, Austin, Texas, 78701", "Austin", "Texas"],
    ["12 Testfield Road, Austin, TX. 78701", "Austin", "Texas"],
    ["12 Testfield Road, Austin TX, 78701", "Austin", "Texas"],
    ["12 Testfield Road, Austin, TX 78701 US", "Austin", "Texas"],
    ["12 Testfield Road, Austin, TX, 78701, USA", "Austin", "Texas"],
    ["1 Test Ave NW, Washington, D.C. 20500", "Washington", "District of Columbia"],
    ["1 Test Ave NW, Washington, D.C., 20500", "Washington", "District of Columbia"],
    ["12 Testfield Road, Seattle, Washington, 98101", "Seattle", "Washington"],
  ])("reads %j", (typed, city, state) => {
    expect(typedUsAddress(typed, { stateWithZip: true })).toEqual({ source: "typed", city, state, country: "US" });
    expect(typedUsAddress(typed)).toEqual({ source: "typed", city, state, country: "US" });
  });

  it.each(["12 Testfield Road, Austin, OH, 78701", "12 Testfield Road, Austin, Ohio, 78701", "Via Roma 1, Milano, MI, 20121",
    "Perth, WA", "12 Main St 78701", "12 Main St, 78701", "Paris, France, 75001", "Tbilisi, Georgia", "12 Oak Ct. 78701"])(
    "still needs a state that agrees: %j", typed => expect(typedUsAddress(typed, { stateWithZip: true })).toBeNull());

  it.each(["12 Testfield Road, Austin, OH, 78701", "12 Testfield Road, Austin, Ohio, 78701", "Via Roma 1, Milano, MI, 20121"])(
    "refuses a state that disagrees with its ZIP code, with or without the option: %j", typed => expect(typedUsAddress(typed)).toBeNull());

  // A city named for a state is the city: the ZIP code alone says the state, as before.
  it.each([["12 Testfield Road, Delaware, 43015", "Ohio"], ["1 Test Ave NW, Washington, 20500", "District of Columbia"]])(
    "keeps reading %j by its ZIP code", (typed, state) => expect(typedUsAddress(typed)).toMatchObject({ state }));
});
