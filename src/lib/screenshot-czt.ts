import { z } from "zod";
import {
  buildKeyLevelsPanel,
  buildLimitPlans,
  buildScreenshotUnverifiedBias,
  frameCode,
  timeframeSeconds,
  type AnalysisSection,
  type KeyLevelsPanel,
  type LimitPlans,
  type MarketCandle,
  type ScannerScanResponse,
  type ScannerTimeframe,
} from "@/lib/scanner-analysis";

export const SCREENSHOT_ESTIMATE_LABEL = "Screenshot estimate";
export const SCREENSHOT_EXPIRY_CANDLES = 2;

export const screenshotCandleSchema = z
  .object({
    open: z.number().finite().positive().max(1_000_000),
    high: z.number().finite().positive().max(1_000_000),
    low: z.number().finite().positive().max(1_000_000),
    close: z.number().finite().positive().max(1_000_000),
  })
  .strict();

const screenshotSwingLevelsSchema = z
  .array(z.number().finite().positive().max(1_000_000))
  .max(8)
  .nullable()
  .optional();

export const screenshotReadSchema = z
  .object({
    readable: z.boolean(),
    symbol: z.string().max(80).nullable(),
    timeframe: z.string().max(24).nullable(),
    price: z.number().finite().positive().max(1_000_000).nullable(),
    swingHighs: screenshotSwingLevelsSchema,
    swingLows: screenshotSwingLevelsSchema,
    candles: z.array(screenshotCandleSchema).max(80),
    notes: z.array(z.string().max(240)).max(6).nullable(),
  })
  .strict();

export type ScreenshotCandle = z.infer<typeof screenshotCandleSchema>;
export type ScreenshotRead = z.infer<typeof screenshotReadSchema>;

export type ScreenshotMarketAnalysis = {
  trend: "bullish" | "bearish" | "ranging" | "unclear";
  trendText: string;
  trendTextMy: string;
  levelsText: string;
  levelsTextMy: string;
  liquidityText: string;
  liquidityTextMy: string;
  waitFor: string;
  waitForMy: string;
  swingHighs: number[];
  swingLows: number[];
};

export type ScreenshotVerifiableChecks = {
  imageReadable: boolean;
  symbolMatches: boolean;
  timeframeMatches: boolean;
  priceConfirmed: boolean;
  priceConsistent: boolean;
  volatilityValid: boolean;
  trigger: boolean;
  sweep: boolean;
  riskRewardValid: boolean;
  cvdAligned: boolean;
};

export type ScreenshotEstimateMeta = {
  label: typeof SCREENSHOT_ESTIMATE_LABEL;
  requestedTimeframe: ScannerTimeframe;
  symbol: string | null;
  symbolMatches: boolean;
  timeframe: ScannerTimeframe | null;
  timeframeMatches: boolean;
  readPrice: number | null;
  confirmedPrice: number | null;
  priceConfirmed: boolean;
  expiresAt: string;
  expiresAfterCandles: typeof SCREENSHOT_EXPIRY_CANDLES;
  candlesRead: number;
  issues: string[];
  unverified: string[];
  checks: ScreenshotVerifiableChecks;
  read: ScreenshotRead;
  market?: ScreenshotMarketAnalysis;
};

export type ScreenshotScanResponse = ScannerScanResponse & {
  screenshot: ScreenshotEstimateMeta;
};

const round = (value: number, digits = 2) => Number(value.toFixed(digits));
const priceFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const fmt = (value: number) => priceFormat.format(value);

const TIMEFRAME_ALIASES: Record<string, ScannerTimeframe> = {
  "1": "1M",
  "1M": "1M",
  M1: "1M",
  "3": "3M",
  "3M": "3M",
  M3: "3M",
  "5": "5M",
  "5M": "5M",
  M5: "5M",
  "15": "15M",
  "15M": "15M",
  M15: "15M",
  "60": "1H",
  "1H": "1H",
  H1: "1H",
  "60M": "1H",
  "240": "4H",
  "4H": "4H",
  H4: "4H",
  D: "1D",
  "1D": "1D",
  "1DAY": "1D",
  "24H": "1D",
};

export function normalizeScreenshotSymbol(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const compact = raw.toUpperCase().replace(/[^A-Z]/g, "");
  if (!compact) return null;
  // Accept exchange-prefixed tickers such as OANDA:XAUUSD or XAU/USD, but only XAUUSD itself.
  if (compact.endsWith("XAUUSD") || compact === "XAUUSD") return "XAUUSD";
  return compact.slice(0, 24);
}

export function normalizeScreenshotTimeframe(
  raw: string | null | undefined,
): ScannerTimeframe | null {
  if (!raw) return null;
  const compact = raw.toUpperCase().replace(/[^0-9A-Z]/g, "");
  return TIMEFRAME_ALIASES[compact] ?? null;
}

/** A screenshot estimate is valid for the next two candles of the scanned timeframe. */
export function screenshotExpiresAt(checkedAt: string | Date, timeframe: ScannerTimeframe): string {
  const base = typeof checkedAt === "string" ? Date.parse(checkedAt) : checkedAt.getTime();
  const start = Number.isFinite(base) ? base : Date.now();
  return new Date(
    start + SCREENSHOT_EXPIRY_CANDLES * timeframeSeconds[timeframe] * 1000,
  ).toISOString();
}

export function screenshotRemainingMs(expiresAt: string, now = Date.now()): number {
  const target = Date.parse(expiresAt);
  return Number.isFinite(target) ? Math.max(0, target - now) : 0;
}

function averageTrueRange(candles: ScreenshotCandle[], period = 14): number {
  const recent = candles.slice(-(period + 1));
  let sum = 0;
  for (let index = 1; index < recent.length; index += 1) {
    const candle = recent[index]!;
    const previousClose = recent[index - 1]!.close;
    sum += Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - previousClose),
      Math.abs(candle.low - previousClose),
    );
  }
  return recent.length > 1 ? sum / (recent.length - 1) : 0;
}

