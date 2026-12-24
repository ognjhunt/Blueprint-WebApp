import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Resend, type Attachment, type Tag } from "resend";
import { logger } from "../logger";
import { BRAND } from "../../client/src/data/brand";

interface SendEmailOptions {
  /** Recheck private permission after waiting for a provider slot. Exclude the recipient from logs and redirects. */
  privateRecipient?: () => Promise<boolean>;
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  fromEmail?: string;
  fromName?: string;
  sendGridCategories?: string[];
  sendGridCustomArgs?: Record<string, string>;
  attachments?: Attachment[];
  /**
   * Sent to Resend as the `Idempotency-Key` header (1 to 256 characters).
   * Resend keeps a key for 24 hours and answers a repeat of the same request
   * with its first answer instead of sending again; the same key with a
   * different body is refused (409 invalid_idempotent_request).
   * Source: https://resend.com/docs/dashboard/emails/idempotency-keys, read
   * 2026-11-10; the installed SDK (resend 6.28.1) sets the header from
   * `emails.send(payload, { idempotencyKey })`.
   */
  idempotencyKey?: string;
}

/**
 * How a failed send may be followed up.
 * - transient: refused, nothing was sent; the same request can succeed later.
 * - permanent: refused, nothing was sent; the same request would be refused again.
 * - unknown: the email may have been sent. Only a repeat that carries the same
 *   idempotency key, inside the provider's window, cannot send it twice.
 */
export type EmailFailureClass = "transient" | "permanent" | "unknown";

export type SendEmailResult = {
  sent: boolean;
  provider: "resend" | null;
  messageId: string | null;
  error?: unknown;
  /** Absent on legacy callers; unknown never authorizes a retry without the same idempotency key. */
  outcome?: "not_sent" | "unknown";
  /** Set on every failed Resend send, from RESEND_FAILURE_TABLE. */
  failure?: EmailFailureClass;
  /** Stopped here because the recipient check said no. The provider was never asked. */
  withheld?: true;
};

/**
 * The one table of how a failed Resend send is classified. The first matching
 * row wins. `status` and `name` are the `statusCode` and `name` of Resend's
 * error body (https://resend.com/docs/api-reference/errors); the SDK reports a
 * network failure or an unreadable answer with no status.
 */
export const RESEND_FAILURE_TABLE: ReadonlyArray<{
  answer: string;
  failure: EmailFailureClass;
  matches: (status: number | null, name: string, message: string) => boolean;
}> = [
  { answer: "409 concurrent_idempotent_requests: the first request with this key is still running",
    failure: "unknown", matches: (_status, name) => name === "concurrent_idempotent_requests" },
  { answer: "429 rate limit, daily or monthly quota; 409 resource_locked",
    failure: "transient", matches: (status, name) => status === 429 || name === "resource_locked" },
  { answer: "401, 403, or an invalid API key: the account, key or sending domain is at fault, not this message",
    failure: "transient", matches: (status, _name, message) => status === 401 || status === 403
      || (status === 400 && /api key/i.test(message)) },
  { answer: "408, 5xx, no status (network error, timeout), or anything that is not a 4xx refusal",
    failure: "unknown", matches: status => status === null || status === 408 || status < 400 || status >= 500 },
  { answer: "any other 4xx: invalid recipient, rejected payload, or a key already used with a different message",
    failure: "permanent", matches: () => true },
];

export function classifyResendFailure(
  error: { statusCode?: unknown; name?: unknown; message?: unknown } | null | undefined,
): EmailFailureClass {
  const status = typeof error?.statusCode === "number" && Number.isFinite(error.statusCode) ? error.statusCode : null;
  const name = String(error?.name || "");
  const message = String(error?.message || "");
  return RESEND_FAILURE_TABLE.find(row => row.matches(status, name, message))!.failure;
}

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function redactEmails(value: string) {
  return value.replace(EMAIL_PATTERN, "[REDACTED_EMAIL]");
}

function emailDomain(value?: string) {
  if (!value) {
    return null;
  }
  const match = value.match(EMAIL_PATTERN)?.[0];
  const domain = match?.split("@").pop()?.trim().toLowerCase();
  return domain || null;
}

