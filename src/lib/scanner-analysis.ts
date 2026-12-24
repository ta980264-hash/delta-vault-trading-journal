export type MarketCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type NewsEvent = {
  title: string;
  impact: "High" | "Medium";
  timestamp: string;
  kind: "headline" | "calendar";
};

export type ScannerPlan = {
  entry: number;
  stopLoss: number;
  takeProfit: number;
};

export type ScannerTimeframe = "1M" | "3M" | "5M" | "15M" | "1H" | "4H" | "1D";
export type EngineTimeframe = "1m" | "3m" | "5m" | "15m" | "1h" | "4h" | "1d";

export const SCANNER_TIMEFRAMES: readonly ScannerTimeframe[] = [
  "1M",
  "3M",
  "5M",
  "15M",
  "1H",
  "4H",
  "1D",
];

// Automated scans stay disabled on 1M, 3M and 5M (chart-only without a live feed).
export const SCANNER_SCAN_TIMEFRAMES: readonly ScannerTimeframe[] = ["15M", "1H", "4H", "1D"];

// Screenshot scan is available on every chart timeframe, including 1M, 3M and 5M.
export const SCANNER_SCREENSHOT_TIMEFRAMES: readonly ScannerTimeframe[] = SCANNER_TIMEFRAMES;

export function isScannerScanTimeframe(value: unknown): value is ScannerTimeframe {
  return (
    typeof value === "string" && (SCANNER_SCAN_TIMEFRAMES as readonly string[]).includes(value)
  );
}

export function isScreenshotTimeframe(value: unknown): value is ScannerTimeframe {
  return (
    typeof value === "string" &&
    (SCANNER_SCREENSHOT_TIMEFRAMES as readonly string[]).includes(value)
  );
}

export const timeframeSeconds: Record<ScannerTimeframe, number> = {
  "1M": 60,
  "3M": 180,
  "5M": 300,
  "15M": 900,
  "1H": 3600,
  "4H": 14_400,
  "1D": 86_400,
};

export const intervalSeconds: Record<EngineTimeframe, number> = {
  "1m": 60,
  "3m": 180,
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "4h": 14_400,
  "1d": 86_400,
};

export const frameCode: Record<ScannerTimeframe, EngineTimeframe> = {
  "1M": "1m",
  "3M": "3m",
  "5M": "5m",
  "15M": "15m",
  "1H": "1h",
  "4H": "4h",
  "1D": "1d",
};

export function isScannerTimeframe(value: unknown): value is ScannerTimeframe {
  return typeof value === "string" && (SCANNER_TIMEFRAMES as readonly string[]).includes(value);
}

export type NewsGateWindow = {
  blockBeforeMs: number;
  cautionMs: number;
  monitorMs: number;
};

const minute = 60_000;
const hour = 60 * minute;

// The news gate scales with the selected timeframe: a 1M scan only cares about releases
// around the next few minutes, while a 1D scan keeps a full session clear.
export const newsGateWindows: Record<ScannerTimeframe, NewsGateWindow> = {
  "1M": { blockBeforeMs: 5 * minute, cautionMs: 10 * minute, monitorMs: 30 * minute },
  "3M": { blockBeforeMs: 10 * minute, cautionMs: 20 * minute, monitorMs: hour },
  "5M": { blockBeforeMs: 10 * minute, cautionMs: 20 * minute, monitorMs: hour },
  "15M": { blockBeforeMs: 15 * minute, cautionMs: 30 * minute, monitorMs: hour },
  "1H": { blockBeforeMs: 30 * minute, cautionMs: hour, monitorMs: 3 * hour },
  "4H": { blockBeforeMs: hour, cautionMs: 2 * hour, monitorMs: 8 * hour },
  "1D": { blockBeforeMs: 2 * hour, cautionMs: 4 * hour, monitorMs: 24 * hour },
};

export function newsGateWindow(timeframe: ScannerTimeframe): NewsGateWindow {
  return newsGateWindows[timeframe];
}

export function freshnessLimitSeconds(timeframe: ScannerTimeframe): number {
  const interval = timeframeSeconds[timeframe];
  // The latest completed daily candle can legitimately be Friday's until Tuesday's close.
  if (timeframe === "1D") return interval * 4 + 3600;
  return Math.max(interval * 2 + 30, 150);
}

export type ScannerAnalysis = {
  verdict: "BUY" | "SELL" | "WAIT";
  confidence: number;
  reason: string;
  blockingReasons: string[];
  mentorNote: string;
  checkedAt: string;
  reasoning: { condition: string; zone: string; trigger: string; macro: string };
  execution: { breakevenAt: number | null; trailRule: string };
  context: {
    requestedTimeframe: ScannerTimeframe;
    requestedSession: string | null;
    activeSession: string;
    cvdBias: "bullish" | "bearish" | "neutral" | null;
  };
  market: {
    price: number;
    source: string;
    candleAt: string;
    timeframe: EngineTimeframe;
    atr: number;
    atrPercent: number;
    poc: number;
    vah: number;
    val: number;
    lvn: number | null;
    swingHigh: number;
    swingLow: number;
    cvdProxy: number;
    volumeDeltaProxy: number;
    stale: boolean;
    delayed: boolean;
  };
  checks: {
    sessionOpen: boolean;
    dataFresh: boolean;
    volatilityValid: boolean;
    trigger: boolean;
    sweep: boolean;
    volumeAligned: boolean;
    cvdAligned: boolean;
    riskRewardValid: boolean;
    newsClear: boolean;
    newsCaution: boolean;
  };
  levels: {
    entry: number | null;
    stopLoss: number | null;
    takeProfit: number | null;
    riskReward: number | null;
  };
  news: { fetchedAt: string; stale: boolean; event: NewsEvent | null };
};

const round = (value: number, digits = 2) => Number(value.toFixed(digits));

function averageTrueRange(candles: MarketCandle[], period = 14): number {
  const recent = candles.slice(-(period + 1));
  const ranges = recent.slice(1).map((candle, index) => {
    const previousClose = recent[index]?.close ?? candle.close;
    return Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - previousClose),
      Math.abs(candle.low - previousClose),
    );
  });
  return ranges.length ? ranges.reduce((sum, range) => sum + range, 0) / ranges.length : 0;
}

function volumeProfile(candles: MarketCandle[], bins = 32) {
  const low = Math.min(...candles.map((candle) => candle.low));
  const high = Math.max(...candles.map((candle) => candle.high));
  const step = (high - low) / bins || 1;
  const volume = Array.from({ length: bins }, () => 0);
  for (const candle of candles) {
    const typical = (candle.high + candle.low + candle.close) / 3;
    const index = Math.max(0, Math.min(bins - 1, Math.floor((typical - low) / step)));
    volume[index] = (volume[index] ?? 0) + Math.max(0, candle.volume);
  }
  const total = volume.reduce((sum, value) => sum + value, 0);
  const pocIndex = volume.indexOf(Math.max(...volume));
  let left = pocIndex;
  let right = pocIndex;
  let covered = volume[pocIndex] ?? 0;
  while (total > 0 && covered / total < 0.7 && (left > 0 || right < bins - 1)) {
    const below = left > 0 ? (volume[left - 1] ?? 0) : -1;
    const above = right < bins - 1 ? (volume[right + 1] ?? 0) : -1;
    if (above >= below && right < bins - 1) {
      right += 1;
      covered += volume[right] ?? 0;
    } else if (left > 0) {
      left -= 1;
      covered += volume[left] ?? 0;
    }
  }
  const lvnCandidates = volume
    .map((value, index) => ({ value, index }))
    .filter(
      ({ value, index }) => value > 0 && index !== pocIndex && (index < left || index > right),
    )
    .sort((a, b) => a.value - b.value);
  return {
    poc: low + (pocIndex + 0.5) * step,
    val: low + left * step,
    vah: low + (right + 1) * step,
    lvn: lvnCandidates.length ? low + ((lvnCandidates[0]?.index ?? 0) + 0.5) * step : null,
  };
}

