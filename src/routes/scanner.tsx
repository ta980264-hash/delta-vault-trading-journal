import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ScanLine } from "lucide-react";
import { VaultShell, PageHeading } from "@/components/vault";
import { MarketChart } from "@/components/tradingview-chart";
import { ScannerConsole } from "@/components/scanner-console";
import { getVaultAccessToken } from "@/lib/supabase";
import {
  SCANNER_TIMEFRAMES,
  isScannerScanTimeframe,
  isScannerTimeframe,
} from "@/lib/scanner-analysis";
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
  const scanAvailable = isScannerScanTimeframe(timeframe);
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
  const quoteDelayed = Boolean(quote.data?.delayed || quote.data?.stale);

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
          <span className={`live-label ${scanAvailable ? "delayed-label" : "chart-only-label"}`}>
            <i />{" "}
            {scanAvailable
              ? t("DELAYED data", "DELAYED data")
              : t("SCREENSHOT SCAN", "SCREENSHOT SCAN")}
          </span>
        }
      />
      <div
        className="filter-tags scanner-timeframes"
        role="group"
        aria-label={t("Chart timeframe", "Chart timeframe")}
      >
        <span className="filter-tag selected">
          <span className="gold-symbol">Au</span> XAUUSD <ChevronDown size={12} />
        </span>
        {SCANNER_TIMEFRAMES.map((period) => {
          const canScan = isScannerScanTimeframe(period);
          return (
            <Link
              key={period}
              to="/scanner"
              search={{ timeframe: period }}
              className={`filter-tag timeframe-tag ${timeframe === period ? "selected" : ""} ${canScan ? "" : "chart-only"}`}
              aria-current={timeframe === period ? "page" : undefined}
              aria-label={
                canScan
                  ? t(
                      `${period} chart and delayed-data scanner`,
                      `${period} chart နှင့် နောက်ကျ data ဖြင့် scan`,
                    )
                  : t(
                      `${period} chart and screenshot scan`,
                      `${period} chart နှင့် screenshot scan`,
                    )
              }
            >
              <span>{period}</span>
              <small>{canScan ? t("SCAN", "SCAN") : t("SHOT", "SHOT")}</small>
            </Link>
          );
        })}
      </div>
      <section className="glass scanner-market">
        <div className="row scanner-market-head">
          <div className="section-label">
            <ScanLine size={16} /> XAUUSD{" "}
            <span className="caption">
              {timeframe} · {t("Gold / US Dollar", "Gold / US Dollar")}
            </span>
          </div>
          <span className={`market-source data-badge ${scanAvailable ? "delayed" : "chart-only"}`}>
            <i aria-hidden="true" />
            {scanAvailable
              ? t("DELAYED data", "DELAYED data")
              : t("SCREENSHOT SCAN", "SCREENSHOT SCAN")}
          </span>
        </div>
        <div className="market-price-row">
          <div className="price">
            {formattedPrice}
            <small>USD / oz</small>
          </div>
          <div className="market-change">
            <span className={`quote-status ${quoteDelayed ? "delayed" : ""}`}>
              {quote.isError
                ? t("Quote unavailable", "Quote မရနိုင်ပါ")
                : quoteDelayed
                  ? "DELAYED"
                  : quote.data
                    ? t("SPOT QUOTE", "SPOT QUOTE")
                    : t("Updating quote", "Quote ရယူနေသည်")}
            </span>
            <small>
              {quote.data
                ? t(
                    `Updated ${new Date(quote.data.updatedAt).toLocaleTimeString()}`,
                    `နောက်ဆုံးရချိန် ${new Date(quote.data.updatedAt).toLocaleTimeString()}`,
                  )
                : t("Waiting for the spot quote", "Spot quote ကို စောင့်နေသည်")}
            </small>
          </div>
        </div>
        <MarketChart period={timeframe} />
        <div className="market-bottom">
          <span>
            <i aria-hidden="true" />{" "}
            {t(
              `TradingView chart · OANDA:XAUUSD · ${timeframe}`,
              `TradingView chart · OANDA:XAUUSD · ${timeframe}`,
            )}
          </span>
          <span className="muted">
            {t(
              "The free TradingView Advanced Chart stays visible without a subscription. Automated scans run on 15M and higher using spot-adjusted Yahoo Finance GC=F candles marked DELAYED data. Automated scan stays disabled on 1M, 3M and 5M — use Screenshot scan there: upload a fresh TradingView screenshot for a Screenshot estimate that expires after 2 candles.",
              "အခမဲ့ TradingView Advanced Chart ကို subscription မလိုဘဲ ကြည့်နိုင်သည်။ အလိုအလျောက် scan များသည် 15M နှင့် အထက်ကို spot-adjusted Yahoo Finance GC=F candle များဖြင့် DELAYED data အဖြစ် စစ်ဆေးသည်။ 1M, 3M နှင့် 5M တွင် အလိုအလျောက် scan ပိတ်ထားသည် — ထိုနေရာများတွင် Screenshot scan ကို သုံးပါ — TradingView screenshot အသစ်တင်ပြီး candle ၂ ခုအတွင်း သက်တမ်းရှိသော Screenshot ခန့်မှန်းချက်ကို ရယူပါ။",
            )}
          </span>
        </div>
      </section>
      <ScannerConsole timeframe={timeframe} />
    </>
  );
}
