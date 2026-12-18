import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Activity, Target, TrendingUp, Gauge, ShieldCheck, Clock3 } from "lucide-react";
import { VaultShell, PageHeading, TradeList } from "@/components/vault";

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
      <section className="market-pulse-grid" aria-label="Market conditions">
        <article className="glass pulse-card">
          <span className="pulse-icon">
            <Gauge size={15} />
          </span>
          <div>
            <span className="pulse-label">FEAR &amp; GREED</span>
            <strong className="numeric">
              62 <small>· Greed</small>
            </strong>
          </div>
          <span className="pulse-footnote">Illustrative</span>
        </article>
        <article className="glass pulse-card">
          <span className="pulse-icon">
            <Clock3 size={15} />
          </span>
          <div>
            <span className="pulse-label">ACTIVE SESSION</span>
            <strong>
              NY Session <small>· Normal</small>
            </strong>
          </div>
          <span className="pulse-footnote">Illustrative</span>
        </article>
        <article className="glass pulse-card">
          <span className="pulse-icon">
            <ShieldCheck size={15} />
          </span>
          <div>
            <span className="pulse-label">DAILY RISK GUARD</span>
            <strong>
              Daily Loss Cap: <span className="numeric">2.0%</span> remaining
            </strong>
          </div>
          <span className="pulse-footnote">Sample</span>
        </article>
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
