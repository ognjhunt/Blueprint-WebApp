import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * The browser specs CI runs (`e2e/*.spec.ts`) write their screenshots under the checkout or a folder a run names, never a
 * folder on one person's machine: twice on 2026-11-30 a spec defaulted to `/home/user/...`, which CI's runner does not
 * have, and the core journey failed on main (#1485, #1486). The gates in `e2e/qa-stress/` (scripts/qa/run-core-journey-gates.sh) are not read here.
 */
describe("browser specs CI runs", () => {
  it("never default to a folder on one machine", () => {
    const dir = path.resolve(__dirname, "../../e2e");
    const offenders = fs.readdirSync(dir).filter(name => name.endsWith(".spec.ts"))
      .filter(name => /["'`]\/(home|Users|root|tmp)\//.test(fs.readFileSync(path.join(dir, name), "utf8")));
    expect(offenders).toEqual([]);
  });
});
