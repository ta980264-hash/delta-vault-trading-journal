import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Paywall } from "@/components/subscriptions";
import { VaultShell, PageHeading } from "@/components/vault";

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
  return (
    <VaultShell>
      <PageHeading
        eyebrow="SIMPLE. MANUALLY APPROVED."
        title="Choose your pass"
        description="Request access through Telegram. An admin reviews payment and activates your pass."
        action={
          <Link to="/" className="secondary-button">
            <ArrowLeft size={15} /> Dashboard
          </Link>
        }
      />
      <Paywall />
    </VaultShell>
  );
}
