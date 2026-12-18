import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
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
} from "lucide-react";
import logo from "@/assets/delta-vault-brand.png.asset.json";

const navigation = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/news", label: "News", icon: Newspaper },
  { to: "/scanner", label: "Scanner", icon: ScanLine },
  { to: "/journal", label: "Journal", icon: BookOpen },
  { to: "/insights", label: "Insights", icon: Brain },
] as const;

export function VaultShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [notifications, setNotifications] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return (
    <div className="vault-app" data-ready={hydrated ? "true" : "false"}>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand" aria-label="DELTA VAULT home">
            <img src={logo.url} width="42" height="42" alt="" fetchPriority="high" />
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
            <span className="header-streak">
              <Flame size={13} /> 7 <span>DAY STREAK</span>
            </span>
            <button
              className="icon-button notification-button"
              aria-label="Notifications"
              onClick={() => setNotifications(!notifications)}
            >
              <Bell size={19} />
              <i />
            </button>
            <button
              className="avatar"
              aria-label="View trader profile"
              onClick={() => setNotifications(true)}
            >
              AG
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
          <p>
            <Flame size={17} className="text-primary" /> You’re on a 7-day journaling streak.
          </p>
          <p>
            <ShieldCheck size={17} className="text-success" /> Your discipline score is up this
            week.
          </p>
          <span className="caption">Sample notifications · Preview mode</span>
        </div>
      )}
      <main className="main-content">
        {children}
        <footer className="page-footer">
          <span>
            <ShieldCheck size={13} /> Built for discipline. Designed for your edge.
          </span>
          <span>
            DELTA VAULT <b>•</b> Preview data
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
  return (
    <div className="streak-badge">
      <div className="streak-icon">
        <Flame size={25} fill="currentColor" />
      </div>
      <div>
        <strong>
          7-day streak <span>LEVEL 03</span>
        </strong>
        <small>Consistency is your greatest edge.</small>
      </div>
      <div className="streak-bars">
        {Array.from({ length: 7 }, (_, i) => (
          <i key={i} />
        ))}
      </div>
    </div>
  );
}

export function ResultPills() {
  return (
    <div className="result-pills">
      <span className="result win">
        <i />
        12 <small>Wins</small>
      </span>
      <span className="result loss">
        <i />4 <small>Losses</small>
      </span>
      <span className="result be">
        <i />2 <small>Break-even</small>
      </span>
    </div>
  );
}

export function PsychologyCard({ expanded = false }: { expanded?: boolean }) {
  return (
    <section className="glass psychology-card">
      <div className="row">
        <div className="section-label">
          <span className="insight-icon">
            <Sparkles size={17} />
          </span>
          AI Psychology Insights
        </div>
        <span className="tiny-badge">{expanded ? "SAMPLE INSIGHTS" : "YOUR EDGE"}</span>
      </div>
      <h3>Your patience is paying off.</h3>
      <p>
        You perform best when you wait for confirmation. 80% of your winning trades were taken with
        a calm mindset.
      </p>
      <div className="insight-tip">
        <Brain size={16} />
        <span>Protect your process. The profits will follow.</span>
      </div>
      {expanded ? (
        <p className="caption">
          Illustrative insights based on sample trades, not live AI analysis.
        </p>
      ) : (
        <Link to="/insights" className="text-link">
          Explore your psychology <ArrowUpRight size={15} />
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
  const interval = period === "15M" ? "15" : period === "4H" ? "240" : period === "1D" ? "D" : "60";
  const params = new URLSearchParams({
    symbol: "OANDA:XAUUSD",
    interval,
    theme: "dark",
    style: "1",
    locale: "en",
    toolbar_bg: "#09090b",
    enable_publishing: "false",
    hide_top_toolbar: "true",
    hide_legend: "true",
    save_image: "false",
    backgroundColor: "#09090b",
    gridColor: "rgba(255,255,255,0.06)",
    hide_side_toolbar: "true",
    allow_symbol_change: "false",
    overrides: JSON.stringify({
      "mainSeriesProperties.candleStyle.upColor": "#ffffff",
      "mainSeriesProperties.candleStyle.downColor": "#71717a",
      "mainSeriesProperties.candleStyle.borderUpColor": "#ffffff",
      "mainSeriesProperties.candleStyle.borderDownColor": "#71717a",
      "mainSeriesProperties.candleStyle.wickUpColor": "#a1a1aa",
      "mainSeriesProperties.candleStyle.wickDownColor": "#71717a",
      "paneProperties.background": "#09090b",
      "paneProperties.backgroundType": "solid",
      "volume.volume.color.0": "#71717a",
      "volume.volume.color.1": "#a1a1aa",
    }),
  });
  return (
    <div
      className={
        compact ? "market-chart compact tradingview-chart" : "market-chart tradingview-chart"
      }
    >
      <iframe
        title={`Live OANDA XAUUSD ${period} chart powered by TradingView`}
        src={`https://www.tradingview.com/widgetembed/?${params.toString()}`}
        loading="lazy"
        allowFullScreen
      />
    </div>
  );
}

export const sampleTrades = [
  {
    id: "01",
    direction: "Buy",
    time: "Today, 10:42 AM",
    setup: "Liquidity sweep",
    result: "Win",
    amount: "+$240.00",
    rr: "1:3",
    emotion: "Calm",
  },
  {
    id: "02",
    direction: "Sell",
    time: "Today, 09:15 AM",
    setup: "Order block",
    result: "Loss",
    amount: "−$80.00",
    rr: "1:2",
    emotion: "Hesitant",
  },
  {
    id: "03",
    direction: "Buy",
    time: "Yesterday, 02:30 PM",
    setup: "Break & retest",
    result: "BE",
    amount: "$0.00",
    rr: "1:2.5",
    emotion: "Focused",
  },
] as const;

export function TradeList() {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <div className="trade-list">
      {sampleTrades.map((t) => (
        <div key={t.id}>
          <button
            className="trade-row"
            onClick={() => setSelected(selected === t.id ? null : t.id)}
            aria-expanded={selected === t.id}
          >
            <span className={`trade-direction ${t.direction === "Buy" ? "buy" : "sell"}`}>
              {t.direction === "Buy" ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />}
            </span>
            <span className="trade-info">
              <strong>
                XAUUSD <small>{t.direction}</small>
              </strong>
              <span>{t.time}</span>
            </span>
            <span className="trade-setup">
              {t.setup}
              <small>R:R {t.rr}</small>
            </span>
            <span
              className={`trade-outcome ${t.result === "Win" ? "text-success" : t.result === "Loss" ? "text-primary" : "text-muted-foreground"}`}
            >
              <strong>{t.amount}</strong>
              <small>{t.result === "BE" ? "Break-even" : t.result}</small>
            </span>
            <ChevronRight size={15} className="trade-chevron" />
          </button>
          {selected === t.id && (
            <div className="trade-detail">
              {t.setup} · {t.emotion} mindset · Risk 1% · Setup rating A+
              <span>Sample trade #{t.id}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
