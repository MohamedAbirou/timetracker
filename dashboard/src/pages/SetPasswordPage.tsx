import { validateSetPasswordTokenApi, setPasswordApi } from "@/api/auth.api";
import { useAuthStore } from "@/store/useAuthStore";
import { getPostAuthPath } from "@/utils/authRedirect";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { type ChangeEvent, type FormEvent, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

// ── Password strength scoring ─────────────────────────────────────────────────

interface StrengthCriteria {
  minLength: boolean;
  uppercase: boolean;
  number: boolean;
  special: boolean;
}

function checkStrength(password: string): StrengthCriteria {
  return {
    minLength: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[!@#$%^&*(),.?":{}|<>]/.test(password),
  };
}

function strengthScore(criteria: StrengthCriteria): number {
  return Object.values(criteria).filter(Boolean).length;
}

const STRENGTH_LABELS = ["", "Weak", "Fair", "Good", "Strong"] as const;
const STRENGTH_COLORS = [
  "",
  "bg-signal-error",
  "bg-amber-400",
  "bg-brand-primary",
  "bg-signal-success",
] as const;

function StrengthMeter({ password }: { password: string }) {
  const criteria = checkStrength(password);
  const score = strengthScore(criteria);
  if (!password) return null;

  const label = STRENGTH_LABELS[score];
  const barColor = STRENGTH_COLORS[score];

  return (
    <div className="mt-2 space-y-2">
      {/* Bars */}
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
              i <= score ? barColor : "bg-border"
            }`}
          />
        ))}
      </div>
      <p
        className={`text-xs font-medium ${score <= 1 ? "text-signal-error" : score === 2 ? "text-amber-500" : score === 3 ? "text-brand-primary" : "text-signal-success"}`}
      >
        {label}
      </p>
      {/* Requirements checklist */}
      <div className="grid grid-cols-2 gap-1">
        {[
          { key: "minLength" as const, label: "8+ characters" },
          { key: "uppercase" as const, label: "Uppercase letter" },
          { key: "number" as const, label: "Number" },
          { key: "special" as const, label: "Special character" },
        ].map(({ key, label }) => (
          <div key={key} className="flex items-center gap-1.5">
            <CheckCircle2
              className={`h-3.5 w-3.5 flex-shrink-0 transition-colors ${
                criteria[key] ? "text-signal-success" : "text-text-muted"
              }`}
            />
            <span
              className={`text-xs transition-colors ${
                criteria[key] ? "text-text-secondary" : "text-text-muted"
              }`}
            >
              {label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

type PageState = "loading" | "valid" | "invalid" | "submitting" | "done";

export default function SetPasswordPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { setAuth, setOrg, setOrganizations } = useAuthStore();

  const [pageState, setPageState] = useState<PageState>("loading");
  const [invalidReason, setInvalidReason] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [orgName, setOrgName] = useState<string>("");

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Validate token on mount
  useEffect(() => {
    if (!token) {
      setInvalidReason("Invalid link");
      setPageState("invalid");
      return;
    }

    validateSetPasswordTokenApi(token).then((res) => {
      if (res.valid) {
        setEmail(res.email ?? "");
        setOrgName(res.orgName ?? "");
        setPageState("valid");
      } else {
        setInvalidReason(res.reason ?? "Invalid or expired link");
        setPageState("invalid");
      }
    });
  }, [token]);

  const criteria = checkStrength(password);
  const score = strengthScore(criteria);
  const isStrong = score >= 3;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!isStrong) {
      setError(
        "Please create a stronger password (at least uppercase, number, and special character)",
      );
      return;
    }

    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }

    setPageState("submitting");

    try {
      const {
        token: jwtToken,
        user,
        organization,
      } = await setPasswordApi(token!, password);

      if (organization) {
        // User has an org — auto-login with org context
        const org = {
          id: organization.id,
          orgId: organization.orgId ?? organization.id,
          orgName: organization.name,
          orgSlug: "",
          role: organization.role,
        };
        setAuth(jwtToken, user, [org]);
        setOrganizations([org]);
        setOrg(org.orgId, org.role, jwtToken);
        setPageState("done");
        navigate(
          getPostAuthPath({
            token: jwtToken,
            user,
            organizations: [org],
            currentOrgId: org.orgId,
          }) || "/login",
          { replace: true },
        );
      } else {
        // No org yet — log user in and send to onboarding
        setAuth(jwtToken, user, []);
        setPageState("done");
        navigate("/onboarding", { replace: true });
      }
    } catch (err: any) {
      const message =
        err?.response?.data?.message ||
        err?.message ||
        "Something went wrong. Please try again.";
      setError(message);
      setPageState("valid");
    }
  }

  // ── Render states ────────────────────────────────────────────────────────────

  if (pageState === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-base">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
      </div>
    );
  }

  if (pageState === "invalid") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-base p-6">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-surface-card p-8 text-center shadow-sm">
          <div className="flex justify-center mb-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-signal-error/10">
              <AlertCircle className="h-7 w-7 text-signal-error" />
            </div>
          </div>
          <h2 className="text-xl font-bold text-text-primary">Link invalid</h2>
          <p className="mt-2 text-sm text-text-muted">{invalidReason}</p>
          <a
            href="/login"
            className="mt-6 inline-block rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
          >
            Go to login
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen">
      {/* Left branding panel */}
      <div className="relative hidden flex-col items-center justify-center bg-gradient-to-br from-brand-primary via-[#4338ca] to-[#1e1b4b] p-12 lg:flex lg:w-1/2">
        <div className="relative z-10 space-y-6 text-white text-center">
          <div className="flex justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10">
              <ShieldCheck className="h-8 w-8" />
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-bold">Almost there!</h1>
            <p className="mt-2 text-indigo-200 text-sm">
              Set a strong password to secure your{" "}
              <span className="font-semibold text-white">{orgName}</span>{" "}
              account on Azora Tracker.
            </p>
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex flex-1 items-center justify-center bg-surface-base p-6 sm:p-10">
        <div className="w-full max-w-sm">
          {/* Mobile logo */}
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <Zap className="h-6 w-6 text-brand-primary" />
            <span className="text-lg font-bold text-brand-primary">
              Azora Tracker
            </span>
          </div>

          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-text-primary">
                Set your password
              </h2>
              {orgName && (
                <p className="mt-1 text-sm text-text-muted">
                  For your account at{" "}
                  <span className="font-medium text-text-secondary">
                    {orgName}
                  </span>
                </p>
              )}
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-lg bg-signal-error/10 px-4 py-3 text-sm text-signal-error">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Email — read-only */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">
                  Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                  <input
                    type="email"
                    value={email}
                    readOnly
                    disabled
                    className="w-full rounded-lg border border-border bg-surface-hover py-2.5 pl-10 pr-4 text-sm text-text-muted cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e: ChangeEvent<HTMLInputElement>) =>
                      setPassword(e.target.value)
                    }
                    placeholder="Create a strong password"
                    required
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-border bg-surface-overlay py-2.5 pl-10 pr-10 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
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
                <StrengthMeter password={password} />
              </div>

              {/* Confirm password */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">
                  Confirm password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                  <input
                    type={showConfirm ? "text" : "password"}
                    value={confirm}
                    onChange={(e: ChangeEvent<HTMLInputElement>) =>
                      setConfirm(e.target.value)
                    }
                    placeholder="Repeat your password"
                    required
                    autoComplete="new-password"
                    className={`w-full rounded-lg border py-2.5 pl-10 pr-10 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 ${
                      confirm && confirm !== password
                        ? "border-signal-error focus:border-signal-error focus:ring-signal-error/20"
                        : "border-border bg-surface-overlay focus:border-brand-primary focus:ring-brand-primary/20"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                    tabIndex={-1}
                  >
                    {showConfirm ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {confirm && confirm !== password && (
                  <p className="text-xs text-signal-error">
                    Passwords do not match
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={
                  pageState === "submitting" ||
                  !isStrong ||
                  password !== confirm
                }
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-primary px-4 py-3 text-sm font-semibold text-white transition-all hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {pageState === "submitting" ? (
                  <>
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Creating account...
                  </>
                ) : (
                  "Create account & sign in"
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
