// @vitest-environment node
/**
 * Every signed-in company request asks whether the account's job-email choice is bound to its company record. It nearly
 * always is, so that is answered by plain reads; a transaction, which locks both records, runs only to write.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: {} } }, dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});

const { bindVerifiedPreferenceAccount, buildUpdatePreferences } = await import("../utils/updatePreferences");
const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");

const EMAIL = "contact@north.example";
const CONTACT = `robotTeamAccess/${accessRecordId(EMAIL)}`;
const preferences = buildUpdatePreferences({ newJobAlerts: true, newsletter: false }, "settings");

beforeEach(() => { state.docs.clear(); });

describe("binding a verified account's job-email choice", () => {
  const bind = async () => {
    const transactions = vi.spyOn(sharedFakeFirestore, "runTransaction");
    try {
      await bindVerifiedPreferenceAccount("uid-1", EMAIL);
      return transactions.mock.calls.length;
    } finally { transactions.mockRestore(); }
  };

  it("opens no transaction when there is nothing to write", async () => {
    expect(await bind()).toBe(0);
    state.docs.set(CONTACT, { email: EMAIL });
    expect(await bind()).toBe(0);
    state.docs.set("users/uid-1", { updatePreferences: preferences });
    state.docs.set(CONTACT, { email: EMAIL, preferencesAccountUid: "uid-1", newJobAlertsOptIn: true });
    expect(await bind()).toBe(0);
  });

  it("binds in a transaction when there is", async () => {
    state.docs.set("users/uid-1", { updatePreferences: preferences });
    state.docs.set(CONTACT, { email: EMAIL, newJobAlertsOptIn: false });
    expect(await bind()).toBe(1);
    expect(state.docs.get(CONTACT)).toMatchObject({ preferencesAccountUid: "uid-1", newJobAlertsOptIn: true });
    expect(await bind()).toBe(0);
  });
});
