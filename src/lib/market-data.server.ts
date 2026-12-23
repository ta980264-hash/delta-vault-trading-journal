import {
  candlesToSpot,
  computeBasis,
  timeframeSeconds,
  type MarketCandle,
  type ScannerTimeframe,
} from "@/lib/scanner-analysis";
import { fetchSpotQuote } from "@/lib/spot-price.server";
import { getOandaLiveFeed, OandaFeedError, oandaConfigured } from "@/lib/oanda.server";

export type CandleFeed = {
  candles: MarketCandle[];
  provider: "oanda" | "yahoo";
  source: string;
  delayed: boolean;
  realtime: boolean;
};

export type LiveChartSnapshot = {
  timeframe: ScannerTimeframe;
  intervalSeconds: number;
  candles: MarketCandle[];
  completedCount: number;
  formingCandle: MarketCandle | null;
  provider: "oanda" | "yahoo";
  source: string;
  label: "Spot (live)" | "Spot (adjusted)";
  delayed: boolean;
  stale: boolean;
  delaySeconds: number | null;
  updatedAt: string;
  serverTime: string;
  spotPrice: number;
  spotUpdatedAt: string;
  basis?: number;
};

type YahooTimeframe = "15M" | "1H" | "4H" | "1D";

const yahooSettings: Record<YahooTimeframe, { range: string; interval: string; seconds: number }> =
  {
    "15M": { range: "5d", interval: "15m", seconds: 900 },
    "1H": { range: "1mo", interval: "60m", seconds: 3600 },
    "4H": { range: "3mo", interval: "60m", seconds: 14_400 },
    "1D": { range: "6mo", interval: "1d", seconds: 86_400 },
  };

const YAHOO_SOURCE =
  "Yahoo Finance GC=F · converted to XAUUSD spot with the live futures–spot basis (delayed upstream feed)";

function isRealtimeTimeframe(timeframe: ScannerTimeframe): timeframe is "1M" | "5M" {
  return timeframe === "1M" || timeframe === "5M";
}

async function fetchYahooCandles(
  timeframe: YahooTimeframe,
  requestSignal?: AbortSignal,
): Promise<MarketCandle[]> {
  const selected = yahooSettings[timeframe];
  const url = new URL("https://query1.finance.yahoo.com/v8/finance/chart/GC=F");
  url.searchParams.set("range", selected.range);
  url.searchParams.set("interval", selected.interval);
  const feedTimeout = AbortSignal.timeout(8000);
  const signal = requestSignal ? AbortSignal.any([requestSignal, feedTimeout]) : feedTimeout;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 DeltaVault/1.0" },
      signal,
    });
  } catch (error) {
    if (requestSignal?.aborted) throw error;
    if (feedTimeout.aborted || (error instanceof Error && error.name === "TimeoutError"))
      throw new Error("OHLCV feed timeout.");
    throw new Error("OHLCV feed unavailable.");
  }
  if (!response.ok) throw new Error("Market data source is unavailable.");
  const payload = (await response.json()) as {
    chart?: {
      error?: { description?: string } | null;
      result?: Array<{
        timestamp?: number[];
        indicators?: { quote?: Array<Record<string, Array<number | null> | undefined>> };
      } | null> | null;
    };
  };
  const result = payload.chart?.result?.[0];
  if (!result) throw new Error(payload.chart?.error?.description ?? "Market data is unavailable.");
  const quote = result.indicators?.quote?.[0];
  const fields = [
    quote?.["open"],
    quote?.["high"],
    quote?.["low"],
    quote?.["close"],
    quote?.["volume"],
  ];
  const timestamps = result.timestamp ?? [];
  let candles = timestamps.flatMap((time, index): MarketCandle[] => {
    const [open, high, low, close, volume] = fields.map((series) => series?.[index]);
    if (
      [open, high, low, close].some((value) => typeof value !== "number" || !Number.isFinite(value))
    ) {
      return [];
    }
    return [
      {
        time,
        open: open as number,
        high: high as number,
        low: low as number,
        close: close as number,
        volume: typeof volume === "number" && Number.isFinite(volume) ? volume : 0,
      },
    ];
  });
  if (timeframe === "4H") {
    const buckets = new Map<number, MarketCandle[]>();
    for (const candle of candles) {
      const bucket = Math.floor(candle.time / selected.seconds) * selected.seconds;
      buckets.set(bucket, [...(buckets.get(bucket) ?? []), candle]);
    }
    candles = [...buckets.entries()].flatMap(([time, bars]): MarketCandle[] => {
      if (bars.length < 4) return [];
      const ordered = bars.sort((left, right) => left.time - right.time);
      return [
        {
          time,
          open: ordered[0]!.open,
          high: Math.max(...ordered.map((bar) => bar.high)),
          low: Math.min(...ordered.map((bar) => bar.low)),
          close: ordered.at(-1)!.close,
          volume: ordered.reduce((sum, bar) => sum + bar.volume, 0),
        },
      ];
    });
  }
  const now = Math.floor(Date.now() / 1000);
  const lastCompletedBucket = Math.floor(now / selected.seconds) * selected.seconds;
  candles = candles.filter((candle) => candle.time + selected.seconds <= lastCompletedBucket);
  if (candles.length < 24)
    throw new Error("Market data source returned too few completed candles.");
  return candles;
}

