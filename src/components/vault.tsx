import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { createChart, CandlestickSeries, ColorType, CrosshairMode } from "lightweight-charts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MarketCandle, ScannerTimeframe } from "@/lib/scanner-analysis";
import { localDateKey, useTrades, type TradeEntry } from "@/lib/trades";
import { useVaultAccount } from "@/components/subscriptions";
import { getVaultAccessToken } from "@/lib/supabase";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Brain,
  ChevronRight,
  Flame,
  LayoutDashboard,
  ScanLine,
  BookOpen,
  Newspaper,
  X,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";

const navigation = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/news", label: "News", icon: Newspaper },
  { to: "/scanner", label: "Scanner", icon: ScanLine },
  { to: "/journal", label: "Journal", icon: BookOpen },
  { to: "/insights", label: "Insights", icon: Brain },
] as const;

export function VaultShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isAdmin } = useVaultAccount();
  const [notifications, setNotifications] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const trades = useTrades();
  const tradingStreak = getTradingStreak(trades);
  useEffect(() => setHydrated(true), []);
  return (
    <div className="vault-app" data-ready={hydrated ? "true" : "false"}>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand" aria-label="DELTA VAULT home">
            <svg
              className="brand-mark"
              viewBox="0 0 48 48"
              role="img"
              aria-label="Delta Vault emblem"
            >
              <path
                d="M24 3.5 44 42H4L24 3.5Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <circle cx="24" cy="25" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <circle cx="24" cy="25" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M24 14v3M24 33v3M13 25h3M32 25h3"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <span>
              DELTA<span className="brand-light">VAULT</span>
              <small>YOUR EDGE. PROTECTED.</small>
            </span>
          </Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            {navigation.map(({ to, label, icon: Icon }) => (
              <Link key={to} to={to} className={pathname === to ? "nav-link active" : "nav-link"}>
                <Icon size={16} />
                {label}
              </Link>
            ))}
          </nav>
          <div className="header-actions">
            {isAdmin && (
              <Link to="/admin" className="admin-top-link">
                Admin
              </Link>
            )}
            <Link to="/account" className="avatar" aria-label="Manage account">
              <UserRound size={16} aria-hidden="true" />
            </Link>
            <span className="header-streak">
              <Flame size={13} /> {tradingStreak} <span>DAY STREAK</span>
            </span>
            <button
              className="icon-button notification-button"
              aria-label="Notifications"
              onClick={() => setNotifications(!notifications)}
            >
              <Bell size={19} />
              <i />
            </button>
          </div>
        </div>
      </header>
      {notifications && (
        <div className="notification-popover glass">
          <div className="row">
            <h3>Your vault updates</h3>
            <button
              className="icon-button"
              onClick={() => setNotifications(false)}
              aria-label="Close notifications"
            >
              <X size={18} />
            </button>
          </div>
          {trades.length === 0 ? (
            <p>No journal entries yet. Log a trade to see your activity here.</p>
          ) : (
            <p>
              <ShieldCheck size={17} className="text-success" /> {trades.length} trade
              {trades.length === 1 ? "" : "s"} saved in this browser.
            </p>
          )}
          <span className="caption">Your records stay in this browser.</span>
        </div>
      )}
      <main className="main-content">
        {children}
        <footer className="page-footer">
          <span>
            <ShieldCheck size={13} /> Built for discipline. Designed for your edge.
          </span>
          <span>
            DELTA VAULT <b>•</b> Live market data
          </span>
        </footer>
      </main>
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {navigation.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            aria-current={pathname === to ? "page" : undefined}
            className={`bottom-link ${to === "/scanner" ? "bottom-link-primary" : ""} ${pathname === to ? "active" : ""}`}
          >
            <Icon size={21} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}

export function StreakBadge() {
  const trades = useTrades();
  const streak = getTradingStreak(trades);
  return (
    <div className="streak-badge">
      <div className="streak-icon">
        <Flame size={25} fill="currentColor" />
      </div>
      <div>
        <strong>{streak}-day trading streak</strong>
        <small>
          {streak ? "Consecutive days with a logged trade." : "Log a trade to start your streak."}
        </small>
      </div>
      <div className="streak-bars" aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => (
          <i key={i} style={{ opacity: i < Math.min(streak, 7) ? 1 : 0.2 }} />
        ))}
      </div>
    </div>
  );
}

