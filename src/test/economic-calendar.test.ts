import { describe, expect, it } from "vitest";
import { formatCalendarNumber, parseTradingViewCalendar } from "@/lib/economic-calendar";

describe("TradingView high-impact USD calendar parsing", () => {
  const raw = {
    status: "ok",
    result: [
      {
        id: "a",
        title: "Core PCE Price Index MoM",
        country: "US",
        importance: 1,
        date: "2026-12-23T13:30:00.000Z",
        actual: 0.3,
        forecast: 0.2,
        previous: 0.2,
        unit: "%",
        currency: "USD",
      },
      {
        id: "b",
        title: "Nonfarm Payrolls",
        country: "US",
        importance: 1,
        date: "2027-01-08T13:30:00.000Z",
        actual: null,
        forecast: 80,
        previous: -6,
        scale: "K",
      },
      {
        id: "c",
        title: "Low impact release",
        country: "US",
        importance: -1,
        date: "2026-12-23T13:30:00.000Z",
        actual: 1,
        forecast: 2,
      },
      {
        id: "d",
        title: "EU CPI",
        country: "EU",
        importance: 1,
        date: "2026-12-23T13:30:00.000Z",
        actual: 1,
        forecast: 2,
      },
    ],
  };

  it("keeps only high-impact US releases and transcribes actual/forecast values verbatim", () => {
    const events = parseTradingViewCalendar(raw);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      title: "Core PCE Price Index MoM",
      impact: "High",
      actual: 0.3,
      forecast: 0.2,
      previous: 0.2,
      actualText: "0.3%",
      forecastText: "0.2%",
      previousText: "0.2%",
    });
    // An upcoming release has no actual yet: the value stays null, nothing is filled in.
    expect(events[1]).toMatchObject({
      title: "Nonfarm Payrolls",
      actual: null,
      forecast: 80,
      forecastText: "80K",
    });
    expect(events.map((event) => event.timestamp)).toEqual([
      "2026-12-23T13:30:00.000Z",
      "2027-01-08T13:30:00.000Z",
    ]);
  });

  it("returns no events for malformed payloads and never fabricates values", () => {
    expect(parseTradingViewCalendar(null)).toEqual([]);
    expect(parseTradingViewCalendar({ result: "nope" })).toEqual([]);
    expect(
      parseTradingViewCalendar({
        result: [{ country: "US", importance: 1, title: "Bad date", date: "not-a-date" }],
      }),
    ).toEqual([]);
    expect(formatCalendarNumber(null, "%")).toBeNull();
    expect(formatCalendarNumber(0.25, "%")).toBe("0.25%");
  });
});
