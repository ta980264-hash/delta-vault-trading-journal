import { describe, expect, it } from "vitest";
import {
  analyzeCzt,
  buildScannerInsights,
  candlesToSpot,
  computeBasis,
  type MarketCandle,
} from "@/lib/scanner-analysis";
import { buildScanResponse, fixtureNow, sweepCandles, variedCandles } from "./scanner-fixtures";

const priceFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

describe("futures–spot basis adjustment", () => {
  it("computes basis as futures close minus spot and shifts every candle price", () => {
    const candles = variedCandles();
    const spot = 2390.25;
    const futuresClose = candles.at(-1)!.close;
    const basis = computeBasis(futuresClose, spot);
    expect(basis).toBeCloseTo(futuresClose - spot, 4);
    const adjusted = candlesToSpot(candles, basis);
    adjusted.forEach((candle, index) => {
      const source = candles[index]!;
      expect(candle.open).toBeCloseTo(source.open - basis, 2);
      expect(candle.high).toBeCloseTo(source.high - basis, 2);
      expect(candle.low).toBeCloseTo(source.low - basis, 2);
      expect(candle.close).toBeCloseTo(source.close - basis, 2);
      expect(candle.volume).toBe(source.volume);
      expect(candle.time).toBe(source.time);
    });
    expect(adjusted.at(-1)!.close).toBeCloseTo(spot, 2);
  });

  it("shifts displayed levels without changing any rule gate or R:R", () => {
    const basis = 14.75;
    const unshifted = analyzeCzt({
      candles: sweepCandles(),
      events: [],
      newsFetchedAt: fixtureNow.toISOString(),
      now: fixtureNow,
      sessionOpen: true,
      activeSession: "London",
      timeframe: "15M",
    });
    const shifted = analyzeCzt({
      candles: sweepCandles(),
      events: [],
      newsFetchedAt: fixtureNow.toISOString(),
      now: fixtureNow,
      sessionOpen: true,
      activeSession: "London",
      timeframe: "15M",
      basisOffset: basis,
    });
    expect(unshifted.verdict).toBe("BUY");
    expect(shifted.verdict).toBe(unshifted.verdict);
    expect(shifted.checks).toEqual(unshifted.checks);
    expect(shifted.confidence).toBe(unshifted.confidence);
    expect(shifted.levels.riskReward).toBe(unshifted.levels.riskReward);
    expect(shifted.market.atr).toBe(unshifted.market.atr);
    expect(shifted.levels.entry).toBeCloseTo(unshifted.levels.entry! - basis, 4);
    expect(shifted.levels.stopLoss).toBeCloseTo(unshifted.levels.stopLoss! - basis, 4);
    expect(shifted.levels.takeProfit).toBeCloseTo(unshifted.levels.takeProfit! - basis, 4);
    expect(shifted.execution.breakevenAt).toBeCloseTo(unshifted.execution.breakevenAt! - basis, 4);
    expect(shifted.market.price).toBeCloseTo(unshifted.market.price - basis, 2);
    expect(shifted.market.poc).toBeCloseTo(unshifted.market.poc - basis, 2);
    expect(shifted.market.vah).toBeCloseTo(unshifted.market.vah - basis, 2);
    expect(shifted.market.val).toBeCloseTo(unshifted.market.val - basis, 2);
    expect(shifted.market.swingHigh).toBeCloseTo(unshifted.market.swingHigh - basis, 2);
    expect(shifted.market.source).toContain("Spot adjusted");
    expect(shifted.reasoning.zone).not.toBe(unshifted.reasoning.zone);
  });
});

