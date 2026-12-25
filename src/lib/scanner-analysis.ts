import type { EconomicRelease } from "@/lib/economic-calendar";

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
  actual?: number | null;
  forecast?: number | null;
  previous?: number | null;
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

// Hard rule: no new entries from 30 minutes before to 30 minutes after a high-impact USD release.
export const HIGH_IMPACT_NEWS_BUFFER_MS = 30 * minute;

// The news gate scales with the selected timeframe. blockBeforeMs is the window AFTER a
// release has passed; cautionMs is the window BEFORE an upcoming release. Both are never
// shorter than the 30-minute buffer around high-impact USD news.
export const newsGateWindows: Record<ScannerTimeframe, NewsGateWindow> = {
  "1M": {
    blockBeforeMs: HIGH_IMPACT_NEWS_BUFFER_MS,
    cautionMs: HIGH_IMPACT_NEWS_BUFFER_MS,
    monitorMs: HIGH_IMPACT_NEWS_BUFFER_MS,
  },
  "3M": {
    blockBeforeMs: HIGH_IMPACT_NEWS_BUFFER_MS,
    cautionMs: HIGH_IMPACT_NEWS_BUFFER_MS,
    monitorMs: hour,
  },
  "5M": {
    blockBeforeMs: HIGH_IMPACT_NEWS_BUFFER_MS,
    cautionMs: HIGH_IMPACT_NEWS_BUFFER_MS,
    monitorMs: hour,
  },
  "15M": {
    blockBeforeMs: HIGH_IMPACT_NEWS_BUFFER_MS,
    cautionMs: HIGH_IMPACT_NEWS_BUFFER_MS,
    monitorMs: hour,
  },
  "1H": { blockBeforeMs: HIGH_IMPACT_NEWS_BUFFER_MS, cautionMs: hour, monitorMs: 3 * hour },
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
      // Every high-impact USD calendar release is gated, regardless of its headline wording.
      if (event.kind === "calendar") return true;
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
      `High-impact USD event gate (no new entries 30 min before to 30 min after): ${news.event?.title ?? "recent event"} at ${news.event ? new Date(news.event.timestamp).toLocaleString("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }) : "now"}. Wait for the release window to pass.`,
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
      ? `${news.event.impact}-impact USD catalyst: ${news.event.title} at ${new Date(news.event.timestamp).toLocaleString("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", timeZoneName: "short" })}${news.blocking ? "; no new entries 30 min before to 30 min after — signal blocked" : news.caution ? "; caution window active" : "; monitored"}.`
      : `No imminent tracked high-impact USD event inside the ${input.timeframe} news gate window (no new entries 30 min before/after high-impact USD news).`;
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

export type PreviousDayLevels = { high: number; low: number; date?: string | null };

export type LiquidityZoneSide = "buy" | "sell";

export type LiquidityZone = {
  side: LiquidityZoneSide;
  label: string;
  price: number;
  low: number;
  high: number;
  touches: number;
};

export type KeyLevelKind =
  | "poc"
  | "vah"
  | "val"
  | "lvn"
  | "prevDayHigh"
  | "prevDayLow"
  | "equalHighs"
  | "equalLows"
  | "swingHigh"
  | "swingLow";

export type KeyLevelItem = {
  kind: KeyLevelKind;
  label: string;
  price: number;
  side: LiquidityZoneSide | "neutral";
  distance: number;
};

export type KeyLevelsPanel = {
  spot: number;
  poc: number | null;
  vah: number | null;
  val: number | null;
  lvn: number | null;
  prevDayHigh: number | null;
  prevDayLow: number | null;
  prevDayDate: string | null;
  equalHighs: number | null;
  equalHighTouches: number;
  equalLows: number | null;
  equalLowTouches: number;
  swingHighs: number[];
  swingLows: number[];
  zones: LiquidityZone[];
  items: KeyLevelItem[];
  source: string;
};

export type LimitZoneRange = { low: number; high: number; mid: number };

export type LimitPlan = {
  direction: "BUY" | "SELL";
  kind: "BUY_LIMIT" | "SELL_LIMIT";
  status: "active" | "skipped";
  skipReason: string | null;
  skipReasonMy: string | null;
  zone: LimitZoneRange;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  riskReward: number;
  risk: number;
  basis: string;
  basisMy: string;
  reason: string;
  reasonMy: string;
  invalidation: string;
  invalidationMy: string;
  invalidationLevel: number;
  expiresAt: string;
  expiryCandles: number;
  expiryLabel: string;
  expiryLabelMy: string;
  spotAtCheck: number;
  spotSource: string;
  scenario: string;
  scenarioMy: string;
};

export type LimitPlans = {
  active: LimitPlan[];
  skipped: LimitPlan[];
  expiryCandles: number;
  entriesPausedReason: string | null;
  entriesPausedReasonMy: string | null;
  spot: number;
  spotSource: string;
  checkedAt: string;
};

export type NewsBiasDirection = "bullish" | "bearish" | "neutral" | "unavailable";

export type NewsBiasRelease = {
  title: string;
  timestamp: string;
  actual: string;
  forecast: string;
  previous: string | null;
  surprise: "above" | "below" | "inline";
  goldEffect: "bullish" | "bearish" | "neutral";
  weight: number;
  note: string;
  noteMy: string;
};

export type NewsBiasPanel = {
  bias: NewsBiasDirection;
  label: string;
  labelMy: string;
  score: number;
  releases: NewsBiasRelease[];
  reason: string;
  reasonMy: string;
  scenario: string | null;
  scenarioMy: string | null;
  nextEvent: NewsEvent | null;
  windowRule: string;
  windowRuleMy: string;
  source: string;
  fetchedAt: string;
  available: boolean;
  disclaimer: string;
  disclaimerMy: string;
};

export type CalendarSnapshot = {
  available: boolean;
  fetchedAt: string;
  source: string;
  releases: EconomicRelease[];
  reason?: string;
};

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
  keyLevels: KeyLevelsPanel;
  limitPlans: LimitPlans;
  newsBias: NewsBiasPanel;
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

/* ---------- Key levels, liquidity zones, limit plans and news bias ---------- */

export const NEWS_BIAS_WINDOW_RULE =
  "No new entries from 30 minutes before to 30 minutes after high-impact USD news.";
export const NEWS_BIAS_WINDOW_RULE_MY =
  "အရေးကြီးသော USD သတင်းမထွက်မီ မိနစ် ၃၀ မှ ထွက်ပြီး မိနစ် ၃၀ အတွင်း အဝင်အသစ် မပြုလုပ်ရ။";
export const NEWS_BIAS_DISCLAIMER =
  "Scenario, not a guarantee. Actual-vs-forecast bias is context only and never overrides the risk gates.";
export const NEWS_BIAS_DISCLAIMER_MY =
  "ခန့်မှန်းချက်သာဖြစ်ပြီး အာမခံချက် မဟုတ်ပါ။ Actual နှင့် forecast နှိုင်းယှဉ်ချက်သည် နောက်ခံအချက်အလက်သာဖြစ်ပြီး risk gate များကို မကျော်လွှားနိုင်ပါ။";

type PriceBar = { high: number; low: number };

function pivotPoints(
  candles: PriceBar[],
  left = 2,
  right = 2,
): { highs: number[]; lows: number[] } {
  const highs: number[] = [];
  const lows: number[] = [];
  for (let index = left; index < candles.length - right; index += 1) {
    const high = candles[index]!.high;
    const low = candles[index]!.low;
    let isHigh = true;
    let isLow = true;
    for (let neighbor = index - left; neighbor <= index + right; neighbor += 1) {
      if (neighbor === index) continue;
      const other = candles[neighbor]!;
      if (other.high > high) isHigh = false;
      if (other.low < low) isLow = false;
    }
    if (isHigh) highs.push(high);
    if (isLow) lows.push(low);
  }
  return { highs, lows };
}

function recentUnique(values: number[], tolerance: number, count: number): number[] {
  const picked: number[] = [];
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const value = values[index]!;
    if (picked.every((existing) => Math.abs(existing - value) > tolerance)) picked.push(value);
    if (picked.length >= count) break;
  }
  return picked;
}

