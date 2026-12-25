import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TradeEntry } from "@/lib/trades";

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const { mockUseVaultAccount, mockUseTrades } = vi.hoisted(() => ({
  mockUseVaultAccount: vi.fn(),
  mockUseTrades: vi.fn(),
}));

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, children }: { to: string; children: ReactNode }) =>
      React.createElement("a", { href: to }, children),
  };
});
vi.mock("@/components/subscriptions", () => ({ useVaultAccount: mockUseVaultAccount }));
vi.mock("@/lib/trades", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/trades")>();
  return { ...actual, useTrades: mockUseTrades };
});

import { MentorReview } from "@/components/mentor-review";

const proAccount = {
  activeSubscription: { plan: "weekly", status: "active" },
  loading: false,
  subscriptionLoading: false,
  user: { id: "verified-user" },
};

function trade(day: number, outcome: TradeEntry["outcome"] = "Win"): TradeEntry {
  return {
    id: `trade-${day}`,
    instrument: "XAUUSD",
    direction: "Buy",
    outcome,
    pnlUsd: outcome === "Win" ? 100 : outcome === "Loss" ? -50 : 0,
    riskPercent: 1,
    riskReward: 2,
    emotion: "Focused",
    setupRating: "A — Strong setup",
    reflection: "Followed the plan.",
    tradedAt: `2026-12-${String(day).padStart(2, "0")}T12:00:00.000Z`,
    session: "London",
    setupType: "Breakout",
    followedPlan: true,
    mistakeTags: [],
    rMultiple: null,
    beforeImagePath: null,
    afterImagePath: null,
  };
}

describe("7-Day Mentor Psychology Review", () => {
  beforeEach(() => {
    mockUseVaultAccount.mockReset();
    mockUseTrades.mockReset();
  });

  afterEach(() => cleanup());

  it("shows the Pro pricing preview to free users", () => {
    mockUseVaultAccount.mockReturnValue({ ...proAccount, activeSubscription: null, user: null });
    mockUseTrades.mockReturnValue([]);

    renderWithQuery(<MentorReview />);

    expect(screen.getByText("Pro Only — Weekly $4.99 / Monthly $14.99")).toBeTruthy();
  });

  it("shows the exact journal-day progress for Pro users under seven days", () => {
    mockUseVaultAccount.mockReturnValue(proAccount);
    mockUseTrades.mockReturnValue([trade(10), trade(11, "Loss"), trade(12)]);

    renderWithQuery(<MentorReview />);

    expect(
      screen.getByText("3 / 7 days logged — keep journaling to unlock your weekly mentor review"),
    ).toBeTruthy();
  });

  it("unlocks the weekly review after seven distinct journal dates", () => {
    mockUseVaultAccount.mockReturnValue(proAccount);
    mockUseTrades.mockReturnValue([
      trade(10),
      trade(11, "Loss"),
      trade(12),
      trade(13, "Break-even"),
      trade(14),
      trade(15, "Loss"),
      trade(16),
    ]);

    renderWithQuery(<MentorReview />);

    expect(
      screen.getByRole("heading", { name: "Patterns from your seven most recent journal days." }),
    ).toBeTruthy();
    expect(screen.getByText("4W · 2L · 1 BE")).toBeTruthy();
    expect(screen.getByText("Focused")).toBeTruthy();
    expect(screen.getByText("3 RULES + LAST WEEK CHECK")).toBeTruthy();
    expect(screen.getByRole("button", { name: /generate weekly ai review/i })).toBeTruthy();
  });
});