function serializeEmailError(error: unknown) {
  const errorObj = error instanceof Error ? error : new Error(String(error));
  return {
    name: errorObj.name,
    message: redactEmails(errorObj.message).slice(0, 500),
  };
}

function buildEmailLogContext({
  event,
  provider,
  to,
  subject,
  text,
  html,
  replyTo,
  attachments,
  sendGridCategories,
  sendGridCustomArgs,
}: SendEmailOptions & { event: string; provider: "resend" | "none" }) {
  return {
    event,
    provider,
    recipientDomain: emailDomain(to),
    replyToDomain: emailDomain(replyTo),
    subjectLength: subject.length,
    textLength: text.length,
    htmlLength: html?.length ?? 0,
    hasText: text.length > 0,
    hasHtml: Boolean(html),
    attachmentCount: attachments?.length ?? 0,
    categoryCount: sendGridCategories?.length ?? 0,
    tagKeys: Object.keys(sendGridCustomArgs ?? {}).sort(),
  };
}

export type CityLaunchSenderVerificationStatus =
  | "verified"
  | "unverified"
  | "unknown"
  | "unset";

export type CityLaunchSenderStatus = {
  fromEmail: string | null;
  fromName: string;
  replyTo: string | null;
  source: "blueprint_city_launch" | "resend_default" | null;
  verificationStatus: CityLaunchSenderVerificationStatus;
};

export type CityLaunchSenderOperationalState = {
  capability: "ready" | "warning" | "blocked";
  transport: ReturnType<typeof getEmailTransportStatus>;
  sender: CityLaunchSenderStatus;
  blockers: string[];
  warnings: string[];
};

function getResendApiKey() {
  const configured = process.env.RESEND_API_KEY?.trim();
  if (configured) return configured;

  const secretFile = process.env.RESEND_API_KEY_FILE?.trim()
    || (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test"
      ? join(homedir(), ".blueprint-secrets", "resend_api_key")
      : "");
  if (!secretFile) return "";
  try {
    return readFileSync(secretFile, "utf8").trim();
  } catch {
    return "";
  }
}

function getResendConfig() {
  const apiKey = getResendApiKey();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || "";
  const fromName = process.env.RESEND_FROM_NAME?.trim() || BRAND.name;

  return {
    enabled: Boolean(apiKey || fromEmail),
    configured: Boolean(apiKey && fromEmail),
    apiKey,
    fromEmail,
    fromName,
  };
}

export function getEmailTransportStatus() {
  const resend = getResendConfig();

  return {
    enabled: resend.enabled,
    configured: resend.configured,
    provider: resend.configured ? "resend" : null,
  };
}

export function getCityLaunchSenderStatus(): CityLaunchSenderStatus {
  const configuredCityFromEmail = process.env.BLUEPRINT_CITY_LAUNCH_FROM_EMAIL?.trim() || "";
  const resendDefaultFromEmail = process.env.RESEND_FROM_EMAIL?.trim() || "";
  const fromEmail = configuredCityFromEmail || resendDefaultFromEmail || null;
  const fromName =
    process.env.BLUEPRINT_CITY_LAUNCH_FROM_NAME?.trim()
    || process.env.RESEND_FROM_NAME?.trim()
    || `${BRAND.name} City Launch`;
  const replyTo =
    process.env.BLUEPRINT_CITY_LAUNCH_REPLY_TO?.trim()
    || process.env.BLUEPRINT_FOUNDER_EMAIL?.trim()
    || fromEmail;
  const verificationState = (process.env.BLUEPRINT_CITY_LAUNCH_SENDER_VERIFICATION?.trim() || "")
    .toLowerCase();

  let verificationStatus: CityLaunchSenderVerificationStatus = "unset";
  if (verificationState === "verified") {
    verificationStatus = "verified";
  } else if (verificationState === "unverified") {
    verificationStatus = "unverified";
  } else if (fromEmail) {
    verificationStatus = "unknown";
  }

  return {
    fromEmail,
    fromName,
    replyTo: replyTo || null,
    source: configuredCityFromEmail
      ? "blueprint_city_launch"
      : resendDefaultFromEmail
        ? "resend_default"
        : null,
    verificationStatus,
  };
}

