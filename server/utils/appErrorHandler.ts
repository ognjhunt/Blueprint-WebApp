/**
 * The app's last error handler, registered after every route and page so it sees their errors. A browser never sees an exception's own text (it reaches forms word for word): one plain
 * sentence instead, and the cause stays in the log.
 */
import type { NextFunction, Request, Response } from "express";
import { attachRequestMeta, logger } from "../logger";
import { loggedRequestPath } from "./blueprintWorkLogPrivacy";
import { shellFor } from "./publicShell";

/**
 * A person opening a page gets the site's own page, which shows them the way back; a caller gets JSON. An address that
 * cannot be decoded names no page, so it is a 404 like any other unknown address.
 */
async function answer(req: Request, res: Response, status: number, message: string) {
  const page = (req.method === "GET" || req.method === "HEAD") && !/^\/(?:api|v1)(?:\/|$)/i.test(req.path)
    && req.accepts(["html", "json"]) === "html";
  const shell = page ? await shellFor(req.path, req.originalUrl).catch(() => null) : null;
  if (!shell) return void res.status(status).json({ message });
  res.status(status === 400 ? 404 : status).set({ "Cache-Control": status < 500 ? "no-cache" : "no-store",
    "X-Robots-Tag": "noindex, nofollow" }).type("html").send(shell);
}

export function appErrorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  const status = err.status || err.statusCode || 500;
  const theirs = status >= 400 && status < 500;
  const message = status === 413 ? "That was too large to send."
    : theirs ? "We could not read that request." : "Something went wrong on our side. Please try again.";

  if (!res.headersSent) void answer(req, res, status, message);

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
