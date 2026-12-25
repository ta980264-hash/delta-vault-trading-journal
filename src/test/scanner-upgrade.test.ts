import { describe, expect, it } from "vitest";
import {
  analyzeCzt,
  buildKeyLevelsPanel,
  buildLimitPlans,
  buildNewsBias,
  type CalendarSnapshot,
  type MarketCandle,
  type NewsEvent,
} from "@/lib/scanner-analysis";
import { evaluateScreenshotCzt, type ScreenshotCandle } from "@/lib/screenshot-czt";
import type { EconomicRelease } from "@/lib/economic-calendar";
import { buildScanResponse, fixtureNow, sweepCandles } from "./scanner-fixtures";

function waveCandles(count = 70, stepSeconds = 900): MarketCandle[] {
  const start = Math.floor(fixtureNow.getTime() / 1000) - count * stepSeconds;
  const candles: MarketCandle[] = [];
  for (let index = 0; index < count; index += 1) {
    const close = 2400 + Math.sin(index / 3.2) * 5 + (index - count) * 0.01;
    const open = 2400 + Math.sin((index - 0.4) / 3.2) * 5 + (index - 1 - count) * 0.01;
    candles.push({
      time: start + index * stepSeconds,
      open,
      high: Math.max(open, close) + 0.6,
      low: Math.min(open, close) - 0.6,
      close,
      volume: 100 + (index % 7) * 10,
    });
  }
  return candles;
}

const baseAnalysis = (events: NewsEvent[] = []) =>
  analyzeCzt({
    candles: sweepCandles(),
    events,
    newsFetchedAt: fixtureNow.toISOString(),
    now: fixtureNow,
    sessionOpen: true,
    activeSession: "London",
    timeframe: "15M",
  });

const calendarEvent = (offsetMinutes: number, title = "Core PCE Price Index MoM"): NewsEvent => ({
  title,
  impact: "High",
  timestamp: new Date(fixtureNow.getTime() + offsetMinutes * 60_000).toISOString(),
  kind: "calendar",
});

describe("30-minute high-impact USD news window", () => {
  it("blocks entries 30 minutes before a high-impact release", () => {
    const result = baseAnalysis([calendarEvent(15)]);
    expect(result.verdict).toBe("WAIT");
    expect(result.checks.newsClear).toBe(false);
    expect(result.checks.newsCaution).toBe(true);
    expect(result.blockingReasons[0]).toContain("Core PCE Price Index MoM");
    expect(result.blockingReasons[0]).toContain("30 min before to 30 min after");
  });

  it("blocks entries 30 minutes after a high-impact release, including non-keyword titles", () => {
    const result = baseAnalysis([calendarEvent(-20, "CB Consumer Confidence")]);
    expect(result.verdict).toBe("WAIT");
    expect(result.checks.newsClear).toBe(false);
    expect(result.blockingReasons[0]).toContain("CB Consumer Confidence");
  });

  it("allows a setup again once the 30-minute window after the release has passed", () => {
    const calm = baseAnalysis([calendarEvent(-35)]);
    expect(calm.checks.newsClear).toBe(true);
    expect(calm.verdict).toBe("BUY");
  });

  it("keeps the news gate closed when the feed is stale", () => {
    const result = analyzeCzt({
      candles: sweepCandles(),
      events: [],
      newsFetchedAt: fixtureNow.toISOString(),
      newsStale: true,
      now: fixtureNow,
      sessionOpen: true,
      activeSession: "London",
      timeframe: "15M",
    });
    expect(result.verdict).toBe("WAIT");
    expect(result.checks.newsClear).toBe(false);
    expect(result.blockingReasons[0]).toContain("stale");
  });
});

