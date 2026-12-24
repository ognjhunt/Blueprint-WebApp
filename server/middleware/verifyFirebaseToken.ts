import type { NextFunction, Request, Response } from "express";

import { authAdmin } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { isBadCredential, SIGN_IN_UNAVAILABLE } from "../utils/signInCheck";

export default async function verifyFirebaseToken(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization ?? "";
  const [scheme, token] = authHeader.split(" ");

  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Please sign in again." });
  }

  const localRouteProofToken = String(
    process.env.BLUEPRINT_LOCAL_WEBAPP_ROUTE_PROOF_AUTH_TOKEN || "",
  ).trim();
  if (
    localRouteProofToken &&
    token === localRouteProofToken &&
    process.env.NODE_ENV !== "production"
  ) {
    res.locals.firebaseUser = {
      uid: "local-webapp-route-proof",
      aud: "local-webapp-route-proof",
      auth_time: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 300,
      firebase: { identities: {}, sign_in_provider: "custom" },
      iat: Math.floor(Date.now() / 1000),
      iss: "local-webapp-route-proof",
      role: "local_route_proof",
      localRouteProof: true,
      sub: "local-webapp-route-proof",
    };
    return next();
  }

  if (!authAdmin) {
    return res.status(503).json({ error: SIGN_IN_UNAVAILABLE });
  }

  try {
    // The emulator checks account state automatically; production does so only
    // with this flag. Disabled/deleted accounts and revoked sessions must lose
    // access even while their formerly valid ID token has not expired.
    const decodedToken = await authAdmin.verifyIdToken(token, true);
    res.locals.firebaseUser = decodedToken;
    return next();
  } catch (error) {
    if (isBadCredential(error)) return res.status(401).json({ error: "Your sign-in has expired." });
    // A 503 keeps the page the person has open, and they are not admitted either way. The code only: no detail.
    logger.warn({ code: (error as { code?: string })?.code }, "Sign-in could not be checked");
    return res.status(503).json({ error: SIGN_IN_UNAVAILABLE });
  }
}

export async function optionallyVerifyFirebaseToken(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (!req.headers.authorization) {
    return next();
  }
  return verifyFirebaseToken(req, res, next);
}