export function getCityLaunchSenderOperationalState(): CityLaunchSenderOperationalState {
  const transport = getEmailTransportStatus();
  const sender = getCityLaunchSenderStatus();
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (!transport.configured) {
    blockers.push("Email transport is not configured for real city-launch sends.");
  }

  if (!sender.fromEmail) {
    blockers.push(
      "City-launch sender email is not configured. Set BLUEPRINT_CITY_LAUNCH_FROM_EMAIL or RESEND_FROM_EMAIL.",
    );
  }

  if (sender.verificationStatus === "unverified") {
    blockers.push(
      `City-launch sender ${sender.fromEmail || "unknown"} is explicitly marked unverified in BLUEPRINT_CITY_LAUNCH_SENDER_VERIFICATION.`,
    );
  } else if (sender.verificationStatus !== "verified") {
    warnings.push(
      "Sender verification cannot be proven programmatically from env state. Confirm the configured city-launch sender/domain is verified in the active mail provider before claiming outward launchability.",
    );
  }

  return {
    capability: blockers.length > 0 ? "blocked" : warnings.length > 0 ? "warning" : "ready",
    transport,
    sender,
    blockers,
    warnings,
  };
}

function resendTags(categories?: string[], customArgs?: Record<string, string>): Tag[] {
  const values = new Map<string, string>();
  if (categories?.length) values.set("category", categories[0]);
  for (const [name, value] of Object.entries(customArgs ?? {})) values.set(name, value);
  // Resend only accepts ASCII alphanumerics, underscores, and dashes in tags.
  // Do not silently alter correlation IDs: omit invalid tags and log their keys.
  const tags: Tag[] = [];
  for (const [name, value] of values) {
    if (/^[A-Za-z0-9_-]{1,256}$/.test(name) && /^[A-Za-z0-9_-]{1,256}$/.test(value)) {
      tags.push({ name, value });
    } else {
      logger.warn({ event: "email_tag_omitted", tagKey: name }, "Invalid Resend tag omitted");
    }
  }
  return tags;
}

/**
 * Resend's free plan has a hard daily and monthly send quota. A quota
 * rejection is a 429 whose error name says "quota"; every send after it fails
 * until the window resets, so it is an outage, not a single bad message.
 */
export function isResendQuotaError(
  error: { name?: unknown; message?: unknown; statusCode?: unknown } | null | undefined,
): boolean {
  if (!error) return false;
  const name = String(error.name || "").toLowerCase();
  const message = String(error.message || "").toLowerCase();
  return name.includes("quota") || (error.statusCode === 429 && message.includes("quota"));
}

function reportResendQuotaExhausted(reason: string) {
  logger.error(
    { event: "email_quota_exhausted", provider: "resend", reason },
    "Resend send quota exhausted; outbound email is failing until the quota resets or the plan is upgraded",
  );
  void import("./opsProcessAlerts")
    .then(({ sendRateLimitedOpsAlert }) => sendRateLimitedOpsAlert(
      "resend_quota_exhausted",
      [
        ":rotating_light: Fullshift email: Resend send quota exhausted",
        `- Reason: ${reason}`,
        "- Customer and ops email is failing until the quota resets. Upgrade the Resend plan (docs/runbooks/resend-email.md).",
      ].join("\n"),
    ))
    .catch(() => undefined);
}

/**
 * The longest one request to Resend may take (audit R1, 2026-12-02). The SDK sets no limit and Node's fetch waits up
 * to 300 seconds for an answer, so one hung connection held every customer email behind it. A request cut here may
 * still have reached Resend, so its outcome is unknown: the outbox sends it again under the same idempotency key,
 * which Resend answers with its first answer instead of sending twice, and a caller with no key does not send again.
 */
export const RESEND_REQUEST_TIMEOUT_MS = 15_000;

