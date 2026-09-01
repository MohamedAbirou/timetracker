import { useAuthStore } from "@/store/useAuthStore";
import { getPostAuthPath } from "@/utils/authRedirect";
import { AlertCircle, CheckCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import client from "@/api/client";

interface InvitationDetails {
  valid: boolean;
  status: string;
  reason?: string;
  orgName: string;
  inviterName: string;
  email: string;
  role: string;
  expiresAt: string;
}

type PageState =
  | { phase: "loading" }
  | { phase: "invalid"; reason: string }
  | { phase: "needs_registration"; details: InvitationDetails }
  | { phase: "ready"; details: InvitationDetails }
  | { phase: "accepting" }
  | { phase: "error"; message: string };

export default function InvitationAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { setAuth, setOrg } = useAuthStore();

  const [pageState, setPageState] = useState<PageState>({ phase: "loading" });
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // ── Load invitation details ──────────────────────────────────────────────
  useEffect(() => {
    if (!token) {
      setPageState({ phase: "invalid", reason: "Missing invitation token." });
      return;
    }

    client
      .get(`/auth/invitations/${token}`)
      .then(({ data }: { data: InvitationDetails }) => {
        if (!data.valid) {
          setPageState({
            phase: "invalid",
            reason:
              data.reason === "expired"
                ? "This invitation has expired. Ask the admin to send a new one."
                : data.reason === "accepted"
                  ? "This invitation has already been used."
                  : data.reason === "revoked"
                    ? "This invitation was revoked."
                    : "This invitation is no longer valid.",
          });
          return;
        }

        // Check if this email already has an account by attempting accept with no body.
        // Backend returns 400 with needsRegistration:true only when the user doesn't exist.
        // We probe this upfront so we know whether to show a registration form.
        client
          .post(`/auth/invitations/accept/${token}`, {})
          .then(({ data: acceptData }) => {
            // User already existed — accepted immediately
            finalizeAcceptance(acceptData);
          })
          .catch((err) => {
            const errData = err?.response?.data;
            if (errData?.needsRegistration) {
              setPageState({ phase: "needs_registration", details: data });
            } else {
              // Some other error — show it
              setPageState({
                phase: "error",
                message:
                  errData?.message ||
                  "Failed to process invitation. Please try again.",
              });
            }
          });
      })
      .catch((err) => {
        setPageState({
          phase: "invalid",
          reason:
            err?.response?.data?.message ||
            "Invalid invitation link. It may have already been used or expired.",
        });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function finalizeAcceptance(data: {
    token: string;
    user: { id: string; email: string; fullName: string; platformRole: string };
    organization: { id: string; name: string; role: string };
  }) {
    const organization = {
      id: data.organization.id,
      orgId: data.organization.id,
      orgName: data.organization.name,
      role: data.organization.role,
    };

    // Log in as the invited user — NOT the current session user
    const user = {
      id: Number(data.user.id),
      email: data.user.email,
      fullName: data.user.fullName,
      platformRole: data.user.platformRole as
        | "PLATFORM_ADMIN"
        | "CRM_MEMBER"
        | "SUBSCRIBER",
      jobTitle: null,
      accessLevel: null,
      avatarUrl: null,
    };

    setAuth(data.token, user, [organization]);
    setOrg(organization.orgId, organization.role, data.token);
    navigate(
      getPostAuthPath({
        token: data.token,
        user,
        organizations: [organization],
        currentOrgId: organization.orgId,
      }) || "/login",
      { replace: true },
    );
  }

  async function handleRegisterAndAccept(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || password.length < 8) return;

    setPageState({ phase: "accepting" });

    try {
      const { data } = await client.post(`/auth/invitations/accept/${token}`, {
        fullName: fullName.trim(),
        password,
      });
      finalizeAcceptance(data);
    } catch (err: any) {
      setPageState({
        phase: "error",
        message:
          err?.response?.data?.message ||
          "Failed to create account. Please try again.",
      });
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-base p-8">
      <div className="w-full max-w-sm">
        {/* Loading */}
        {pageState.phase === "loading" && (
          <div className="space-y-4 text-center">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-brand-primary" />
            <p className="text-text-muted">Loading invitation...</p>
          </div>
        )}

        {/* Accepting (submitting) */}
        {pageState.phase === "accepting" && (
          <div className="space-y-4 text-center">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-brand-primary" />
            <p className="text-text-muted">Setting up your account...</p>
          </div>
        )}

        {/* Invalid invitation */}
        {pageState.phase === "invalid" && (
          <div className="space-y-4 text-center">
            <AlertCircle className="mx-auto h-12 w-12 text-signal-error" />
            <h2 className="text-xl font-bold text-text-primary">
              Invitation unavailable
            </h2>
            <p className="text-sm text-text-muted">{pageState.reason}</p>
            <a
              href="/login"
              className="inline-block rounded-lg bg-brand-primary px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
            >
              Go to sign in
            </a>
          </div>
        )}

        {/* Error */}
        {pageState.phase === "error" && (
          <div className="space-y-4 text-center">
            <AlertCircle className="mx-auto h-12 w-12 text-signal-error" />
            <h2 className="text-xl font-bold text-text-primary">
              Something went wrong
            </h2>
            <p className="text-sm text-text-muted">{pageState.message}</p>
            <a
              href="/login"
              className="inline-block rounded-lg bg-brand-primary px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
            >
              Go to sign in
            </a>
          </div>
        )}

        {/* New user — registration form */}
        {pageState.phase === "needs_registration" && (
          <div className="space-y-6">
            <div className="text-center">
              <CheckCircle className="mx-auto mb-3 h-10 w-10 text-brand-primary" />
              <h2 className="text-xl font-bold text-text-primary">
                You're invited!
              </h2>
              <p className="mt-1 text-sm text-text-muted">
                <span className="font-medium text-text-primary">
                  {pageState.details.inviterName}
                </span>{" "}
                invited you to join{" "}
                <span className="font-medium text-text-primary">
                  {pageState.details.orgName}
                </span>{" "}
                as {pageState.details.role.toLowerCase()}.
              </p>
              <p className="mt-2 text-xs text-text-muted">
                Joining as{" "}
                <span className="font-mono text-text-secondary">
                  {pageState.details.email}
                </span>
              </p>
            </div>

            <form onSubmit={handleRegisterAndAccept} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-text-secondary">
                  Your full name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jane Smith"
                  required
                  className="w-full rounded-lg border border-border bg-surface-card px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-text-secondary">
                  Create a password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    minLength={8}
                    required
                    className="w-full rounded-lg border border-border bg-surface-card px-3 py-2 pr-10 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-secondary"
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
                disabled={!fullName.trim() || password.length < 8}
                className="w-full rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                Create account &amp; join
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
