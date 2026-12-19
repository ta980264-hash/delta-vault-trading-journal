import { useEffect, useState } from "react";

const TRADES_KEY = "delta-vault.trades.v1";
const RISK_LIMIT_KEY = "delta-vault.daily-risk-limit.v1";
const CHANGE_EVENT = "delta-vault:journal-change";

export type TradeEntry = {
  id: string;
  instrument: string;
  direction: "Buy" | "Sell";
  outcome: "Win" | "Loss" | "Break-even";
  pnlUsd: number;
  riskPercent: number;
  riskReward: number | null;
  emotion: string;
  setupRating: string;
  reflection: string;
  tradedAt: string;
};

function validTrade(value: unknown): value is TradeEntry {
  if (!value || typeof value !== "object") return false;
  const trade = value as Partial<TradeEntry>;
  return (
    typeof trade.id === "string" &&
    trade.id.length > 0 &&
    trade.id.length <= 100 &&
    ["XAUUSD", "EURUSD", "GBPUSD", "USDJPY"].includes(String(trade.instrument)) &&
    (trade.direction === "Buy" || trade.direction === "Sell") &&
    ["Win", "Loss", "Break-even"].includes(String(trade.outcome)) &&
    typeof trade.pnlUsd === "number" &&
    Number.isFinite(trade.pnlUsd) &&
    Math.abs(trade.pnlUsd) <= 1_000_000_000 &&
    typeof trade.riskPercent === "number" &&
    Number.isFinite(trade.riskPercent) &&
    trade.riskPercent > 0 &&
    trade.riskPercent <= 100 &&
    (trade.riskReward === null ||
      (typeof trade.riskReward === "number" &&
        Number.isFinite(trade.riskReward) &&
        trade.riskReward > 0)) &&
    typeof trade.emotion === "string" &&
    typeof trade.setupRating === "string" &&
    typeof trade.reflection === "string" &&
    trade.reflection.length <= 2000 &&
    typeof trade.tradedAt === "string" &&
    !Number.isNaN(Date.parse(trade.tradedAt))
  );
}

export function readTrades(): TradeEntry[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(TRADES_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(validTrade).slice(0, 5000) : [];
  } catch {
    return [];
  }
}

function announceChange() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function saveTrade(trade: TradeEntry) {
  const trades = readTrades();
  try {
    window.localStorage.setItem(TRADES_KEY, JSON.stringify([trade, ...trades].slice(0, 5000)));
    announceChange();
    return true;
  } catch {
    return false;
  }
}

export function useTrades(): TradeEntry[] {
  const [trades, setTrades] = useState<TradeEntry[]>([]);
  useEffect(() => {
    const refresh = () => setTrades(readTrades());
    refresh();
    window.addEventListener(CHANGE_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(CHANGE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return trades;
}

export function readDailyRiskLimit(): number {
  try {
    const value = Number(window.localStorage.getItem(RISK_LIMIT_KEY));
    return Number.isFinite(value) && value > 0 && value <= 100 ? value : 2;
  } catch {
    return 2;
  }
}

export function saveDailyRiskLimit(value: number) {
  if (!Number.isFinite(value) || value <= 0 || value > 100) return;
  try {
    window.localStorage.setItem(RISK_LIMIT_KEY, String(value));
    announceChange();
  } catch {
    // Keep the current in-memory view usable when browser storage is unavailable.
  }
}

export function useDailyRiskLimit(): [number, (value: number) => void] {
  const [limit, setLimit] = useState(2);
  useEffect(() => {
    const refresh = () => setLimit(readDailyRiskLimit());
    refresh();
    window.addEventListener(CHANGE_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(CHANGE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return [
    limit,
    (value) => {
      saveDailyRiskLimit(value);
      setLimit(value);
    },
  ];
}

export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function parseRiskReward(value: string): number | null {
  const match = value.trim().match(/^(?:1\s*[:/]\s*)?(\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const number = Number(match[1]);
  return Number.isFinite(number) && number > 0 ? number : null;
}
