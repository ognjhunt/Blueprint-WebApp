import { describe, expect, it } from "vitest";
import { REMOVED, containsContactDetails, identifyingDetailsRemoved, removeContactDetails, removeIdentifyingDetails, removeNamesNotHeld }
  from "@/lib/contactRedaction";

describe("removeContactDetails", () => {
  it.each([
    ["Email jane.doe+ops@acme-foods.co.uk for access", `Email ${REMOVED} for access`],
    ["Write to ops (at) acme (dot) com", `Write to ${REMOVED}`],
    ["See https://acme.example.com/plant?x=1 first", `See ${REMOVED} first`],
    ["Our site www.acmefoods.com has photos", `Our site ${REMOVED} has photos`],
    ["Visit acmefoods.com/jobs", `Visit ${REMOVED}`],
    ["Call +1 (415) 555-0134 any time", `Call ${REMOVED} any time`],
    ["Call +44 20 7946 0958.", `Call ${REMOVED}.`],
    ["Call (415) 555-0134", `Call ${REMOVED}`],
    ["Call 415-555-0134", `Call ${REMOVED}`],
    ["Call 415.555.0134", `Call ${REMOVED}`],
    ["Call 020 7946 0958", `Call ${REMOVED}`],
    ["Call 07700900123", `Call ${REMOVED}`],
    ["Call 4155550134", `Call ${REMOVED}`],
    ["Write to owner at site-plant dot com today", `Write to ${REMOVED} today`],
    ["See site-plant dot example", `See ${REMOVED}`],
    ["Look up siteplant .com", `Look up ${REMOVED}`],
    ["Mail owner@siteplant now", `Mail ${REMOVED} now`],
    ["Our instagram @siteplant shows it", `Our instagram ${REMOVED} shows it`],
    ["Mail owner＠site-plant.example", `Mail ${REMOVED}`],
    ["Mail o\u200Bwner@site\u200B-plant.example", `Mail ${REMOVED}`],
    ["See ｗｗｗ.siteplant.com", `See ${REMOVED}`],
  ])("removes %s", (input, expected) => {
    expect(removeContactDetails(input)).toBe(expected);
    expect(containsContactDetails(input)).toBe(true);
  });

  it.each([
    "Move 12 kg boxes from the line to a pallet, 300 an hour.",
    "Totes are 60 x 40 x 30 cm and weigh 5 to 15 kg (11 to 33 lb).",
    "We run 2 shifts, 24/7 in peak season, 9:00-17:00 otherwise.",
    "About 1 200 000 units a year, 1,200,000 at most.",
    "Started on 2026-11-12, cycle time 4.5 s, 10-15 kg, 60-300 per hour.",
    "Pick 1200 parts per shift at 0.5 m reach, 3 stations, 1/2 of the line.",
    "Order 1234567 is the biggest we make.",
    "We move totes at 9 kg each, at the dock, and the forklift is at bay 4.",
    "One person at a time, 5 to 15 kg, about 30 cm, 60-300 an hour.",
  ])("keeps ordinary numbers: %s", input => {
    expect(removeContactDetails(input)).toBe(input);
    expect(containsContactDetails(input)).toBe(false);
  });

  // Stress test lane F (2026-11-29): Cyrillic and Greek letters drawn like Latin ones kept a contact detail from reading as
  // one, so a described job holding it was listed (`describedJobSentenceHold`) and every refusal let it by.
  it.each([
    "See һаrbоrfrеsh.соm for the boxes.",
    "See сосо.соm for the boxes.",
    "Email ops at harborfresh dоt com today.",
    "Find us on іnstagram as harborfreshfoods.",
    "Mail оps@harborfresh.example today.",
  ])("reads a contact detail written with look-alike letters as one: %s", input => {
    expect(containsContactDetails(input)).toBe(true);
  });

  it.each([
    "Переместите коробки с конвейера на паллету, 300 в час.",
    "Μεταφορά 12 κιβωτίων στο ράφι Α3.",
    "Ask Мария about the boxes at bay 4.",
    "Склад закрыт. Ухо, оса и сор.",
  ])("keeps a sentence in another script that holds no contact detail: %s", input => {
    expect(containsContactDetails(input)).toBe(false);
  });

  it("removes all three when planted together", () => {
    const out = removeContactDetails("Stack boxes. Ask bob@plantco.com or 312-555-0199, see plantco.com/about.");
    expect(out).not.toMatch(/bob@|312-555|plantco/);
    expect(out.split(REMOVED).length - 1).toBe(3);
  });
});

