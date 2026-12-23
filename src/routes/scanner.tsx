import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ScanLine } from "lucide-react";
import { VaultShell, PageHeading, MarketChart } from "@/components/vault";
import { ScannerConsole } from "@/components/scanner-console";
import { getVaultAccessToken } from "@/lib/supabase";
import { SCANNER_TIMEFRAMES, isScannerTimeframe } from "@/lib/scanner-analysis";
import { useLanguage } from "@/lib/i18n";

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

type GoldQuote = {
  price: number;
  updatedAt: string;
  stale?: boolean;
  delayed?: boolean;
  source?: string;
};

function Scanner() {
  return (
    <VaultShell>
      <ScannerContent />
    </VaultShell>
  );
}

function ScannerContent() {
  const { t } = useLanguage();
  const search = Route.useSearch();
  const timeframe = isScannerTimeframe(search["timeframe"]) ? search["timeframe"] : "15M";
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
    refetchInterval: 2_000,
    staleTime: 0,
    retry: 1,
  });
  const price = quote.data?.price;
  const formattedPrice =
    typeof price === "number"
      ? new Intl.NumberFormat("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(price)
      : "—";
  const delayed = Boolean(quote.data?.delayed || quote.data?.stale);
  const quoteSource = quote.data?.source?.startsWith("OANDA")
    ? t("OANDA v20 live", "OANDA v20 live")
    : quote.data?.source
      ? t("Spot quote", "Spot quote")
      : "";

  return (
    <>
      <PageHeading
        eyebrow={t("CLARITY BEFORE EXECUTION", "မလုပ်ဆောင်မီ ရှင်းလင်းမှု")}
        title={t("Market scanner", "ဈေးကွက် စကင်နာ")}
        description={t(
          "Spot-adjusted structure, liquidity and macro context — with hard risk gates.",
          "Spot ဈေးနှုန်း၊ Liquidity နှင့် သတင်းအချက်အလက်များကို တင်းကြပ်သော risk gate များဖြင့် စစ်ဆေးပါ။",
        )}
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
        {SCANNER_TIMEFRAMES.map((period) => (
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
            <span className="caption">
              {timeframe} · {t("Gold / US Dollar", "Gold / US Dollar")}
            </span>
          </div>
          <span className="market-source">
            {quote.data?.source?.startsWith("OANDA")
              ? t("SPOT · LIVE OANDA", "SPOT · LIVE OANDA")
              : timeframe === "1M" || timeframe === "5M"
                ? t("OANDA FEED REQUIRED", "OANDA FEED လိုအပ်သည်")
                : t("SPOT (ADJUSTED)", "SPOT (ADJUSTED)")}
          </span>
        </div>
        <div className="market-price-row">
          <div className="price">
            {formattedPrice}
            <small>USD / oz</small>
          </div>
          <div className="market-change">
            <span className={`quote-status ${delayed ? "delayed" : ""}`}>
              {quote.isError
                ? t("Quote unavailable", "Quote မရနိုင်ပါ")
                : delayed
                  ? "DELAYED"
                  : quote.data
                    ? `LIVE · ${quoteSource}`
                    : t("Updating quote", "Quote ရယူနေသည်")}
            </span>
            <small>
              {quote.data
                ? t(
                    `Updated ${new Date(quote.data.updatedAt).toLocaleTimeString()}`,
                    `နောက်ဆုံးရချိန် ${new Date(quote.data.updatedAt).toLocaleTimeString()}`,
                  )
                : t("Waiting for the live spot quote", "Live spot quote ကို စောင့်နေသည်")}
            </small>
          </div>
        </div>
        <MarketChart period={timeframe} />
        <div className="market-bottom">
          <span>
            <i />{" "}
            {t(
              `Live ${timeframe} chart · local time`,
              `Live ${timeframe} chart · သင့်ဒေသစံတော်ချိန်`,
            )}
          </span>
          <span className="muted">
            {t(
              "The forming candle updates every ~1.5s from a server-side OANDA v20 spot cache, opens a new candle on time and keeps your zoom. If the feed is stale the chart shows DELAYED and the scanner returns WAIT. When OANDA is not configured, 15M+ fall back to spot-adjusted Yahoo GC=F (delayed).",
              "Forming candle ကို server-side OANDA v20 spot cache မှ ~1.5s တစ်ကြိမ် update လုပ်ပြီး အချိန်တန် candle အသစ်ဖွင့်ကာ သင့် zoom ကို မပြောင်းပါ။ Feed နောက်ကျပါက chart တွင် DELAYED ပြပြီး scanner က WAIT ပြန်ပေးသည်။ OANDA မသတ်မှတ်ထားလျှင် 15M အထက်ကို spot-adjusted Yahoo GC=F (နောက်ကျ) သို့ ပြောင်းသုံးသည်။",
            )}
          </span>
        </div>
      </section>
      <ScannerConsole timeframe={timeframe} />
    </>
  );
}
