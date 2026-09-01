import {
  checkOrgNameApi,
  onboardApi,
  type OnboardPayload,
} from "@/api/auth.api";
import { listPlansApi } from "@/api/billing.api";
import { useAuthStore } from "@/store/useAuthStore";
import type { PlanItem } from "@/types";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Lock,
  Mail,
  Sparkles,
  User,
  Users,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

// ── Helpers ───────────────────────────────────────────────────────────────────

const TEAM_SIZES = [
  { label: "1–10", value: "1-10" },
  { label: "11–50", value: "11-50" },
  { label: "51–200", value: "51-200" },
  { label: "200+", value: "200+" },
];

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// ── Step Progress Bar ─────────────────────────────────────────────────────────

function StepProgress({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-2">
      {Array.from({ length: total }).map((_, i) => (
        <div
          key={i}
          className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
            i < current
              ? "bg-brand-primary"
              : i === current
                ? "bg-brand-primary/50"
                : "bg-border"
          }`}
        />
      ))}
    </div>
  );
}

// ── Step 1: Your Details ──────────────────────────────────────────────────────

interface Step1Props {
  fullName: string;
  orgName: string;
  email: string;
  teamSize: string;
  onFullNameChange: (v: string) => void;
  onOrgNameChange: (v: string) => void;
  onEmailChange: (v: string) => void;
  onTeamSizeChange: (v: string) => void;
  orgNameStatus: "idle" | "checking" | "available" | "taken";
  onNext: () => void;
}

function Step1({
  fullName,
  orgName,
  email,
  teamSize,
  onFullNameChange,
  onOrgNameChange,
  onEmailChange,
  onTeamSizeChange,
  orgNameStatus,
  onNext,
}: Step1Props) {
  const canContinue =
    fullName.trim().length >= 2 &&
    orgName.trim().length >= 2 &&
    orgNameStatus === "available" &&
    isValidEmail(email) &&
    teamSize !== "";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-text-primary">
          Tell us about you
        </h2>
        <p className="mt-1 text-sm text-text-muted">
          Step 1 of 2 — We will use this to set up your workspace.
        </p>
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-text-secondary">
          Your full name
        </label>
        <div className="relative">
          <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={fullName}
            onChange={(e) => onFullNameChange(e.target.value)}
            placeholder="Jane Smith"
            autoComplete="name"
            className="w-full rounded-lg border border-border bg-surface-overlay py-2.5 pl-10 pr-4 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-text-secondary">
          Organization name
        </label>
        <div className="relative">
          <Building2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={orgName}
            onChange={(e) => onOrgNameChange(e.target.value)}
            placeholder="Acme Corp"
            className={`w-full rounded-lg border py-2.5 pl-10 pr-10 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 ${
              orgNameStatus === "taken"
                ? "border-signal-error bg-signal-error/5 focus:border-signal-error focus:ring-signal-error/20"
                : orgNameStatus === "available"
                  ? "border-signal-success bg-signal-success/5 focus:border-signal-success focus:ring-signal-success/20"
                  : "border-border bg-surface-overlay focus:border-brand-primary focus:ring-brand-primary/20"
            }`}
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
            {orgNameStatus === "checking" && (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
            )}
            {orgNameStatus === "available" && (
              <Check className="h-4 w-4 text-signal-success" />
            )}
            {orgNameStatus === "taken" && (
              <AlertCircle className="h-4 w-4 text-signal-error" />
            )}
          </div>
        </div>
        {orgNameStatus === "taken" && (
          <p className="text-xs text-signal-error">
            This name is already taken. Please choose a different name.
          </p>
        )}
        {orgNameStatus === "available" && orgName.trim() && (
          <p className="text-xs text-signal-success">Name is available!</p>
        )}
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-text-secondary">
          Work email
        </label>
        <div className="relative">
          <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            type="email"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            placeholder="jane@acmecorp.com"
            autoComplete="email"
            className="w-full rounded-lg border border-border bg-surface-overlay py-2.5 pl-10 pr-4 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-text-secondary">
          <Users className="inline h-4 w-4 mr-1 -mt-0.5" />
          Team size
        </label>
        <div className="grid grid-cols-4 gap-2">
          {TEAM_SIZES.map((size) => (
            <button
              key={size.value}
              type="button"
              onClick={() => onTeamSizeChange(size.value)}
              className={`rounded-lg border py-2.5 text-sm font-medium transition-all ${
                teamSize === size.value
                  ? "border-brand-primary bg-brand-primary/10 text-brand-primary"
                  : "border-border bg-surface-overlay text-text-muted hover:border-border-hover hover:text-text-primary"
              }`}
            >
              {size.label}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onNext}
        disabled={!canContinue}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-primary px-4 py-3 text-sm font-semibold text-white transition-all hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
      >
        Continue
        <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  );
}

// ── Step 2: Choose Plan ───────────────────────────────────────────────────────

function formatPrice(cents: number): string {
  if (cents === 0) return "Free forever";
  return `$${(cents / 100).toFixed(2)}/seat/mo`;
}

function recommendPlan(plans: PlanItem[], teamSize: string): string | null {
  if (!plans.length) return null;
  if (teamSize === "1-10") {
    const paid = plans.filter((p) => p.pricePerSeatCents > 0);
    return paid.length ? paid[0].id : plans[0].id;
  }
  if (teamSize === "11-50" || teamSize === "51-200") {
    const mid = plans.find((p) => p.slug.toLowerCase().includes("pro"));
    return mid ? mid.id : plans[plans.length - 1].id;
  }
  return plans[plans.length - 1].id;
}

const PLAN_BADGES: Record<string, { label: string; color: string }> = {
  starter: { label: "Free forever", color: "bg-emerald-100 text-emerald-700" },
  pro: {
    label: "Most popular",
    color: "bg-brand-primary/10 text-brand-primary",
  },
  enterprise: {
    label: "Best for large teams",
    color: "bg-violet-100 text-violet-700",
  },
};

interface Step2Props {
  plans: PlanItem[];
  plansLoading: boolean;
  selectedPlanId: string;
  teamSize: string;
  onSelect: (planId: string) => void;
  onNext: () => void;
  onBack: () => void;
  submitting: boolean;
  error: string | null;
}

function Step2({
  plans,
  plansLoading,
  selectedPlanId,
  teamSize,
  onSelect,
  onNext,
  onBack,
  submitting,
  error,
}: Step2Props) {
  const recommended = recommendPlan(plans, teamSize);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-text-primary">
          Choose your plan
        </h2>
        <p className="mt-1 text-sm text-text-muted">
          Step 2 of 2 — You can always upgrade later.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-signal-error/10 px-4 py-3 text-sm text-signal-error">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {plansLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-28 animate-pulse rounded-xl bg-surface-hover"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {plans.map((plan) => {
            const slug = plan.slug.toLowerCase();
            const badge = PLAN_BADGES[slug];
            const isSelected = plan.id === selectedPlanId;
            const isRecommended = plan.id === recommended;
            const isFree = plan.pricePerSeatCents === 0;
            const featureList: string[] = (plan.features as any)?.list ?? [];

            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => onSelect(plan.id)}
                className={`w-full rounded-xl border p-4 text-left transition-all ${
                  isSelected
                    ? "border-brand-primary bg-brand-primary/5 shadow-[0_0_0_2px_rgba(99,102,241,0.3)]"
                    : "border-border bg-surface-card hover:border-border-hover hover:bg-surface-hover"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-semibold text-text-primary">
                        {plan.name}
                      </span>
                      {(isRecommended || isFree) && badge && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.color}`}
                        >
                          {badge.label}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-sm font-medium text-text-muted">
                      {formatPrice(plan.pricePerSeatCents)}
                      {plan.maxSeats < 9999 && (
                        <span className="ml-2 text-xs">
                          {" "}
                          · up to {plan.maxSeats} seats
                        </span>
                      )}
                    </p>
                    {featureList.length > 0 && (
                      <ul className="mt-2 space-y-0.5">
                        {featureList.slice(0, 4).map((f) => (
                          <li
                            key={f}
                            className="flex items-center gap-1.5 text-xs text-text-muted"
                          >
                            <Check className="h-3 w-3 flex-shrink-0 text-signal-success" />
                            {f}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div
                    className={`mt-1 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border-2 transition-all ${
                      isSelected
                        ? "border-brand-primary bg-brand-primary"
                        : "border-border"
                    }`}
                  >
                    {isSelected && <Check className="h-3 w-3 text-white" />}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onBack}
          disabled={submitting}
          className="flex items-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-text-secondary transition-all hover:bg-surface-hover disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!selectedPlanId || submitting}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white transition-all hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? (
            <>
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              Setting up...
            </>
          ) : (
            <>
              {plans.find((p) => p.id === selectedPlanId)?.pricePerSeatCents ===
              0
                ? "Get started free"
                : `Continue with ${plans.find((p) => p.id === selectedPlanId)?.name ?? "plan"}`}
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </div>

      <p className="text-center text-xs text-text-muted">
        <Lock className="inline h-3 w-3 mr-1 -mt-0.5" />
        Secure checkout · Cancel anytime · No hidden fees
      </p>
    </div>
  );
}

// ── Success: Check Inbox ──────────────────────────────────────────────────────

function SuccessInbox({ email }: { email: string }) {
  return (
    <div className="space-y-6 text-center">
      <div className="flex justify-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-primary/10">
          <Mail className="h-10 w-10 text-brand-primary" />
        </div>
      </div>
      <div>
        <h2 className="text-2xl font-bold text-text-primary">
          Check your inbox
        </h2>
        <p className="mt-2 text-sm text-text-muted">We have sent an email to</p>
        <p className="mt-1 text-base font-semibold text-text-primary">
          {email}
        </p>
        <p className="mt-3 text-sm text-text-muted">
          Click the link in the email to set your password and access your
          dashboard.
        </p>
      </div>
      <div className="rounded-xl border border-border bg-surface-hover p-4 text-left space-y-3">
        {[
          { icon: CheckCircle2, text: "Your organization has been created" },
          { icon: Sparkles, text: "Your free plan is active" },
          {
            icon: Mail,
            text: "Set-password email has been sent to your inbox",
          },
        ].map(({ icon: Icon, text }) => (
          <div key={text} className="flex items-center gap-3">
            <Icon className="h-4 w-4 flex-shrink-0 text-signal-success" />
            <span className="text-sm text-text-secondary">{text}</span>
          </div>
        ))}
      </div>
      <p className="text-xs text-text-muted">
        Didn't receive it? Check your spam folder, or contact{" "}
        <a
          href="mailto:support@azora.app"
          className="text-brand-primary hover:underline"
        >
          support@azora.app
        </a>
        . The link expires in 48 hours.
      </p>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function OrgOnboardingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isAuthenticated } = useAuthStore();

  // Already logged in — no automatic redirect to prevent infinite loops for users without organizations

  // Handle Stripe cancel redirect
  useEffect(() => {
    const step = searchParams.get("step");
    const cancelled = searchParams.get("cancelled");
    if (step === "1" && cancelled === "true") {
      setCurrentStep(1);
      toast.warning("Payment cancelled. Please try again when you are ready.");
      navigate("/onboarding", { replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [currentStep, setCurrentStep] = useState(0);
  const [fullName, setFullName] = useState("");
  const [orgName, setOrgName] = useState("");
  const [email, setEmail] = useState("");
  const [teamSize, setTeamSize] = useState("");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [orgNameStatus, setOrgNameStatus] = useState<
    "idle" | "checking" | "available" | "taken"
  >("idle");
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successEmail, setSuccessEmail] = useState<string | null>(null);

  const checkTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleOrgNameChange = useCallback((value: string) => {
    setOrgName(value);
    if (checkTimeoutRef.current) clearTimeout(checkTimeoutRef.current);
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setOrgNameStatus("idle");
      return;
    }
    setOrgNameStatus("checking");
    checkTimeoutRef.current = setTimeout(async () => {
      try {
        const { available } = await checkOrgNameApi(trimmed);
        setOrgNameStatus(available ? "available" : "taken");
      } catch {
        setOrgNameStatus("idle");
      }
    }, 400);
  }, []);

  async function goToStep2() {
    setCurrentStep(1);
    if (plans.length > 0) return;
    setPlansLoading(true);
    try {
      const fetched = await listPlansApi();
      setPlans(fetched);
      const rec = recommendPlan(fetched, teamSize);
      if (rec) setSelectedPlanId(rec);
    } catch {
      toast.error("Failed to load plans. Please refresh.");
    } finally {
      setPlansLoading(false);
    }
  }

  async function handleSubmit() {
    if (!selectedPlanId) return;
    setSubmitting(true);
    setSubmitError(null);

    const payload: OnboardPayload = {
      fullName: fullName.trim(),
      orgName: orgName.trim(),
      email: email.trim().toLowerCase(),
      teamSize,
      planId: selectedPlanId,
    };

    try {
      const result = await onboardApi(payload);
      if (result.status === "verify_email") {
        setSuccessEmail(result.email);
      } else if (result.status === "checkout") {
        sessionStorage.setItem("onboarding_email", payload.email);
        window.location.href = result.checkoutUrl;
      }
    } catch (err: any) {
      const message =
        err?.response?.data?.message ||
        err?.message ||
        "Something went wrong. Please try again.";
      setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen">
      {/* Left panel */}
      <div className="relative hidden flex-col items-center justify-center gap-8 bg-gradient-to-br from-brand-primary via-[#4338ca] to-[#1e1b4b] p-12 lg:flex lg:w-1/2">
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute -left-20 -top-20 h-64 w-64 animate-pulse rounded-full bg-white/5 blur-3xl" />
          <div className="absolute bottom-0 right-0 h-48 w-48 animate-pulse rounded-full bg-white/5 blur-3xl" />
        </div>
        <div className="relative z-10 space-y-8 text-white">
          <div>
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
                <Zap className="h-5 w-5" />
              </div>
              <span className="text-xl font-bold">Azora Tracker</span>
            </div>
            <h1 className="text-3xl font-bold leading-tight">
              Smart time tracking for modern teams
            </h1>
            <p className="mt-3 text-indigo-200">
              Monitor activity, track attendance, and generate insights — all in
              one place.
            </p>
          </div>
          <div className="space-y-3">
            {[
              "Real-time activity monitoring",
              "Automated attendance tracking",
              "Screenshot and app usage reports",
              "Biometric integration ready",
            ].map((feature) => (
              <div key={feature} className="flex items-center gap-3">
                <div className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-white/10">
                  <Check className="h-3.5 w-3.5" />
                </div>
                <span className="text-sm text-indigo-100">{feature}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right panel */}
      <div className="flex flex-1 items-center justify-center bg-surface-base p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <Zap className="h-6 w-6 text-brand-primary" />
            <span className="text-lg font-bold text-brand-primary">
              Azora Tracker
            </span>
          </div>

          {successEmail ? (
            <SuccessInbox email={successEmail} />
          ) : (
            <>
              <div className="mb-6">
                <StepProgress current={currentStep} total={2} />
              </div>

              {currentStep === 0 && (
                <Step1
                  fullName={fullName}
                  orgName={orgName}
                  email={email}
                  teamSize={teamSize}
                  onFullNameChange={setFullName}
                  onOrgNameChange={handleOrgNameChange}
                  onEmailChange={setEmail}
                  onTeamSizeChange={setTeamSize}
                  orgNameStatus={orgNameStatus}
                  onNext={goToStep2}
                />
              )}

              {currentStep === 1 && (
                <Step2
                  plans={plans}
                  plansLoading={plansLoading}
                  selectedPlanId={selectedPlanId}
                  teamSize={teamSize}
                  onSelect={setSelectedPlanId}
                  onNext={handleSubmit}
                  onBack={() => setCurrentStep(0)}
                  submitting={submitting}
                  error={submitError}
                />
              )}
            </>
          )}

          <p className="mt-8 text-center text-sm text-text-muted">
            Already have an account?{" "}
            <a
              href="/login"
              className="font-medium text-brand-primary hover:underline"
            >
              Sign in
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