export function ResultPills() {
  const trades = useTrades();
  const wins = trades.filter((trade) => trade.outcome === "Win").length;
  const losses = trades.filter((trade) => trade.outcome === "Loss").length;
  const breakEven = trades.filter((trade) => trade.outcome === "Break-even").length;
  return (
    <div className="result-pills" aria-label="Logged trade outcomes">
      <span className="result win">
        <i />
        {wins} <small>Wins</small>
      </span>
      <span className="result loss">
        <i />
        {losses} <small>Losses</small>
      </span>
      <span className="result be">
        <i />
        {breakEven} <small>Break-even</small>
      </span>
    </div>
  );
}

export function PsychologyCard({ expanded = false }: { expanded?: boolean }) {
  const trades = useTrades();
  const byEmotion = new Map<string, { wins: number; total: number }>();
  for (const trade of trades) {
    if (!trade.emotion) continue;
    const summary = byEmotion.get(trade.emotion) ?? { wins: 0, total: 0 };
    summary.total += 1;
    if (trade.outcome === "Win") summary.wins += 1;
    byEmotion.set(trade.emotion, summary);
  }
  const strongest = [...byEmotion.entries()]
    .filter(([, stats]) => stats.total > 0)
    .sort((a, b) => b[1].wins / b[1].total - a[1].wins / a[1].total)[0];
  return (
    <section className="glass psychology-card">
      <div className="row">
        <div className="section-label">
          <span className="insight-icon">
            <Sparkles size={17} />
          </span>
          Journal patterns
        </div>
        <span className="tiny-badge">{expanded ? "FROM YOUR JOURNAL" : "YOUR EDGE"}</span>
      </div>
      {strongest ? (
        <>
          <h3>{strongest[0]} is your strongest logged mindset.</h3>
          <p>
            {strongest[1].wins} wins across {strongest[1].total} trade
            {strongest[1].total === 1 ? "" : "s"} logged with this emotion.
          </p>
        </>
      ) : (
        <>
          <h3>Your trading patterns start with your journal.</h3>
          <p>Record trade outcomes and emotions to see how your mindset relates to results.</p>
        </>
      )}
      <div className="insight-tip">
        <Brain size={16} />
        <span>These observations use only the trades saved in this browser.</span>
      </div>
      {expanded ? (
        <p className="caption">
          Descriptive journal statistics, not AI analysis or trading advice.
        </p>
      ) : (
        <Link to="/insights" className="text-link">
          Explore your journal patterns <ArrowUpRight size={15} />
        </Link>
      )}
    </section>
  );
}

