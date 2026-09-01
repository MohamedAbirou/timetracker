import { loginApi } from "@/api/auth.api";
import { useAuthStore } from "@/store/useAuthStore";
import { getPostAuthPath } from "@/utils/authRedirect";
import { AlertCircle, Eye, EyeOff, Lock, Mail } from "lucide-react";
import type { ChangeEvent, FormEvent } from "react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setAuth, setOrg } = useAuthStore();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already logged in — no automatic redirect as anyone can access the login page

  const from =
    (location.state as { from?: { pathname?: string } } | null)?.from
      ?.pathname || null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const { token, user, organizations } = await loginApi(email, password);

      setAuth(token, user, organizations);

      let currentOrgId: string | null = null;

      if (
        user.platformRole !== "PLATFORM_ADMIN" &&
        organizations.length === 1
      ) {
        const [organization] = organizations;
        currentOrgId = organization.orgId;
        setOrg(organization.orgId, organization.role, token);
      }

      const destination =
        getPostAuthPath({
          token,
          user,
          organizations,
          currentOrgId,
          preferredPath: from,
        }) || "/login";

      navigate(destination, { replace: true });
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          "Invalid credentials. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  function onEmailChange(e: ChangeEvent<HTMLInputElement>) {
    setEmail(e.target.value);
  }

  function onPasswordChange(e: ChangeEvent<HTMLInputElement>) {
    setPassword(e.target.value);
  }

  return (
    <div className="flex min-h-screen">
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

      <div className="flex flex-1 items-center justify-center bg-surface-base p-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 text-center lg:hidden">
            <h1 className="text-3xl font-bold text-brand-primary">
              Time Tracker
            </h1>
          </div>

          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-text-primary">Sign in</h2>
              <p className="mt-1 text-sm text-text-muted">
                Enter your credentials to access the dashboard.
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
                    onChange={onEmailChange}
                    placeholder="you@company.com"
                    autoComplete="email"
                    className="w-full rounded-lg border border-border bg-surface-overlay py-2.5 pl-10 pr-4 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="password"
                  className="text-sm font-medium text-text-secondary"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={onPasswordChange}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    className="w-full rounded-lg border border-border bg-surface-overlay py-2.5 pl-10 pr-10 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                    tabIndex={-1}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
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
                    Signing in...
                  </span>
                ) : (
                  "Sign in"
                )}
              </button>
            </form>

            <div className="flex flex-col items-center gap-2 text-center text-sm text-text-muted">
              <Link
                to="/forgot-password"
                className="font-medium text-brand-primary hover:text-brand-hover"
              >
                Forgot password?
              </Link>
              <span>
                Don&apos;t have an account?{" "}
                <Link
                  to="/onboarding"
                  className="font-medium text-brand-primary hover:text-brand-hover"
                >
                  Get started free
                </Link>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