function candleDelta(candle: MarketCandle): number {
  const range = candle.high - candle.low;
  if (range <= 0) return 0;
  return Math.max(0, candle.volume) * ((2 * candle.close - candle.high - candle.low) / range);
}

function buildNewsGuard(
  events: NewsEvent[],
  fetchedAt: string,
  stale: boolean,
  now: Date,
  timeframe: ScannerTimeframe,
) {
  const window = newsGateWindow(timeframe);
  const relevant = events
    .filter((event) => {
      if (event.impact !== "High") return false;
      return /cpi|inflation|non.?farm|payroll|fomc|federal reserve|interest rate|powell|pce|unemployment/i.test(
        event.title,
      );
    })
    .map((event) => ({ ...event, time: Date.parse(event.timestamp) }))
    .filter(
      ({ time }) =>
        Number.isFinite(time) &&
        time >= now.getTime() - window.blockBeforeMs &&
        time <= now.getTime() + window.monitorMs,
    )
    .sort((a, b) => a.time - b.time);
  const next = relevant.find(({ time }) => time > now.getTime()) ?? null;
  const recent = relevant.find(({ time }) => time <= now.getTime()) ?? null;
  const caution = Boolean(next && next.time - now.getTime() <= window.cautionMs);
  const event = caution ? next : (recent ?? next);
  const blocking = Boolean(recent || caution);
  const age = now.getTime() - Date.parse(fetchedAt);
  return {
    event: event
      ? { title: event.title, impact: event.impact, timestamp: event.timestamp, kind: event.kind }
      : null,
    caution,
    blocking,
    stale: stale || !Number.isFinite(age) || age < -60_000 || age > 10 * 60_000,
  };
}

