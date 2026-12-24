import type { MistakeTag, TradeEntry } from "@/lib/trades";

export type SessionPerformance = {
  session: string;
  netPnl: number;
  trades: number;
};

export type MistakeCost = {
  tag: MistakeTag;
  lost: number;
  trades: number;
};

export type JournalStats = {
  total: number;
  wins: number;
  losses: number;
  breakEven: number;
  winRate: number | null;
  netPnl: number;
  grossProfit: number;
  grossLoss: number;
  avgR: number | null;
  rSample: number;
  profitFactor: number | null;
  bestSession: SessionPerformance | null;
  worstSession: SessionPerformance | null;
  mistakeCosts: MistakeCost[];
  planAdherence: { followed: number; tracked: number; rate: number | null };
};

function roundPnl(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeJournalStats(trades: TradeEntry[]): JournalStats {
  let wins = 0;
  let losses = 0;
  let breakEven = 0;
  let netPnl = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let rTotal = 0;
  let rSample = 0;
  let followed = 0;
  let tracked = 0;
  const sessionTotals = new Map<string, SessionPerformance>();
  const mistakeTotals = new Map<MistakeTag, { lost: number; trades: number }>();

  for (const trade of trades) {
    if (!Number.isFinite(trade.pnlUsd)) continue;
    netPnl += trade.pnlUsd;
    if (trade.pnlUsd > 0) grossProfit += trade.pnlUsd;
    if (trade.pnlUsd < 0) grossLoss += Math.abs(trade.pnlUsd);

    if (trade.outcome === "Win") wins += 1;
    else if (trade.outcome === "Loss") losses += 1;
    else breakEven += 1;

    if (typeof trade.rMultiple === "number" && Number.isFinite(trade.rMultiple)) {
      rTotal += trade.rMultiple;
      rSample += 1;
    }

    if (typeof trade.followedPlan === "boolean") {
      tracked += 1;
      if (trade.followedPlan) followed += 1;
    }

    if (trade.session) {
      const entry = sessionTotals.get(trade.session) ?? {
        session: trade.session,
        netPnl: 0,
        trades: 0,
      };
      entry.netPnl += trade.pnlUsd;
      entry.trades += 1;
      sessionTotals.set(trade.session, entry);
    }

    if (trade.pnlUsd < 0 && trade.mistakeTags.length) {
      for (const tag of new Set(trade.mistakeTags)) {
        const entry = mistakeTotals.get(tag) ?? { lost: 0, trades: 0 };
        entry.lost += Math.abs(trade.pnlUsd);
        entry.trades += 1;
        mistakeTotals.set(tag, entry);
      }
    }
  }

  const sessions = [...sessionTotals.values()].sort((a, b) => b.netPnl - a.netPnl);
  const decisive = wins + losses;
  let profitFactor: number | null = null;
  if (grossLoss > 0) profitFactor = grossProfit / grossLoss;
  else if (grossProfit > 0) profitFactor = Number.POSITIVE_INFINITY;

  const mistakeCosts = [...mistakeTotals.entries()]
    .map(([tag, value]) => ({ tag, lost: roundPnl(value.lost), trades: value.trades }))
    .filter((entry) => entry.lost > 0)
    .sort((a, b) => b.lost - a.lost);

  return {
    total: trades.length,
    wins,
    losses,
    breakEven,
    winRate: decisive > 0 ? wins / decisive : null,
    netPnl: roundPnl(netPnl),
    grossProfit: roundPnl(grossProfit),
    grossLoss: roundPnl(grossLoss),
    avgR: rSample > 0 ? rTotal / rSample : null,
    rSample,
    profitFactor,
    bestSession: sessions[0] ?? null,
    worstSession: sessions.length > 1 ? sessions[sessions.length - 1]! : null,
    mistakeCosts,
    planAdherence: {
      followed,
      tracked,
      rate: tracked > 0 ? followed / tracked : null,
    },
  };
}

export function formatSignedUsd(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  const absolute = Math.abs(value);
  const fractionDigits = Number.isInteger(absolute) ? 0 : 2;
  return `${sign}$${absolute.toLocaleString("en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: 2,
  })}`;
}

export function formatRMultiple(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}R`;
}

export function pnlTone(value: number): "profit" | "loss" | "flat" {
  if (value > 0) return "profit";
  if (value < 0) return "loss";
  return "flat";
}
