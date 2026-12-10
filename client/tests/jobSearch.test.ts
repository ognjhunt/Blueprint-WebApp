import { describe, expect, it } from "vitest";
import { listingMatchesTerms, searchTerms, searchWords } from "@/lib/jobSearch";

const LISTING = ["Move a capsule into a container", "Material handling", "Baltimore, Maryland, United States",
  "From the end of a table to a box", "Weighs 10 grams", "pick-and-place"].join(" ");
const hit = (typed: string) => listingMatchesTerms(LISTING, searchTerms(typed));

describe("Find jobs search matches the start of a word", () => {
  it("does not match inside a word: x is not box", () => {
    expect(hit("x")).toBe(false);
    expect(hit("ox")).toBe(false);
    expect(hit("tainer")).toBe(false);
  });
  it("matches a word's start, in any case", () => {
    expect(hit("cap")).toBe(true);
    expect(hit("CAPS")).toBe(true);
    expect(hit("balt")).toBe(true);
    expect(hit("bo")).toBe(true);
    expect(hit("Box")).toBe(true);
  });
  it("treats punctuation as a word break", () => {
    expect(hit("maryland")).toBe(true);
    expect(hit("place")).toBe(true);
    expect(hit("and")).toBe(true);
    expect(hit("pick-and-place")).toBe(true);
    expect(searchTerms("pick-and")).toEqual(["pick", "and"]);
    expect(searchWords("Baltimore, Maryland")).toEqual(["baltimore", "maryland"]);
  });
  it("keeps numbers working", () => {
    expect(hit("10")).toBe(true);
    expect(hit("10 grams")).toBe(true);
    expect(hit("0")).toBe(false);
  });
  it("needs every typed term (AND)", () => {
    expect(hit("cap box")).toBe(true);
    expect(hit("cap x")).toBe(false);
    expect(hit("balt cap table")).toBe(true);
  });
  it("matches everything when nothing is typed, or only punctuation or spaces", () => {
    expect(hit("")).toBe(true);
    expect(hit("   ")).toBe(true);
    expect(searchTerms(" , ")).toEqual([]);
  });
});
