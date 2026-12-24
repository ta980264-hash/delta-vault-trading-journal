import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle, LockKeyhole, Sparkles } from "lucide-react";
import { useState } from "react";
import { useVaultAccount } from "@/components/subscriptions";
import { MentorTradeReviewView } from "@/components/mentor-content";
import { useLanguage } from "@/lib/i18n";
import { getSupabaseClient } from "@/lib/supabase";
import {
  fetchSavedTradeReview,
  isUuid,
  requestTradeMentor,
  type MentorTradeOutcome,
} from "@/lib/mentor-client";
import { mentorTradeFingerprint } from "@/lib/mentor-review";
import type { TradeEntry } from "@/lib/trades";

export function TradeMentor({ trade }: { trade: TradeEntry }) {
  const { t, language } = useLanguage();
  const { user, activeSubscription, subscriptionLoading } = useVaultAccount();
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const canUse = Boolean(user && activeSubscription && supabase && isUuid(trade.id));
  const [generated, setGenerated] = useState<{
    language: string;
    outcome: MentorTradeOutcome;
  } | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const savedQuery = useQuery({
    queryKey: ["mentor-review-trade", trade.id, language],
    enabled: canUse,
    staleTime: 60_000,
    retry: false,
    queryFn: () => fetchSavedTradeReview(trade.id, language),
  });

  async function generate() {
    setPending(true);
    setError("");
    try {
      const outcome = await requestTradeMentor(trade.id, language);
      setGenerated({ language, outcome });
      if (outcome.source === "ai") {
        await queryClient.invalidateQueries({
          queryKey: ["mentor-review-trade", trade.id, language],
        });
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t(
              "The AI mentor is temporarily unavailable. Try again shortly.",
              "AI mentor ခေတ္တ မရနိုင်ပါ။ ခဏစောင့်ပြီး ထပ်စမ်းပါ။",
            ),
      );
    } finally {
      setPending(false);
    }
  }

  if (!user) {
    return (
      <p className="journal-mentor-locked">
        <LockKeyhole size={12} aria-hidden="true" />{" "}
        {t(
          "Sign in with an active Pro plan to get an AI mentor review for each trade.",
          "Trade တိုင်းအတွက် AI mentor review ရရန် active Pro plan ဖြင့် sign in လုပ်ပါ။",
        )}
      </p>
    );
  }
  if (!activeSubscription) {
    return (
      <p className="journal-mentor-locked">
        <LockKeyhole size={12} aria-hidden="true" />{" "}
        {t(
          "AI mentor reviews are a Pro feature — upgrade from Account.",
          "AI mentor review သည် Pro feature ဖြစ်သည် — Account မှ upgrade လုပ်ပါ။",
        )}
      </p>
    );
  }
  if (subscriptionLoading) {
    return (
      <p className="journal-mentor-locked" role="status">
        {t("Checking Pro access…", "Pro အသုံးပြုခွင့် စစ်ဆေးနေသည်…")}
      </p>
    );
  }
  if (!isUuid(trade.id)) {
    return (
      <p className="journal-mentor-locked">
        <LockKeyhole size={12} aria-hidden="true" />{" "}
        {t(
          "Sync this trade to your account to unlock the AI mentor review.",
          "AI mentor review ရရန် ဤ trade ကို သင့်အကောင့်သို့ sync လုပ်ပါ။",
        )}
      </p>
    );
  }

  const activeOutcome = generated?.language === language ? generated.outcome : null;
  const saved = savedQuery.data ?? null;
  const savedIsStale = Boolean(saved) && saved!.row.fingerprint !== mentorTradeFingerprint(trade);
  const displaySource = activeOutcome?.source ?? (saved ? saved.row.source : null);
  const displayContent = activeOutcome?.content ?? saved?.content ?? null;
  const displaySavedAt =
    activeOutcome?.savedAt ?? (saved ? (saved.row.updated_at ?? saved.row.created_at) : null);
  const displayNotice = activeOutcome
    ? activeOutcome.notice
    : saved?.row.source === "rules"
      ? savedIsStale
        ? t(
            "This trade changed since the saved review — generate an updated review.",
            "ဤ trade ပြောင်းသွားသဖြင့် သိမ်းထားသော review ဟောင်းဖြစ်နေသည် — review အသစ် ထုတ်ပါ။",
          )
        : null
      : null;
  const buttonLabel = pending
    ? t("AI mentor is reviewing this trade…", "AI mentor က ဤ trade ကို သုံးသပ်နေသည်…")
    : activeOutcome || (saved && !savedIsStale)
      ? t("AI review saved — not regenerated", "AI review သိမ်းထားပြီး — ပြန်မထုတ်ပါ")
      : savedIsStale
        ? t("Update AI mentor review", "AI mentor review အသစ်ထုတ်ရန်")
        : t("Get AI mentor review for this trade", "ဤ trade အတွက် AI mentor review ရယူရန်");
  const reviewLocked = Boolean(activeOutcome || (saved && !savedIsStale));

  return (
    <section className="journal-mentor" aria-label={t("AI trade mentor", "AI trade mentor")}>
      <div className="journal-mentor-bar">
        <button
          type="button"
          className="journal-mentor-trigger"
          onClick={() => void generate()}
          disabled={pending || reviewLocked}
        >
          {pending ? (
            <LoaderCircle size={14} className="journal-spin" aria-hidden="true" />
          ) : (
            <Sparkles size={14} aria-hidden="true" />
          )}
          {buttonLabel}
        </button>
        {activeOutcome?.remaining !== null && activeOutcome?.remaining !== undefined && (
          <small className="journal-mentor-quota">
            {t(
              `${activeOutcome.remaining} of ${activeOutcome.limit} AI trade reviews left today (UTC).`,
              `ယနေ့ AI trade review ${activeOutcome.limit} ခုအနက် ${activeOutcome.remaining} ခု ကျန်သေးသည် (UTC)။`,
            )}
          </small>
        )}
        {saved && !savedIsStale && !activeOutcome && (
          <small className="journal-mentor-quota">
            {t(
              "Saved review loaded — it is only regenerated after you edit the trade.",
              "သိမ်းထားသော review ကို ပြထားသည် — trade ကို တည်းဖြတ်မှသာ ပြန်ထုတ်သည်။",
            )}
          </small>
        )}
      </div>
      {savedQuery.isFetching && !displayContent && (
        <p className="caption" role="status">
          {t("Loading saved mentor review…", "သိမ်းထားသော mentor review ကို ရယူနေသည်…")}
        </p>
      )}
      {error && (
        <p className="journal-delete-error" role="alert">
          {error}
        </p>
      )}
      {displayContent && displaySource && (
        <MentorTradeReviewView
          content={displayContent}
          source={displaySource}
          savedAt={displaySavedAt}
          notice={displayNotice}
        />
      )}
    </section>
  );
}
