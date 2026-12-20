import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, RefreshCw, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { useVaultAccount } from "@/components/subscriptions";
import { VaultShell, PageHeading } from "@/components/vault";

type AdminRequest = {
  id: string;
  user_id: string;
  email: string;
  plan: "weekly" | "monthly";
  status: "pending" | "active" | "rejected" | "revoked" | "expired";
  price_cents: number;
  created_at: string;
  starts_at: string | null;
  expires_at: string | null;
};
const requestKey = ["admin-subscription-requests"] as const;

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — DELTA VAULT" },
      { name: "description", content: "Review and manage subscription requests." },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const { client, user, loading, isAdmin } = useVaultAccount();
  const queryClient = useQueryClient();
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const requestsQuery = useQuery({
    queryKey: requestKey,
    enabled: Boolean(client && isAdmin),
    refetchInterval: 30_000,
    queryFn: async () => {
      if (!client) throw new Error("Account service unavailable.");
      const { data } = await client.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session has expired.");
      const response = await fetch("/api/admin/requests", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const payload = (await response.json()) as { requests?: AdminRequest[]; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not load requests.");
      return payload.requests ?? [];
    },
  });

  async function moderate(
    subscriptionId: string,
    action: "approve-weekly" | "approve-monthly" | "reject" | "revoke",
  ) {
    setError("");
    setWorkingId(subscriptionId);
    try {
      const { data } = await client!.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session has expired. Sign in again.");
      const response = await fetch("/api/admin/action", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ subscriptionId, action }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "The request could not be updated.");
      await queryClient.invalidateQueries({ queryKey: requestKey });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The request could not be updated.");
    } finally {
      setWorkingId("");
    }
  }

  if (loading)
    return (
      <VaultShell>
        <div className="admin-access glass" role="status">
          Checking admin access…
        </div>
      </VaultShell>
    );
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

  const requests = requestsQuery.data ?? [];
  return (
    <VaultShell>
      <PageHeading
        eyebrow="MANUAL SUBSCRIPTION REVIEW"
        title="Admin requests"
        description={`Signed in as ${user.email}. Approvals activate access immediately.`}
        action={
          <button
            className="secondary-button"
            type="button"
            onClick={() => void requestsQuery.refetch()}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />
      {error && (
        <p className="account-message error" role="alert">
          {error}
        </p>
      )}
      {requestsQuery.isError && (
        <p className="account-message error" role="alert">
          {requestsQuery.error.message}
        </p>
      )}
      <section className="admin-request-list" aria-label="Subscription requests">
        {requestsQuery.isPending ? (
          <div className="glass admin-empty" role="status">
            Loading requests…
          </div>
        ) : requests.length === 0 ? (
          <div className="glass admin-empty">No subscription requests yet.</div>
        ) : (
          requests.map((request) => (
            <article className="glass admin-request" key={request.id}>
              <div className="admin-request-main">
                <span className="eyebrow">
                  {request.status.toUpperCase()} ·{" "}
                  {request.plan === "weekly" ? "WEEKLY PASS" : "MONTHLY PRO"}
                </span>
                <h2>{request.email}</h2>
                <p className="admin-request-id">User ID · {request.user_id}</p>
                <p>
                  ${(request.price_cents / 100).toFixed(2)} · Requested{" "}
                  {new Date(request.created_at).toLocaleString()}
                </p>
                {request.expires_at && (
                  <p>Expires {new Date(request.expires_at).toLocaleDateString("en-CA")}</p>
                )}
              </div>
              <div className="admin-request-actions">
                {request.status === "pending" && (
                  <>
                    <button
                      type="button"
                      className="primary-button"
                      disabled={Boolean(workingId)}
                      onClick={() =>
                        void moderate(
                          request.id,
                          request.plan === "weekly" ? "approve-weekly" : "approve-monthly",
                        )
                      }
                    >
                      <Check size={15} /> Approve{" "}
                      {request.plan === "weekly" ? "7 days / weekly" : "30 days / monthly"}
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={Boolean(workingId)}
                      onClick={() => void moderate(request.id, "reject")}
                    >
                      <X size={15} /> Reject
                    </button>
                  </>
                )}
                {request.status === "active" && (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={Boolean(workingId)}
                    onClick={() => void moderate(request.id, "revoke")}
                  >
                    <X size={15} /> Revoke access
                  </button>
                )}
              </div>
            </article>
          ))
        )}
      </section>
      <Link to="/" className="text-link admin-back">
        <ArrowLeft size={14} /> Back to vault
      </Link>
    </VaultShell>
  );
}
