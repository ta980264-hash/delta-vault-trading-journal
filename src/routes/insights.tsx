import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import {
  AccountPanel,
  AccountStatusCard,
  Paywall,
  useVaultAccount,
} from "@/components/subscriptions";
import { PageHeading, VaultShell } from "@/components/vault";
import { useLanguage } from "@/lib/i18n";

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
  const { t } = useLanguage();
  const { isAdmin } = useVaultAccount();

  return (
    <VaultShell>
      <PageHeading
        eyebrow={t("PROFILE & ACCESS", "PROFILE နှင့် အသုံးပြုခွင့်")}
        title={t("Account", "အကောင့်")}
        description={t(
          "Review your verified email, active session, and subscription plan.",
          "အတည်ပြုထားသော အီးမေးလ်၊ လက်ရှိ session နှင့် subscription အစီအစဉ်ကို ကြည့်ရှုပါ။",
        )}
        action={
          <Link to="/" className="secondary-button">
            <ArrowLeft size={15} /> {t("Dashboard", "ဒက်ရှ်ဘုတ်")}
          </Link>
        }
      />
      <div className="account-page-grid">
        <AccountPanel />
        <section className="glass account-subscription-panel">
          <div className="section-label">
            <ShieldCheck size={17} />{" "}
            {t("Subscription plan status", "Subscription အစီအစဉ် အခြေအနေ")}
          </div>
          <AccountStatusCard />
          <p>
            {t(
              "Free journal access stays available. Weekly Pro is $4.99 and Monthly Pro is $14.99; an admin reviews payment requests before access is activated.",
              "ဂျာနယ်ကို Free အသုံးပြုနိုင်ဆဲဖြစ်သည်။ Weekly Pro သည် $4.99 ဖြစ်ပြီး Monthly Pro သည် $14.99 ဖြစ်သည်။ အသုံးပြုခွင့်မပေးမီ admin က ငွေပေးချေမှု တောင်းဆိုချက်များကို စစ်ဆေးသည်။",
            )}
          </p>
          <Paywall compact />
          {isAdmin && (
            <Link to="/admin" className="secondary-button admin-panel-link">
              {t("Open Admin Panel", "Admin Panel ဖွင့်ရန်")}
            </Link>
          )}
        </section>
      </div>
    </VaultShell>
  );
}
