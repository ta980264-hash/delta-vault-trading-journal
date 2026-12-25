import { useMemo } from "react";
import { Activity, BarChart3, Crosshair, Target, TrendingDown, TrendingUp } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { Skeleton } from "@/components/skeleton";
import { mistakeTagLabel } from "@/lib/journal-labels";
import {
  computeJournalStats,
  formatRMultiple,
  formatSignedUsd,
  pnlTone,
} from "@/lib/journal-stats";
import type { TradeEntry } from "@/lib/trades";

function toneClass(tone: "profit" | "loss" | "flat"): string {
  if (tone === "profit") return "journal-pnl pnl-profit";
  if (tone === "loss") return "journal-pnl pnl-loss";
  return "journal-pnl pnl-flat";
}

export function JournalStats({ trades }: { trades: TradeEntry[] }) {
  const { t } = useLanguage();
  const stats = useMemo(() => computeJournalStats(trades), [trades]);
  const rTone = stats.avgR === null ? "flat" : pnlTone(stats.avgR);
  const profitFactorTone = stats.profitFactor === null ? "flat" : pnlTone(stats.profitFactor - 1);
  const profitFactorLabel =
    stats.profitFactor === null
      ? "—"
      : Number.isFinite(stats.profitFactor)
        ? stats.profitFactor.toFixed(2)
        : "∞";
  const profitFactorHint =
    stats.profitFactor === null
      ? t("Needs wins and losses", "အနိုင်နှင့် အရှုံး နှစ်မျိုးလိုသည်")
      : !Number.isFinite(stats.profitFactor)
        ? t("No losing trades", "အရှုံး Trade မရှိပါ")
        : `${formatSignedUsd(stats.grossProfit)} / ${formatSignedUsd(-stats.grossLoss)}`;

  return (
    <section className="journal-stats" aria-labelledby="journal-stats-title">
      <div className="journal-stats-head">
        <h2 id="journal-stats-title" className="section-label">
          <Activity size={15} className="text-muted-foreground" />{" "}
          {t("Performance snapshot", "စွမ်းဆောင်ရည် အနှစ်ချုပ်")}
        </h2>
        <span className="journal-stats-scope">
          {t(
            `All-time · ${stats.total} trade${stats.total === 1 ? "" : "s"}`,
            `အားလုံး · Trade ${stats.total} ခု`,
          )}
        </span>
      </div>
      <div className="journal-kpi-grid">
        <article className="journal-kpi">
          <span className="journal-kpi-label">
            <Target size={13} aria-hidden="true" /> {t("Win rate", "အနိုင်နှုန်း")}
          </span>
          <strong className="journal-kpi-value">
            {stats.winRate === null ? "—" : `${Math.round(stats.winRate * 100)}%`}
          </strong>
          <small>
            {stats.wins}W · {stats.losses}L{stats.breakEven ? ` · ${stats.breakEven}BE` : ""}
          </small>
        </article>
        <article className="journal-kpi">
          <span className="journal-kpi-label">
            {stats.netPnl < 0 ? (
              <TrendingDown size={13} aria-hidden="true" />
            ) : (
              <TrendingUp size={13} aria-hidden="true" />
            )}{" "}
            {t("Net P&L", "အသားတင် P&L")}
          </span>
          <strong className={`journal-kpi-value ${toneClass(pnlTone(stats.netPnl))}`}>
            {stats.total ? formatSignedUsd(stats.netPnl) : "—"}
          </strong>
          <small>{t("All logged trades", "မှတ်တမ်းတင်ထားသော Trade အားလုံး")}</small>
        </article>
        <article className="journal-kpi">
          <span className="journal-kpi-label">
            <Crosshair size={13} aria-hidden="true" /> {t("Average R", "ပျမ်းမျှ R")}
          </span>
          <strong className={`journal-kpi-value ${toneClass(rTone)}`}>
            {stats.avgR === null ? "—" : formatRMultiple(stats.avgR)}
          </strong>
          <small>
            {stats.rSample
              ? t(
                  `${stats.rSample} entries with R logged`,
                  `R မှတ်ထားသော မှတ်တမ်း ${stats.rSample} ခု`,
                )
              : t("Add R multiple to track", "R multiple ထည့်ပြီး တွက်ချက်ပါ")}
          </small>
        </article>
        <article className="journal-kpi">
          <span className="journal-kpi-label">
            <BarChart3 size={13} aria-hidden="true" /> {t("Profit factor", "Profit factor")}
          </span>
          <strong className={`journal-kpi-value ${toneClass(profitFactorTone)}`}>
            {profitFactorLabel}
          </strong>
          <small>{profitFactorHint}</small>
        </article>
      </div>
    </section>
  );
}

export function JournalStatsSkeleton() {
  const { t } = useLanguage();
  return (
    <section
      className="journal-stats journal-stats-skeleton"
      aria-busy="true"
      aria-label={t("Loading performance snapshot", "စွမ်းဆောင်ရည် အနှစ်ချုပ် ရယူနေသည်")}
    >
      <div className="journal-stats-head">
        <Skeleton className="h-3.5 w-44" />
        <Skeleton className="h-2.5 w-24" />
      </div>
      <div className="journal-kpi-grid">
        {Array.from({ length: 4 }, (_, index) => (
          <article key={index} className="journal-kpi journal-kpi-skeleton">
            <Skeleton className="h-2.5 w-20" />
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-2.5 w-28 max-w-full" />
          </article>
        ))}
      </div>
    </section>
  );
}

