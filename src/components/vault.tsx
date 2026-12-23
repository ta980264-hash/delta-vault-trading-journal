import { Link, useRouterState } from "@tanstack/react-router";
import {
  createChart,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  TickMarkType,
  type IChartApi,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  isScannerTimeframe,
  type MarketCandle,
  type ScannerTimeframe,
} from "@/lib/scanner-analysis";
import { localDateKey, useTrades, type TradeEntry } from "@/lib/trades";
import { useVaultAccount } from "@/components/subscriptions";
import { getVaultAccessToken } from "@/lib/supabase";
import { LanguageSwitch, useLanguage, useRecordLabel } from "@/lib/i18n";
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
  { to: "/", label: "Dashboard", labelMy: "ဒက်ရှ်ဘုတ်", icon: LayoutDashboard },
  { to: "/news", label: "News", labelMy: "သတင်း", icon: Newspaper },
  { to: "/scanner", label: "Scanner", labelMy: "စကင်နာ", icon: ScanLine },
  { to: "/journal", label: "Journal", labelMy: "ဂျာနယ်", icon: BookOpen },
  { to: "/insights", label: "Account", labelMy: "အကောင့်", icon: UserRound },
] as const;

const brandLogoUrl =
  (import.meta.env as ImportMetaEnv & { readonly NEXT_PUBLIC_DELTA_VAULT_LOGO_URL?: string })
    .NEXT_PUBLIC_DELTA_VAULT_LOGO_URL ??
  "https://hebbkx1anhila5yf.public.blob.vercel-storage.com/1797431688938.png-yVRAQrsb90f57CnKfGwdsmeITnjrwl.webp";

export function VaultBrand({ className = "" }: { className?: string }) {
  return (
    <Link to="/" className={`brand ${className}`.trim()} aria-label="DELTA VAULT home">
      <img className="brand-mark" src={brandLogoUrl} width={48} height={48} alt="" />
      <span>
        DELTA<span className="brand-light">VAULT</span>
        <small>YOUR EDGE. PROTECTED.</small>
      </span>
    </Link>
  );
}

