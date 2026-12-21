import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownUp,
  ArrowLeft,
  Check,
  Clock3,
  Copy,
  Crown,
  History,
  Search,
  ShieldAlert,
  UsersRound,
  X,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useVaultAccount } from "@/components/subscriptions";
import { PageHeading, VaultShell } from "@/components/vault";

type AdminUser = {
  id: string;
  email: string;
  createdAt: string;
  state: "active" | "pending" | "expired" | "free";
  currentPlan: "weekly" | "monthly" | null;
  subscriptionStatus: "active" | "pending" | "expired" | "revoked" | "rejected" | null;
  approvedAt: string | null;
  expiresAt: string | null;
  tradeCount: number | null;
  currentStreak: number | null;
  telegramNote: string | null;
  pendingRequests: Array<{
    id: string;
    plan: "weekly" | "monthly";
    status: "pending" | "active" | "rejected" | "revoked" | "expired";
    price_cents: number;
    request_note: string | null;
    created_at: string;
  }>;
};

type AuditLog = {
  id: string;
  admin_email: string;
  target_user_id: string;
  action: string;
  plan: "weekly" | "monthly" | null;
  new_expiry: string | null;
  created_at: string;
};

type DirectoryResponse = {
  users: AdminUser[];
  auditLogs: AuditLog[];
  summary: {
    totalUsers: number;
    activeWeekly: number;
    activeMonthly: number;
    pendingRequests: number;
    expiredSubscriptions: number;
  };
};

type DirectoryFilter = "all" | "pending" | "active" | "expired" | "free";
const directoryKey = ["admin-user-directory"] as const;

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — DELTA VAULT" },
      { name: "description", content: "Manage members and subscription access." },
    ],
  }),
  component: AdminPage,
});

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function formatDateOnly(value: string | null | undefined) {
  return value ? value.slice(0, 10) : "—";
}

function formatRemainingDays(value: string | null | undefined) {
  if (!value) return "—";
  const remaining = Date.parse(value) - Date.now();
  if (!Number.isFinite(remaining)) return "—";
  if (remaining <= 0) return "Expired";
  const days = Math.ceil(remaining / (24 * 60 * 60 * 1000));
  return `${days} day${days === 1 ? "" : "s"} remaining`;
}

