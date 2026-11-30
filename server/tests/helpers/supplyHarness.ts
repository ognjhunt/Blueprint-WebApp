/**
 * The offline harness of the supply tests (owner, 2026-11-30: make it much easier for deployment companies to find real,
 * validated jobs): the real site-worlds routes against the fake Firestore, a described job posted from its description
 * (`described-job.test.ts`'s fixture), approved companies and their sign-in. The caller mocks the modules (vitest hoists
 * `vi.mock` only from the test file itself) with `supplyMocks` below and passes its own seams.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { sharedFakeFirestoreState as state } from "./fake-firestore";
import { currentTermsAcceptance } from "./sharedJob";

export const AT = "2026-11-29T10:00:00.000Z";
export const V7 = "2026-11-29.v7";
export const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
export const SITE = { name: "ZEBRAPLANT Foods", address: "77 QUOKKA Lane, Austin", email: "owner@site-plant.example" };
export const SENTENCE = "Stack 12 kg cartons onto the pallet at the end of the line.";

export type Seams = { tokens: Map<string, { uid: string; email: string }> };

export function company(tag: string, extra: Record<string, unknown> = {}) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-${tag}`, name: `Person ${tag}`,
    email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: true, appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z", ...extra };
}

/** A job posted from its description, in Austin, Texas, under the v7 statement, its poster proven unless `unproven`. */
export async function describedJobRecord(id: string, extra: Record<string, unknown> = {}, options: { unproven?: boolean; sentence?: string } = {}) {
  const [{ buildJobSharedListing }, { posterEmailKey }] = await Promise.all([import("../../utils/jobSharedListing"), import("../../utils/sitePoster")]);
  return {
    requestId: id,
    contact: { email: `encrypted:${SITE.email}`, company: `encrypted:${SITE.name}` },
    contactEmail: SITE.email,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteName: `encrypted:${SITE.address}`,
      siteLocation: `encrypted:${SITE.address}`, siteLocationMetadata: { formattedAddress: `encrypted:${SITE.address}`, country: "encrypted:US",
        state: "encrypted:Texas", city: "encrypted:Austin" },
      description_authority: { granted: true, statement_version: V7, recorded_at_iso: AT }, consent_attestation: null },
    public_task_listing: buildJobSharedListing({ taskStatement: options.sentence ?? "Stack cartons onto the pallet", atIso: AT,
      descriptionStatementVersion: V7 }),
    poster_email_key: posterEmailKey(SITE.email),
    ...(options.unproven ? {} : { poster_email_proof: { key: posterEmailKey(SITE.email), proven_at_iso: AT } }),
    ...extra,
  };
}

/** Put a described job and its brief in the store. */
export async function putDescribedJob(id: string, extra: Record<string, unknown> = {}, options: { unproven?: boolean; sentence?: string } = {}) {
  state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary: options.sentence ?? SENTENCE, confirmedAtIso: AT });
  state.docs.set(`inboundRequests/${id}`, await describedJobRecord(id, extra, options));
}

export function putCompanies(...records: Array<Record<string, any>>) {
  for (const record of records) state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
}

/** The app with the routes the supply tests call, listening on a free port. */
export async function startApp(): Promise<{ server: Server; base: string }> {
  const [{ default: worldsRouter }, { default: briefRouter }] = await Promise.all([import("../../routes/site-worlds"),
    import("../../routes/site-task-brief")]);
  const app = express();
  app.use(express.json());
  app.use("/api/site-worlds", worldsRouter);
  app.use("/api/site-task-brief", briefRouter);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  return { server, base: `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}` };
}

export function signInWith(seams: Seams, record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}

export const CSRF = { "content-type": "application/json", cookie: "csrf_token=supply-test", "x-csrf-token": "supply-test" };