function equalLevelClusters(
  values: number[],
  tolerance: number,
): Array<{ price: number; touches: number }> {
  if (!(tolerance > 0) || values.length < 2) return [];
  const sorted = [...values].sort((left, right) => left - right);
  const clusters: Array<{ price: number; touches: number }> = [];
  let bucket: number[] = [];
  const flush = () => {
    if (bucket.length >= 2) {
      clusters.push({
        price: bucket.reduce((sum, value) => sum + value, 0) / bucket.length,
        touches: bucket.length,
      });
    }
    bucket = [];
  };
  for (const value of sorted) {
    if (!bucket.length || value - bucket[bucket.length - 1]! <= tolerance) bucket.push(value);
    else {
      flush();
      bucket = [value];
    }
  }
  flush();
  return clusters;
}

/**
 * Candle-derived key levels and liquidity pools (equal highs/lows, previous-day high/low,
 * swing points, and the volume-profile POC/VAH/VAL/LVN when a real profile is available).
 */
export function buildKeyLevelsPanel(input: {
  candles: PriceBar[];
  atr: number;
  spot: number;
  previousDay?: PreviousDayLevels | null;
  profile?: { poc: number; vah: number; val: number; lvn: number | null } | null;
  extraSwingHighs?: number[];
  extraSwingLows?: number[];
  source: string;
}): KeyLevelsPanel {
  const { candles, spot, source } = input;
  const profile = input.profile ?? null;
  const previousDay = input.previousDay ?? null;
  const scale = spot > 0 ? spot : 1;
  const atr = Number.isFinite(input.atr) && input.atr > 0 ? input.atr : 0;
  const tolerance = Math.max(atr * 0.18, scale * 0.0002, 0.01);
  const swingTolerance = Math.max(atr * 0.1, scale * 0.0002, 0.01);
  const scope = candles.slice(-80);
  const pivots = pivotPoints(scope);
  const highSource = pivots.highs.length >= 2 ? pivots.highs : scope.map((candle) => candle.high);
  const lowSource = pivots.lows.length >= 2 ? pivots.lows : scope.map((candle) => candle.low);
  const equalHigh =
    [...equalLevelClusters(highSource, tolerance)].sort(
      (left, right) => right.touches - left.touches || right.price - left.price,
    )[0] ?? null;
  const equalLow =
    [...equalLevelClusters(lowSource, tolerance)].sort(
      (left, right) => right.touches - left.touches || left.price - right.price,
    )[0] ?? null;
  const swingHighs = recentUnique(
    [...(input.extraSwingHighs ?? []), ...pivots.highs],
    swingTolerance,
    3,
  )
    .map((value) => round(value, 2))
    .sort((left, right) => right - left);
  const swingLows = recentUnique(
    [...(input.extraSwingLows ?? []), ...pivots.lows],
    swingTolerance,
    3,
  )
    .map((value) => round(value, 2))
    .sort((left, right) => left - right);

  const poc = profile ? round(profile.poc, 2) : null;
  const vah = profile ? round(profile.vah, 2) : null;
  const val = profile ? round(profile.val, 2) : null;
  const lvn = profile && profile.lvn !== null ? round(profile.lvn, 2) : null;
  const prevDayHigh = previousDay ? round(previousDay.high, 2) : null;
  const prevDayLow = previousDay ? round(previousDay.low, 2) : null;
  const equalHighs = equalHigh ? round(equalHigh.price, 2) : null;
  const equalLows = equalLow ? round(equalLow.price, 2) : null;
  const equalHighTouches = equalHigh?.touches ?? 0;
  const equalLowTouches = equalLow?.touches ?? 0;

  const zoneWidth = Math.max(atr * 0.12, scale * 0.0002, 0.01);
  type ZoneCandidate = { label: string; price: number; touches: number; priority: number };
  const candidates: ZoneCandidate[] = [];
  const pushCandidate = (
    price: number | null,
    label: string,
    touches: number,
    priority: number,
  ) => {
    if (price === null || !Number.isFinite(price) || price <= 0) return;
    candidates.push({ label, price, touches, priority });
  };
  pushCandidate(equalHighs, "Equal highs", equalHighTouches, 4);
  pushCandidate(prevDayHigh, "Previous day high", 1, 4);
  swingHighs.forEach((price) => pushCandidate(price, "Swing high", 1, 3));
  pushCandidate(vah, "VAH", 1, 2);
  pushCandidate(equalLows, "Equal lows", equalLowTouches, 4);
  pushCandidate(prevDayLow, "Previous day low", 1, 4);
  swingLows.forEach((price) => pushCandidate(price, "Swing low", 1, 3));
  pushCandidate(val, "VAL", 1, 2);

  const selectSide = (side: LiquidityZoneSide) => {
    const pool = candidates
      .filter((candidate) => (side === "buy" ? candidate.price > spot : candidate.price < spot))
      .sort(
        (left, right) =>
          right.priority - left.priority ||
          Math.abs(left.price - spot) - Math.abs(right.price - spot),
      );
    const kept: ZoneCandidate[] = [];
    for (const candidate of pool) {
      if (kept.length >= 4) break;
      if (kept.some((existing) => Math.abs(existing.price - candidate.price) <= zoneWidth * 1.5))
        continue;
      kept.push(candidate);
    }
    return kept.sort((left, right) =>
      side === "buy" ? left.price - right.price : right.price - left.price,
    );
  };
  const buyZones = selectSide("buy").map((zone) => ({ ...zone, side: "buy" as const }));
  const sellZones = selectSide("sell").map((zone) => ({ ...zone, side: "sell" as const }));
  const zones: LiquidityZone[] = [...buyZones, ...sellZones].map((zone) => ({
    side: zone.side,
    label: zone.label,
    price: round(zone.price, 2),
    low: round(zone.price - zoneWidth, 2),
    high: round(zone.price + zoneWidth, 2),
    touches: zone.touches,
  }));

  const items: KeyLevelItem[] = [];
  const pushItem = (kind: KeyLevelKind, label: string, price: number | null) => {
    if (price === null || !Number.isFinite(price)) return;
    const value = round(price, 2);
    items.push({
      kind,
      label,
      price: value,
      side: value > spot ? "buy" : value < spot ? "sell" : "neutral",
      distance: round(value - spot, 2),
    });
  };
  pushItem("poc", "POC", poc);
  pushItem("vah", "VAH", vah);
  pushItem("val", "VAL", val);
  pushItem("lvn", "LVN", lvn);
  pushItem("prevDayHigh", "Previous day high", prevDayHigh);
  pushItem("prevDayLow", "Previous day low", prevDayLow);
  pushItem("equalHighs", "Equal highs", equalHighs);
  pushItem("equalLows", "Equal lows", equalLows);
  swingHighs.forEach((price) => pushItem("swingHigh", "Swing high", price));
  swingLows.forEach((price) => pushItem("swingLow", "Swing low", price));
  items.sort((left, right) => right.price - left.price);

  return {
    spot: round(spot, 2),
    poc,
    vah,
    val,
    lvn,
    prevDayHigh,
    prevDayLow,
    prevDayDate: previousDay?.date ?? null,
    equalHighs,
    equalHighTouches,
    equalLows,
    equalLowTouches,
    swingHighs,
    swingLows,
    zones,
    items,
    source,
  };
}

