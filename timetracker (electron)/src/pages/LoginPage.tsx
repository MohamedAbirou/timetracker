import { useAppStore } from "@/store/useAppStore";
import { LoaderCircle } from "lucide-react";
import { JSX, useState } from "react";
import icon from "../../resources/azora.png";

export default function LoginPage(): JSX.Element {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { login, selectOrg, error, isLoading, orgsRequired, organizations } =
    useAppStore();

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!email || !password) return;
    await login(email, password);
  };

  // ── Org picker (multi-org users) ──────────────────────────
  if (orgsRequired && organizations.length > 0) {
    return (
      <div className="flex items-center justify-center h-full bg-linear-to-br from-slate-50 via-white to-purple-50/30 p-8">
        <div className="w-full max-w-sm animate-scale-in space-y-6">
          <div className="text-center">
            <div className="w-12 h-12 bg-white rounded-xl flex items-center justify-center mx-auto mb-5 shadow-lg shadow-primary/10">
              <img src={icon} className="w-8 h-8 object-contain" />
            </div>
            <h1 className="text-xl font-semibold text-text-primary">
              Select Organization
            </h1>
            <p className="text-sm text-text-muted mt-1">
              Choose the workspace you want to track time for
            </p>
          </div>

          <div className="space-y-2">
            {organizations.map((org) => (
              <button
                key={org.orgId}
                onClick={() => selectOrg(org.orgId)}
                disabled={isLoading}
                className="w-full flex items-center justify-between rounded-xl border border-border bg-surface px-4 py-3 text-left hover:border-primary hover:bg-primary/5 disabled:opacity-50 transition-all"
              >
                <div>
                  <p className="text-sm font-medium text-text-primary">
                    {org.orgName}
                  </p>
                  <p className="text-xs text-text-muted capitalize">
                    {org.role.toLowerCase()}
                  </p>
                </div>
                {isLoading ? (
                  <LoaderCircle className="w-4 h-4 animate-spin text-primary" />
                ) : (
                  <span className="text-xs text-text-faint">→</span>
                )}
              </button>
            ))}
          </div>

          {error && (
            <div className="text-sm text-danger bg-danger-light px-3 py-2 rounded-lg">
              {error}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Standard login form ───────────────────────────────────
  return (
    <div className="flex items-center justify-center h-full bg-linear-to-br from-slate-50 via-white to-purple-50/30 p-8">
      <div className="w-full max-w-sm animate-scale-in">
        {/* Branding */}
        <div className="text-center mb-10">
          <div className="w-12 h-12 bg-white rounded-xl flex items-center justify-center mx-auto mb-5 shadow-lg shadow-primary/10">
            <img src={icon} className="w-8 h-8 object-contain" />
          </div>
          <h1 className="text-xl font-semibold text-text-primary">
            Azora TimeTracker
          </h1>
          <p className="text-sm text-text-muted mt-1">
            Sign in to your account
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="email"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Email address
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full h-10 px-3 text-sm bg-surface border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all placeholder:text-text-faint"
              required
              autoFocus
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full h-10 px-3 text-sm bg-surface border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all placeholder:text-text-faint"
              required
            />
          </div>

          {error && (
            <div className="text-sm text-danger bg-danger-light px-3 py-2 rounded-lg animate-slide-up">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading || !email || !password}
            className="w-full h-10 bg-primary text-white text-sm font-medium rounded-lg hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-[0.98]"
          >
            {isLoading ? (
              <span className="flex items-center justify-center gap-2">
                <LoaderCircle className="animate-spin w-4 h-4" />
                Signing in...
              </span>
            ) : (
              "Sign In"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
