import { Fragment, useRef, useState, useId, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { Link } from "wouter";
import { Helmet } from "@/lib/helmet";
import { AppShell, SignOutButton, type AppView } from "@/components/blueprint/app/AppShell";
import { LineIcon } from "@/components/site/BenchArt";
import { WorkspaceSetup } from "./WorkspaceSetup";
import {
  useWorkspace,
  WorkspaceRequestError,
} from "@/lib/workspace";
import { messageOf } from "@/lib/messageOf";
export type WorkspaceQuery = ReturnType<typeof useWorkspace>;
/**
 * A signed-in page in the Bench look (2026-12-11): the frame, then the page in one of Bench's two widths, `workspace`
 * (the full page: a company's home, a site's jobs) or `narrow` (one reading column: settings and forms). Its head is the
 * small line naming the account, an optional way back, and the title with the page's one action beside it.
 */
export function Frame({
  query,
  active,
  title,
  children,
  action,
  back,
  contentClassName,
  heading,
  layout = "workspace",
  holdWhileLoading = false,
  held = false,
}: {
  query: WorkspaceQuery;
  active: AppView;
  title: string;
  children: ReactNode;
  action?: ReactNode;
  back?: { href: string; label: string };
  contentClassName?: string;
  /** The page's own head in place of the title row, once the account has loaded (a company's home). */
  heading?: ReactNode;
  layout?: "workspace" | "narrow";
  /**
   * While the account loads, the loading line holds the screen's height (`bare-site-loading`), so the footer stays below it
   * rather than being pushed away when the page arrives: for a page whose whole content comes with the account (Settings).
   */
  holdWhileLoading?: boolean;
  /**
   * The page holds the screen's height (`bare-site-held`) from its first render and keeps it once the account is in, so the
   * footer starts below the screen and stays there: for a page whose loaded content can be taller or shorter than the
   * screen (the home, `/app`). The account's arrival does not push the footer away, and a short loaded page (a site with
   * no jobs, a company not approved yet, an error) does not bring it back up. What the account brings is drawn as new
   * elements in the loading state's place (`key`), not the loading head rewritten in place.
   */
  held?: boolean;
}) {
  // A page already drawn keeps what it has, and what is being typed, when a later read fails; a refusal to this account
  // (signed out, no access) still replaces it.
  const refused = query.error instanceof WorkspaceRequestError && (query.error.status === 401 || query.error.status === 403);
  const failure = !query.data || refused ? query.error : null;
  const ready = !query.isLoading && !failure;
  const width = layout === "narrow" || query.needsSetup ? "cw-narrow cw-pad cw-stack" : "cw-width cw-workspace";
  return (
    <AppShell
      active={active}
      breadcrumb={title}
      role={query.data?.role}
      organization={query.data?.profile.organization}
      contentClassName={contentClassName}
    >
      <Helmet>
        <title>{title} · Fullshift</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className={held ? `${width} bare-site-held` : width}>
        {query.needsSetup ? (
          <>
            <WorkspaceSetup />
            <SignOutButton />
          </>
        ) : (
          <Fragment key={held && query.isLoading ? "loading" : "page"}>
            {heading && ready ? heading : <>
              <p className="cw-note">{query.data?.profile.organization || "Your account"}</p>
              {back && (
                <Link className="cw-back" href={back.href}>
                  <LineIcon name="prev" />{back.label}
                </Link>
              )}
              {layout === "narrow" ? <h1>{title}</h1> : (
                <div className="cw-between">
                  <h1>{title}</h1>
                  {ready && action}
                </div>
              )}
            </>}
            {query.isLoading ? (
              <p className={holdWhileLoading ? "ws-loading bare-site-loading" : "ws-loading"} role="status">
                Loading…
              </p>
            ) : failure ? (
              <div className="ws-alert" role="alert">
                <p>{failure instanceof WorkspaceRequestError ? failure.message
                  : messageOf(failure, "We could not load your account. Please try again.")}</p>
                {failure instanceof WorkspaceRequestError &&
                failure.status === 401 ? (
                  <Link className="ws-link" href="/sign-in">
                    Sign in again
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="ws-link"
                    disabled={query.isFetching}
                    onClick={() => query.refetch()}
                  >
                    {query.isFetching ? "Trying…" : "Try again"}
                  </button>
                )}
              </div>
            ) : (
              children
            )}
          </Fragment>
        )}
      </div>
    </AppShell>
  );
}
export function ActionLink({
  href,
  children,
  primary = false,
  describedBy,
}: {
  href: string;
  children: ReactNode;
  primary?: boolean;
  /** The id of a line that says why to press (`aria-describedby`). */
  describedBy?: string;
}) {
  return (
    <Link href={href} className={primary ? "ws-primary" : "ws-link"} aria-describedby={describedBy}>
      {children}
    </Link>
  );
}
export function Empty({
  title,
  children,
  href,
  action,
}: {
  title: string;
  children: ReactNode;
  href?: string;
  action?: string;
}) {
  return (
    <section className="ws-empty">
      <h2>{title}</h2>
      <p>{children}</p>
      {href && action && (
        <ActionLink href={href} primary>
          {action}
        </ActionLink>
      )}
    </section>
  );
}
export function Tag({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "green" | "red";
}) {
  return (
    <span className="ws-tag" data-tone={tone}>
      {children}
    </span>
  );
}
export function Field({
  label,
  children,
  hint,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  wide?: boolean;
}) {
  const generatedId = useId();
  const control = isValidElement(children)
    ? (children as ReactElement<any>)
    : null;
  const fieldId = control?.props.id || generatedId;
  return (
    <div className={`ws-field ${wide ? "wide" : ""}`}>
      <label htmlFor={fieldId}>{label}</label>
      {control
        ? cloneElement(control, {
            id: fieldId,
            ...(hint ? { "aria-describedby": `${fieldId}-hint` } : {}),
          })
        : children}
      {hint && <small id={`${fieldId}-hint`}>{hint}</small>}
    </div>
  );
}
export function useAction(query: WorkspaceQuery) {
  const [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const lock = useRef(false);
  async function perform(
    path: string,
    body: unknown,
    success?: () => void,
    method = "POST",
  ) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await query.request<{ message?: string }>(
        path,
        method,
        body,
      );
      await query.refresh();
      setNotice(result.message || "Saved.");
      success?.();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not save. Please try again.",
      );
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return { pending, error, notice, perform, setError, setNotice };
}
export function Feedback({
  error,
  notice,
}: {
  error?: string;
  notice?: string;
}) {
  return (
    <>
      {error && (
        <div className="ws-alert" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="ws-alert" role="status">
          {notice}
        </div>
      )}
    </>
  );
}
