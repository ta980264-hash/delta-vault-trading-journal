import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ScanLine } from "lucide-react";
import { VaultShell, PageHeading, MarketChart } from "@/components/vault";
import { ScannerConsole } from "@/components/scanner-console";
import { FeatureGate } from "@/components/subscriptions";
import { getVaultAccessToken } from "@/lib/supabase";

export const Route = createFileRoute("/scanner")({
  validateSearch: (search: Record<string, unknown>) => ({
    timeframe: typeof search["timeframe"] === "string" ? search["timeframe"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Market Scanner — DELTA VAULT" },
      {
        name: "description",
        content: "Run news-gated XAUUSD market-structure checks and keep a private signal journal.",
      },
      { property: "og:title", content: "Market Scanner — DELTA VAULT" },
      { property: "og:description", content: "A disciplined market-structure checklist for gold." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Scanner,
});

type GoldQuote = { price: number; updatedAt: string; stale?: boolean };

function Scanner() {
  return (
    <VaultShell>
      <FeatureGate>
        <ScannerContent />
      </FeatureGate>
    </VaultShell>
  );
}

function ScannerContent() {
  const search = Route.useSearch();
  const timeframe = ["15M", "1H", "4H", "1D"].includes(search["timeframe"] ?? "")
    ? search["timeframe"]!
    : "15M";
  const quote = useQuery({
    queryKey: ["scanner-gold-quote"],
    queryFn: async () => {
      const token = await getVaultAccessToken();
      if (!token) throw new Error("Sign in to load the gold quote.");
      const response = await fetch("/api/gold-price", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Spot quote unavailable");
      return response.json() as Promise<GoldQuote>;
    },
    refetchInterval: 30_000,
  });
  const price = quote.data?.price;
  const formattedPrice =
    typeof price === "number"
      ? new Intl.NumberFormat("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(price)
      : "—";

  return (
    <>
      <PageHeading
        eyebrow="CLARITY BEFORE EXECUTION"
        title="Market scanner"
        description="Structure, liquidity and macro context — with hard risk gates."
        action={
          <span className="live-label">
            <i /> XAUUSD SPOT
          </span>
        }
      />
      <div className="filter-tags scanner-timeframes" role="group" aria-label="Chart timeframe">
        <span className="filter-tag selected">
          <span className="gold-symbol">Au</span> XAUUSD <ChevronDown size={12} />
        </span>
        {["15M", "1H", "4H", "1D"].map((period) => (
          <Link
            key={period}
            to="/scanner"
            search={{ timeframe: period }}
            className={`filter-tag ${timeframe === period ? "selected" : ""}`}
            aria-current={timeframe === period ? "page" : undefined}
          >
            {period}
          </Link>
        ))}
      </div>
      <section className="glass scanner-market">
        <div className="row">
          <div className="section-label">
            <ScanLine size={16} /> XAUUSD{" "}
            <span className="caption">{timeframe} · Gold / US Dollar</span>
          </div>
          <span className="market-source">GC=F FUTURES PROXY</span>
        </div>
        <div className="market-price-row">
          <div className="price">
            {formattedPrice}
            <small>USD / oz</small>
          </div>
          <div className="market-change">
            <span className="quote-status">
              {quote.isError
                ? "Quote unavailable"
                : quote.data?.stale
                  ? "Cached quote"
                  : quote.data
                    ? "Spot quote"
                    : "Updating quote"}
            </span>
            <small>
              {quote.data
                ? `Updated ${new Date(quote.data.updatedAt).toLocaleTimeString()}`
                : "15m analyzer feed is separate"}
            </small>
          </div>
        </div>
        <MarketChart period={timeframe} />
        <div className="market-bottom">
          <span>
            <i /> Lightweight candlestick chart
          </span>
          <span className="muted">
            Chart and scanner use completed Yahoo Finance GC=F candles; the quote above is OANDA
            XAUUSD spot.
          </span>
        </div>
      </section>
      <ScannerConsole />
    </>
  );
}
