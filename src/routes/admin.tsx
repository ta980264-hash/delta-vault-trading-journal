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
import { useLanguage } from "@/lib/i18n";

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

function formatRemainingDays(
  value: string | null | undefined,
  t: (english: string, burmese: string) => string,
) {
  if (!value) return "—";
  const remaining = Date.parse(value) - Date.now();
  if (!Number.isFinite(remaining)) return "—";
  if (remaining <= 0) return t("Expired", "သက်တမ်းကုန်ဆုံးပြီး");
  const days = Math.ceil(remaining / (24 * 60 * 60 * 1000));
  return t(`${days} day${days === 1 ? "" : "s"} remaining`, `ရက် ${days} ကျန်ရှိ`);
}

function memberStateLabel(value: string, t: (english: string, burmese: string) => string) {
  switch (value) {
    case "active":
      return t("active", "အသုံးပြုနိုင်သည်");
    case "pending":
      return t("pending", "စောင့်ဆိုင်းနေသည်");
    case "expired":
      return t("expired", "သက်တမ်းကုန်ဆုံးပြီး");
    case "revoked":
      return t("revoked", "ရုပ်သိမ်းပြီး");
    case "rejected":
      return t("rejected", "ပယ်ချပြီး");
    case "free":
      return t("free", "Free");
    default:
      return value;
  }
}

