import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { CalendarDays, ChevronRight, Newspaper, Radio, TrendingUp } from "lucide-react";
import { VaultShell, PageHeading } from "@/components/vault";

export const Route = createFileRoute("/news")({
  head: () => ({
    meta: [
      { title: "Gold Market News — DELTA VAULT" },
      {
        name: "description",
        content: "Review macro headlines and calendar events that may affect gold.",
      },
      { property: "og:title", content: "Gold Market News — DELTA VAULT" },
      { property: "og:description", content: "Macro events and their potential impact on gold." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: News,
});

type Impact = "High" | "Medium";
type NewsItem = {
  time: string;
  category: string;
  title: string;
  impact: Impact;
  source: string;
  gold: string;
};

const items: NewsItem[] = [
  {
    time: "08:30 ET · Calendar",
    category: "INFLATION",
    title: "U.S. Consumer Price Index",
    impact: "High",
    source: "Illustrative economic calendar item",
    gold: "A hotter print can lift USD yields and weigh on gold; a softer print may support demand.",
  },
  {
    time: "10:00 ET · Calendar",
    category: "CENTRAL BANK",
    title: "Federal Reserve rate decision",
    impact: "High",
    source: "Illustrative economic calendar item",
    gold: "Hawkish guidance can pressure XAUUSD; a dovish tone may support bullion.",
  },
  {
    time: "09:15 ET · Macro watch",
    category: "LABOR",
    title: "U.S. ADP employment change",
    impact: "Medium",
    source: "Illustrative macro watch item",
    gold: "Stronger labor data may reinforce higher-rate expectations and add pressure to gold.",
  },
  {
    time: "14:00 ET · Macro watch",
    category: "BONDS",
    title: "U.S. Treasury yields and dollar check-in",
    impact: "Medium",
    source: "Illustrative market headline",
    gold: "A softer dollar or easing real yields can provide a tailwind; watch for confirmation.",
  },
];

function News() {
  const [filter, setFilter] = useState<"All" | Impact>("All");
  const visibleItems = items.filter((item) => filter === "All" || item.impact === filter);

  return (
    <VaultShell>
      <PageHeading
        eyebrow="MACRO CONTEXT"
        title="News & calendar"
        description="A focused watchlist for XAUUSD and the U.S. dollar."
        action={
          <span className="news-sample-label">
            <Radio size={13} /> ILLUSTRATIVE WATCHLIST
          </span>
        }
      />
      <section className="news-brief glass" aria-label="Impact on gold overview">
        <div className="news-brief-icon">
          <TrendingUp size={17} />
        </div>
        <div>
          <span className="pulse-label">IMPACT ON GOLD</span>
          <p>
            Inflation, Fed guidance, the U.S. dollar and real yields are key catalysts. Check the
            event risk before planning an entry.
          </p>
        </div>
        <Link to="/scanner" className="text-link">
          Open scanner <ChevronRight size={14} />
        </Link>
      </section>
      <section className="news-feed-section" aria-labelledby="news-feed-title">
        <div className="news-feed-header">
          <div>
            <h2 id="news-feed-title">USD events &amp; headlines</h2>
            <p className="caption">
              Sample content for layout preview — not live news or investment advice.
            </p>
          </div>
          <div className="news-filters" role="group" aria-label="Filter by impact">
            {(["All", "High", "Medium"] as const).map((choice) => (
              <button
                key={choice}
                type="button"
                className={`news-filter ${filter === choice ? "selected" : ""}`}
                aria-pressed={filter === choice}
                onClick={() => setFilter(choice)}
              >
                {choice}
              </button>
            ))}
          </div>
        </div>
        <div className="news-list" aria-live="polite">
          {visibleItems.map((item) => (
            <article className="glass news-item" key={item.title}>
              <div className="news-item-top">
                <span className="news-category">
                  <CalendarDays size={13} /> {item.time}
                </span>
                <span className={`impact-badge impact-${item.impact.toLowerCase()}`}>
                  {item.impact} impact
                </span>
              </div>
              <div className="news-item-body">
                <div>
                  <span className="pulse-label">{item.category}</span>
                  <h3>{item.title}</h3>
                  <p className="caption">{item.source}</p>
                </div>
                <div className="gold-impact-line">
                  <span>IMPACT ON GOLD</span>
                  <p>{item.gold}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </VaultShell>
  );
}