export function MarketChart({
  compact = false,
  period = "1H",
}: {
  compact?: boolean;
  period?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const timeframe = period as ScannerTimeframe;
  const marketData = useQuery({
    queryKey: ["market-chart-candles", timeframe],
    queryFn: async () => {
      const token = await getVaultAccessToken();
      if (!token) throw new Error("Sign in to load gold candles.");
      const response = await fetch(`/api/market-candles?timeframe=${timeframe}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = (await response.json()) as
        { candles: MarketCandle[]; source: string } | { error: string };
      if (!response.ok || "error" in payload) {
        throw new Error("Gold candles are temporarily unavailable.");
      }
      return payload;
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  });

  useEffect(() => {
    const container = containerRef.current;
    const candles = marketData.data?.candles;
    if (!container || !candles?.length) return;

    const tokens = getComputedStyle(container);
    const colorContext = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    });
    const color = (name: string, fallback: string) => {
      const token = tokens.getPropertyValue(name).trim();
      if (!colorContext || !token || !CSS.supports("color", token)) return fallback;
      colorContext.clearRect(0, 0, 1, 1);
      colorContext.fillStyle = token;
      colorContext.fillRect(0, 0, 1, 1);
      const [red, green, blue, alpha] = colorContext.getImageData(0, 0, 1, 1).data;
      return `rgba(${red}, ${green}, ${blue}, ${Number(((alpha ?? 255) / 255).toFixed(3))})`;
    };
    const foreground = color("--foreground", "rgb(244,244,245)");
    const muted = color("--muted-foreground", "rgb(113,113,122)");
    const border = color("--border", "rgba(255,255,255,0.08)");
    const chart = createChart(container, {
      autoSize: true,
      height: compact ? 200 : 300,
      layout: {
        background: { type: ColorType.Solid, color: color("--background", "#09090b") },
        textColor: muted,
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 10,
      },
      grid: {
        vertLines: { color: border },
        horzLines: { color: border },
      },
      rightPriceScale: { borderColor: border, scaleMargins: { top: 0.12, bottom: 0.08 } },
      timeScale: { borderColor: border, timeVisible: true, secondsVisible: false },
      crosshair: { mode: CrosshairMode.Normal },
      handleScroll: true,
      handleScale: true,
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: foreground,
      downColor: muted,
      borderUpColor: foreground,
      borderDownColor: muted,
      wickUpColor: foreground,
      wickDownColor: muted,
    });
    series.setData(
      candles.map(({ time, open, high, low, close }) => ({
        time: time as import("lightweight-charts").UTCTimestamp,
        open,
        high,
        low,
        close,
      })),
    );
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [compact, marketData.data]);

  return (
    <div
      className={
        compact ? "market-chart compact lightweight-chart" : "market-chart lightweight-chart"
      }
      role="img"
      aria-label={`Gold futures proxy candlestick chart, ${period} timeframe`}
    >
      {marketData.isPending && <p className="chart-status">Loading gold candles…</p>}
      {marketData.isError && (
        <p className="chart-status">Gold candles are temporarily unavailable.</p>
      )}
      <div ref={containerRef} className="lightweight-chart-canvas" />
    </div>
  );
}

function getTradingStreak(trades: TradeEntry[]): number {
  const activeDates = new Set(trades.map((trade) => localDateKey(new Date(trade.tradedAt))));
  const cursor = new Date();
  if (!activeDates.has(localDateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (activeDates.has(localDateKey(cursor))) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

function formatTradeAmount(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    signDisplay: "always",
  }).format(value);
}

export function TradeList({ limit, dateKey }: { limit?: number; dateKey?: string } = {}) {
  const [selected, setSelected] = useState<string | null>(null);
  const trades = useTrades();
  const filteredTrades = dateKey
    ? trades.filter((trade) => localDateKey(new Date(trade.tradedAt)) === dateKey)
    : trades;
  const visibleTrades = limit ? filteredTrades.slice(0, limit) : filteredTrades;
  if (!visibleTrades.length) {
    return (
      <p className="empty-trades">
        {dateKey
          ? "No trades logged for this day."
          : "No trades logged yet. Add your first entry in the journal."}
      </p>
    );
  }
  return (
    <div className="trade-list">
      {visibleTrades.map((trade) => {
        const expanded = selected === trade.id;
        return (
          <div key={trade.id}>
            <button
              className="trade-row"
              onClick={() => setSelected(expanded ? null : trade.id)}
              aria-expanded={expanded}
            >
              <span className={`trade-direction ${trade.direction === "Buy" ? "buy" : "sell"}`}>
                {trade.direction === "Buy" ? (
                  <ArrowUpRight size={18} />
                ) : (
                  <ArrowDownLeft size={18} />
                )}
              </span>
              <span className="trade-info">
                <strong>
                  {trade.instrument} <small>{trade.direction}</small>
                </strong>
                <span>{new Date(trade.tradedAt).toLocaleString()}</span>
              </span>
              <span className="trade-setup">
                {trade.setupRating || "Trade journal"}
                <small>
                  Risk {trade.riskPercent}%{trade.riskReward ? ` · R:R 1:${trade.riskReward}` : ""}
                </small>
              </span>
              <span
                className={`trade-outcome ${trade.outcome === "Win" ? "text-success" : trade.outcome === "Loss" ? "text-primary" : "text-muted-foreground"}`}
              >
                <strong>{formatTradeAmount(trade.pnlUsd)}</strong>
                <small>{trade.outcome}</small>
              </span>
              <ChevronRight size={15} className="trade-chevron" />
            </button>
            {expanded && (
              <div className="trade-detail">
                {trade.emotion || "No emotion noted"} · Risk {trade.riskPercent}% ·{" "}
                {trade.setupRating || "No setup rating"}
                <span>{trade.reflection || "No reflection added."}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