export function analyzeCzt(input: {
  candles: MarketCandle[];
  events: NewsEvent[];
  newsFetchedAt: string;
  newsStale?: boolean;
  now?: Date;
  sessionOpen: boolean;
  activeSession: string;
  timeframe: ScannerTimeframe;
  requestedSession?: string;
  plan?: ScannerPlan;
  cvdBias?: "bullish" | "bearish" | "neutral";
  basisOffset?: number;
  marketSource?: string;
  delayed?: boolean;
}): ScannerAnalysis {
  const now = input.now ?? new Date();
  const basisOffset = Number.isFinite(input.basisOffset) ? (input.basisOffset as number) : 0;
  // A constant basis shifts price levels but not ranges, ratios or any rule gate.
  const spot = (value: number, digits = 2) => round(value - basisOffset, digits);
  const candles = input.candles.filter((candle) =>
    [candle.time, candle.open, candle.high, candle.low, candle.close, candle.volume].every(
      Number.isFinite,
    ),
  );
  if (candles.length < 24) throw new Error("At least 24 valid market candles are required.");
  const last = candles.at(-1)!;
  const engineTimeframe = frameCode[input.timeframe];
  const currentTime = Math.floor(now.getTime() / 1000);
  const candleAge = currentTime - last.time;
  // Delayed 15M+ feeds are valid scanner input; freshness is enforced by candle age instead.
  const dataFresh = candleAge >= -120 && candleAge <= freshnessLimitSeconds(input.timeframe);
  const atr = averageTrueRange(candles);
  const atrPercent = last.close > 0 ? (atr / last.close) * 100 : 0;
  const volatilityValid = atrPercent >= 0.015 && atrPercent <= 1.25;
  const profile = volumeProfile(candles.slice(-48));
  const prior = candles.slice(-25, -5);
  const swingHigh = Math.max(...prior.map((candle) => candle.high));
  const swingLow = Math.min(...prior.map((candle) => candle.low));
  const lastRange = Math.max(last.high - last.low, 0.01);
  const body = Math.abs(last.close - last.open);
  const lowerWick = Math.min(last.open, last.close) - last.low;
  const upperWick = last.high - Math.max(last.open, last.close);
  const closeLocation = (last.close - last.low) / lastRange;
  const sweepDown = last.low < swingLow && last.close > swingLow;
  const sweepUp = last.high > swingHigh && last.close < swingHigh;
  const bullishRejection =
    last.close > last.open &&
    lowerWick >= Math.max(body * 1.1, atr * 0.12) &&
    closeLocation >= 0.62;
  const bearishRejection =
    last.close < last.open &&
    upperWick >= Math.max(body * 1.1, atr * 0.12) &&
    closeLocation <= 0.38;
  const touchedSupport = [profile.val, profile.lvn, swingLow].some(
    (level) => level !== null && Math.abs(last.low - level) <= atr * 0.22,
  );
  const touchedResistance = [profile.vah, profile.lvn, swingHigh].some(
    (level) => level !== null && Math.abs(last.high - level) <= atr * 0.22,
  );
  const volumeDeltaProxy = candleDelta(last);
  const bullishBreakout =
    last.close > swingHigh && last.open <= swingHigh && body >= atr * 0.5 && volumeDeltaProxy > 0;
  const bearishBreakout =
    last.close < swingLow && last.open >= swingLow && body >= atr * 0.5 && volumeDeltaProxy < 0;
  const bullishTrigger = (bullishRejection && (sweepDown || touchedSupport)) || bullishBreakout;
  const bearishTrigger = (bearishRejection && (sweepUp || touchedResistance)) || bearishBreakout;
  const cvdProxy = candles.slice(-20).reduce((sum, candle) => sum + candleDelta(candle), 0);
  const volumeAligned = bullishTrigger
    ? volumeDeltaProxy > 0
    : bearishTrigger
      ? volumeDeltaProxy < 0
      : false;
  const news = buildNewsGuard(
    input.events,
    input.newsFetchedAt,
    Boolean(input.newsStale),
    now,
    input.timeframe,
  );
  const candidate =
    bullishTrigger && volumeAligned ? "BUY" : bearishTrigger && volumeAligned ? "SELL" : "WAIT";
  let entry: number | null = null;
  let stopLoss: number | null = null;
  let takeProfit: number | null = null;
  let riskReward: number | null = null;
  let riskRewardValid = false;
  let planDirection: "BUY" | "SELL" | null = null;

  if (input.plan) {
    ({ entry, stopLoss, takeProfit } = input.plan);
    if (stopLoss < entry && takeProfit > entry) planDirection = "BUY";
    if (stopLoss > entry && takeProfit < entry) planDirection = "SELL";
  } else if (candidate !== "WAIT") {
    entry = last.close;
    const risk = Math.max(
      atr * 1.15,
      candidate === "BUY"
        ? entry - Math.min(swingLow, last.low) + atr * 0.15
        : Math.max(swingHigh, last.high) - entry + atr * 0.15,
    );
    stopLoss = candidate === "BUY" ? entry - risk : entry + risk;
    takeProfit = candidate === "BUY" ? entry + risk * 3 : entry - risk * 3;
    planDirection = candidate;
  }
  if (entry !== null && stopLoss !== null && takeProfit !== null && planDirection) {
    const risk = Math.abs(entry - stopLoss);
    const reward = Math.abs(takeProfit - entry);
    riskReward = risk > 0 ? reward / risk : null;
    riskRewardValid = Number.isFinite(riskReward) && riskReward! >= 3;
  }
  const planMatchesTrigger = !input.plan || planDirection === candidate;
  const cvdDirection = planDirection ?? candidate;
  const cvdAligned =
    !input.cvdBias || input.cvdBias === "neutral" || cvdDirection === input.cvdBias.toUpperCase();
  const gates = [
    input.sessionOpen,
    dataFresh,
    volatilityValid,
    candidate !== "WAIT",
    volumeAligned,
    cvdAligned,
    riskRewardValid,
    !news.blocking,
    !news.stale,
    planMatchesTrigger,
  ];
  let confidence = Math.round((gates.filter(Boolean).length / gates.length) * 100);
  if (news.caution) confidence = Math.min(confidence, 35);
  if (!input.sessionOpen || !dataFresh || news.stale || news.blocking)
    confidence = Math.min(confidence, 25);
  const actionable =
    candidate !== "WAIT" &&
    input.sessionOpen &&
    dataFresh &&
    volatilityValid &&
    riskRewardValid &&
    cvdAligned &&
    planMatchesTrigger &&
    !news.blocking &&
    !news.stale;
  const verdict = actionable ? candidate : "WAIT";
  const blockingReasons: string[] = [];
  if (!input.sessionOpen) {
    blockingReasons.push(
      input.requestedSession && input.requestedSession !== input.activeSession
        ? `Selected session ${input.requestedSession} does not match the current UTC session (${input.activeSession}).`
        : "The gold market is closed or outside the configured liquid sessions.",
    );
  }
  if (!dataFresh)
    blockingReasons.push(
      `The latest ${input.timeframe} candle is outside the freshness window; no new setup is issued.`,
    );
  if (news.stale)
    blockingReasons.push(
      "The live USD news/calendar feed is stale or unavailable; the news gate fails closed.",
    );
  if (news.blocking) {
    blockingReasons.push(
      `High-impact USD event gate: ${news.event?.title ?? "recent event"} at ${news.event ? new Date(news.event.timestamp).toLocaleString("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }) : "now"}. Wait for the release window to pass.`,
    );
  }
  if (!volatilityValid)
    blockingReasons.push("Current ATR is outside the scanner’s operating range; stand aside.");
  if (candidate === "WAIT")
    blockingReasons.push(
      "No confirmed rejection or breakout at a mapped liquidity/value-area level with aligned bar-volume pressure.",
    );
  if (input.plan && planDirection && !planMatchesTrigger) {
    blockingReasons.push(
      `The entered ${planDirection} levels do not match the live ${candidate} structure; no directional signal is issued.`,
    );
  }
  if (!cvdAligned)
    blockingReasons.push(
      `Selected OHLCV Approx. / Non-L2 CVD bias (${input.cvdBias}) conflicts with the ${cvdDirection} setup direction.`,
    );
  if (!riskRewardValid)
    blockingReasons.push(
      "The planned stop/target geometry is invalid or below the hard minimum 1:3 reward-to-risk requirement.",
    );
  const reason =
    blockingReasons[0] ??
    `${candidate} setup passed the ${input.timeframe} CZT, volume-proxy, news and minimum 1:3 risk gates.`;
  const mentorNote =
    verdict === "WAIT"
      ? "Protect capital first: wait for a fresh close, a clear level reaction, and a defined invalidation. Do not force a trade into a headline window."
      : `Keep risk fixed at the planned stop. The target is ${riskReward?.toFixed(2) ?? "—"}R; move to breakeven only after +1R, then trail structure after +2R. This is a rules-based checklist, not a prediction.`;
  const conditionReason = !input.sessionOpen
    ? `Condition failed: ${input.activeSession} is not an active liquid session${input.requestedSession && input.requestedSession !== input.activeSession ? `; the screenshot selected ${input.requestedSession}` : ""}.`
    : !dataFresh
      ? `Condition failed: the latest ${input.timeframe} candle is outside the freshness window.`
      : !volatilityValid
        ? `Condition failed: ATR is ${round(atrPercent, 3)}% of price, outside the configured range.`
        : `Condition passed: ${input.activeSession} is active; ATR is ${round(atrPercent, 3)}% and the ${input.timeframe} candle is fresh${input.delayed ? " (DELAYED data, not real-time)" : ""}.`;
  const zoneReason = `FRVP approximation: POC ${spot(profile.poc)}, VAH ${spot(profile.vah)}, VAL ${spot(profile.val)}, LVN ${profile.lvn === null ? "not resolved" : spot(profile.lvn)}. Prior liquidity: high ${spot(swingHigh)}, low ${spot(swingLow)}${sweepDown ? "; sell-side sweep reclaimed" : sweepUp ? "; buy-side sweep rejected" : "; no confirmed sweep"}.`;
  const triggerReason = bullishBreakout
    ? `Bullish close broke prior swing high ${spot(swingHigh)} with positive OHLCV volume pressure.`
    : bearishBreakout
      ? `Bearish close broke prior swing low ${spot(swingLow)} with negative OHLCV volume pressure.`
      : bullishRejection && (sweepDown || touchedSupport)
        ? `Bullish rejection closed at ${Math.round(closeLocation * 100)}% of its range; OHLCV volume pressure ${volumeAligned ? "aligned" : "did not align"}.`
        : bearishRejection && (sweepUp || touchedResistance)
          ? `Bearish rejection closed at ${Math.round((1 - closeLocation) * 100)}% of its range; OHLCV volume pressure ${volumeAligned ? "aligned" : "did not align"}.`
          : "Trigger failed: no confirmed bar-close rejection or breakout with aligned OHLCV volume pressure.";
  const macroReason = news.stale
    ? "News gate unavailable or stale; directional signals are blocked."
    : news.event
      ? `${news.event.impact}-impact USD catalyst: ${news.event.title} at ${new Date(news.event.timestamp).toLocaleString("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", timeZoneName: "short" })}${news.blocking ? "; signal blocked" : news.caution ? "; caution window active" : "; monitored"}.`
      : `No imminent tracked high-impact USD event inside the ${input.timeframe} news gate window.`;
  const breakevenAt =
    planDirection && entry !== null && stopLoss !== null
      ? entry + (planDirection === "BUY" ? 1 : -1) * Math.abs(entry - stopLoss)
      : null;
  const activeSession = input.activeSession;

  return {
    verdict,
    confidence,
    reason,
    blockingReasons,
    mentorNote,
    checkedAt: now.toISOString(),
    reasoning: {
      condition: conditionReason,
      zone: zoneReason,
      trigger: triggerReason,
      macro: macroReason,
    },
    execution: {
      breakevenAt: breakevenAt === null ? null : spot(breakevenAt, 4),
      trailRule:
        "At +1R, move SL to breakeven; at +2R, trail behind the last confirmed structure only after a candle close.",
    },
    context: {
      requestedTimeframe: input.timeframe,
      requestedSession: input.requestedSession ?? null,
      activeSession,
      cvdBias: input.cvdBias ?? null,
    },
    market: {
      price: spot(last.close, 2),
      source:
        input.marketSource ??
        (basisOffset !== 0
          ? "Yahoo Finance GC=F · converted to XAUUSD spot with the live futures–spot basis (Spot adjusted)"
          : "Yahoo Finance GC=F · continuous COMEX Gold Futures proxy, not spot"),
      candleAt: new Date(last.time * 1000).toISOString(),
      timeframe: engineTimeframe,
      atr: round(atr, 2),
      atrPercent: round(atrPercent, 3),
      poc: spot(profile.poc, 2),
      vah: spot(profile.vah, 2),
      val: spot(profile.val, 2),
      lvn: profile.lvn === null ? null : spot(profile.lvn, 2),
      swingHigh: spot(swingHigh, 2),
      swingLow: spot(swingLow, 2),
      cvdProxy: round(cvdProxy, 0),
      volumeDeltaProxy: round(volumeDeltaProxy, 0),
      stale: !dataFresh,
      delayed: Boolean(input.delayed) || !dataFresh,
    },
    checks: {
      sessionOpen: input.sessionOpen,
      dataFresh,
      volatilityValid,
      trigger: candidate !== "WAIT",
      sweep: candidate === "BUY" ? sweepDown : candidate === "SELL" ? sweepUp : false,
      volumeAligned,
      cvdAligned,
      riskRewardValid,
      newsClear: !news.blocking && !news.stale,
      newsCaution: news.caution,
    },
    levels: {
      entry: entry === null ? null : spot(entry, 4),
      stopLoss: stopLoss === null ? null : spot(stopLoss, 4),
      takeProfit: takeProfit === null ? null : spot(takeProfit, 4),
      riskReward: riskReward === null ? null : round(riskReward, 3),
    },
    news: { fetchedAt: input.newsFetchedAt, stale: news.stale, event: news.event },
  };
}

