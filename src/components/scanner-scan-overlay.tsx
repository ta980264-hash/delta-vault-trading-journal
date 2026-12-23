import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, RotateCw, SkipForward } from "lucide-react";
import type {
  MarketCandle,
  MonteCarloPanel,
  ScannerScanResponse,
  ScannerTimeframe,
} from "@/lib/scanner-analysis";
import { useLanguage } from "@/lib/i18n";

type OverlayStage = "boot" | "candles" | "panels" | "final";

const PANEL_COUNT = 7;
const PANEL_STEPS = [
  "Kalman filter trend",
  "Monte Carlo paths",
  "Volatility · ATR / GARCH(1,1)",
  "Z-score deviation",
  "Market regime",
  "Volume profile · POC / VAH / VAL",
  "News gate check",
];

const priceFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const fmt = (value: number) => priceFormat.format(value);

type PanelEntry = {
  key: string;
  title: string;
  value: string;
  detail: string;
  sparkline?: MonteCarloPanel["paths"] | undefined;
};

export function ScannerScanOverlay({
  data,
  error,
  timeframe,
  onClose,
  onRetry,
}: {
  data: ScannerScanResponse | null;
  error: Error | null;
  timeframe: ScannerTimeframe;
  onClose: (skipped: boolean) => void;
  onRetry?: () => void;
}) {
  const { t, isBurmese } = useLanguage();
  const reduceMotion = useReducedMotion();
  const [stage, setStage] = useState<OverlayStage>("boot");
  const [reveal, setReveal] = useState(0);
  const [litPanels, setLitPanels] = useState(0);
  const closedRef = useRef(false);
  const skipRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const close = useCallback((skipped: boolean) => {
    if (closedRef.current) return;
    closedRef.current = true;
    onCloseRef.current(skipped);
  }, []);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    skipRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [close]);

  useEffect(() => {
    if (error) return;
    if (stage === "boot") {
      const timer = window.setTimeout(() => setStage("candles"), 950);
      return () => window.clearTimeout(timer);
    }
    if (stage === "candles") {
      if (!data) return;
      let frame = 0;
      const startedAt = performance.now();
      const duration = 1500;
      const tick = (now: number) => {
        const value = Math.min(1, (now - startedAt) / duration);
        setReveal(value);
        if (value < 1) frame = requestAnimationFrame(tick);
        else setStage("panels");
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }
    if (stage === "panels") {
      if (!data) return;
      if (litPanels >= PANEL_COUNT) {
        setStage("final");
        return;
      }
      const timer = window.setTimeout(
        () => setLitPanels((count) => count + 1),
        litPanels === 0 ? 140 : 400,
      );
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => close(false), 900);
    return () => window.clearTimeout(timer);
  }, [stage, data, error, litPanels, close]);

  const panels = useMemo<PanelEntry[]>(() => {
    const steps = isBurmese
      ? [
          "Kalman filter လမ်းကြောင်း",
          "Monte Carlo လမ်းကြောင်းများ",
          "Volatility · ATR / GARCH(1,1)",
          "Z-score သွေဖည်မှု",
          "Market regime",
          "Volume profile · POC / VAH / VAL",
          "News gate စစ်ဆေးမှု",
        ]
      : [...PANEL_STEPS];
    if (!data || !data.panels)
      return steps.map((title, index) => ({
        key: `pending-${index}`,
        title,
        value: "",
        detail: "",
      }));
    const { kalman, monteCarlo, volatility, zScore, regime, volumeProfile, news } = data.panels;
    const newsEvent = news.event;
    const kalmanLabelMy =
      kalman.trend === "up"
        ? "အထက်သို့ တက်နေသည်"
        : kalman.trend === "down"
          ? "အောက်သို့ ကျနေသည်"
          : "ဘေးတိုက်";
    const regimeLabelMy =
      regime.code === "trend-up"
        ? "အထက်သို့ တက်နေသော လမ်းကြောင်း"
        : regime.code === "trend-down"
          ? "အောက်သို့ ကျနေသော လမ်းကြောင်း"
          : regime.code === "volatile"
            ? "Volatility မြင့်တက်နေချိန်"
            : "Range / mean-reversion";
    const newsLabelMy =
      news.label === "Clear"
        ? "Clear"
        : news.label === "Caution"
          ? "Caution"
          : news.label === "Stale"
            ? "နောက်ကျ / မရနိုင်ပါ"
            : "Blocked";
    return [
      {
        key: "kalman",
        title: isBurmese ? steps[0]! : "KALMAN FILTER TREND",
        value: isBurmese ? kalmanLabelMy : kalman.label,
        detail: `${isBurmese ? "smoothed" : "smoothed"} ${fmt(kalman.smoothed)} · slope ${kalman.slope >= 0 ? "+" : "−"}${Math.abs(kalman.slope).toFixed(2)}/bar`,
      },
      {
        key: "monte-carlo",
        title: isBurmese ? steps[1]! : "MONTE CARLO PATHS",
        value: isBurmese
          ? `အထက်သို့ ${Math.round(monteCarlo.upProbability * 100)}% · ${monteCarlo.horizon} bars`
          : `${Math.round(monteCarlo.upProbability * 100)}% up · ${monteCarlo.horizon} bars`,
        detail: `P5 ${fmt(monteCarlo.p05)} · P95 ${fmt(monteCarlo.p95)}`,
        sparkline: monteCarlo.paths,
      },
      {
        key: "volatility",
        title: isBurmese ? steps[2]! : "VOLATILITY · ATR / GARCH",
        value: `ATR ${volatility.atrPercent.toFixed(2)}%`,
        detail: `GARCH σ ${volatility.garchPercent.toFixed(3)}% · ${isBurmese ? (volatility.state === "elevated" ? "မြင့်မားသည်" : volatility.state === "calm" ? "တည်ငြိမ်သည်" : "ပုံမှန်") : volatility.state}`,
      },
      {
        key: "zscore",
        title: isBurmese ? steps[3]! : "Z-SCORE (20 BAR)",
        value: `${zScore.value >= 0 ? "+" : "−"}${Math.abs(zScore.value).toFixed(2)}`,
        detail: `${isBurmese ? "mean" : zScore.label} ${fmt(zScore.mean)}`,
      },
      {
        key: "regime",
        title: isBurmese ? steps[4]! : "MARKET REGIME",
        value: isBurmese ? regimeLabelMy : regime.label,
        detail: isBurmese
          ? `ATR သည် 50-bar ပျမ်းမျှ၏ ${volatility.atrRatio.toFixed(2)} ဆ`
          : `ATR ${volatility.atrRatio.toFixed(2)}× 50-bar average`,
      },
      {
        key: "volume-profile",
        title: isBurmese ? steps[5]! : "VOLUME PROFILE",
        value: `POC ${fmt(volumeProfile.poc)}`,
        detail: `VAH ${fmt(volumeProfile.vah)} · VAL ${fmt(volumeProfile.val)}`,
      },
      {
        key: "news",
        title: isBurmese ? steps[6]! : "NEWS GATE",
        value: isBurmese ? newsLabelMy : news.label,
        detail: newsEvent
          ? newsEvent.title
          : news.clear
            ? isBurmese
              ? "Gate window အတွင်း high-impact USD သတင်း မရှိပါ"
              : "No high-impact USD catalyst in the window"
            : isBurmese
              ? "News feed မရနိုင်ပါ — gate ပိတ်ထားသည်"
              : "News feed unavailable — gate fails closed",
      },
    ];
  }, [data, isBurmese]);

  const progress = error
    ? 100
    : stage === "boot"
      ? 6
      : stage === "candles"
        ? 12 + reveal * 28
        : stage === "panels"
          ? 40 + (litPanels / PANEL_COUNT) * 52
          : 100;

  const lastCandle = data?.candles.at(-1);
  const panelSteps = isBurmese
    ? [
        "Kalman filter လမ်းကြောင်း",
        "Monte Carlo လမ်းကြောင်းများ",
        "Volatility · ATR / GARCH(1,1)",
        "Z-score သွေဖည်မှု",
        "Market regime",
        "Volume profile · POC / VAH / VAL",
        "News gate စစ်ဆေးမှု",
      ]
    : PANEL_STEPS;
  const stepText = error
    ? t("Scan failed — no signal was issued.", "Scan မအောင်မြင်ပါ — signal မထုတ်ပါ။")
    : stage === "boot"
      ? t("Waking the scanner core", "Scanner core ကို နှိုးနေသည်")
      : stage === "candles"
        ? data && lastCandle
          ? t(
              `Drawing ${timeframe} candles · ${data.spot?.label ?? "Spot (adjusted)"} ${fmt(lastCandle.close)}`,
              `${timeframe} candle များ ရေးဆွဲနေသည် · ${data.spot?.label ?? "Spot (adjusted)"} ${fmt(lastCandle.close)}`,
            )
          : t(
              `Fetching ${timeframe} XAUUSD candles, spot quote and news gate · DELAYED data`,
              `${timeframe} XAUUSD candle၊ spot quote နှင့် news gate ကို ရယူနေသည် · DELAYED data`,
            )
        : stage === "panels"
          ? `${panelSteps[Math.min(litPanels, PANEL_COUNT - 1)]}…`
          : t(
              "Compiling verdict and spot-adjusted levels",
              "Verdict နှင့် level များကို စုစည်းနေသည်",
            );

  const spot = data?.spot;
  const spotLine = spot
    ? spot.adjusted
      ? `${spot.label} ${fmt(spot.spotPrice)} · basis ${fmt(spot.basis)} · ${t("DELAYED data", "DELAYED data")}`
      : `${spot.label} ${fmt(spot.spotPrice)}`
    : t("Waiting for OHLCV data", "OHLCV data ကို စောင့်နေသည်");

  return (
    <motion.div
      className="scan-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t("XAUUSD market scan in progress", "XAUUSD market scan လုပ်ဆောင်နေသည်")}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      <div className="scan-overlay-inner">
        <header className="scan-overlay-head">
          <span className="scan-brand">
            <i className="scan-brand-dot" aria-hidden="true" />
            DELTA VAULT · SCAN CORE
          </span>
          <button ref={skipRef} type="button" className="scan-skip" onClick={() => close(true)}>
            {t("Skip", "ကျော်ရန်")} <SkipForward size={14} />
          </button>
        </header>

        {error ? (
          <div className="scan-error" role="alert">
            <div className="scan-error-icon">
              <AlertTriangle size={26} />
            </div>
            <h2>{t("Scan could not complete", "Scan ကို မပြီးမြောက်နိုင်ပါ")}</h2>
            <p>{error.message}</p>
            <p className="scan-error-note">
              {t(
                "No signal was issued and no levels were shown. Check the live feeds and try again.",
                "Signal မထုတ်ခဲ့ပါ၊ level များလည်း မပြပါ။ Live feed များကို စစ်ဆေးပြီး ထပ်ကြိုးစားပါ။",
              )}
            </p>
            <div className="scan-error-actions">
              {onRetry && (
                <button type="button" className="scan-retry" onClick={onRetry}>
                  <RotateCw size={14} /> {t("Try again", "ထပ်ကြိုးစားရန်")}
                </button>
              )}
              <button type="button" className="scan-close" onClick={() => close(true)}>
                {t("Close", "ပိတ်ရန်")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="scan-top">
              <ScanCore reduceMotion={Boolean(reduceMotion)} />
              <div className="scan-status">
                <span className="scan-timeframe">
                  {timeframe} · XAUUSD ·{" "}
                  {data?.market.delayed
                    ? t("DELAYED data · GC=F → SPOT", "DELAYED data · GC=F → SPOT")
                    : data?.spot?.adjusted
                      ? "GC=F → SPOT"
                      : "LIVE SPOT"}
                </span>
                <p className="scan-step" aria-live="polite">
                  {stepText}
                </p>
                <div className="scan-progress-row">
                  <div
                    className="scan-progress"
                    role="progressbar"
                    aria-label={t("Scan progress", "Scan လုပ်ဆောင်မှု တိုးတက်မှု")}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(progress)}
                  >
                    <motion.i
                      animate={{ width: `${progress}%` }}
                      transition={{ ease: "linear", duration: 0.2 }}
                    />
                  </div>
                  <span className="scan-percent numeric">{Math.round(progress)}%</span>
                </div>
              </div>
            </div>

            <ScanCandleChart
              candles={data?.candles ?? null}
              reveal={data ? reveal : 0}
              timeframe={timeframe}
              spotLine={spotLine}
            />

            <div className="scan-panels">
              {panels.map((panel, index) => {
                const lit = Boolean(data) && index < litPanels;
                return (
                  <motion.div
                    key={panel.key}
                    className={`scan-panel ${lit ? "lit" : ""}`}
                    initial={false}
                    animate={
                      lit ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0.42, y: 4, scale: 0.99 }
                    }
                    transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <span className="scan-panel-title">{panel.title}</span>
                    {lit ? (
                      <>
                        <strong className="scan-panel-value">{panel.value}</strong>
                        <span className="scan-panel-detail">{panel.detail}</span>
                        {panel.sparkline && <MonteCarloSpark paths={panel.sparkline} />}
                      </>
                    ) : (
                      <span className="scan-panel-standby">
                        {t("awaiting data", "data စောင့်နေသည်")}
                      </span>
                    )}
                  </motion.div>
                );
              })}
            </div>

            <footer className="scan-overlay-foot">
              <span>
                {t(
                  "Real OHLCV only · live spot or basis-adjusted feed · no simulated numbers",
                  "Real OHLCV သာ · live spot သို့မဟုတ် basis-adjusted feed · အတုနံပါတ်များ မပါပါ",
                )}
              </span>
            </footer>
          </>
        )}
      </div>
    </motion.div>
  );
}

