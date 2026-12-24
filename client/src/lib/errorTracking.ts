import { withCsrfHeader } from "./csrf";
import { sanitizeTelemetry } from "./invitationPrivacy";

/**
 * Error Tracking Service
 *
 * Errors go to Fullshift's own error log (`/api/errors`), sanitized. No
 * third-party error service is loaded (the Sentry loader was removed).
 * The smoke test helper is enabled via VITE_ENABLE_ERROR_TRACKING_SMOKE_TEST.
 */

interface ErrorContext {
  componentStack?: string;
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
  user?: {
    id?: string;
    email?: string;
    username?: string;
  };
  level?: "fatal" | "error" | "warning" | "info" | "debug";
}

interface BreadcrumbData {
  category: string;
  message: string;
  level?: "info" | "warning" | "error";
  data?: Record<string, unknown>;
}

/** The most different errors one page reports: a broken page says enough with these, and each report is a request. */
const REPORTS_PER_PAGE = 10;

class ErrorTrackingService {
  private reported = new Set<string>();
  private isInitialized = false;
  private environment: string = "development";
  private breadcrumbs: BreadcrumbData[] = [];
  private maxBreadcrumbs = 100;
  private errorQueue: Array<{ error: Error; context: ErrorContext }> = [];

  /**
   * Initialize the error tracking service
   */
  init(options?: { environment?: string }) {
    // Under Node (the prerender step renders the app) there is no window and no Vite env.
    if (this.isInitialized || typeof window === "undefined") return;

    this.environment = options?.environment || import.meta.env.MODE || "development";

    // Set up global error handlers
    this.setupGlobalHandlers();

    this.isInitialized = true;

    // Log initialization
    if (this.environment === "development") {
      console.log("[ErrorTracking] Initialized in", this.environment, "mode");
    }

    // Flush any queued errors
    this.flushErrorQueue();
  }

  /**
   * Set up global unhandled error handlers
   */
  private setupGlobalHandlers() {
    // Handle unhandled promise rejections
    window.addEventListener("unhandledrejection", (event) => {
      this.captureException(
        event.reason instanceof Error
          ? event.reason
          : new Error(String(event.reason)),
        {
          tags: { type: "unhandledrejection" },
          level: "error",
        }
      );
    });

    // Handle uncaught errors
    window.addEventListener("error", (event) => {
      // Ignore errors from browser extensions
      if (event.filename?.includes("extension://")) return;
      // The browser's notice that a resize was handled a frame later: harmless, and it can repeat without end.
      if (event.message?.startsWith("ResizeObserver loop")) return;

      this.captureException(event.error || new Error(event.message), {
        tags: { type: "uncaught" },
        extra: {
          filename: event.filename,
          lineno: event.lineno,
          colno: event.colno,
        },
        level: "fatal",
      });
    });
  }

  /**
   * Capture and report an exception
   */
  captureException(error: Error, context: ErrorContext = {}) {
    if (!this.isInitialized) {
      this.errorQueue.push({ error, context });
      return;
    }

    const errorData = {
      name: error.name,
      message: error.message,
      stack: error.stack,
      componentStack: context.componentStack,
      tags: {
        environment: this.environment,
        ...context.tags,
      },
      extra: context.extra,
      user: context.user,
      level: context.level || "error",
      breadcrumbs: [...this.breadcrumbs],
      timestamp: new Date().toISOString(),
      url: window.location.href,
      userAgent: navigator.userAgent,
    };

    // In development, log to console with full details
    if (this.environment === "development") {
      console.group(`[ErrorTracking] ${context.level || "error"}: ${error.message}`);
      // Pass the message as a string, not the Error object — clientLogger's
      // console wrapper only preserves the original text for string
      // arguments; a raw object collapses to a generic "Client log entry"
      // and loses content that downstream noise filters match against (e.g.
      // known Vite HMR WebSocket failures in constrained dev environments).
      console.error(`${error.name}: ${error.message}\n${error.stack ?? ""}`);
      if (context.componentStack) {
        console.log("Component Stack:", context.componentStack);
      }
      if (Object.keys(context.extra || {}).length > 0) {
        console.log("Extra:", context.extra);
      }
      console.log("Breadcrumbs:", this.breadcrumbs.slice(-5));
      console.groupEnd();
    }

    // Each error once a page, and a few at most, so one that repeats never spends the visitor's calls. The smoke test
    // is asked for by hand and always goes.
    if (!context.tags?.smoke_test) {
      const key = `${error.name}\n${error.message}\n${error.stack?.split("\n").slice(0, 2).join("\n") ?? ""}`;
      if (this.reported.has(key) || this.reported.size >= REPORTS_PER_PAGE) return;
      this.reported.add(key);
    }

    // Send to our own API for logging
    this.sendToOwnApi(sanitizeTelemetry(errorData));

    return undefined;
  }

