import { describe, expect, it } from "vitest";
import {
  SCANNER_SCAN_TIMEFRAMES,
  SCANNER_TIMEFRAMES,
  isScannerScanTimeframe,
  isScreenshotTimeframe,
  newsGateWindows,
  timeframeSeconds,
} from "@/lib/scanner-analysis";
import {
  evaluateScreenshotCzt,
  normalizeScreenshotSymbol,
  normalizeScreenshotTimeframe,
  screenshotExpiresAt,
  screenshotRemainingMs,
  type ScreenshotCandle,
  type ScreenshotRead,
} from "@/lib/screenshot-czt";

const now = new Date("2026-12-23T10:00:00.000Z");

function sweepCandles(): ScreenshotCandle[] {
  const candles: ScreenshotCandle[] = [];
  for (let index = 0; index < 39; index += 1) {
    const base = 3318 - index * 0.2;
    candles.push({
      open: base,
      high: base + 1.1,
      low: base - 1.1,
      close: base - 0.25,
    });
  }
  candles.push({ open: 3310.2, high: 3313, low: 3307.8, close: 3312 });
  return candles;
}

function read(overrides: Partial<ScreenshotRead> = {}): ScreenshotRead {
  return {
    readable: true,
    symbol: "OANDA:XAUUSD",
    timeframe: "3m",
    price: 3312,
    candles: sweepCandles(),
    notes: [],
    ...overrides,
  };
}

function evaluate(
  options: {
    read?: Partial<ScreenshotRead>;
    requestedTimeframe?: "1M" | "3M" | "5M" | "15M" | "1H" | "4H" | "1D";
    cvdBias?: "bullish" | "bearish" | "neutral";
    confirmedPrice?: number;
  } = {},
) {
  return evaluateScreenshotCzt({
    read: read(options.read),
    requestedTimeframe: options.requestedTimeframe ?? "3M",
    now,
    ...(options.cvdBias ? { cvdBias: options.cvdBias } : {}),
    ...(options.confirmedPrice ? { confirmedPrice: options.confirmedPrice } : {}),
  });
}

describe("3M chart timeframe", () => {
  it("adds 3M to the chart timeframes while keeping automated scan disabled on 1M/3M/5M", () => {
    expect(SCANNER_TIMEFRAMES).toContain("3M");
    expect(SCANNER_SCAN_TIMEFRAMES).not.toContain("3M");
    for (const period of ["1M", "3M", "5M"] as const) {
      expect(isScannerScanTimeframe(period)).toBe(false);
      expect(isScreenshotTimeframe(period)).toBe(true);
    }
    for (const period of ["15M", "1H", "4H", "1D"] as const) {
      expect(isScannerScanTimeframe(period)).toBe(true);
      expect(isScreenshotTimeframe(period)).toBe(true);
    }
    expect(timeframeSeconds["3M"]).toBe(180);
    expect(newsGateWindows["3M"].cautionMs).toBeGreaterThan(0);
  });
});