function ScanCore({ reduceMotion }: { reduceMotion: boolean }) {
  const outerMotion = reduceMotion
    ? {}
    : {
        animate: { rotate: 360 },
        transition: { repeat: Infinity, ease: "linear" as const, duration: 9 },
      };
  const innerMotion = reduceMotion
    ? {}
    : {
        animate: { rotate: -360 },
        transition: { repeat: Infinity, ease: "linear" as const, duration: 5.5 },
      };
  const hexMotion = reduceMotion
    ? {}
    : {
        animate: { scale: [1, 1.07, 1] },
        transition: { repeat: Infinity, duration: 2.2, ease: "easeInOut" as const },
      };
  return (
    <div className="scan-core" aria-hidden="true">
      <motion.svg className="scan-ring scan-ring-outer" viewBox="0 0 120 120" {...outerMotion}>
        <circle cx="60" cy="60" r="56" className="scan-ring-track" />
        <circle cx="60" cy="60" r="56" pathLength={100} className="scan-ring-arc arc-a" />
        <circle cx="60" cy="60" r="56" pathLength={100} className="scan-ring-arc arc-b" />
      </motion.svg>
      <motion.svg className="scan-ring scan-ring-inner" viewBox="0 0 120 120" {...innerMotion}>
        <circle cx="60" cy="60" r="43" pathLength={100} className="scan-ring-arc arc-c" />
      </motion.svg>
      <motion.div className="scan-hex" {...hexMotion}>
        <svg viewBox="0 0 64 64">
          <defs>
            <linearGradient id="scan-hex-fill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="45%" stopColor="#a3a3a3" />
              <stop offset="100%" stopColor="#262626" />
            </linearGradient>
            <filter id="scan-hex-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="2.6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <polygon
            points="32,4 56,18 56,46 32,60 8,46 8,18"
            fill="url(#scan-hex-fill)"
            stroke="#fafafa"
            strokeWidth="1.6"
            filter="url(#scan-hex-glow)"
          />
          <polygon
            points="32,13 48,22 48,42 32,51 16,42 16,22"
            fill="rgba(9, 9, 11, 0.65)"
            stroke="rgba(255, 255, 255, 0.45)"
            strokeWidth="0.8"
          />
          <circle cx="32" cy="32" r="4.6" fill="#ffffff" filter="url(#scan-hex-glow)" />
        </svg>
      </motion.div>
    </div>
  );
}