describe("key levels and liquidity zones", () => {
  const candles = waveCandles().map((candle) => ({ high: candle.high, low: candle.low }));
  const panel = buildKeyLevelsPanel({
    candles,
    atr: 1.8,
    spot: 2402,
    previousDay: { high: 2412.5, low: 2388.25, date: fixtureNow.toISOString() },
    profile: { poc: 2401, vah: 2406, val: 2397, lvn: 2399 },
    source: "test candles",
  });

  it("maps POC/VAH/VAL/LVN, previous-day high/low, equal highs/lows and swing points", () => {
    expect(panel.poc).toBe(2401);
    expect(panel.vah).toBe(2406);
    expect(panel.val).toBe(2397);
    expect(panel.lvn).toBe(2399);
    expect(panel.prevDayHigh).toBe(2412.5);
    expect(panel.prevDayLow).toBe(2388.25);
    expect(panel.equalHighs).not.toBeNull();
    expect(panel.equalHighTouches).toBeGreaterThanOrEqual(2);
    expect(panel.equalLows).not.toBeNull();
    expect(panel.equalLowTouches).toBeGreaterThanOrEqual(2);
    expect(panel.swingHighs.length).toBeGreaterThan(0);
    expect(panel.swingLows.length).toBeGreaterThan(0);
    expect(panel.items.map((item) => item.kind)).toEqual(
      expect.arrayContaining([
        "poc",
        "vah",
        "val",
        "lvn",
        "prevDayHigh",
        "prevDayLow",
        "equalHighs",
        "equalLows",
        "swingHigh",
        "swingLow",
      ]),
    );
  });

  it("splits resting liquidity into buy-side above spot and sell-side below spot", () => {
    expect(panel.zones.some((zone) => zone.side === "buy" && zone.price > 2402)).toBe(true);
    expect(panel.zones.some((zone) => zone.side === "sell" && zone.price < 2402)).toBe(true);
    for (const zone of panel.zones) {
      expect(zone.low).toBeLessThan(zone.price);
      expect(zone.high).toBeGreaterThan(zone.price);
    }
  });
});

describe("limit plans when there is no market entry", () => {
  const candles = waveCandles().map((candle) => ({ high: candle.high, low: candle.low }));
  const atr = 1.8;
  const plansAt = (spot: number) => {
    const keyLevels = buildKeyLevelsPanel({
      candles,
      atr,
      spot,
      previousDay: { high: 2412.5, low: 2388.25, date: fixtureNow.toISOString() },
      profile: { poc: 2401, vah: 2406, val: 2397, lvn: 2399 },
      source: "test candles",
    });
    return buildLimitPlans({
      candles,
      atr,
      spot,
      timeframe: "15M",
      now: fixtureNow,
      keyLevels,
      spotSource: "Live spot quote (test)",
    });
  };

  it("builds Buy Limit and Sell Limit plans with zone, SL, TP at 1:3, invalidation and expiry", () => {
    const plans = plansAt(2402);
    expect(plans.active.some((plan) => plan.direction === "BUY")).toBe(true);
    expect(plans.active.some((plan) => plan.direction === "SELL")).toBe(true);
    for (const plan of plans.active) {
      expect(plan.status).toBe("active");
      expect(plan.riskReward).toBeGreaterThanOrEqual(3);
      expect(plan.zone.low).toBeLessThan(plan.entry);
      expect(plan.entry).toBeLessThan(plan.zone.high);
      expect(plan.invalidationLevel).toBe(plan.stopLoss);
      expect(Date.parse(plan.expiresAt)).toBe(fixtureNow.getTime() + 2 * 900_000);
      expect(plan.invalidation).toMatch(/Cancel if a completed 15M candle closes/i);
      expect(plan.invalidation).toMatch(/unfilled at expiry/i);
      expect(plan.reason.length).toBeGreaterThan(20);
      expect(plan.scenario).toMatch(/may move toward/i);
      expect(plan.scenario).toMatch(/not a guarantee/i);
      if (plan.direction === "BUY") {
        expect(plan.kind).toBe("BUY_LIMIT");
        expect(plan.stopLoss).toBeLessThan(plan.entry);
        expect(plan.takeProfit).toBeGreaterThan(plan.entry);
        expect(plan.entry).toBeLessThan(2402);
        expect(2402).toBeGreaterThan(plan.zone.high);
      } else {
        expect(plan.kind).toBe("SELL_LIMIT");
        expect(plan.stopLoss).toBeGreaterThan(plan.entry);
        expect(plan.takeProfit).toBeLessThan(plan.entry);
        expect(plan.entry).toBeGreaterThan(2402);
        expect(2402).toBeLessThan(plan.zone.low);
      }
    }
  });

  it("skips a Buy Limit zone when live spot has already dropped below it", () => {
    const plans = plansAt(2380);
    expect(plans.active.some((plan) => plan.direction === "BUY")).toBe(false);
    const skippedBuy = plans.skipped.find((plan) => plan.direction === "BUY");
    expect(skippedBuy).toBeDefined();
    expect(skippedBuy!.status).toBe("skipped");
    expect(skippedBuy!.skipReason).toMatch(/already .*buy zone/i);
    expect(skippedBuy!.skipReason).toContain("2,380.00");
    expect(skippedBuy!.skipReason).toMatch(/price has passed it/i);
  });

  it("skips a Sell Limit zone when live spot has already risen above it", () => {
    const plans = plansAt(2440);
    expect(plans.active.some((plan) => plan.direction === "SELL")).toBe(false);
    const skippedSell = plans.skipped.find((plan) => plan.direction === "SELL");
    expect(skippedSell).toBeDefined();
    expect(skippedSell!.status).toBe("skipped");
    expect(skippedSell!.skipReason).toMatch(/already .*sell zone/i);
    expect(skippedSell!.skipReason).toContain("2,440.00");
  });

  it("pauses limit entries while a risk gate is closed", () => {
    const response = buildScanResponse({ sessionOpen: false });
    expect(response.verdict).toBe("WAIT");
    expect(response.limitPlans?.entriesPausedReason).toMatch(/Entries are paused/i);
    expect(response.limitPlans?.entriesPausedReasonMy).toMatch(/[\u1000-\u109f]/);
  });
});

