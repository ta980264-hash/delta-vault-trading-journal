import { describe, expect, it } from "vitest";
import { formatCountdown, getMarketSession } from "@/lib/market-session";
import { parseRiskReward } from "@/lib/trades";

describe("live market calculations", () => {
  it.each([
    ["2026-12-18T07:59:00Z", "Asian / Tokyo", "Session changes", 1],
    ["2026-12-18T08:00:00Z", "London", "Session changes", 300],
    ["2026-12-18T13:00:00Z", "London / New York Overlap", "Session changes", 180],
    ["2026-12-18T16:00:00Z", "New York", "Session changes", 300],
    ["2026-12-18T21:00:00Z", "Market Closed / Low Liquidity", "Tokyo session opens", 180],
    ["2026-12-19T12:00:00Z", "Market Closed", "Market reopens", 2160],
  ])("maps %s to the correct UTC session", (instant, name, countdownLabel, minutes) => {
    const session = getMarketSession(new Date(instant));
    expect(session.name).toBe(name);
    expect(session.countdownLabel).toBe(countdownLabel);
    expect(session.countdownMinutes).toBe(minutes);
  });

  it("formats a session countdown with padded hours and minutes", () => {
    expect(formatCountdown(185)).toBe("03h 05m");
  });

  it.each([
    ["1 : 3", 3],
    ["2.5", 2.5],
    ["invalid", null],
    ["0", null],
  ])("parses a risk/reward entry %s", (value, expected) => {
    expect(parseRiskReward(value)).toBe(expected);
  });
});
