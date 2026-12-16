import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Bell, Brain, ChevronRight, Flame, LayoutDashboard, ScanLine, BookOpen, X, ShieldCheck, Sparkles } from "lucide-react";
import logo from "@/assets/delta-vault-brand.png.asset.json";

const navigation = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/scanner", label: "Scanner", icon: ScanLine },
  { to: "/journal", label: "Journal", icon: BookOpen },
  { to: "/insights", label: "Insights", icon: Brain },
] as const;

export function VaultShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [notifications, setNotifications] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return <div className="vault-app" data-ready={hydrated ? "true" : "false"}>
    <header className="topbar"><div className="topbar-inner">
      <Link to="/" className="brand" aria-label="DELTA VAULT home"><img src={logo.url} width="42" height="42" alt="" fetchPriority="high" /><span>DELTA<span className="brand-light">VAULT</span><small>YOUR EDGE. PROTECTED.</small></span></Link>
      <nav className="desktop-nav" aria-label="Main navigation">{navigation.map(({to,label,icon:Icon}) => <Link key={to} to={to} className={pathname === to ? "nav-link active" : "nav-link"}><Icon size={16}/>{label}</Link>)}</nav>
      <div className="header-actions"><span className="session-status"><i/> London session</span><button className="icon-button notification-button" aria-label="Notifications" onClick={() => setNotifications(!notifications)}><Bell size={19}/><i/></button><button className="avatar" aria-label="View trader profile" onClick={() => setNotifications(true)}>AG</button></div>
    </div></header>
    {notifications && <div className="notification-popover glass"><div className="row"><h3>Your vault updates</h3><button className="icon-button" onClick={() => setNotifications(false)} aria-label="Close notifications"><X size={18}/></button></div><p><Flame size={17} className="text-primary"/> You’re on a 7-day journaling streak.</p><p><ShieldCheck size={17} className="text-success"/> Your discipline score is up this week.</p><span className="caption">Sample notifications · Preview mode</span></div>}
    <main className="main-content">{children}<footer className="page-footer"><span><ShieldCheck size={13}/> Built for discipline. Designed for your edge.</span><span>DELTA VAULT <b>•</b> Preview data</span></footer></main>
    <nav className="bottom-nav" aria-label="Mobile navigation">{navigation.map(({to,label,icon:Icon}) => <Link key={to} to={to} className={pathname === to ? "bottom-link active" : "bottom-link"}><Icon size={21}/><span>{label}</span></Link>)}</nav>
  </div>;
}

export function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

export function StreakBadge() { return <div className="streak-badge"><div className="streak-icon"><Flame size={25} fill="currentColor"/></div><div><strong>7-day streak <span>LEVEL 03</span></strong><small>Consistency is your greatest edge.</small></div><div className="streak-bars">{Array.from({length:7},(_,i)=><i key={i}/>)}</div></div>; }

export function ResultPills() { return <div className="result-pills"><span className="result win"><i/>12 <small>Wins</small></span><span className="result loss"><i/>4 <small>Losses</small></span><span className="result be"><i/>2 <small>Break-even</small></span></div>; }

export function PsychologyCard({ expanded = false }: { expanded?: boolean }) {
  return <section className="glass psychology-card"><div className="row"><div className="section-label"><span className="insight-icon"><Sparkles size={17}/></span>AI Psychology Insights</div><span className="tiny-badge">{expanded ? "SAMPLE INSIGHTS" : "YOUR EDGE"}</span></div><h3>Your patience is paying off.</h3><p>You perform best when you wait for confirmation. 80% of your winning trades were taken with a calm mindset.</p><div className="insight-tip"><Brain size={16}/><span>Protect your process. The profits will follow.</span></div>{expanded ? <p className="caption">Illustrative insights based on sample trades, not live AI analysis.</p> : <Link to="/insights" className="text-link">Explore your psychology <ArrowUpRight size={15}/></Link>}</section>;
}

