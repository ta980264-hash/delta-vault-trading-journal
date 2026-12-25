import { useEffect, useState } from "react";
import { Clock3, Gauge, ShieldCheck } from "lucide-react";
import { formatCountdown, getMarketSession } from "@/lib/market-session";
import { localDateKey, useDailyRiskLimit, useTrades } from "@/lib/trades";
import { useLanguage } from "@/lib/i18n";
import { Skeleton } from "@/components/skeleton";

type FearGreedReading = { score: number; classification: string; updatedAt: string };

export function FearGreedWidget() {
  const { t } = useLanguage();
  const [reading, setReading] = useState<FearGreedReading | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/fear-greed", { cache: "no-store" });
        if (!response.ok) throw new Error("Index unavailable");
        const result = (await response.json()) as FearGreedReading;
        if (!active) return;
        setReading(result);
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

  return (
    <article className="glass pulse-card" aria-busy={!reading && !failed ? true : undefined}>
      <span className="pulse-icon">
        <Gauge size={15} />
      </span>
      <div className="pulse-widget-content">
        <span className="pulse-label">FEAR &amp; GREED</span>
        <strong className="numeric">
          {reading ? (
            <>
              {reading.score} <small>· {reading.classification}</small>
            </>
          ) : failed ? (
            <small>{t("Unavailable", "မရနိုင်ပါ")}</small>
          ) : (
            <>
              <Skeleton className="h-5 w-24" />
              <span className="sr-only">{t("Loading live index…", "Live index ရယူနေသည်…")}</span>
            </>
          )}
        </strong>
        {failed && reading && (
          <small className="widget-status">
            {t("Showing last received reading", "နောက်ဆုံးရရှိသည့် ဖတ်ချက်ကို ပြသနေသည်")}
          </small>
        )}
      </div>
      <button
        className={`live-badge ${failed ? "stale" : ""}`}
        type="button"
        onClick={() => setRetry((count) => count + 1)}
        aria-label={t("Refresh Fear and Greed Index", "Fear and Greed Index ပြန်လည်ရယူရန်")}
      >
        {failed ? t("RETRY", "ထပ်စမ်းရန်") : "LIVE"}
      </button>
    </article>
  );
}

function sessionStatusLabel(status: string, t: (english: string, burmese: string) => string) {
  switch (status) {
    case "Active":
      return t("Active", "ပွင့်နေသည်");
    case "High Volatility":
      return t("High Volatility", "အပြောင်းအလဲ များသည်");
    case "Low Liquidity":
      return t("Low Liquidity", "Liquidity နည်းသည်");
    case "Weekend":
      return t("Weekend", "စနေ / တနင်္ဂနွေ");
    default:
      return status;
  }
}

function sessionCountdownLabel(label: string, t: (english: string, burmese: string) => string) {
  switch (label) {
    case "Market reopens":
      return t("Market reopens", "ဈေးကွက် ပြန်ဖွင့်ချိန်");
    case "Session changes":
      return t("Session changes", "Session ပြောင်းချိန်");
    case "Tokyo session opens":
      return t("Tokyo session opens", "Tokyo session ဖွင့်ချိန်");
    default:
      return label;
  }
}

export function ActiveSessionWidget() {
  const { t } = useLanguage();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);
  const session = getMarketSession(now);
  return (
    <article className="glass pulse-card">
      <span className="pulse-icon">
        <Clock3 size={15} />
      </span>
      <div className="pulse-widget-content">
        <span className="pulse-label">{t("ACTIVE SESSION", "လက်ရှိ SESSION")}</span>
        <strong>
          {session.name} <small>· {sessionStatusLabel(session.status, t)}</small>
        </strong>
        <small className="widget-status">
          UTC {session.utcTime} · {t("Local", "ဒေသစံတော်ချိန်")} {session.localTime} ·{" "}
          {sessionCountdownLabel(session.countdownLabel, t)}{" "}
          {formatCountdown(session.countdownMinutes)}
        </small>
      </div>
      <span className={`session-live-badge ${session.closed ? "closed" : ""}`}>
        {session.closed ? t("CLOSED", "ပိတ်") : "LIVE"}
      </span>
    </article>
  );
}

export function DailyRiskWidget() {
  const { t } = useLanguage();
  const trades = useTrades();
  const [limit, setLimit] = useDailyRiskLimit();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);
  const today = localDateKey(now);
  const used = trades
    .filter((trade) => trade.outcome === "Loss" && localDateKey(new Date(trade.tradedAt)) === today)
    .reduce((sum, trade) => sum + trade.riskPercent, 0);
  const remaining = Math.max(0, limit - used);
  const overLimit = Math.max(0, used - limit);
  return (
    <article className="glass pulse-card risk-widget">
      <span className="pulse-icon">
        <ShieldCheck size={15} />
      </span>
      <div className="pulse-widget-content">
        <span className="pulse-label">{t("DAILY RISK GUARD", "နေ့စဉ် RISK GUARD")}</span>
        <strong className="numeric">
          {remaining.toFixed(2)}% <small>{t("remaining", "ကျန်ရှိ")}</small>
        </strong>
        <small className="widget-status">
          {t(
            `${used.toFixed(2)}% loss risk logged today ·`,
            `ယနေ့ မှတ်တမ်းတင်ထားသော loss risk ${used.toFixed(2)}% ·`,
          )}{" "}
          {overLimit > 0
            ? t(
                `${overLimit.toFixed(2)}% over limit`,
                `ကန့်သတ်ချက် ${overLimit.toFixed(2)}% ကျော်နေသည်`,
              )
            : t(`${limit.toFixed(2)}% max`, `အများဆုံး ${limit.toFixed(2)}%`)}
        </small>
      </div>
      <label className="risk-limit-control">
        <span>MAX</span>
        <input
          aria-label={t(
            "Daily max loss limit percent",
            "နေ့စဉ် အများဆုံး loss ကန့်သတ်ချက် ရာခိုင်နှုန်း",
          )}
          type="number"
          min="0.1"
          max="100"
          step="0.1"
          value={limit}
          onChange={(event) => {
            const value = Number(event.currentTarget.value);
            if (value >= 0.1 && value <= 100) setLimit(value);
          }}
        />
        <span>%</span>
      </label>
    </article>
  );
}
