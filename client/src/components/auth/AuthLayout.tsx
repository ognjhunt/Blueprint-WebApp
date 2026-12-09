import type { PropsWithChildren } from "react";
import { openCookieSettings } from "@/components/CookieConsent";
import { RobotScene } from "@/components/site/RobotScene";

export function AuthLayout({ children, wide = false }: PropsWithChildren<{ wide?: boolean }>) {
  return (
    <div className={`minimal-site auth-shell auth-bare ${wide ? "auth-shell-wide" : ""}`}>
      <a className="ms-skip" href="#main-content">Skip to content</a>
      <header className="auth-header">
        <a className="ms-brand" href="/" aria-label="Blueprint home"><span className="ms-brand-mark" aria-hidden="true" /><img className="ms-wordmark" src="/brand/wordmark.svg" alt="" /></a>
      </header>
      <div className="auth-body">
        <main id="main-content" className="auth-content">{children}</main>
        <aside className="auth-art" aria-label="Robot illustration">
          {/* Bare bones keeps the moving illustration: beside the form on a desktop, a short band above it on a phone. */}
          <RobotScene />
          <span>Illustration</span>
        </aside>
      </div>
      <footer className="auth-footer"><span>© {new Date().getFullYear()} Blueprint Robotics, Inc.</span><nav aria-label="Legal"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><button type="button" onClick={openCookieSettings}>Cookie settings</button></nav></footer>
    </div>
  );
}

