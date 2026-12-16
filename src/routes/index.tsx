import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { ArrowUpRight, ArrowRight, Plus, ScanLine, TrendingUp, Target, Activity, Wallet, ChevronRight, Crosshair } from "lucide-react";
import { VaultShell, PageHeading, StreakBadge, ResultPills, PsychologyCard, MarketChart, TradeList } from "@/components/vault";

export const Route = createFileRoute("/")({
  validateSearch: z.object({ period: z.string().optional() }),
  head: () => ({ meta: [{title: "Dashboard — DELTA VAULT"}, {name:"description",content:"Your personal XAUUSD trading dashboard. Performance, discipline and your next edge."},{property:"og:title",content:"Dashboard — DELTA VAULT"},{property:"og:description",content:"Trade with intention. Your personal gold trading command center."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}] }),
  component: Index,
});

function Index() {
  const { period:rawPeriod } = Route.useSearch();
  const period = ["15M","1H","4H","1D"].includes(rawPeriod ?? "") ? rawPeriod! : "1H";
  return <VaultShell>
    <PageHeading eyebrow="YOUR TRADING COMMAND CENTER" title="Trade with intention." description="Welcome back, Aung. Stay focused. Trust your edge." action={<div className="heading-actions"><span className="date-label">MONDAY, JUNE 24</span><Link to="/journal" search={{entry:true}} className="primary-button"><Plus size={17}/> Log a trade</Link></div>}/>
    <div className="overview-strip"><StreakBadge/><div className="strip-results"><span className="caption">THIS MONTH’S PERFORMANCE</span><ResultPills/><nav className="hero-action-dock" aria-label="Quick actions"><Link to="/scanner" aria-label="Open scanner"><ScanLine size={17}/></Link><Link to="/journal" search={{entry:true}} aria-label="Journal a trade"><Plus size={17}/></Link></nav></div></div>
    <div className="dashboard-overview">
    <div className="stats-grid">
      <Stat label="NET PROFIT" value="+$1,840.00" icon={<Wallet size={17}/>} extra="+18.4%" note="vs. last month" spark="M0 34 L12 29 L24 32 L34 20 L46 24 L57 15 L69 18 L80 7 L96 3"/>
      <Stat label="WIN RATE" value="66.7" suffix="%" icon={<Target size={17}/>} extra="+8.2%" note="12 of 18 trades" spark="M0 35 L10 35 L24 23 L34 27 L46 16 L59 19 L71 9 L83 12 L96 4"/>
      <Stat label="AVG. RISK : REWARD" value="1:2.8" icon={<TrendingUp size={17}/>} extra="Above target" note="Target 1 : 2.0" spark="M0 31 L14 24 L27 25 L40 15 L53 19 L65 10 L80 14 L96 3"/>
      <Stat label="DISCIPLINE SCORE" value="92" suffix="/100" icon={<Activity size={17}/>} extra="Excellent" note="Your process is improving" spark="M0 35 L13 28 L25 30 L40 16 L51 21 L64 10 L78 12 L96 4"/>
    </div>
      <div className="dashboard-overview-row">
      <section className="glass market-card"><div className="row"><div className="section-label"><span className="gold-symbol">Au</span>Market overview</div><span className="live-label"><i/> MARKET OPEN</span></div><div className="market-price-row"><div><div className="pair-label">XAUUSD <span>Gold / US Dollar</span></div><div className="price">2,342<span>.80</span><small>USD</small></div></div><div className="market-change"><span><ArrowUpRight size={14}/> +18.45 (0.79%)</span><small>Sample market data</small></div></div><div className="chart-toolbar"><span className="chart-label"><Activity size={13}/> Price action</span><div className="period-controls">{["15M","1H","4H","1D"].map(p=><Link key={p} to="/" search={{period:p}} className={period===p?"selected":""}>{p}</Link>)}</div></div><MarketChart period={period}/><div className="market-bottom"><span><i/> Bullish structure <span className="muted">· H1 timeframe</span></span><Link to="/scanner" className="text-link">Open scanner <ArrowUpRight size={14}/></Link></div></section>
      <aside className="right-column"><section className="glass quick-actions"><div className="section-label">Your next move <Crosshair size={16} className="text-muted-foreground"/></div><p>A little intention. A better session.</p><Link to="/scanner" className="action-tile"><span className="action-icon"><ScanLine size={21}/></span><span><strong>Scan the market</strong><small>Find your next A+ setup</small></span><ChevronRight size={17}/></Link><Link to="/journal" search={{entry:true}} className="action-tile"><span className="action-icon neutral"><Plus size={21}/></span><span><strong>Journal a trade</strong><small>Reflect. Refine. Repeat.</small></span><ChevronRight size={17}/></Link></section><PsychologyCard/></aside>
      </div>
    </div>
    <div className="dashboard-grid">
      <section className="glass recent-card"><div className="row"><div><h2>Recent trades</h2><p className="caption">Every trade tells a story. Learn from yours.</p></div><Link to="/journal" className="text-link">View journal <ArrowRight size={14}/></Link></div><TradeList/></section>
      <section className="glass session-card"><div className="row"><h2>Session focus</h2><span className="tiny-badge">MINDSET</span></div><div className="quote-mark">“</div><blockquote>You don’t need more trades.<br/>You need better decisions.</blockquote><div className="focus-divider"/><div className="focus-rule"><span>01</span> Wait for your A+ setup.</div><div className="focus-rule"><span>02</span> Risk the plan. Not the emotion.</div><div className="focus-rule"><span>03</span> Journal before you move on.</div><div className="focus-bottom"><i/> Process over profits. Always.</div></section>
    </div>
  </VaultShell>;
}

function Stat({label,value,suffix,icon,extra,note,spark}: {label:string;value:string;suffix?:string;icon:React.ReactNode;extra:string;note:string;spark:string}) {return <section className="glass stat-card"><div className="stat-top"><span>{label}</span>{icon}</div><div className="stat-value">{value}<small>{suffix}</small></div><div className="stat-bottom"><div><span className="stat-gain"><ArrowUpRight size={12}/>{extra}</span><small>{note}</small></div><svg viewBox="0 0 100 42" aria-hidden="true"><path d={spark} fill="none" stroke="var(--success)" strokeWidth="1.6"/><path d={`${spark} L96 42 L0 42 Z`} fill="var(--success)" opacity=".05"/></svg></div></section>;}
