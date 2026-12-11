import { BROWSE_JOBS_LABEL, BROWSE_JOBS_PATH } from "@/lib/robotTeamAccess";
import { useRef, useState, type ReactNode, type KeyboardEvent } from "react";
import { Link } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { resultSignInHref } from "@/lib/authReturnPath";
import { COMPANY } from "@/data/company";
import { WorkspaceContext } from "@/components/workspace/WorkspaceContext";
import { LegalUpdateBanner } from "@/components/site/LegalVersionNotes";
import { BrandLogo } from "@/components/site/BrandLogo";
import { LineIcon } from "@/components/site/BenchArt";
import { footerLinks, useCompaniesListed } from "@/components/site/navigation";
import { openCookieSettings } from "@/components/CookieConsent";
import type { WorkspaceRole } from "@/types/workspace";
import "@/components/workspace/workspace.css";

export type AppView =
  | "overview"
  | "captures"
  | "runs"
  | "opportunities"
  | "packs"
  | "policies"
  | "data"
  | "entitlements"
  | "tasks"
  | "history"
  | "settings";
export interface AppShellProps {
  active: AppView;
  breadcrumb: string;
  children: ReactNode;
  contentClassName?: string;
  publicView?: boolean;
  role?: WorkspaceRole;
  organization?: string;
}
function handleWorkspaceTabs(event: KeyboardEvent<HTMLDivElement>) {
  const target = event.target as HTMLElement;
  const list = target.closest(".ws-tabs");
  if (
    !list ||
    target.getAttribute("role") !== "tab" ||
    !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
  )
    return;
  const tabs = Array.from(
    list.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  );
  const index = tabs.indexOf(target as HTMLButtonElement);
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
          tabs.length;
  event.preventDefault();
  tabs[next]?.focus();
  tabs[next]?.click();
}

/** Where a deployment company's offers are edited: in the phone menu beside the header's three links (Bench). */
const OFFERS_LINK = { key: "offers", label: "Deployment offers", href: "/settings/deployment-offer" };

/** Signs the account out; the one way out of every signed-in page (Settings and the phone menu). */
export function SignOutButton({ className = "cw-link" }: { className?: string }) {
  const { logout } = useAuth();
  const [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={async () => {
          setError("");
          try {
            await logout();
          } catch {
            setError("Could not sign out. Please try again.");
          }
        }}
      >
        Sign out
      </button>
      {error && <p className="cw-error" role="alert">{error}</p>}
    </>
  );
}

/**
 * The signed-in pages' frame, drawn as Bench draws a deployment company's screens (2026-12-11) and as the public layout
 * draws the signed-in header (`MinimalSiteLayout`, the same classes): the brand; Overview, Find jobs and Settings; on a
 * phone a menu with every link. The page itself, then the footer every page has.
 */