/* ---------- Spot basis ---------- */

export type SpotMeta = {
  adjusted: boolean;
  label: "Spot (adjusted)" | "Spot (live)";
  basis: number;
  futuresClose: number;
  spotPrice: number;
  spotUpdatedAt: string;
};

/** basis = futures close − spot price read at the same moment. */
export function computeBasis(futuresClose: number, spotPrice: number): number {
  return round(futuresClose - spotPrice, 4);
}

export function candlesToSpot(candles: MarketCandle[], basis: number): MarketCandle[] {
  if (!Number.isFinite(basis) || basis === 0) return candles.map((candle) => ({ ...candle }));
  return candles.map((candle) => ({
    time: candle.time,
    open: round(candle.open - basis, 3),
    high: round(candle.high - basis, 3),
    low: round(candle.low - basis, 3),
    close: round(candle.close - basis, 3),
    volume: candle.volume,
  }));
}

/* ---------- Scan insight panels (all derived from real OHLCV) ---------- */

export type KalmanPanel = {
  trend: "up" | "down" | "flat";
  label: string;
  smoothed: number;
  slope: number;
  lastClose: number;
};

export type MonteCarloPanel = {
  horizon: number;
  sampleCount: number;
  paths: number[][];
  p05: number;
  p50: number;
  p95: number;
  upProbability: number;
  startPrice: number;
  stepVolatilityPercent: number;
};

export type VolatilityPanel = {
  atr: number;
  atrPercent: number;
  atrRatio: number;
  garchPercent: number;
  garchAlpha: number;
  garchBeta: number;
  state: "calm" | "normal" | "elevated";
};

export type ZScorePanel = {
  value: number;
  mean: number;
  stdDev: number;
  lookback: number;
  state: "oversold" | "below" | "neutral" | "above" | "overbought";
  label: string;
};

export type RegimePanel = {
  code: "trend-up" | "trend-down" | "range" | "volatile";
  label: string;
  detail: string;
};

export type VolumeProfilePanel = {
  poc: number;
  vah: number;
  val: number;
  lvn: number | null;
  bins: number;
};

export type NewsPanel = {
  clear: boolean;
  caution: boolean;
  stale: boolean;
  event: NewsEvent | null;
  label: string;
};

export type ScannerPanels = {
  kalman: KalmanPanel;
  monteCarlo: MonteCarloPanel;
  volatility: VolatilityPanel;
  zScore: ZScorePanel;
  regime: RegimePanel;
  volumeProfile: VolumeProfilePanel;
  news: NewsPanel;
};

export type SetupScenario = {
  level: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  riskReward: number;
};

export type WaitSetup = {
  direction: "BUY" | "SELL";
  breakout: SetupScenario;
  reclaim: SetupScenario;
  conditions: string[];
  conditionsMy?: string[];
};

export type WaitPlans = { buy: WaitSetup; sell: WaitSetup };

export type AnalysisSection = {
  key: "trend" | "keyLevels" | "liquidity" | "plan" | "volume" | "volatility" | "news";
  title: string;
  text: string;
  titleMy?: string;
  textMy?: string;
};

export type ScannerInsights = {
  panels: ScannerPanels;
  waitPlans: WaitPlans;
  analysisSections: AnalysisSection[];
  mentorBurmese: string;
};

export type ScannerScanResponse = ScannerAnalysis &
  Partial<ScannerInsights> & {
    mode: "automated" | "screenshot";
    attemptId?: string;
    spot?: SpotMeta;
    candles: MarketCandle[];
  };

const priceFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const integerFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const fmtPrice = (value: number) => priceFormat.format(value);
const fmtSigned = (value: number, digits = 2) =>
  `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}`;

function logReturns(closes: number[]): number[] {
  const returns: number[] = [];
  for (let index = 1; index < closes.length; index += 1) {
    const previous = closes[index - 1]!;
    const current = closes[index]!;
    if (previous > 0 && current > 0) returns.push(Math.log(current / previous));
  }
  return returns.filter(Number.isFinite);
}

