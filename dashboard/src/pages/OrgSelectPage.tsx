import { selectOrgApi } from "@/api/auth.api";
import { useAuthStore } from "@/store/useAuthStore";
import { Building2, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

export default function OrgSelectPage() {
  const navigate = useNavigate();
  const { organizations, setOrg } = useAuthStore();
  const [loading, setLoading] = useState<string | null>(null);

  async function handleSelect(orgId: string, role: string) {
    setLoading(orgId);
    try {
      const { token } = await selectOrgApi(orgId);
      setOrg(orgId, role, token);
      navigate("/", { replace: true });
    } catch {
      setLoading(null);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-base p-8">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-primary/10">
            <Building2 className="h-8 w-8 text-brand-primary" />
          </div>
          <h1 className="text-2xl font-bold text-text-primary">
            Select organization
          </h1>
          <p className="mt-2 text-sm text-text-muted">
            Choose which organization you want to work in.
          </p>
        </div>

        <div className="space-y-2">
          {organizations.map((org) => (
            <button
              key={org.orgId}
              onClick={() => handleSelect(org.orgId, org.role)}
              disabled={loading !== null}
              className="flex w-full items-center gap-3 rounded-lg border border-border bg-surface-card px-4 py-3 text-left transition-colors hover:border-brand-primary hover:bg-surface-hover disabled:opacity-60"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-primary/10">
                <Building2 className="h-5 w-5 text-brand-primary" />
              </div>
              <div className="flex-1">
                <div className="text-sm font-medium text-text-primary">
                  {org.orgName}
                </div>
                <div className="text-xs text-text-muted capitalize">
                  {org.role.toLowerCase()}
                </div>
              </div>
              {loading === org.orgId ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
              ) : (
                <ChevronRight className="h-4 w-4 text-text-muted" />
              )}
            </button>
          ))}
        </div>

        <div className="mt-4">
          <button
            onClick={() => navigate("/create-org")}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border py-3 text-sm font-medium text-text-muted transition-colors hover:border-brand-primary hover:text-brand-primary"
          >
            <Plus className="h-4 w-4" />
            Create new organization
          </button>
        </div>
      </div>
    </div>
  );
}
