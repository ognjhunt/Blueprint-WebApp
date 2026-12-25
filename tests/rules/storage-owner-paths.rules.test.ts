// Storage security-rules behavior tests for the owner-scoped prefixes
// (users/, accounts/, captures/, capture-artifacts/ under {uid}) and menus/.
// No client writes to any of them (2026-12-02): the WebApp client has no
// Storage upload call and the server writes through the Admin SDK and signed
// URLs, so every client create and update is refused, and an owner keeps read
// and delete of what is already there. Runs against the real Storage emulator
// via `npm run test:rules`.
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteObject, getBytes, ref, uploadBytes } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "blueprint-rules-test";
const OWNER = "owner-uid-1";
const OTHER = "owner-uid-2";

let testEnv: RulesTestEnvironment;

const small = new Uint8Array([1, 2, 3, 4]);

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(path.resolve(__dirname, "../../firestore.rules"), "utf8"),
    },
    storage: {
      rules: readFileSync(path.resolve(__dirname, "../../storage.rules"), "utf8"),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearStorage();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe.each(["users", "accounts", "captures", "capture-artifacts"])("%s/{uid}/** owner files", (prefix) => {
  const own = (name: string) => `${prefix}/${OWNER}/${name}`;

  it.each([
    ["image/png", "avatar.png"],
    ["application/pdf", "agreement.pdf"],
    ["video/mp4", "walkthrough.mp4"],
    ["application/octet-stream", "movie.bin"],
    ["text/html", "page.html"],
  ])("refuses the owner's own %s upload", async (contentType, name) => {
    const owner = testEnv.authenticatedContext(OWNER);
    await assertFails(uploadBytes(ref(owner.storage(), own(name)), small, { contentType }));
  });

  it("refuses the owner overwriting a file already there", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await uploadBytes(ref(ctx.storage(), own("avatar.png")), small, { contentType: "image/png" });
    });
    const owner = testEnv.authenticatedContext(OWNER);
    await assertFails(uploadBytes(ref(owner.storage(), own("avatar.png")), small, { contentType: "image/png" }));
  });

  it("refuses another signed-in user and anonymous callers", async () => {
    const mallory = testEnv.authenticatedContext(OTHER);
    await assertFails(uploadBytes(ref(mallory.storage(), own("avatar.png")), small, { contentType: "image/png" }));
    const anon = testEnv.unauthenticatedContext();
    await assertFails(uploadBytes(ref(anon.storage(), own("avatar.png")), small, { contentType: "image/png" }));
  });

  it("keeps owner read and delete, and denies them to others", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await uploadBytes(ref(ctx.storage(), own("avatar.png")), small, { contentType: "image/png" });
    });
    const mallory = testEnv.authenticatedContext(OTHER);
    await assertFails(getBytes(ref(mallory.storage(), own("avatar.png"))));
    await assertFails(deleteObject(ref(mallory.storage(), own("avatar.png"))));
    const owner = testEnv.authenticatedContext(OWNER);
    await assertSucceeds(getBytes(ref(owner.storage(), own("avatar.png"))));
    await assertSucceeds(deleteObject(ref(owner.storage(), own("avatar.png"))));
  });
});

describe("menus/{fileName}", () => {
  const menu = "menus/free-hosting.html";

  it("refuses a signed-in client's upload, even stamped with its own owner", async () => {
    const owner = testEnv.authenticatedContext(OWNER);
    await assertFails(uploadBytes(ref(owner.storage(), menu), small,
      { contentType: "text/html", customMetadata: { owner: OWNER } }));
    await assertFails(uploadBytes(ref(owner.storage(), "menus/menu.pdf"), small,
      { contentType: "application/pdf", customMetadata: { owner: OWNER } }));
  });

  it("refuses the owner overwriting a menu already there", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await uploadBytes(ref(ctx.storage(), "menus/menu.pdf"), small,
        { contentType: "application/pdf", customMetadata: { owner: OWNER } });
    });
    const owner = testEnv.authenticatedContext(OWNER);
    await assertFails(uploadBytes(ref(owner.storage(), "menus/menu.pdf"), small,
      { contentType: "application/pdf", customMetadata: { owner: OWNER } }));
  });

  it("keeps the owner's read and delete, and denies them to others", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await uploadBytes(ref(ctx.storage(), "menus/menu.pdf"), small,
        { contentType: "application/pdf", customMetadata: { owner: OWNER } });
    });
    const mallory = testEnv.authenticatedContext(OTHER);
    await assertFails(getBytes(ref(mallory.storage(), "menus/menu.pdf")));
    await assertFails(deleteObject(ref(mallory.storage(), "menus/menu.pdf")));
    const owner = testEnv.authenticatedContext(OWNER);
    await assertSucceeds(getBytes(ref(owner.storage(), "menus/menu.pdf")));
    await assertSucceeds(deleteObject(ref(owner.storage(), "menus/menu.pdf")));
  });
});
