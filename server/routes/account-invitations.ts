import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { AccountInvitationError, invitationAccountExists, redeemAccountInvitation, requestAccountInvitationAgain, resolveAccountInvitation } from "../utils/accountInvitations";
import { createRateLimitRedisStore } from "../utils/rate-limit-redis";

const router = Router();
router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); res.setHeader("Referrer-Policy", "no-referrer"); next(); });
router.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, store: createRateLimitRedisStore("rl:account-invitations:") }));
const tokenSchema = z.string().min(1).max(4000);
const redeemSchema = z.object({ invitation: tokenSchema, mode: z.enum(["link", "google"]), acceptedTerms: z.literal(true) }).strict();
const handleError = (error: unknown, res: any) => {
  if (error instanceof AccountInvitationError) return res.status(error.status).json({ error: error.message, code: error.code });
  if (error instanceof z.ZodError) return res.status(400).json({ error: "Use a valid invitation and account details." });
  return res.status(503).json({ error: "Account invitations are temporarily unavailable. Please try again." });
};
router.post("/inspect", async (req, res) => {
  try {
    const { email, name, organization, workspaceType, returnTo } =
      await resolveAccountInvitation(tokenSchema.parse(req.body?.invitation));
    // A used invitation: the page offers sign-in, not the create form (stress test, 2026-12-08).
    return res.json({ email, name, organization, workspaceType, returnTo, accountExists: await invitationAccountExists(email) });
  }
  catch (error) { return handleError(error, res); }
});
router.post("/redeem", async (req, res) => {
  try { const input = redeemSchema.parse(req.body); return res.json(await redeemAccountInvitation(input.invitation, input.mode)); }
  catch (error) { return handleError(error, res); }
});
/**
 * "Email me a new link" on an invitation that lapsed or was used: the same answer for any invitation, and the same limit
 * as the other link requests (five a minute from one client; one email per address in five minutes).
 */
export const NEW_INVITATION_LINK_ANSWER = { ok: true,
  message: "If the address on this invitation is still approved, check its inbox for a new link. If it does not arrive, contact hello@tryblueprint.io." };
const renewLimiter = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: true, legacyHeaders: false,
  store: createRateLimitRedisStore("rl:account-invitations-renew:"),
  message: { error: "Too many tries in a short time. Wait a minute and try again.", code: "rate_limited" } });
router.post("/renew", renewLimiter, async (req, res) => {
  try {
    await requestAccountInvitationAgain(z.object({ invitation: tokenSchema }).strict().parse(req.body).invitation);
    return res.status(202).json(NEW_INVITATION_LINK_ANSWER);
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: "Use a valid invitation." });
    return res.status(503).json({ error: "The link could not be sent. Try again shortly.", code: "invitation_request_unavailable" });
  }
});
export default router;
