import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { AccountPanel, AccountStatusCard, Paywall } from "@/components/subscriptions";
import { VaultShell, PageHeading } from "@/components/vault";
import { useLanguage } from "@/lib/i18n";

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
  const { t } = useLanguage();
  return (
    <VaultShell>
      <PageHeading
        eyebrow={t("ACCOUNT & ACCESS", "အကောင့်နှင့် အသုံးပြုခွင့်")}
        title={t("Your account", "သင့်အကောင့်")}
        description={t(
          "Manage sign-in and your subscription access.",
          "Sign-in နှင့် subscription အသုံးပြုခွင့်ကို စီမံပါ။",
        )}
        action={
          <Link to="/" className="secondary-button">
            <ArrowLeft size={15} /> {t("Back to dashboard", "ဒက်ရှ်ဘုတ်သို့ ပြန်ရန်")}
          </Link>
        }
      />
      <div className="account-page-grid">
        <AccountPanel />
        <section className="glass account-subscription-panel">
          <div className="section-label">
            <ShieldCheck size={17} /> {t("Subscription status", "Subscription အခြေအနေ")}
          </div>
          <AccountStatusCard />
          <p>
            {t(
              "Journal and the basic dashboard stay free. Scanner, market news, and the 7-Day Mentor Psychology Review require an active pass.",
              "ဂျာနယ်နှင့် အခြေခံ ဒက်ရှ်ဘုတ်ကို Free အသုံးပြုနိုင်သည်။ Scanner၊ ဈေးကွက်သတင်းနှင့် 7-Day Mentor Psychology Review တို့အတွက် အသက်ဝင်သော pass လိုအပ်သည်။",
            )}
          </p>
          <Paywall compact />
        </section>
      </div>
    </VaultShell>
  );
}
