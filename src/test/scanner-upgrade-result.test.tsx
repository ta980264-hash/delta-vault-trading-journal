import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ScannerResultCard } from "@/components/scanner-result";
import type { CalendarSnapshot } from "@/lib/scanner-analysis";
import { buildScanResponse } from "./scanner-fixtures";

afterEach(() => cleanup());

const bearishCalendar: CalendarSnapshot = {
  available: true,
  fetchedAt: "2026-12-21T10:00:00.000Z",
  source: "Test USD calendar",
  releases: [
    {
      id: "pce",
      title: "Core PCE Price Index MoM",
      timestamp: "2026-12-20T13:30:00.000Z",
      impact: "High",
      currency: "USD",
      actual: 0.3,
      forecast: 0.2,
      previous: 0.2,
      actualText: "0.3%",
      forecastText: "0.2%",
      previousText: "0.2%",
      period: "Nov",
    },
  ],
};

describe("Scanner upgrade result blocks", () => {
  it("replaces a bare WAIT with key levels, liquidity zones, a limit plan and news bias", () => {
    const result = buildScanResponse({ sessionOpen: false, calendar: bearishCalendar });
    render(
      <ScannerResultCard result={result} onSave={() => {}} isSaving={false} isSaved={false} />,
    );

    expect(screen.getByText("WAIT")).toBeInTheDocument();
    expect(screen.getByText(/KEY LEVELS & LIQUIDITY ZONES/)).toBeInTheDocument();
    expect(screen.getAllByText(/Buy-side liquidity/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Sell-side liquidity/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Equal highs/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Equal lows/).length).toBeGreaterThan(0);
    expect(screen.getByText("Prev day high")).toBeInTheDocument();
    expect(screen.getByText("Prev day low")).toBeInTheDocument();

    expect(screen.getByText(/LIMIT PLAN · NO MARKET ENTRY/)).toBeInTheDocument();
    expect(screen.getAllByText(/BUY LIMIT|SELL LIMIT/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Limit zone").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Invalidation/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Scenario, not a guarantee/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Entries are paused/)).toBeInTheDocument();

    expect(screen.getByText(/NEWS BIAS · ACTUAL VS FORECAST/)).toBeInTheDocument();
    expect(screen.getByText("Bearish for gold")).toBeInTheDocument();
    expect(
      screen.getByText(/Core PCE Price Index MoM 0\.3% vs 0\.2% forecast/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Bearish scenario: from the .* sell zone, price may move toward/i),
    ).toBeInTheDocument();
  });

  it("shows key levels and news bias on an actionable BUY without a limit plan", () => {
    const result = buildScanResponse();
    render(
      <ScannerResultCard result={result} onSave={() => {}} isSaving={false} isSaved={false} />,
    );

    expect(screen.getByText("BUY")).toBeInTheDocument();
    expect(screen.getByText(/KEY LEVELS & LIQUIDITY ZONES/)).toBeInTheDocument();
    expect(screen.queryByText(/LIMIT PLAN · NO MARKET ENTRY/)).not.toBeInTheDocument();
    expect(screen.getByText("Neutral for gold")).toBeInTheDocument();
    expect(screen.getByText(/NEWS BIAS · ACTUAL VS FORECAST/)).toBeInTheDocument();
  });
});
