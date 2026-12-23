import { createHmac } from "node:crypto";

const SUBJECT_KEY_LABEL = "blueprint.durable-daily-caps.subject.v1";

function subjectSecret(env: NodeJS.ProcessEnv): string {
  // Reuses the server's existing signing secret, domain-separated below, so no
  // new secret has to be provisioned. Without one, production refuses rather
  // than keying subjects with a guessable constant.
  const secret = env.BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET?.trim()
    || env.BLUEPRINT_SESSION_UI_TOKEN_SECRET?.trim()
    || env.PIPELINE_SYNC_TOKEN?.trim();
  if (secret) return secret;
  if (env.NODE_ENV === "production") throw new Error("daily_cap_subject_secret_required");
  return "blueprint-durable-daily-caps-dev-secret";
}

/** HMAC of a subject under a key derived for this purpose only. */
export function dailyCapSubjectKey(capName: string, subject: string, env: NodeJS.ProcessEnv = process.env): string {
  const key = createHmac("sha256", subjectSecret(env)).update(SUBJECT_KEY_LABEL).digest();
  return createHmac("sha256", key).update(`${capName}\u0000${subject}`).digest("hex").slice(0, 40);
}