/**
 * How many requests a second this process makes to Resend. Resend limits a team, across all its API keys, to 10 a
 * second by default and answers the rest with 429 (https://resend.com/docs/api-reference/rate-limit, read
 * 2026-12-02); a refused outbox row waits out its backoff, nothing sent. Two a second leaves room for every other
 * sender on the team. RESEND_MAX_REQUESTS_PER_SECOND changes it, 0 turns it off; tests are not paced unless they set it.
 */
export function resendRequestsPerSecond(): number {
  const raw = process.env.RESEND_MAX_REQUESTS_PER_SECOND?.trim();
  if (!raw) return process.env.NODE_ENV === "test" ? 0 : 2;
  const value = Number(raw);
  if (value === 0) return 0;
  return Number.isFinite(value) && value > 0 ? Math.min(value, 100) : 2;
}

let nextResendRequestAtMs = 0;

/** Waits for this process's next turn to call Resend, so requests start at most `resendRequestsPerSecond` a second. */
async function waitForResendTurn(): Promise<void> {
  const perSecond = resendRequestsPerSecond();
  if (perSecond <= 0) return;
  const nowMs = Date.now();
  const startAtMs = Math.max(nowMs, nextResendRequestAtMs);
  nextResendRequestAtMs = startAtMs + 1000 / perSecond;
  if (startAtMs > nowMs) await new Promise(resolve => setTimeout(resolve, startAtMs - nowMs));
}

async function sendViaResend({
  to,
  subject,
  text,
  html,
  replyTo,
  fromEmail,
  fromName,
  sendGridCategories,
  sendGridCustomArgs,
  attachments,
  idempotencyKey, privateRecipient,
}: SendEmailOptions): Promise<SendEmailResult> {
  const config = getResendConfig();
  if (!config.configured) {
    return { sent: false, provider: null, messageId: null };
  }

  try {
    const resend = new Resend(config.apiKey);
    await waitForResendTurn();
    if (privateRecipient) {
      const permitted = await privateRecipient();
      if (!permitted || !privateEmailAvailable()) {
        return { sent: false, provider: null, messageId: null, outcome: "not_sent", failure: "transient",
          ...(permitted ? {} : { withheld: true as const }) };
      }
    }
    // The SDK hands these options to fetch, so the signal closes the connection when time runs out. The race is what
    // bounds the wait, whatever a later SDK does with the signal; the timer is cleared as soon as either side answers.
    const controller = new AbortController();
    const requestOptions = { ...(idempotencyKey ? { idempotencyKey } : {}), signal: controller.signal };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<"timed_out">(resolve => {
      timer = setTimeout(() => { resolve("timed_out"); controller.abort(); }, RESEND_REQUEST_TIMEOUT_MS);
    });
    let answer: Awaited<ReturnType<typeof resend.emails.send>> | "timed_out";
    try {
      answer = await Promise.race([resend.emails.send({
        from: `${fromName || config.fromName} <${fromEmail || config.fromEmail}>`,
        to,
        replyTo,
        subject,
        text,
        html,
        attachments,
        tags: resendTags(sendGridCategories, sendGridCustomArgs),
      }, requestOptions), timedOut]);
    } finally {
      clearTimeout(timer);
    }
    if (answer === "timed_out") {
      logger.error({
        ...buildEmailLogContext({ event: "email_dispatch_failed", provider: "resend",
          to: privateRecipient ? "" : to, subject, text, html, replyTo, attachments, sendGridCategories, sendGridCustomArgs }),
        failureReason: "provider_timeout",
        timeoutMs: RESEND_REQUEST_TIMEOUT_MS,
        outcome: "unknown",
        failure: "unknown",
      }, "Resend did not answer in time");
      return { sent: false, provider: "resend", messageId: null,
        error: new Error(`Resend did not answer within ${RESEND_REQUEST_TIMEOUT_MS / 1000} seconds`),
        outcome: "unknown", failure: "unknown" };
    }
    const { data, error } = answer;
    if (error || !data?.id) {
      // The SDK converts transport exceptions to error objects with a null
      // statusCode. Only an explicit 4xx rejection proves non-acceptance;
      // 5xx, an unreadable response, and missing receipts remain ambiguous.
      const status = error?.statusCode;
      const failure = classifyResendFailure(error);
      const rejected = failure !== "unknown";
      const quota = isResendQuotaError(error);
      if (quota) reportResendQuotaExhausted(String(error?.name || "quota_exceeded"));
      logger.error({
        ...buildEmailLogContext({ event: "email_dispatch_failed", provider: "resend",
          to: privateRecipient ? "" : to, subject, text, html, replyTo, attachments, sendGridCategories, sendGridCustomArgs }),
        // Preserve the failure event without logging a raw provider payload,
        // which may echo recipient details or message content.
        failureReason: quota ? "provider_quota_exceeded"
          : status === 429 ? "provider_rate_limited"
            : rejected ? "provider_rejected" : "provider_acknowledgement_unavailable",
        providerStatus: typeof status === "number" ? status : null,
        outcome: rejected ? "not_sent" : "unknown",
        failure,
      }, "Failed to send email via Resend");
      return { sent: false, provider: "resend", messageId: null,
        error: new Error(`Resend rejected email: ${error?.message || "missing email ID"}`),
        outcome: rejected ? "not_sent" : "unknown", failure };
    }

    logger.info(
      buildEmailLogContext({
        event: "email_dispatched",
        provider: "resend",
        to: privateRecipient ? "" : to,
        subject,
        text,
        html,
        replyTo,
        attachments,
        sendGridCategories,
        sendGridCustomArgs,
      }),
      "Email accepted by Resend",
    );
    return {
      sent: true,
      provider: "resend",
      messageId: data.id,
    };
  } catch (error) {
    logger.error(
      {
        ...buildEmailLogContext({
          event: "email_dispatch_failed",
          provider: "resend",
          to: privateRecipient ? "" : to,
          subject,
          text,
          html,
          replyTo,
          attachments,
          sendGridCategories,
          sendGridCustomArgs,
        }),
        err: privateRecipient ? undefined : serializeEmailError(error),
      },
      "Failed to send email via Resend",
    );
    return { sent: false, provider: "resend", messageId: null, error, outcome: "unknown", failure: "unknown" };
  }
}

