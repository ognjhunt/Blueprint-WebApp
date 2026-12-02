/**
 * A typed US address, read only when no address provider could answer for it (owner, 2026-12-02): it ends with a state
 * (code or name) or a 5-digit ZIP code; the state from the ZIP code when none is typed; a city only where a full address
 * puts it, after a street part, so a site's own name is never read as its city.
 */
import { describe, expect, it } from "vitest";
import { typedUsAddress, zipState } from "@/lib/typedUsAddress";

describe("a typed address read as one in the United States", () => {
  it.each([
    ["12 Testfield Road, Austin, TX", { city: "Austin", state: "Texas" }],
    ["12 Testfield Road, Austin, TX 78701", { city: "Austin", state: "Texas" }],
    ["12 Testfield Road, Austin TX 78701", { city: "Austin", state: "Texas" }],
    ["12 Testfield Road, Austin TX", { city: "Austin", state: "Texas" }],
    ["12 Testfield Road, Austin, Texas, USA", { city: "Austin", state: "Texas" }],
    ["12 Testfield Road, Austin, tx, United States", { city: "Austin", state: "Texas" }],
    ["12 Testfield Road, Austin, TX 78701 USA", { city: "Austin", state: "Texas" }],
    ["4 Dock St, Charleston, West Virginia", { city: "Charleston", state: "West Virginia" }],
    ["9 Rock Rd, Little Rock, Arkansas 72201", { city: "Little Rock", state: "Arkansas" }],
    ["350 5th Ave, New York, NY 10118", { city: "New York", state: "New York" }],
    ["1600 Pennsylvania Ave NW, Washington, DC 20500", { city: "Washington", state: "District of Columbia" }],
    ["1 Main St, Washington, D.C.", { city: "Washington", state: "District of Columbia" }],
    ["5 Elm St, St. Louis, MO", { city: "St. Louis", state: "Missouri" }],
    ["Austin, TX", { state: "Texas" }],
    ["austin, tx", { state: "Texas" }],
    ["Austin TX", { state: "Texas" }],
    ["Austin, Texas", { state: "Texas" }],
    ["Ohio", { state: "Ohio" }],
    ["Seattle, Washington", { state: "Washington" }],
    ["12 Main St 78701", { state: "Texas" }],
    ["78701", { state: "Texas" }],
    ["12 Main St, 10001", { state: "New York" }],
    ["12 Main St, Austin, TX 98101", { city: "Austin", state: "Texas" }],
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
  ])("%j is not read", (typed) => {
    expect(typedUsAddress(typed)).toBeNull();
  });

  // The city a company is shown comes only from where a full address puts it: never the site's own name or a street.
  it.each([
    ["Acme Foods, TX", { state: "Texas" }],
    ["12 Main St, Acme Foods, TX", { state: "Texas" }],
    ["12 Main St, Suite 400, TX 78701", { state: "Texas" }],
    ["12 Main St, Oak Street, TX", { state: "Texas" }],
    ["12 Main St, Smith & Sons, TX", { state: "Texas" }],
    ["Acme Foods, 12 Main Street, Austin, TX", { city: "Austin", state: "Texas" }],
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
