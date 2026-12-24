import { useRef, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { SEO } from "@/components/SEO";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { LineIcon } from "@/components/site/BenchArt";
import { withCsrfHeader } from "@/lib/csrf";
import { checkEmail, EMAIL_REFUSAL_SENTENCES } from "@/lib/emailAddress";
import { useTypedBeforeReady } from "@/lib/useTypedBeforeReady";

const NOT_SENT = "We could not send that just now. Check your connection and try again.";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [problem, setProblem] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useTypedBeforeReady(field, setEmail);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // Nothing is asked for, and nothing confirmed, without an address.
    if (isLoading || !email.trim()) return void field.current?.focus();
    setProblem("");
    const checked = checkEmail(email);
    if (!checked.ok && checked.reason === "invalid") return setProblem(EMAIL_REFUSAL_SENTENCES.invalid);
    setIsLoading(true);
    try {
      const response = await fetch("/api/password-reset", {
        method: "POST", credentials: "include",
        headers: await withCsrfHeader({ "Content-Type": "application/json" }),
        body: JSON.stringify({ email: email.trim() }),
      });
      // The server answers alike for a known and an unknown account, so a refusal here says nothing about either.
      if (response.ok) return setIsSubmitted(true);
      const said = [400, 403, 429].includes(response.status) ? (await response.json()).error : "";
      setProblem(typeof said === "string" && said ? said : NOT_SENT);
    } catch {
      setProblem(NOT_SENT);
    } finally { setIsLoading(false); }
  }

  // Sign in's column (Bench, 2026-12-11): the way back first, as Bench's back links are, then the heading and the one field.
  return <AuthLayout>
    <SEO title="Reset password | Fullshift" description="Request a password reset link for your Fullshift account." canonical="/forgot-password" noIndex />
    {isSubmitted ? <div className="auth-done" role="status"><h1>Check your email</h1><p className="auth-description">If an account exists for <strong>{email}</strong>, you’ll receive a password reset link.</p><a className="auth-primary auth-reset-return" href="/sign-in">Return to sign in</a></div> : <>
      <a className="auth-back" href="/sign-in"><LineIcon name="prev" />Back to sign in</a>
      <h1>Reset your password</h1>
      <form method="post" className="auth-form auth-reset-form" onSubmit={handleSubmit} aria-label="Reset password" aria-busy={isLoading}>
        <div className="auth-field"><label htmlFor="email">Email</label><input ref={field} id="email" name="email" type="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" required disabled={isLoading} /></div>
        {problem && <p className="auth-error" role="alert">{problem}</p>}
        <button type="submit" className="auth-primary" disabled={isLoading}>{isLoading ? <><Loader2 size={18} className="animate-spin" aria-hidden="true" />Sending…</> : "Send reset link"}</button>
      </form>
    </>}
  </AuthLayout>;
}
