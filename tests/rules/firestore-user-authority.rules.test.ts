import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteField } from "firebase/firestore";
import { beforeAll, afterAll, beforeEach, describe, it } from "vitest";

let environment: RulesTestEnvironment;
beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId: "blueprint-rules-test",
    firestore: { rules: readFileSync(resolve("firestore.rules"), "utf8") },
  });
});
beforeEach(async () => {
  await environment.clearFirestore();
});
afterAll(async () => {
  await environment.cleanup();
});
it.each(["privateJobChecks", "privateJobEmailLinks"])("keeps %s behind the server even for staff clients", async name => {
  const path = name + "/example";
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), path), { status: "completed" });
  });
  for (const context of [
    environment.unauthenticatedContext(),
    environment.authenticatedContext("company"),
    environment.authenticatedContext("staff", { admin: true, email_verified: true }),
  ]) {
    const db = context.firestore();
    await assertFails(getDocs(collection(db, name)));
    await assertFails(getDoc(doc(db, path)));
    await assertFails(setDoc(doc(db, path), { status: "forged" }));
  }
});

describe("owner profile writes cannot grant paid execution authority", () => {
  it("preserves onboarding and ordinary profile edits", async () => {
    const ref = doc(
      environment.authenticatedContext("owner").firestore(),
      "users/owner",
    );
    await assertSucceeds(
      setDoc(ref, { role: "site_operator", roles: ["site_operator"], name: "Name" }),
    );
    await assertSucceeds(updateDoc(ref, { name: "Updated" }));
    await assertSucceeds(setDoc(ref, { role: "guest", roles: ["guest"] }));
  });
  it("refuses the retired capturer role but keeps a stored capturer profile editable", async () => {
    const ref = doc(
      environment.authenticatedContext("owner").firestore(),
      "users/owner",
    );
    await assertFails(setDoc(ref, { role: "capturer", roles: ["capturer"], name: "Name" }));
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "users/owner"), { role: "capturer", roles: ["capturer"], name: "Name" });
    });
    await assertSucceeds(updateDoc(ref, { name: "Updated" }));
  });
  it("denies privileged authority on create including normalization variants", async () => {
    const db = environment.authenticatedContext("owner").firestore();
    for (const value of [
      { admin: true },
      { ops: true },
      { accessRoles: ["admin"] },
      { role: "admin" },
      { role: " Ops " },
      { roles: ["capturer", "OPS"] },
    ])
      await assertFails(setDoc(doc(db, "users/owner"), value));
  });
  it("denies privileged authority updates and permits server-owned authority retention", async () => {
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "users/owner"), {
        admin: true,
        role: "admin",
        name: "Name",
      });
    });
    const ref = doc(
      environment.authenticatedContext("owner").firestore(),
      "users/owner",
    );
    await assertSucceeds(updateDoc(ref, { name: "Updated" }));
    for (const value of [
      { admin: false },
      { ops: true },
      { accessRoles: ["ops"] },
      { role: "ops" },
      { roles: ["admin"] },
      { admin: deleteField() },
    ])
      await assertFails(updateDoc(ref, value));
  });
});
describe("owner profile writes cannot link another site's intake request", () => {
  it("denies setting, changing or clearing structuredIntakeRequestId from the client", async () => {
    const db = environment.authenticatedContext("owner").firestore();
    await assertFails(setDoc(doc(db, "users/owner"), { name: "Name", structuredIntakeRequestId: "victim-request" }));
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "users/owner"), { name: "Name", structuredIntakeRequestId: "own-request" });
    });
    const ref = doc(db, "users/owner");
    await assertFails(updateDoc(ref, { structuredIntakeRequestId: "victim-request" }));
    await assertFails(updateDoc(ref, { structuredIntakeRequestId: deleteField() }));
    // Ordinary edits on a linked profile keep working.
    await assertSucceeds(updateDoc(ref, { name: "Updated" }));
  });
});
