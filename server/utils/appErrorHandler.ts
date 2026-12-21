/**
 * The app's last error handler. A browser never sees an exception's own text (it reaches forms word for word): one plain
 * sentence instead, and the cause stays in the log.
 */
import type { NextFunction, Request, Response } from "express";
import { attachRequestMeta, logger } from "../logger";
import { loggedRequestPath } from "./blueprintWorkLogPrivacy";

export function appErrorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  const status = err.status || err.statusCode || 500;
  const theirs = status >= 400 && status < 500;
  const message = status === 413 ? "That was too large to send."
    : theirs ? "We could not read that request." : "Something went wrong on our side. Please try again.";

  if (!res.headersSent) {
    res.status(status).json({ message });
  }

  const meta = attachRequestMeta({
    requestId: res.locals?.requestId,
    method: req.method,
    path: loggedRequestPath(req.originalUrl || req.url),
    status,
  });
  if (!theirs) return logger.error({ ...meta, err }, "Unhandled application error");
  // A body reader's error carries what was sent, in its `body` and quoted in its message: only its kind is logged.
  logger.warn(typeof err.type === "string" ? { ...meta, reason: err.type } : { ...meta, err }, "Request refused");
}
