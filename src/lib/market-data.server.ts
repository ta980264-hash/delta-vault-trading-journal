import type { MarketCandle, ScannerTimeframe } from "@/lib/scanner-analysis";

const timeframeSettings: Record<
  ScannerTimeframe,
  { range: string; interval: string; seconds: number }
> = {
  "15M": { range: "5d", interval: "15m", seconds: 900 },
  "1H": { range: "1mo", interval: "60m", seconds: 3600 },
  "4H": { range: "3mo", interval: "60m", seconds: 14_400 },
  "1D": { range: "6mo", interval: "1d", seconds: 86_400 },
};

export async function fetchGoldCandles(
  timeframe: ScannerTimeframe,
  requestSignal?: AbortSignal,
): Promise<MarketCandle[]> {
  const selected = timeframeSettings[timeframe];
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
