import { motion } from "framer-motion";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  BookmarkPlus,
  CalendarClock,
  Check,
  CircleAlert,
  Gauge,
  Layers,
  LoaderCircle,
  ScanLine,
  ShieldCheck,
  TrendingUp,
  Waves,
  X,
} from "lucide-react";
import type {
  AnalysisSection,
  MarketCandle,
  ScannerScanResponse,
  WaitPlans,
} from "@/lib/scanner-analysis";

const priceFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const money = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value) ? priceFormat.format(value) : "—";
const dateTime = (value: string) =>
  new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const SECTION_ICONS: Record<AnalysisSection["key"], typeof TrendingUp> = {
  trend: TrendingUp,
  keyLevels: Layers,
  liquidity: Waves,
  volume: BarChart3,
  volatility: Gauge,
  news: CalendarClock,
};

export function ScannerResultCard({
  result,
  onSave,
  isSaving,
  isSaved,
}: {
  result: ScannerScanResponse;
  onSave: () => void;
  isSaving: boolean;
  isSaved: boolean;
}) {
  const verdictClass = result.verdict.toLowerCase();
  const sections: AnalysisSection[] = result.analysisSections ?? [
    { key: "trend", title: "Trend", text: result.reasoning.condition },
    { key: "keyLevels", title: "Key levels", text: result.reasoning.zone },
    { key: "liquidity", title: "Liquidity", text: result.reasoning.trigger },
    { key: "news", title: "News", text: result.reasoning.macro },
  ];
  const failedDataGates = [
    !result.checks.sessionOpen ? "session" : null,
    !result.checks.dataFresh ? "OHLCV freshness" : null,
    !result.checks.newsClear ? "USD news" : null,
  ].filter((gate): gate is string => Boolean(gate));
  const failedGates = [
    ...(!result.checks.riskRewardValid ? ["R:R"] : []),
    ...(failedDataGates.length ? ["data"] : []),
  ];
  if (result.verdict === "WAIT" && failedGates.length === 0) failedGates.push("CZT checklist");
  const checks = [
    ["Session open", result.checks.sessionOpen],
    ["Fresh candle", result.checks.dataFresh],
    ["ATR regime", result.checks.volatilityValid],
    ["Level reaction", result.checks.trigger],
    ["Volume aligned", result.checks.volumeAligned],
    ["OHLCV Approx. / Non-L2 CVD", result.checks.cvdAligned],
    ["Risk / reward ≥ 1:3", result.checks.riskRewardValid],
    ["USD news gate", result.checks.newsClear],
  ] as const;
  const ringCircumference = 2 * Math.PI * 27;
  const ringOffset = ringCircumference * (1 - Math.max(0, Math.min(100, result.confidence)) / 100);
  const spot = result.spot;
  const timeframe = result.context.requestedTimeframe;

  return (
    <section className={`scanner-result-v2 ${verdictClass}`} aria-live="polite">
      <header className="result-head">
        <div>
          <span className="scanner-kicker">
            <ScanLine size={13} />{" "}
            {result.mode === "automated"
              ? "SCAN RESULT · AUTOMATED CZT"
              : "SCAN RESULT · SCREENSHOT CZT + NEWS"}
          </span>
          <p className="result-meta">
            Evaluated {dateTime(result.checkedAt)} · Candle {dateTime(result.market.candleAt)} ·
            News {result.news.stale ? "stale" : "checked"}
          </p>
        </div>
        <span className="result-spot-chip">
          <i aria-hidden="true" /> Spot (adjusted)
        </span>
      </header>

      <div className="result-hero">
        <motion.div
          className={`verdict-badge ${verdictClass}`}
          initial={{ scale: 0.82, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 240, damping: 17 }}
        >
          {result.verdict === "BUY" ? (
            <ArrowUpRight size={30} />
          ) : result.verdict === "SELL" ? (
            <ArrowDownRight size={30} />
          ) : (
            <CircleAlert size={27} />
          )}
          <span>{result.verdict}</span>
        </motion.div>

        <div className="verdict-side">
          <div className="score-block">
            <span className="pulse-label">CHECKLIST SCORE</span>
            <div className="score-ring-row">
              <svg className="score-ring" viewBox="0 0 64 64" aria-hidden="true">
                <circle cx="32" cy="32" r="27" className="score-ring-track" />
                <motion.circle
                  cx="32"
                  cy="32"
                  r="27"
                  className="score-ring-fill"
                  strokeDasharray={ringCircumference}
                  initial={{ strokeDashoffset: ringCircumference }}
                  animate={{ strokeDashoffset: ringOffset }}
                  transition={{ duration: 0.9, ease: "easeOut" }}
                />
              </svg>
              <strong className="numeric">{result.confidence}%</strong>
            </div>
            <small>Confluence checklist, not a win-probability estimate.</small>
          </div>
          <div className="verdict-copy">
            <p>{result.reason}</p>
            {result.verdict === "WAIT" && (
              <p className="scanner-decision-note" role="status">
                <strong>
                  Rejected by {failedGates.join(" + ")} gate{failedGates.length > 1 ? "s" : ""}.
                </strong>
                {failedDataGates.length > 0 &&
                  ` Failed data checks: ${failedDataGates.join(", ")}.`}
              </p>
            )}
            {result.blockingReasons.length > 1 && (
              <ul className="scanner-blocking-reasons">
                {result.blockingReasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <div className="result-chart-block">
        <div className="result-chart-head">
          <span>
            XAUUSD · {timeframe} · {spot?.label ?? "Spot (adjusted)"}
          </span>
          {spot && (
            <span className="result-basis">
              GC=F {money(spot.futuresClose)} · basis {spot.basis < 0 ? "−" : "+"}
              {money(Math.abs(spot.basis))} · spot {money(spot.spotPrice)}
            </span>
          )}
        </div>
        <ResultZoneChart
          candles={result.candles ?? []}
          verdict={result.verdict}
          levels={result.levels}
          levelsAt={{
            poc: result.market.poc,
            vah: result.market.vah,
            val: result.market.val,
          }}
          timeframe={timeframe}
        />
        <div className="result-chart-legend">
          {result.verdict !== "WAIT" && (
            <>
              <span>
                <i className="legend-profit" aria-hidden="true" /> Profit zone (entry → TP)
              </span>
              <span>
                <i className="legend-risk" aria-hidden="true" /> Risk zone (entry → SL)
              </span>
            </>
          )}
          {result.verdict === "WAIT" && (
            <>
              <span>
                <i className="legend-vah" aria-hidden="true" /> VAH
              </span>
              <span>
                <i className="legend-poc" aria-hidden="true" /> POC
              </span>
              <span>
                <i className="legend-val" aria-hidden="true" /> VAL
              </span>
            </>
          )}
          <span>
            <i className="legend-entry" aria-hidden="true" /> Entry
          </span>
        </div>
      </div>

      <div className="result-levels">
        <Level label="Entry" value={result.levels.entry} />
        <Level label="Stop loss" value={result.levels.stopLoss} tag="SL" tagTone="risk" />
        <Level label="Breakeven (+1R)" value={result.execution.breakevenAt} />
        <Level label="Take profit" value={result.levels.takeProfit} tag="TP" tagTone="profit" />
        <Level
          label="R : R"
          value={result.levels.riskReward}
          prefix={result.levels.riskReward === null ? "" : "1:"}
          digits={2}
        />
      </div>
      {result.verdict === "WAIT" && (
        <p className="result-wait-note">
          No active trade levels: the CZT checklist has not issued a setup. The exact candle-close
          triggers for both directions are listed below.
        </p>
      )}
      <p className="scanner-trailing-rule">{result.execution.trailRule}</p>

      <div className="result-analysis-grid">
        {sections.map((section) => {
          const Icon = SECTION_ICONS[section.key] ?? Layers;
          return (
            <article key={section.key} className="result-analysis-item">
              <span className="result-analysis-title">
                <Icon size={13} /> {section.title}
              </span>
              <p>{section.text}</p>
            </article>
          );
        })}
      </div>

      <div className="result-mentor">
        <span className="scanner-section-label">
          <ShieldCheck size={13} /> AI MENTOR · မြန်မာ
        </span>
        <p lang="my" className="mentor-burmese">
          {result.mentorBurmese ?? result.mentorNote}
        </p>
      </div>

      {result.verdict === "WAIT" && result.waitPlans && (
        <WaitPlansBlock waitPlans={result.waitPlans} />
      )}

      <div className="scanner-check-grid">
        {checks.map(([label, passed]) => (
          <span key={label} className={passed ? "passed" : "failed"}>
            {passed ? <Check size={12} /> : <X size={12} />}
            {label}
          </span>
        ))}
      </div>

      {result.news.event && (
        <div className={`scanner-news-warning ${result.checks.newsCaution ? "caution" : ""}`}>
          <CalendarClock size={14} />
          <span>
            {result.news.event.title}
            <small>
              {dateTime(result.news.event.timestamp)} · high impact USD{" "}
              {result.checks.newsCaution ? "window" : "release"}
            </small>
          </span>
        </div>
      )}

      <button
        type="button"
        className="primary-button scanner-save-action"
        onClick={onSave}
        disabled={isSaving || isSaved}
      >
        {isSaved ? (
          <Check size={14} />
        ) : isSaving ? (
          <LoaderCircle size={14} className="spin" />
        ) : (
          <BookmarkPlus size={14} />
        )}
        {isSaved ? "Saved to Journal" : isSaving ? "Saving…" : "Save to Journal"}
      </button>
    </section>
  );
}

function Level({
  label,
  tag,
  tagTone = "profit",
  value,
  suffix = "",
  prefix = "",
  digits = 2,
}: {
  label: string;
  tag?: string | undefined;
  tagTone?: "profit" | "risk";
  value: number | null;
  suffix?: string;
  prefix?: string;
  digits?: number;
}) {
  const formatted =
    value === null
      ? "—"
      : value.toLocaleString("en-US", {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        });
  return (
    <div>
      <span className="level-label">
        {tag && <b className={`level-tag ${tagTone}`}>{tag}</b>}
        <span>{label}</span>
      </span>
      <strong className="numeric">{value === null ? "—" : `${prefix}${formatted}${suffix}`}</strong>
    </div>
  );
}

function ResultZoneChart({
  candles,
  verdict,
  levels,
  levelsAt,
  timeframe,
}: {
  candles: MarketCandle[];
  verdict: "BUY" | "SELL" | "WAIT";
  levels: { entry: number | null; stopLoss: number | null; takeProfit: number | null };
  levelsAt: { poc: number; vah: number; val: number };
  timeframe: string;
}) {
  if (!candles.length) {
    return (
      <div className="result-chart-empty">
        Spot-adjusted candle snapshot unavailable for this saved result.
      </div>
    );
  }
  const width = 440;
  const height = 244;
  const padLeft = 8;
  const padRight = 94;
  const padTop = 14;
  const padBottom = 20;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const actionable =
    verdict !== "WAIT" &&
    levels.entry !== null &&
    levels.stopLoss !== null &&
    levels.takeProfit !== null;
  const referencePrices = actionable
    ? [levels.entry!, levels.stopLoss!, levels.takeProfit!]
    : [
        levelsAt.poc,
        levelsAt.vah,
        levelsAt.val,
        ...(levels.entry === null ? [] : [levels.entry]),
        ...(levels.stopLoss === null ? [] : [levels.stopLoss]),
        ...(levels.takeProfit === null ? [] : [levels.takeProfit]),
      ];
  const rawHigh = Math.max(...candles.map((candle) => candle.high), ...referencePrices);
  const rawLow = Math.min(...candles.map((candle) => candle.low), ...referencePrices);
  const padding = (rawHigh - rawLow) * 0.06 || 1;
  const top = rawHigh + padding;
  const bottom = rawLow - padding;
  const xAt = (index: number) => padLeft + (index + 0.5) * (plotWidth / candles.length);
  const yAt = (price: number) => padTop + ((top - price) / (top - bottom)) * plotHeight;
  const bodyWidth = Math.max(1.6, Math.min(9, (plotWidth / candles.length) * 0.62));
  const ticks = Array.from({ length: 5 }, (_, index) => bottom + ((top - bottom) * index) / 4);
  const entryY = levels.entry === null ? null : yAt(levels.entry);
  const stopY = levels.stopLoss === null ? null : yAt(levels.stopLoss);
  const targetY = levels.takeProfit === null ? null : yAt(levels.takeProfit);
  const formatAxis = (time: number) =>
    new Date(time * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  const rawTags = actionable
    ? [
        { label: "TP", value: levels.takeProfit!, y: targetY!, className: "tp" },
        { label: "ENTRY", value: levels.entry!, y: entryY!, className: "entry" },
        { label: "SL", value: levels.stopLoss!, y: stopY!, className: "sl" },
      ]
    : [
        { label: "VAH", value: levelsAt.vah, y: yAt(levelsAt.vah), className: "vah" },
        { label: "POC", value: levelsAt.poc, y: yAt(levelsAt.poc), className: "poc" },
        { label: "VAL", value: levelsAt.val, y: yAt(levelsAt.val), className: "val" },
      ];
  const tagGap = 36;
  const bandTop = 16;
  const bandBottom = height - 16;
  const sortedTags = [...rawTags].sort((left, right) => left.y - right.y);
  let cursor = bandTop;
  const levelTags = sortedTags.map((tag) => {
    const drawY = Math.max(bandTop, Math.min(tag.y, bandBottom), cursor);
    cursor = drawY + tagGap;
    return { ...tag, drawY };
  });
  const overflow = (levelTags.at(-1)?.drawY ?? bandBottom) - bandBottom;
  if (overflow > 0) {
    for (let index = levelTags.length - 1; index >= 0; index -= 1) {
      const limit =
        index === levelTags.length - 1 ? bandBottom : levelTags[index + 1]!.drawY - tagGap;
      levelTags[index]!.drawY = Math.min(levelTags[index]!.drawY, limit);
    }
  }
  const visibleTicks = ticks.filter(
    (price) => !levelTags.some((tag) => Math.abs(yAt(price) - tag.drawY) < 19),
  );

  return (
    <svg
      className="result-zone-chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={
        actionable
          ? `Spot-adjusted XAUUSD ${timeframe} chart with ${verdict} entry, stop-loss and take-profit zones`
          : `Spot-adjusted XAUUSD ${timeframe} chart with volume profile levels; verdict is WAIT`
      }
    >
      <defs>
        <linearGradient id="zone-profit-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.05" />
        </linearGradient>
        <linearGradient id="zone-risk-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3f3f46" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#3f3f46" stopOpacity="0.34" />
        </linearGradient>
      </defs>

      {ticks.map((price) => (
        <g key={price}>
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={yAt(price)}
            y2={yAt(price)}
            className="rz-grid"
          />
          {visibleTicks.includes(price) && (
            <text x={width - padRight + 6} y={yAt(price) + 3} className="rz-axis-label">
              {money(price)}
            </text>
          )}
        </g>
      ))}

      {actionable && entryY !== null && stopY !== null && targetY !== null && (
        <>
          <motion.rect
            x={padLeft}
            width={plotWidth}
            y={Math.min(entryY, targetY)}
            height={Math.max(2, Math.abs(targetY - entryY))}
            fill="url(#zone-profit-fill)"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
          <motion.rect
            x={padLeft}
            width={plotWidth}
            y={Math.min(entryY, stopY)}
            height={Math.max(2, Math.abs(stopY - entryY))}
            fill="url(#zone-risk-fill)"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, ease: "easeOut", delay: 0.1 }}
          />
        </>
      )}

      {candles.map((candle, index) => {
        const rising = candle.close >= candle.open;
        const x = xAt(index);
        const bodyTop = yAt(Math.max(candle.open, candle.close));
        const bodyHeight = Math.max(1.2, Math.abs(yAt(candle.open) - yAt(candle.close)));
        return (
          <g key={candle.time} className={rising ? "rz-candle up" : "rz-candle down"}>
            <line x1={x} x2={x} y1={yAt(candle.high)} y2={yAt(candle.low)} />
            <rect
              x={x - bodyWidth / 2}
              y={bodyTop}
              width={bodyWidth}
              height={bodyHeight}
              rx={0.6}
            />
          </g>
        );
      })}

      {levelTags.map((tag) => (
        <g key={tag.label} className={`rz-level ${tag.className}`}>
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={tag.y}
            y2={tag.y}
            strokeDasharray={tag.className === "entry" ? undefined : "5 4"}
          />
          {Math.abs(tag.drawY - tag.y) > 2 && (
            <line
              x1={width - padRight}
              x2={width - padRight + 2}
              y1={tag.y}
              y2={tag.drawY}
              className="rz-tag-leader"
            />
          )}
          <rect
            x={width - padRight + 2}
            y={tag.drawY - 14}
            width={88}
            height={28}
            rx={3.5}
            className="rz-level-tag-bg"
          />
          <text x={width - padRight + 8} y={tag.drawY - 3} className="rz-level-tag-label">
            {tag.label}
          </text>
          <text x={width - padRight + 8} y={tag.drawY + 9.5} className="rz-level-tag">
            {money(tag.value)}
          </text>
        </g>
      ))}

      <text x={padLeft} y={height - 6} className="rz-time-label">
        {formatAxis(candles[0]!.time)}
      </text>
      <text x={width - padRight} y={height - 6} textAnchor="end" className="rz-time-label">
        {formatAxis(candles.at(-1)!.time)}
      </text>
    </svg>
  );
}

function WaitPlansBlock({ waitPlans }: { waitPlans: WaitPlans }) {
  return (
    <div className="wait-plans">
      <div className="wait-plans-head">
        <span className="scanner-section-label">
          <ScanLine size={13} /> WAIT · EXACT CANDLE-CLOSE TRIGGERS
        </span>
        <p>
          You need one completed candle close that satisfies a condition below. The engine re-checks
          every gate on the next scan; these levels do not place an order.
        </p>
      </div>
      <div className="wait-plan-grid">
        {[waitPlans.buy, waitPlans.sell].map((plan) => (
          <article key={plan.direction} className={`wait-plan ${plan.direction.toLowerCase()}`}>
            <header>
              <span className={`wait-dir ${plan.direction.toLowerCase()}`}>
                {plan.direction === "BUY" ? (
                  <ArrowUpRight size={15} />
                ) : (
                  <ArrowDownRight size={15} />
                )}
                {plan.direction} SETUP
              </span>
              <small>Spot (adjusted)</small>
            </header>
            <div className="wait-scenarios">
              <div>
                <span className="wait-scenario-label">Breakout close</span>
                <strong className="numeric">
                  {plan.direction === "BUY" ? ">" : "<"} {money(plan.breakout.level)}
                </strong>
                <small>
                  Entry {money(plan.breakout.entry)} · SL {money(plan.breakout.stopLoss)} · TP{" "}
                  {money(plan.breakout.takeProfit)} · 1:{plan.breakout.riskReward}
                </small>
              </div>
              <div>
                <span className="wait-scenario-label">Sweep &amp; reclaim</span>
                <strong className="numeric">
                  {plan.direction === "BUY" ? "reclaim" : "reject"} {money(plan.reclaim.level)}
                </strong>
                <small>
                  Entry {money(plan.reclaim.entry)} · SL {money(plan.reclaim.stopLoss)} · TP{" "}
                  {money(plan.reclaim.takeProfit)} · 1:{plan.reclaim.riskReward}
                </small>
              </div>
            </div>
            <ul className="wait-conditions">
              {plan.conditions.map((condition) => (
                <li key={condition}>{condition}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}