function seedFromCandles(candles: MarketCandle[]): number {
  let hash = 2166136261;
  for (const candle of candles.slice(-40)) {
    const token = `${candle.time}:${candle.close.toFixed(3)}:${candle.volume.toFixed(0)}`;
    for (let index = 0; index < token.length; index += 1) {
      hash ^= token.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
  }
  return hash >>> 0;
}

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number) {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

function kalmanTrend(closes: number[], atr: number): KalmanPanel {
  const measurementNoise = Math.max((atr * 0.55) ** 2, 1e-6);
  const processNoise = Math.max((atr * 0.08) ** 2, 1e-8);
  let estimate = closes[0]!;
  let covariance = measurementNoise;
  const smoothed: number[] = [estimate];
  for (let index = 1; index < closes.length; index += 1) {
    covariance += processNoise;
    const gain = covariance / (covariance + measurementNoise);
    estimate += gain * (closes[index]! - estimate);
    covariance *= 1 - gain;
    smoothed.push(estimate);
  }
  const lookback = Math.min(5, smoothed.length - 1);
  const smoothedNow = smoothed.at(-1)!;
  const smoothedBack = smoothed[Math.max(0, smoothed.length - 1 - lookback)]!;
  const slope = lookback > 0 ? (smoothedNow - smoothedBack) / lookback : 0;
  const threshold = atr * 0.04;
  const trend = slope > threshold ? "up" : slope < -threshold ? "down" : "flat";
  return {
    trend,
    label: trend === "up" ? "Uptrend" : trend === "down" ? "Downtrend" : "Sideways",
    smoothed: round(smoothedNow, 2),
    slope: round(slope, 3),
    lastClose: round(closes.at(-1)!, 2),
  };
}

function monteCarloProjection(closes: number[], seed: number): MonteCarloPanel {
  const returns = logReturns(closes.slice(-60));
  const count = Math.max(1, returns.length);
  const mean = returns.reduce((sum, value) => sum + value, 0) / count;
  const variance =
    returns.length > 1
      ? returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1)
      : 0;
  const sigma = Math.sqrt(Math.max(variance, 0));
  const horizon = 24;
  const simulationCount = 400;
  const sampleCount = 12;
  const start = closes.at(-1)!;
  const rand = mulberry32(seed);
  const terminals: number[] = [];
  const paths: number[][] = [];
  for (let simulation = 0; simulation < simulationCount; simulation += 1) {
    let price = start;
    const path = [round(price, 2)];
    for (let step = 1; step <= horizon; step += 1) {
      price *= Math.exp(mean + sigma * gaussian(rand));
      if (simulation < sampleCount) path.push(round(price, 2));
    }
    terminals.push(price);
    if (simulation < sampleCount) paths.push(path);
  }
  const sorted = [...terminals].sort((left, right) => left - right);
  const quantile = (q: number) => {
    const position = (sorted.length - 1) * q;
    const lower = Math.floor(position);
    const upper = Math.ceil(position);
    const weight = position - lower;
    return sorted[lower]! * (1 - weight) + sorted[upper]! * weight;
  };
  return {
    horizon,
    sampleCount,
    paths,
    p05: round(quantile(0.05), 2),
    p50: round(quantile(0.5), 2),
    p95: round(quantile(0.95), 2),
    upProbability: round(terminals.filter((value) => value > start).length / terminals.length, 3),
    startPrice: round(start, 2),
    stepVolatilityPercent: round(sigma * 100, 3),
  };
}

function garchFit(returns: number[]) {
  const usable = returns.slice(-200);
  if (usable.length < 24) {
    return { alpha: 0, beta: 0, nextSigmaPercent: 0 };
  }
  const mean = usable.reduce((sum, value) => sum + value, 0) / usable.length;
  const variance = usable.reduce((sum, value) => sum + (value - mean) ** 2, 0) / usable.length;
  if (!(variance > 0)) return { alpha: 0, beta: 0, nextSigmaPercent: 0 };
  const alphas = [0.03, 0.05, 0.08, 0.12, 0.18];
  const betas = [0.7, 0.8, 0.86, 0.9];
  let best = {
    alpha: 0,
    beta: 0,
    nextSigmaPercent: Math.sqrt(variance) * 100,
    logLikelihood: -Infinity,
  };
  for (const alpha of alphas) {
    for (const beta of betas) {
      if (alpha + beta >= 0.99) continue;
      const omega = variance * (1 - alpha - beta);
      let conditionalVariance = variance;
      let logLikelihood = 0;
      for (let index = 1; index < usable.length; index += 1) {
        conditionalVariance = omega + alpha * usable[index - 1]! ** 2 + beta * conditionalVariance;
        if (!(conditionalVariance > 0)) {
          logLikelihood = -Infinity;
          break;
        }
        const value = usable[index]!;
        logLikelihood +=
          -0.5 * (Math.log(2 * Math.PI * conditionalVariance) + value ** 2 / conditionalVariance);
      }
      if (!Number.isFinite(logLikelihood)) continue;
      if (logLikelihood > best.logLikelihood) {
        const lastReturn = usable.at(-1)!;
        const nextVariance = omega + alpha * lastReturn ** 2 + beta * conditionalVariance;
        best = {
          alpha,
          beta,
          nextSigmaPercent: Math.sqrt(Math.max(nextVariance, 0)) * 100,
          logLikelihood,
        };
      }
    }
  }
  return { alpha: best.alpha, beta: best.beta, nextSigmaPercent: best.nextSigmaPercent };
}