/** The longest a production redirect may be armed for. */
const MAX_TEST_REDIRECT_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

type RedirectWindow =
  | { armed: true; expiresAt: string }
  | { armed: false; reason: string };

/**
 * Decide whether a production redirect is armed, and say why when it is not.
 *
 * Production is where the redirect is both most useful and most dangerous: it
 * is the only place the real pipeline runs, and it is the only place a forgotten
 * redirect silently swallows a real buyer's mail. So arming it there takes a
 * second variable that carries its own deadline.
 *
 * A deadline is a stronger guard than a second boolean would be. A flag depends
 * on someone remembering to unset it, and forgetting is the entire failure mode.
 * A window closes whether or not anyone remembers, and the 14-day ceiling stops
 * the obvious way around it — a date far enough out to be a flag again.
 */
function productionRedirectWindow(now: number): RedirectWindow {
  const raw = process.env.BLUEPRINT_EMAIL_TEST_REDIRECT_UNTIL?.trim();
  if (!raw) {
    return { armed: false, reason: "BLUEPRINT_EMAIL_TEST_REDIRECT_UNTIL is not set" };
  }

  const expiresAt = Date.parse(raw);
  if (Number.isNaN(expiresAt)) {
    return {
      armed: false,
      reason: `BLUEPRINT_EMAIL_TEST_REDIRECT_UNTIL is not a parseable timestamp (${raw})`,
    };
  }

  if (expiresAt <= now) {
    return {
      armed: false,
      reason: `the redirect window closed at ${new Date(expiresAt).toISOString()}`,
    };
  }

  if (expiresAt - now > MAX_TEST_REDIRECT_WINDOW_MS) {
    return {
      armed: false,
      reason: `the redirect window ends ${new Date(expiresAt).toISOString()}, more than 14 days out`,
    };
  }

  return { armed: true, expiresAt: new Date(expiresAt).toISOString() };
}

