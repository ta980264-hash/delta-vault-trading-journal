import {
  analyzeCzt,
  buildScannerInsights,
  candlesToSpot,
  type CalendarSnapshot,
  type MarketCandle,
  type PreviousDayLevels,
  type ScannerScanResponse,
} from "@/lib/scanner-analysis";

export const fixtureNow = new Date("2026-12-21T10:00:00.000Z");

function baseTime(count: number) {
  return Math.floor(fixtureNow.getTime() / 1000) - count * 900;
}

export function sweepCandles(): MarketCandle[] {
  const start = baseTime(50);
  const candles: MarketCandle[] = Array.from({ length: 49 }, (_, index) => ({
    time: start + index * 900,
    open: 2000,
    high: 2001,
    low: 1999,
    close: 2000,
    volume: 100,
  }));
  candles.push({
    time: start + 49 * 900,
    open: 1999.5,
    high: 2001,
    low: 1998,
    close: 2000.5,
    volume: 100,
  });
  return candles;
}

export function variedCandles(): MarketCandle[] {
  const start = baseTime(80);
  const candles: MarketCandle[] = [];
  let price = 2400;
  for (let index = 0; index < 80; index += 1) {
    const move = Math.sin(index / 2.6) * 3.1 + Math.cos(index / 5) * 1.4 + 0.12;
    const open = price;
    const close = price + move;
    const high = Math.max(open, close) + 0.9 + (index % 4) * 0.15;
    const low = Math.min(open, close) - 0.9 - (index % 3) * 0.1;
    candles.push({
      time: start + index * 900,
      open,
      high,
      low,
      close,
      volume: 800 + (index % 9) * 45,
    });
    price = close;
  }
  return candles;
}

export function buildScanResponse(
  options: {
    candles?: MarketCandle[];
    basis?: number;
    sessionOpen?: boolean;
    delayed?: boolean;
    previousDay?: PreviousDayLevels | null;
    calendar?: CalendarSnapshot | null;
    liveSpot?: number;
    liveSpotSource?: string;
  } = {},
): ScannerScanResponse {
  const candles = options.candles ?? sweepCandles();
  const basis = options.basis ?? 0;
  const spotCandles = candlesToSpot(candles, basis);
  const analysis = analyzeCzt({
    candles,
    events: [],
    newsFetchedAt: fixtureNow.toISOString(),
    now: fixtureNow,
    sessionOpen: options.sessionOpen ?? true,
    activeSession: "London",
    timeframe: "15M",
    basisOffset: basis,
    ...(options.delayed ? { delayed: true } : {}),
  });
  const spotClose = spotCandles.at(-1)!.close;
  const previousDay =
    options.previousDay === undefined
      ? { high: spotClose + 4, low: spotClose - 4, date: fixtureNow.toISOString() }
      : options.previousDay;
  const calendar =
    options.calendar === undefined
      ? {
          available: true,
          fetchedAt: fixtureNow.toISOString(),
          source: "Fixture USD calendar",
          releases: [],
        }
      : options.calendar;
  const insights = buildScannerInsights({
    candles: spotCandles,
    analysis,
    timeframe: "15M",
    previousDay,
    calendar,
    ...(options.liveSpot === undefined ? {} : { liveSpot: options.liveSpot }),
    ...(options.liveSpotSource ? { liveSpotSource: options.liveSpotSource } : {}),
  });
  const futuresClose = candles.at(-1)!.close;
  return {
    ...analysis,
    ...insights,
    mode: "automated",
    attemptId: "11111111-1111-4111-8111-111111111111",
    spot: {
      adjusted: true,
      label: "Spot (adjusted)",
      basis,
      futuresClose,
      spotPrice: futuresClose - basis,
      spotUpdatedAt: fixtureNow.toISOString(),
    },
    candles: spotCandles.slice(-64),
  };
}
