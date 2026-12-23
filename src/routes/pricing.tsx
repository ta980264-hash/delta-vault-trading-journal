import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Paywall } from "@/components/subscriptions";
import { VaultShell, PageHeading } from "@/components/vault";
import { useLanguage } from "@/lib/i18n";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: "Passes & Pricing — DELTA VAULT" },
      {
        name: "description",
        content: "Request a DELTA VAULT weekly or monthly pass with manual payment approval.",
      },
    ],
  }),
  component: PricingPage,
});

function PricingPage() {
  const { t } = useLanguage();
  return (
    <VaultShell>
      <PageHeading
        eyebrow={t("SIMPLE. MANUALLY APPROVED.", "ရိုးရှင်း။ ကိုယ်တိုင် အတည်ပြုသည်။")}
        title={t("Choose your pass", "သင့် pass ကို ရွေးပါ")}
        description={t(
          "Request access through Telegram. An admin reviews payment and activates your pass.",
          "Telegram မှတစ်ဆင့် အသုံးပြုခွင့် တောင်းဆိုပါ။ Admin က ငွေပေးချေမှုကို စစ်ဆေးပြီး သင့် pass ကို အသက်သွင်းပေးမည်။",
        )}
        action={
          <Link to="/" className="secondary-button">
            <ArrowLeft size={15} /> {t("Dashboard", "ဒက်ရှ်ဘုတ်")}
          </Link>
        }
      />
      <Paywall />
    </VaultShell>
  );
}