export function VaultShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isAdmin } = useVaultAccount();
  const { t } = useLanguage();
  const [notifications, setNotifications] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const trades = useTrades();
  const tradingStreak = getTradingStreak(trades);
  useEffect(() => setHydrated(true), []);
  return (
    <div className="vault-app" data-ready={hydrated ? "true" : "false"}>
      <header className="topbar">
        <div className="topbar-inner">
          <VaultBrand />
          <nav className="desktop-nav" aria-label="Main navigation">
            {navigation.map(({ to, label, labelMy, icon: Icon }) => (
              <Link key={to} to={to} className={pathname === to ? "nav-link active" : "nav-link"}>
                <Icon size={16} />
                {t(label, labelMy)}
              </Link>
            ))}
          </nav>
          <div className="header-actions">
            <LanguageSwitch />
            {isAdmin && (
              <Link to="/admin" className="admin-top-link">
                {t("Admin", "အက်ဒမင်")}
              </Link>
            )}
            <Link
              to="/account"
              className="avatar"
              aria-label={t("Manage account", "အကောင့် စီမံရန်")}
            >
              <UserRound size={16} aria-hidden="true" />
            </Link>
            <span className="header-streak">
              <Flame size={13} /> {tradingStreak} <span>{t("DAY STREAK", "ရက်ဆက်")}</span>
            </span>
            <button
              className="icon-button notification-button"
              aria-label={t("Notifications", "အသိပေးချက်များ")}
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
            <h3>{t("Your vault updates", "သင့် vault အသိပေးချက်များ")}</h3>
            <button
              className="icon-button"
              onClick={() => setNotifications(false)}
              aria-label={t("Close notifications", "အသိပေးချက်များ ပိတ်ရန်")}
            >
              <X size={18} />
            </button>
          </div>
          {trades.length === 0 ? (
            <p>
              {t(
                "No journal entries yet. Log a trade to see your activity here.",
                "ဂျာနယ် ထည့်သွင်းမှု မရှိသေးပါ။ Trade တစ်ခု log လုပ်ပါက ဤနေရာတွင် မြင်ရပါမည်။",
              )}
            </p>
          ) : (
            <p>
              <ShieldCheck size={17} className="text-muted-foreground" />{" "}
              {t(
                `${trades.length} trade${trades.length === 1 ? "" : "s"} saved in this browser.`,
                `Trade ${trades.length} ခု ကို ဤ browser တွင် သိမ်းထားသည်။`,
              )}
            </p>
          )}
          <span className="caption">
            {t(
              "Your records stay in this browser.",
              "သင့်မှတ်တမ်းများကို ဤ browser တွင်သာ သိမ်းထားသည်။",
            )}
          </span>
        </div>
      )}
      <main className="main-content">
        {children}
        <footer className="page-footer">
          <span>
            <ShieldCheck size={13} />{" "}
            {t(
              "Built for discipline. Designed for your edge.",
              "စည်းကမ်းအတွက် တည်ဆောက်ထားသည်။ သင့် edge အတွက် ဒီဇိုင်းထုတ်ထားသည်။",
            )}
          </span>
          <span>
            DELTA VAULT <b>•</b> {t("Live market data", "တိုက်ရိုက် ဈေးကွက် data")}
          </span>
        </footer>
      </main>
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {navigation.map(({ to, label, labelMy, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            aria-current={pathname === to ? "page" : undefined}
            className={`bottom-link ${to === "/scanner" ? "bottom-link-primary" : ""} ${pathname === to ? "active" : ""}`}
          >
            <Icon size={21} />
            <span>{t(label, labelMy)}</span>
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
  const { t } = useLanguage();
  const trades = useTrades();
  const streak = getTradingStreak(trades);
  return (
    <div className="streak-badge">
      <div className="streak-icon">
        <Flame size={25} fill="currentColor" />
      </div>
      <div>
        <strong>{t(`${streak}-day trading streak`, `Trade ဆက်တိုက် ${streak} ရက်`)}</strong>
        <small>
          {streak
            ? t("Consecutive days with a logged trade.", "Trade မှတ်တမ်းတင်ထားသော ဆက်တိုက်ရက်များ။")
            : t("Log a trade to start your streak.", "သင့် streak စတင်ရန် Trade တစ်ခု log လုပ်ပါ။")}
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
  const { t } = useLanguage();
  const trades = useTrades();
  const wins = trades.filter((trade) => trade.outcome === "Win").length;
  const losses = trades.filter((trade) => trade.outcome === "Loss").length;
  const breakEven = trades.filter((trade) => trade.outcome === "Break-even").length;
  return (
    <div
      className="result-pills"
      aria-label={t("Logged trade outcomes", "မှတ်တမ်းတင်ထားသော Trade ရလဒ်များ")}
    >
      <span className="result win">
        <i />
        {wins} <small>{t("Wins", "အနိုင်")}</small>
      </span>
      <span className="result loss">
        <i />
        {losses} <small>{t("Losses", "အရှုံး")}</small>
      </span>
      <span className="result be">
        <i />
        {breakEven} <small>{t("Break-even", "Break-even")}</small>
      </span>
    </div>
  );
}

export function PsychologyCard({ expanded = false }: { expanded?: boolean }) {
  const { t } = useLanguage();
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
          {t("Journal patterns", "ဂျာနယ် ပုံစံများ")}
        </div>
        <span className="tiny-badge">
          {expanded ? t("FROM YOUR JOURNAL", "သင့်ဂျာနယ်မှ") : t("YOUR EDGE", "သင့် EDGE")}
        </span>
      </div>
      {strongest ? (
        <>
          <h3>
            {t(
              `${strongest[0]} is your strongest logged mindset.`,
              `${strongest[0]} သည် သင် မှတ်တမ်းတင်ထားသော အားကောင်းဆုံး စိတ်အခြေအနေဖြစ်သည်။`,
            )}
          </h3>
          <p>
            {t(
              `${strongest[1].wins} wins across ${strongest[1].total} trade${strongest[1].total === 1 ? "" : "s"} logged with this emotion.`,
              `ဤစိတ်အခြေအနေဖြင့် မှတ်တမ်းတင်ထားသော Trade ${strongest[1].total} ခုတွင် အနိုင် ${strongest[1].wins} ခု ရှိသည်။`,
            )}
          </p>
        </>
      ) : (
        <>
          <h3>
            {t(
              "Your trading patterns start with your journal.",
              "သင့် Trade ပုံစံများကို ဂျာနယ်မှ စတင်ဖော်ပြပါမည်။",
            )}
          </h3>
          <p>
            {t(
              "Record trade outcomes and emotions to see how your mindset relates to results.",
              "Trade ရလဒ်နှင့် စိတ်အခြေအနေများကို မှတ်တမ်းတင်ပြီး သင့်စိတ်ထားနှင့် ရလဒ် ဆက်စပ်မှုကို ကြည့်ပါ။",
            )}
          </p>
        </>
      )}
      <div className="insight-tip">
        <Brain size={16} />
        <span>
          {t(
            "These observations use only the trades saved in this browser.",
            "ဤလေ့လာတွေ့ရှိချက်များသည် ဤ browser တွင် သိမ်းထားသော Trade များကိုသာ အသုံးပြုသည်။",
          )}
        </span>
      </div>
      {expanded ? (
        <p className="caption">
          {t(
            "Descriptive journal statistics, not AI analysis or trading advice.",
            "ဂျာနယ် စာရင်းအင်းဖော်ပြချက်သာဖြစ်သည်၊ AI သုံးသပ်ချက် သို့မဟုတ် Trade အကြံဉာဏ် မဟုတ်ပါ။",
          )}
        </p>
      ) : (
        <Link to="/journal" className="text-link">
          {t("Open your journal", "သင့်ဂျာနယ်ကို ဖွင့်ရန်")} <ArrowUpRight size={15} />
        </Link>
      )}
    </section>
  );
}

type LiveCandlesSnapshot = {
  timeframe: ScannerTimeframe;
  intervalSeconds: number;
  candles: MarketCandle[];
  formingCandle: MarketCandle | null;
  provider: "oanda" | "yahoo";
  source: string;
  label: string;
  delayed: boolean;
  stale: boolean;
  updatedAt: string;
  serverTime: string;
  spotPrice: number;
  spotUpdatedAt: string;
};

type ChartFeedStatus = "loading" | "live" | "delayed" | "error";

const LIVE_POLL_MS = 1_500;

function toChartPoint({ time, open, high, low, close }: MarketCandle) {
  return { time: time as UTCTimestamp, open, high, low, close };
}

function formatLocalTick(time: Time, tickMarkType: TickMarkType): string {
  if (typeof time !== "number") return String(time);
  const date = new Date(time * 1000);
  if (tickMarkType === TickMarkType.Year) {
    return date.toLocaleDateString([], { year: "numeric" });
  }
  if (tickMarkType === TickMarkType.Month) {
    return date.toLocaleDateString([], { month: "short" });
  }
  if (tickMarkType === TickMarkType.DayOfMonth) {
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
  }
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatLocalTimestamp(time: Time, timeframe: ScannerTimeframe): string {
  if (typeof time !== "number") return String(time);
  const date = new Date(time * 1000);
  const withSeconds = timeframe === "1M" || timeframe === "5M";
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...(withSeconds ? { second: "2-digit" as const } : {}),
  });
}

export function MarketChart({
  compact = false,
  period = "1H",
}: {
  compact?: boolean;
  period?: string;
}) {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const timeframe: ScannerTimeframe = isScannerTimeframe(period) ? period : "15M";
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<ChartFeedStatus>("loading");
  const [feedError, setFeedError] = useState("");
  const [feedMeta, setFeedMeta] = useState<{
    source: string;
    updatedAt: string;
    spotPrice: number;
  } | null>(null);
  const [resolvedPeriod, setResolvedPeriod] = useState<string>("");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let disposed = false;
    let timer: number | undefined;
    let chart: IChartApi | null = null;
    let series: ISeriesApi<"Candlestick"> | null = null;
    let lastTime: number | null = null;
    let loaded = false;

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
    chart = createChart(container, {
      autoSize: true,
      height: compact ? 200 : 300,
      layout: {
        background: { type: ColorType.Solid, color: color("--background", "#09090b") },
        textColor: muted,
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 10,
      },
      localization: {
        timeFormatter: (time: Time) => formatLocalTimestamp(time, timeframe),
      },
      grid: {
        vertLines: { color: border },
        horzLines: { color: border },
      },
      rightPriceScale: { borderColor: border, scaleMargins: { top: 0.12, bottom: 0.08 } },
      timeScale: {
        borderColor: border,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
          formatLocalTick(time, tickMarkType),
      },
      crosshair: { mode: CrosshairMode.Normal },
      handleScroll: true,
      handleScale: true,
    });
    series = chart.addSeries(CandlestickSeries, {
      upColor: foreground,
      downColor: muted,
      borderUpColor: foreground,
      borderDownColor: muted,
      wickUpColor: foreground,
      wickDownColor: muted,
    });
    const activeSeries = series;

    const schedule = (delay: number) => {
      if (disposed) return;
      timer = window.setTimeout(() => void poll(), delay);
    };

    async function poll() {
      if (disposed) return;
      try {
        const token = await getVaultAccessToken();
        if (!token) {
          throw new Error(
            tRef.current(
              "Sign in to load live gold candles.",
              "Live gold candle ကြည့်ရန် sign in လုပ်ပါ။",
            ),
          );
        }
        const response = await fetch(`/api/live-candles?timeframe=${timeframe}`, {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
        });
        const payload = (await response.json().catch(() => ({}))) as
          LiveCandlesSnapshot | { error?: string };
        if (disposed) return;
        if (!response.ok || !("candles" in payload)) {
          const message =
            "error" in payload && payload.error
              ? payload.error
              : tRef.current(
                  "Live gold candles are temporarily unavailable.",
                  "Live gold candle များကို ယာယီ မရနိုင်ပါ။",
                );
          setFeedError(message);
          setStatus("error");
          setResolvedPeriod(timeframe);
          schedule(3_000);
          return;
        }
        if (!payload.candles.length) {
          setFeedError(
            tRef.current("Waiting for live candles…", "Live candle များကို စောင့်နေသည်…"),
          );
          setStatus("loading");
          schedule(LIVE_POLL_MS);
          return;
        }
        if (!loaded) {
          activeSeries.setData(payload.candles.map(toChartPoint));
          lastTime = payload.candles.at(-1)!.time;
          chart?.timeScale().fitContent();
          loaded = true;
        } else {
          // Update the forming candle (same time) and append a fresh candle when its bucket
          // opens, without touching fitContent so the user's zoom and scroll stay intact.
          for (const candle of payload.candles) {
            if (lastTime !== null && candle.time < lastTime) continue;
            activeSeries.update(toChartPoint(candle));
            lastTime = candle.time;
          }
          if (lastTime === null) lastTime = payload.candles.at(-1)!.time;
        }
        setFeedError("");
        setFeedMeta({
          source: payload.source,
          updatedAt: payload.updatedAt,
          spotPrice: payload.spotPrice,
        });
        setStatus(payload.delayed || payload.stale ? "delayed" : "live");
        setResolvedPeriod(timeframe);
        schedule(LIVE_POLL_MS);
      } catch (error) {
        if (disposed) return;
        setFeedError(
          error instanceof Error
            ? error.message
            : tRef.current(
                "Live gold candles are temporarily unavailable.",
                "Live gold candle များကို ယာယီ မရနိုင်ပါ။",
              ),
        );
        setStatus("error");
        setResolvedPeriod(timeframe);
        schedule(3_000);
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        if (timer) window.clearTimeout(timer);
        void poll();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    setStatus("loading");
    setFeedError("");
    setFeedMeta(null);
    void poll();

    return () => {
      disposed = true;
      if (timer) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      chart?.remove();
    };
  }, [compact, timeframe]);

  const statusLabel =
    status === "live"
      ? t("LIVE", "LIVE")
      : status === "delayed"
        ? "DELAYED"
        : status === "error"
          ? t("OFFLINE", "OFFLINE")
          : t("CONNECTING", "CONNECTING");

  return (
    <div
      className={
        compact ? "market-chart compact lightweight-chart" : "market-chart lightweight-chart"
      }
      role="img"
      aria-label={t(
        `XAUUSD live spot candlestick chart, ${resolvedPeriod || timeframe} timeframe`,
        `XAUUSD live spot candle chart — ${resolvedPeriod || timeframe} timeframe`,
      )}
      data-feed-status={status}
    >
      <div className={`chart-feed-chip ${status}`} role="status" aria-live="polite">
        <i aria-hidden="true" />
        {statusLabel}
        {feedMeta && status !== "error" && (
          <span className="chart-feed-time">
            {" · "}
            {new Date(feedMeta.updatedAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </span>
        )}
      </div>
      {status === "loading" && (
        <p className="chart-status">
          {t("Loading live gold candles…", "Live gold candle များ ရယူနေသည်…")}
        </p>
      )}
      {status === "error" && (
        <p className="chart-status">
          {feedError ||
            t("Gold candles are temporarily unavailable.", "Gold candle များကို ယာယီ မရနိုင်ပါ။")}
        </p>
      )}
      {status === "delayed" && (
        <p className="chart-delayed-note">
          {t(
            "Feed is delayed or stale — the scanner returns WAIT until fresh candles arrive.",
            "Feed နောက်ကျနေသည် — candle အသစ်မရမချင်း scanner က WAIT ပြန်ပေးသည်။",
          )}
        </p>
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
  const { t } = useLanguage();
  const recordLabel = useRecordLabel();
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
          ? t("No trades logged for this day.", "ဤနေ့အတွက် Trade မှတ်တမ်း မရှိသေးပါ။")
          : t(
              "No trades logged yet. Add your first entry in the journal.",
              "Trade မှတ်တမ်း မရှိသေးပါ။ ဂျာနယ်တွင် ပထမဆုံး မှတ်တမ်း ထည့်ပါ။",
            )}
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
                {trade.setupRating
                  ? recordLabel(trade.setupRating)
                  : t("Trade journal", "Trade ဂျာနယ်")}
                <small>
                  {t("Risk", "Risk")} {trade.riskPercent}%
                  {trade.riskReward ? ` · R:R 1:${trade.riskReward}` : ""}
                </small>
              </span>
              <span
                className={`trade-outcome ${trade.outcome === "Win" ? "text-success" : trade.outcome === "Loss" ? "text-primary" : "text-muted-foreground"}`}
              >
                <strong>{formatTradeAmount(trade.pnlUsd)}</strong>
                <small>{recordLabel(trade.outcome)}</small>
              </span>
              <ChevronRight size={15} className="trade-chevron" />
            </button>
            {expanded && (
              <div className="trade-detail">
                {trade.emotion
                  ? recordLabel(trade.emotion)
                  : t("No emotion noted", "စိတ်အခြေအနေ မမှတ်တမ်းတင်ထားပါ")}{" "}
                · {t("Risk", "Risk")} {trade.riskPercent}% ·{" "}
                {trade.setupRating
                  ? recordLabel(trade.setupRating)
                  : t("No setup rating", "Setup အဆင့်သတ်မှတ်ချက် မရှိပါ")}
                <span>
                  {trade.reflection || t("No reflection added.", "ပြန်လည်သုံးသပ်ချက် မထည့်ရသေးပါ။")}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
