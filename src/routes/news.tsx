import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CalendarDays, ChevronRight, Newspaper, Radio, RefreshCw, TrendingUp } from "lucide-react";
import { VaultShell, PageHeading } from "@/components/vault";
import { FeatureGate } from "@/components/subscriptions";
import { getVaultAccessToken } from "@/lib/supabase";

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
  id: string;
  kind: "headline" | "calendar";
  timestamp: string;
  category: string;
  title: string;
  impact: Impact;
  source: string;
  sourceUrl: string;
  impactOnGold: string;
};
type NewsResponse = { items: NewsItem[]; fetchedAt: string; stale?: boolean };

function News() {
  return (
    <VaultShell>
      <FeatureGate>
        <NewsContent />
      </FeatureGate>
    </VaultShell>
  );
}

function NewsContent() {
  const [filter, setFilter] = useState<"All" | Impact>("All");
  const [items, setItems] = useState<NewsItem[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const token = await getVaultAccessToken();
        if (!token) throw new Error("Sign in to load premium market news.");
        const response = await fetch("/api/news", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error("News feed unavailable");
        const result = (await response.json()) as NewsResponse;
        if (!active) return;
        setItems(result.items);
        setFetchedAt(result.fetchedAt);
        setStale(Boolean(result.stale));
        setFailed(false);
      } catch {
        if (active) setFailed(true);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [retry]);

  const visibleItems = items.filter((item) => filter === "All" || item.impact === filter);
  const updatedLabel = fetchedAt
    ? `Updated ${new Date(fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
    : failed
      ? "Feed unavailable"
      : "Connecting to live feeds";

  return (
    <>
      <PageHeading
        eyebrow="MACRO CONTEXT"
        title="News & calendar"
        description="Live USD headlines and calendar events relevant to gold."
        action={
          <span className="news-live-label">
            <Radio size={13} /> {stale || failed ? "CACHED" : "LIVE"}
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
            USD, inflation, Federal Reserve decisions and Treasury yields can affect gold. Review
            each source and event before acting.
          </p>
        </div>
        <Link to="/scanner" search={{ timeframe: "15M" }} className="text-link">
          Open scanner <ChevronRight size={14} />
        </Link>
      </section>
      <section className="news-feed-section" aria-labelledby="news-feed-title">
        <div className="news-feed-header">
          <div>
            <h2 id="news-feed-title">USD events &amp; headlines</h2>
            <p className="caption">
              {updatedLabel}
              {stale || failed ? " · Last cached response" : " · Refreshes every five minutes"}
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
        {failed && (
          <div className="news-retry glass" role="status">
            <span>
              {items.length
                ? "Could not refresh. Showing the latest data received."
                : "Live headlines are temporarily unavailable."}
            </span>
            <button
              className="text-link"
              type="button"
              onClick={() => setRetry((count) => count + 1)}
            >
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        )}
        <div className="news-list" aria-live="polite">
          {visibleItems.map((item) => (
            <article className="glass news-item" key={item.id}>
              <div className="news-item-top">
                <span className="news-category">
                  <CalendarDays size={13} />
                  {item.kind === "calendar" ? "Scheduled" : "Published"} ·{" "}
                  {new Date(item.timestamp).toLocaleString()}
                </span>
                <span className={`impact-badge impact-${item.impact.toLowerCase()}`}>
                  {item.impact} impact
                </span>
              </div>
              <div className="news-item-body">
                <div>
                  <span className="pulse-label">{item.category}</span>
                  <h3>
                    <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                      {item.title}
                    </a>
                  </h3>
                  <a
                    className="caption news-source-link"
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {item.source}
                  </a>
                </div>
                <div className="gold-impact-line">
                  <span>IMPACT ON GOLD</span>
                  <p>{item.impactOnGold}</p>
                </div>
              </div>
            </article>
          ))}
          {!visibleItems.length && !failed && (
            <div className="glass news-empty">
              {items.length
                ? "No items match this impact filter."
                : fetchedAt
                  ? "No upcoming USD high- or medium-impact events or matching headlines are available right now."
                  : "Loading live headlines and calendar events…"}
            </div>
          )}
          {!visibleItems.length && failed && items.length > 0 && (
            <div className="glass news-empty">No cached items match this impact filter.</div>
          )}
        </div>
      </section>
    </>
  );
}
