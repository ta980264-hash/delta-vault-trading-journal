import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, Brain, Lightbulb, ShieldCheck } from "lucide-react";
import { VaultShell, PageHeading, PsychologyCard, StreakBadge } from "@/components/vault";
import { useTrades } from "@/lib/trades";
import { FeatureGate } from "@/components/subscriptions";

export const Route = createFileRoute("/insights")({
  head: () => ({
    meta: [
      { title: "Trading Insights — DELTA VAULT" },
      {
        name: "description",
        content: "Review trade outcomes and mindset patterns from your journal.",
      },
      { property: "og:title", content: "Trading Insights — DELTA VAULT" },
      { property: "og:description", content: "Your journal patterns and trading habits." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Insights,
});

function Insights() {
  return (
    <VaultShell>
      <FeatureGate>
        <InsightsContent />
      </FeatureGate>
    </VaultShell>
  );
}

function InsightsContent() {
  const trades = useTrades();
  const emotions = new Map<string, { wins: number; total: number }>();
  for (const trade of trades) {
    if (!trade.emotion) continue;
    const value = emotions.get(trade.emotion) ?? { wins: 0, total: 0 };
    value.total += 1;
    if (trade.outcome === "Win") value.wins += 1;
    emotions.set(trade.emotion, value);
  }
  const setupRated = trades.filter(
    (trade) => trade.setupRating.startsWith("A+") || trade.setupRating.startsWith("A —"),
  ).length;
  const setupRate = trades.length ? Math.round((setupRated / trades.length) * 100) : null;
  const outcomes = {
    wins: trades.filter((trade) => trade.outcome === "Win").length,
    losses: trades.filter((trade) => trade.outcome === "Loss").length,
    breakEven: trades.filter((trade) => trade.outcome === "Break-even").length,
  };

  return (
    <>
      <PageHeading
        eyebrow="YOUR JOURNAL. YOUR PATTERNS."
        title="Trading insights"
        description="Patterns calculated from trades you have logged."
      />
      <div className="overview-strip">
        <StreakBadge />
        <span className="section-label">
          <ShieldCheck size={16} className="text-success" />
          {setupRate === null ? "No setup ratings yet" : `${setupRate}% A / A+ setup ratings`}
        </span>
      </div>
      <div className="insights-layout">
        <PsychologyCard expanded />
        <section className="glass mindset-card">
          <div className="section-label">
            <Brain size={18} className="text-primary" /> Outcomes by emotion
          </div>
          <p className="caption" style={{ marginTop: 8 }}>
            Win rate among your logged trades for each emotion.
          </p>
          {emotions.size ? (
            [...emotions.entries()].map(([name, stats]) => {
              const rate = Math.round((stats.wins / stats.total) * 100);
              return (
                <div className="mindset-bar" key={name}>
                  <div className="row">
                    <span>
                      {name} · {stats.total} trade{stats.total === 1 ? "" : "s"}
                    </span>
                    <strong>{rate}%</strong>
                  </div>
                  <div className="bar-track">
                    <i style={{ width: `${rate}%` }} />
                  </div>
                </div>
              );
            })
          ) : (
            <p className="insight-empty">Log trades with an emotion to see a comparison here.</p>
          )}
        </section>
      </div>
      <section className="glass insight-wide">
        <div className="section-label">
          <Lightbulb size={18} className="text-primary" /> Journal summary
        </div>
        {trades.length ? (
          <>
            <h3>
              {trades.length} trade{trades.length === 1 ? "" : "s"} recorded
            </h3>
            <p>
              {outcomes.wins} wins, {outcomes.losses} losses and {outcomes.breakEven} break-even.
              These are descriptive statistics from this browser&apos;s journal, not predictive
              signals.
            </p>
          </>
        ) : (
          <>
            <h3>Your insights will grow with your journal.</h3>
            <p>Log trade outcomes and emotions to see your personal performance patterns here.</p>
          </>
        )}
        <Link
          to="/journal"
          search={{ entry: true }}
          className="text-link"
          style={{ marginTop: 20 }}
        >
          Add a journal entry <ArrowUpRight size={15} />
        </Link>
      </section>
    </>
  );
}