  /**
   * Capture a message (non-error)
   */
  captureMessage(message: string, level: ErrorContext["level"] = "info") {
    return this.captureException(new Error(message), { level });
  }

  /**
   * Add a breadcrumb for debugging
   */
  addBreadcrumb(data: BreadcrumbData) {
    const safeData = sanitizeTelemetry(data);
    this.breadcrumbs.push({
      ...safeData,
      level: data.level || "info",
    });

    // Keep only the last N breadcrumbs
    if (this.breadcrumbs.length > this.maxBreadcrumbs) {
      this.breadcrumbs = this.breadcrumbs.slice(-this.maxBreadcrumbs);
    }
  }

  /**
   * Set user context for error reports
   */
  setUser(user: ErrorContext["user"] | null) {
    // Store user context for subsequent errors
    if (user) {
      this.addBreadcrumb({
        category: "auth",
        message: "Authenticated user identified",
      });
    }
  }

  /**
   * Send error data to our own API
   */
  private async sendToOwnApi(errorData: Record<string, unknown>) {
    try {
      // Only send in production or if explicitly enabled
      if (this.environment !== "production" && !import.meta.env.VITE_ENABLE_ERROR_TRACKING) {
        return;
      }

      await fetch("/api/errors", {
        method: "POST",
        headers: await withCsrfHeader({ "Content-Type": "application/json" }),
        body: JSON.stringify(errorData),
        // Don't let error tracking errors cause more errors
        keepalive: true,
      }).catch(() => {
        // Silently fail - we don't want error tracking to cause more errors
      });
    } catch {
      // Silently fail
    }
  }

  /**
   * Flush queued errors after initialization
   */
  private flushErrorQueue() {
    for (const { error, context } of this.errorQueue) {
      this.captureException(error, context);
    }
    this.errorQueue = [];
  }

  /**
   * Create a wrapped version of a function that catches errors
   */
  wrap<T extends (...args: unknown[]) => unknown>(
    fn: T,
    context?: ErrorContext
  ): T {
    return ((...args: unknown[]) => {
      try {
        const result = fn(...args);
        if (result instanceof Promise) {
          return result.catch((error) => {
            this.captureException(error, context);
            throw error;
          });
        }
        return result;
      } catch (error) {
        this.captureException(error as Error, context);
        throw error;
      }
    }) as T;
  }

  runSmokeTest() {
    return this.captureException(new Error("Error tracking smoke test"), {
      tags: { smoke_test: "true" },
      extra: { source: "errorTracking.runSmokeTest" },
      level: "error",
    });
  }
}

// Export singleton instance
export const errorTracking = new ErrorTrackingService();

// Auto-initialize
errorTracking.init();

// Export convenience functions
export const captureException = errorTracking.captureException.bind(errorTracking);
export const captureMessage = errorTracking.captureMessage.bind(errorTracking);
export const addBreadcrumb = errorTracking.addBreadcrumb.bind(errorTracking);
export const setUser = errorTracking.setUser.bind(errorTracking);
export const runErrorTrackingSmokeTest = errorTracking.runSmokeTest.bind(errorTracking);

declare global {
  interface Window {
    runErrorTrackingSmokeTest?: () => string | undefined;
  }
}

const isSmokeTestEnabled =
  typeof window !== "undefined" &&
  (import.meta.env.VITE_ENABLE_ERROR_TRACKING_SMOKE_TEST as string | undefined) === "true";

if (isSmokeTestEnabled) {
  window.runErrorTrackingSmokeTest = () => errorTracking.runSmokeTest();
}
