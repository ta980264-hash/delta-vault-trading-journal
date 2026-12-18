import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { ArrowRight, Activity, Target, TrendingUp } from "lucide-react";
import { VaultShell, PageHeading, MarketChart, TradeList } from "@/components/vault";

export const Route = createFileRoute("/")({
  validateSearch: z.object({ period: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Dashboard — DELTA VAULT" },
      {
        name: "description",
        content: "Your XAUUSD trading terminal. Performance, market data and recent trades.",
      },
      { property: "og:title", content: "Dashboard — DELTA VAULT" },
      { property: "og:description", content: "A focused XAUUSD trading terminal." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Index,
});

function Index() {
  const { period: rawPeriod } = Route.useSearch();
  const period = ["15M", "1H", "4H", "1D"].includes(rawPeriod ?? "") ? rawPeriod! : "1H";

  return (
    <VaultShell>
      <PageHeading
        eyebrow="TRADING OVERVIEW"
        title="Dashboard"
        description="Your performance, at a glance."
      />
      <section className="portfolio-summary" aria-label="Portfolio summary">
        <div className="portfolio-lead">
          <span className="stat-top">NET PROFIT</span>
          <strong className="portfolio-profit">+$1,840.00</strong>
          <span className="portfolio-balance">
            Portfolio balance <b>$12,480.00</b>
          </span>
        </div>
        <div className="portfolio-metrics">
          <Stat label="WIN RATE" value="66.7" suffix="%" icon={<Target size={16} />} />
          <Stat label="AVG. R:R" value="1 : 2.8" icon={<TrendingUp size={16} />} />
          <Stat label="DISCIPLINE" value="92" suffix="/ 100" icon={<Activity size={16} />} />
        </div>
      </section>
      <section className="glass market-card terminal-market">
        <div className="row">
          <div>
            <div className="section-label">
              <span className="gold-symbol">Au</span> XAUUSD{" "}
              <span className="caption">Gold / US Dollar</span>
            </div>
            <p className="terminal-caption">Live market chart · OANDA</p>
          </div>
          <span className="market-source">TRADINGVIEW</span>
        </div>
        <div className="chart-toolbar">
          <span className="chart-label">MARKET</span>
          <div className="period-controls">
            {["15M", "1H", "4H", "1D"].map((p) => (
              <Link
                key={p}
                to="/"
                search={{ period: p }}
                className={period === p ? "selected" : ""}
              >
                {p}
              </Link>
            ))}
          </div>
        </div>
        <MarketChart period={period} />
      </section>
      <section className="glass recent-card terminal-recent">
        <div className="row">
          <div>
            <h2>Recent trades</h2>
            <p className="caption">Your latest XAUUSD positions</p>
          </div>
          <Link to="/journal" className="text-link">
            View journal <ArrowRight size={14} />
          </Link>
        </div>
        <TradeList />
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