function ScanCandleChart({
  candles,
  reveal,
  timeframe,
  spotLine,
}: {
  candles: MarketCandle[] | null;
  reveal: number;
  timeframe: ScannerTimeframe;
  spotLine: string;
}) {
  const { t } = useLanguage();
  const width = 340;
  const height = 118;
  const padX = 8;
  const padTop = 7;
  const padBottom = 13;
  const plotWidth = width - padX * 2;
  const plotHeight = height - padTop - padBottom;

  if (!candles?.length) {
    return (
      <div className="scan-chart">
        <div className="scan-chart-head">
          <span>{t(`${timeframe} CANDLES`, `${timeframe} candle များ`)}</span>
          <span>{spotLine}</span>
        </div>
        <div className="scan-chart-empty" role="status">
          <span className="scan-chart-empty-bar" aria-hidden="true" />
          {t(
            "Waiting for completed OHLCV candles…",
            "ပြီးစီးသော OHLCV candle များကို စောင့်နေသည်…",
          )}
        </div>
      </div>
    );
  }

  const high = Math.max(...candles.map((candle) => candle.high));
  const low = Math.min(...candles.map((candle) => candle.low));
  const padding = (high - low) * 0.08 || 1;
  const top = high + padding;
  const bottom = low - padding;
  const xAt = (index: number) => padX + (index + 0.5) * (plotWidth / candles.length);
  const yAt = (price: number) => padTop + ((top - price) / (top - bottom)) * plotHeight;
  const bodyWidth = Math.max(1.4, Math.min(6, (plotWidth / candles.length) * 0.62));
  const visibleCount = Math.max(1, Math.ceil(Math.min(1, reveal) * candles.length));
  const visible = candles.slice(0, visibleCount);
  const last = visible.at(-1)!;

  return (
    <div className="scan-chart">
      <div className="scan-chart-head">
        <span>
          {t(`${timeframe} CANDLES`, `${timeframe} candle များ`)}{" "}
          <em>
            {visibleCount}/{candles.length}
          </em>
        </span>
        <span>{spotLine}</span>
      </div>
      <svg
        className="scan-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t(
          `${timeframe} candlestick chart drawing from real OHLCV data`,
          `${timeframe} candle chart — real OHLCV data မှ ရေးဆွဲထားသည်`,
        )}
      >
        {[0.25, 0.5, 0.75].map((ratio) => (
          <line
            key={ratio}
            x1={padX}
            x2={width - padX}
            y1={padTop + plotHeight * ratio}
            y2={padTop + plotHeight * ratio}
            className="scan-chart-grid"
          />
        ))}
        <line
          x1={padX}
          x2={width - padX}
          y1={yAt(last.close)}
          y2={yAt(last.close)}
          className="scan-chart-last-line"
        />
        {visible.map((candle, index) => {
          const rising = candle.close >= candle.open;
          const bodyTop = yAt(Math.max(candle.open, candle.close));
          const bodyHeight = Math.max(1, Math.abs(yAt(candle.open) - yAt(candle.close)));
          const x = xAt(index);
          return (
            <g key={candle.time} className={rising ? "scan-candle up" : "scan-candle down"}>
              <line x1={x} x2={x} y1={yAt(candle.high)} y2={yAt(candle.low)} />
              <rect
                x={x - bodyWidth / 2}
                y={bodyTop}
                width={bodyWidth}
                height={bodyHeight}
                rx={0.5}
              />
            </g>
          );
        })}
        <circle
          cx={xAt(visible.length - 1)}
          cy={yAt(last.close)}
          r={2.6}
          className="scan-chart-tip"
        />
        <text x={padX} y={height - 4} className="scan-chart-axis">
          {new Date(candles[0]!.time * 1000).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </text>
        <text x={width - padX} y={height - 4} textAnchor="end" className="scan-chart-axis">
          {new Date(candles.at(-1)!.time * 1000).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </text>
      </svg>
    </div>
  );
}

function MonteCarloSpark({ paths }: { paths: number[][] }) {
  const width = 100;
  const height = 26;
  const values = paths.flat();
  if (!values.length) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return (
    <svg
      className="scan-spark"
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      {paths.map((path, pathIndex) => (
        <polyline
          key={pathIndex}
          fill="none"
          vectorEffect="non-scaling-stroke"
          points={path
            .map((value, index) => {
              const x = (index / Math.max(1, path.length - 1)) * width;
              const y = height - ((value - min) / span) * height;
              return `${x.toFixed(2)},${y.toFixed(2)}`;
            })
            .join(" ")}
          opacity={pathIndex < 4 ? 0.85 : 0.35}
        />
      ))}
    </svg>
  );
}