describe("news bias from actual vs forecast", () => {
  const release = (
    title: string,
    actual: number | null,
    forecast: number | null,
    timestamp = "2026-12-20T13:30:00.000Z",
    extra: Partial<EconomicRelease> = {},
  ): EconomicRelease => ({
    id: `${title}-${timestamp}`,
    title,
    timestamp,
    impact: "High",
    currency: "USD",
    actual,
    forecast,
    previous: null,
    actualText: null,
    forecastText: null,
    previousText: null,
    period: null,
    ...extra,
  });
  const calendarWith = (
    releases: EconomicRelease[],
    overrides: Partial<CalendarSnapshot> = {},
  ): CalendarSnapshot => ({
    available: true,
    fetchedAt: fixtureNow.toISOString(),
    source: "Test USD calendar",
    releases,
    ...overrides,
  });

  it("reads hotter-than-forecast inflation as bearish for gold and cites the real values", () => {
    const bias = buildNewsBias({
      calendar: calendarWith([
        release("Core PCE Price Index MoM", 0.3, 0.2, "2026-12-20T13:30:00.000Z", {
          actualText: "0.3%",
          forecastText: "0.2%",
        }),
      ]),
      now: fixtureNow,
      timeframe: "15M",
      plans: null,
    });
    expect(bias.bias).toBe("bearish");
    expect(bias.label).toBe("Bearish for gold");
    expect(bias.reason).toContain("Core PCE Price Index MoM 0.3% vs 0.2% forecast");
    expect(bias.reason).toMatch(/not a guarantee/i);
    expect(bias.releases).toHaveLength(1);
    expect(bias.releases[0]).toMatchObject({
      actual: "0.3%",
      forecast: "0.2%",
      surprise: "above",
      goldEffect: "bearish",
    });
    expect(bias.windowRule).toMatch(/30 minutes before to 30 minutes after/i);
  });

  it("reads weaker US data and higher jobless claims as bullish for gold", () => {
    const weakData = buildNewsBias({
      calendar: calendarWith([release("Durable Goods Orders MoM", -1.6, -0.6)]),
      now: fixtureNow,
      timeframe: "15M",
      plans: null,
    });
    expect(weakData.bias).toBe("bullish");
    expect(weakData.releases[0]?.goldEffect).toBe("bullish");

    const claims = buildNewsBias({
      calendar: calendarWith([
        release("Initial Jobless Claims", 240, 200, "2026-12-20T13:30:00.000Z", {
          actualText: "240K",
          forecastText: "200K",
        }),
      ]),
      now: fixtureNow,
      timeframe: "15M",
      plans: null,
    });
    expect(claims.bias).toBe("bullish");
    expect(claims.releases[0]?.goldEffect).toBe("bullish");
  });

  it("stays neutral when actual matches forecast or surprises offset", () => {
    const inline = buildNewsBias({
      calendar: calendarWith([release("Core PCE Price Index MoM", 0.2, 0.2)]),
      now: fixtureNow,
      timeframe: "15M",
      plans: null,
    });
    expect(inline.bias).toBe("neutral");
    expect(inline.score).toBe(0);
    expect(inline.releases[0]?.surprise).toBe("inline");

    const offsetting = buildNewsBias({
      calendar: calendarWith([
        release("Core PCE Price Index MoM", 0.3, 0.2),
        release("Durable Goods Orders MoM", -1.6, -0.6),
      ]),
      now: fixtureNow,
      timeframe: "15M",
      plans: null,
    });
    expect(offsetting.bias).toBe("neutral");
    expect(offsetting.reason).toMatch(/offsetting surprises/i);
  });

  it("never invents values when the calendar is unavailable or a forecast is missing", () => {
    const unavailable = buildNewsBias({
      calendar: calendarWith([], { available: false, reason: "Calendar feed down." }),
      now: fixtureNow,
      timeframe: "15M",
      plans: null,
    });
    expect(unavailable.bias).toBe("unavailable");
    expect(unavailable.releases).toEqual([]);
    expect(unavailable.reason).toContain("Calendar feed down.");

    const missingForecast = buildNewsBias({
      calendar: calendarWith([release("Core PCE Price Index MoM", 0.3, null)]),
      now: fixtureNow,
      timeframe: "15M",
      plans: null,
    });
    expect(missingForecast.bias).toBe("neutral");
    expect(missingForecast.releases).toEqual([]);
    expect(missingForecast.reason).toMatch(/no released high-impact USD event/i);
  });

  it("combines the bias with an active zone as 'from X, may move to Y' scenario", () => {
    const response = buildScanResponse({
      sessionOpen: false,
      calendar: calendarWith([
        release("Core PCE Price Index MoM", 0.3, 0.2, "2026-12-20T13:30:00.000Z", {
          actualText: "0.3%",
          forecastText: "0.2%",
        }),
      ]),
    });
    expect(response.verdict).toBe("WAIT");
    expect(response.limitPlans?.active.length).toBeGreaterThan(0);
    expect(response.newsBias?.bias).toBe("bearish");
    expect(response.newsBias?.scenario).toMatch(
      /Bearish scenario: from the .* sell zone, price may move toward/i,
    );
    expect(response.newsBias?.scenario).toMatch(/not a guarantee/i);
    expect(response.newsBias?.scenarioMy).toMatch(/[\u1000-\u109f]/);
  });
});

