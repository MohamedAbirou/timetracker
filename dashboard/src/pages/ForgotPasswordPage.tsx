import { forgotPasswordApi } from "@/api/auth.api";
import { AlertCircle, ArrowLeft, CheckCircle2, Mail } from "lucide-react";
import type { ChangeEvent, FormEvent } from "react";
import { useState } from "react";
import { Link } from "react-router-dom";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await forgotPasswordApi(email.trim().toLowerCase());
      setSubmitted(true);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen">
      {/* Left panel */}
      <div className="relative hidden flex-1 items-center justify-center bg-gradient-to-br from-brand-primary via-[#4338ca] to-[#1e1b4b] lg:flex">
        <div className="absolute h-64 w-64 animate-pulse rounded-full bg-brand-primary/20 blur-3xl" />
        <div className="relative z-10 max-w-md px-8 text-center">
          <h1 className="mb-4 text-4xl font-bold text-white">Time Tracker</h1>
          <p className="text-lg text-indigo-200">
            Monitor employee activity, track productivity, and generate
            insightful reports.
          </p>
        </div>
      </div>

      {/* Right panel */}
      <div className="flex flex-1 items-center justify-center bg-surface-base p-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 text-center lg:hidden">
            <h1 className="text-3xl font-bold text-brand-primary">
              Time Tracker
            </h1>
          </div>

          {submitted ? (
            /* ── Success state ── */
            <div className="space-y-6 text-center">
              <div className="flex justify-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-signal-success/10">
                  <CheckCircle2 className="h-8 w-8 text-signal-success" />
                </div>
              </div>
              <div>
                <h2 className="text-2xl font-bold text-text-primary">
                  Check your inbox
                </h2>
                <p className="mt-2 text-sm text-text-muted">
                  If <strong className="text-text-secondary">{email}</strong> is
                  registered, we've sent a password setup link. Check your inbox
                  and spam folder.
                </p>
              </div>
              <p className="text-xs text-text-muted">
                Didn't receive it? Ask your administrator to check the server
                logs for the setup link.
              </p>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to sign in
              </Link>
            </div>
          ) : (
            /* ── Form state ── */
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-text-primary">
                  Forgot password?
                </h2>
                <p className="mt-1 text-sm text-text-muted">
                  Enter your email and we'll send you a link to set or reset
                  your password.
                </p>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-lg bg-signal-error/10 px-4 py-3 text-sm text-signal-error">
                  <AlertCircle className="h-4 w-4 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="email"
                    className="text-sm font-medium text-text-secondary"
                  >
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                    <input
                      id="email"
                      type="email"
                      required
                      value={email}
                      onChange={(e: ChangeEvent<HTMLInputElement>) =>
                        setEmail(e.target.value)
                      }
                      placeholder="you@company.com"
                      autoComplete="email"
                      className="w-full rounded-lg border border-border bg-surface-overlay py-2.5 pl-10 pr-4 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-brand-primary py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      Sending...
                    </span>
                  ) : (
                    "Send reset link"
                  )}
                </button>
              </form>

              <div className="text-center">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text-primary"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to sign in
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
