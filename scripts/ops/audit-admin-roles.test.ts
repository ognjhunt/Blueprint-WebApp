// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: null, authAdmin: null }));

import { auditAdminRoles, buildAuditRow } from "./audit-admin-roles";

const nobody = async () => { throw Object.assign(new Error("none"), { code: "auth/user-not-found" }); };

/** `users`, read a page at a time in id order as Firestore gives them. */
function users(records: Record<string, Record<string, unknown>>) {
  const pages: number[] = [];
  const query = (after: string | null, limit: number, fields: string[] | null) => ({
    select: (...names: string[]) => query(after, limit, names),
    orderBy: () => query(after, limit, fields),
    limit: (size: number) => query(after, size, fields),
    startAfter: (doc: { id: string }) => query(doc.id, limit, fields),
    get: async () => {
      const docs = Object.keys(records).sort().filter(id => !after || id > after).slice(0, limit).map(id => ({
        id, data: () => Object.fromEntries(Object.entries(records[id]).filter(([name]) => !fields || fields.includes(name))) }));
      pages.push(docs.length);
      return { docs, size: docs.length };
    },
  });
  return { db: { collection: () => query(null, Infinity, null) }, pages };
}

describe("admin role audit", () => {
  it("lists every shape of role the server honours", async () => {
    const { db } = users({ word: { roles: "admin" }, capital: { accessRoles: ["Admin"] }, spaced: { role: " OPS " }, flag: { ops: true },
      listed: { roles: ["capturer", "OPS"] }, plain: { role: "site_operator", email: "p@example.com" }, empty: {}, no: { admin: false } });
    const { rows, scanned } = await auditAdminRoles(db as never, { getUser: nobody } as never, {});
    expect(Object.fromEntries(rows.map(row => [row.uid, row.docOnlyRoles])))
      .toEqual({ word: ["admin"], capital: ["admin"], spaced: ["ops"], flag: ["ops"], listed: ["ops"] });
    expect(scanned).toBe(8);
  });

  it("reads past the first page", async () => {
    const many = Object.fromEntries(Array.from({ length: 1201 }, (_, index) => [`u${String(index).padStart(5, "0")}`, index === 1200 ? { role: "admin" } : {}]));
    const { db, pages } = users(many);
    const { rows, scanned } = await auditAdminRoles(db as never, { getUser: nobody } as never, {});
    expect(rows.map(row => row.uid)).toEqual(["u01200"]);
    expect(scanned).toBe(1201);
    expect(pages.length).toBeGreaterThan(1);
  });

  it("tells an account it could not read from one that is gone, and calls neither covered", async () => {
    const { db } = users({ gone: { admin: true }, unread: { admin: true } });
    const getUser = async (uid: string) => { if (uid === "gone") return nobody(); throw Object.assign(new Error("busy"), { code: "auth/internal-error" }); };
    const { rows } = await auditAdminRoles(db as never, { getUser } as never, {});
    expect(rows).toMatchObject([{ uid: "gone", authAccount: "missing", docOnlyRoles: ["admin"] }, { uid: "unread", authAccount: "unreadable", docOnlyRoles: ["admin"] }]);
  });

  it("flags doc-only grants and credits claims and the verified-email allowlist", () => {
    const env = { BLUEPRINT_ADMIN_EMAIL_ALLOWLIST: "founder@example.com" } as NodeJS.ProcessEnv;
    expect(buildAuditRow({ uid: "a", doc: { admin: true, ops: true }, claims: { admin: true }, email: null, emailVerified: false, authAccount: "found", env }))
      .toMatchObject({ claimRoles: ["admin"], docOnlyRoles: ["ops"] });
    expect(buildAuditRow({ uid: "f", doc: { role: "admin" }, claims: null, email: "Founder@example.com", emailVerified: true, authAccount: "found", env }))
      .toMatchObject({ allowlistRoles: ["admin"], docOnlyRoles: [] });
    expect(buildAuditRow({ uid: "u", doc: { role: "admin" }, claims: null, email: "founder@example.com", emailVerified: false, authAccount: "found", env }))
      .toMatchObject({ allowlistRoles: [], docOnlyRoles: ["admin"] });
    // The server reads no `accessRoles` claim, so one covers nothing.
    expect(buildAuditRow({ uid: "c", doc: { role: "admin" }, claims: { accessRoles: ["admin"] }, email: null, emailVerified: false, authAccount: "found", env }))
      .toMatchObject({ claimRoles: [], docOnlyRoles: ["admin"] });
  });
});
