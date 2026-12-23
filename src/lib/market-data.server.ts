import {
  isScannerScanTimeframe,
  type MarketCandle,
  type ScannerTimeframe,
} from "@/lib/scanner-analysis";
import { getOandaLiveFeed, OandaFeedError, oandaConfigured } from "@/lib/oanda.server";

export type LiveMarketDataProviderId = "oanda" | "twelvedata";
export type MarketDataProviderId = LiveMarketDataProviderId | "yahoo";

export type MarketDataErrorCode =
  | "live_data_required"
  | "provider_not_configured"
  | "provider_auth"
  | "provider_rate_limited"
  | "provider_unavailable";

export class MarketDataError extends Error {
  code: MarketDataErrorCode;
  provider: LiveMarketDataProviderId | undefined;

  constructor(message: string, code: MarketDataErrorCode, provider?: LiveMarketDataProviderId) {
    super(message);
    this.name = "MarketDataError";
    this.code = code;
    this.provider = provider;
  }
}

export type CandleFeed = {
  candles: MarketCandle[];
  provider: MarketDataProviderId;
  source: string;
  delayed: boolean;
  realtime: boolean;
};

export interface MarketDataProvider {
  readonly id: LiveMarketDataProviderId;
  readonly label: string;
  isConfigured: () => boolean;
  supports: (timeframe: ScannerTimeframe) => boolean;
  fetchCandles: (timeframe: ScannerTimeframe) => Promise<CandleFeed>;
}

function normalizeOandaError(error: unknown): MarketDataError {
  if (error instanceof MarketDataError) return error;
  if (error instanceof OandaFeedError) {
    const codes: Record<OandaFeedError["code"], MarketDataErrorCode> = {
      oanda_not_configured: "provider_not_configured",
      oanda_auth: "provider_auth",
      oanda_rate_limited: "provider_rate_limited",
      oanda_unavailable: "provider_unavailable",
    };
    return new MarketDataError(error.message, codes[error.code], "oanda");
  }
  return new MarketDataError("OANDA market data is unavailable.", "provider_unavailable", "oanda");
}

const oandaProvider: MarketDataProvider = {
  id: "oanda",
  label: "OANDA v20",
  isConfigured: oandaConfigured,
  supports: () => true,
  async fetchCandles(timeframe) {
    try {
      const feed = await getOandaLiveFeed(timeframe);
      return {
        candles: feed.completed,
        provider: "oanda",
        source: feed.source,
        delayed: feed.delayed,
        realtime: !feed.delayed,
      };
    } catch (error) {
      throw normalizeOandaError(error);
    }
  },
};

// Future live providers only need to implement MarketDataProvider and be added here.
const liveProviders: readonly MarketDataProvider[] = [oandaProvider];

function orderedLiveProviders(): MarketDataProvider[] {
  const preference = (process.env["MARKET_DATA_PROVIDER"] ?? "auto").trim().toLowerCase();
  if (preference === "yahoo" || preference === "delayed" || preference === "none") return [];
  const configured = liveProviders.filter((provider) => provider.isConfigured());
  if (!preference || preference === "auto") return configured;
  return configured.filter((provider) => provider.id === preference);
}

type YahooTimeframe = "15M" | "1H" | "4H" | "1D";

const yahooSettings: Record<YahooTimeframe, { range: string; interval: string; seconds: number }> =
  {
    "15M": { range: "5d", interval: "15m", seconds: 900 },
    "1H": { range: "1mo", interval: "60m", seconds: 3600 },
    "4H": { range: "3mo", interval: "60m", seconds: 14_400 },
    "1D": { range: "6mo", interval: "1d", seconds: 86_400 },
  };

const YAHOO_SOURCE =
  "Yahoo Finance GC=F · converted to XAUUSD spot with the live futures–spot basis · DELAYED data";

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

/**
 * Completed candles for the scanner. 1M/3M/5M are chart-only for automated scans and use the
 * screenshot scan instead; 15M+ use the configured live provider when available and otherwise
 * fall back to the delayed Yahoo GC=F feed, explicitly labeled as DELAYED data.
 */
export async function fetchGoldCandles(
  timeframe: ScannerTimeframe,
  requestSignal?: AbortSignal,
): Promise<CandleFeed> {
  if (!isScannerScanTimeframe(timeframe)) {
    throw new MarketDataError(
      "Automated scan is disabled on 1M, 3M and 5M. Use Screenshot scan or scan 15M or higher using DELAYED data.",
      "live_data_required",
    );
  }
  for (const provider of orderedLiveProviders()) {
    if (!provider.supports(timeframe)) continue;
    try {
      const feed = await provider.fetchCandles(timeframe);
      if (feed.candles.length >= 24 && !feed.delayed) return feed;
    } catch (error) {
      if (requestSignal?.aborted) {
        throw new MarketDataError("Market data request was cancelled.", "provider_unavailable");
      }
      // Delayed 15M+ fallback below keeps the scanner usable during provider outages.
    }
  }
  const candles = await fetchYahooCandles(timeframe as YahooTimeframe, requestSignal);
  return {
    candles,
    provider: "yahoo",
    source: YAHOO_SOURCE,
    delayed: true,
    realtime: false,
  };
}
