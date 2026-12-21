import { Link } from "@tanstack/react-router";
import { CalendarDays, LockKeyhole, Sparkles } from "lucide-react";
import { useVaultAccount } from "@/components/subscriptions";
import { localDateKey, useTrades } from "@/lib/trades";

const minimumJournalDays = 7;

export function MentorReview() {
  const trades = useTrades();
  const { activeSubscription, loading, subscriptionLoading, user } = useVaultAccount();
  const journalDays = [
    ...new Set(trades.map((trade) => localDateKey(new Date(trade.tradedAt)))),
  ].sort();

  if (loading || (user && subscriptionLoading)) {
    return (
      <section className="glass mentor-review" aria-labelledby="mentor-review-title" role="status">
        <p className="caption">Checking Pro access and journal history…</p>
      </section>
    );
  }

  if (!activeSubscription) {
    return (
      <section
        className="glass mentor-review mentor-review-locked"
        aria-labelledby="mentor-review-title"
      >
        <div className="row">
          <div className="section-label">
            <LockKeyhole size={17} /> 7-Day Mentor Psychology Review
          </div>
          <span className="tiny-badge">PRO ONLY</span>
        </div>
        <h2 id="mentor-review-title">Build a week of journal history.</h2>
        <p>
          Review win/loss consistency, R:R discipline, emotional tags, and practical adjustments for
          your next week.
        </p>
        <div className="mentor-review-preview" aria-label="Pro review preview">
          <span>Win / loss consistency</span>
          <span>Recorded R:R discipline</span>
          <span>Emotional patterns</span>
          <span>Next-week adjustments</span>
        </div>
        <p className="mentor-review-pricing">Pro Only — Weekly $4.99 / Monthly $14.99</p>
        <Link to="/insights" className="secondary-button">
          View account plans
        </Link>
      </section>
    );
  }

  if (journalDays.length < minimumJournalDays) {
    return (
      <section className="glass mentor-review" aria-labelledby="mentor-review-title">
        <div className="section-label">
          <CalendarDays size={17} /> 7-Day Mentor Psychology Review
        </div>
        <h2 id="mentor-review-title">Your review is taking shape.</h2>
        <p className="mentor-review-progress" role="status">
          {journalDays.length} / 7 days logged — keep journaling to unlock your weekly mentor review
        </p>
        <p>Journal a trade on seven different dates to unlock a review of your recent sessions.</p>
      </section>
    );
  }

  const reviewDays = new Set(journalDays.slice(-minimumJournalDays));
  const reviewTrades = trades.filter((trade) =>
    reviewDays.has(localDateKey(new Date(trade.tradedAt))),
  );
  const wins = reviewTrades.filter((trade) => trade.outcome === "Win").length;
  const losses = reviewTrades.filter((trade) => trade.outcome === "Loss").length;
  const breakEven = reviewTrades.filter((trade) => trade.outcome === "Break-even").length;
  const closedTrades = wins + losses;
  const winRate = closedTrades ? Math.round((wins / closedTrades) * 100) : null;
  const riskRewardTrades = reviewTrades.filter((trade) => trade.riskReward !== null);
  const averageRiskReward = riskRewardTrades.length
    ? riskRewardTrades.reduce((sum, trade) => sum + (trade.riskReward ?? 0), 0) /
      riskRewardTrades.length
    : null;
  const emotionCounts = new Map<string, number>();
  for (const trade of reviewTrades) {
    if (trade.emotion)
      emotionCounts.set(trade.emotion, (emotionCounts.get(trade.emotion) ?? 0) + 1);
  }
  const leadingEmotion = [...emotionCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  const nextStep =
    riskRewardTrades.length < reviewTrades.length
      ? "Record your planned R:R before each entry so you can compare decisions consistently."
      : wins < losses
        ? "Before your next entry, review one losing trade and write the rule you will follow to avoid repeating it."
        : leadingEmotion
          ? `Note what was different in your ${leadingEmotion[0].toLowerCase()} sessions, then repeat the process rather than chasing the outcome.`
          : "Keep recording your emotions and planned R:R before each trade; review the notes before your next session.";

  return (
    <section className="glass mentor-review" aria-labelledby="mentor-review-title">
      <div className="row">
        <div className="section-label">
          <Sparkles size={17} /> 7-Day Mentor Psychology Review
        </div>
        <span className="tiny-badge">WEEKLY REVIEW</span>
      </div>
      <h2 id="mentor-review-title">Patterns from your seven most recent journal days.</h2>
      <div className="mentor-review-grid">
        <article>
          <span className="caption">WIN / LOSS CONSISTENCY</span>
          <strong>
            {wins}W · {losses}L · {breakEven} BE
          </strong>
          <p>
            {winRate === null
              ? "No closed trades in this review window."
              : `${winRate}% wins among closed trades.`}
          </p>
        </article>
        <article>
          <span className="caption">R:R DISCIPLINE</span>
          <strong>
            {riskRewardTrades.length} / {reviewTrades.length} recorded
          </strong>
          <p>
            {averageRiskReward === null
              ? "Add planned R:R to your journal entries to review this habit."
              : `Average recorded plan: 1:${averageRiskReward.toFixed(1)}.`}
          </p>
        </article>
        <article>
          <span className="caption">EMOTIONAL TAGS</span>
          <strong>{leadingEmotion ? leadingEmotion[0] : "Not recorded"}</strong>
          <p>
            {leadingEmotion
              ? `${leadingEmotion[1]} of ${reviewTrades.length} trades carry this tag.`
              : "Add an emotion tag to make mindset patterns visible."}
          </p>
        </article>
      </div>
      <div className="mentor-next-step">
        <span className="caption">ONE ADJUSTMENT FOR NEXT WEEK</span>
        <p>{nextStep}</p>
      </div>
      <p className="caption">
        Descriptive prompts from your journal only—not financial advice or a prediction.
      </p>
    </section>
  );
}
