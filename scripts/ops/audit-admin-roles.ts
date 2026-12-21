#!/usr/bin/env tsx
/**
 * READ-ONLY audit of admin/ops authority.
 *
 * Lists every users/{uid} document that carries a role-elevation field
 * (admin, ops, accessRoles, role/roles containing admin|ops) and compares it to
 * that account's Firebase Auth custom claims. It never writes Firestore and
 * never changes claims.
 *
 * Why: server/utils/access-control.ts still honours legacy users-doc roles as
 * a fallback (BLUEPRINT_ADMIN_ROLE_DOC_FALLBACK, default on) so nobody is
 * locked out. Once every legitimate operator shows `claims` or `allowlist`
 * coverage here, set BLUEPRINT_ADMIN_ROLE_DOC_FALLBACK=0.
 *
 * Usage (needs Firebase Admin credentials, e.g. FIREBASE_SERVICE_ACCOUNT_JSON):
 *   npx tsx scripts/ops/audit-admin-roles.ts            # table
 *   npx tsx scripts/ops/audit-admin-roles.ts --json     # machine-readable
 *
 * Exit code 0 = no doc-only grants, 2 = at least one doc-only grant found,
 * 1 = could not run.
 */
import { pathToFileURL } from "node:url";
import { FieldPath } from "firebase-admin/firestore";

import { rolesFromEmailAllowlist, rolesFromFirebaseUser, rolesFromUserDoc } from "../../server/utils/access-control";

type Role = "admin" | "ops";

export type RoleAuditRow = {
  uid: string;
  email: string | null;
  docRoles: Role[];
  claimRoles: Role[];
  allowlistRoles: Role[];
  docOnlyRoles: Role[];
  /** `unreadable`: the lookup failed, so what its claims cover is not known. */
  authAccount: "found" | "missing" | "disabled" | "unreadable";
};

export function buildAuditRow(params: {
  uid: string;
  doc: Record<string, unknown>;
  claims: Record<string, unknown> | null;
  email: string | null;
  emailVerified: boolean;
  authAccount: RoleAuditRow["authAccount"];
  env?: NodeJS.ProcessEnv;
}): RoleAuditRow {
  const docRoles = rolesFromUserDoc(params.doc).sort();
  const claimRoles = rolesFromFirebaseUser(params.claims).sort();
  const email = params.email?.toLowerCase() || null;
  const allowlistRoles = rolesFromEmailAllowlist({ email, email_verified: params.emailVerified }, params.env);
  const covered = new Set<Role>([...claimRoles, ...allowlistRoles]);
  return {
    uid: params.uid,
    email,
    docRoles,
    claimRoles,
    allowlistRoles,
    docOnlyRoles: docRoles.filter((role) => !covered.has(role)),
    authAccount: params.authAccount,
  };
}

const PAGE = 500;

/** Every `users` record the server would take a role from. Roles are stored as words or lists, in any case: no query finds them all. */
export async function auditAdminRoles(db: FirebaseFirestore.Firestore, auth: Pick<import("firebase-admin/auth").Auth, "getUser">, env: NodeJS.ProcessEnv = process.env) {
  const query = db.collection("users").select("admin", "ops", "role", "roles", "accessRoles", "email").orderBy(FieldPath.documentId()).limit(PAGE);
  const rows: RoleAuditRow[] = [];
  let scanned = 0;
  let page = await query.get();
  for (;;) {
    scanned += page.docs.length;
    for (const doc of page.docs) {
      const data = (doc.data() || {}) as Record<string, unknown>;
      if (!rolesFromUserDoc(data).length) continue;
      let claims: Record<string, unknown> | null = null;
      let email: string | null = typeof data.email === "string" ? data.email : null;
      let emailVerified = false;
      let authAccount: RoleAuditRow["authAccount"];
      try {
        const user = await auth.getUser(doc.id);
        claims = (user.customClaims || null) as Record<string, unknown> | null;
        email = user.email || email;
        emailVerified = user.emailVerified === true;
        authAccount = user.disabled ? "disabled" : "found";
      } catch (error) {
        authAccount = (error as { code?: unknown } | null)?.code === "auth/user-not-found" ? "missing" : "unreadable";
      }
      rows.push(buildAuditRow({ uid: doc.id, doc: data, claims, email, emailVerified, authAccount, env }));
    }
    if (page.docs.length < PAGE) return { rows, scanned };
    page = await query.startAfter(page.docs[page.docs.length - 1]).get();
  }
}

async function main() {
  const json = process.argv.includes("--json");
  const { dbAdmin, authAdmin } = await import("../../client/src/lib/firebaseAdmin");
  if (!dbAdmin || !authAdmin) {
    console.error("Firebase Admin is not configured (set FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS).");
    process.exit(1);
  }
  const { rows, scanned } = await auditAdminRoles(dbAdmin, authAdmin);
  const docOnly = rows.filter((row) => row.docOnlyRoles.length > 0);
  const unreadable = rows.filter((row) => row.authAccount === "unreadable").length;
  if (json) {
    console.log(JSON.stringify({ scanned, with_roles: rows.length, doc_only_grants: docOnly.length, rows }, null, 2));
  } else {
    console.log(`Users docs read: ${scanned}. With admin/ops elevation fields: ${rows.length}`);
    for (const row of rows) {
      console.log(
        [
          row.uid,
          row.email || "(no email)",
          `doc=[${row.docRoles.join(",")}]`,
          `claims=[${row.claimRoles.join(",")}]`,
          `allowlist=[${row.allowlistRoles.join(",")}]`,
          row.docOnlyRoles.length ? `DOC-ONLY=[${row.docOnlyRoles.join(",")}]` : "covered",
          `auth=${row.authAccount}`,
        ].join("  "),
      );
    }
    if (unreadable) console.log(`\n${unreadable} account(s) could not be read, so what covers them is not known. Run this again.`);
    console.log(
      docOnly.length
        ? `\n${docOnly.length} account(s) hold admin/ops only through their users doc. Grant a custom claim (or add to BLUEPRINT_ADMIN_EMAIL_ALLOWLIST) for legitimate operators, remove the field for everyone else, then set BLUEPRINT_ADMIN_ROLE_DOC_FALLBACK=0.`
        : "\nNo doc-only grants. BLUEPRINT_ADMIN_ROLE_DOC_FALLBACK=0 is safe.",
    );
  }
  process.exit(docOnly.length ? 2 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