export function buildScannerInsights(input: {
  candles: MarketCandle[];
  analysis: ScannerAnalysis;
  timeframe: ScannerTimeframe;
}): ScannerInsights {
  const { analysis, timeframe } = input;
  const candles = input.candles;
  if (candles.length < 24) throw new Error("At least 24 valid market candles are required.");
  const closes = candles.map((candle) => candle.close);
  const last = candles.at(-1)!;
  const atr = averageTrueRange(candles);
  const atrPercent = last.close > 0 ? (atr / last.close) * 100 : 0;
  const profile = volumeProfile(candles.slice(-48));
  const prior = candles.slice(-25, -5);
  const swingHigh = Math.max(...prior.map((candle) => candle.high));
  const swingLow = Math.min(...prior.map((candle) => candle.low));

  const kalman = kalmanTrend(closes, atr);
  const monteCarlo = monteCarloProjection(closes, seedFromCandles(candles));

  const recent = candles.slice(-51);
  let trueRangeSum = 0;
  let trueRangeCount = 0;
  for (let index = 1; index < recent.length; index += 1) {
    const bar = recent[index]!;
    const previousClose = recent[index - 1]!.close;
    trueRangeSum += Math.max(
      bar.high - bar.low,
      Math.abs(bar.high - previousClose),
      Math.abs(bar.low - previousClose),
    );
    trueRangeCount += 1;
  }
  const averageTrueRange50 = trueRangeCount ? trueRangeSum / trueRangeCount : atr;
  const atrRatio = atr > 0 && averageTrueRange50 > 0 ? atr / averageTrueRange50 : 1;
  const garch = garchFit(logReturns(closes));
  const volatilityState: VolatilityPanel["state"] =
    atrRatio >= 1.5 ? "elevated" : atrRatio <= 0.75 ? "calm" : "normal";

  const lookback = 20;
  const windowCloses = closes.slice(-lookback);
  const mean = windowCloses.reduce((sum, value) => sum + value, 0) / windowCloses.length;
  const stdDev = Math.sqrt(
    windowCloses.reduce((sum, value) => sum + (value - mean) ** 2, 0) / windowCloses.length,
  );
  const zValue = stdDev > 0 ? (last.close - mean) / stdDev : 0;
  const zState: ZScorePanel["state"] =
    zValue <= -2
      ? "oversold"
      : zValue <= -1
        ? "below"
        : zValue < 1
          ? "neutral"
          : zValue < 2
            ? "above"
            : "overbought";
  const zLabel =
    zState === "oversold"
      ? "oversold stretch"
      : zState === "below"
        ? "below mean"
        : zState === "neutral"
          ? "near mean"
          : zState === "above"
            ? "above mean"
            : "overbought stretch";

  const aboveMean = last.close >= mean;
  let regime: RegimePanel;
  if (atrRatio >= 1.5) {
    regime = {
      code: "volatile",
      label: "Volatility expansion",
      detail: `ATR ${fmtPrice(atr)} is ${atrRatio.toFixed(2)}× its 50-bar average.`,
    };
  } else if (kalman.trend === "up" && aboveMean) {
    regime = {
      code: "trend-up",
      label: "Trending up",
      detail: `Kalman slope ${fmtSigned(kalman.slope)}/bar with price above the 20-bar mean ${fmtPrice(mean)}.`,
    };
  } else if (kalman.trend === "down" && !aboveMean) {
    regime = {
      code: "trend-down",
      label: "Trending down",
      detail: `Kalman slope ${fmtSigned(kalman.slope)}/bar with price below the 20-bar mean ${fmtPrice(mean)}.`,
    };
  } else {
    regime = {
      code: "range",
      label: "Range / mean-reversion",
      detail: `Kalman slope ${fmtSigned(kalman.slope)}/bar; price ${aboveMean ? "above" : "below"} the 20-bar mean ${fmtPrice(mean)} without clean trend expansion.`,
    };
  }

  const volumeProfilePanel: VolumeProfilePanel = {
    poc: round(profile.poc, 2),
    vah: round(profile.vah, 2),
    val: round(profile.val, 2),
    lvn: profile.lvn === null ? null : round(profile.lvn, 2),
    bins: 32,
  };

  const newsLabel = analysis.news.stale
    ? "Stale"
    : analysis.checks.newsCaution
      ? "Caution"
      : analysis.checks.newsClear
        ? "Clear"
        : "Blocked";
  const newsPanel: NewsPanel = {
    clear: analysis.checks.newsClear,
    caution: analysis.checks.newsCaution,
    stale: analysis.news.stale,
    event: analysis.news.event,
    label: newsLabel,
  };

  const panels: ScannerPanels = {
    kalman,
    monteCarlo,
    volatility: {
      atr: round(atr, 2),
      atrPercent: round(atrPercent, 3),
      atrRatio: round(atrRatio, 2),
      garchPercent: round(garch.nextSigmaPercent, 3),
      garchAlpha: garch.alpha,
      garchBeta: garch.beta,
      state: volatilityState,
    },
    zScore: {
      value: round(zValue, 2),
      mean: round(mean, 2),
      stdDev: round(stdDev, 2),
      lookback,
      state: zState,
      label: zLabel,
    },
    regime,
    volumeProfile: volumeProfilePanel,
    news: newsPanel,
  };

  // WAIT guidance: exact structural levels and candle-close conditions for BOTH directions.
  const buyBreakoutLevel = swingHigh;
  const buyReclaimLevel = Math.min(profile.val, swingLow);
  const buySweepLow = Math.min(swingLow, last.low);
  const buyReclaimStop = Math.min(buySweepLow - atr * 0.15, buyReclaimLevel - atr * 1.15);
  const buyBreakoutScenario = (() => {
    const entry = round(buyBreakoutLevel, 2);
    const stopLoss = round(
      buyBreakoutLevel - Math.max(atr * 1.15, buyBreakoutLevel - buySweepLow + atr * 0.15),
      2,
    );
    const takeProfit = round(entry + (entry - stopLoss) * 3, 2);
    return buildScenario(entry, stopLoss, takeProfit);
  })();
  const buyReclaimScenario = (() => {
    const entry = round(buyReclaimLevel, 2);
    const stopLoss = round(buyReclaimStop, 2);
    const takeProfit = round(entry + (entry - stopLoss) * 3, 2);
    return buildScenario(entry, stopLoss, takeProfit);
  })();
  const sellBreakoutLevel = swingLow;
  const sellReclaimLevel = Math.max(profile.vah, swingHigh);
  const sellSweepHigh = Math.max(swingHigh, last.high);
  const sellReclaimStop = Math.max(sellSweepHigh + atr * 0.15, sellReclaimLevel + atr * 1.15);
  const sellBreakoutScenario = (() => {
    const entry = round(sellBreakoutLevel, 2);
    const stopLoss = round(
      sellBreakoutLevel + Math.max(atr * 1.15, sellSweepHigh - sellBreakoutLevel + atr * 0.15),
      2,
    );
    const takeProfit = round(entry - (stopLoss - entry) * 3, 2);
    return buildScenario(entry, stopLoss, takeProfit);
  })();
  const sellReclaimScenario = (() => {
    const entry = round(sellReclaimLevel, 2);
    const stopLoss = round(sellReclaimStop, 2);
    const takeProfit = round(entry - (stopLoss - entry) * 3, 2);
    return buildScenario(entry, stopLoss, takeProfit);
  })();

  const buyConditions = [
    `A completed ${timeframe} candle closes above ${fmtPrice(buyBreakoutLevel)} (prior swing high): breakout entry ${fmtPrice(buyBreakoutScenario.entry)}, SL ${fmtPrice(buyBreakoutScenario.stopLoss)}, TP ${fmtPrice(buyBreakoutScenario.takeProfit)} (1:${buyBreakoutScenario.riskReward}).`,
    `OR a ${timeframe} candle sweeps below ${fmtPrice(buyReclaimLevel)} and closes back above it: reclaim entry ${fmtPrice(buyReclaimScenario.entry)}, SL ${fmtPrice(buyReclaimScenario.stopLoss)}, TP ${fmtPrice(buyReclaimScenario.takeProfit)} (1:${buyReclaimScenario.riskReward}).`,
    "Volume-delta pressure on the trigger candle is positive (OHLCV approximation, non-L2).",
    "ATR(14) stays between 0.015% and 1.25% of price and the USD news gate is clear.",
  ];
  const sellConditions = [
    `A completed ${timeframe} candle closes below ${fmtPrice(sellBreakoutLevel)} (prior swing low): breakout entry ${fmtPrice(sellBreakoutScenario.entry)}, SL ${fmtPrice(sellBreakoutScenario.stopLoss)}, TP ${fmtPrice(sellBreakoutScenario.takeProfit)} (1:${sellBreakoutScenario.riskReward}).`,
    `OR a ${timeframe} candle sweeps above ${fmtPrice(sellReclaimLevel)} and closes back below it: reclaim entry ${fmtPrice(sellReclaimScenario.entry)}, SL ${fmtPrice(sellReclaimScenario.stopLoss)}, TP ${fmtPrice(sellReclaimScenario.takeProfit)} (1:${sellReclaimScenario.riskReward}).`,
    "Volume-delta pressure on the trigger candle is negative (OHLCV approximation, non-L2).",
    "ATR(14) stays between 0.015% and 1.25% of price and the USD news gate is clear.",
  ];
  const buyConditionsMy = [
    `${timeframe} candle တစ်ခု ပိတ်ပြီး ${fmtPrice(buyBreakoutLevel)} (ယခင် swing high) အထက် ပိတ်ပါက BUY breakout — Entry ${fmtPrice(buyBreakoutScenario.entry)}၊ SL ${fmtPrice(buyBreakoutScenario.stopLoss)}၊ TP ${fmtPrice(buyBreakoutScenario.takeProfit)} (R:R 1:${buyBreakoutScenario.riskReward})။`,
    `သို့မဟုတ် ${timeframe} candle သည် ${fmtPrice(buyReclaimLevel)} အောက်သို့ sweep ပြီး ပြန်တက်ပိတ်ပါက BUY reclaim — Entry ${fmtPrice(buyReclaimScenario.entry)}၊ SL ${fmtPrice(buyReclaimScenario.stopLoss)}၊ TP ${fmtPrice(buyReclaimScenario.takeProfit)} (R:R 1:${buyReclaimScenario.riskReward})။`,
    "Trigger candle ၏ volume-delta pressure သည် positive ဖြစ်ရမည် (OHLCV ခန့်မှန်းချက်၊ non-L2)။",
    "ATR(14) သည် ဈေး၏ 0.015% မှ 1.25% အတွင်း ရှိရမည်၊ USD news gate လည်း clear ဖြစ်ရမည်။",
  ];
  const sellConditionsMy = [
    `${timeframe} candle တစ်ခု ပိတ်ပြီး ${fmtPrice(sellBreakoutLevel)} (ယခင် swing low) အောက် ပိတ်ပါက SELL breakout — Entry ${fmtPrice(sellBreakoutScenario.entry)}၊ SL ${fmtPrice(sellBreakoutScenario.stopLoss)}၊ TP ${fmtPrice(sellBreakoutScenario.takeProfit)} (R:R 1:${sellBreakoutScenario.riskReward})။`,
    `သို့မဟုတ် ${timeframe} candle သည် ${fmtPrice(sellReclaimLevel)} အထက်သို့ sweep ပြီး ပြန်ကျပိတ်ပါက SELL reclaim — Entry ${fmtPrice(sellReclaimScenario.entry)}၊ SL ${fmtPrice(sellReclaimScenario.stopLoss)}၊ TP ${fmtPrice(sellReclaimScenario.takeProfit)} (R:R 1:${sellReclaimScenario.riskReward})။`,
    "Trigger candle ၏ volume-delta pressure သည် negative ဖြစ်ရမည် (OHLCV ခန့်မှန်းချက်၊ non-L2)။",
    "ATR(14) သည် ဈေး၏ 0.015% မှ 1.25% အတွင်း ရှိရမည်၊ USD news gate လည်း clear ဖြစ်ရမည်။",
  ];
  const waitPlans: WaitPlans = {
    buy: {
      direction: "BUY",
      breakout: buyBreakoutScenario,
      reclaim: buyReclaimScenario,
      conditions: buyConditions,
      conditionsMy: buyConditionsMy,
    },
    sell: {
      direction: "SELL",
      breakout: sellBreakoutScenario,
      reclaim: sellReclaimScenario,
      conditions: sellConditions,
      conditionsMy: sellConditionsMy,
    },
  };

  const sweepDown = last.low < swingLow && last.close > swingLow;
  const sweepUp = last.high > swingHigh && last.close < swingHigh;
  const liquidityText = sweepDown
    ? `Sell-side liquidity below ${fmtPrice(swingLow)} was swept and reclaimed by the latest close.`
    : sweepUp
      ? `Buy-side liquidity above ${fmtPrice(swingHigh)} was swept and rejected by the latest close.`
      : `No confirmed sweep of the prior range (${fmtPrice(swingLow)} – ${fmtPrice(swingHigh)}).`;

  const volumeAlignedText = analysis.checks.volumeAligned
    ? "aligns with the trigger"
    : "does not align with the trigger";
  const kalmanLabelMy =
    kalman.trend === "up"
      ? "အထက်သို့ တက်နေသည်"
      : kalman.trend === "down"
        ? "အောက်သို့ ကျနေသည်"
        : "ဘေးတိုက် ရွေ့နေသည်";
  const zLabelMy =
    zState === "oversold"
      ? "အလွန်ကျဆင်းနေသည်"
      : zState === "below"
        ? "ပျမ်းမျှအောက်"
        : zState === "neutral"
          ? "ပျမ်းမျှအနီး"
          : zState === "above"
            ? "ပျမ်းမျှအထက်"
            : "အလွန်မြင့်တက်နေသည်";
  const volatilityStateMy =
    volatilityState === "elevated"
      ? "မြင့်မားသော"
      : volatilityState === "calm"
        ? "တည်ငြိမ်သော"
        : "ပုံမှန်";
  const volumeAlignedMy = analysis.checks.volumeAligned
    ? "trigger နှင့် ကိုက်ညီသည်"
    : "trigger နှင့် မကိုက်ညီပါ";
  const liquidityTextMy = sweepDown
    ? `Sell-side Liquidity ကို ${fmtPrice(swingLow)} အောက်တွင် sweep ပြီး နောက်ဆုံး close က ပြန်တက်လာသည်။`
    : sweepUp
      ? `Buy-side Liquidity ကို ${fmtPrice(swingHigh)} အထက်တွင် sweep ပြီး နောက်ဆုံး close က ပြန်ကျလာသည်။`
      : `ယခင်အပိုင်းအခြား (${fmtPrice(swingLow)} – ${fmtPrice(swingHigh)}) တွင် sweep အတည်ပြုမှု မရှိပါ။`;
  const macroReasonMy = analysis.news.stale
    ? "သတင်း (news) feed မရနိုင်သောကြောင့် signal များကို ပိတ်ထားသည်။"
    : analysis.news.event
      ? `${analysis.news.event.impact}-impact USD သတင်း: ${analysis.news.event.title} — ${new Date(analysis.news.event.timestamp).toLocaleString("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", timeZoneName: "short" })}${analysis.checks.newsCaution ? " · caution window" : analysis.checks.newsClear ? " · စောင့်ကြည့်နေသည်" : " · signal ပိတ်"}။`
      : `${timeframe} news gate window အတွင်း လာမည့် အရေးကြီး USD သတင်း မရှိပါ။`;
  const analysisSections: AnalysisSection[] = [
    {
      key: "trend",
      title: "Trend",
      text: `${kalman.label} on the Kalman filter: smoothed ${fmtPrice(kalman.smoothed)} vs close ${fmtPrice(kalman.lastClose)}, slope ${fmtSigned(kalman.slope)}/bar. Price is ${aboveMean ? "above" : "below"} the 20-bar mean ${fmtPrice(mean)}; Z-score ${zValue.toFixed(2)} (${zLabel}).`,
      titleMy: "လမ်းကြောင်း (Trend)",
      textMy: `Kalman filter: ${kalmanLabelMy}။ Smoothed ${fmtPrice(kalman.smoothed)}၊ close ${fmtPrice(kalman.lastClose)}၊ slope ${fmtSigned(kalman.slope)}/bar။ ဈေးသည် 20-bar mean ${fmtPrice(mean)} ၏ ${aboveMean ? "အထက်" : "အောက်"} တွင် ရှိပြီး Z-score ${zValue.toFixed(2)} (${zLabelMy}) ဖြစ်သည်။`,
    },
    {
      key: "keyLevels",
      title: "Key levels",
      text: `POC ${fmtPrice(volumeProfilePanel.poc)} · VAH ${fmtPrice(volumeProfilePanel.vah)} · VAL ${fmtPrice(volumeProfilePanel.val)} · LVN ${volumeProfilePanel.lvn === null ? "not resolved" : fmtPrice(volumeProfilePanel.lvn)}. Prior swing high ${fmtPrice(swingHigh)} / swing low ${fmtPrice(swingLow)}.`,
      titleMy: "အဓိက Level များ",
      textMy: `POC ${fmtPrice(volumeProfilePanel.poc)} · VAH ${fmtPrice(volumeProfilePanel.vah)} · VAL ${fmtPrice(volumeProfilePanel.val)} · LVN ${volumeProfilePanel.lvn === null ? "မတွက်ချက်ရသေးပါ" : fmtPrice(volumeProfilePanel.lvn)}။ ယခင် swing high ${fmtPrice(swingHigh)} / swing low ${fmtPrice(swingLow)}။`,
    },
    {
      key: "liquidity",
      title: "Liquidity",
      text: `${liquidityText} Latest candle range ${fmtPrice(last.high - last.low)} against ATR ${fmtPrice(atr)}.`,
      titleMy: "Liquidity",
      textMy: `${liquidityTextMy} နောက်ဆုံး candle range ${fmtPrice(last.high - last.low)}၊ ATR ${fmtPrice(atr)}။`,
    },
    {
      key: "volume",
      title: "Volume",
      text: `Trigger bar volume-delta proxy ${integerFormat.format(analysis.market.volumeDeltaProxy)}; 20-bar cumulative CVD proxy ${integerFormat.format(analysis.market.cvdProxy)}. Pressure ${volumeAlignedText}. Estimated from OHLCV, not L2 order flow.`,
      titleMy: "Volume",
      textMy: `Trigger candle ၏ volume-delta proxy ${integerFormat.format(analysis.market.volumeDeltaProxy)}၊ 20-bar CVD proxy ${integerFormat.format(analysis.market.cvdProxy)}။ Pressure သည် ${volumeAlignedMy}။ OHLCV မှ ခန့်မှန်းထားပြီး L2 order flow မဟုတ်ပါ။`,
    },
    {
      key: "volatility",
      title: "Volatility",
      text: `ATR(14) ${fmtPrice(atr)} (${atrPercent.toFixed(3)}% of price); GARCH(1,1) next-bar σ ${garch.nextSigmaPercent.toFixed(3)}% (α ${garch.alpha}, β ${garch.beta}). ATR is ${atrRatio.toFixed(2)}× its 50-bar average → ${volatilityState} volatility.`,
      titleMy: "Volatility",
      textMy: `ATR(14) ${fmtPrice(atr)} (ဈေး၏ ${atrPercent.toFixed(3)}%)၊ GARCH(1,1) နောက်ထပ် bar σ ${garch.nextSigmaPercent.toFixed(3)}% (α ${garch.alpha}၊ β ${garch.beta})။ ATR သည် 50-bar ပျမ်းမျှ၏ ${atrRatio.toFixed(2)} ဆ ဖြစ်၍ volatility ${volatilityStateMy} ဖြစ်သည်။`,
    },
    {
      key: "news",
      title: "News",
      text: analysis.reasoning.macro,
      titleMy: "သတင်း (News)",
      textMy: macroReasonMy,
    },
  ];

  const mentorBurmese = buildBurmeseMentor({
    analysis,
    timeframe,
    waitPlans,
  });

  return { panels, waitPlans, analysisSections, mentorBurmese };
}