/**
 * Send everything to one inbox instead of to real people.
 *
 * For exercising a live pipeline end to end without mailing the leads in it.
 * `BLUEPRINT_EMAIL_TEST_REDIRECT=you@example.com` routes every outbound message
 * to that address, whatever the pipeline addressed it to, and stamps the
 * intended recipient into the subject so a full run is still legible in one
 * inbox.
 *
 * Deliberately a redirect rather than a suppression list: a filter that blocks
 * known-internal addresses still sends to everybody it does not recognise,
 * which is the wrong default when the thing being tested is who gets mail.
 *
 * Outside production the target address is enough. In production it must also
 * be armed with an expiry — see `productionRedirectWindow`. An unarmed redirect
 * does not hold mail back; it lets it through to its real recipients and says
 * so loudly, because sending is the system's job and the redirect is the
 * exception. Every send that is redirected in production logs at `warn`, so the
 * one condition under which real recipients are not being reached is visible in
 * a log scan rather than inferable only from an absence.
 */
export function resolveTestRedirect(to: string): { to: string; redirectedFrom?: string } {
  const target = process.env.BLUEPRINT_EMAIL_TEST_REDIRECT?.trim();
  if (!target) return { to };

  const isProduction = process.env.NODE_ENV === "production";
  let redirectWindow: RedirectWindow | null = null;

  if (isProduction) {
    redirectWindow = productionRedirectWindow(Date.now());
    if (!redirectWindow.armed) {
      logger.error(
        { event: "email_test_redirect_not_armed", reason: redirectWindow.reason },
        "BLUEPRINT_EMAIL_TEST_REDIRECT is set in production but not armed; mail is going to its real recipients",
      );
      return { to };
    }
  }

  if (target === to) return { to };

  const context = {
    event: "email_test_redirected",
    originalDomain: to.split("@").pop() ?? null,
  };

  if (redirectWindow?.armed) {
    logger.warn(
      { ...context, redirectExpiresAt: redirectWindow.expiresAt },
      "Outbound production email redirected to the test inbox",
    );
  } else {
    logger.info(context, "Outbound email redirected to the test inbox");
  }

  return { to: target, redirectedFrom: to };
}

// A saved test address alone does not activate a production redirect. Private
// mail is paused for the entire active window and never enters the redirect path.
export function privateEmailAvailable() {
  const redirectActive = !!process.env.BLUEPRINT_EMAIL_TEST_REDIRECT?.trim() &&
    (process.env.NODE_ENV !== "production" || productionRedirectWindow(Date.now()).armed);
  return !redirectActive && getEmailTransportStatus().configured;
}

export async function sendEmail(options: SendEmailOptions): Promise<SendEmailResult> {
  // A passing condition, not a refused address: the caller may try the same letter later.
  if (options.privateRecipient && !privateEmailAvailable()) {
    return { sent: false, provider: null, messageId: null, outcome: "not_sent", failure: "transient" };
  }
  const redirect: ReturnType<typeof resolveTestRedirect> = options.privateRecipient ? { to: options.to } : resolveTestRedirect(options.to);
  const {
    to,
    subject,
    text,
    html,
    replyTo,
    fromEmail,
    fromName,
    sendGridCategories,
    sendGridCustomArgs,
    attachments,
    idempotencyKey,
  } = redirect.redirectedFrom
    ? {
        ...options,
        to: redirect.to,
        // The intended recipient belongs where a tester will see it, not only
        // in a log line they would have to go looking for.
        subject: `[test → ${redirect.redirectedFrom}] ${options.subject}`,
      }
    : options;

  if (!getEmailTransportStatus().configured) {
    // In production an unconfigured transport means mail is silently not
    // going out; that is a warning, not routine information.
    logger[process.env.NODE_ENV === "production" ? "warn" : "info"](
      buildEmailLogContext({
        event: "email_transport_unconfigured",
        provider: "none",
        to,
        subject,
        text,
        html,
        replyTo,
        attachments,
        sendGridCategories,
        sendGridCustomArgs,
      }),
      "Email transport not configured; message not sent",
    );
    return { sent: false, provider: null, messageId: null };
  }

  return sendViaResend({
    privateRecipient: options.privateRecipient,
    to,
    subject,
    text,
    html,
    replyTo,
    fromEmail,
    fromName,
    sendGridCategories,
    sendGridCustomArgs,
    attachments,
    idempotencyKey,
  });
}