export function JournalBreakdown({ trades }: { trades: TradeEntry[] }) {
  const { t } = useLanguage();
  const stats = useMemo(() => computeJournalStats(trades), [trades]);
  const maxMistakeLoss = stats.mistakeCosts[0]?.lost ?? 0;
  const planRate = stats.planAdherence.rate;

  return (
    <section className="glass journal-breakdown" aria-labelledby="journal-breakdown-title">
      <div className="row">
        <h2 id="journal-breakdown-title" className="section-label">
          <BarChart3 size={15} className="text-muted-foreground" />{" "}
          {t("Performance breakdown", "စွမ်းဆောင်ရည် ခွဲခြမ်းစိတ်ဖြာမှု")}
        </h2>
        <span className="journal-stats-scope">{t("All-time", "အားလုံး")}</span>
      </div>

      <div className="journal-session-grid">
        <div className="journal-session">
          <span className="journal-kpi-label">{t("Best session", "အကောင်းဆုံး Session")}</span>
          {stats.bestSession ? (
            <>
              <strong>{stats.bestSession.session}</strong>
              <span
                className={`journal-session-pnl ${toneClass(pnlTone(stats.bestSession.netPnl))}`}
              >
                {formatSignedUsd(stats.bestSession.netPnl)}
              </span>
              <small>
                {t(
                  `${stats.bestSession.trades} trade${stats.bestSession.trades === 1 ? "" : "s"}`,
                  `Trade ${stats.bestSession.trades} ခု`,
                )}
              </small>
            </>
          ) : (
            <small className="journal-session-empty">
              {t("Tag a session to compare.", "နှိုင်းယှဉ်ရန် Session သတ်မှတ်ပါ။")}
            </small>
          )}
        </div>
        <div className="journal-session">
          <span className="journal-kpi-label">{t("Worst session", "အဆိုးဆုံး Session")}</span>
          {stats.worstSession ? (
            <>
              <strong>{stats.worstSession.session}</strong>
              <span
                className={`journal-session-pnl ${toneClass(pnlTone(stats.worstSession.netPnl))}`}
              >
                {formatSignedUsd(stats.worstSession.netPnl)}
              </span>
              <small>
                {t(
                  `${stats.worstSession.trades} trade${stats.worstSession.trades === 1 ? "" : "s"}`,
                  `Trade ${stats.worstSession.trades} ခု`,
                )}
              </small>
            </>
          ) : (
            <small className="journal-session-empty">
              {t("Add another session to compare.", "နှိုင်းယှဉ်ရန် အခြား Session တစ်ခု ထည့်ပါ။")}
            </small>
          )}
        </div>
      </div>

      <div className="journal-mistakes">
        <h3>{t("Money lost per mistake", "အမှားတစ်ခုလျှင် ဆုံးရှုံးငွေ")}</h3>
        {stats.mistakeCosts.length ? (
          <ul className="journal-mistake-list">
            {stats.mistakeCosts.map((entry) => (
              <li key={entry.tag} className="journal-mistake-item">
                <div className="journal-mistake-row">
                  <span className="journal-mistake-label">
                    {mistakeTagLabel(entry.tag, t)}
                    <small>
                      {t(
                        `${entry.trades} losing trade${entry.trades === 1 ? "" : "s"}`,
                        `အရှုံး Trade ${entry.trades} ခု`,
                      )}
                    </small>
                  </span>
                  <span className="journal-mistake-amount pnl-loss">
                    {formatSignedUsd(-entry.lost)}
                  </span>
                </div>
                <div className="journal-mistake-bar" aria-hidden="true">
                  <i style={{ width: `${Math.max(8, (entry.lost / maxMistakeLoss) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="journal-breakdown-empty">
            {t(
              "No losing trades tagged with mistakes yet. Tags turn losses into lessons.",
              "အမှားအမှတ်အသားတပ်ထားသော အရှုံး Trade မရှိသေးပါ။ Tag များက အရှုံးကို သင်ခန်းစာဖြစ်စေသည်။",
            )}
          </p>
        )}
      </div>

      {planRate !== null && (
        <div className="journal-plan-rate">
          <div className="journal-mistake-row">
            <span className="journal-mistake-label">
              {t("Followed the plan", "Plan လိုက်နာမှု")}
              <small>
                {t(
                  `${stats.planAdherence.followed} of ${stats.planAdherence.tracked} tagged entries`,
                  `မှတ်တမ်း ${stats.planAdherence.tracked} ခုအနက် ${stats.planAdherence.followed} ခု`,
                )}
              </small>
            </span>
            <span className="journal-plan-percent">{Math.round(planRate * 100)}%</span>
          </div>
          <div className="journal-plan-bar" aria-hidden="true">
            <i style={{ width: `${Math.round(planRate * 100)}%` }} />
          </div>
        </div>
      )}
    </section>
  );
}
