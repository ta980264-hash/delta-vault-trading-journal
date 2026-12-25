import { describe, expect, it } from "vitest";
import {
  computeJournalStats,
  formatRMultiple,
  formatSignedUsd,
  pnlTone,
} from "@/lib/journal-stats";
import type { TradeEntry } from "@/lib/trades";

function trade(overrides: Partial<TradeEntry> = {}): TradeEntry {
  return {
    id: "trade-1",
    instrument: "XAUUSD",
    direction: "Buy",
    outcome: "Win",
    pnlUsd: 100,
    riskPercent: 1,
    riskReward: 2,
    emotion: "Focused",
    setupRating: "A — Strong setup",
    reflection: "",
    tradedAt: "2026-12-01T12:00:00.000Z",
    session: "London",
    setupType: "Breakout",
    followedPlan: true,
    mistakeTags: [],
    rMultiple: null,
    beforeImagePath: null,
    afterImagePath: null,
    ...overrides,
  };
}

describe("computeJournalStats", () => {
  it("returns empty-safe placeholders when there are no trades", () => {
    const stats = computeJournalStats([]);
    expect(stats.total).toBe(0);
    expect(stats.winRate).toBeNull();
    expect(stats.avgR).toBeNull();
    expect(stats.profitFactor).toBeNull();
    expect(stats.bestSession).toBeNull();
    expect(stats.worstSession).toBeNull();
    expect(stats.mistakeCosts).toEqual([]);
    expect(stats.planAdherence.rate).toBeNull();
  });

  it("computes win rate, net P&L, average R and profit factor", () => {
    const stats = computeJournalStats([
      trade({ id: "1", pnlUsd: 300, rMultiple: 2 }),
      trade({ id: "2", pnlUsd: 100, rMultiple: 1 }),
      trade({ id: "3", outcome: "Loss", pnlUsd: -100, rMultiple: -1 }),
      trade({ id: "4", outcome: "Loss", pnlUsd: -100, rMultiple: null }),
      trade({ id: "5", outcome: "Break-even", pnlUsd: 0 }),
    ]);

    expect(stats.total).toBe(5);
    expect(stats.wins).toBe(2);
    expect(stats.losses).toBe(2);
    expect(stats.breakEven).toBe(1);
    expect(stats.winRate).toBe(0.5);
    expect(stats.netPnl).toBe(200);
    expect(stats.grossProfit).toBe(400);
    expect(stats.grossLoss).toBe(200);
    expect(stats.profitFactor).toBe(2);
    expect(stats.avgR).toBeCloseTo(2 / 3);
    expect(stats.rSample).toBe(3);
  });

  it("flags profit factor as infinite when there are no losing trades", () => {
    const stats = computeJournalStats([
      trade({ id: "1", pnlUsd: 50, rMultiple: 1.5 }),
      trade({ id: "2", pnlUsd: 25, rMultiple: -0.5 }),
    ]);

    expect(stats.profitFactor).toBe(Number.POSITIVE_INFINITY);
    expect(stats.avgR).toBeCloseTo(0.5);
  });

  it("ranks sessions and treats a single session as having no worst comparison", () => {
    const single = computeJournalStats([trade({ session: "London" })]);
    expect(single.bestSession).toEqual({ session: "London", netPnl: 100, trades: 1 });
    expect(single.worstSession).toBeNull();

    const multi = computeJournalStats([
      trade({ id: "1", session: "London", pnlUsd: 200 }),
      trade({ id: "2", session: "New York", pnlUsd: -150, outcome: "Loss" }),
      trade({ id: "3", session: "Asia", pnlUsd: 50 }),
      trade({ id: "4", session: "", pnlUsd: 10 }),
    ]);

    expect(multi.bestSession).toEqual({ session: "London", netPnl: 200, trades: 1 });
    expect(multi.worstSession).toEqual({ session: "New York", netPnl: -150, trades: 1 });
  });

  it("totals losses per mistake tag and ignores tagged winners", () => {
    const stats = computeJournalStats([
      trade({
        id: "1",
        outcome: "Loss",
        pnlUsd: -120,
        mistakeTags: ["fomo", "moved_sl"],
      }),
      trade({ id: "2", outcome: "Loss", pnlUsd: -80, mistakeTags: ["fomo", "fomo"] }),
      trade({ id: "3", outcome: "Loss", pnlUsd: -30, mistakeTags: ["early_exit"] }),
      trade({ id: "4", pnlUsd: 200, mistakeTags: ["fomo"] }),
    ]);

    expect(stats.mistakeCosts).toEqual([
      { tag: "fomo", lost: 200, trades: 2 },
      { tag: "moved_sl", lost: 120, trades: 1 },
      { tag: "early_exit", lost: 30, trades: 1 },
    ]);
  });

  it("tracks plan adherence only for entries that answered the question", () => {
    const stats = computeJournalStats([
      trade({ id: "1", followedPlan: true }),
      trade({ id: "2", followedPlan: true }),
      trade({ id: "3", followedPlan: false }),
      trade({ id: "4", followedPlan: null }),
    ]);

    expect(stats.planAdherence).toEqual({ followed: 2, tracked: 3, rate: 2 / 3 });
  });
});

describe("journal stat formatting", () => {
  it("formats signed dollars and R multiples", () => {
    expect(formatSignedUsd(240)).toBe("+$240");
    expect(formatSignedUsd(-50.5)).toBe("-$50.50");
    expect(formatSignedUsd(0)).toBe("$0");
    expect(formatSignedUsd(Number.POSITIVE_INFINITY)).toBe("—");
    expect(formatRMultiple(2)).toBe("+2.00R");
    expect(formatRMultiple(-1.25)).toBe("-1.25R");
  });

  it("maps P&L values to profit, loss and flat tones", () => {
    expect(pnlTone(10)).toBe("profit");
    expect(pnlTone(-10)).toBe("loss");
    expect(pnlTone(0)).toBe("flat");
  });
});
