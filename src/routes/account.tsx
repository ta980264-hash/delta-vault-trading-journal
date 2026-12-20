import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { AccountPanel, AccountStatusCard, Paywall } from "@/components/subscriptions";
import { VaultShell, PageHeading } from "@/components/vault";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "Account — DELTA VAULT" },
      {
        name: "description",
        content: "Sign in and manage your DELTA VAULT account and subscription access.",
      },
    ],
  }),
  component: AccountPage,
});

function AccountPage() {
  return (
    <VaultShell>
      <PageHeading
        eyebrow="ACCOUNT & ACCESS"
        title="Your account"
        description="Manage sign-in and your subscription access."
        action={
          <Link to="/" className="secondary-button">
            <ArrowLeft size={15} /> Back to dashboard
          </Link>
        }
      />
      <div className="account-page-grid">
        <AccountPanel />
        <section className="glass account-subscription-panel">
          <div className="section-label">
            <ShieldCheck size={17} /> Subscription status
          </div>
          <AccountStatusCard />
          <p>
            Journal and the basic dashboard stay free. Scanner, market news, and the 7-Day Mentor
            Psychology Review require an active pass.
          </p>
          <Paywall compact />
        </section>
      </div>
    </VaultShell>
  );
}