export function MarketChart({ compact = false, period = "1H" }: { compact?: boolean; period?: string }) {
  const values = [45,54,48,65,59,74,81,70,63,74,64,83,73,85,96,83,95,111,101,117,125,110,118,132,146,139,151,137,153,169,155,178,168,185,172,189,201,185,210,201,222,210,234,245,228,250,239,258,242,267,256,275,265,282,270,293,281,307,295,310];
  const shift = period === "4H" ? 15 : period === "1D" ? -10 : period === "15M" ? 6 : 0;
  return <div className={compact ? "market-chart compact" : "market-chart"}><svg viewBox="0 0 720 280" role="img" aria-label={`Sample XAUUSD ${period} candlestick chart trending upward`} preserveAspectRatio="none"><defs><linearGradient id="chartGlow" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--success)" stopOpacity=".14"/><stop offset="100%" stopColor="var(--success)" stopOpacity="0"/></linearGradient></defs>{[35,90,145,200,255].map(y=><line key={y} x1="0" x2="655" y1={y} y2={y} stroke="var(--border)" strokeDasharray="3 5"/>)}<path d="M0 240 L90 218 L170 200 L250 168 L320 139 L390 111 L460 88 L520 60 L600 35 L645 30 L645 275 L0 275 Z" fill="url(#chartGlow)"/>{values.map((v,i)=>{ const y=265-v*.72 + Math.sin(i*.9+shift)*8; const up=i%4!==1; const height=8+(i%5)*3; return <g key={i} stroke={up ? "var(--success)" : "var(--primary)"} fill={up ? "var(--success)" : "var(--primary)"}><line x1={i*10.7+6} x2={i*10.7+6} y1={y-8} y2={y+height+8}/><rect x={i*10.7+3} y={y} width="6" height={height} rx="1"/></g>;})}<line x1="0" x2="650" y1="46" y2="46" stroke="var(--success)" strokeOpacity=".6" strokeDasharray="4 4"/><rect x="652" y="36" width="66" height="21" rx="4" fill="var(--success)"/><text x="685" y="50" textAnchor="middle" fill="var(--success-foreground)" fontSize="10" fontFamily="monospace">2,342.80</text>{["2,345.00","2,335.00","2,325.00","2,315.00"].map((t,i)=><text key={t} x="665" y={95+i*52} fill="var(--muted-foreground)" fontSize="10" fontFamily="monospace">{t}</text>)}</svg><div className="chart-times"><span>08:00</span><span>10:00</span><span>12:00</span><span>14:00</span><span>16:00</span></div></div>;
}

export const sampleTrades = [
  { id: "01", direction: "Buy", time: "Today, 10:42 AM", setup: "Liquidity sweep", result: "Win", amount: "+$240.00", rr: "1:3", emotion: "Calm" },
  { id: "02", direction: "Sell", time: "Today, 09:15 AM", setup: "Order block", result: "Loss", amount: "−$80.00", rr: "1:2", emotion: "Hesitant" },
  { id: "03", direction: "Buy", time: "Yesterday, 02:30 PM", setup: "Break & retest", result: "BE", amount: "$0.00", rr: "1:2.5", emotion: "Focused" },
] as const;

export function TradeList() { const [selected,setSelected]=useState<string | null>(null); return <div className="trade-list">{sampleTrades.map(t=><div key={t.id}><button className="trade-row" onClick={()=>setSelected(selected===t.id?null:t.id)} aria-expanded={selected===t.id}><span className={`trade-direction ${t.direction === "Buy" ? "buy" : "sell"}`}>{t.direction === "Buy" ? <ArrowUpRight size={18}/> : <ArrowDownLeft size={18}/>}</span><span className="trade-info"><strong>XAUUSD <small>{t.direction}</small></strong><span>{t.time}</span></span><span className="trade-setup">{t.setup}<small>R:R {t.rr}</small></span><span className={`trade-outcome ${t.result === "Win" ? "text-success" : t.result === "Loss" ? "text-primary" : "text-muted-foreground"}`}><strong>{t.amount}</strong><small>{t.result === "BE" ? "Break-even" : t.result}</small></span><ChevronRight size={15} className="trade-chevron"/></button>{selected===t.id&&<div className="trade-detail">{t.setup} · {t.emotion} mindset · Risk 1% · Setup rating A+<span>Sample trade #{t.id}</span></div>}</div>)}</div>; }