const LIMIT_PLAN_EXPIRY_CANDLES = 2;

type LimitAnchor = { price: number; label: string; labelMy: string; priority: number };

function anchorClusters(anchors: LimitAnchor[], gap: number) {
  const sorted = [...anchors].sort((left, right) => left.price - right.price);
  const groups: LimitAnchor[][] = [];
  for (const anchor of sorted) {
    const current = groups.at(-1);
    if (current && anchor.price - current[0]!.price <= gap) current.push(anchor);
    else groups.push([anchor]);
  }
  return groups.map((group) => {
    const totalPriority = group.reduce((sum, item) => sum + item.priority, 0);
    const price = group.reduce((sum, item) => sum + item.price * item.priority, 0) / totalPriority;
    const ordered = [...group].sort(
      (left, right) =>
        right.priority - left.priority ||
        Math.abs(left.price - price) - Math.abs(right.price - price),
    );
    return {
      price,
      priority: totalPriority,
      labels: [...new Set(ordered.map((item) => item.label))],
      labelsMy: [...new Set(ordered.map((item) => item.labelMy))],
    };
  });
}

/**
 * Passive Buy/Sell Limit plans at key levels, used whenever there is no confirmed market
 * entry. A plan is only actionable while the live spot price has not already reached or
 * passed its zone; otherwise it is returned as skipped with the reason.
 */
