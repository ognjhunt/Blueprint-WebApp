// @vitest-environment node
import { describe, expect, it } from "vitest";
import { typedPlaceMetadata, usStateFromTypedPlace, withTypedUsState } from "../utils/typedPlaceState";

describe("the state a typed United States place ends with", () => {
  it.each([
    ["Austin, Texas", "Texas"], ["Austin, TX", "Texas"], ["Austin, TX, USA", "Texas"], ["Austin, tx, U.S.A.", "Texas"],
    ["Texas", "Texas"], ["Austin,Texas,United States", "Texas"], ["  Austin ,  new   york  ", "New York"],
    ["Acme Foods, Texas", "Texas"], ["Seattle, Washington", "Washington"], ["Seattle, WA", "Washington"],
    ["Washington, DC", "District of Columbia"], ["Washington, D.C.", "District of Columbia"],
    ["District of Columbia", "District of Columbia"], ["Gary, IN", "Indiana"], ["Portland, OR, US", "Oregon"],
    ["Georgia", "Georgia"],
  ])("%j gives %j", (typed, state) => {
    expect(usStateFromTypedPlace(typed)).toBe(state);
  });

  it.each([
    "123 Main St", "Austin", "Austin TX", "Austin, TX 78701", "123 Main St, Austin, TX 78701", "Texas Roadhouse",
    "Kansas City", "INDIANAPOLIS", "Portland Oregon", "OREGON TRAIL", "Joining, Indianapolis", "Ordway", "Inland Empire",
    "Washington", "USA", "Texas, Mexico", "Perth, WA, Australia", "", "   ", ",,,", "Austin, Texass", "Austin, T X",
  ])("%j gives nothing", (typed) => {
    expect(usStateFromTypedPlace(typed)).toBeNull();
  });

  it("refuses anything but a string of a typed place's length", () => {
    for (const value of [null, undefined, 12, {}, ["Texas"], `${"a".repeat(300)}, Texas`]) expect(usStateFromTypedPlace(value)).toBeNull();
  });
});

describe("the stored place for a typed United States place", () => {
  it("adds the state alone for a job in the United States with no structured state", () => {
    expect(withTypedUsState(null, "Acme Foods, 12 Main St, Austin, Texas", "us")).toEqual({ source: "typed_state", state: "Texas" });
    expect(withTypedUsState({ source: "photon", country: "US" }, "Austin, TX", null))
      .toEqual({ source: "photon", country: "US", state: "Texas" });
  });

  it("keeps a structured state, and never reads text for a job outside the United States", () => {
    const picked = { source: "google_places", city: "Austin", state: "Texas", country: "US" };
    expect(withTypedUsState(picked, "Portland, OR", "us")).toBe(picked);
    expect(withTypedUsState(null, "Georgia", "non_us")).toBeNull();
    expect(withTypedUsState(null, "Georgia", null)).toBeNull();
    expect(withTypedUsState({ source: "photon", country: "GE" }, "Georgia", "us")).toEqual({ source: "photon", country: "GE" });
    expect(withTypedUsState(null, "123 Main St", "us")).toBeNull();
  });
});

// Owner, 2026-12-02: a US address typed when no provider could answer for it (source "typed"). The server keeps only what
// it reads from the typed text itself (`typedUsAddress`), never what the browser sent with it.
describe("the stored place for a US address typed when no provider answered", () => {
  it("is what the server reads from the typed text, whatever the browser sent: the state and no city", () => {
    expect(typedPlaceMetadata({ source: "typed", city: "Acme Foods", state: "Ohio", country: "US" }, "12 Testfield Road, Austin, TX 78701"))
      .toEqual({ source: "typed", placeId: null, formattedAddress: null, lat: null, lng: null, city: null, state: "Texas",
        country: "US", postalCode: null });
    // Typed text can put a name where a city stands: a typed address never gives a city.
    expect(typedPlaceMetadata({ source: "typed" }, "Warehouse B, Acme Robotics, CA 94103")).toMatchObject({ city: null, state: "California", country: "US" });
    expect(typedPlaceMetadata({ source: "typed" }, "12 Main St, Maria Lopez, TX 78701")).toMatchObject({ city: null, state: "Texas", country: "US" });
    expect(typedPlaceMetadata({ source: "typed", city: "Acme Foods" }, "Acme Foods, TX 78701")).toMatchObject({ city: null, state: "Texas" });
    expect(typedPlaceMetadata({ source: "typed", state: "Texas", country: "US" }, "12 Testfield Road")).toBeNull();
    expect(typedPlaceMetadata({ source: "typed", country: "US" }, "Via Roma 1, 20121 Milano MI")).toBeNull();
  });

  // Owner, 2026-12-09: the server reads with the form's own reader, so a typed address that names another country is not
  // a US place here either ("75001" is a ZIP code in Texas).
  it("never reads a typed address that names another country as a US place", () => {
    for (const typed of ["Paris, France 75001", "Berlin, Germany 10115", "Madrid, Spain 28013"]) {
      expect(typedPlaceMetadata({ source: "typed", city: "France", state: "Texas", country: "US" }, typed)).toBeNull();
    }
    expect(typedPlaceMetadata({ source: "typed" }, "Atlanta, Georgia 30303")).toMatchObject({ state: "Georgia", country: "US" });
    expect(typedPlaceMetadata({ source: "typed" }, "Albuquerque, New Mexico 87102")).toMatchObject({ state: "New Mexico", country: "US" });
  });

  it("leaves a picked place, and no place, as they are", () => {
    const picked = { source: "google_places", city: "Austin", state: "Texas", country: "US" };
    expect(typedPlaceMetadata(picked, "anything, OH")).toBe(picked);
    expect(typedPlaceMetadata(null, "12 Testfield Road, Austin, TX")).toBeNull();
  });
});
