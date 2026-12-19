import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Activity, Target, TrendingUp } from "lucide-react";
import { VaultShell, PageHeading, TradeList } from "@/components/vault";
import { ActiveSessionWidget, DailyRiskWidget, FearGreedWidget } from "@/components/live-widgets";
import { useTrades } from "@/lib/trades";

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
  const trades = useTrades();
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
        eyebrow="TRADING OVERVIEW"
        title="Dashboard"
        description="Your performance, at a glance."
      />
      <section className="portfolio-summary" aria-label="Journal performance">
        <div className="portfolio-lead">
          <span className="stat-top">REALIZED P&amp;L</span>
          <strong className="portfolio-profit">{formatUsd(netProfit)}</strong>
          <span className="portfolio-balance">
            {trades.length} logged trade{trades.length === 1 ? "" : "s"} · browser journal
          </span>
        </div>
        <div className="portfolio-metrics">
          <Stat
            label="WIN RATE"
            value={winRate}
            {...(closedTrades ? { suffix: "%" } : {})}
            icon={<Target size={16} />}
          />
          <Stat label="AVG. R:R" value={averageRr} icon={<TrendingUp size={16} />} />
          <Stat
            label="PLAN-RATED SETUPS"
            value={planRate}
            {...(trades.length ? { suffix: "%" } : {})}
            icon={<Activity size={16} />}
          />
        </div>
      </section>
      <section className="market-pulse-grid" aria-label="Live market conditions">
        <FearGreedWidget />
        <ActiveSessionWidget />
        <DailyRiskWidget />
      </section>
      <section className="glass recent-card terminal-recent">
        <div className="row">
          <div>
            <h2>Recent trades</h2>
            <p className="caption">Latest entries from your journal</p>
          </div>
          <Link to="/journal" className="text-link">
            View journal <ArrowRight size={14} />
          </Link>
        </div>
        <TradeList limit={3} />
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
