import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { localDateKey, useTrades, type TradeEntry } from "@/lib/trades";
import { useVaultAccount } from "@/components/subscriptions";
import { LanguageSwitch, useLanguage, useRecordLabel } from "@/lib/i18n";
import { hapticSelect, hapticTap } from "@/lib/haptics";
import { Skeleton } from "@/components/skeleton";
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
  const pageRef = useRef<HTMLDivElement>(null);
  const previousPath = useRef(pathname);
  useEffect(() => setHydrated(true), []);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    const node = pageRef.current;
    if (!node) return;
    node.dataset["enter"] = "false";
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        node.dataset["enter"] = "true";
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
      node.dataset["enter"] = "true";
    };
  }, [pathname]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return;
      const target = event.target instanceof Element ? event.target : null;
      const control = target?.closest(
        "button:not(:disabled), a[href], [role='button'], [role='tab']",
      );
      if (!control || control.closest(".bottom-nav, .desktop-nav")) return;
      hapticTap();
    };
    const handleClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(".bottom-nav a, .desktop-nav a")) hapticSelect();
    };
    document.addEventListener("pointerdown", handlePointerDown, { passive: true });
    document.addEventListener("click", handleClick);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("click", handleClick);
    };
  }, []);

  return (
    <div className="vault-app" data-ready={hydrated ? "true" : "false"}>
      <header className="topbar">
        <div className="topbar-inner">
          <VaultBrand />
          <nav className="desktop-nav" aria-label="Main navigation">
            {navigation.map(({ to, label, labelMy, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                aria-current={pathname === to ? "page" : undefined}
                className={pathname === to ? "nav-link active" : "nav-link"}
              >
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
        <div className="page-transition" ref={pageRef} data-enter="true">
          {children}
        </div>
        <footer className="page-footer">
          <span>
            <ShieldCheck size={13} />{" "}
            {t(
              "Built for discipline. Designed for your edge.",
              "စည်းကမ်းအတွက် တည်ဆောက်ထားသည်။ သင့် edge အတွက် ဒီဇိုင်းထုတ်ထားသည်။",
            )}
          </span>
          <span>
            DELTA VAULT <b>•</b>{" "}
            {t("Market data · delayed scans", "ဈေးကွက် data · နောက်ကျ scan များ")}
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

export function ResultPills({ trades: providedTrades }: { trades?: TradeEntry[] } = {}) {
  const { t } = useLanguage();
  const liveTrades = useTrades();
  const trades = providedTrades ?? liveTrades;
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

export function ResultPillsSkeleton() {
  return (
    <div className="result-pills result-pills-skeleton" aria-hidden="true">
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-8 w-20 rounded-full" />
      ))}
    </div>
  );
}

export function TradeListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="trade-list trade-list-skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="trade-row-skeleton">
          <Skeleton className="h-9 w-9 rounded-xl" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-2.5 w-32 max-w-full" />
          </div>
          <div className="flex flex-col items-end gap-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-2.5 w-10" />
          </div>
        </div>
      ))}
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
