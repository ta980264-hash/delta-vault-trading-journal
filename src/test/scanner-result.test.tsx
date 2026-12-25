import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScannerResultCard } from "@/components/scanner-result";
import { evaluateScreenshotCzt, type ScreenshotCandle } from "@/lib/screenshot-czt";
import { buildScanResponse } from "./scanner-fixtures";

afterEach(() => cleanup());

describe("Redesigned scanner result", () => {
  it("shows the BUY badge, score, spot label, zone chart, Burmese mentor and journal save", () => {
    const result = buildScanResponse({ basis: 12.5 });
    const onSave = vi.fn();
    render(<ScannerResultCard result={result} onSave={onSave} isSaving={false} isSaved={false} />);

    expect(screen.getByText("BUY")).toBeInTheDocument();
    expect(screen.getByText("CHECKLIST SCORE")).toBeInTheDocument();
    expect(screen.getAllByText(/Spot \(adjusted\)/).length).toBeGreaterThan(0);
    expect(
      screen.getByRole("img", {
        name: /spot-adjusted XAUUSD 15M chart with BUY entry, stop-loss and take-profit zones/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Profit zone \(entry → TP\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Risk zone \(entry → SL\)/i)).toBeInTheDocument();
    expect(screen.getByText(/AI MENTOR/)).toBeInTheDocument();
    expect(document.querySelector(".mentor-burmese")?.textContent).toContain("BUY");
    expect(screen.getAllByText("Entry").length).toBeGreaterThan(0);
    expect(screen.getByText("Breakeven (+1R)")).toBeInTheDocument();
    expect(screen.getByText("Take profit")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /save to journal/i }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("lists exact BUY and SELL candle-close trigger plans while the verdict is WAIT", () => {
    const result = buildScanResponse({ sessionOpen: false, basis: 12.5 });
    render(
      <ScannerResultCard result={result} onSave={() => {}} isSaving={false} isSaved={false} />,
    );

    expect(screen.getByText("WAIT")).toBeInTheDocument();
    expect(screen.getByText(/WAIT · EXACT CANDLE-CLOSE TRIGGERS/)).toBeInTheDocument();
    expect(screen.getByText("BUY SETUP")).toBeInTheDocument();
    expect(screen.getByText("SELL SETUP")).toBeInTheDocument();
    expect(screen.getAllByText("Breakout close")).toHaveLength(2);
    expect(screen.getAllByText("Sweep & reclaim")).toHaveLength(2);
    expect(screen.getAllByText(/candle closes above/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/candle closes below/i).length).toBeGreaterThan(0);
    expect(
      screen.getByRole("img", {
        name: /spot-adjusted XAUUSD 15M chart with volume profile levels; verdict is WAIT/i,
      }),
    ).toBeInTheDocument();
  });

  it("labels delayed input without forcing a WAIT verdict", () => {
    const result = buildScanResponse({ delayed: true, basis: 12.5 });
    render(
      <ScannerResultCard result={result} onSave={() => {}} isSaving={false} isSaved={false} />,
    );

    expect(screen.getByText("BUY")).toBeInTheDocument();
    expect(screen.getByText("DELAYED data")).toBeInTheDocument();
    expect(screen.queryByText(/DELAYED · WAIT/)).not.toBeInTheDocument();
  });
});

function screenshotReadCandles(): ScreenshotCandle[] {
  const candles: ScreenshotCandle[] = [];
  for (let index = 0; index < 39; index += 1) {
    const base = 3318 - index * 0.2;
    candles.push({ open: base, high: base + 1.1, low: base - 1.1, close: base - 0.25 });
  }
  candles.push({ open: 3310.2, high: 3313, low: 3307.8, close: 3312 });
  return candles;
}

function buildScreenshotResponse(options: { confirmedPrice?: number; symbol?: string } = {}) {
  return evaluateScreenshotCzt({
    read: {
      readable: true,
      symbol: options.symbol ?? "OANDA:XAUUSD",
      timeframe: "3m",
      price: 3312,
      candles: screenshotReadCandles(),
      notes: [],
    },
    requestedTimeframe: "3M",
    now: new Date("2026-12-23T10:00:00.000Z"),
    ...(options.confirmedPrice ? { confirmedPrice: options.confirmedPrice } : {}),
  });
}

describe("Screenshot estimate result card", () => {
  it("labels the estimate, lists unverified gates and blocks saving until the price is confirmed", () => {
    const result = buildScreenshotResponse();
    const onSave = vi.fn();
    render(<ScannerResultCard result={result} onSave={onSave} isSaving={false} isSaved={false} />);

    expect(screen.getByText("BUY")).toBeInTheDocument();
    expect(screen.getAllByText("Screenshot estimate").length).toBeGreaterThan(0);
    expect(screen.getByText("Price unconfirmed")).toBeInTheDocument();
    expect(screen.getByText("Read price confirmed")).toBeInTheDocument();
    expect(screen.getByText(/Not verifiable from a screenshot/i)).toBeInTheDocument();
    const save = screen.getByRole("button", { name: /confirm read price to save/i });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("allows saving once the user confirms the read price", () => {
    const result = buildScreenshotResponse({ confirmedPrice: 3312.4 });
    const onSave = vi.fn();
    render(<ScannerResultCard result={result} onSave={onSave} isSaving={false} isSaved={false} />);

    expect(screen.getByText("Price confirmed")).toBeInTheDocument();
    const save = screen.getByRole("button", { name: /save screenshot estimate to journal/i });
    expect(save).not.toBeDisabled();
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("shows the expired banner and disables saving after two candles", () => {
    const result = buildScreenshotResponse({ confirmedPrice: 3312.4 });
    render(
      <ScannerResultCard
        result={result}
        onSave={() => {}}
        isSaving={false}
        isSaved={false}
        expired
        remainingLabel="0:00"
      />,
    );

    expect(screen.getByText(/expired after 2 × 3M candles/i)).toBeInTheDocument();
    expect(screen.getByText(/SCREENSHOT ESTIMATE · EXPIRED/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /estimate expired — run a new screenshot scan/i }),
    ).toBeDisabled();
  });

  it("returns WAIT for a non-XAUUSD screenshot without trade levels", () => {
    const result = buildScreenshotResponse({ symbol: "EURUSD" });
    render(
      <ScannerResultCard result={result} onSave={() => {}} isSaving={false} isSaved={false} />,
    );

    expect(screen.getByText("WAIT")).toBeInTheDocument();
    expect(screen.getAllByText(/shows EURUSD, not XAUUSD/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /confirm read price to save/i })).toBeDisabled();
  });
});
