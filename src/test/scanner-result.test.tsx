import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScannerResultCard } from "@/components/scanner-result";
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
