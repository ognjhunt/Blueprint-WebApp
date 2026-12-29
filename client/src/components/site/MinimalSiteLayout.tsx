import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { COMPANY } from "@/data/company";
import { COOKIE_SETTINGS_LABEL, openCookieSettings, pressedOutside } from "@/components/CookieConsent";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { LegalUpdateBanner } from "./LegalVersionNotes";
import { BrandLogo } from "./BrandLogo";
import { LineIcon } from "./BenchArt";
import { footerLinks, headerLinks, menuLinks, onActionPage, type NavLink } from "./navigation";

const MENU_ID = "site-menu";

/** `showModal` where the browser has it (every browser the site supports); the plain open attribute elsewhere (tests). */
function openDialog(dialog: HTMLDialogElement) {
  if (dialog.open) return;
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

/**
 * The phone menu (Bench, 2026-12-11): on a narrow screen the header keeps the brand, "Post a job" and this button; the
 * button opens a modal panel with every link, one per row. Escape, the close button or a press outside closes it, and the
 * keyboard returns to the button. The links are drawn only while it is open. Signed in, "Sign out" ends it, as the
 * signed-in pages' own menu (`AppShell`) does.
 */
function SiteMenu({ links, signOut, current }: { links: NavLink[]; signOut?: () => Promise<void>; current?: (link: NavLink) => "page" | undefined }) {
  const [open, setOpen] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    const element = dialog.current;
    if (element?.open && typeof element.close === "function") element.close();
    else { element?.removeAttribute("open"); setOpen(false); button.current?.focus(); }
  }, []);
  useEffect(() => { if (open && dialog.current) openDialog(dialog.current); }, [open]);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const closed = () => {
      setOpen(false);
      // After a section link, keep focus and scroll at the destination.
      if (document.activeElement === document.body) button.current?.focus({ preventScroll: true });
    };
    element.addEventListener("close", closed);
    return () => element.removeEventListener("close", closed);
  }, []);
  return <>
    <button ref={button} type="button" className="bare-site-menu" aria-label="Open menu" aria-haspopup="dialog" aria-expanded={open}
      aria-controls={MENU_ID} onClick={() => setOpen(true)}>
      <LineIcon name="menu" />
    </button>
    <dialog ref={dialog} id={MENU_ID} className="site-dialog bare-site-menu-panel" aria-labelledby={`${MENU_ID}-title`}
      onClick={event => { if (pressedOutside(event)) close(); }}>
      {open && <>
        <div className="site-dialog-head">
          <h2 id={`${MENU_ID}-title`}>Menu</h2>
          <button type="button" className="site-iconbtn" aria-label="Close menu" onClick={close}><LineIcon name="close" /></button>
        </div>
        <nav className="site-dialog-body" aria-labelledby={`${MENU_ID}-title`}>
          {links.map(link => <a key={link.label} className="site-rowlink" href={link.href} onClick={close} aria-current={current?.(link)}>{link.label}</a>)}
          {signOut && <button type="button" className="site-rowlink" onClick={async () => {
            setSignOutError("");
            try { await signOut(); } catch { setSignOutError("Could not sign out. Please try again."); }
          }}>Sign out</button>}
          {signOutError && <p role="alert">{signOutError}</p>}
        </nav>
      </>}
    </dialog>
  </>;
}

export function MinimalSiteLayout({ children, signInHref, browseCurrent = false, path = "" }: PropsWithChildren<{
  signInHref?: string; browseCurrent?: boolean; path?: string;
}>) {
  const auth = useOptionalAuth();
  const signedIn = Boolean(auth?.currentUser);
  // The header's links follow the account's record: a site's "Your jobs", a company's Overview and Find jobs
  // (`signedInLinks`). On a page drawn while the sign-in loads (`/contact/robot-team`), a browser holding a session first
  // got a visitor's links, then "Overview · Settings" once the sign-in answered (the record is read after it), then
  // "Overview · Find jobs · Settings" once the record came: three widths, so the links moved twice (measured 2026-12-12,
  // after "Accept and see jobs"). Now, while the sign-in or the record is still being read in such a browser, the header
  // draws no links, then the account's own as new elements (`key`): nothing in it moves, and nothing of the account
  // shows before it is known. A browser with no session gets a visitor's links from the first render, as before.
  const accountPending = auth?.loading === true && !auth.userData && (signedIn || auth.sessionHeld === true);
  // The check itself needs no account. Only gated routes supply a sign-in destination.
  const onPostingForm = onActionPage(path);
  const buyerType = auth?.userData?.buyerType;
  const links = headerLinks(signedIn, signInHref, onPostingForm, buyerType);
  // A same-page section link must preserve the visitor’s draft and campaign query.
  const localize = (link: NavLink) => path === "/" && link.href.startsWith("/#") ? { ...link, href: link.href.slice(1) } : link;
  const current = (link: NavLink) => (signedIn && browseCurrent && link.label === "Find jobs") || (Boolean(path) && path === link.href) ? "page" : undefined;
  return (
    <div className="minimal-site">
      <a className="ms-skip" href="#main-content">Skip to content</a>
      <LegalUpdateBanner />
      <header className="bare-site-head">
        <div className="bare-site-row">
          {/* The home page's header plays the logo's animation once a visit (`BrandLogo`). */}
          <BrandLogo motion={path === "/"} />
          <div className="bare-site-links" key={accountPending ? "pending" : "known"}>
            {!accountPending && <>
              <nav className="bare-site-nav" aria-label="Main navigation">
                {links.main.map(localize).map(link => <a key={link.label} className="bare-site-head-link bare-site-wide" href={link.href} aria-current={current(link)}>{link.label}</a>)}
              </nav>
              {(links.post || links.account.length > 0) && <nav className="bare-site-account" aria-label="Account">
                {links.account.map(link => <a key={link.label} className={`bare-site-head-link bare-site-navlink${!signedIn && !links.post ? " bare-site-keep" : ""}`}
                  href={link.href} aria-current={current(link)}>{link.label}</a>)}
                {links.post && <a className="bare-site-head-post" href={links.post.href}>{links.post.label}</a>}
              </nav>}
              <SiteMenu links={menuLinks(signedIn, signInHref, onPostingForm, buyerType).map(localize)} signOut={signedIn ? auth?.logout : undefined} current={current} />
            </>}
          </div>
        </div>
      </header>
      <main id="main-content">{children}</main>
      <footer className="bare-site-foot">
        <div className="bare-site-foot-row">
          <nav aria-label="Footer navigation">
            {footerLinks(signedIn, path).map(link => <a key={link.href} href={link.href}>{link.label}</a>)}
            <button type="button" onClick={openCookieSettings}>{COOKIE_SETTINGS_LABEL}</button>
          </nav>
          {/* A page built in one year is taken up in the next: the printed year stands, and is no mismatch. */}
          <small className="bare-site-copy" suppressHydrationWarning>© {new Date().getFullYear()} {COMPANY.name}</small>
        </div>
      </footer>
    </div>
  );
}
