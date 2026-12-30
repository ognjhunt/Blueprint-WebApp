import { createHash } from "node:crypto";
import { Router, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { BRAND } from "../../client/src/data/brand";
import { COMPANY } from "../../client/src/data/company";
import { authReturnPath } from "../../client/src/lib/authReturnPath";
import { authAdmin } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { mailboxSubject } from "../utils/betaAbuseCaps";
import { privateEmailAvailable, sendEmail } from "../utils/email";
import { createRateLimitRedisStore } from "../utils/rate-limit-redis";
import { verifySiteClaimToken } from "../utils/request-review-auth";
import { verificationEmail } from "../utils/verificationEmail";

const input = z.object({ returnTo: z.string().min(1).max(4020).optional() }).strict();
const throttle: RequestHandler = (_req, res) => {
  res.status(429).json({ error: "Please wait before requesting another verification email." });
};
const unavailable = { error: "Could not send a verification email. Please try again." };
type ClaimMatches = (requestId: string, uid: string, email: string) => Promise<boolean>;

/** Mounted behind the workspace's CSRF and revocation checks, before setup or a verified address is required. */
export function verificationEmailRouter(claimMatches: ClaimMatches) {
  const router = Router();
  router.post("/", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  }, rateLimit({
    windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, handler: throttle,
    store: createRateLimitRedisStore("rl:verify-email-ip:"),
  }), rateLimit({
    windowMs: 60 * 60 * 1000, limit: 3, standardHeaders: false, legacyHeaders: false, handler: throttle,
    keyGenerator: (_req, res) => createHash("sha256").update(mailboxSubject(res.locals.firebaseUser?.email ?? "")).digest("hex"),
    store: createRateLimitRedisStore("rl:verify-email-mailbox:"),
  }), async (req, res) => {
    const auth = res.locals.firebaseUser;
    if (!auth?.uid || !auth.email || auth.localRouteProof) return res.status(401).json({ error: "Please sign in again." });
    const parsed = input.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid verification request." });
    const { uid, email } = auth;
    const { returnTo } = parsed.data;
    const claim = returnTo?.match(/^\/claim\/([a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+)\?auto=1$/);
    if (returnTo && !authReturnPath(returnTo) && claim?.[0] !== returnTo)
      return res.status(400).json({ error: "Invalid verification destination." });

    try {
      const admin = authAdmin;
      if (!admin || !privateEmailAvailable()) return res.status(503).json(unavailable);
      const permitted = async () => {
        const account = await admin.getUser(uid);
        if (account.disabled || account.emailVerified || account.email !== email) return false;
        if (!claim) return true;
        const payload = verifySiteClaimToken(claim[1]);
        return !!payload && await claimMatches(payload.requestId, uid, email.toLowerCase());
      };
      if (!await permitted()) return res.status(403).json({ error: "Check your account and sign in again." });
      const url = returnTo ? BRAND.origin + returnTo : undefined;
      const link = await admin.generateEmailVerificationLink(email, url ? { url, handleCodeInApp: false } : undefined);
      // Recheck permission after the mail queue, with test-inbox forwarding and recipient logging disabled.
      const sent = await sendEmail({ to: email, ...verificationEmail(link, url),
        fromName: BRAND.name, fromEmail: COMPANY.contacts.hello, replyTo: COMPANY.contacts.support,
        privateRecipient: permitted });
      if (sent.sent) return res.json({ ok: true });
    } catch {
      // Provider errors can include an address or code. Never return or log them or retry an uncertain delivery.
      logger.warn({ event: "verification_email_unconfirmed" }, "Email verification delivery could not be confirmed");
    }
    return res.status(503).json(unavailable);
  });
  return router;
}