function formatTime(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function AdminPage() {
  const { client, user, loading, isAdmin } = useVaultAccount();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<DirectoryFilter>("all");
  const [search, setSearch] = useState("");
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const [grantUser, setGrantUser] = useState<AdminUser | null>(null);
  const [grantPlan, setGrantPlan] = useState<"weekly" | "monthly">("monthly");
  const [showAudit, setShowAudit] = useState(false);

  const directoryQuery = useQuery({
    queryKey: directoryKey,
    enabled: Boolean(client && isAdmin),
    refetchInterval: 20_000,
    queryFn: async (): Promise<DirectoryResponse> => {
      if (!client) throw new Error("Account service unavailable.");
      const { data } = await client.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session has expired.");
      const response = await fetch("/api/admin/subscriptions", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const payload = (await response.json()) as DirectoryResponse & { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not load the user directory.");
      return payload;
    },
  });

  const directory = directoryQuery.data;
  const visibleUsers = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return (directory?.users ?? []).filter((member) => {
      const matchesFilter = filter === "all" || member.state === filter;
      const matchesSearch =
        !normalizedSearch ||
        member.email.toLowerCase().includes(normalizedSearch) ||
        member.id.toLowerCase().includes(normalizedSearch);
      return matchesFilter && matchesSearch;
    });
  }, [directory?.users, filter, search]);

  async function postAction(payload: Record<string, unknown>, busyId: string) {
    if (!client) {
      setError("Admin service is unavailable. Refresh the page and try again.");
      return;
    }
    setError("");
    setWorkingId(busyId);
    try {
      const { data } = await client.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session has expired. Sign in again.");
      const response = await fetch("/api/admin/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "The subscription could not be updated.");
      await queryClient.invalidateQueries({ queryKey: directoryKey });
      await queryClient.invalidateQueries({ queryKey: ["vault-subscription"] });
      setGrantUser(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The subscription could not be updated.");
    } finally {
      setWorkingId("");
    }
  }

  function openGrant(member: AdminUser) {
    setGrantUser(member);
    setGrantPlan("monthly");
  }

  function submitGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!grantUser) return;
    void postAction(
      { operation: "grant", targetUserId: grantUser.id, plan: grantPlan },
      grantUser.id,
    );
  }

  if (loading) {
    return (
      <VaultShell>
        <div className="admin-access glass" role="status">
          Checking admin access…
        </div>
      </VaultShell>
    );
  }
  if (!user || !isAdmin) {
    return (
      <VaultShell>
        <section className="admin-access glass">
          <ShieldAlert size={22} />
          <span className="eyebrow">RESTRICTED AREA</span>
          <h1>Access denied</h1>
          <p>This page is available only to the designated, email-verified administrator.</p>
          <Link to="/" className="secondary-button">
            <ArrowLeft size={15} /> Return to dashboard
          </Link>
        </section>
      </VaultShell>
    );
  }

  const summary = directory?.summary;
  const filters: Array<{ id: DirectoryFilter; label: string; count: number | undefined }> = [
    { id: "all", label: "All members", count: summary?.totalUsers },
    { id: "pending", label: "Pending", count: summary?.pendingRequests },
    {
      id: "active",
      label: "Active Pro",
      count: (summary?.activeWeekly ?? 0) + (summary?.activeMonthly ?? 0),
    },
    { id: "expired", label: "Expired", count: summary?.expiredSubscriptions },
    { id: "free", label: "Free", count: undefined },
  ];

  return (
    <VaultShell>
      <PageHeading
        eyebrow="MEMBER OPERATIONS"
        title="User management"
        description={`Signed in as ${user.email}. Subscription changes are audited and take effect immediately on the server.`}
        action={
          <button
            className="secondary-button"
            type="button"
            onClick={() => void directoryQuery.refetch()}
          >
            <ArrowDownUp size={15} /> Refresh
          </button>
        }
      />
      {error && (
        <p className="account-message error" role="alert">
          {error}
        </p>
      )}
      {directoryQuery.isError && (
        <p className="account-message error" role="alert">
          {directoryQuery.error.message}
        </p>
      )}

      <section className="admin-metrics" aria-label="Membership totals">
        <article className="glass admin-metric">
          <span>
            <UsersRound size={16} /> Total users
          </span>
          <strong>{summary?.totalUsers ?? "—"}</strong>
        </article>
        <article className="glass admin-metric">
          <span>
            <Clock3 size={16} /> Pending requests
          </span>
          <strong>{summary?.pendingRequests ?? "—"}</strong>
        </article>
        <article className="glass admin-metric">
          <span>
            <Crown size={16} /> Active weekly
          </span>
          <strong>{summary?.activeWeekly ?? "—"}</strong>
        </article>
        <article className="glass admin-metric">
          <span>
            <Crown size={16} /> Active monthly
          </span>
          <strong>{summary?.activeMonthly ?? "—"}</strong>
        </article>
        <article className="glass admin-metric">
          <span>
            <Clock3 size={16} /> Expired
          </span>
          <strong>{summary?.expiredSubscriptions ?? "—"}</strong>
        </article>
      </section>

      <section className="admin-directory glass" aria-labelledby="directory-heading">
        <div className="admin-directory-heading">
          <div>
            <span className="eyebrow">ACCOUNT DIRECTORY</span>
            <h2 id="directory-heading">Members</h2>
          </div>
          <label className="admin-search">
            <Search size={16} />
            <span className="sr-only">Search members by email or user ID</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search email or user ID"
            />
          </label>
        </div>
        <div className="admin-filters" aria-label="Filter members">
          {filters.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={filter === item.id}
              className={filter === item.id ? "admin-filter active" : "admin-filter"}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
              {item.count !== undefined && <span>{item.count}</span>}
            </button>
          ))}
        </div>

        {directoryQuery.isPending ? (
          <div className="admin-empty" role="status">
            Loading the member directory…
          </div>
        ) : visibleUsers.length === 0 ? (
          <div className="admin-empty">No members match this view.</div>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Joined</th>
                    <th>Plan</th>
                    <th>Status</th>
                    <th>Approved at</th>
                    <th>Expires</th>
                    <th>Journal trades</th>
                    <th>Current streak (UTC days)</th>
                    <th>Request note</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleUsers.map((member) => {
                    const pendingRequest = member.pendingRequests[0];
                    return (
                      <tr key={member.id}>
                        <td className="admin-member-cell">
                          <strong>{member.email}</strong>
                          <button
                            type="button"
                            className="admin-copy-id"
                            aria-label={`Copy user ID for ${member.email}`}
                            onClick={() => void navigator.clipboard.writeText(member.id)}
                          >
                            <span>{member.id}</span>
                            <Copy size={12} aria-hidden="true" />
                          </button>
                        </td>
                        <td>{formatDateOnly(member.createdAt)}</td>
                        <td>
                          {member.currentPlan
                            ? `${member.currentPlan === "weekly" ? "Weekly $4.99" : "Monthly $14.99"} Pro`
                            : "—"}
                        </td>
                        <td>
                          <span className={`admin-state ${member.state}`}>
                            {member.subscriptionStatus ?? member.state}
                          </span>
                        </td>
                        <td>{formatDate(member.approvedAt)}</td>
                        <td>
                          {member.expiresAt ? (
                            <>
                              <span>{formatDate(member.expiresAt)}</span>
                              <small>{formatRemainingDays(member.expiresAt)}</small>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>{member.tradeCount ?? 0}</td>
                        <td>{member.currentStreak ?? 0} days</td>
                        <td className="admin-note-cell" title={member.telegramNote ?? undefined}>
                          {member.telegramNote || "—"}
                        </td>
                        <td className="admin-row-actions">
                          {pendingRequest && (
                            <div className="admin-pending-actions">
                              <span>
                                {pendingRequest.plan} · $
                                {((pendingRequest.price_cents ?? 0) / 100).toFixed(2)}
                              </span>
                              <button
                                type="button"
                                disabled={Boolean(workingId)}
                                onClick={() =>
                                  void postAction(
                                    {
                                      operation: "approve",
                                      targetUserId: member.id,
                                      plan: pendingRequest.plan,
                                      subscriptionId: pendingRequest.id,
                                    },
                                    pendingRequest.id,
                                  )
                                }
                                aria-label={`Approve ${pendingRequest.plan} request for ${member.email}`}
                                aria-busy={workingId === pendingRequest.id}
                              >
                                <Check size={15} />
                                {workingId === pendingRequest.id ? "Saving…" : "Approve"}
                              </button>
                              <button
                                type="button"
                                className="admin-icon-action"
                                disabled={Boolean(workingId)}
                                onClick={() =>
                                  void postAction(
                                    {
                                      operation: "reject",
                                      targetUserId: member.id,
                                      subscriptionId: pendingRequest.id,
                                    },
                                    pendingRequest.id,
                                  )
                                }
                                aria-label={`Reject request for ${member.email}`}
                              >
                                <X size={15} />
                              </button>
                            </div>
                          )}
                          <div className="admin-row-actions-main">
                            {member.state === "active" && (
                              <button
                                type="button"
                                className="admin-text-action danger"
                                disabled={Boolean(workingId)}
                                onClick={() => {
                                  if (window.confirm(`Revoke Pro access for ${member.email}?`))
                                    void postAction(
                                      { operation: "revoke", targetUserId: member.id },
                                      member.id,
                                    );
                                }}
                              >
                                Revoke Pro
                              </button>
                            )}
                            {member.state !== "active" && (
                              <button
                                type="button"
                                className="admin-text-action"
                                disabled={Boolean(workingId)}
                                onClick={() => openGrant(member)}
                              >
                                <Crown size={14} /> Grant Pro
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="admin-member-cards">
              {visibleUsers.map((member) => {
                const pendingRequest = member.pendingRequests[0];
                return (
                  <article className="glass admin-member-card" key={member.id}>
                    <div className="admin-member-card-heading">
                      <div className="admin-member-card-identity">
                        <strong>{member.email}</strong>
                        <button
                          type="button"
                          className="admin-copy-id"
                          aria-label={`Copy user ID for ${member.email}`}
                          onClick={() => void navigator.clipboard.writeText(member.id)}
                        >
                          <span>{member.id}</span>
                          <Copy size={12} aria-hidden="true" />
                        </button>
                      </div>
                      <span className={`admin-state ${member.state}`}>
                        {member.subscriptionStatus ?? member.state}
                      </span>
                    </div>
                    <div className="admin-member-card-facts">
                      <div>
                        <span>Plan</span>
                        <strong>
                          {member.currentPlan
                            ? `${member.currentPlan === "weekly" ? "Weekly" : "Monthly"} Pro`
                            : "No active plan"}
                        </strong>
                      </div>
                      <div>
                        <span>Approved</span>
                        <strong>{formatDateOnly(member.approvedAt)}</strong>
                      </div>
                      <div>
                        <span>Expires</span>
                        <strong>
                          {member.expiresAt
                            ? `${formatDateOnly(member.expiresAt)} · ${formatRemainingDays(member.expiresAt)}`
                            : "—"}
                        </strong>
                      </div>
                    </div>
                    {pendingRequest && (
                      <p className="admin-member-card-note">
                        Request note: {member.telegramNote || "No note provided"}
                      </p>
                    )}
                    <div className="admin-member-card-actions">
                      {pendingRequest && (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(workingId)}
                            onClick={() =>
                              void postAction(
                                {
                                  operation: "approve",
                                  targetUserId: member.id,
                                  plan: pendingRequest.plan,
                                  subscriptionId: pendingRequest.id,
                                },
                                pendingRequest.id,
                              )
                            }
                          >
                            <Check size={15} />
                            {workingId === pendingRequest.id ? "Saving…" : "Approve"}
                          </button>
                          <button
                            type="button"
                            className="admin-card-secondary"
                            disabled={Boolean(workingId)}
                            onClick={() =>
                              void postAction(
                                {
                                  operation: "reject",
                                  targetUserId: member.id,
                                  subscriptionId: pendingRequest.id,
                                },
                                pendingRequest.id,
                              )
                            }
                          >
                            <X size={15} /> Reject
                          </button>
                        </>
                      )}
                      {member.state === "active" ? (
                        <button
                          type="button"
                          className="admin-card-secondary"
                          disabled={Boolean(workingId)}
                          onClick={() => {
                            if (window.confirm(`Revoke Pro access for ${member.email}?`))
                              void postAction(
                                { operation: "revoke", targetUserId: member.id },
                                member.id,
                              );
                          }}
                        >
                          Revoke Pro
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="admin-card-secondary"
                          disabled={Boolean(workingId)}
                          onClick={() => openGrant(member)}
                        >
                          <Crown size={14} /> Grant Pro
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
        <details className="admin-data-note">
          <summary>Directory data and UTC streak details</summary>
          <p>
            Journal totals and streaks are calculated from signed-in account records; the streak
            uses UTC calendar days. Payment notes are limited to 500 characters.
          </p>
        </details>
      </section>

      <section className="admin-audit glass">
        <button
          className="admin-audit-toggle"
          type="button"
          aria-expanded={showAudit}
          onClick={() => setShowAudit((value) => !value)}
        >
          <span>
            <History size={17} /> Recent admin activity
          </span>
          <span>{showAudit ? "Hide" : "Show"}</span>
        </button>
        {showAudit && (
          <div className="admin-audit-list">
            {(directory?.auditLogs ?? []).length === 0 ? (
              <p className="admin-empty">No subscription actions recorded yet.</p>
            ) : (
              directory?.auditLogs.map((entry) => (
                <div className="admin-audit-row" key={entry.id}>
                  <span>
                    <strong>{entry.action.replaceAll("_", " ")}</strong>
                    <small>
                      {entry.plan ? `${entry.plan} · ` : ""}
                      {entry.admin_email} · member {entry.target_user_id}
                    </small>
                  </span>
                  <time dateTime={entry.created_at}>{formatTime(entry.created_at)}</time>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      <Link to="/" className="text-link admin-back">
        <ArrowLeft size={14} /> Back to vault
      </Link>

      <Dialog
        open={Boolean(grantUser)}
        onOpenChange={(open) => {
          if (!open) setGrantUser(null);
        }}
      >
        <DialogContent className="admin-grant-modal">
          <DialogHeader>
            <span className="eyebrow">MANUAL ACCESS</span>
            <DialogTitle>Grant Pro access</DialogTitle>
            <DialogDescription>{grantUser?.email}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitGrant}>
            <label>
              Plan
              <select
                value={grantPlan}
                onChange={(event) => setGrantPlan(event.target.value as "weekly" | "monthly")}
              >
                <option value="weekly">Weekly pass · $4.99</option>
                <option value="monthly">Monthly Pro · $14.99</option>
              </select>
            </label>
            <p className="admin-modal-note">
              Weekly access lasts 7 days and Monthly Pro lasts 30 days. If this member already has
              active access, the new period extends from the later of now or their current expiry.
              The change and expiry are recorded in the admin audit log.
            </p>
            <div className="admin-modal-actions">
              <button type="button" className="secondary-button" onClick={() => setGrantUser(null)}>
                Cancel
              </button>
              <button type="submit" className="primary-button" disabled={Boolean(workingId)}>
                {workingId ? "Saving…" : "Grant access"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </VaultShell>
  );
}
