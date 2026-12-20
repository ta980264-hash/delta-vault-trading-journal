import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import {
  AccountPanel,
  AccountStatusCard,
  Paywall,
  useVaultAccount,
} from "@/components/subscriptions";
import { PageHeading, VaultShell } from "@/components/vault";

export const Route = createFileRoute("/insights")({
  head: () => ({
    meta: [
      { title: "Account — DELTA VAULT" },
      {
        name: "description",
        content: "Manage your profile, secure session, and DELTA VAULT subscription.",
      },
      { property: "og:title", content: "Account — DELTA VAULT" },
      { property: "og:description", content: "Profile, sign-in status, and subscription access." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Account,
});

function Account() {
  const { isAdmin } = useVaultAccount();

  return (
    <VaultShell>
      <PageHeading
        eyebrow="PROFILE & ACCESS"
        title="Account"
        description="Review your verified email, active session, and subscription plan."
        action={
          <Link to="/" className="secondary-button">
            <ArrowLeft size={15} /> Dashboard
          </Link>
        }
      />
      <div className="account-page-grid">
        <AccountPanel />
        <section className="glass account-subscription-panel">
          <div className="section-label">
            <ShieldCheck size={17} /> Subscription plan status
          </div>
          <AccountStatusCard />
          <p>
            Free journal access stays available. Weekly Pro is $4.99 and Monthly Pro is $14.99; an
            admin reviews payment requests before access is activated.
          </p>
          <Paywall compact />
          {isAdmin && (
            <Link to="/admin" className="secondary-button admin-panel-link">
              Open Admin Panel
            </Link>
          )}
        </section>
      </div>
    </VaultShell>
  );
}
