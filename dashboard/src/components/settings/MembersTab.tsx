import {
  createInvitationApi,
  listInvitationsApi,
  listMembersApi,
  removeMemberApi,
  revokeInvitationApi,
  updateMemberApi,
} from "@/api/organizations.api";
import { useAuthStore } from "@/store/useAuthStore";
import type { Invitation, Member } from "@/types";
import { getApiErrorMessage } from "@/utils/apiError";
import { cn } from "@/utils/cn";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  Mail,
  MoreHorizontal,
  Plus,
  UserMinus,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/** Roles that are allowed to access the tracker dashboard */
const DASHBOARD_ROLES = ["OWNER", "ADMIN", "MANAGER"] as const;

export function MembersTab() {
  const { currentOrgId, isOwnerOrAdmin } = useAuthStore();
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInviteModal, setShowInviteModal] = useState(false);

  useEffect(() => {
    if (!currentOrgId) return;
    setLoading(true);
    Promise.all([
      listMembersApi(currentOrgId),
      listInvitationsApi(currentOrgId),
    ])
      .then(([m, i]) => {
        setMembers(m);
        setInvitations(i);
      })
      .finally(() => setLoading(false));
  }, [currentOrgId]);

  async function handleRoleChange(userId: number, role: string) {
    if (!currentOrgId) return;
    try {
      await updateMemberApi(currentOrgId, userId, { role });
      setMembers((prev) =>
        prev.map((m) => (m.userId === userId ? { ...m, role } : m)),
      );
      toast.success(`Role updated to ${role.toLowerCase()}.`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to update role."));
    }
  }

  async function handleRemoveMember(userId: number) {
    if (!currentOrgId) return;
    try {
      await removeMemberApi(currentOrgId, userId);
      setMembers((prev) => prev.filter((m) => m.userId !== userId));
      toast.success("Member removed.");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to remove member."));
    }
  }

  async function handleRevokeInvitation(invId: string) {
    if (!currentOrgId) return;
    try {
      await revokeInvitationApi(currentOrgId, invId);
      setInvitations((prev) => prev.filter((i) => i.id !== invId));
      toast.success("Invitation revoked.");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to revoke invitation."));
    }
  }

  if (loading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-14 animate-pulse rounded-lg bg-surface-hover"
          />
        ))}
      </div>
    );
  }

  // Split members: dashboard users (can log in) vs tracked employees (data subjects only)
  const dashboardUsers = members.filter((m) =>
    (DASHBOARD_ROLES as readonly string[]).includes(m.role),
  );
  const trackedEmployees = members.filter((m) => m.role === "MEMBER");
  const pendingInvitations = invitations.filter((i) => i.status === "PENDING");

  return (
    <div className="space-y-8">
      {/* ── Dashboard Users ─────────────────────────────────── */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-text-primary">
              Dashboard Users
            </h3>
            <p className="mt-0.5 text-xs text-text-muted">
              OWNER, ADMIN, and MANAGER — people who can log into this dashboard
            </p>
          </div>
          {isOwnerOrAdmin() && (
            <button
              onClick={() => setShowInviteModal(true)}
              className="flex items-center gap-1.5 rounded-lg bg-brand-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              Invite User
            </button>
          )}
        </div>

        <div className="space-y-2">
          {dashboardUsers.length === 0 ? (
            <p className="py-4 text-center text-sm text-text-muted">
              No other dashboard users yet.
            </p>
          ) : (
            dashboardUsers.map((member) => (
              <MemberRow
                key={member.id}
                member={member}
                canManage={isOwnerOrAdmin()}
                onRoleChange={handleRoleChange}
                onRemove={handleRemoveMember}
              />
            ))
          )}
        </div>

        {/* Pending invitations */}
        {pendingInvitations.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-medium uppercase tracking-wider text-text-muted">
              Pending Invitations
            </h4>
            {pendingInvitations.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-lg border border-border bg-surface-card px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <Mail className="h-4 w-4 text-text-muted" />
                  <div>
                    <p className="text-sm font-medium text-text-primary">
                      {inv.email}
                    </p>
                    <p className="text-xs text-text-muted capitalize">
                      {inv.role.toLowerCase()} · Expires{" "}
                      {new Date(inv.expiresAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                {isOwnerOrAdmin() && (
                  <button
                    onClick={() => handleRevokeInvitation(inv.id)}
                    className="rounded p-1.5 text-text-muted hover:bg-signal-error/10 hover:text-signal-error"
                    title="Revoke invitation"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── Tracked Employees ───────────────────────────────── */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-text-primary">
              Tracked Employees
              <span className="ml-2 rounded-full bg-surface-hover px-2 py-0.5 text-xs font-normal text-text-muted">
                {trackedEmployees.length}
              </span>
            </h3>
            <p className="mt-0.5 text-xs text-text-muted">
              Employees use the desktop tracking app. Added via the Client API.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {trackedEmployees.length === 0 ? (
            <p className="py-4 text-center text-sm text-text-muted">
              No employees added yet. Use the Client API to provision employees
              who will use the desktop tracking app.
            </p>
          ) : (
            trackedEmployees.map((member) => (
              <EmployeeRow key={member.id} member={member} />
            ))
          )}
        </div>
      </section>

      {/* Invite modal */}
      {showInviteModal && currentOrgId && (
        <InviteModal
          orgId={currentOrgId}
          onClose={() => setShowInviteModal(false)}
          onInvited={(inv) => {
            setInvitations((prev) => [...prev, inv]);
            setShowInviteModal(false);
          }}
        />
      )}
    </div>
  );
}

function MemberRow({
  member,
  canManage,
  onRoleChange,
  onRemove,
}: {
  member: Member;
  canManage: boolean;
  onRoleChange: (userId: number, role: string) => void;
  onRemove: (userId: number) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node))
        setMenuOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-surface-card px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-primary/10 text-sm font-bold text-brand-primary">
          {member.fullName
            .split(" ")
            .map((n) => n[0])
            .join("")
            .slice(0, 2)
            .toUpperCase()}
        </div>
        <div>
          <p className="text-sm font-medium text-text-primary">
            {member.fullName}
          </p>
          <p className="text-xs text-text-muted">{member.email}</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-medium",
            member.role === "OWNER"
              ? "bg-brand-primary/10 text-brand-primary"
              : member.role === "ADMIN"
                ? "bg-signal-warning/10 text-signal-warning"
                : "bg-surface-hover text-text-muted",
          )}
        >
          {member.role}
        </span>

        {canManage && member.role !== "OWNER" && (
          <div className="relative" ref={ref}>
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              className="rounded p-1.5 text-text-muted hover:bg-surface-hover hover:text-text-primary"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full z-50 mt-1 w-44 rounded-lg border border-border bg-surface-raised py-1 shadow-card">
                {/* Only promote/demote between ADMIN and MANAGER — never to MEMBER */}
                {(["ADMIN", "MANAGER"] as const)
                  .filter((r) => r !== member.role)
                  .map((role) => (
                    <button
                      key={role}
                      onClick={() => {
                        onRoleChange(member.userId, role);
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:bg-surface-hover"
                    >
                      <ChevronDown className="h-3 w-3" />
                      Make {role.toLowerCase()}
                    </button>
                  ))}
                <div className="my-1 border-t border-border-subtle" />
                <button
                  onClick={() => {
                    onRemove(member.userId);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-sm text-signal-error hover:bg-signal-error/10"
                >
                  <UserMinus className="h-3 w-3" />
                  Remove access
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function EmployeeRow({ member }: { member: Member }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-surface-card px-4 py-3 opacity-80">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-hover text-sm font-bold text-text-muted">
          {member.fullName
            .split(" ")
            .map((n) => n[0])
            .join("")
            .slice(0, 2)
            .toUpperCase()}
        </div>
        <div>
          <p className="text-sm font-medium text-text-primary">
            {member.fullName}
          </p>
          <p className="text-xs text-text-muted">{member.email}</p>
        </div>
      </div>
      <span className="rounded-full bg-surface-hover px-2.5 py-0.5 text-xs font-medium text-text-muted">
        tracked via API
      </span>
    </div>
  );
}

function InviteModal({
  orgId,
  onClose,
  onInvited,
}: {
  orgId: string;
  onClose: () => void;
  onInvited: (inv: Invitation) => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<string>("ADMIN");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    invitationUrl: string;
    emailSent: boolean;
    invitation: Invitation;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await createInvitationApi(orgId, { email, role });
      setResult(data);
      toast.success(`Invitation sent to ${data.invitation.email}.`);
      onInvited(data.invitation);
    } catch (err) {
      const message = getApiErrorMessage(err, "Failed to send invitation.");
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy() {
    if (!result) return;
    await navigator.clipboard.writeText(result.invitationUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-surface-card p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-text-primary">
              Invite user
            </h3>
            <p className="mt-0.5 text-xs text-text-muted">
              Dashboard access only. Invited users can log into this dashboard.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-text-muted hover:text-text-primary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {result ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-lg bg-signal-success/10 px-4 py-3">
              <Check className="h-5 w-5 flex-shrink-0 text-signal-success" />
              <div>
                <p className="text-sm font-medium text-signal-success">
                  Invitation sent to {result.invitation.email}
                </p>
                {result.emailSent ? (
                  <p className="text-xs text-text-muted">
                    An email was sent with the invitation link.
                  </p>
                ) : (
                  <p className="text-xs text-text-muted">
                    Email delivery is not configured. Share the link below
                    manually.
                  </p>
                )}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-text-secondary">
                Invitation link
              </p>
              <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-overlay p-2">
                <code className="flex-1 overflow-x-auto text-xs text-text-secondary">
                  {result.invitationUrl}
                </code>
                <button
                  onClick={handleCopy}
                  className="flex-shrink-0 rounded p-1.5 text-text-muted hover:bg-surface-hover"
                  title="Copy link"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-signal-success" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-full rounded-lg bg-brand-primary py-2.5 text-sm font-medium text-white hover:bg-brand-hover"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {error && (
              <div className="mb-4 flex items-center gap-2 rounded-lg bg-signal-error/10 px-4 py-3 text-sm text-signal-error">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">
                  Email address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="manager@company.com"
                  className="w-full rounded-lg border border-border bg-surface-overlay py-2.5 px-4 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">
                  Role
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface-overlay py-2.5 px-4 text-sm text-text-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                >
                  <option value="MANAGER">
                    Manager — can view tracking data in this dashboard
                  </option>
                  <option value="ADMIN">
                    Admin — full org management access
                  </option>
                </select>
                <p className="text-xs text-text-muted">
                  This person will receive an invite link to access this
                  dashboard.
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-surface-hover"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60"
                >
                  {loading ? "Sending..." : "Send invitation"}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
