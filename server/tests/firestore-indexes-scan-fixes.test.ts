// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..");
const config = JSON.parse(readFileSync(join(root, "firebase.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(root, config.firestore.indexes), "utf8"));

describe("Firestore indexes for the admin job list and the open-jobs email", () => {
  it("has the inboundRequests (request.buyerType, createdAt desc) composite the admin job list reads", () => {
    expect(manifest.indexes).toContainEqual({
      collectionGroup: "inboundRequests",
      queryScope: "COLLECTION",
      fields: [
        { fieldPath: "request.buyerType", order: "ASCENDING" },
        { fieldPath: "createdAt", order: "DESCENDING" },
      ],
    });
  });

  it("has the companySends.companyId collection-group index and keeps the collection defaults", () => {
    // A field override replaces the default single-field indexes for that field, so it must list the three collection
    // defaults again: the per-job companySends query (where companyId ==) needs the collection ASCENDING one.
    const override = manifest.fieldOverrides.find((entry: { collectionGroup: string; fieldPath: string }) =>
      entry.collectionGroup === "companySends" && entry.fieldPath === "companyId");
    expect(override).toBeDefined();
    expect(override.indexes).toContainEqual({ order: "ASCENDING", queryScope: "COLLECTION_GROUP" });
    expect(override.indexes).toContainEqual({ order: "ASCENDING", queryScope: "COLLECTION" });
    expect(override.indexes).toContainEqual({ order: "DESCENDING", queryScope: "COLLECTION" });
    expect(override.indexes).toContainEqual({ arrayConfig: "CONTAINS", queryScope: "COLLECTION" });
  });
});
