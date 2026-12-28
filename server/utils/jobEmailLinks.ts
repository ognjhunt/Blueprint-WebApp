import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { checkEmail } from "../../client/src/lib/emailAddress";
import { appOrigin } from "./appOrigin";
import { decryptBoundFieldValue, encryptBoundFieldValue } from "./field-encryption";
import { screened } from "./jobAdvice";

export const jobLinkCollection = "privateJobEmailLinks";
export const jobCheckLifetime = 365 * 86_400_000;
export const linkRequest = z.strictObject({
  label: z.string().trim().min(1).max(120).regex(/^[^\x00-\x1f]+$/),
  recipients: z.array(z.string().trim().toLowerCase().max(320).refine(value => checkEmail(value).ok))
    .min(1).max(25).refine(list => new Set(list).size === list.length),
  destination: z.enum(["home", "post"]),
  suggestion: z.string().trim().max(1000).refine(screened).optional(),
}).refine(input => !input.suggestion || input.destination === "post");

export const linkKey = (token: string) => createHash("sha256").update(token).digest("hex");
const binding = (id: string) => jobLinkCollection + "/" + id;

// One random link per intended delivery, even for two messages to the same
// recipient. Issuance does not send anything or establish delivery/consent.
export async function createJobEmailLinks(input: z.infer<typeof linkRequest>) {
  if (!dbAdmin) throw new Error("Link storage unavailable");
  const store = dbAdmin.collection(jobLinkCollection);
  const batch = dbAdmin.batch();
  const createdAt = Date.now();
  const expires_at = new Date(createdAt + jobCheckLifetime);
  const links = await Promise.all(input.recipients.map(async recipient => {
    const token = randomBytes(24).toString("hex");
    const id = linkKey(token);
    const sealed = await encryptBoundFieldValue(JSON.stringify({ recipient, label: input.label }), binding(id));
    batch.create(store.doc(id), { createdAt, expires_at, sealed });
    const url = new URL(input.destination === "home" ? "/" : "/post", appOrigin());
    const hash = new URLSearchParams({ "job-email": token });
    if (input.suggestion) hash.set("job", input.suggestion);
    url.hash = hash.toString();
    return url.href;
  }));
  await batch.commit();
  return { links };
}

async function activeLink(id: string) {
  if (!dbAdmin || !/^[a-f0-9]{64}$/.test(id)) return null;
  const data = (await dbAdmin.collection(jobLinkCollection).doc(id).get()).data();
  return data && data.createdAt > Date.now() - jobCheckLifetime ? data : null;
}

// A click confers no access. Resolve only when a screened check is submitted.
// An unknown or expired reference behaves just like an ordinary check.
export async function resolveJobEmailLink(token?: string) {
  if (!token || !/^[a-f0-9]{48}$/.test(token)) return {};
  const emailRef = linkKey(token);
  return await activeLink(emailRef) ? { emailRef, viaEmail: true } : {};
}

// The sealed half of a link's record, for staff reads only.
export async function linkDetails(id: string, sealed: Parameters<typeof decryptBoundFieldValue>[0]): Promise<{ recipient: string; label: string }> {
  const { recipient, label } = JSON.parse(await decryptBoundFieldValue(sealed, binding(id)));
  return { recipient, label };
}

// Only verified staff opening one check can make this join.
export async function originalRecipient(id: string) {
  const link = await activeLink(id);
  if (!link) return null;
  return { ...await linkDetails(id, link.sealed), createdAt: link.createdAt, reference: id.slice(0, 12) };
}