export function AppShell({
  active,
  breadcrumb,
  children,
  contentClassName = "",
  publicView = false,
  role,
}: AppShellProps) {
  const { userData } = useAuth();
  const signInHref = resultSignInHref(typeof window === "undefined" ? "" : window.location.pathname);
  const menu = useRef<HTMLDialogElement>(null);
  const footer = useRef<HTMLElement>(null);
  const companiesListed = useCompaniesListed(footer);
  const [menuOpen, setMenuOpen] = useState(false);
  const workspaceType = role || userData?.buyerType;
  const configured =
    workspaceType === "site_operator" || workspaceType === "robot_team";
  const isSite = workspaceType === "site_operator";
  const isCompany = configured && !isSite;
  const accountType = !configured
    ? "Account setup"
    : isSite
      ? "Site account"
      : "Deployment company account";
  const items = !configured
    ? [
        { key: "overview", label: "Overview", href: "/app" },
        { key: "settings", label: "Settings", href: "/settings" },
      ]
    : isSite
      ? [
          { key: "overview", label: "Your jobs", href: "/app" },
          { key: "settings", label: "Settings", href: "/settings" },
        ]
      : [
          { key: "overview", label: "Overview", href: "/app" },
          { key: "opportunities", label: BROWSE_JOBS_LABEL, href: BROWSE_JOBS_PATH },
          { key: "settings", label: "Settings", href: "/settings" },
        ];
  const selected = ["captures", "packs"].includes(active)
    ? isSite
      ? "overview"
      : "opportunities"
    : ["policies", "entitlements", "data"].includes(active)
      ? "settings"
      : active === "runs"
        ? "overview"
        : active;
  const path = typeof window === "undefined" ? "" : window.location.pathname;
  const menuCurrent = path.startsWith(OFFERS_LINK.href) ? OFFERS_LINK.key : selected;
  const menuItems = isCompany ? [...items.slice(0, 2), OFFERS_LINK, items[2]] : items;
  // The footer's links as every page has them; Find jobs only for a deployment company, the one account it is for.
  const footLinks = footerLinks(true, companiesListed).filter(link => isCompany || link.href !== BROWSE_JOBS_PATH);
  function openMenu() {
    const dialog = menu.current;
    if (!dialog) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    setMenuOpen(true);
  }
  function closeMenu() {
    const dialog = menu.current;
    if (dialog && typeof dialog.close === "function") dialog.close();
    else dialog?.removeAttribute("open");
    setMenuOpen(false);
  }
  return (
    <WorkspaceContext.Provider value={true}>
      <div
        className={`workspace-shell ${publicView ? "ws-public" : ""}`}
        onKeyDown={handleWorkspaceTabs}
      >
        <a className="ws-skip" href="#workspace-main">
          Skip to content
        </a>
        <LegalUpdateBanner />
        <header className="bare-site-head ws-head">
          <div className="bare-site-row">
            <BrandLogo />
            <div className="bare-site-links">
              {publicView ? (
                <Link className="bare-site-head-link" href={signInHref}>Sign in</Link>
              ) : (
                <>
                  <nav className="bare-site-nav" aria-label={accountType}>
                    {items.map(({ key, label, href }) => (
                      <Link
                        key={key}
                        className={`bare-site-head-link ${key === "settings" ? "bare-site-navlink" : "bare-site-wide"}`}
                        href={href}
                        aria-current={selected === key ? "page" : undefined}
                      >
                        {label}
                      </Link>
                    ))}
                  </nav>
                  <button
                    type="button"
                    className="bare-site-menu"
                    aria-label="Open menu"
                    aria-haspopup="dialog"
                    aria-expanded={menuOpen}
                    aria-controls="workspace-menu"
                    onClick={openMenu}
                  >
                    <LineIcon name="menu" />
                  </button>
                </>
              )}
            </div>
          </div>
        </header>
        {!publicView && (
          <dialog
            ref={menu}
            id="workspace-menu"
            className="ws-menu cw"
            aria-labelledby="workspace-menu-title"
            onClose={() => setMenuOpen(false)}
          >
            <div className="ws-menu-head">
              <h2 id="workspace-menu-title">Menu</h2>
              <button type="button" className="ws-iconbtn" aria-label="Close" onClick={closeMenu}>
                <LineIcon name="close" />
              </button>
            </div>
            <div className="ws-menu-links">
              {menuItems.map(({ key, label, href }) => (
                <Link
                  key={key}
                  className="cw-rowlink"
                  href={href}
                  aria-current={menuCurrent === key ? "page" : undefined}
                  onClick={closeMenu}
                >
                  {label}
                </Link>
              ))}
              <SignOutButton className="cw-rowlink" />
            </div>
          </dialog>
        )}
        <main
          id="workspace-main"
          className={`ws-main cw ${contentClassName}`}
          aria-label={breadcrumb}
          tabIndex={-1}
        >
          {children}
        </main>
        <footer className="bare-site-foot ws-foot" ref={footer}>
          <div className="bare-site-foot-row">
            <nav aria-label="Footer navigation">
              {footLinks.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}
              <button type="button" onClick={openCookieSettings}>Cookie settings</button>
            </nav>
            <span className="bare-site-copy">© {new Date().getFullYear()} {COMPANY.legalName}</span>
          </div>
        </footer>
      </div>
    </WorkspaceContext.Provider>
  );
}
export default AppShell;