describe("screenshot estimate CZT engine", () => {
  it("returns BUY with Entry/SL/TP from visible structure only and labels it Screenshot estimate", () => {
    const result = evaluate();
    expect(result.verdict).toBe("BUY");
    expect(result.screenshot.label).toBe("Screenshot estimate");
    expect(result.screenshot.expiresAfterCandles).toBe(2);
    expect(result.screenshot.expiresAt).toBe(screenshotExpiresAt(now, "3M"));
    expect(new Date(result.screenshot.expiresAt).getTime() - now.getTime()).toBe(2 * 180 * 1000);
    expect(result.screenshot.priceConfirmed).toBe(false);
    expect(result.screenshot.readPrice).toBe(3312);
    expect(result.levels.entry).toBeCloseTo(3312, 2);
    expect(result.levels.stopLoss).toBeLessThan(result.levels.entry!);
    expect(result.levels.takeProfit).toBeGreaterThan(result.levels.entry!);
    expect(result.levels.riskReward).toBe(3);
    expect(result.checks.volumeAligned).toBe(false);
    expect(result.candles.every((candle) => candle.volume === 0)).toBe(true);
    expect(result.screenshot.unverified.some((item) => /volume/i.test(item))).toBe(true);
    expect(result.analysisSections?.map((section) => section.key)).toEqual([
      "trend",
      "keyLevels",
      "liquidity",
      "plan",
      "volume",
    ]);
  });

  it("shows trend, levels, liquidity and what to wait for, with BE and a 1:3 plan", () => {
    const result = evaluate();
    const market = result.screenshot.market;
    expect(market).toBeDefined();
    expect(["bullish", "bearish", "ranging"]).toContain(market!.trend);
    expect(market!.trendText.length).toBeGreaterThan(20);
    expect(market!.levelsText).toMatch(/Prior swing high/i);
    expect(market!.liquidityText.length).toBeGreaterThan(20);

    const sections = new Map(result.analysisSections!.map((section) => [section.key, section]));
    expect(sections.get("trend")?.title).toBe("Market trend");
    expect(sections.get("keyLevels")?.title).toBe("Key levels");
    expect(sections.get("liquidity")?.title).toBe("Liquidity");
    const plan = sections.get("plan");
    expect(plan?.title).toBe("What to wait for");
    expect(plan?.text).toMatch(/entry 3,312\.00/i);
    expect(plan?.text).toMatch(/breakeven at 3,31\d\.\d{2} \(\+1R\)/);
    expect(plan?.text).toMatch(/TP .*\(1:3\)/);
    expect(result.execution.breakevenAt).not.toBeNull();
  });

  it("explains what to wait for while the verdict is WAIT", () => {
    const result = evaluate({ read: { timeframe: "1m" } });
    expect(result.verdict).toBe("WAIT");
    const plan = result.analysisSections?.find((section) => section.key === "plan");
    expect(plan?.text).toMatch(/WAIT — the screenshot is 1M/);
    expect(plan?.textMy).toMatch(/[\u1000-\u109F]/);
  });

  it("keeps only AI-marked swing levels that fall inside the visible price range", () => {
    const result = evaluate({
      read: { swingHighs: [9999, 3312.9], swingLows: [10, 3308.5] },
    });
    expect(result.screenshot.market?.swingHighs).toEqual([3312.9]);
    expect(result.screenshot.market?.swingLows).toEqual([3308.5]);
    const levels = result.analysisSections?.find((section) => section.key === "keyLevels");
    expect(levels?.text).toMatch(/AI-marked swing highs: 3,312\.90/);
    expect(levels?.text).not.toMatch(/9,999/);
  });

  it("marks the read price confirmed when the user confirms it and keeps the same expiry", () => {
    const initial = evaluate();
    const confirmed = evaluate({ confirmedPrice: 3312.4 });
    expect(confirmed.screenshot.priceConfirmed).toBe(true);
    expect(confirmed.screenshot.confirmedPrice).toBe(3312.4);
    expect(confirmed.screenshot.expiresAt).toBe(initial.screenshot.expiresAt);
    expect(confirmed.verdict).toBe("BUY");
    expect(confirmed.levels.entry).toBeCloseTo(3312.4, 2);
    expect(confirmed.confidence).toBeGreaterThan(initial.confidence);
  });

  it("returns WAIT when the image is not XAUUSD", () => {
    const result = evaluate({ read: { symbol: "EURUSD" } });
    expect(result.verdict).toBe("WAIT");
    expect(result.screenshot.symbolMatches).toBe(false);
    expect(result.levels.entry).toBeNull();
    expect(result.reason).toContain("EURUSD");
  });

  it("returns WAIT when the screenshot timeframe does not match the selected page", () => {
    const result = evaluate({ read: { timeframe: "1m" }, requestedTimeframe: "3M" });
    expect(result.verdict).toBe("WAIT");
    expect(result.screenshot.timeframe).toBe("1M");
    expect(result.screenshot.timeframeMatches).toBe(false);
    expect(result.reason).toContain("1M");
  });

  it("supports a matching 1M screenshot for the 1M screenshot scan", () => {
    const result = evaluate({ read: { timeframe: "1m" }, requestedTimeframe: "1M" });
    expect(result.screenshot.timeframeMatches).toBe(true);
    expect(result.screenshot.expiresAt).toBe(screenshotExpiresAt(now, "1M"));
    expect(result.verdict).toBe("BUY");
  });

  it("returns WAIT when the image is unclear or has too few readable candles", () => {
    const unclear = evaluate({ read: { readable: false, candles: [] } });
    expect(unclear.verdict).toBe("WAIT");
    expect(unclear.confidence).toBe(0);

    const few = evaluate({ read: { candles: sweepCandles().slice(-6) } });
    expect(few.verdict).toBe("WAIT");
    expect(few.reason).toMatch(/at least 12/i);
  });

  it("returns WAIT when the read price is missing or inconsistent with the visible candles", () => {
    const missing = evaluate({ read: { price: null } });
    expect(missing.verdict).toBe("WAIT");
    expect(missing.reason).toMatch(/price axis/i);

    const mismatch = evaluate({ read: { price: 3360 } });
    expect(mismatch.verdict).toBe("WAIT");
    expect(mismatch.checks.volumeAligned).toBe(false);
    expect(mismatch.reason).toMatch(/does not match/i);
  });

  it("rejects a confirmed price outside the visible price range", () => {
    const result = evaluate({ confirmedPrice: 3400 });
    expect(result.verdict).toBe("WAIT");
    expect(result.screenshot.priceConfirmed).toBe(true);
    expect(result.reason).toMatch(/outside the price range/i);
  });

  it("returns WAIT when user-provided CVD bias conflicts with the visible setup", () => {
    const result = evaluate({ cvdBias: "bearish" });
    expect(result.verdict).toBe("WAIT");
    expect(result.screenshot.checks.cvdAligned).toBe(false);
    expect(result.reason).toMatch(/CVD bias/i);
  });

  it("normalizes exchange-prefixed symbols and timeframe labels strictly", () => {
    expect(normalizeScreenshotSymbol("OANDA:XAUUSD")).toBe("XAUUSD");
    expect(normalizeScreenshotSymbol("XAU/USD")).toBe("XAUUSD");
    expect(normalizeScreenshotSymbol("BTCUSD")).toBe("BTCUSD");
    expect(normalizeScreenshotTimeframe("3m")).toBe("3M");
    expect(normalizeScreenshotTimeframe("15")).toBe("15M");
    expect(normalizeScreenshotTimeframe("1h")).toBe("1H");
    expect(normalizeScreenshotTimeframe("D")).toBe("1D");
    expect(normalizeScreenshotTimeframe("3m (3 minutes)")).toBeNull();
    expect(screenshotRemainingMs(screenshotExpiresAt(now, "3M"), now.getTime())).toBe(360_000);
    expect(screenshotRemainingMs(screenshotExpiresAt(now, "3M"), now.getTime() + 400_000)).toBe(0);
  });
});
