/** One private inventory per deployment company. The ordinary company, job and profile
 * views never read this collection. It is server-only under the Firestore default deny.
 * Account erasure must include companyStations keyed by company ID or matching ownerUid.
 */
import { z } from "zod";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { stationConfigSchema, type PrivateStation } from "../../client/src/lib/companyStation";
import { companyMaySeeJobs } from "./companyTerms";
import { accessRecordId } from "./robotTeamEarlyAccess";
import { internalTestCompanyId } from "./internalTestCompany";

export const COMPANY_STATIONS = "companyStations";
const HISTORY_LIMIT = 24;
const version = z.number().int().positive().safe();
const storedStation = z.object({
  ownerUid: z.string().min(1),
  version,
  attachToReports: z.boolean(),
  revisions: z.array(z.object({ version, atIso: z.string().datetime(), config: stationConfigSchema }).strict()).max(HISTORY_LIMIT),
}).strict();
type Stored = z.infer<typeof storedStation>;
const denied = () => Object.assign(new Error("Use your approved company's verified account and accept the current terms."), { status: 403 });

/** Recheck access inside the write transaction, including binding the signer to this account. */
async function readForOwner(tx: FirebaseFirestore.Transaction, companyId: string, uid: string): Promise<Stored | null> {
  if (!dbAdmin || !uid || companyId === internalTestCompanyId()) throw denied();
  const access = (await tx.get(dbAdmin.collection("robotTeamAccess").doc(companyId))).data();
  if (!access || !companyMaySeeJobs(access) || access.termsAcceptedByUid !== uid
    || typeof access.email !== "string" || accessRecordId(access.email) !== companyId) throw denied();
  const current = await tx.get(dbAdmin.collection(COMPANY_STATIONS).doc(companyId));
  if (!current.exists) return null;
  const stored = storedStation.safeParse(current.data());
  if (!stored.success || stored.data.ownerUid !== uid || (stored.data.revisions.length
    ? stored.data.revisions.at(-1)?.version !== stored.data.version : stored.data.attachToReports)) throw denied();
  return stored.data;
}

/** A clear forgets all revisions but keeps the counter so older shift references can never point to a new setup. */
export async function companyStation(caller: { uid: string; email: string; verified: boolean; role: string },
  input?: PrivateStation): Promise<PrivateStation> {
  if (!caller.verified || caller.role !== "robot_team" || !caller.email) throw denied();
  if (!dbAdmin) throw new Error("Station store unavailable");
  const ref = dbAdmin.collection(COMPANY_STATIONS).doc(accessRecordId(caller.email));
  return dbAdmin.runTransaction(async tx => {
    const existing = await readForOwner(tx, ref.id, caller.uid);
    const revisions = existing?.revisions ?? [];
    const current: PrivateStation = { version: existing?.version ?? 0, config: revisions.at(-1)?.config ?? null,
      attachToReports: existing?.attachToReports ?? false };
    if (!input) return current;
    if (input.version !== current.version)
      throw Object.assign(new Error("This station changed. Reload it to see the latest version."), { status: 409 });
    if (current.attachToReports === input.attachToReports && JSON.stringify(current.config) === JSON.stringify(input.config)) return current;
    const next = current.version + 1;
    const history = input.config ? [...revisions, { version: next, atIso: new Date().toISOString(), config: input.config }].slice(-HISTORY_LIMIT) : [];
    tx.set(ref, { ownerUid: caller.uid, version: next, attachToReports: input.attachToReports, revisions: history });
    return { ...input, version: next };
  });
}

/** The revision is internal to Fullshift. A missing station, disabled link or failed read
 * must never prevent the parties from recording an otherwise authorized shift. */
export async function stationRevisionForReport(tx: FirebaseFirestore.Transaction,
  { companyId, uid }: { companyId: string; uid?: string }): Promise<number | undefined> {
  if (!uid) return undefined;
  try {
    const station = await readForOwner(tx, companyId, uid);
    return station?.attachToReports ? station.version : undefined;
  } catch { return undefined; }
}