function validateCandles(
  raw: ScreenshotCandle[],
): { candles: ScreenshotCandle[] } | { error: string } {
  if (raw.length < 12) {
    return {
      error: `Only ${raw.length} candle${raw.length === 1 ? "" : "s"} could be read; at least 12 visible candles are required for a CZT structure check.`,
    };
  }
  const candles = raw.slice(-48);
  for (const candle of candles) {
    if (
      ![candle.open, candle.high, candle.low, candle.close].every(
        (value) => Number.isFinite(value) && value > 0,
      )
    ) {
      return { error: "Candles read from the screenshot contain invalid prices." };
    }
    if (
      candle.high < Math.max(candle.open, candle.close) ||
      candle.low > Math.min(candle.open, candle.close)
    ) {
      return {
        error:
          "Candles read from the screenshot are inconsistent: wicks do not enclose the candle body.",
      };
    }
    if (candle.high <= candle.low) {
      return { error: "Candles read from the screenshot have no visible range." };
    }
    if (candle.low < 200 || candle.high > 20_000) {
      return {
        error:
          "Candle prices are outside the plausible XAUUSD range, so the image cannot be trusted.",
      };
    }
  }
  return { candles };
}

const signedPercent = (value: number) => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(2)}%`;

function sanitizeSwingLevels(
  raw: unknown,
  visibleLow: number,
  visibleHigh: number,
  atr: number,
  order: "desc" | "asc",
): number[] {
  if (!Array.isArray(raw) || atr <= 0 || !(visibleHigh > visibleLow)) return [];
  const tolerance = Math.max(atr * 0.5, visibleHigh * 0.0005);
  const seen = new Set<number>();
  const accepted: number[] = [];
  for (const item of raw) {
    if (typeof item !== "number" || !Number.isFinite(item)) continue;
    // A swing level the model reports outside the visible chart range cannot be verified.
    if (item < visibleLow - tolerance || item > visibleHigh + tolerance) continue;
    const value = round(item, 2);
    if (seen.has(value)) continue;
    seen.add(value);
    accepted.push(value);
  }
  accepted.sort((left, right) => (order === "desc" ? right - left : left - right));
  return accepted.slice(0, 4);
}

function trendFromCandles(
  candles: ScreenshotCandle[],
  atr: number,
): ScreenshotMarketAnalysis["trend"] {
  if (candles.length < 12 || atr <= 0) return "unclear";
  const recent = candles.slice(-24);
  const closes = recent.map((candle) => candle.close);
  const count = closes.length;
  const meanX = (count - 1) / 2;
  const meanY = closes.reduce((sum, value) => sum + value, 0) / count;
  let covariance = 0;
  let variance = 0;
  for (let index = 0; index < count; index += 1) {
    covariance += (index - meanX) * (closes[index]! - meanY);
    variance += (index - meanX) ** 2;
  }
  const slope = variance > 0 ? covariance / variance : 0;
  const moveInAtr = (slope * (count - 1)) / atr;
  const half = Math.floor(recent.length / 2);
  const firstHalf = recent.slice(0, half);
  const secondHalf = recent.slice(recent.length - half);
  const priorHigh = Math.max(...firstHalf.map((candle) => candle.high));
  const priorLow = Math.min(...firstHalf.map((candle) => candle.low));
  const recentHigh = Math.max(...secondHalf.map((candle) => candle.high));
  const recentLow = Math.min(...secondHalf.map((candle) => candle.low));
  const higherHigh = recentHigh > priorHigh;
  const higherLow = recentLow > priorLow;
  const lowerHigh = recentHigh < priorHigh;
  const lowerLow = recentLow < priorLow;
  if (moveInAtr >= 0.85 && !(lowerHigh && lowerLow)) return "bullish";
  if (moveInAtr <= -0.85 && !(higherHigh && higherLow)) return "bearish";
  if (higherHigh && higherLow) return "bullish";
  if (lowerHigh && lowerLow) return "bearish";
  return "ranging";
}

function equalLevelClusters(
  candles: ScreenshotCandle[],
  atr: number,
): { equalHighs: number | null; equalLows: number | null } {
  if (candles.length < 6 || atr <= 0) return { equalHighs: null, equalLows: null };
  // The latest candle is excluded: a swept extreme is liquidity already taken, not resting.
  const prior = candles.slice(0, -1);
  const tolerance = atr * 0.18;
  const highs = prior.map((candle) => candle.high);
  const lows = prior.map((candle) => candle.low);
  const maxHigh = Math.max(...highs);
  const minLow = Math.min(...lows);
  const highCluster = highs.filter((value) => Math.abs(value - maxHigh) <= tolerance);
  const lowCluster = lows.filter((value) => Math.abs(value - minLow) <= tolerance);
  return {
    equalHighs:
      highCluster.length >= 2
        ? round(highCluster.reduce((sum, value) => sum + value, 0) / highCluster.length, 2)
        : null,
    equalLows:
      lowCluster.length >= 2
        ? round(lowCluster.reduce((sum, value) => sum + value, 0) / lowCluster.length, 2)
        : null,
  };
}

export function evaluateScreenshotCzt(input: {
  read: ScreenshotRead;
  requestedTimeframe: ScannerTimeframe;
  now?: Date;
  cvdBias?: "bullish" | "bearish" | "neutral";
  confirmedPrice?: number | null;
}): ScreenshotScanResponse {
  const now = input.now ?? new Date();
  const checkedAt = now.toISOString();
  const timeframe = input.requestedTimeframe;
  const read = input.read;
  const notes = (read.notes ?? []).slice(0, 6);
  const symbol = normalizeScreenshotSymbol(read.symbol);
  const readTimeframe = normalizeScreenshotTimeframe(read.timeframe);
  const symbolMatches = symbol === "XAUUSD";
  const timeframeMatches = readTimeframe === timeframe;
  const confirmedPrice =
    typeof input.confirmedPrice === "number" &&
    Number.isFinite(input.confirmedPrice) &&
    input.confirmedPrice > 0
      ? input.confirmedPrice
      : null;
  const priceConfirmed = confirmedPrice !== null;
  const expiresAt = screenshotExpiresAt(now, timeframe);
  const unverified = [
    "Exchange volume and volume-delta pressure",
    "CVD / L2 order flow",
    "Live USD news calendar",
    "Real-time session liquidity",
  ];

  const baseChecks: ScreenshotVerifiableChecks = {
    imageReadable: read.readable,
    symbolMatches,
    timeframeMatches,
    priceConfirmed,
    priceConsistent: false,
    volatilityValid: false,
    trigger: false,
    sweep: false,
    riskRewardValid: false,
    cvdAligned: true,
  };

  const candleResult = validateCandles(read.candles);
  const candles = "candles" in candleResult ? candleResult.candles : [];
  const metaCandlesRead = read.candles.length;

  const issues: string[] = [];
  if (!read.readable) {
    issues.push("The image could not be read confidently as a TradingView candlestick chart.");
  }
  if (!symbolMatches) {
    issues.push(
      symbol
        ? `The screenshot shows ${symbol}, not XAUUSD.`
        : "The symbol could not be read from the screenshot header, so XAUUSD is not verified.",
    );
  }
  if (!timeframeMatches) {
    issues.push(
      readTimeframe
        ? `The screenshot timeframe is ${readTimeframe}, which does not match the selected ${timeframe} page.`
        : `The timeframe could not be read from the screenshot, so it cannot be matched to ${timeframe}.`,
    );
  }
  if ("error" in candleResult) issues.push(candleResult.error);

  let atr = 0;
  let atrPercent = 0;
  const last: ScreenshotCandle | null = candles.at(-1) ?? null;
  if (last && candles.length >= 12) {
    atr = averageTrueRange(candles);
    atrPercent = last.close > 0 ? (atr / last.close) * 100 : 0;
  }

  const hasReadPrice = read.price !== null && read.price > 0;
  if (!hasReadPrice && confirmedPrice === null) {
    issues.push("The latest price could not be read from the price axis. No price was assumed.");
  }
  if (last && candles.length >= 12) {
    const atrFloor = Math.max(atr, last.close * 0.0004);
    let priceIssue = false;
    if (hasReadPrice) {
      const tolerance = Math.max(atrFloor * 2.5, last.close * 0.0015);
      if (Math.abs(read.price! - last.close) > tolerance) {
        priceIssue = true;
        issues.push(
          `The AI-read price ${fmt(read.price!)} does not match the latest visible candle close ${fmt(last.close)}; the read is inconsistent, so no signal is issued.`,
        );
      } else if (atr > 0) {
        baseChecks.priceConsistent = true;
      }
    }
    if (confirmedPrice !== null) {
      const visibleLow = Math.min(...candles.map((candle) => candle.low));
      const visibleHigh = Math.max(...candles.map((candle) => candle.high));
      const confirmedTolerance = Math.max(confirmedPrice * 0.0015, atrFloor);
      if (
        confirmedPrice < visibleLow - confirmedTolerance ||
        confirmedPrice > visibleHigh + confirmedTolerance
      ) {
        issues.push(
          `The confirmed price ${fmt(confirmedPrice)} is outside the price range visible in the screenshot (${fmt(visibleLow)} – ${fmt(visibleHigh)}).`,
        );
      } else if (!priceIssue && atr > 0) {
        baseChecks.priceConsistent = true;
      }
    }
  }
  const volatilityValid = atr > 0 && atrPercent >= 0.015 && atrPercent <= 1.25;
  baseChecks.volatilityValid = volatilityValid;

  const prior =
    candles.length >= 16
      ? candles.slice(-25, -3)
      : candles.slice(0, Math.max(1, candles.length - 3));
  const swingHigh = prior.length ? Math.max(...prior.map((candle) => candle.high)) : 0;
  const swingLow = prior.length ? Math.min(...prior.map((candle) => candle.low)) : 0;

  let sweepDown = false;
  let sweepUp = false;
  let bullishRejection = false;
  let bearishRejection = false;
  let bullishBreakout = false;
  let bearishBreakout = false;
  let touchedSupport = false;
  let touchedResistance = false;
  let bullishTrigger = false;
  let bearishTrigger = false;
  let closeLocation = 0;
  if (last && atr > 0 && prior.length) {
    const lastRange = Math.max(last.high - last.low, 0.0001);
    const body = Math.abs(last.close - last.open);
    const lowerWick = Math.min(last.open, last.close) - last.low;
    const upperWick = last.high - Math.max(last.open, last.close);
    closeLocation = (last.close - last.low) / lastRange;
    sweepDown = last.low < swingLow && last.close > swingLow;
    sweepUp = last.high > swingHigh && last.close < swingHigh;
    bullishRejection =
      last.close > last.open &&
      lowerWick >= Math.max(body * 1.1, atr * 0.12) &&
      closeLocation >= 0.62;
    bearishRejection =
      last.close < last.open &&
      upperWick >= Math.max(body * 1.1, atr * 0.12) &&
      closeLocation <= 0.38;
    touchedSupport = Math.abs(last.low - swingLow) <= atr * 0.35 || sweepDown;
    touchedResistance = Math.abs(last.high - swingHigh) <= atr * 0.35 || sweepUp;
    bullishBreakout = last.close > swingHigh && last.open <= swingHigh && body >= atr * 0.5;
    bearishBreakout = last.close < swingLow && last.open >= swingLow && body >= atr * 0.5;
    bullishTrigger = (bullishRejection && (sweepDown || touchedSupport)) || bullishBreakout;
    bearishTrigger = (bearishRejection && (sweepUp || touchedResistance)) || bearishBreakout;
  }
  const ambiguous = bullishTrigger && bearishTrigger;
  const candidate: "BUY" | "SELL" | "WAIT" = ambiguous
    ? "WAIT"
    : bullishTrigger
      ? "BUY"
      : bearishTrigger
        ? "SELL"
        : "WAIT";
  const levelReaction =
    (bullishRejection && (sweepDown || touchedSupport)) ||
    (bearishRejection && (sweepUp || touchedResistance)) ||
    bullishBreakout ||
    bearishBreakout;
  baseChecks.trigger = candidate !== "WAIT";
  baseChecks.sweep = sweepDown || sweepUp || touchedSupport || touchedResistance;

  let entry: number | null = null;
  let stopLoss: number | null = null;
  let takeProfit: number | null = null;
  let riskReward: number | null = null;
  let breakevenAt: number | null = null;
  let geometryBlock: string | null = null;
  const entryPrice = confirmedPrice ?? read.price;
  if (candidate !== "WAIT" && last && entryPrice !== null && atr > 0) {
    if (candidate === "BUY") {
      const invalidation = Math.min(last.low, swingLow);
      const stop = invalidation - atr * 0.25;
      const risk = entryPrice - stop;
      if (risk <= 0) {
        geometryBlock =
          "The read/confirmed price is not above the visible bullish invalidation level, so no BUY plan can be defined.";
      } else if (risk > atr * 4) {
        geometryBlock =
          "The stop distance implied by the visible structure is wider than 4× the screenshot ATR; wait for a cleaner entry.";
      } else {
        entry = entryPrice;
        stopLoss = stop;
        takeProfit = entryPrice + risk * 3;
        riskReward = 3;
        breakevenAt = entryPrice + risk;
      }
    } else {
      const invalidation = Math.max(last.high, swingHigh);
      const stop = invalidation + atr * 0.25;
      const risk = stop - entryPrice;
      if (risk <= 0) {
        geometryBlock =
          "The read/confirmed price is not below the visible bearish invalidation level, so no SELL plan can be defined.";
      } else if (risk > atr * 4) {
        geometryBlock =
          "The stop distance implied by the visible structure is wider than 4× the screenshot ATR; wait for a cleaner entry.";
      } else {
        entry = entryPrice;
        stopLoss = stop;
        takeProfit = entryPrice - risk * 3;
        riskReward = 3;
        breakevenAt = entryPrice - risk;
      }
    }
  }
  if (entry !== null && stopLoss !== null && takeProfit !== null && riskReward !== null) {
    const directional =
      (stopLoss < entry && takeProfit > entry) || (stopLoss > entry && takeProfit < entry);
    baseChecks.riskRewardValid = directional && riskReward >= 3;
  }
  const cvdBias = input.cvdBias && input.cvdBias !== "neutral" ? input.cvdBias : null;
  const direction = candidate !== "WAIT" ? candidate : null;
  baseChecks.cvdAligned = !cvdBias || !direction || cvdBias.toUpperCase() === direction;

  if (volatilityValid === false && candles.length >= 12 && atr > 0) {
    issues.push(
      `ATR ${fmt(atr)} (${atrPercent.toFixed(3)}% of price) is outside the scanner's operating range.`,
    );
  }
  if (
    !ambiguous &&
    levelReaction === false &&
    candles.length >= 12 &&
    atr > 0 &&
    issues.length === 0
  ) {
    issues.push(
      "No confirmed liquidity sweep, rejection or breakout is visible on the latest candle at the prior swing level.",
    );
  }
  if (ambiguous) {
    issues.push(
      "The latest candle shows conflicting bullish and bearish signals, so the image is ambiguous.",
    );
  }
  if (!baseChecks.cvdAligned && cvdBias) {
    issues.push(
      `The selected CVD bias (${cvdBias}) conflicts with the visible ${candidate} structure.`,
    );
  }
  if (geometryBlock) issues.push(geometryBlock);
  if (priceConfirmed === false && issues.length === 0) {
    // Confirmation is requested in the UI; it does not block a read, but it is never shown as passed.
  }

  const actionable = issues.length === 0 && baseChecks.riskRewardValid && baseChecks.trigger;
  const verdict: "BUY" | "SELL" | "WAIT" = actionable ? (candidate as "BUY" | "SELL") : "WAIT";

  const confidenceGates = [
    baseChecks.imageReadable,
    baseChecks.symbolMatches,
    baseChecks.timeframeMatches,
    baseChecks.priceConsistent,
    baseChecks.priceConfirmed,
    baseChecks.volatilityValid,
    baseChecks.trigger,
    baseChecks.sweep,
    baseChecks.riskRewardValid,
    baseChecks.cvdAligned,
  ];
  let confidence = Math.round(
    (confidenceGates.filter(Boolean).length / confidenceGates.length) * 100,
  );
  if (!read.readable) confidence = 0;
  else if (!symbolMatches || !timeframeMatches) confidence = Math.min(confidence, 10);
  else if (!actionable) confidence = Math.min(confidence, 40);

  const finalLevels =
    verdict === "WAIT"
      ? { entry: null, stopLoss: null, takeProfit: null, riskReward: null }
      : {
          entry: entry === null ? null : round(entry, 2),
          stopLoss: stopLoss === null ? null : round(stopLoss, 2),
          takeProfit: takeProfit === null ? null : round(takeProfit, 2),
          riskReward,
        };

  const blockingReasons = [...issues];
  if (verdict === "WAIT" && blockingReasons.length === 0) {
    blockingReasons.push("The verifiable screenshot CZT rules did not produce a confirmed setup.");
  }
  const reason =
    verdict === "WAIT"
      ? (blockingReasons[0] ??
        "WAIT — the screenshot estimate did not pass the verifiable CZT rules.")
      : `${verdict} screenshot CZT setup: visible liquidity reaction with 1:${finalLevels.riskReward} risk geometry. Volume, CVD order flow and news are not verified from the image.`;

  const priceNote =
    confirmedPrice !== null
      ? `confirmed price ${fmt(confirmedPrice)}`
      : read.price !== null
        ? `AI-read price ${fmt(read.price)} awaiting your confirmation`
        : "no price read";
  const conditionReason = last
    ? `Screenshot read (${symbol ?? "symbol unreadable"} · ${readTimeframe ?? "timeframe unreadable"}): ${candles.length} visible candles, ${priceNote}; ATR ${fmt(atr)} (${atrPercent.toFixed(3)}% of price).`
    : `Screenshot read failed: ${blockingReasons[0] ?? "the image could not be interpreted."}`;
  const zoneReason = last
    ? `Visible prior swing high ${fmt(swingHigh)} / swing low ${fmt(swingLow)}; latest candle ${fmt(last.low)} – ${fmt(last.high)}. No volume profile, POC/VAH/VAL or order-flow data is inferred from a screenshot.`
    : "No visible price levels could be mapped from the screenshot.";
  const triggerReason = ambiguous
    ? "Trigger failed: the latest candle shows conflicting directional signals."
    : bullishBreakout
      ? `Visible bullish close broke the prior swing high ${fmt(swingHigh)}.`
      : bearishBreakout
        ? `Visible bearish close broke the prior swing low ${fmt(swingLow)}.`
        : bullishRejection && (sweepDown || touchedSupport)
          ? `Visible bullish rejection candle closed at ${Math.round(closeLocation * 100)}% of its range${sweepDown ? " after sweeping the prior low" : " at the prior swing low"}.`
          : bearishRejection && (sweepUp || touchedResistance)
            ? `Visible bearish rejection candle closed at ${Math.round((1 - closeLocation) * 100)}% of its range${sweepUp ? " after sweeping the prior high" : " at the prior swing high"}.`
            : "Trigger failed: no candle-close rejection or breakout is visible at the prior swing level.";
  const macroReason =
    "Not verified from a screenshot: live USD news calendar, real-time session and exchange volume/CVD. These gates are disclosed, not assumed.";

  const visibleLow = candles.length ? Math.min(...candles.map((candle) => candle.low)) : 0;
  const visibleHigh = candles.length ? Math.max(...candles.map((candle) => candle.high)) : 0;
  const marketPrice = confirmedPrice ?? read.price ?? last?.close ?? 0;

  const timeframeSecondsValue = timeframeSeconds[timeframe];
  const lastTime = Math.floor(now.getTime() / 1000);
  const chartCandles: MarketCandle[] = candles.map((candle, index) => ({
    time: lastTime - (candles.length - 1 - index) * timeframeSecondsValue,
    open: round(candle.open, 3),
    high: round(candle.high, 3),
    low: round(candle.low, 3),
    close: round(candle.close, 3),
    // A screenshot never shows reliable volume, so none is invented.
    volume: 0,
  }));

  const readSwingHighs = sanitizeSwingLevels(read.swingHighs, visibleLow, visibleHigh, atr, "desc");
  const readSwingLows = sanitizeSwingLevels(read.swingLows, visibleLow, visibleHigh, atr, "asc");
  const trend = trendFromCandles(candles, atr);
  const { equalHighs, equalLows } = equalLevelClusters(candles, atr);
  const recentWindow = candles.slice(-24);
  const windowFirst = recentWindow[0] ?? null;
  const windowLast = recentWindow.at(-1) ?? null;
  const windowChangePct =
    windowFirst && windowLast && windowFirst.close > 0
      ? ((windowLast.close - windowFirst.close) / windowFirst.close) * 100
      : 0;
  const hasStructure = candles.length >= 12 && atr > 0 && Boolean(last);
  const priceBars = candles.map((candle) => ({ high: candle.high, low: candle.low }));
  const keyLevels: KeyLevelsPanel = buildKeyLevelsPanel({
    candles: priceBars,
    atr,
    spot: marketPrice > 0 ? marketPrice : (last?.close ?? 0),
    previousDay: null,
    profile: null,
    extraSwingHighs: readSwingHighs,
    extraSwingLows: readSwingLows,
    source: "Visible screenshot candles only (no volume profile, previous-day levels or news)",
  });
  const canMapLimitPlans =
    read.readable &&
    symbolMatches &&
    timeframeMatches &&
    hasStructure &&
    marketPrice > 0 &&
    atr > 0 &&
    candles.length >= 6;
  const limitPlans: LimitPlans = canMapLimitPlans
    ? buildLimitPlans({
        candles: priceBars,
        atr,
        spot: marketPrice,
        timeframe,
        now,
        keyLevels,
        spotSource:
          confirmedPrice !== null ? "Confirmed screenshot price" : "AI-read screenshot price",
      })
    : {
        active: [],
        skipped: [],
        expiryCandles: 2,
        entriesPausedReason: null,
        entriesPausedReasonMy: null,
        spot: round(marketPrice, 2),
        spotSource: "Screenshot price",
        checkedAt,
      };
  const newsBias = buildScreenshotUnverifiedBias(checkedAt);

  const trendText =
    trend === "unclear" || !windowFirst || !windowLast
      ? "Trend is unclear: fewer than 12 legible candles or the visible range is too small to measure, so no direction is inferred."
      : trend === "bullish"
        ? `Trend is bullish: over the last ${recentWindow.length} visible candles price moved ${signedPercent(windowChangePct)} (close ${fmt(windowFirst.close)} → ${fmt(windowLast.close)}), holding above the prior swing low ${fmt(swingLow)}.`
        : trend === "bearish"
          ? `Trend is bearish: over the last ${recentWindow.length} visible candles price moved ${signedPercent(windowChangePct)} (close ${fmt(windowFirst.close)} → ${fmt(windowLast.close)}), staying below the prior swing high ${fmt(swingHigh)}.`
          : `Trend is ranging: price moved ${signedPercent(windowChangePct)} net across the last ${recentWindow.length} visible candles and is chopping inside ${fmt(visibleLow)}–${fmt(visibleHigh)} without a sustained higher-high/higher-low or lower-high/lower-low sequence.`;
  const trendTextMy =
    trend === "unclear" || !windowFirst || !windowLast
      ? "လမ်းကြောင်းကို မသတ်မှတ်နိုင်ပါ — ဖတ်နိုင်သော candle 12 ခု မပြည့်ခြင်း သို့မဟုတ် အကွာအဝေး မလုံလောက်ခြင်းကြောင့် ဦးတည်ချက်ကို မခန့်မှန်းပါ။"
      : trend === "bullish"
        ? `လမ်းကြောင်းသည် Bullish ဖြစ်သည် — မြင်ရသော နောက်ဆုံး candle ${recentWindow.length} ခုအတွင်း ဈေးသည် ${signedPercent(windowChangePct)} ရွေ့ခဲ့ပြီး (close ${fmt(windowFirst.close)} → ${fmt(windowLast.close)})၊ ယခင် swing low ${fmt(swingLow)} အပေါ်တွင် ရပ်တည်နေသည်။`
        : trend === "bearish"
          ? `လမ်းကြောင်းသည် Bearish ဖြစ်သည် — မြင်ရသော နောက်ဆုံး candle ${recentWindow.length} ခုအတွင်း ဈေးသည် ${signedPercent(windowChangePct)} ရွေ့ခဲ့ပြီး (close ${fmt(windowFirst.close)} → ${fmt(windowLast.close)})၊ ယခင် swing high ${fmt(swingHigh)} အောက်တွင် နေသည်။`
          : `လမ်းကြောင်းသည် ဘေးတိုက် (Ranging) ဖြစ်သည် — candle ${recentWindow.length} ခုအတွင်း အသားတင် ${signedPercent(windowChangePct)} သာ ရွေ့ပြီး ${fmt(visibleLow)}–${fmt(visibleHigh)} အတွင်း ယိမ်းနေသည်။ အဆက်မပြတ် higher-high/higher-low သို့မဟုတ် lower-high/lower-low မရှိပါ။`;

  const listText = (values: number[]) => (values.length ? values.map(fmt).join(", ") : "none");
  const hasMarkedSwing = readSwingHighs.length > 0 || readSwingLows.length > 0;
  const levelsText = last
    ? `Prior swing high ${fmt(swingHigh)} / swing low ${fmt(swingLow)} measured from the visible candles. ${
        hasMarkedSwing
          ? `AI-marked swing highs: ${listText(readSwingHighs)}; AI-marked swing lows: ${listText(readSwingLows)}.`
          : "No swing levels were clearly marked in the image, so only candle-derived pivots are used."
      } Latest candle ${fmt(last.low)}–${fmt(last.high)}; visible range ${fmt(visibleLow)}–${fmt(visibleHigh)}.`
    : "No visible price levels could be mapped from the screenshot.";
  const levelsTextMy = last
    ? `မြင်ရသော candle များမှ တွက်ထားသော ယခင် swing high ${fmt(swingHigh)} / swing low ${fmt(swingLow)}။ ${
        hasMarkedSwing
          ? `AI မှတ်ထားသော swing high များ — ${listText(readSwingHighs)}; swing low များ — ${listText(readSwingLows)}။`
          : "ပုံတွင် swing level များကို ရှင်းလင်းစွာ မမှတ်ထားသဖြင့် candle မှ တွက်ထားသော pivot များကိုသာ သုံးထားသည်။"
      } နောက်ဆုံး candle ${fmt(last.low)}–${fmt(last.high)}၊ မြင်ရသော အကွာအဝေး ${fmt(visibleLow)}–${fmt(visibleHigh)}။`
    : "Screenshot မှ ဈေး level များကို မဖတ်နိုင်ပါ။";

  const restingText =
    equalHighs !== null && equalLows !== null
      ? `Resting liquidity: equal highs near ${fmt(equalHighs)} (buy-side) and equal lows near ${fmt(equalLows)} (sell-side).`
      : equalHighs !== null
        ? `Resting liquidity: equal highs near ${fmt(equalHighs)} (buy-side); no equal lows are visible.`
        : equalLows !== null
          ? `Resting liquidity: equal lows near ${fmt(equalLows)} (sell-side); no equal highs are visible.`
          : hasStructure
            ? `No equal highs or equal lows are visible; the nearest pools are the prior swing high ${fmt(swingHigh)} (buy-side) and prior swing low ${fmt(swingLow)} (sell-side).`
            : "Liquidity cannot be mapped from the image.";
  const restingTextMy =
    equalHighs !== null && equalLows !== null
      ? `အနားယူနေသော liquidity — ${fmt(equalHighs)} အနီး equal highs (buy-side) နှင့် ${fmt(equalLows)} အနီး equal lows (sell-side)။`
      : equalHighs !== null
        ? `အနားယူနေသော liquidity — ${fmt(equalHighs)} အနီး equal highs (buy-side) သာ ရှိပြီး equal lows မမြင်ရပါ။`
        : equalLows !== null
          ? `အနားယူနေသော liquidity — ${fmt(equalLows)} အနီး equal lows (sell-side) သာ ရှိပြီး equal highs မမြင်ရပါ။`
          : hasStructure
            ? `equal high/low မမြင်ရပါ။ အနီးဆုံး liquidity မှာ ယခင် swing high ${fmt(swingHigh)} (buy-side) နှင့် swing low ${fmt(swingLow)} (sell-side) ဖြစ်သည်။`
            : "ပုံမှ liquidity ကို မဖတ်နိုင်ပါ။";
  const sweepText = sweepDown
    ? `The latest candle swept the prior swing low ${fmt(swingLow)} and closed back above it, taking sell-side liquidity.`
    : sweepUp
      ? `The latest candle swept the prior swing high ${fmt(swingHigh)} and closed back below it, taking buy-side liquidity.`
      : hasStructure
        ? "The latest candle did not sweep either prior swing extreme."
        : "";
  const sweepTextMy = sweepDown
    ? `နောက်ဆုံး candle သည် ယခင် swing low ${fmt(swingLow)} ကို sweep လုပ်ပြီး အပေါ်တွင် ပြန်ပိတ်သွားသည် — sell-side liquidity ကို ယူသွားသည်။`
    : sweepUp
      ? `နောက်ဆုံး candle သည် ယခင် swing high ${fmt(swingHigh)} ကို sweep လုပ်ပြီး အောက်တွင် ပြန်ပိတ်သွားသည် — buy-side liquidity ကို ယူသွားသည်။`
      : hasStructure
        ? "နောက်ဆုံး candle သည် ယခင် swing အစွန်းနှစ်ခုကို မထိပါ။"
        : "";
  const liquidityText = `${restingText}${sweepText ? ` ${sweepText}` : ""}`;
  const liquidityTextMy = `${restingTextMy}${sweepTextMy ? ` ${sweepTextMy}` : ""}`;

  const invalidationLevel =
    candidate === "SELL"
      ? Math.max(last?.high ?? swingHigh, swingHigh)
      : Math.min(last?.low ?? swingLow, swingLow);
  let waitFor: string;
  let waitForMy: string;
  if (!read.readable) {
    waitFor =
      "WAIT — upload a clear TradingView screenshot that shows the XAUUSD ticker, the timeframe, the price axis and at least 12 candles.";
    waitForMy =
      "WAIT — XAUUSD ticker, timeframe, ဈေး axis နှင့် candle 12 ခုအထက် ရှင်းလင်းစွာ မြင်ရသော TradingView screenshot ကို တင်ပါ။";
  } else if (!symbolMatches) {
    waitFor = symbol
      ? `WAIT — the screenshot shows ${symbol}, not XAUUSD. Upload a fresh XAUUSD ${timeframe} chart; no trade plan is issued for another symbol.`
      : "WAIT — the ticker could not be read. Upload a screenshot with the XAUUSD ticker visible; no trade plan is issued without it.";
    waitForMy = symbol
      ? `WAIT — screenshot တွင် ${symbol} ဖြစ်ပြီး XAUUSD မဟုတ်ပါ။ XAUUSD ${timeframe} chart အသစ်တင်ပါ။ အခြား symbol အတွက် trade အစီအစဉ် မထုတ်ပါ။`
      : "WAIT — ticker ကို မဖတ်နိုင်ပါ။ XAUUSD ticker မြင်ရသော screenshot တင်ပါ။ ၎င်းမရှိဘဲ trade အစီအစဉ် မထုတ်ပါ။";
  } else if (!timeframeMatches) {
    waitFor = readTimeframe
      ? `WAIT — the screenshot is ${readTimeframe} but this page is set to ${timeframe}. Switch the chart to ${timeframe} or change the page timeframe, then upload again.`
      : `WAIT — the chart timeframe could not be read, so it cannot be matched to ${timeframe}. Upload a screenshot with the timeframe label visible.`;
    waitForMy = readTimeframe
      ? `WAIT — screenshot သည် ${readTimeframe} ဖြစ်ပြီး ဤစာမျက်နှာသည် ${timeframe} ဖြစ်သည်။ Chart ကို ${timeframe} သို့ ပြောင်းပါ သို့မဟုတ် စာမျက်နှာ timeframe ပြောင်းပြီး ပြန်တင်ပါ။`
      : `WAIT — chart timeframe ကို မဖတ်နိုင်သဖြင့် ${timeframe} နှင့် မတိုက်ဆိုင်နိုင်ပါ။ Timeframe label မြင်ရသော screenshot တင်ပါ။`;
  } else if (!hasStructure) {
    const blocker =
      blockingReasons[0] ?? "the visible candles are not clear enough for a trade plan.";
    waitFor = `WAIT — ${blocker} Upload a sharper screenshot showing at least 12 candles and the price axis.`;
    waitForMy = `WAIT — ${blocker} candle 12 ခုနှင့် ဈေး axis ပါသော ပိုရှင်းသည့် screenshot တင်ပါ။`;
  } else if (
    verdict !== "WAIT" &&
    entry !== null &&
    stopLoss !== null &&
    takeProfit !== null &&
    breakevenAt !== null
  ) {
    const planEntry = finalLevels.entry ?? entry;
    const planStop = finalLevels.stopLoss ?? stopLoss;
    const planTarget = finalLevels.takeProfit ?? takeProfit;
    waitFor = `${triggerReason} ${verdict} plan (Screenshot estimate): entry ${fmt(planEntry)}, SL ${fmt(planStop)}, move SL to breakeven at ${fmt(round(breakevenAt, 2))} (+1R), TP ${fmt(planTarget)} (1:${finalLevels.riskReward}). Wait for a candle close that confirms the reaction before entering; skip the plan if a candle closes back through ${fmt(invalidationLevel)}.`;
    waitForMy = `${verdict} အစီအစဉ် (Screenshot ခန့်မှန်းချက်) — Entry ${fmt(planEntry)}၊ SL ${fmt(planStop)}၊ +1R တွင် SL ကို ${fmt(round(breakevenAt, 2))} သို့ breakeven ရွှေ့ပါ၊ TP ${fmt(planTarget)} (1:${finalLevels.riskReward})။ ဝင်မည့်အခါ candle ပိတ်မှုဖြင့် reaction ကို အတည်ပြုပြီးမှ ဝင်ပါ။ candle သည် ${fmt(invalidationLevel)} ကို ပြန်ဖြတ်ပြီး ပိတ်ပါက အစီအစဉ်ကို ချန်လှပ်ပါ။`;
  } else {
    const blocker = blockingReasons[0] ?? "the verifiable CZT rules did not confirm a setup.";
    waitFor = `WAIT — wait for a confirmed candle close: BUY only if price rejects or sweeps ${fmt(swingLow)} and closes back above it, or closes above ${fmt(swingHigh)} with a strong body; SELL only if price rejects or sweeps ${fmt(swingHigh)} and closes back below it, or closes below ${fmt(swingLow)} with a strong body. Current blocker: ${blocker}`;
    waitForMy = `WAIT — candle ပိတ်မှု အတည်ပြုချက်ကို စောင့်ပါ — BUY ဝင်ရန် ဈေးသည် ${fmt(swingLow)} ကို ငြင်းပယ်/sweep ပြီး အပေါ်တွင် ပြန်ပိတ်ရမည် သို့မဟုတ် ${fmt(swingHigh)} အပေါ်တွင် ခိုင်မာသော body ဖြင့် ပိတ်ရမည်။ SELL ဝင်ရန် ${fmt(swingHigh)} ကို ငြင်းပယ်/sweep ပြီး အောက်တွင် ပြန်ပိတ်ရမည် သို့မဟုတ် ${fmt(swingLow)} အောက်တွင် ခိုင်မာသော body ဖြင့် ပိတ်ရမည်။ လက်ရှိ တားဆီးချက် — ${blocker}`;
  }

  const sectionReadText = `${symbol ?? "Symbol unreadable"} · ${readTimeframe ?? "timeframe unreadable"} · ${candles.length} candles visible · ${priceNote}. Notes: ${notes.length ? notes.join("; ") : "none"}.`;
  const sectionUnverifiedText =
    "Volume, volume-delta, CVD order flow, live USD news and real-time session cannot be verified from a screenshot. They are not treated as passed gates, and no volume or price is invented.";
  const marketAnalysis: ScreenshotMarketAnalysis = {
    trend,
    trendText,
    trendTextMy,
    levelsText,
    levelsTextMy,
    liquidityText,
    liquidityTextMy,
    waitFor,
    waitForMy,
    swingHighs: readSwingHighs,
    swingLows: readSwingLows,
  };

  const analysisSections: AnalysisSection[] = [
    {
      key: "trend",
      title: "Market trend",
      text: `${sectionReadText} ${trendText}`,
      titleMy: "ဈေးကွက် လမ်းကြောင်း",
      textMy: `${symbol ?? "Symbol မဖတ်နိုင်"} · ${readTimeframe ?? "timeframe မဖတ်နိုင်"} · candle ${candles.length} ခု မြင်ရသည် · ${priceNote}။ ${trendTextMy}`,
    },
    {
      key: "keyLevels",
      title: "Key levels",
      text: levelsText,
      titleMy: "အဓိက Level များ",
      textMy: levelsTextMy,
    },
    {
      key: "liquidity",
      title: "Liquidity",
      text: liquidityText,
      titleMy: "Liquidity",
      textMy: liquidityTextMy,
    },
    {
      key: "plan",
      title: "What to wait for",
      text: waitFor,
      titleMy: "ဘာကို စောင့်ရမည်",
      textMy: waitForMy,
    },
    {
      key: "volume",
      title: "Not verifiable",
      text: sectionUnverifiedText,
      titleMy: "အတည်ပြုမရနိုင်သည်",
      textMy:
        "Volume၊ CVD order flow၊ သတင်းနှင့် session ကို screenshot မှ အတည်မပြုနိုင်ပါ။ ထို့ကြောင့် အောင်မြင်သော gate များအဖြစ် မသတ်မှတ်ပါ၊ volume သို့မဟုတ် ဈေးကို ခန့်မှန်းမထည့်ပါ။",
    },
  ];

  const mentorNote =
    verdict === "WAIT"
      ? "Protect capital first: this screenshot estimate failed a verifiable CZT rule or could not be read confidently. Upload a fresh screenshot after the next candle closes. This is not a prediction."
      : `Screenshot estimate only: price was read by AI vision${priceConfirmed ? " and confirmed by you" : " and is still awaiting your confirmation"}. Keep risk at the planned stop, move the stop to breakeven at +1R, and let the 3R target run. Expires after 2 × ${timeframe} candles. This is a rules-based checklist, not a prediction.`;
  const mentorBurmese =
    verdict === "WAIT"
      ? `WAIT — screenshot ခန့်မှန်းချက်သည် အတည်ပြုနိုင်သော CZT စည်းမျဉ်း မအောင်မြင်ခြင်း သို့မဟုတ် ပုံကို ရှင်းရှင်းလင်းလင်း မဖတ်နိုင်ခြင်းကြောင့် စောင့်ရန်ဖြစ်သည်။ နောက်ထပ် candle ပိတ်ပြီးနောက် screenshot အသစ်တင်ပါ။ ဤသည်မှာ ခန့်မှန်းချက်မဟုတ်ပါ။`
      : `${verdict} — Screenshot ခန့်မှန်းချက်သာဖြစ်သည်။ Entry ${fmt(finalLevels.entry ?? 0)}၊ SL ${fmt(finalLevels.stopLoss ?? 0)}၊ TP ${fmt(finalLevels.takeProfit ?? 0)} (R:R 1:${finalLevels.riskReward})။ ဈေးကို AI vision မှ ဖတ်ပြီး${priceConfirmed ? " သင်အတည်ပြုထားသည်" : " သင့်အတည်ပြုချက် စောင့်နေသည်"}။ ${timeframe} candle ၂ ခုအတွင်းသာ သက်တမ်းရှိသည်။ စည်းမျဉ်းအတိုင်းသာ ဝင်ပါ၊ အာမခံချက် မဟုတ်ပါ။`;

  return {
    verdict,
    confidence,
    reason,
    blockingReasons,
    mentorNote,
    checkedAt,
    reasoning: {
      condition: conditionReason,
      zone: zoneReason,
      trigger: triggerReason,
      macro: macroReason,
    },
    execution: {
      breakevenAt: breakevenAt === null ? null : round(breakevenAt, 2),
      trailRule:
        "At +1R, move SL to breakeven; at +2R, trail behind the last confirmed structure only after a candle close.",
    },
    context: {
      requestedTimeframe: timeframe,
      requestedSession: null,
      activeSession: "Screenshot (not verified)",
      cvdBias: input.cvdBias ?? null,
    },
    market: {
      price: round(marketPrice, 2),
      source:
        "TradingView screenshot · AI vision read · Screenshot estimate (price-only, no volume)",
      candleAt: checkedAt,
      timeframe: frameCode[timeframe],
      atr: round(atr, 2),
      atrPercent: round(atrPercent, 3),
      poc: round((visibleHigh + visibleLow) / 2, 2),
      vah: round(visibleHigh, 2),
      val: round(visibleLow, 2),
      lvn: null,
      swingHigh: round(swingHigh, 2),
      swingLow: round(swingLow, 2),
      cvdProxy: 0,
      volumeDeltaProxy: 0,
      stale: false,
      delayed: false,
    },
    checks: {
      sessionOpen: false,
      dataFresh: read.readable,
      volatilityValid,
      trigger: baseChecks.trigger,
      sweep: baseChecks.sweep,
      volumeAligned: false,
      cvdAligned: baseChecks.cvdAligned,
      riskRewardValid: baseChecks.riskRewardValid,
      newsClear: false,
      newsCaution: false,
    },
    levels: finalLevels,
    news: { fetchedAt: checkedAt, stale: false, event: null },
    mode: "screenshot",
    candles: chartCandles,
    analysisSections,
    mentorBurmese,
    keyLevels,
    limitPlans,
    newsBias,
    screenshot: {
      label: SCREENSHOT_ESTIMATE_LABEL,
      requestedTimeframe: timeframe,
      symbol,
      symbolMatches,
      timeframe: readTimeframe,
      timeframeMatches,
      readPrice: read.price,
      confirmedPrice,
      priceConfirmed,
      expiresAt,
      expiresAfterCandles: SCREENSHOT_EXPIRY_CANDLES,
      candlesRead: metaCandlesRead,
      issues: blockingReasons,
      unverified,
      checks: baseChecks,
      read,
      market: marketAnalysis,
    },
  };
}
