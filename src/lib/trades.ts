import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { JournalTradeRow } from "@/lib/supabase";
import { getSupabaseClient } from "@/lib/supabase";

const TRADES_KEY = "delta-vault.trades.v1";
const RISK_LIMIT_KEY = "delta-vault.daily-risk-limit.v1";
const CHANGE_EVENT = "delta-vault:journal-change";
const JOURNAL_OWNER_KEY = "delta-vault.trades.migration-owner.v1";

export type TradeEntry = {
  id: string;
  accountUserId?: string;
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
    (trade.accountUserId === undefined || typeof trade.accountUserId === "string") &&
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

export function saveTrade(trade: TradeEntry, userId?: string) {
  const trades = readTrades();
  const ownedTrade = userId ? { ...trade, accountUserId: userId } : trade;
  try {
    window.localStorage.setItem(TRADES_KEY, JSON.stringify([ownedTrade, ...trades].slice(0, 5000)));
    announceChange();
    return true;
  } catch {
    return false;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const JOURNAL_PAGE_SIZE = 1000;

function toJournalRow(trade: TradeEntry, userId: string): JournalTradeRow {
  return {
    id: trade.id,
    user_id: userId,
    instrument: trade.instrument as JournalTradeRow["instrument"],
    direction: trade.direction,
    outcome: trade.outcome,
    pnl_usd: trade.pnlUsd,
    risk_percent: trade.riskPercent,
    risk_reward: trade.riskReward,
    emotion: trade.emotion,
    setup_rating: trade.setupRating,
    reflection: trade.reflection,
    traded_at: new Date(trade.tradedAt).toISOString(),
    created_at: new Date(trade.tradedAt).toISOString(),
  };
}

function fromJournalRow(row: JournalTradeRow): TradeEntry {
  return {
    id: row.id,
    instrument: row.instrument,
    direction: row.direction,
    outcome: row.outcome,
    pnlUsd: Number(row.pnl_usd),
    riskPercent: Number(row.risk_percent),
    riskReward: row.risk_reward === null ? null : Number(row.risk_reward),
    emotion: row.emotion,
    setupRating: row.setup_rating,
    reflection: row.reflection,
    tradedAt: row.traded_at,
  };
}

function readJournalMigrationOwner(): string | null | undefined {
  try {
    return window.localStorage.getItem(JOURNAL_OWNER_KEY);
  } catch {
    return undefined;
  }
}

function localTradesForUser(userId: string | null): TradeEntry[] {
  const owner = readJournalMigrationOwner();
  return readTrades().filter((trade) =>
    userId
      ? trade.accountUserId === userId || (trade.accountUserId === undefined && owner === userId)
      : trade.accountUserId === undefined,
  );
}

async function syncAndLoadTrades(userId: string): Promise<TradeEntry[]> {
  const client = getSupabaseClient();
  if (!client) return localTradesForUser(userId);

  const localTrades = readTrades();
  const migrationOwner = readJournalMigrationOwner();
  const importableTrades = localTrades.filter(
    (trade) =>
      trade.accountUserId === userId ||
      (trade.accountUserId === undefined &&
        migrationOwner !== undefined &&
        (migrationOwner === null || migrationOwner === userId)),
  );
  const remoteIds = new Set<string>();
  for (let offset = 0; ; offset += JOURNAL_PAGE_SIZE) {
    const { data, error } = await client
      .from("journal_trades")
      .select("id")
      .eq("user_id", userId)
      .range(offset, offset + JOURNAL_PAGE_SIZE - 1);
    if (error) throw error;
    for (const row of data ?? []) remoteIds.add(row.id);
    if (!data || data.length < JOURNAL_PAGE_SIZE) break;
  }

  const imports = importableTrades
    .filter((trade) => UUID_PATTERN.test(trade.id) && !remoteIds.has(trade.id))
    .map((trade) => toJournalRow(trade, userId));
  for (let offset = 0; offset < imports.length; offset += 250) {
    const { error } = await client
      .from("journal_trades")
      .upsert(imports.slice(offset, offset + 250), { onConflict: "id" });
    if (error) throw error;
  }
  if (migrationOwner === null) {
    try {
      window.localStorage.setItem(JOURNAL_OWNER_KEY, userId);
    } catch {
      // Account data stays authoritative when the local ownership marker cannot be saved.
    }
  }

  const rows: JournalTradeRow[] = [];
  for (let offset = 0; ; offset += JOURNAL_PAGE_SIZE) {
    const { data, error } = await client
      .from("journal_trades")
      .select(
        "id,user_id,instrument,direction,outcome,pnl_usd,risk_percent,risk_reward,emotion,setup_rating,reflection,traded_at,created_at",
      )
      .eq("user_id", userId)
      .order("traded_at", { ascending: false })
      .range(offset, offset + JOURNAL_PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as JournalTradeRow[]));
    if (!data || data.length < JOURNAL_PAGE_SIZE) break;
  }
  return rows.map(fromJournalRow);
}

export async function saveTradeToAccount(trade: TradeEntry, userId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !UUID_PATTERN.test(trade.id)) return false;
  const { error } = await client
    .from("journal_trades")
    .upsert(toJournalRow(trade, userId), { onConflict: "id" });
  return !error;
}

export function useTrades(): TradeEntry[] {
  const client = getSupabaseClient();
  const queryClient = useQueryClient();
  const sessionQuery = useQuery({
    queryKey: ["vault-session"],
    queryFn: async () => {
      if (!client) return null;
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      return data.session;
    },
  });
  const userId = sessionQuery.data?.user.id ?? null;
  const tradesQuery = useQuery({
    queryKey: ["journal-trades", userId],
    enabled: !sessionQuery.isPending,
    queryFn: () => (userId ? syncAndLoadTrades(userId) : Promise.resolve(readTrades())),
  });

  useEffect(() => {
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["journal-trades", userId] });
    };
    window.addEventListener(CHANGE_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(CHANGE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [queryClient, userId]);

  if (sessionQuery.isPending || sessionQuery.isError) return [];
  return tradesQuery.data ?? localTradesForUser(userId);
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
