import { useEffect, useState } from "react";
import { Clock3, Gauge, ShieldCheck } from "lucide-react";
import { formatCountdown, getMarketSession } from "@/lib/market-session";
import { localDateKey, useDailyRiskLimit, useTrades } from "@/lib/trades";

type FearGreedReading = { score: number; classification: string; updatedAt: string };

export function FearGreedWidget() {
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
    <article className="glass pulse-card">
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
          ) : (
            <small>{failed ? "Unavailable" : "Loading live index…"}</small>
          )}
        </strong>
        {failed && reading && (
          <small className="widget-status">Showing last received reading</small>
        )}
      </div>
      <button
        className={`live-badge ${failed ? "stale" : ""}`}
        type="button"
        onClick={() => setRetry((count) => count + 1)}
        aria-label="Refresh Fear and Greed Index"
      >
        {failed ? "RETRY" : "LIVE"}
      </button>
    </article>
  );
}

export function ActiveSessionWidget() {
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
        <span className="pulse-label">ACTIVE SESSION</span>
        <strong>
          {session.name} <small>· {session.status}</small>
        </strong>
        <small className="widget-status">
          UTC {session.utcTime} · Local {session.localTime} · {session.countdownLabel}{" "}
          {formatCountdown(session.countdownMinutes)}
        </small>
      </div>
      <span className={`session-live-badge ${session.closed ? "closed" : ""}`}>
        {session.closed ? "CLOSED" : "LIVE"}
      </span>
    </article>
  );
}

export function DailyRiskWidget() {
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
        <span className="pulse-label">DAILY RISK GUARD</span>
        <strong className="numeric">
          {remaining.toFixed(2)}% <small>remaining</small>
        </strong>
        <small className="widget-status">
          {used.toFixed(2)}% loss risk logged today ·{" "}
          {overLimit > 0 ? `${overLimit.toFixed(2)}% over limit` : `${limit.toFixed(2)}% max`}
        </small>
      </div>
      <label className="risk-limit-control">
        <span>MAX</span>
        <input
          aria-label="Daily max loss limit percent"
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