describe("screenshot estimate limit plans", () => {
  function rangingCandles(): ScreenshotCandle[] {
    const candles: ScreenshotCandle[] = [];
    for (let index = 0; index < 29; index += 1) {
      const base = 3303 + Math.sin(index / 2.1) * 2.2;
      candles.push({
        open: base,
        high: base + 0.6,
        low: base - 0.6,
        close: base + (index % 2 === 0 ? 0.15 : -0.15),
      });
    }
    candles.push({ open: 3303, high: 3303.6, low: 3302.7, close: 3303.1 });
    return candles;
  }

  it("maps visible key levels and limit plans on a valid XAUUSD WAIT chart", () => {
    const candles = rangingCandles();
    const result = evaluateScreenshotCzt({
      read: {
        readable: true,
        symbol: "OANDA:XAUUSD",
        timeframe: "15m",
        price: 3303.1,
        candles,
        notes: [],
      },
      requestedTimeframe: "15M",
      now: new Date("2026-12-23T10:00:00.000Z"),
      confirmedPrice: 3303.1,
    });
    expect(result.verdict).toBe("WAIT");
    expect(result.keyLevels).toBeDefined();
    expect(result.keyLevels!.poc).toBeNull();
    expect(result.keyLevels!.prevDayHigh).toBeNull();
    expect(
      result.keyLevels!.swingHighs.length + result.keyLevels!.swingLows.length,
    ).toBeGreaterThan(0);
    expect(result.limitPlans).toBeDefined();
    expect(result.limitPlans!.active.length + result.limitPlans!.skipped.length).toBeGreaterThan(0);
    for (const plan of result.limitPlans!.active) {
      expect(plan.riskReward).toBeGreaterThanOrEqual(3);
      expect(plan.spotSource).toBe("Confirmed screenshot price");
    }
    expect(result.newsBias?.bias).toBe("unavailable");
    expect(result.newsBias?.reason).toMatch(/not read from the image/i);
    expect(result.newsBias?.releases).toEqual([]);
  });

  it("does not map limit plans for a non-XAUUSD screenshot", () => {
    const result = evaluateScreenshotCzt({
      read: {
        readable: true,
        symbol: "EURUSD",
        timeframe: "15m",
        price: 3303.1,
        candles: rangingCandles(),
        notes: [],
      },
      requestedTimeframe: "15M",
      now: new Date("2026-12-23T10:00:00.000Z"),
    });
    expect(result.verdict).toBe("WAIT");
    expect(result.limitPlans?.active).toEqual([]);
    expect(result.limitPlans?.skipped).toEqual([]);
  });
});
