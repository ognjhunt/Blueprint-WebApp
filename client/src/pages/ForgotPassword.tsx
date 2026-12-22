import { useRef, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { SEO } from "@/components/SEO";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { LineIcon } from "@/components/site/BenchArt";
import { withCsrfHeader } from "@/lib/csrf";
import { useTypedBeforeReady } from "@/lib/useTypedBeforeReady";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useTypedBeforeReady(field, setEmail);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // Nothing is asked for, and nothing confirmed, without an address.
    if (isLoading || !email.trim()) return void field.current?.focus();
    setIsLoading(true);
    try {
      await fetch("/api/password-reset", {
        method: "POST", credentials: "include",
        headers: await withCsrfHeader({ "Content-Type": "application/json" }),
        body: JSON.stringify({ email: email.trim() }),
      });
    } catch {
      // Keep the same response for every outcome to avoid account enumeration.
    } finally { setIsSubmitted(true); setIsLoading(false); }
  }

  // Sign in's column (Bench, 2026-12-11): the way back first, as Bench's back links are, then the heading and the one field.
  return <AuthLayout>
    <SEO title="Reset password | Fullshift" description="Request a password reset link for your Fullshift account." canonical="/forgot-password" noIndex />
    {isSubmitted ? <div className="auth-done" role="status"><h1>Check your email</h1><p className="auth-description">If an account exists for <strong>{email}</strong>, you’ll receive a password reset link.</p><a className="auth-primary auth-reset-return" href="/sign-in">Return to sign in</a></div> : <>
      <a className="auth-back" href="/sign-in"><LineIcon name="prev" />Back to sign in</a>
      <h1>Reset your password</h1>
      <form method="post" className="auth-form auth-reset-form" onSubmit={handleSubmit} aria-label="Reset password" aria-busy={isLoading}>
        <div className="auth-field"><label htmlFor="email">Email</label><input ref={field} id="email" name="email" type="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" required disabled={isLoading} /></div>
        <button type="submit" className="auth-primary" disabled={isLoading}>{isLoading ? <><Loader2 size={18} className="animate-spin" aria-hidden="true" />Sending…</> : "Send reset link"}</button>
      </form>
    </>}
  </AuthLayout>;
}