describe("removeIdentifyingDetails: the site's own known identity, and street addresses", () => {
  const known = { names: ["ZEBRAPLANT Foods", "Acme Holdings", "Wilhelmina Zebraplant", "Wilhelmina", "Zebraplant", "Dana Submitter"],
    addresses: ["77 QUOKKA Lane, Springfield, IL 62704, US"], contacts: ["owner@site-plant.example", "+1 415 555 0134"] };
  const gone = (out: string) => {
    for (const planted of ["ZEBRAPLANT", "Zebraplant", "QUOKKA", "Quokka", "quokka", "77", "Springfield", "springfield", "62704",
      "Wilhelmina", "wilhelmina", "Acme", "Dana", "site-plant", "415"]) expect(out).not.toContain(planted);
  };

  it("removes the review's example: no ZEBRAPLANT, no 77, no QUOKKA Lane", () => {
    const out = removeIdentifyingDetails("Stack cartons at ZEBRAPLANT Foods, 77 QUOKKA Lane, Springfield.", known);
    expect(out).toBe("Stack cartons at the site.");
    gone(out);
  });

  it.each([
    ["the site's name in another case and spacing", "zebraplant   FOODS stacks cartons", "The site stacks cartons"],
    ["the site's name with punctuation between its words", "Zebraplant-Foods stacks cartons", "The site stacks cartons"],
    ["the organisation", "acme holdings owns the line", "The site owns the line"],
    ["the contact's full name and first name", "Ask WILHELMINA zebraplant or wilhelmina", "Ask the site or the site"],
    ["the submitter's name", "Dana  Submitter films it", "The site films it"],
    ["the site's email and phone", "Mail OWNER@SITE-PLANT.EXAMPLE or call +1 (415) 555-0134", "Mail [removed] or call [removed]"],
    ["the address split across the sentence", "Cartons on 77 quokka lane go to the dock in Springfield.", "Cartons go to the dock."],
    ["the state and postal code part", "Ship from IL 62704 daily", "Ship daily"],
  ])("removes %s", (_name, input, expected) => {
    const out = removeIdentifyingDetails(input, known);
    expect(out).toBe(expected);
    gone(out);
  });

  it.each([
    ["Move totes from 12 Mill Road, Unit 4, 60601 to the dock.", "Move totes to the dock."],
    ["Cartons come from 400 Industrial parkway daily.", "Cartons come daily."],
    ["We work at 5 Mill Place.", "We work."],
    ["Move boxes at 77 quokka street.", "Move boxes."],
    ["Ship from 41 willow avenue, Springfield IL 62704, every day.", "Ship, every day."],
    ["Deliver from 1200 N Main St, Suite 300 every morning.", "Deliver every morning."],
  ])("removes a street address we do not hold: %s", (input, expected) => {
    expect(removeIdentifyingDetails(input, { names: [], addresses: [], contacts: [] })).toBe(expected);
  });

  it.each([
    "stack 12 cartons on 3 pallets",
    "Pick from aisle 4 and drop at station 2.",
    "Pick 2 totes and place them on the line.",
    "Move 3 boxes to the court yard, 2 shifts a day, 24/7.",
    "Lift 12 kg boxes 30 cm onto pallet 7, then drive the cart back.",
  ])("leaves ordinary numbers and quantities: %s", input => {
    expect(removeIdentifyingDetails(input, { names: [], addresses: [], contacts: [] })).toBe(input);
    expect(removeIdentifyingDetails(input, known)).toBe(input);
  });

  it("says when something was removed", () => {
    expect(identifyingDetailsRemoved("Stack cartons at ZEBRAPLANT Foods.", known)).toBe(true);
    expect(identifyingDetailsRemoved("Stack cartons on 3 pallets.", known)).toBe(false);
  });
});

