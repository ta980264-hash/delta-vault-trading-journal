import { describe, expect, it } from "vitest";
import {
  analyzeCzt,
  isScannerScanTimeframe,
  type MarketCandle,
  type ScannerTimeframe,
} from "@/lib/scanner-analysis";

const now = new Date("2026-12-21T10:00:00.000Z");

function candlesWithSweep(): MarketCandle[] {
  const start = Math.floor(now.getTime() / 1000) - 50 * 900;
  const candles = Array.from({ length: 49 }, (_, index) => ({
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

function analyze(
  options: {
    candles?: MarketCandle[];
    newsFetchedAt?: string;
    newsStale?: boolean;
    events?: Array<{
      title: string;
      impact: "High" | "Medium";
      timestamp: string;
      kind: "headline" | "calendar";
    }>;
    sessionOpen?: boolean;
    timeframe?: ScannerTimeframe;
    plan?: { entry: number; stopLoss: number; takeProfit: number };
    cvdBias?: "bullish" | "bearish" | "neutral";
    delayed?: boolean;
  } = {},
) {
  return analyzeCzt({
    candles: options.candles ?? candlesWithSweep(),
    events: options.events ?? [],
    newsFetchedAt: options.newsFetchedAt ?? now.toISOString(),
    ...(options.newsStale === undefined ? {} : { newsStale: options.newsStale }),
    now,
    sessionOpen: options.sessionOpen ?? true,
    activeSession: "London",
    timeframe: options.timeframe ?? "15M",
    ...(options.plan ? { plan: options.plan } : {}),
    ...(options.cvdBias ? { cvdBias: options.cvdBias } : {}),
    ...(options.delayed ? { delayed: true } : {}),
  });
}

describe("CZT scanner risk gates", () => {
  it("confirms a fresh bullish liquidity sweep only when all gates pass", () => {
    const result = analyze();
    expect(result.verdict).toBe("BUY");
    expect(result.checks.sweep).toBe(true);
    expect(result.checks.volumeAligned).toBe(true);
    expect(result.checks.riskRewardValid).toBe(true);
    expect(result.levels.riskReward).toBeGreaterThanOrEqual(3);
    expect(result.reasoning.condition).toContain("Condition passed");
  });

  it("fails closed when selected approximate CVD conflicts with the setup", () => {
    const result = analyze({ cvdBias: "bearish" });
    expect(result.verdict).toBe("WAIT");
    expect(result.checks.cvdAligned).toBe(false);
    expect(result.blockingReasons.some((reason) => reason.includes("CVD bias"))).toBe(true);
  });

  it("blocks manually entered plans below the hard 1:3 floor", () => {
    const result = analyze({
      plan: { entry: 2000.5, stopLoss: 1998, takeProfit: 2005 },
    });
    expect(result.verdict).toBe("WAIT");
    expect(result.checks.riskRewardValid).toBe(false);
    expect(result.reason).toContain("minimum 1:3");
  });

  it("fails closed when the news feed is stale", () => {
    const result = analyze({ newsStale: true });
    expect(result.verdict).toBe("WAIT");
    expect(result.checks.newsClear).toBe(false);
    expect(result.reason).toContain("news/calendar feed is stale");
  });

  it("downgrades a setup during an imminent high-impact USD release", () => {
    const result = analyze({
      events: [
        {
          title: "US CPI release",
          impact: "High",
          timestamp: new Date(now.getTime() + 15 * 60_000).toISOString(),
          kind: "calendar",
        },
      ],
    });
    expect(result.verdict).toBe("WAIT");
    expect(result.checks.newsCaution).toBe(true);
    expect(result.reason).toContain("US CPI release");
  });

  it("requires an active session", () => {
    const result = analyze({ sessionOpen: false });
    expect(result.verdict).toBe("WAIT");
    expect(result.checks.sessionOpen).toBe(false);
    expect(result.reasoning.condition).toContain("Condition failed");
  });

  it("records screenshot timeframe and session context", () => {
    const result = analyze({
      timeframe: "4H",
      plan: { entry: 2000.5, stopLoss: 1998, takeProfit: 2008 },
    });
    expect(result.context.requestedTimeframe).toBe("4H");
    expect(result.market.timeframe).toBe("4h");
  });

  it("scans fresh delayed 15M candles and labels them as delayed data", () => {
    const result = analyze({ delayed: true });
    expect(result.verdict).toBe("BUY");
    expect(result.market.delayed).toBe(true);
    expect(result.reasoning.condition).toContain("DELAYED data");
    expect(result.blockingReasons.some((reason) => reason.includes("delayed"))).toBe(false);
  });

  it("still blocks a delayed candle that is outside the freshness window", () => {
    const stale = candlesWithSweep().map((candle) => ({
      ...candle,
      time: candle.time - 3_600,
    }));
    const result = analyze({ candles: stale, delayed: true });
    expect(result.verdict).toBe("WAIT");
    expect(result.checks.dataFresh).toBe(false);
    expect(result.reasoning.condition).toContain("outside the freshness window");
  });

  it("keeps 1M/5M chart-only and scans 15M and higher", () => {
    expect(isScannerScanTimeframe("1M")).toBe(false);
    expect(isScannerScanTimeframe("5M")).toBe(false);
    expect(isScannerScanTimeframe("15M")).toBe(true);
    expect(isScannerScanTimeframe("1H")).toBe(true);
    expect(isScannerScanTimeframe("4H")).toBe(true);
    expect(isScannerScanTimeframe("1D")).toBe(true);
  });
});
