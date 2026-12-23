import { Link } from "@tanstack/react-router";
import { CalendarDays, LockKeyhole, Sparkles } from "lucide-react";
import { useVaultAccount } from "@/components/subscriptions";
import { localDateKey, useTrades } from "@/lib/trades";
import { useLanguage, useRecordLabel } from "@/lib/i18n";

const minimumJournalDays = 7;

export function MentorReview() {
  const { t } = useLanguage();
  const recordLabel = useRecordLabel();
  const trades = useTrades();
  const { activeSubscription, loading, subscriptionLoading, user } = useVaultAccount();
  const journalDays = [
    ...new Set(trades.map((trade) => localDateKey(new Date(trade.tradedAt)))),
  ].sort();

  if (loading || (user && subscriptionLoading)) {
    return (
      <section className="glass mentor-review" aria-labelledby="mentor-review-title" role="status">
        <p className="caption">
          {t(
            "Checking Pro access and journal history…",
            "Pro အသုံးပြုခွင့်နှင့် ဂျာနယ်မှတ်တမ်းကို စစ်ဆေးနေသည်…",
          )}
        </p>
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
            <LockKeyhole size={17} />{" "}
            {t("7-Day Mentor Psychology Review", "7-Day Mentor Psychology Review")}
          </div>
          <span className="tiny-badge">{t("PRO ONLY", "PRO သီးသန့်")}</span>
        </div>
        <h2 id="mentor-review-title">
          {t("Build a week of journal history.", "တစ်ပတ်စာ ဂျာနယ်မှတ်တမ်း တည်ဆောက်ပါ။")}
        </h2>
        <p>
          {t(
            "Review win/loss consistency, R:R discipline, emotional tags, and practical adjustments for your next week.",
            "အနိုင်/အရှုံး တသမတ်တည်းရှိမှု၊ R:R စည်းကမ်း၊ စိတ်ခံစားမှု tag များနှင့် နောက်တစ်ပတ်အတွက် လက်တွေ့ချိန်ညှိမှုများကို ပြန်လည်သုံးသပ်ပါ။",
          )}
        </p>
        <div
          className="mentor-review-preview"
          aria-label={t("Pro review preview", "Pro review အစမ်းမြင်ကွင်း")}
        >
          <span>{t("Win / loss consistency", "အနိုင် / အရှုံး တသမတ်တည်းရှိမှု")}</span>
          <span>{t("Recorded R:R discipline", "မှတ်တမ်းတင်ထားသော R:R စည်းကမ်း")}</span>
          <span>{t("Emotional patterns", "စိတ်ခံစားမှု ပုံစံများ")}</span>
          <span>{t("Next-week adjustments", "နောက်တစ်ပတ် ချိန်ညှိမှုများ")}</span>
        </div>
        <p className="mentor-review-pricing">
          {t(
            "Pro Only — Weekly $4.99 / Monthly $14.99",
            "Pro သီးသန့် — Weekly $4.99 / Monthly $14.99",
          )}
        </p>
        <Link to="/insights" className="secondary-button">
          {t("View account plans", "အကောင့် အစီအစဉ်များ ကြည့်ရန်")}
        </Link>
      </section>
    );
  }

  if (journalDays.length < minimumJournalDays) {
    return (
      <section className="glass mentor-review" aria-labelledby="mentor-review-title">
        <div className="section-label">
          <CalendarDays size={17} />{" "}
          {t("7-Day Mentor Psychology Review", "7-Day Mentor Psychology Review")}
        </div>
        <h2 id="mentor-review-title">
          {t("Your review is taking shape.", "သင့် review ဖြစ်ပေါ်လာနေပါပြီ။")}
        </h2>
        <p className="mentor-review-progress" role="status">
          {t(
            `${journalDays.length} / 7 days logged — keep journaling to unlock your weekly mentor review`,
            `ရက် ${journalDays.length} / 7 မှတ်တမ်းတင်ပြီး — အပတ်စဉ် mentor review ရရန် ဂျာနယ်ဆက်ရေးပါ`,
          )}
        </p>
        <p>
          {t(
            "Journal a trade on seven different dates to unlock a review of your recent sessions.",
            "ရက်စွဲ ခုနစ်ရက်တွင် Trade မှတ်တမ်းတင်ပြီး သင့်မကြာသေးမီ session များ၏ review ကို ရယူပါ။",
          )}
        </p>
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
      ? t(
          "Record your planned R:R before each entry so you can compare decisions consistently.",
          "Entry တိုင်းမတိုင်မီ သင့် planned R:R ကို မှတ်တမ်းတင်ပါ၊ ဆုံးဖြတ်ချက်များကို တသမတ်တည်း နှိုင်းယှဉ်နိုင်မည်။",
        )
      : wins < losses
        ? t(
            "Before your next entry, review one losing trade and write the rule you will follow to avoid repeating it.",
            "နောက် Entry မတိုင်မီ အရှုံး Trade တစ်ခုကို ပြန်ကြည့်ပြီး ထပ်မဖြစ်စေရန် လိုက်နာမည့် စည်းမျဉ်းကို ရေးပါ။",
          )
        : leadingEmotion
          ? t(
              `Note what was different in your ${leadingEmotion[0].toLowerCase()} sessions, then repeat the process rather than chasing the outcome.`,
              `${recordLabel(leadingEmotion[0])} ဖြစ်ခဲ့သော session များတွင် ဘာကွာခြားခဲ့သည်ကို မှတ်ပြီး ရလဒ်ကို လိုက်မလိုက်ဘဲ လုပ်ငန်းစဉ်ကိုသာ ထပ်လုပ်ပါ။`,
            )
          : t(
              "Keep recording your emotions and planned R:R before each trade; review the notes before your next session.",
              "Trade တိုင်းမတိုင်မီ သင့်စိတ်ခံစားမှုနှင့် planned R:R ကို ဆက်မှတ်တမ်းတင်ပါ၊ နောက် session မတိုင်မီ မှတ်စုများကို ပြန်ကြည့်ပါ။",
            );

  return (
    <section className="glass mentor-review" aria-labelledby="mentor-review-title">
      <div className="row">
        <div className="section-label">
          <Sparkles size={17} />{" "}
          {t("7-Day Mentor Psychology Review", "7-Day Mentor Psychology Review")}
        </div>
        <span className="tiny-badge">{t("WEEKLY REVIEW", "အပတ်စဉ် REVIEW")}</span>
      </div>
      <h2 id="mentor-review-title">
        {t(
          "Patterns from your seven most recent journal days.",
          "သင့်နောက်ဆုံး ဂျာနယ်ရက် ခုနစ်ရက်မှ ပုံစံများ။",
        )}
      </h2>
      <div className="mentor-review-grid">
        <article>
          <span className="caption">
            {t("WIN / LOSS CONSISTENCY", "အနိုင် / အရှုံး တသမတ်တည်းရှိမှု")}
          </span>
          <strong>
            {wins}W · {losses}L · {breakEven} BE
          </strong>
          <p>
            {winRate === null
              ? t(
                  "No closed trades in this review window.",
                  "ဤ review ကာလတွင် ပိတ်ထားသော Trade မရှိပါ။",
                )
              : t(
                  `${winRate}% wins among closed trades.`,
                  `ပိတ်ထားသော Trade များတွင် အနိုင် ${winRate}% ရှိသည်။`,
                )}
          </p>
        </article>
        <article>
          <span className="caption">{t("R:R DISCIPLINE", "R:R စည်းကမ်း")}</span>
          <strong>
            {riskRewardTrades.length} / {reviewTrades.length} {t("recorded", "မှတ်တမ်းတင်ပြီး")}
          </strong>
          <p>
            {averageRiskReward === null
              ? t(
                  "Add planned R:R to your journal entries to review this habit.",
                  "ဤအလေ့အထကို ပြန်လည်သုံးသပ်ရန် ဂျာနယ်မှတ်တမ်းများတွင် planned R:R ထည့်ပါ။",
                )
              : t(
                  `Average recorded plan: 1:${averageRiskReward.toFixed(1)}.`,
                  `မှတ်တမ်းတင်ထားသော ပျမ်းမျှအစီအစဉ် — 1:${averageRiskReward.toFixed(1)}။`,
                )}
          </p>
        </article>
        <article>
          <span className="caption">{t("EMOTIONAL TAGS", "စိတ်ခံစားမှု TAG များ")}</span>
          <strong>
            {leadingEmotion
              ? recordLabel(leadingEmotion[0])
              : t("Not recorded", "မမှတ်တမ်းတင်ရသေးပါ")}
          </strong>
          <p>
            {leadingEmotion
              ? t(
                  `${leadingEmotion[1]} of ${reviewTrades.length} trades carry this tag.`,
                  `Trade ${reviewTrades.length} ခုအနက် ${leadingEmotion[1]} ခုတွင် ဤ tag ပါသည်။`,
                )
              : t(
                  "Add an emotion tag to make mindset patterns visible.",
                  "စိတ်ထားပုံစံများကို မြင်နိုင်ရန် စိတ်ခံစားမှု tag ထည့်ပါ။",
                )}
          </p>
        </article>
      </div>
      <div className="mentor-next-step">
        <span className="caption">
          {t("ONE ADJUSTMENT FOR NEXT WEEK", "နောက်တစ်ပတ်အတွက် ချိန်ညှိမှုတစ်ခု")}
        </span>
        <p>{nextStep}</p>
      </div>
      <p className="caption">
        {t(
          "Descriptive prompts from your journal only—not financial advice or a prediction.",
          "သင့်ဂျာနယ်မှ ဖော်ပြချက်များသာဖြစ်သည်—ငွေရေးကြေးရေး အကြံဉာဏ် သို့မဟုတ် ခန့်မှန်းချက် မဟုတ်ပါ။",
        )}
      </p>
    </section>
  );
}
