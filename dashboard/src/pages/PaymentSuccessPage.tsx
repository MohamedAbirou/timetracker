import { finalizeOnboardingCheckoutApi } from "@/api/billing.api";
import { getApiErrorMessage } from "@/utils/apiError";
import { CheckCircle2, Mail, Sparkles, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

export default function PaymentSuccessPage() {
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState<string | null>(null);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const stored = sessionStorage.getItem("onboarding_email");
    if (stored) {
      setEmail(stored);
    }
  }, []);

  useEffect(() => {
    const sessionId = searchParams.get("session_id");
    if (!sessionId) {
      return;
    }
    const resolvedSessionId = sessionId;

    let cancelled = false;

    async function finalize() {
      setIsFinalizing(true);
      setError(null);
      try {
        await finalizeOnboardingCheckoutApi(resolvedSessionId);
        if (cancelled) return;
      } catch (err) {
        if (cancelled) return;
        setError(
          getApiErrorMessage(
            err,
            "Payment succeeded, but we couldn't finish setting up your account yet.",
          ),
        );
      } finally {
        if (!cancelled) setIsFinalizing(false);
      }
    }

    finalize();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-base p-6">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="mb-8 flex items-center justify-center gap-2">
          <Zap className="h-6 w-6 text-brand-primary" />
          <span className="text-lg font-bold text-brand-primary">
            Azora Tracker
          </span>
        </div>

        <div className="rounded-2xl border border-border bg-surface-card p-8 shadow-sm text-center space-y-6">
          {/* Success icon */}
          <div className="flex justify-center">
            <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-signal-success/10">
              <CheckCircle2 className="h-10 w-10 text-signal-success" />
              <div className="absolute inset-0 animate-ping rounded-full bg-signal-success/10" />
            </div>
          </div>

          <div>
            <h1 className="text-2xl font-bold text-text-primary">
              Payment received!
            </h1>
            <p className="mt-2 text-sm text-text-muted">
              We're setting up your account. Check your email to set your
              password and access your dashboard.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-signal-error/30 bg-signal-error/10 px-4 py-3 text-left text-sm text-signal-error">
              {error}
            </div>
          )}

          {email && (
            <div className="rounded-xl border border-border bg-surface-hover px-4 py-3">
              <div className="flex items-center justify-center gap-2">
                <Mail className="h-4 w-4 flex-shrink-0 text-text-muted" />
                <span className="text-sm font-medium text-text-primary">
                  {email}
                </span>
              </div>
            </div>
          )}

          {/* Status steps */}
          <div className="rounded-xl border border-border bg-surface-base p-4 text-left space-y-3">
            {[
              { icon: CheckCircle2, text: "Payment confirmed", done: true },
              {
                icon: Sparkles,
                text: "Your workspace is being set up",
                done: true,
              },
              {
                icon: Mail,
                text: error
                  ? "We are retrying the password email setup"
                  : "Set-password email is on its way",
                done: !isFinalizing && !error,
              },
            ].map(({ icon: Icon, text, done }) => (
              <div key={text} className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 flex-shrink-0 ${
                    done ? "text-signal-success" : "text-brand-primary"
                  }`}
                />
                <span className="text-sm text-text-secondary">{text}</span>
                {!done && (
                  <div className="ml-auto h-1.5 w-16 overflow-hidden rounded-full bg-border">
                    <div className="h-full animate-[progress_2s_ease-in-out_infinite] rounded-full bg-brand-primary" />
                  </div>
                )}
              </div>
            ))}
          </div>

          <p className="text-xs text-text-muted">
            Didn't receive the email? Check your spam folder or contact{" "}
            <a
              href="mailto:support@azora.app"
              className="text-brand-primary hover:underline"
            >
              support@azora.app
            </a>
            . The link expires in 48 hours.
          </p>

          <Link
            to="/login"
            className="inline-block text-sm text-text-muted hover:text-text-primary hover:underline"
          >
            Already set your password? Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
