// @vitest-environment node
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { BRAND } from "../../client/src/data/brand";

describe("Firebase Storage configuration", () => {
  it("registers non-empty Firebase Storage rules", () => {
    const firebaseConfig = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "firebase.json"), "utf-8"),
    ) as { storage?: { rules?: string } };
    const rulesPath = firebaseConfig.storage?.rules;

    expect(rulesPath).toBe("storage.rules");

    const rulesSource = fs.readFileSync(path.resolve(process.cwd(), rulesPath!), "utf-8");
    expect(rulesSource.trim().length).toBeGreaterThan(0);
    expect(rulesSource).toContain("match /blueprints/{blueprintId}/{filePath=**}");
    expect(rulesSource).toContain("match /captures/{userId}/{filePath=**}");
    expect(rulesSource).toContain("match /marketplace-artifacts/{entitlementId}/{filePath=**}");
    expect(rulesSource).toContain("hasProvisionedMarketplaceEntitlement(entitlementId)");
    expect(rulesSource).toContain("allow read, write: if false;");
  });

  it("keeps bucket CORS off wildcard origins", () => {
    const cors = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "cors.json"), "utf-8"),
    ) as Array<{ origin?: string[]; method?: string[] }>;

    expect(cors).toHaveLength(1);
    expect(cors[0].origin).not.toContain("*");
    // Every host the site answers on, old address and new (`BRAND.hosts`).
    expect(cors[0].origin).toEqual(expect.arrayContaining(BRAND.hosts.map((host) => `https://${host}`)));
    // And no other public origin: a host is listed only once the owner holds its domain.
    expect(cors[0].origin.filter((origin: string) => origin.startsWith("https://"))).toEqual(BRAND.hosts.map((host) => `https://${host}`));
    expect(cors[0].method).not.toContain("OPTIONS");
  });
});