export function buildLimitPlans(input: {
  candles: PriceBar[];
  atr: number;
  spot: number;
  timeframe: ScannerTimeframe;
  now: Date;
  keyLevels: KeyLevelsPanel;
  spotSource: string;
  expiryCandles?: number;
  entriesPausedReason?: string | null;
  entriesPausedReasonMy?: string | null;
}): LimitPlans {
  const { timeframe, now, keyLevels, spot } = input;
  const atr = Number.isFinite(input.atr) && input.atr > 0 ? input.atr : 0;
  const expiryCandles = input.expiryCandles ?? LIMIT_PLAN_EXPIRY_CANDLES;
  const expiresAt = new Date(
    now.getTime() + expiryCandles * timeframeSeconds[timeframe] * 1000,
  ).toISOString();
  const base: LimitPlans = {
    active: [],
    skipped: [],
    expiryCandles,
    entriesPausedReason: input.entriesPausedReason ?? null,
    entriesPausedReasonMy: input.entriesPausedReasonMy ?? null,
    spot: round(spot, 2),
    spotSource: input.spotSource,
    checkedAt: now.toISOString(),
  };
  if (!(spot > 0) || !(atr > 0) || input.candles.length < 6) return base;

  const halfWidth = Math.max(atr * 0.15, spot * 0.00025, 0.01);
  const clusterGap = Math.max(atr * 0.35, spot * 0.0005, 0.01);
  const minRisk = Math.max(atr * 0.9, spot * 0.0006, 0.01);
  const buffer = Math.max(atr * 0.25, spot * 0.0004, 0.01);
  const expiryTime = new Date(expiresAt).toLocaleString("en-US", {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const expiryLabel = `${expiryCandles} × ${timeframe} candles`;
  const expiryLabelMy = `${timeframe} candle ${expiryCandles} ခု`;

  const supportAnchors: LimitAnchor[] = [];
  const resistanceAnchors: LimitAnchor[] = [];
  const addAnchor = (
    target: LimitAnchor[],
    price: number | null | undefined,
    label: string,
    labelMy: string,
    priority: number,
  ) => {
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return;
    target.push({ price, label, labelMy, priority });
  };
  addAnchor(supportAnchors, keyLevels.equalLows, "equal lows", "equal lows", 4);
  addAnchor(supportAnchors, keyLevels.prevDayLow, "previous day low", "မနေ့ low", 4);
  keyLevels.swingLows.forEach((price) =>
    addAnchor(supportAnchors, price, "swing low", "swing low", 3),
  );
  addAnchor(supportAnchors, keyLevels.val, "VAL", "VAL", 2);
  addAnchor(supportAnchors, keyLevels.vah, "VAH", "VAH", 2);
  addAnchor(supportAnchors, keyLevels.poc, "POC", "POC", 1);
  addAnchor(supportAnchors, keyLevels.lvn, "LVN", "LVN", 1);
  addAnchor(resistanceAnchors, keyLevels.equalHighs, "equal highs", "equal highs", 4);
  addAnchor(resistanceAnchors, keyLevels.prevDayHigh, "previous day high", "မနေ့ high", 4);
  keyLevels.swingHighs.forEach((price) =>
    addAnchor(resistanceAnchors, price, "swing high", "swing high", 3),
  );
  addAnchor(resistanceAnchors, keyLevels.vah, "VAH", "VAH", 2);
  addAnchor(resistanceAnchors, keyLevels.val, "VAL", "VAL", 2);
  addAnchor(resistanceAnchors, keyLevels.poc, "POC", "POC", 1);
  addAnchor(resistanceAnchors, keyLevels.lvn, "LVN", "LVN", 1);

  const buildPlan = (
    direction: "BUY" | "SELL",
    cluster: { price: number; labels: string[]; labelsMy: string[]; priority: number },
  ): LimitPlan => {
    const buy = direction === "BUY";
    const anchor = round(cluster.price, 2);
    const zoneLow = round(anchor - halfWidth, 2);
    const zoneHigh = round(anchor + halfWidth, 2);
    const entry = anchor;
    const rawRisk = buy ? entry - (zoneLow - buffer) : zoneHigh + buffer - entry;
    const risk = Math.max(rawRisk, minRisk);
    const stopLoss = round(buy ? entry - risk : entry + risk, 2);
    const takeProfit = round(buy ? entry + risk * 3 : entry - risk * 3, 2);
    const actualRisk = Math.abs(entry - stopLoss);
    const riskReward = actualRisk > 0 ? round(Math.abs(takeProfit - entry) / actualRisk, 2) : 0;
    const passed = buy ? spot <= zoneHigh : spot >= zoneLow;
    const basis = cluster.labels.join(" + ");
    const basisMy = cluster.labelsMy.join(" + ");
    const zoneText = `${fmtPrice(zoneLow)}–${fmtPrice(zoneHigh)}`;
    const sideEn = buy ? "buy" : "sell";
    const sideMy = buy ? "buy" : "sell";
    const directionName = buy ? "Buy Limit" : "Sell Limit";
    const positionEn = buy
      ? spot < zoneLow
        ? "below"
        : "inside"
      : spot > zoneHigh
        ? "above"
        : "inside";
    const skipReason = passed
      ? `Live spot ${fmtPrice(spot)} is already ${positionEn} the ${zoneText} ${sideEn} zone — price has passed it, so no limit order is shown for this level.`
      : null;
    const skipReasonMy = passed
      ? `လက်ရှိ spot ${fmtPrice(spot)} သည် ${zoneText} ${sideMy} zone ၏ ${buy ? "အောက် သို့မဟုတ် အတွင်းသို့" : "အထက် သို့မဟုတ် အတွင်းသို့"} ရောက်နေပြီဖြစ်၍ ဤ level အတွက် limit order မပြပါ။`
      : null;
    const reason = passed
      ? skipReason!
      : `${directionName} rests at ${fmtPrice(entry)} inside the ${zoneText} zone — ${basis} confluence. Stop ${fmtPrice(stopLoss)}, target ${fmtPrice(takeProfit)} at 1:${riskReward}. Valid only while live spot (${fmtPrice(spot)}) stays ${buy ? "above" : "below"} the zone.`;
    const reasonMy = passed
      ? skipReasonMy!
      : `${directionName} ကို ${zoneText} zone အတွင်း ${fmtPrice(entry)} တွင် ထားရှိသည် — ${basisMy} ဧရိယာ။ SL ${fmtPrice(stopLoss)}၊ TP ${fmtPrice(takeProfit)} (R:R 1:${riskReward})။ လက်ရှိ spot (${fmtPrice(spot)}) သည် zone ၏ ${buy ? "အပေါ်" : "အောက်"} တွင် ရှိမှသာ အသက်ဝင်သည်။`;
    const invalidation = `Cancel if a completed ${timeframe} candle closes ${buy ? "below" : "above"} ${fmtPrice(stopLoss)} before the limit fills, or if the order is still unfilled at expiry (${expiryTime} UTC).`;
    const invalidationMy = `Limit မဖြည့်မီ ${timeframe} candle တစ်ခုသည် ${fmtPrice(stopLoss)} ${buy ? "အောက်" : "အထက်"} ပိတ်ပါက သို့မဟုတ် ${expiryTime} UTC တွင် သက်တမ်းကုန်ပါက အစီအစဉ်ကို ပယ်ဖျက်ပါ။`;
    const scenario = `From the ${zoneText} ${sideEn} zone, price may move toward ${fmtPrice(takeProfit)} (TP at 1:${riskReward}); a ${timeframe} candle close ${buy ? "below" : "above"} ${fmtPrice(stopLoss)} invalidates the idea. Scenario, not a guarantee.`;
    const scenarioMy = `${zoneText} ${sideMy} zone မှ ${fmtPrice(takeProfit)} သို့ ရွေ့နိုင်သည် (TP 1:${riskReward})။ ${timeframe} candle သည် ${fmtPrice(stopLoss)} ${buy ? "အောက်" : "အထက်"} ပိတ်ပါက ဤအခြေအနေ ပျက်ပြယ်မည်။ ခန့်မှန်းချက်သာဖြစ်ပြီး အာမခံချက် မဟုတ်ပါ။`;

    return {
      direction,
      kind: buy ? "BUY_LIMIT" : "SELL_LIMIT",
      status: passed ? "skipped" : "active",
      skipReason,
      skipReasonMy,
      zone: { low: zoneLow, high: zoneHigh, mid: entry },
      entry,
      stopLoss,
      takeProfit,
      riskReward,
      risk: round(risk, 2),
      basis,
      basisMy,
      reason,
      reasonMy,
      invalidation,
      invalidationMy,
      invalidationLevel: stopLoss,
      expiresAt,
      expiryCandles,
      expiryLabel,
      expiryLabelMy,
      spotAtCheck: round(spot, 2),
      spotSource: input.spotSource,
      scenario,
      scenarioMy,
    };
  };

  const buildDirection = (direction: "BUY" | "SELL", anchors: LimitAnchor[]) => {
    const evaluated = anchorClusters(anchors, clusterGap).map((cluster) => ({
      plan: buildPlan(direction, cluster),
      priority: cluster.priority,
    }));
    const active = evaluated
      .filter((item) => item.plan.status === "active")
      .sort(
        (left, right) =>
          right.priority - left.priority ||
          Math.abs(left.plan.entry - spot) - Math.abs(right.plan.entry - spot),
      )[0];
    const skipped = evaluated
      .filter((item) => item.plan.status === "skipped")
      .sort(
        (left, right) =>
          Math.abs(left.plan.entry - spot) - Math.abs(right.plan.entry - spot) ||
          right.priority - left.priority,
      )[0];
    return { active: active?.plan ?? null, skipped: skipped?.plan ?? null };
  };

  const buy = buildDirection("BUY", supportAnchors);
  const sell = buildDirection("SELL", resistanceAnchors);
  const active = [buy.active, sell.active].filter((plan): plan is LimitPlan => Boolean(plan));
  const skipped: LimitPlan[] = [];
  if (!buy.active && buy.skipped) skipped.push(buy.skipped);
  if (!sell.active && sell.skipped) skipped.push(sell.skipped);
  return { ...base, active, skipped };
}

const BIAS_LOOKBACK_MS = 5 * 24 * 60 * 60_000;
const BIAS_MAX_RELEASES = 4;
const OIL_INVENTORY_RE =
  /crude oil|natural gas|gasoline|distillate|heating oil|eia crude|api crude/i;
const INVERTED_USD_RE = /unemployment|jobless|continuing claims|initial claims|layoff/i;
const INFLATION_RE = /cpi|pce|inflation|price index|ppi|import prices|export prices/i;
const LABOR_RE = /nonfarm|payroll|employment|adp|jolts|average hourly|wage|earnings/i;

function formatReleaseValue(value: number | null, text?: string | null): string | null {
  if (text && text.trim()) return text.trim();
  if (value === null || !Number.isFinite(value)) return null;
  return String(Number(value.toFixed(3)));
}

function classifyRelease(title: string) {
  if (OIL_INVENTORY_RE.test(title))
    return { higherIsUsdPositive: true, neutral: true, family: "oil" as const };
  if (INVERTED_USD_RE.test(title))
    return { higherIsUsdPositive: false, neutral: false, family: "labor" as const };
  if (INFLATION_RE.test(title))
    return { higherIsUsdPositive: true, neutral: false, family: "inflation" as const };
  if (LABOR_RE.test(title))
    return { higherIsUsdPositive: true, neutral: false, family: "labor" as const };
  return { higherIsUsdPositive: true, neutral: false, family: "growth" as const };
}

function unverifiedBias(checkedAt: string): NewsBiasPanel {
  return {
    bias: "unavailable",
    label: "Not verified from screenshot",
    labelMy: "Screenshot မှ အတည်မပြုနိုင်ပါ",
    score: 0,
    releases: [],
    reason:
      "Screenshot estimate: the live USD actual-vs-forecast calendar is not read from the image, so no news bias is inferred. No news values are invented.",
    reasonMy:
      "Screenshot ခန့်မှန်းချက် — ပုံမှ USD သတင်း၏ actual နှင့် forecast ကို မဖတ်နိုင်သဖြင့် news bias မခန့်မှန်းပါ။ သတင်းတန်ဖိုးများကို ခန့်မှန်းမထည့်ပါ။",
    scenario: null,
    scenarioMy: null,
    nextEvent: null,
    windowRule: NEWS_BIAS_WINDOW_RULE,
    windowRuleMy: NEWS_BIAS_WINDOW_RULE_MY,
    source: "Screenshot estimate",
    fetchedAt: checkedAt,
    available: false,
    disclaimer: NEWS_BIAS_DISCLAIMER,
    disclaimerMy: NEWS_BIAS_DISCLAIMER_MY,
  };
}

export function buildScreenshotUnverifiedBias(checkedAt: string): NewsBiasPanel {
  return unverifiedBias(checkedAt);
}

/**
 * Gold news bias from published actual vs forecast values of released high-impact USD
 * events. Only real feed values are used; missing actual/forecast is never estimated.
 */
export function buildNewsBias(input: {
  calendar?: CalendarSnapshot | null;
  now: Date;
  nextEvent?: NewsEvent | null;
  timeframe: ScannerTimeframe;
  plans?: LimitPlans | null;
}): NewsBiasPanel {
  const { calendar, now, timeframe } = input;
  const nowMs = now.getTime();
  const rule = { windowRule: NEWS_BIAS_WINDOW_RULE, windowRuleMy: NEWS_BIAS_WINDOW_RULE_MY };
  const unavailable = (
    reason: string,
    reasonMy: string,
    source: string,
    fetchedAt: string,
  ): NewsBiasPanel => ({
    bias: "unavailable",
    label: "Bias unavailable",
    labelMy: "Bias မရနိုင်ပါ",
    score: 0,
    releases: [],
    reason,
    reasonMy,
    scenario: null,
    scenarioMy: null,
    nextEvent: input.nextEvent ?? null,
    ...rule,
    source,
    fetchedAt,
    available: false,
    disclaimer: NEWS_BIAS_DISCLAIMER,
    disclaimerMy: NEWS_BIAS_DISCLAIMER_MY,
  });
  if (!calendar) {
    return unavailable(
      "Actual-vs-forecast USD calendar was not evaluated for this result, so no news bias is inferred. No values are assumed.",
      "ဤရလဒ်အတွက် USD သတင်း၏ actual နှင့် forecast ကို မစစ်ဆေးထားသဖြင့် news bias မခန့်မှန်းပါ။ တန်ဖိုးများကို ခန့်မှန်းမထည့်ပါ။",
      "USD economic calendar",
      now.toISOString(),
    );
  }
  if (!calendar.available) {
    return unavailable(
      calendar.reason ??
        "The high-impact USD actual-vs-forecast calendar is unavailable right now; no bias is inferred and no values are invented.",
      "အရေးကြီးသော USD သတင်း၏ actual နှင့် forecast feed ကို ယခု မရနိုင်ပါ။ ထို့ကြောင့် bias မခန့်မှန်းပါ၊ တန်ဖိုးများကို ခန့်မှန်းမထည့်ပါ။",
      calendar.source,
      calendar.fetchedAt,
    );
  }

  const released = calendar.releases
    .filter((release) => {
      if (release.impact !== "High") return false;
      if (
        release.actual === null ||
        release.forecast === null ||
        !Number.isFinite(release.actual) ||
        !Number.isFinite(release.forecast)
      )
        return false;
      const time = Date.parse(release.timestamp);
      return Number.isFinite(time) && time <= nowMs + 60_000 && nowMs - time <= BIAS_LOOKBACK_MS;
    })
    .map((release) => ({ release, time: Date.parse(release.timestamp) }))
    .sort((left, right) => right.time - left.time);

  const evaluated: NewsBiasRelease[] = released.map(({ release, time }) => {
    const actual = release.actual as number;
    const forecast = release.forecast as number;
    const surprise: NewsBiasRelease["surprise"] =
      Math.abs(actual - forecast) < 1e-9 ? "inline" : actual > forecast ? "above" : "below";
    const profile = classifyRelease(release.title);
    const usdStronger =
      profile.neutral || surprise === "inline"
        ? false
        : profile.higherIsUsdPositive
          ? surprise === "above"
          : surprise === "below";
    const goldEffect: NewsBiasRelease["goldEffect"] =
      profile.neutral || surprise === "inline" ? "neutral" : usdStronger ? "bearish" : "bullish";
    const ageHours = (nowMs - time) / 3_600_000;
    const weight = ageHours <= 24 ? 1 : ageHours <= 72 ? 0.6 : 0.3;
    let note: string;
    let noteMy: string;
    if (profile.neutral) {
      note = "energy inventory data — limited direct read on gold";
      noteMy = "စွမ်းအင်သိုလှောင်မှု ဒေတာ — ရွှေအပေါ် တိုက်ရိုက်သက်ရောက်မှု နည်းသည်";
    } else if (surprise === "inline") {
      note = "matched forecast";
      noteMy = "forecast နှင့် တူညီသည်";
    } else if (profile.family === "inflation") {
      note = usdStronger
        ? "hotter inflation → firmer USD/yields, typically a headwind for gold"
        : "cooler inflation → softer USD/yields, typically supportive for gold";
      noteMy = usdStronger
        ? "ငွေကြေးဖောင်းပွမှု ပိုမြင့် → USD/yield တက်ပြီး ရွှေအတွက် အနှောင့်အယှက်"
        : "ငွေကြေးဖောင်းပွမှု လျော့ → USD/yield ကျပြီး ရွှေအတွက် အထောက်အကူ";
    } else if (profile.family === "labor") {
      note = usdStronger
        ? "tighter labor data → firmer USD, typically a headwind for gold"
        : "softer labor data → softer USD, typically supportive for gold";
      noteMy = usdStronger
        ? "အလုပ်သမားဒေတာ တင်းမာ → USD တက်ပြီး ရွှေအတွက် အနှောင့်အယှက်"
        : "အလုပ်သမားဒေတာ အားနည်း → USD ကျပြီး ရွှေအတွက် အထောက်အကူ";
    } else {
      note = usdStronger
        ? "stronger US data → firmer USD, typically a headwind for gold"
        : "weaker US data → softer USD, typically supportive for gold";
      noteMy = usdStronger
        ? "US ဒေတာ ကောင်း → USD တက်ပြီး ရွှေအတွက် အနှောင့်အယှက်"
        : "US ဒေတာ အားနည်း → USD ကျပြီး ရွှေအတွက် အထောက်အကူ";
    }
    return {
      title: release.title,
      timestamp: new Date(time).toISOString(),
      actual: formatReleaseValue(actual, release.actualText) ?? String(actual),
      forecast: formatReleaseValue(forecast, release.forecastText) ?? String(forecast),
      previous: formatReleaseValue(release.previous ?? null, release.previousText ?? null),
      surprise,
      goldEffect,
      weight,
      note,
      noteMy,
    };
  });

  const score = round(
    evaluated.reduce(
      (sum, item) =>
        sum +
        item.weight * (item.goldEffect === "bullish" ? 1 : item.goldEffect === "bearish" ? -1 : 0),
      0,
    ),
    2,
  );
  const bias: NewsBiasDirection =
    evaluated.length === 0
      ? "neutral"
      : score >= 0.5
        ? "bullish"
        : score <= -0.5
          ? "bearish"
          : "neutral";
  const label =
    bias === "bullish"
      ? "Bullish for gold"
      : bias === "bearish"
        ? "Bearish for gold"
        : "Neutral for gold";
  const labelMy =
    bias === "bullish"
      ? "ရွှေအတွက် Bullish"
      : bias === "bearish"
        ? "ရွှေအတွက် Bearish"
        : "ရွှေအတွက် Neutral";

  const top = evaluated.slice(0, BIAS_MAX_RELEASES);
  const cited = evaluated.slice(0, 3);
  const remaining = evaluated.length - cited.length;
  const remainingEn =
    remaining > 0 ? `; plus ${remaining} more release${remaining === 1 ? "" : "s"}` : "";
  const citedEn =
    cited
      .map((item) => `${item.title} ${item.actual} vs ${item.forecast} forecast (${item.note})`)
      .join("; ") + remainingEn;
  const citedMy =
    cited
      .map(
        (item) =>
          `${item.title} — actual ${item.actual} / forecast ${item.forecast} (${item.noteMy})`,
      )
      .join("; ") + (remaining > 0 ? `; နောက်ထပ် ${remaining} ခု` : "");
  const scoreText = `${score > 0 ? "+" : ""}${score.toFixed(2)}`;
  let reason: string;
  let reasonMy: string;
  if (evaluated.length === 0) {
    reason =
      "Neutral for gold — no released high-impact USD event with both actual and forecast is available in the last 5 days, so no directional bias is inferred. No values are assumed.";
    reasonMy =
      "ရွှေအတွက် Neutral — လွန်ခဲ့သော ၅ ရက်အတွင်း actual နှင့် forecast နှစ်ခုလုံးရှိသော ထွက်ပြီး high-impact USD သတင်း မရှိသဖြင့် ဦးတည်ချက် bias မခန့်မှန်းပါ။ တန်ဖိုးများကို ခန့်မှန်းမထည့်ပါ။";
  } else {
    const offsetting =
      bias === "neutral" && evaluated.some((item) => item.goldEffect !== "neutral");
    const lead =
      bias === "neutral"
        ? offsetting
          ? "Neutral for gold — offsetting surprises: "
          : "Neutral for gold — "
        : `${label} — `;
    reason = `${lead}${evaluated.length} released high-impact USD ${evaluated.length === 1 ? "event" : "events"} in the last 5 days: ${citedEn}. Net score ${scoreText}. ${NEWS_BIAS_DISCLAIMER}`;
    reasonMy = `${labelMy} — လွန်ခဲ့သော ၅ ရက်အတွင်း ထွက်ရှိခဲ့သော high-impact USD သတင်း ${evaluated.length} ခု၏ actual နှင့် forecast နှိုင်းယှဉ်ချက် — ${citedMy}။ Net score ${scoreText}။ ${NEWS_BIAS_DISCLAIMER_MY}`;
  }

  let scenario: string | null = null;
  let scenarioMy: string | null = null;
  const activePlans = input.plans?.active ?? [];
  if (activePlans.length > 0) {
    const preferred = bias === "bullish" ? "BUY" : bias === "bearish" ? "SELL" : null;
    const plan =
      (preferred ? activePlans.find((item) => item.direction === preferred) : undefined) ??
      activePlans[0]!;
    const buy = plan.direction === "BUY";
    const zoneText = `${fmtPrice(plan.zone.low)}–${fmtPrice(plan.zone.high)}`;
    const prefix =
      bias === "bullish"
        ? "Bullish scenario"
        : bias === "bearish"
          ? "Bearish scenario"
          : "Neutral-bias scenario";
    const prefixMy =
      bias === "bullish"
        ? "Bullish အတွေးအမြင်"
        : bias === "bearish"
          ? "Bearish အတွေးအမြင်"
          : "Neutral bias အတွေးအမြင်";
    scenario = `${prefix}: from the ${zoneText} ${buy ? "buy" : "sell"} zone, price may move toward ${fmtPrice(plan.takeProfit)} (TP at 1:${plan.riskReward}); a ${timeframe} candle close ${buy ? "below" : "above"} ${fmtPrice(plan.stopLoss)} invalidates the scenario. Scenario, not a guarantee.`;
    scenarioMy = `${prefixMy} — ${zoneText} ${buy ? "buy" : "sell"} zone မှ ${fmtPrice(plan.takeProfit)} သို့ ရွေ့နိုင်သည် (TP 1:${plan.riskReward})။ ${timeframe} candle သည် ${fmtPrice(plan.stopLoss)} ${buy ? "အောက်" : "အထက်"} ပိတ်ပါက ဤအခြေအနေ ပျက်ပြယ်မည်။ ခန့်မှန်းချက်သာဖြစ်ပြီး အာမခံချက် မဟုတ်ပါ။`;
  }

  const upcoming = calendar.releases
    .filter((release) => release.impact === "High" && Date.parse(release.timestamp) > nowMs)
    .sort((left, right) => Date.parse(left.timestamp) - Date.parse(right.timestamp))[0];
  let nextEvent: NewsEvent | null = upcoming
    ? {
        title: upcoming.title,
        impact: "High",
        timestamp: upcoming.timestamp,
        kind: "calendar",
      }
    : null;
  if (!nextEvent && input.nextEvent && Date.parse(input.nextEvent.timestamp) > nowMs) {
    nextEvent = input.nextEvent;
  }

  return {
    bias,
    label,
    labelMy,
    score,
    releases: top,
    reason,
    reasonMy,
    scenario,
    scenarioMy,
    nextEvent,
    ...rule,
    source: calendar.source,
    fetchedAt: calendar.fetchedAt,
    available: true,
    disclaimer: NEWS_BIAS_DISCLAIMER,
    disclaimerMy: NEWS_BIAS_DISCLAIMER_MY,
  };
}

export function buildScannerInsights(input: {
  candles: MarketCandle[];
  analysis: ScannerAnalysis;
  timeframe: ScannerTimeframe;
  previousDay?: PreviousDayLevels | null;
  liveSpot?: number | null;
  liveSpotSource?: string | null;
  calendar?: CalendarSnapshot | null;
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

  const spot =
    typeof input.liveSpot === "number" && Number.isFinite(input.liveSpot) && input.liveSpot > 0
      ? input.liveSpot
      : last.close;
  const spotSource =
    input.liveSpotSource ?? "Latest completed candle close (live spot unavailable)";
  const priceBars = candles.map((candle) => ({ high: candle.high, low: candle.low }));
  const keyLevels = buildKeyLevelsPanel({
    candles: priceBars,
    atr,
    spot,
    previousDay: input.previousDay ?? null,
    profile: { poc: profile.poc, vah: profile.vah, val: profile.val, lvn: profile.lvn },
    source: "Spot-adjusted candles, volume profile and previous daily candle",
  });
  const pause = !analysis.checks.sessionOpen
    ? {
        reason:
          "Entries are paused: the gold market is closed or outside the configured liquid sessions.",
        reasonMy:
          "ရွှေဈေးကွက် ပိတ်ထားချိန် သို့မဟုတ် သတ်မှတ်ထားသော liquid session ပြင်ပတွင် ရှိနေသဖြင့် အဝင်အသစ်များကို ခေတ္တရပ်ထားသည်။",
      }
    : !analysis.checks.dataFresh
      ? {
          reason: "Entries are paused: the latest candle is outside the freshness window.",
          reasonMy:
            "နောက်ဆုံး candle သည် freshness window ပြင်ပတွင် ရှိနေသဖြင့် အဝင်အသစ်များကို ခေတ္တရပ်ထားသည်။",
        }
      : !analysis.checks.newsClear
        ? {
            reason: analysis.news.stale
              ? "Entries are paused: the USD news feed is stale, so the news gate fails closed."
              : "Entries are paused: no new entries from 30 min before to 30 min after a high-impact USD release — wait for the window to pass.",
            reasonMy: analysis.news.stale
              ? "USD သတင်း feed နောက်ကျနေသဖြင့် news gate ပိတ်ထားပြီး အဝင်အသစ်များကို ခေတ္တရပ်ထားသည်။"
              : "အရေးကြီးသော USD သတင်းထွက်မီ မိနစ် ၃၀ မှ ထွက်ပြီး မိနစ် ၃၀ အတွင်း အဝင်အသစ် မပြုလုပ်ရ — သတင်းအချိန်ကုန်သည်အထိ စောင့်ပါ။",
          }
        : !analysis.checks.volatilityValid
          ? {
              reason: "Entries are paused: ATR is outside the scanner’s operating range.",
              reasonMy:
                "ATR သည် သတ်မှတ်ထားသော အပိုင်းအခြားပြင်ပတွင် ရှိနေသဖြင့် အဝင်အသစ်များကို ခေတ္တရပ်ထားသည်။",
            }
          : { reason: null, reasonMy: null };
  const limitPlans = buildLimitPlans({
    candles: priceBars,
    atr,
    spot,
    timeframe,
    now: new Date(analysis.checkedAt),
    keyLevels,
    spotSource,
    entriesPausedReason: pause.reason,
    entriesPausedReasonMy: pause.reasonMy,
  });
  const newsBias = buildNewsBias({
    calendar: input.calendar ?? null,
    now: new Date(analysis.checkedAt),
    nextEvent: analysis.news.event,
    timeframe,
    plans: limitPlans,
  });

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
  const restingBuyZones = keyLevels.zones.filter((zone) => zone.side === "buy");
  const restingSellZones = keyLevels.zones.filter((zone) => zone.side === "sell");
  const restingLiquidityText = `Resting liquidity: buy-side above ${restingBuyZones.length ? restingBuyZones.map((zone) => `${zone.label} ${fmtPrice(zone.price)}`).join(", ") : "none mapped"}; sell-side below ${restingSellZones.length ? restingSellZones.map((zone) => `${zone.label} ${fmtPrice(zone.price)}`).join(", ") : "none mapped"}.`;
  const restingLiquidityTextMy = `အနားယူနေသော liquidity — buy-side (အထက်): ${restingBuyZones.length ? restingBuyZones.map((zone) => `${zone.label} ${fmtPrice(zone.price)}`).join(", ") : "မတွေ့ပါ"}; sell-side (အောက်): ${restingSellZones.length ? restingSellZones.map((zone) => `${zone.label} ${fmtPrice(zone.price)}`).join(", ") : "မတွေ့ပါ"}။`;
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
      text: `POC ${fmtPrice(volumeProfilePanel.poc)} · VAH ${fmtPrice(volumeProfilePanel.vah)} · VAL ${fmtPrice(volumeProfilePanel.val)} · LVN ${volumeProfilePanel.lvn === null ? "not resolved" : fmtPrice(volumeProfilePanel.lvn)}. Prior swing high ${fmtPrice(swingHigh)} / swing low ${fmtPrice(swingLow)}; swing points ${keyLevels.swingHighs.map(fmtPrice).join(", ") || "none above"} / ${keyLevels.swingLows.map(fmtPrice).join(", ") || "none below"}. Equal highs ${keyLevels.equalHighs === null ? "none mapped" : `${fmtPrice(keyLevels.equalHighs)} (${keyLevels.equalHighTouches} touches)`} · equal lows ${keyLevels.equalLows === null ? "none mapped" : `${fmtPrice(keyLevels.equalLows)} (${keyLevels.equalLowTouches} touches)`}. Previous day high ${keyLevels.prevDayHigh === null ? "unavailable" : fmtPrice(keyLevels.prevDayHigh)} / low ${keyLevels.prevDayLow === null ? "unavailable" : fmtPrice(keyLevels.prevDayLow)}.`,
      titleMy: "အဓိက Level များ",
      textMy: `POC ${fmtPrice(volumeProfilePanel.poc)} · VAH ${fmtPrice(volumeProfilePanel.vah)} · VAL ${fmtPrice(volumeProfilePanel.val)} · LVN ${volumeProfilePanel.lvn === null ? "မတွက်ချက်ရသေးပါ" : fmtPrice(volumeProfilePanel.lvn)}။ ယခင် swing high ${fmtPrice(swingHigh)} / swing low ${fmtPrice(swingLow)}၊ swing point များ ${keyLevels.swingHighs.map(fmtPrice).join(", ") || "မရှိ"} / ${keyLevels.swingLows.map(fmtPrice).join(", ") || "မရှိ"}။ Equal highs ${keyLevels.equalHighs === null ? "မတွေ့ပါ" : `${fmtPrice(keyLevels.equalHighs)} (${keyLevels.equalHighTouches} ကြိမ်)`} · equal lows ${keyLevels.equalLows === null ? "မတွေ့ပါ" : `${fmtPrice(keyLevels.equalLows)} (${keyLevels.equalLowTouches} ကြိမ်)`}။ မနေ့ high ${keyLevels.prevDayHigh === null ? "မရနိုင်ပါ" : fmtPrice(keyLevels.prevDayHigh)} / low ${keyLevels.prevDayLow === null ? "မရနိုင်ပါ" : fmtPrice(keyLevels.prevDayLow)}။`,
    },
    {
      key: "liquidity",
      title: "Liquidity",
      text: `${restingLiquidityText} ${liquidityText} Latest candle range ${fmtPrice(last.high - last.low)} against ATR ${fmtPrice(atr)}.`,
      titleMy: "Liquidity",
      textMy: `${restingLiquidityTextMy} ${liquidityTextMy} နောက်ဆုံး candle range ${fmtPrice(last.high - last.low)}၊ ATR ${fmtPrice(atr)}။`,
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
    limitPlans,
  });

  return { panels, waitPlans, analysisSections, mentorBurmese, keyLevels, limitPlans, newsBias };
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
  limitPlans: LimitPlans;
}): string {
  const { analysis, timeframe, waitPlans, limitPlans } = input;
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
  const limitNote = limitPlans.active.length
    ? ` Limit plan — ${limitPlans.active
        .map(
          (plan) =>
            `${plan.direction === "BUY" ? "Buy Limit" : "Sell Limit"} ${fmtPrice(plan.zone.low)}–${fmtPrice(plan.zone.high)} (Entry ${fmtPrice(plan.entry)}, SL ${fmtPrice(plan.stopLoss)}, TP ${fmtPrice(plan.takeProfit)}, R:R 1:${plan.riskReward})`,
        )
        .join(
          " / ",
        )}။ ဈေးသည် zone ကို ဖြတ်သွားပါက limit plan ကို ချန်လှပ်ထားသည်။ ဤသည်မှာ ခန့်မှန်းချက်သာဖြစ်ပြီး အာမခံချက် မဟုတ်ပါ။`
    : "";
  return `ယခုအချိန်တွင် စောင့်ရန် (WAIT) သင့်ပါသည်။ ${burmeseWaitReason(analysis)} BUY အတွက် ${timeframe} candle သည် ${fmtPrice(waitPlans.buy.breakout.level)} အထက် ပိတ်ရမည် (သို့) ${fmtPrice(waitPlans.buy.reclaim.level)} ကို Liquidity sweep လုပ်ပြီး ပြန်တက်ပိတ်ရမည်။ SELL အတွက် ${timeframe} candle သည် ${fmtPrice(waitPlans.sell.breakout.level)} အောက် ပိတ်ရမည် (သို့) ${fmtPrice(waitPlans.sell.reclaim.level)} ကို Liquidity sweep လုပ်ပြီး ပြန်ကျပိတ်ရမည်။ ကိုက်ညီမှု မရှိလျှင် အရောင်းအဝယ် မလုပ်ပါနှင့်။${limitNote}`;
}