function realtimeFeedError(): OandaFeedError {
  return new OandaFeedError(
    oandaConfigured()
      ? "Real-time OANDA v20 feed is unavailable for 1M/5M right now."
      : "OANDA_API_TOKEN is not configured. 1M/5M candles and scanning need an OANDA v20 practice API token in project Vars.",
    oandaConfigured() ? "oanda_unavailable" : "oanda_not_configured",
  );
}

/**
 * Completed candles for the scanner. 1M/5M use the real-time OANDA v20 spot feed only;
 * 15M+ fall back to Yahoo GC=F (delayed proxy) when OANDA is not configured or unreachable.
 */
export async function fetchGoldCandles(
  timeframe: ScannerTimeframe,
  requestSignal?: AbortSignal,
): Promise<CandleFeed> {
  if (oandaConfigured()) {
    try {
      const feed = await getOandaLiveFeed(timeframe);
      if (feed.completed.length >= 24) {
        return {
          candles: feed.completed,
          provider: "oanda",
          source: feed.source,
          delayed: feed.delayed,
          realtime: true,
        };
      }
    } catch (error) {
      if (isRealtimeTimeframe(timeframe)) throw error;
    }
  }
  if (isRealtimeTimeframe(timeframe)) throw realtimeFeedError();
  const candles = await fetchYahooCandles(timeframe, requestSignal);
  return {
    candles,
    provider: "yahoo",
    source: YAHOO_SOURCE,
    delayed: true,
    realtime: false,
  };
}

/**
 * Live chart snapshot: completed candles plus the forming candle for OANDA. Polled by the
 * client every 1-2 seconds, so the server cache keeps OANDA traffic shared and bounded.
 */
export async function getLiveChartSnapshot(
  timeframe: ScannerTimeframe,
): Promise<LiveChartSnapshot> {
  if (oandaConfigured()) {
    try {
      const feed = await getOandaLiveFeed(timeframe);
      const last = feed.candles.at(-1);
      if (last) {
        return {
          timeframe,
          intervalSeconds: timeframeSeconds[timeframe],
          candles: feed.candles,
          completedCount: feed.completed.length,
          formingCandle: feed.forming,
          provider: "oanda",
          source: feed.source,
          label: "Spot (live)",
          delayed: feed.delayed,
          stale: feed.delayed,
          delaySeconds: feed.delaySeconds,
          updatedAt: feed.fetchedAt,
          serverTime: new Date().toISOString(),
          spotPrice: Number(last.close.toFixed(2)),
          spotUpdatedAt: feed.fetchedAt,
        };
      }
    } catch (error) {
      if (isRealtimeTimeframe(timeframe)) throw error;
    }
  }
  if (isRealtimeTimeframe(timeframe)) throw realtimeFeedError();
  const [candles, quote] = await Promise.all([
    fetchYahooCandles(timeframe as YahooTimeframe),
    fetchSpotQuote(),
  ]);
  const spotTime = Date.parse(quote.updatedAt);
  if (!Number.isFinite(spotTime) || Math.abs(Date.now() - spotTime) > 10 * 60_000) {
    throw new Error("Spot quote is stale.");
  }
  const last = candles.at(-1);
  if (!last) throw new Error("No completed candles.");
  const basis = computeBasis(last.close, quote.price);
  const spotCandles = candlesToSpot(candles, basis);
  const nowIso = new Date().toISOString();
  return {
    timeframe,
    intervalSeconds: timeframeSeconds[timeframe],
    candles: spotCandles,
    completedCount: spotCandles.length,
    formingCandle: null,
    provider: "yahoo",
    source: YAHOO_SOURCE,
    label: "Spot (adjusted)",
    delayed: true,
    stale: true,
    delaySeconds: null,
    updatedAt: nowIso,
    serverTime: nowIso,
    spotPrice: quote.price,
    spotUpdatedAt: quote.updatedAt,
    basis,
  };
}
