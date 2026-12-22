import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, RotateCw, SkipForward } from "lucide-react";
import type {
  MarketCandle,
  MonteCarloPanel,
  ScannerScanResponse,
  ScannerTimeframe,
} from "@/lib/scanner-analysis";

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
    if (!data)
      return PANEL_STEPS.map((title, index) => ({
        key: `pending-${index}`,
        title,
        value: "",
        detail: "",
      }));
    const { kalman, monteCarlo, volatility, zScore, regime, volumeProfile, news } = data.panels;
    const newsEvent = news.event;
    return [
      {
        key: "kalman",
        title: "KALMAN FILTER TREND",
        value: kalman.label,
        detail: `smoothed ${fmt(kalman.smoothed)} · slope ${kalman.slope >= 0 ? "+" : "−"}${Math.abs(kalman.slope).toFixed(2)}/bar`,
      },
      {
        key: "monte-carlo",
        title: "MONTE CARLO PATHS",
        value: `${Math.round(monteCarlo.upProbability * 100)}% up · ${monteCarlo.horizon} bars`,
        detail: `P5 ${fmt(monteCarlo.p05)} · P95 ${fmt(monteCarlo.p95)}`,
        sparkline: monteCarlo.paths,
      },
      {
        key: "volatility",
        title: "VOLATILITY · ATR / GARCH",
        value: `ATR ${volatility.atrPercent.toFixed(2)}%`,
        detail: `GARCH σ ${volatility.garchPercent.toFixed(3)}% · ${volatility.state}`,
      },
      {
        key: "zscore",
        title: "Z-SCORE (20 BAR)",
        value: `${zScore.value >= 0 ? "+" : "−"}${Math.abs(zScore.value).toFixed(2)}`,
        detail: `${zScore.label} · mean ${fmt(zScore.mean)}`,
      },
      {
        key: "regime",
        title: "MARKET REGIME",
        value: regime.label,
        detail: `ATR ${volatility.atrRatio.toFixed(2)}× 50-bar average`,
      },
      {
        key: "volume-profile",
        title: "VOLUME PROFILE",
        value: `POC ${fmt(volumeProfile.poc)}`,
        detail: `VAH ${fmt(volumeProfile.vah)} · VAL ${fmt(volumeProfile.val)}`,
      },
      {
        key: "news",
        title: "NEWS GATE",
        value: news.label,
        detail: newsEvent
          ? newsEvent.title
          : news.clear
            ? "No high-impact USD catalyst in the window"
            : "News feed unavailable — gate fails closed",
      },
    ];
  }, [data]);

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
  const stepText = error
    ? "Scan failed — no signal was issued."
    : stage === "boot"
      ? "Waking the scanner core"
      : stage === "candles"
        ? data && lastCandle
          ? `Drawing ${timeframe} candles · Spot (adjusted) ${fmt(lastCandle.close)}`
          : "Fetching live GC=F candles, spot quote and news gate"
        : stage === "panels"
          ? `${PANEL_STEPS[Math.min(litPanels, PANEL_COUNT - 1)]}…`
          : "Compiling verdict and spot-adjusted levels";

  const spotLine = data
    ? `${data.spot.label} ${fmt(data.spot.spotPrice)} · basis ${fmt(data.spot.basis)}`
    : "Waiting for live OHLCV";

  return (
    <motion.div
      className="scan-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="XAUUSD market scan in progress"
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
            Skip <SkipForward size={14} />
          </button>
        </header>

        {error ? (
          <div className="scan-error" role="alert">
            <div className="scan-error-icon">
              <AlertTriangle size={26} />
            </div>
            <h2>Scan could not complete</h2>
            <p>{error.message}</p>
            <p className="scan-error-note">
              No signal was issued and no levels were shown. Check the live feeds and try again.
            </p>
            <div className="scan-error-actions">
              {onRetry && (
                <button type="button" className="scan-retry" onClick={onRetry}>
                  <RotateCw size={14} /> Try again
                </button>
              )}
              <button type="button" className="scan-close" onClick={() => close(true)}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="scan-top">
              <ScanCore reduceMotion={Boolean(reduceMotion)} />
              <div className="scan-status">
                <span className="scan-timeframe">{timeframe} · XAUUSD · GC=F → SPOT</span>
                <p className="scan-step" aria-live="polite">
                  {stepText}
                </p>
                <div className="scan-progress-row">
                  <div
                    className="scan-progress"
                    role="progressbar"
                    aria-label="Scan progress"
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
                      <span className="scan-panel-standby">awaiting data</span>
                    )}
                  </motion.div>
                );
              })}
            </div>

            <footer className="scan-overlay-foot">
              <span>Real OHLCV only · GC=F basis-adjusted to spot · no simulated numbers</span>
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
          <span>{timeframe} CANDLES</span>
          <span>{spotLine}</span>
        </div>
        <div className="scan-chart-empty" role="status">
          <span className="scan-chart-empty-bar" aria-hidden="true" />
          Waiting for completed OHLCV candles…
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
          {timeframe} CANDLES{" "}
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
        aria-label={`${timeframe} spot-adjusted candlestick chart drawing from real OHLCV data`}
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
