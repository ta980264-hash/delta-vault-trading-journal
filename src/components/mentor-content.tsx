import { Bot, CircleAlert, ListChecks, ShieldCheck, Sparkles } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import type { MentorTradeContent, MentorWeeklyContent } from "@/lib/mentor-review";

function BulletBlock({
  title,
  items,
  tone = "neutral",
}: {
  title: string;
  items: string[];
  tone?: "neutral" | "good" | "fix" | "avoid";
}) {
  if (!items.length) return null;
  return (
    <div className={`mentor-block ${tone}`}>
      <span className="mentor-block-title">{title}</span>
      <ul className="mentor-list">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function MentorBadge({ source, savedAt }: { source: "ai" | "rules"; savedAt: string | null }) {
  const { t } = useLanguage();
  return (
    <span className={`mentor-source-badge ${source}`}>
      {source === "ai" ? (
        <Sparkles size={12} aria-hidden="true" />
      ) : (
        <ListChecks size={12} aria-hidden="true" />
      )}
      {source === "ai"
        ? t("AI mentor", "AI mentor")
        : t("Rule-based feedback", "စည်းမျဉ်းအလိုက် feedback")}
      {savedAt ? (
        <small>
          · {t("saved", "သိမ်းထား")}{" "}
          {new Date(savedAt).toLocaleString([], {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </small>
      ) : null}
    </span>
  );
}

function MentorNotice({ notice }: { notice: string | null }) {
  const { t } = useLanguage();
  if (!notice) return null;
  return (
    <p className="mentor-notice" role="status">
      <CircleAlert size={13} aria-hidden="true" /> {notice}
    </p>
  );
}

function MentorDisclaimer() {
  const { t } = useLanguage();
  return (
    <p className="mentor-disclaimer">
      <ShieldCheck size={12} aria-hidden="true" />{" "}
      {t(
        "Process feedback from your journal only — not financial advice or a market prediction.",
        "သင့်ဂျာနယ်မှ လုပ်ငန်းစဉ်ဆိုင်ရာ feedback သာဖြစ်သည် — ငွေရေးကြေးရေး အကြံဉာဏ် သို့မဟုတ် ဈေးကွက် ခန့်မှန်းချက် မဟုတ်ပါ။",
      )}
    </p>
  );
}

export function MentorTradeReviewView({
  content,
  source,
  savedAt,
  notice,
}: {
  content: MentorTradeContent;
  source: "ai" | "rules";
  savedAt: string | null;
  notice: string | null;
}) {
  const { t } = useLanguage();
  return (
    <div className="mentor-panel">
      <div className="mentor-panel-head">
        <span className="scanner-kicker">
          <Bot size={13} aria-hidden="true" /> {t("TRADE MENTOR REVIEW", "TRADE MENTOR REVIEW")}
        </span>
        <MentorBadge source={source} savedAt={savedAt} />
      </div>
      <MentorNotice notice={notice} />
      <p className="mentor-summary">{content.summary}</p>
      <div className="mentor-grid">
        <BulletBlock
          title={t("What was good", "ကောင်းခဲ့သည်များ")}
          items={content.whatWasGood}
          tone="good"
        />
        <BulletBlock
          title={t("What to fix", "ပြင်ရမည်များ")}
          items={content.whatToFix}
          tone="fix"
        />
        <BulletBlock
          title={t("What to avoid", "ရှောင်ရမည်များ")}
          items={content.whatToAvoid}
          tone="avoid"
        />
        <BulletBlock
          title={t("Repeated mistakes", "ထပ်ကာထပ်ကာ ဖြစ်နေသော အမှားများ")}
          items={content.repeatedMistakes}
          tone="avoid"
        />
      </div>
      <div className="mentor-next-step">
        <span className="caption">{t("NEXT STEP", "နောက်တစ်ဆင့်")}</span>
        <p>{content.nextStep}</p>
      </div>
      <MentorDisclaimer />
    </div>
  );
}

const RULE_CHECK_LABEL = {
  yes: { en: "Followed", my: "လိုက်နာခဲ့သည်" },
  no: { en: "Not followed", my: "မလိုက်နာခဲ့ပါ" },
  unclear: { en: "Needs manual check", my: "ကိုယ်တိုင် စစ်ရန်လိုသည်" },
} as const;

export function MentorWeeklyReviewView({
  content,
  source,
  savedAt,
  notice,
}: {
  content: MentorWeeklyContent;
  source: "ai" | "rules";
  savedAt: string | null;
  notice: string | null;
}) {
  const { t, isBurmese } = useLanguage();
  return (
    <div className="mentor-panel weekly">
      <div className="mentor-panel-head">
        <span className="scanner-kicker">
          <Bot size={13} aria-hidden="true" />{" "}
          {t("WEEKLY AI MENTOR REVIEW", "WEEKLY AI MENTOR REVIEW")}
        </span>
        <MentorBadge source={source} savedAt={savedAt} />
      </div>
      <MentorNotice notice={notice} />
      <p className="mentor-summary">{content.summary}</p>

      {content.lastWeekRuleCheck.length > 0 && (
        <div className="mentor-rule-check">
          <span className="mentor-block-title">
            {t(
              "Last week's rules — checked this week",
              "ယမန်အပတ် စည်းမျဉ်းများ — ယခုအပတ် စစ်ဆေးချက်",
            )}
          </span>
          <ul className="mentor-rule-check-list">
            {content.lastWeekRuleCheck.map((check, index) => (
              <li key={`${check.rule}-${index}`}>
                <span className={`mentor-rule-status ${check.followed}`}>
                  {isBurmese
                    ? RULE_CHECK_LABEL[check.followed].my
                    : RULE_CHECK_LABEL[check.followed].en}
                </span>
                <div>
                  <strong>{check.rule}</strong>
                  <p>{check.evidence}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mentor-rules">
        <span className="mentor-block-title">
          {t("3 rules for next week", "နောက်အပတ်အတွက် စည်းမျဉ်း ၃ ခု")}
        </span>
        <ol className="mentor-rules-list">
          {content.rulesForNextWeek.map((rule, index) => (
            <li key={`${rule}-${index}`}>{rule}</li>
          ))}
        </ol>
      </div>

      <div className="mentor-grid">
        <BulletBlock
          title={t("What worked", "အလုပ်ဖြစ်ခဲ့သည်များ")}
          items={content.whatWorked}
          tone="good"
        />
        <BulletBlock
          title={t("What to fix", "ပြင်ရမည်များ")}
          items={content.whatToFix}
          tone="fix"
        />
        <BulletBlock
          title={t("What to avoid", "ရှောင်ရမည်များ")}
          items={content.whatToAvoid}
          tone="avoid"
        />
        <BulletBlock
          title={t("Repeated mistakes", "ထပ်ကာထပ်ကာ ဖြစ်နေသော အမှားများ")}
          items={content.repeatedMistakes}
          tone="avoid"
        />
      </div>
      <div className="mentor-next-step">
        <span className="caption">{t("NEXT STEP", "နောက်တစ်ဆင့်")}</span>
        <p>{content.nextStep}</p>
      </div>
      <MentorDisclaimer />
    </div>
  );
}
