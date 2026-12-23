import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CalendarDays, ChevronRight, Radio, RefreshCw, TrendingUp } from "lucide-react";
import { VaultShell, PageHeading } from "@/components/vault";
import { FeatureGate } from "@/components/subscriptions";
import { getVaultAccessToken } from "@/lib/supabase";
import { useLanguage, useRecordLabel } from "@/lib/i18n";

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
  const { t } = useLanguage();
  const recordLabel = useRecordLabel();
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
    ? t(
        `Updated ${new Date(fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
        `နောက်ဆုံးရချိန် ${new Date(fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
      )
    : failed
      ? t("Feed unavailable", "Feed မရနိုင်ပါ")
      : t("Connecting to live feeds", "Live feed များနှင့် ချိတ်ဆက်နေသည်");

  return (
    <>
      <PageHeading
        eyebrow={t("MACRO CONTEXT", "MACRO အခြေအနေ")}
        title={t("News & calendar", "သတင်းနှင့် ပြက္ခဒိန်")}
        description={t(
          "Live USD headlines and calendar events relevant to gold.",
          "Gold နှင့် သက်ဆိုင်သော လက်ရှိ USD သတင်းခေါင်းစဉ်များနှင့် ပြက္ခဒိန်ဖြစ်ရပ်များ။",
        )}
        action={
          <span className="news-live-label">
            <Radio size={13} /> {stale || failed ? t("CACHED", "CACHED") : t("LIVE", "LIVE")}
          </span>
        }
      />
      <section
        className="news-brief glass"
        aria-label={t("Impact on gold overview", "Gold အပေါ် သက်ရောက်မှု ခြုံငုံသုံးသပ်ချက်")}
      >
        <div className="news-brief-icon">
          <TrendingUp size={17} />
        </div>
        <div>
          <span className="pulse-label">{t("IMPACT ON GOLD", "GOLD အပေါ် သက်ရောက်မှု")}</span>
          <p>
            {t(
              "USD, inflation, Federal Reserve decisions and Treasury yields can affect gold. Review each source and event before acting.",
              "USD, ငွေကြေးဖောင်းပွမှု, Federal Reserve ဆုံးဖြတ်ချက်များနှင့် Treasury yield များက Gold ကို သက်ရောက်နိုင်သည်။ မဆုံးဖြတ်မီ source နှင့် ဖြစ်ရပ်တိုင်းကို စစ်ဆေးပါ။",
            )}
          </p>
        </div>
        <Link to="/scanner" search={{ timeframe: "15M" }} className="text-link">
          {t("Open scanner", "Scanner ဖွင့်ရန်")} <ChevronRight size={14} />
        </Link>
      </section>
      <section className="news-feed-section" aria-labelledby="news-feed-title">
        <div className="news-feed-header">
          <div>
            <h2 id="news-feed-title">
              {t("USD events & headlines", "USD ဖြစ်ရပ်များနှင့် သတင်းများ")}
            </h2>
            <p className="caption">
              {updatedLabel}
              {stale || failed
                ? t(" · Last cached response", " · နောက်ဆုံး cache ရလဒ်")
                : t(" · Refreshes every five minutes", " · ငါးမိနစ်တစ်ကြိမ် အပ်ဒိတ်လုပ်သည်")}
            </p>
          </div>
          <div
            className="news-filters"
            role="group"
            aria-label={t("Filter by impact", "သက်ရောက်မှုအလိုက် စစ်ထုတ်ရန်")}
          >
            {(["All", "High", "Medium"] as const).map((choice) => (
              <button
                key={choice}
                type="button"
                className={`news-filter ${filter === choice ? "selected" : ""}`}
                aria-pressed={filter === choice}
                onClick={() => setFilter(choice)}
              >
                {choice === "All"
                  ? t("All", "အားလုံး")
                  : choice === "High"
                    ? t("High", "မြင့်")
                    : t("Medium", "အလယ်အလတ်")}
              </button>
            ))}
          </div>
        </div>
        {failed && (
          <div className="news-retry glass" role="status">
            <span>
              {items.length
                ? t(
                    "Could not refresh. Showing the latest data received.",
                    "အပ်ဒိတ်မလုပ်နိုင်ပါ။ နောက်ဆုံးရရှိထားသော data ကို ပြသနေသည်။",
                  )
                : t(
                    "Live headlines are temporarily unavailable.",
                    "လက်ရှိသတင်းခေါင်းစဉ်များကို ယာယီ မရနိုင်ပါ။",
                  )}
            </span>
            <button
              className="text-link"
              type="button"
              onClick={() => setRetry((count) => count + 1)}
            >
              <RefreshCw size={14} /> {t("Retry", "ထပ်စမ်းရန်")}
            </button>
          </div>
        )}
        <div className="news-list" aria-live="polite">
          {visibleItems.map((item) => (
            <article className="glass news-item" key={item.id}>
              <div className="news-item-top">
                <span className="news-category">
                  <CalendarDays size={13} />
                  {item.kind === "calendar"
                    ? t("Scheduled", "စီစဉ်ထားသော")
                    : t("Published", "ထုတ်ဝေပြီး")}{" "}
                  · {new Date(item.timestamp).toLocaleString()}
                </span>
                <span className={`impact-badge impact-${item.impact.toLowerCase()}`}>
                  {t(`${item.impact} impact`, `${recordLabel(item.impact)} သက်ရောက်မှု`)}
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
                  <span>{t("IMPACT ON GOLD", "GOLD အပေါ် သက်ရောက်မှု")}</span>
                  <p>{item.impactOnGold}</p>
                </div>
              </div>
            </article>
          ))}
          {!visibleItems.length && !failed && (
            <div className="glass news-empty">
              {items.length
                ? t(
                    "No items match this impact filter.",
                    "ဤသက်ရောက်မှု filter နှင့် ကိုက်ညီသောအရာ မရှိပါ။",
                  )
                : fetchedAt
                  ? t(
                      "No upcoming USD high- or medium-impact events or matching headlines are available right now.",
                      "ယခုအချိန်တွင် သက်ရောက်မှု မြင့်/အလယ်အလတ် USD ဖြစ်ရပ်များ သို့မဟုတ် ကိုက်ညီသော သတင်းများ မရှိပါ။",
                    )
                  : t(
                      "Loading live headlines and calendar events…",
                      "လက်ရှိသတင်းနှင့် ပြက္ခဒိန်ဖြစ်ရပ်များကို ရယူနေသည်…",
                    )}
            </div>
          )}
          {!visibleItems.length && failed && items.length > 0 && (
            <div className="glass news-empty">
              {t(
                "No cached items match this impact filter.",
                "Cache ထဲတွင် ဤသက်ရောက်မှု filter နှင့် ကိုက်ညီသောအရာ မရှိပါ။",
              )}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