// The retired Pipeline job packet export's street and contact rules (2026-11-19), carried here: the website's job page
// for a company is the one delivery path, so its scan is at least as strict and keeps ordinary job words whole.
describe("the job packet export's street and contact rules, carried to the website", () => {
  const nobody = { names: [], addresses: [], contacts: [] };
  it.each([
    ["Stack cartons at our dock, 77 Quokka Lane, Springfield IL 62704.", "Stack cartons at our dock."],
    ["Dock at 77 Quokka Lane, Springfield, IL 62704, every day.", "Dock, every day."],
    ["We are at 1200 N Main St., Suite 300, by the dock.", "We are, by the dock."],
    ["Trays come from 12 harbour road 90210 on Mondays.", "Trays come on Mondays."],
    ["Back door of 4 Rue de Lyon Way.", "Back door of."],
    ["from 9 service road, 62704 please", "please"],
  ])("removes a street with its unit, city and postal code: %s", (input, expected) => {
    const out = removeIdentifyingDetails(input, nobody);
    expect(out).toBe(expected);
    expect(out).not.toMatch(/Quokka|Springfield|62704|Suite|Main St|harbour|90210|Lyon/);
  });

  it.each([
    "Move 2 trays along conveyor lane.", "Carry 4 trays along service road.", "Push 3 carts down the loading lane to bay 2.",
    "Stack 6 boxes by the access road gate.", "between 1000-2000 boxes a week", "12 500 000 units a year", "0.4-1.8 kg",
    "Starts: the middle of its base at (0.277, -0.182, 0.539) m, about 54 cm above the floor.",
  ])("keeps ordinary job words and figures whole: %s", input => {
    expect(removeIdentifyingDetails(input, nobody)).toBe(input);
  });

  it.each(["0049 30 1234567", "06 12 34 56 78", "555-014-2999", "+44 20 7946 0958", "2345-6789"])("removes the phone number %s", phone => {
    expect(removeIdentifyingDetails(`Call or write: ${phone}, thanks.`, nobody)).toBe("Call or write: [removed], thanks.");
  });

  it("keeps the punctuation after a removed link", () => {
    expect(removeIdentifyingDetails("Call or write: http://10.0.0.1:8080/x, thanks.", nobody)).toBe("Call or write: [removed], thanks.");
  });
});

// Core-journey audit, 2026-11-20: the start form asks for no site or person name, so a name the site types into its
// sentence is one the record does not hold. What a company reads is the sentence through both functions.
describe("removeNamesNotHeld: a name typed into the sentence that the record does not hold (company side)", () => {
  const nobody = { names: [], addresses: [], contacts: [] };
  const forCompany = (sentence: string) => removeNamesNotHeld(removeIdentifyingDetails(sentence, nobody));
  it.each([
    ["At Joe's Diner, move the trays from the dish pit to the rack.", "At [removed], move the trays from the dish pit to the rack."],
    ["Acme Fulfillment needs cartons moved from the conveyor to a pallet.", "[removed] needs cartons moved from the conveyor to a pallet."],
    ["Joe Smith at Smith Bakery wants bread trays stacked on the cart.", "[removed] at [removed] wants bread trays stacked on the cart."],
    ["Acme Foods needs cartons moved.", "[removed] needs cartons moved."],
    ["We work for Smith & Sons Bakery.", "We work for [removed]."],
    ["Ask Mr. Smith or Dr Jones.", "Ask [removed] or [removed]."],
    ["Our Springfield store moves crates.", "Our [removed] store moves crates."],
    ["Move Hobart racks to the dish pit.", "Move [removed] racks to the dish pit."],
  ])("removes: %s", (sentence, expected) => {
    expect(forCompany(sentence)).toBe(expected);
  });

  it.each([
    "Pick up the sealed carton from the end of the conveyor and place it on the cart.",
    "Every Monday we wrap pallets. In March, the North dock is busy.",
    "Unload totes from the AMR, scan the SKUs and put them on shelf B.",
    "Robot picks Boxes at Station 4.", "The Robot arm picks Boxes.", "Carry parts North to the Line.",
    "Trays need stacking.", "I move totes to Dock 3.", "Put 10 Drive units on the bench.", "Fill 20 bins at 1 Place then 2 Place.",
    "Stack 12 kg cartons onto the pallet, 2 shifts, 24/7.",
  ])("keeps an ordinary sentence whole: %s", sentence => {
    expect(forCompany(sentence)).toBe(sentence);
  });

  it("keeps the site's own held name as the site, and contact details as removed", () => {
    const held = { names: ["Zebraplant Foods"], organisations: ["Zebraplant Foods"], addresses: [], contacts: [] };
    expect(removeNamesNotHeld(removeIdentifyingDetails("Zebraplant Foods asks Joe to call 415-555-0134.", held)))
      .toBe("The site asks [removed] to call [removed].");
  });

  // The stated limit, exactly as the function's comment says it: these still get through.
  it.each([
    ["a name in lower case", "joe's diner needs dishes racked.", /joe's diner/],
    ["a lone name first in a sentence, a lower-case word after it", "Acme needs cartons moved.", /Acme/],
    ["a name of three capital letters", "Stack cartons for IBM.", /IBM/],
    ["a name made of ordinary words", "Stack cartons at Central Kitchen.", /Central Kitchen/],
  ])("keeps (stated limit: %s): %s", (_why, sentence, survives) => {
    expect(forCompany(sentence)).toMatch(survives);
  });
});
