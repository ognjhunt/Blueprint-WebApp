// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createFakeFirestore, createFakeFirestoreState } from "./helpers/fake-firestore";
import { dailyCapSubjectKey } from "../utils/durableDailyCaps";
import { readFacilities, verifiedByAd, waitlistedByAd } from "../utils/facilityAttribution";
import type { MeasurementEvent } from "../../client/src/lib/measurementContract";
import { UPDATE_VERSION, WAITLIST_VERSION } from "../../client/src/lib/taskUpdates";
import { REVIEW_PERMISSION } from "../../client/src/lib/paidSource";
import { DAY } from "../../client/src/lib/reportWindow";

const state = createFakeFirestoreState();
const db = createFakeFirestore(state) as unknown as FirebaseFirestore.Firestore;
const start = Date.UTC(2026, 11, 12);
const range = { start, end: start + DAY, zone: "UTC" as const, from: "2026-12-12T00:00", until: "2026-12-13T00:00" };
const first = "123456789111", second = "123456789222";
const review = { reviewedAt: start + DAY + 50, mechanism: "arm", gain: "pose", horizon: "near", constraintsChecked: true,
  facility: "FS-0000000012345678", stage: "qualified", reason: "confirmed", responsibility: "confirmed",
  evidence: ["item", "workflow", "volume", "recurring"] };
beforeEach(() => state.docs.clear());

function signup(key: string, ad: string, offset: number, qualification: object | null = review): MeasurementEvent {
  const at = start + offset;
  state.docs.set("privateTaskUpdates/" + key, { status: "verified", firstVerifiedAt: at, version: UPDATE_VERSION, qualification,
    sealed: "must never reach the report" });
  return { id: dailyCapSubjectKey("measurement-email_verified", key), session: key, visitor: "visitor", analytics: true,
    marketing: false, replay: false, reviewPermission: REVIEW_PERMISSION, page: "post", name: "email_verified", at,
    tags: { source: "ig", medium: "paid_social", ad } };
}
const read = (events: MeasurementEvent[], truncated = false, now = start + 2 * DAY) =>
  readFacilities(db, { events, truncated }, range, now);

it("counts each first verification once without using its review or duplicating the session", async () => {
  const a = { ...signup("a", first, 1), reviewPermission: undefined };
  const b = { ...signup("b", first, 2), session: a.session, reviewPermission: undefined };
  const sample = { events: [a, a, b], truncated: false };
  expect(verifiedByAd(sample, range)?.get(first)).toBe(2);
  expect(await readFacilities(db, sample, range, start + 2 * DAY)).toEqual([]);
  expect(verifiedByAd({ ...sample, truncated: true }, range)).toBeNull();
  expect(verifiedByAd({ ...sample, events: [a, { ...b, tags: { campaign: "fullshift_qa_20261222" } }] }, range)?.size).toBe(0);
});

it("counts a site once across jobs and ads, independent of review order, in the first verification window", async () => {
  const later = signup("later", second, 20);
  const early = signup("early", first, 10);
  const different = signup("third", second, 30, { ...review, facility: "FS-abcdef0123456789", horizon: "now", mechanism: "other" });
  const results = await read([later, later, different, early]);
  expect(results).toEqual([{ ad: first, linked: 1, pending: 0, qualified: 1, arms: 1 }, { ad: second, linked: 2, pending: 0, qualified: 1, arms: 0 }]);
  expect(JSON.stringify(results)).not.toMatch(/FS-|visitor|sealed|later|12345678"/);
  state.docs.delete("privateTaskUpdates/early");
  expect(await read([later, early])).toEqual([{ ad: second, linked: 1, pending: 0, qualified: 1, arms: 1 }]);
});

it("keeps ad credit off without both permissions and rejects tests, mismatches and changed sessions", async () => {
  const e = signup("request", first, 20);
  expect(await read([{ ...e, reviewPermission: undefined }, { ...e, analytics: false }, { ...e, name: "email_requested" }])).toEqual([]);
  expect(await read([{ ...e, tags: { ...e.tags, ad: "123456789012345678" } }])).toEqual([]);
  expect(await read([{ ...e, at: start + 1, name: "page_view", tags: { ...e.tags, ad: second } }, e])).toEqual([]);
  expect(await read([{ ...e, name: "page_view", tags: { campaign: "fullshift_qa_20261222" } }, e])).toEqual([]);
  expect(await read([{ ...e, at: e.at + 1 }])).toEqual([]);
  expect(await read([{ ...e, id: "forged" }])).toEqual([]);
  expect(await read([e], true)).toBeNull();
  expect(await read([e], false, start + 30 * DAY + 1)).toBeNull();
});

it("keeps unreviewed and old generic ratings out of qualification and ignores internal tests", async () => {
  const events = [
    signup("pending", first, 20, null),
    signup("old", first, 21, { ...review, gain: undefined }),
    signup("fake", first, 22, { stage: "excluded", reason: "test", evidence: [], responsibility: "unknown" }),
    signup("excluded", first, 23, { stage: "excluded", reason: "outside", evidence: [], responsibility: "unknown" }),
    signup("outside window", second, DAY),
  ];
  expect(await read(events)).toEqual([{ ad: first, linked: 3, pending: 2, qualified: 0, arms: 0 }]);
});

it("attributes waitlist joins separately and counts a facility once across signup types", async () => {
  const legacy = signup("legacy", first, 20);
  const at = start + 10;
  const join: MeasurementEvent = { ...legacy, id: dailyCapSubjectKey("measurement-waitlist_joined", "join"),
    name: "waitlist_joined", session: "join", at, tags: { ...legacy.tags, ad: second } };
  state.docs.set("privateTaskUpdates/join", { status: "waitlisted", version: WAITLIST_VERSION, waitlistedAt: at, qualification: review });
  const sample = { events: [legacy, join, join], truncated: false };
  expect(verifiedByAd(sample, range)).toEqual(new Map([[first, 1]]));
  expect(waitlistedByAd(sample, range)).toEqual(new Map([[second, 1]]));
  expect(await read(sample.events)).toEqual([
    { ad: first, linked: 1, pending: 0, qualified: 0, arms: 0 },
    { ad: second, linked: 1, pending: 0, qualified: 1, arms: 1 },
  ]);
  expect(await read([{ ...join, reviewPermission: undefined }])).toEqual([]);
  expect(await read([{ ...join, at: at + 1 }])).toEqual([]);
  state.docs.get("privateTaskUpdates/join")!.internalTest = true;
  expect(await read([join])).toEqual([]);
});