function buildScenario(entry: number, stopLoss: number, takeProfit: number): SetupScenario {
  const risk = Math.abs(entry - stopLoss);
  const reward = Math.abs(takeProfit - entry);
  return {
    level: entry,
    entry,
    stopLoss,
    takeProfit,
    riskReward: risk > 0 ? round(reward / risk, 2) : 0,
  };
}

function burmeseWaitReason(analysis: ScannerAnalysis): string {
  const { checks } = analysis;
  if (!checks.sessionOpen)
    return "ဈေးကွက် ပိတ်ထားချိန် သို့မဟုတ် Liquidity နည်းသော အချိန် ဖြစ်သောကြောင့် စောင့်ရပါသည်။";
  if (!checks.dataFresh)
    return "နောက်ဆုံး candle ဟောင်းနေခြင်း သို့မဟုတ် DELAYED ဖြစ်နေသောကြောင့် စောင့်ရပါသည်။";
  if (!checks.newsClear)
    return analysis.news.stale
      ? "သတင်း (news) အချက်အလက် မရနိုင်သောကြောင့် စောင့်ရပါသည်။"
      : "အရေးကြီး USD သတင်း ထွက်မည့်အချိန် ဖြစ်သောကြောင့် စောင့်ရပါသည်။";
  if (!checks.volatilityValid)
    return "ATR သည် သတ်မှတ်ထားသော အပိုင်းအခြားတွင် မရှိသောကြောင့် စောင့်ရပါသည်။";
  if (!checks.trigger || !checks.volumeAligned)
    return "Liquidity level တွင် candle ပိတ်မှု အတည်ပြုချက် မရသေးသောကြောင့် စောင့်ရပါသည်။";
  if (!checks.riskRewardValid) return "R:R သည် အနည်းဆုံး 1:3 မပြည့်မီသောကြောင့် စောင့်ရပါသည်။";
  if (!checks.cvdAligned) return "CVD ဦးတည်ချက် မကိုက်ညီသောကြောင့် စောင့်ရပါသည်။";
  return "လိုအပ်သော အချက်အလက်များ မပြည့်စုံသေးသောကြောင့် စောင့်ရပါသည်။";
}