function formatTime(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function AdminPage() {
  const { t } = useLanguage();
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
      setError(
        t(
          "Admin service is unavailable. Refresh the page and try again.",
          "Admin ဝန်ဆောင်မှုကို မရနိုင်ပါ။ စာမျက်နှာကို refresh လုပ်ပြီး ထပ်စမ်းပါ။",
        ),
      );
      return;
    }
    setError("");
    setWorkingId(busyId);
    try {
      const { data } = await client.auth.getSession();
      const token = data.session?.access_token;
      if (!token)
        throw new Error(
          t(
            "Your session has expired. Sign in again.",
            "သင့် session သက်တမ်းကုန်သွားပါပြီ။ ထပ်မံ sign in လုပ်ပါ။",
          ),
        );
      const response = await fetch("/api/admin/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok)
        throw new Error(
          result.error ??
            t("The subscription could not be updated.", "Subscription ကို အပ်ဒိတ်လုပ်၍ မရပါ။"),
        );
      await queryClient.invalidateQueries({ queryKey: directoryKey });
      await queryClient.invalidateQueries({ queryKey: ["vault-subscription"] });
      setGrantUser(null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t("The subscription could not be updated.", "Subscription ကို အပ်ဒိတ်လုပ်၍ မရပါ။"),
      );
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
          {t("Checking admin access…", "Admin အသုံးပြုခွင့်ကို စစ်ဆေးနေသည်…")}
        </div>
      </VaultShell>
    );
  }
  if (!user || !isAdmin) {
    return (
      <VaultShell>
        <section className="admin-access glass">
          <ShieldAlert size={22} />
          <span className="eyebrow">{t("RESTRICTED AREA", "ကန့်သတ်ဧရိယာ")}</span>
          <h1>{t("Access denied", "ဝင်ရောက်ခွင့် မရှိပါ")}</h1>
          <p>
            {t(
              "This page is available only to the designated, email-verified administrator.",
              "ဤစာမျက်နှာကို သတ်မှတ်ထားသော အီးမေးလ်အတည်ပြုပြီး administrator သာ အသုံးပြုနိုင်သည်။",
            )}
          </p>
          <Link to="/" className="secondary-button">
            <ArrowLeft size={15} /> {t("Return to dashboard", "ဒက်ရှ်ဘုတ်သို့ ပြန်ရန်")}
          </Link>
        </section>
      </VaultShell>
    );
  }

  const summary = directory?.summary;
  const filters: Array<{ id: DirectoryFilter; label: string; count: number | undefined }> = [
    { id: "all", label: t("All members", "အဖွဲ့ဝင်အားလုံး"), count: summary?.totalUsers },
    { id: "pending", label: t("Pending", "စောင့်ဆိုင်းနေသည်"), count: summary?.pendingRequests },
    {
      id: "active",
      label: t("Active Pro", "Active Pro"),
      count: (summary?.activeWeekly ?? 0) + (summary?.activeMonthly ?? 0),
    },
    {
      id: "expired",
      label: t("Expired", "သက်တမ်းကုန်ဆုံးပြီး"),
      count: summary?.expiredSubscriptions,
    },
    { id: "free", label: "Free", count: undefined },
  ];

  return (
    <VaultShell>
      <PageHeading
        eyebrow={t("MEMBER OPERATIONS", "အဖွဲ့ဝင် စီမံခန့်ခွဲမှု")}
        title={t("User management", "အသုံးပြုသူ စီမံခန့်ခွဲမှု")}
        description={t(
          `Signed in as ${user.email}. Subscription changes are audited and take effect immediately on the server.`,
          `${user.email} ဖြင့် sign in ဝင်ထားသည်။ Subscription ပြောင်းလဲမှုများကို မှတ်တမ်းတင်ပြီး server တွင် ချက်ချင်း သက်ရောက်သည်။`,
        )}
        action={
          <button
            className="secondary-button"
            type="button"
            onClick={() => void directoryQuery.refetch()}
          >
            <ArrowDownUp size={15} /> {t("Refresh", "Refresh")}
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

      <section className="admin-metrics" aria-label={t("Membership totals", "အဖွဲ့ဝင် စုစုပေါင်း")}>
        <article className="glass admin-metric">
          <span>
            <UsersRound size={16} /> {t("Total users", "စုစုပေါင်း အသုံးပြုသူ")}
          </span>
          <strong>{summary?.totalUsers ?? "—"}</strong>
        </article>
        <article className="glass admin-metric">
          <span>
            <Clock3 size={16} /> {t("Pending requests", "စောင့်ဆိုင်းနေသော တောင်းဆိုမှုများ")}
          </span>
          <strong>{summary?.pendingRequests ?? "—"}</strong>
        </article>
        <article className="glass admin-metric">
          <span>
            <Crown size={16} /> {t("Active weekly", "Active weekly")}
          </span>
          <strong>{summary?.activeWeekly ?? "—"}</strong>
        </article>
        <article className="glass admin-metric">
          <span>
            <Crown size={16} /> {t("Active monthly", "Active monthly")}
          </span>
          <strong>{summary?.activeMonthly ?? "—"}</strong>
        </article>
        <article className="glass admin-metric">
          <span>
            <Clock3 size={16} /> {t("Expired", "သက်တမ်းကုန်ဆုံးပြီး")}
          </span>
          <strong>{summary?.expiredSubscriptions ?? "—"}</strong>
        </article>
      </section>

      <section className="admin-directory glass" aria-labelledby="directory-heading">
        <div className="admin-directory-heading">
          <div>
            <span className="eyebrow">{t("ACCOUNT DIRECTORY", "အကောင့် လမ်းညွှန်")}</span>
            <h2 id="directory-heading">{t("Members", "အဖွဲ့ဝင်များ")}</h2>
          </div>
          <label className="admin-search">
            <Search size={16} />
            <span className="sr-only">
              {t(
                "Search members by email or user ID",
                "အီးမေးလ် သို့မဟုတ် user ID ဖြင့် အဖွဲ့ဝင်ရှာရန်",
              )}
            </span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("Search email or user ID", "အီးမေးလ် သို့မဟုတ် user ID ရှာပါ")}
            />
          </label>
        </div>
        <div className="admin-filters" aria-label={t("Filter members", "အဖွဲ့ဝင်များ စစ်ထုတ်ရန်")}>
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
            {t("Loading the member directory…", "အဖွဲ့ဝင် လမ်းညွှန်ကို ရယူနေသည်…")}
          </div>
        ) : visibleUsers.length === 0 ? (
          <div className="admin-empty">
            {t("No members match this view.", "ဤမြင်ကွင်းနှင့် ကိုက်ညီသော အဖွဲ့ဝင် မရှိပါ။")}
          </div>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>{t("Member", "အဖွဲ့ဝင်")}</th>
                    <th>{t("Joined", "ပါဝင်ချိန်")}</th>
                    <th>{t("Plan", "အစီအစဉ်")}</th>
                    <th>{t("Status", "အခြေအနေ")}</th>
                    <th>{t("Approved at", "အတည်ပြုချိန်")}</th>
                    <th>{t("Expires", "သက်တမ်းကုန်ဆုံးချိန်")}</th>
                    <th>{t("Journal trades", "ဂျာနယ် Trade များ")}</th>
                    <th>{t("Current streak (UTC days)", "လက်ရှိ streak (UTC ရက်)")}</th>
                    <th>{t("Request note", "တောင်းဆိုမှု မှတ်ချက်")}</th>
                    <th>{t("Actions", "လုပ်ဆောင်ချက်များ")}</th>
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
                            aria-label={t(
                              `Copy user ID for ${member.email}`,
                              `${member.email} အတွက် user ID copy လုပ်ရန်`,
                            )}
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
                            {memberStateLabel(member.subscriptionStatus ?? member.state, t)}
                          </span>
                        </td>
                        <td>{formatDate(member.approvedAt)}</td>
                        <td>
                          {member.expiresAt ? (
                            <>
                              <span>{formatDate(member.expiresAt)}</span>
                              <small>{formatRemainingDays(member.expiresAt, t)}</small>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>{member.tradeCount ?? 0}</td>
                        <td>
                          {t(
                            `${member.currentStreak ?? 0} days`,
                            `ရက် ${member.currentStreak ?? 0}`,
                          )}
                        </td>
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
                                aria-label={t(
                                  `Approve ${pendingRequest.plan} request for ${member.email}`,
                                  `${member.email} အတွက် ${pendingRequest.plan} တောင်းဆိုမှုကို အတည်ပြုရန်`,
                                )}
                                aria-busy={workingId === pendingRequest.id}
                              >
                                <Check size={15} />
                                {workingId === pendingRequest.id
                                  ? t("Saving…", "သိမ်းနေသည်…")
                                  : t("Approve", "အတည်ပြုရန်")}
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
                                aria-label={t(
                                  `Reject request for ${member.email}`,
                                  `${member.email} ၏ တောင်းဆိုမှုကို ပယ်ချရန်`,
                                )}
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
                                  if (
                                    window.confirm(
                                      t(
                                        `Revoke Pro access for ${member.email}?`,
                                        `${member.email} ၏ Pro အသုံးပြုခွင့်ကို ရုပ်သိမ်းမလား?`,
                                      ),
                                    )
                                  )
                                    void postAction(
                                      { operation: "revoke", targetUserId: member.id },
                                      member.id,
                                    );
                                }}
                              >
                                {t("Revoke Pro", "Revoke Pro")}
                              </button>
                            )}
                            {member.state !== "active" && (
                              <button
                                type="button"
                                className="admin-text-action"
                                disabled={Boolean(workingId)}
                                onClick={() => openGrant(member)}
                              >
                                <Crown size={14} /> {t("Grant Pro", "Grant Pro")}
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
                          aria-label={t(
                            `Copy user ID for ${member.email}`,
                            `${member.email} အတွက် user ID copy လုပ်ရန်`,
                          )}
                          onClick={() => void navigator.clipboard.writeText(member.id)}
                        >
                          <span>{member.id}</span>
                          <Copy size={12} aria-hidden="true" />
                        </button>
                      </div>
                      <span className={`admin-state ${member.state}`}>
                        {memberStateLabel(member.subscriptionStatus ?? member.state, t)}
                      </span>
                    </div>
                    <div className="admin-member-card-facts">
                      <div>
                        <span>{t("Plan", "အစီအစဉ်")}</span>
                        <strong>
                          {member.currentPlan
                            ? `${member.currentPlan === "weekly" ? "Weekly" : "Monthly"} Pro`
                            : t("No active plan", "အသက်ဝင်သော အစီအစဉ် မရှိပါ")}
                        </strong>
                      </div>
                      <div>
                        <span>{t("Approved", "အတည်ပြုချိန်")}</span>
                        <strong>{formatDateOnly(member.approvedAt)}</strong>
                      </div>
                      <div>
                        <span>{t("Expires", "သက်တမ်းကုန်ဆုံးချိန်")}</span>
                        <strong>
                          {member.expiresAt
                            ? `${formatDateOnly(member.expiresAt)} · ${formatRemainingDays(member.expiresAt, t)}`
                            : "—"}
                        </strong>
                      </div>
                    </div>
                    {pendingRequest && (
                      <p className="admin-member-card-note">
                        {t("Request note:", "တောင်းဆိုမှု မှတ်ချက်:")}{" "}
                        {member.telegramNote || t("No note provided", "မှတ်ချက် မပေးထားပါ")}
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
                            {workingId === pendingRequest.id
                              ? t("Saving…", "သိမ်းနေသည်…")
                              : t("Approve", "အတည်ပြုရန်")}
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
                            <X size={15} /> {t("Reject", "ပယ်ချရန်")}
                          </button>
                        </>
                      )}
                      {member.state === "active" ? (
                        <button
                          type="button"
                          className="admin-card-secondary"
                          disabled={Boolean(workingId)}
                          onClick={() => {
                            if (
                              window.confirm(
                                t(
                                  `Revoke Pro access for ${member.email}?`,
                                  `${member.email} ၏ Pro အသုံးပြုခွင့်ကို ရုပ်သိမ်းမလား?`,
                                ),
                              )
                            )
                              void postAction(
                                { operation: "revoke", targetUserId: member.id },
                                member.id,
                              );
                          }}
                        >
                          {t("Revoke Pro", "Revoke Pro")}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="admin-card-secondary"
                          disabled={Boolean(workingId)}
                          onClick={() => openGrant(member)}
                        >
                          <Crown size={14} /> {t("Grant Pro", "Grant Pro")}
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
          <summary>
            {t("Directory data and UTC streak details", "လမ်းညွှန် data နှင့် UTC streak အသေးစိတ်")}
          </summary>
          <p>
            {t(
              "Journal totals and streaks are calculated from signed-in account records; the streak uses UTC calendar days. Payment notes are limited to 500 characters.",
              "ဂျာနယ် စုစုပေါင်းနှင့် streak များကို sign in လုပ်ထားသော အကောင့်မှတ်တမ်းများမှ တွက်ချက်သည်။ streak သည် UTC ပြက္ခဒိန်ရက်များကို အသုံးပြုသည်။ ငွေပေးချေမှု မှတ်ချက်များကို စာလုံး 500 အထိသာ ထားရှိသည်။",
            )}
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
            <History size={17} /> {t("Recent admin activity", "မကြာသေးမီ admin လုပ်ဆောင်ချက်များ")}
          </span>
          <span>{showAudit ? t("Hide", "ဖျောက်ရန်") : t("Show", "ပြရန်")}</span>
        </button>
        {showAudit && (
          <div className="admin-audit-list">
            {(directory?.auditLogs ?? []).length === 0 ? (
              <p className="admin-empty">
                {t(
                  "No subscription actions recorded yet.",
                  "Subscription လုပ်ဆောင်ချက်များ မှတ်တမ်းမတင်ရသေးပါ။",
                )}
              </p>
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
        <ArrowLeft size={14} /> {t("Back to vault", "Vault သို့ ပြန်ရန်")}
      </Link>

      <Dialog
        open={Boolean(grantUser)}
        onOpenChange={(open) => {
          if (!open) setGrantUser(null);
        }}
      >
        <DialogContent className="admin-grant-modal">
          <DialogHeader>
            <span className="eyebrow">{t("MANUAL ACCESS", "ကိုယ်တိုင် ခွင့်ပြုမှု")}</span>
            <DialogTitle>{t("Grant Pro access", "Pro အသုံးပြုခွင့် ပေးရန်")}</DialogTitle>
            <DialogDescription>{grantUser?.email}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitGrant}>
            <label>
              {t("Plan", "အစီအစဉ်")}
              <select
                value={grantPlan}
                onChange={(event) => setGrantPlan(event.target.value as "weekly" | "monthly")}
              >
                <option value="weekly">Weekly pass · $4.99</option>
                <option value="monthly">Monthly Pro · $14.99</option>
              </select>
            </label>
            <p className="admin-modal-note">
              {t(
                "Weekly access lasts 7 days and Monthly Pro lasts 30 days. If this member already has active access, the new period extends from the later of now or their current expiry. The change and expiry are recorded in the admin audit log.",
                "Weekly အသုံးပြုခွင့်သည် 7 ရက်ကြာပြီး Monthly Pro သည် 30 ရက်ကြာသည်။ ဤအဖွဲ့ဝင်တွင် အသက်ဝင်သော အသုံးပြုခွင့် ရှိပြီးပါက ကာလအသစ်သည် ယခုအချိန် သို့မဟုတ် လက်ရှိသက်တမ်းကုန်ဆုံးချိန် နောက်ပိုင်းကစ၍ တိုးမည်ဖြစ်သည်။ ပြောင်းလဲမှုနှင့် သက်တမ်းကုန်ဆုံးချိန်ကို admin audit log တွင် မှတ်တမ်းတင်သည်။",
              )}
            </p>
            <div className="admin-modal-actions">
              <button type="button" className="secondary-button" onClick={() => setGrantUser(null)}>
                {t("Cancel", "ပယ်ဖျက်ရန်")}
              </button>
              <button type="submit" className="primary-button" disabled={Boolean(workingId)}>
                {workingId
                  ? t("Saving…", "သိမ်းနေသည်…")
                  : t("Grant access", "အသုံးပြုခွင့် ပေးရန်")}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </VaultShell>
  );
}