describe("real-data scanner insight panels", () => {
  const candles = variedCandles();
  const analysis = analyzeCzt({
    candles,
    events: [],
    newsFetchedAt: fixtureNow.toISOString(),
    now: fixtureNow,
    sessionOpen: true,
    activeSession: "London",
    timeframe: "15M",
  });
  const insights = buildScannerInsights({ candles, analysis, timeframe: "15M" });

  it("derives deterministic Monte Carlo paths and quantiles from candle returns", () => {
    const again = buildScannerInsights({ candles, analysis, timeframe: "15M" });
    expect(again.panels.monteCarlo).toEqual(insights.panels.monteCarlo);
    const mc = insights.panels.monteCarlo;
    expect(mc.paths).toHaveLength(mc.sampleCount);
    expect(mc.paths).toHaveLength(12);
    for (const path of mc.paths) {
      expect(path).toHaveLength(mc.horizon + 1);
      expect(path[0]).toBeCloseTo(mc.startPrice, 2);
    }
    expect(mc.p05).toBeLessThanOrEqual(mc.p50);
    expect(mc.p50).toBeLessThanOrEqual(mc.p95);
    expect(mc.upProbability).toBeGreaterThanOrEqual(0);
    expect(mc.upProbability).toBeLessThanOrEqual(1);
    expect(mc.stepVolatilityPercent).toBeGreaterThan(0);

    const other = analyzeCzt({
      candles: sweepCandles(),
      events: [],
      newsFetchedAt: fixtureNow.toISOString(),
      now: fixtureNow,
      sessionOpen: true,
      activeSession: "London",
      timeframe: "15M",
    });
    const otherInsights = buildScannerInsights({
      candles: sweepCandles(),
      analysis: other,
      timeframe: "15M",
    });
    expect(otherInsights.panels.monteCarlo.paths[0]).not.toEqual(mc.paths[0]);
  });

  it("matches the 20-bar Z-score and ATR from the same candles", () => {
    const windowCloses = candles.slice(-20).map((candle) => candle.close);
    const mean = windowCloses.reduce((sum, value) => sum + value, 0) / windowCloses.length;
    const stdDev = Math.sqrt(
      windowCloses.reduce((sum, value) => sum + (value - mean) ** 2, 0) / windowCloses.length,
    );
    const expectedZ = (candles.at(-1)!.close - mean) / stdDev;
    expect(insights.panels.zScore.value).toBeCloseTo(expectedZ, 2);
    expect(insights.panels.zScore.mean).toBeCloseTo(mean, 2);
    expect(insights.panels.volatility.atr).toBeCloseTo(analysis.market.atr, 2);
    expect(insights.panels.volatility.garchPercent).toBeGreaterThan(0);
    expect(insights.panels.kalman.smoothed).toBeGreaterThan(0);
    expect(["Uptrend", "Downtrend", "Sideways"]).toContain(insights.panels.kalman.label);
    expect(insights.panels.volumeProfile.val).toBeLessThanOrEqual(
      insights.panels.volumeProfile.poc,
    );
    expect(insights.panels.volumeProfile.poc).toBeLessThanOrEqual(
      insights.panels.volumeProfile.vah,
    );
    expect(insights.panels.news.label).toBe("Clear");
    expect(insights.analysisSections.map((section) => section.key)).toEqual([
      "trend",
      "keyLevels",
      "liquidity",
      "volume",
      "volatility",
      "news",
    ]);
  });

  it("builds exact BUY and SELL candle-close plans with valid 1:3 geometry", () => {
    const { buy, sell } = insights.waitPlans;
    for (const plan of [buy.breakout, buy.reclaim]) {
      expect(plan.stopLoss).toBeLessThan(plan.entry);
      expect(plan.takeProfit).toBeGreaterThan(plan.entry);
      expect(plan.riskReward).toBeGreaterThanOrEqual(3);
    }
    for (const plan of [sell.breakout, sell.reclaim]) {
      expect(plan.stopLoss).toBeGreaterThan(plan.entry);
      expect(plan.takeProfit).toBeLessThan(plan.entry);
      expect(plan.riskReward).toBeGreaterThanOrEqual(3);
    }
    expect(buy.conditions.join(" ")).toContain("candle closes above");
    expect(sell.conditions.join(" ")).toContain("candle closes below");
    expect(buy.conditions.join(" ")).toContain(priceFormatter.format(buy.breakout.level));
    expect(sell.conditions.join(" ")).toContain(priceFormatter.format(sell.breakout.level));
  });

  it("writes a short Burmese mentor note for actionable and WAIT results", () => {
    const actionable = buildScanResponse();
    expect(actionable.verdict).toBe("BUY");
    expect(actionable.mentorBurmese).toMatch(/[\u1000-\u109f]/);
    expect(actionable.mentorBurmese).toContain("BUY");
    expect(actionable.mentorBurmese).toContain(priceFormatter.format(actionable.levels.entry ?? 0));

    const waiting = buildScanResponse({ sessionOpen: false });
    expect(waiting.verdict).toBe("WAIT");
    expect(waiting.mentorBurmese).toContain("စောင့်ရန်");
    expect(waiting.mentorBurmese).toContain("BUY");
    expect(waiting.mentorBurmese).toContain("SELL");
    expect(waiting.panels!.news.clear).toBe(true);
  });

  it("keeps the response spot-adjusted end to end", () => {
    const basis = 12.5;
    const response = buildScanResponse({ basis });
    const source: MarketCandle[] = sweepCandles();
    expect(response.spot!.basis).toBe(basis);
    expect(response.spot!.label).toBe("Spot (adjusted)");
    expect(response.candles.at(-1)!.close).toBeCloseTo(source.at(-1)!.close - basis, 2);
    expect(response.levels.entry).toBeCloseTo(source.at(-1)!.close - basis, 2);
    expect(response.market.price).toBeCloseTo(source.at(-1)!.close - basis, 2);
    expect(response.panels!.volumeProfile.poc).toBeCloseTo(response.market.poc, 2);
  });
});