function buildBurmeseMentor(input: {
  analysis: ScannerAnalysis;
  timeframe: ScannerTimeframe;
  waitPlans: WaitPlans;
}): string {
  const { analysis, timeframe, waitPlans } = input;
  if (analysis.verdict === "BUY" || analysis.verdict === "SELL") {
    const { entry, stopLoss, takeProfit, riskReward } = analysis.levels;
    if (entry !== null && stopLoss !== null && takeProfit !== null) {
      const rr = riskReward === null ? "3" : String(riskReward);
      if (analysis.verdict === "BUY") {
        return `ရွှေဈေးသည် ${timeframe} timeframe အတွင်း အထက်သို့ တက်နေပြီး BUY အချက်ပြမှု ထွက်နေပါသည်။ Entry ${fmtPrice(entry)}၊ SL ${fmtPrice(stopLoss)}၊ TP ${fmtPrice(takeProfit)} နှင့် R:R 1:${rr} ဖြစ်ပါသည်။ ဈေးသည် ${fmtPrice(stopLoss)} အောက် ပိတ်သွားပါက ချက်ချင်း ထွက်ပါ။ စည်းမျဉ်းအတိုင်းသာ ဝင်ပါ၊ စိတ်ခံစားချက်ဖြင့် မဝင်ပါနှင့်။`;
      }
      return `ရွှေဈေးသည် ${timeframe} timeframe အတွင်း အောက်သို့ ကျနေပြီး SELL အချက်ပြမှု ထွက်နေပါသည်။ Entry ${fmtPrice(entry)}၊ SL ${fmtPrice(stopLoss)}၊ TP ${fmtPrice(takeProfit)} နှင့် R:R 1:${rr} ဖြစ်ပါသည်။ ဈေးသည် ${fmtPrice(stopLoss)} အထက် ပိတ်သွားပါက ချက်ချင်း ထွက်ပါ။ စည်းမျဉ်းအတိုင်းသာ ဝင်ပါ၊ စိတ်ခံစားချက်ဖြင့် မဝင်ပါနှင့်။`;
    }
  }
  return `ယခုအချိန်တွင် စောင့်ရန် (WAIT) သင့်ပါသည်။ ${burmeseWaitReason(analysis)} BUY အတွက် ${timeframe} candle သည် ${fmtPrice(waitPlans.buy.breakout.level)} အထက် ပိတ်ရမည် (သို့) ${fmtPrice(waitPlans.buy.reclaim.level)} ကို Liquidity sweep လုပ်ပြီး ပြန်တက်ပိတ်ရမည်။ SELL အတွက် ${timeframe} candle သည် ${fmtPrice(waitPlans.sell.breakout.level)} အောက် ပိတ်ရမည် (သို့) ${fmtPrice(waitPlans.sell.reclaim.level)} ကို Liquidity sweep လုပ်ပြီး ပြန်ကျပိတ်ရမည်။ ကိုက်ညီမှု မရှိလျှင် အရောင်းအဝယ် မလုပ်ပါနှင့်။`;
}
