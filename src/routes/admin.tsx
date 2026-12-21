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
  UserRound,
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
  const [expiryMode, setExpiryMode] = useState<"days" | "date">("days");
  const [grantDays, setGrantDays] = useState("14");
  const [expiryDate, setExpiryDate] = useState("");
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
    if (!client) return;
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
    setExpiryMode("days");
    setGrantDays("14");
    setExpiryDate("");
  }

  function submitGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!grantUser) return;
    const payload: Record<string, unknown> = {
      operation: "grant",
      targetUserId: grantUser.id,
      plan: grantPlan,
    };
    if (expiryMode === "days") payload["days"] = Number(grantDays);
    else if (expiryDate)
      payload["expiresAt"] = new Date(`${expiryDate}T23:59:59.999Z`).toISOString();
    void postAction(payload, grantUser.id);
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
    { id: "expired", label: "Expired", count: undefined },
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
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Joined</th>
                  <th>Plan</th>
                  <th>Journal trades</th>
                  <th>Current streak (UTC days)</th>
                  <th>Request note</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleUsers.map((member) => {
                  const pendingRequest = member.pendingRequests[0];
                  const actionBusy = workingId === member.id || workingId === pendingRequest?.id;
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
                        <span className={`admin-state ${member.state}`}>
                          {member.state === "active"
                            ? `${member.currentPlan === "weekly" ? "Weekly" : "Monthly"} Pro`
                            : member.state}
                        </span>
                        {member.expiresAt && (
                          <small>Until {formatDateOnly(member.expiresAt)}</small>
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
                            >
                              <Check size={15} /> Approve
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
        )}
        <p className="admin-data-note">
          <UserRound size={15} /> Journal totals and streaks are calculated from signed-in account
          records; the streak uses UTC calendar days. Payment notes are limited to 500 characters.
        </p>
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
            <fieldset className="admin-expiry-modes">
              <legend>Expiry</legend>
              <label>
                <input
                  type="radio"
                  name="expiry-mode"
                  value="days"
                  checked={expiryMode === "days"}
                  onChange={() => setExpiryMode("days")}
                />{" "}
                Number of days
              </label>
              <label>
                <input
                  type="radio"
                  name="expiry-mode"
                  value="date"
                  checked={expiryMode === "date"}
                  onChange={() => setExpiryMode("date")}
                />{" "}
                Exact date
              </label>
            </fieldset>
            {expiryMode === "days" ? (
              <label>
                Access duration (1–3650 days)
                <input
                  type="number"
                  min="1"
                  max="3650"
                  required
                  value={grantDays}
                  onChange={(event) => setGrantDays(event.target.value)}
                />
              </label>
            ) : (
              <label>
                Access through
                <input
                  type="date"
                  required
                  value={expiryDate}
                  onChange={(event) => setExpiryDate(event.target.value)}
                />
              </label>
            )}
            <p className="admin-modal-note">
              Granting replaces any current active pass. The change and expiry are recorded in the
              admin audit log.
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
