import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Activity, Target, TrendingUp } from "lucide-react";
import { VaultShell, PageHeading, TradeList, TradeListSkeleton } from "@/components/vault";
import { ActiveSessionWidget, DailyRiskWidget, FearGreedWidget } from "@/components/live-widgets";
import { Skeleton } from "@/components/skeleton";
import { useTradesState } from "@/lib/trades";
import { useLanguage } from "@/lib/i18n";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard — DELTA VAULT" },
      {
        name: "description",
        content:
          "Your XAUUSD trading terminal. Portfolio performance, market conditions and recent trades.",
      },
      { property: "og:title", content: "Dashboard — DELTA VAULT" },
      { property: "og:description", content: "A focused XAUUSD trading terminal." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Index,
});

function Index() {
  const { t } = useLanguage();
  const { trades, loading } = useTradesState();
  const netProfit = trades.reduce((sum, trade) => sum + trade.pnlUsd, 0);
  const wins = trades.filter((trade) => trade.outcome === "Win").length;
  const losses = trades.filter((trade) => trade.outcome === "Loss").length;
  const closedTrades = wins + losses;
  const winRate = closedTrades ? `${((wins / closedTrades) * 100).toFixed(1)}` : "—";
  const rrValues = trades.flatMap((trade) => (trade.riskReward ? [trade.riskReward] : []));
  const averageRr = rrValues.length
    ? `1 : ${(rrValues.reduce((sum, value) => sum + value, 0) / rrValues.length).toFixed(1)}`
    : "—";
  const ratedTrades = trades.filter(
    (trade) => trade.setupRating.startsWith("A+") || trade.setupRating.startsWith("A —"),
  );
  const planRate = trades.length
    ? `${Math.round((ratedTrades.length / trades.length) * 100)}`
    : "—";
  const formatUsd = (amount: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      signDisplay: "always",
    }).format(amount);

  return (
    <VaultShell>
      <PageHeading
        eyebrow={t("TRADING OVERVIEW", "TRADE ခြုံငုံသုံးသပ်ချက်")}
        title={t("Dashboard", "ဒက်ရှ်ဘုတ်")}
        description={t("Your performance, at a glance.", "သင့်စွမ်းဆောင်ရည်ကို တစ်ချက်ကြည့်ပါ။")}
      />
      <section
        className="portfolio-summary"
        aria-label={t("Journal performance", "ဂျာနယ် စွမ်းဆောင်ရည်")}
        aria-busy={loading || undefined}
      >
        <div className="portfolio-lead">
          <span className="stat-top">REALIZED P&amp;L</span>
          {loading ? (
            <>
              <Skeleton className="h-10 w-44 max-w-full" />
              <Skeleton className="h-3 w-36 max-w-full" />
            </>
          ) : (
            <>
              <strong className="portfolio-profit">{formatUsd(netProfit)}</strong>
              <span className="portfolio-balance">
                {t(
                  `${trades.length} logged trade${trades.length === 1 ? "" : "s"} · browser journal`,
                  `Trade ${trades.length} ခု မှတ်တမ်းတင် · browser ဂျာနယ်`,
                )}
              </span>
            </>
          )}
        </div>
        <div className="portfolio-metrics">
          {loading ? (
            Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="portfolio-stat">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="mt-3 h-5 w-16" />
              </div>
            ))
          ) : (
            <>
              <Stat
                label="WIN RATE"
                value={winRate}
                {...(closedTrades ? { suffix: "%" } : {})}
                icon={<Target size={16} />}
              />
              <Stat label="AVG. R:R" value={averageRr} icon={<TrendingUp size={16} />} />
              <Stat
                label={t("PLAN-RATED SETUPS", "PLAN အတိုင်း SETUP များ")}
                value={planRate}
                {...(trades.length ? { suffix: "%" } : {})}
                icon={<Activity size={16} />}
              />
            </>
          )}
        </div>
      </section>
      <section
        className="market-pulse-grid"
        aria-label={t("Live market conditions", "လက်ရှိ ဈေးကွက်အခြေအနေ")}
      >
        <FearGreedWidget />
        <ActiveSessionWidget />
        <DailyRiskWidget />
      </section>
      <section className="glass recent-card terminal-recent">
        <div className="row">
          <div>
            <h2>{t("Recent trades", "နောက်ဆုံး Trade များ")}</h2>
            <p className="caption">
              {t("Latest entries from your journal", "သင့်ဂျာနယ်မှ နောက်ဆုံးမှတ်တမ်းများ")}
            </p>
          </div>
          <Link to="/journal" className="text-link">
            {t("View journal", "ဂျာနယ် ကြည့်ရန်")} <ArrowRight size={14} />
          </Link>
        </div>
        {loading ? <TradeListSkeleton rows={3} /> : <TradeList limit={3} />}
      </section>
    </VaultShell>
  );
}

function Stat({
  label,
  value,
  suffix,
  icon,
}: {
  label: string;
  value: string;
  suffix?: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="portfolio-stat">
      <div className="stat-top">
        <span>{label}</span>
        {icon}
      </div>
      <strong className="stat-value">
        {value}
        <small>{suffix}</small>
      </strong>
    </div>
  );
}
