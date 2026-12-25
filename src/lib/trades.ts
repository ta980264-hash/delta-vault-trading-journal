import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { JournalTradeRow } from "@/lib/supabase";
import { getSupabaseClient } from "@/lib/supabase";
import {
  isLocalImageDataUrl,
  isStorageImagePath,
  isValidJournalImageValue,
} from "@/lib/journal-images";

const TRADES_KEY = "delta-vault.trades.v1";
const RISK_LIMIT_KEY = "delta-vault.daily-risk-limit.v1";
const CHANGE_EVENT = "delta-vault:journal-change";
const JOURNAL_OWNER_KEY = "delta-vault.trades.migration-owner.v1";
const PENDING_SAVES_KEY = "delta-vault.trades.pending-saves.v1";
const PENDING_DELETES_KEY = "delta-vault.trades.pending-deletes.v1";

export const INSTRUMENTS = ["XAUUSD", "EURUSD", "GBPUSD", "USDJPY"] as const;
export const SESSIONS = ["Asia", "London", "New York"] as const;
export type TradeSession = (typeof SESSIONS)[number];

export const MISTAKE_TAGS = [
  { id: "fomo", label: "FOMO" },
  { id: "revenge", label: "Revenge" },
  { id: "moved_sl", label: "Moved SL" },
  { id: "early_exit", label: "Early exit" },
  { id: "overlot", label: "Overlot" },
  { id: "news", label: "News" },
] as const;
export type MistakeTag = (typeof MISTAKE_TAGS)[number]["id"];
export const MISTAKE_TAG_IDS: MistakeTag[] = MISTAKE_TAGS.map((tag) => tag.id);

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
  session: string;
  setupType: string;
  followedPlan: boolean | null;
  mistakeTags: MistakeTag[];
  rMultiple: number | null;
  beforeImagePath: string | null;
  afterImagePath: string | null;
};

type PendingOp = { id: string; userId: string };

function normalizeMistakeTags(value: unknown): MistakeTag[] {
  if (!Array.isArray(value)) return [];
  const tags = new Set<MistakeTag>();
  for (const item of value) {
    if (typeof item === "string" && (MISTAKE_TAG_IDS as string[]).includes(item)) {
      tags.add(item as MistakeTag);
    }
  }
  return [...tags];
}

function normalizeImageValue(value: unknown): string | null {
  return isValidJournalImageValue(value) ? value : null;
}

function normalizeSession(value: unknown): string {
  return typeof value === "string" && (SESSIONS as readonly string[]).includes(value) ? value : "";
}

function normalizeTrade(value: unknown): TradeEntry | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const {
    id,
    accountUserId,
    instrument,
    direction,
    outcome,
    pnlUsd,
    riskPercent,
    riskReward,
    emotion,
    setupRating,
    reflection,
    tradedAt,
    session: rawSession,
    setupType: rawSetupType,
    followedPlan: rawFollowedPlan,
    mistakeTags: rawMistakeTags,
    rMultiple: rawRMultiple,
    beforeImagePath: rawBeforeImagePath,
    afterImagePath: rawAfterImagePath,
  } = raw;

  if (typeof id !== "string" || id.length === 0 || id.length > 100) return null;
  if (accountUserId !== undefined && typeof accountUserId !== "string") return null;
  if (!(INSTRUMENTS as readonly string[]).includes(String(instrument))) return null;
  if (direction !== "Buy" && direction !== "Sell") return null;
  if (outcome !== "Win" && outcome !== "Loss" && outcome !== "Break-even") return null;
  if (typeof pnlUsd !== "number" || !Number.isFinite(pnlUsd) || Math.abs(pnlUsd) > 1_000_000_000) {
    return null;
  }
  if (
    typeof riskPercent !== "number" ||
    !Number.isFinite(riskPercent) ||
    riskPercent <= 0 ||
    riskPercent > 100
  ) {
    return null;
  }
  if (
    riskReward !== null &&
    (typeof riskReward !== "number" || !Number.isFinite(riskReward) || riskReward <= 0)
  ) {
    return null;
  }
  if (typeof emotion !== "string" || typeof setupRating !== "string") return null;
  if (typeof reflection !== "string" || reflection.length > 2000) return null;
  if (typeof tradedAt !== "string" || Number.isNaN(Date.parse(tradedAt))) return null;

  const rMultiple =
    typeof rawRMultiple === "number" &&
    Number.isFinite(rawRMultiple) &&
    Math.abs(rawRMultiple) <= 100
      ? rawRMultiple
      : null;

  return {
    id,
    ...(typeof accountUserId === "string" ? { accountUserId } : {}),
    instrument: String(instrument),
    direction,
    outcome,
    pnlUsd,
    riskPercent,
    riskReward: riskReward === null ? null : Number(riskReward),
    emotion,
    setupRating,
    reflection,
    tradedAt,
    session: normalizeSession(rawSession),
    setupType: typeof rawSetupType === "string" ? rawSetupType.trim().slice(0, 60) : "",
    followedPlan: typeof rawFollowedPlan === "boolean" ? rawFollowedPlan : null,
    mistakeTags: normalizeMistakeTags(rawMistakeTags),
    rMultiple,
    beforeImagePath: normalizeImageValue(rawBeforeImagePath),
    afterImagePath: normalizeImageValue(rawAfterImagePath),
  };
}

export function readTrades(): TradeEntry[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(TRADES_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeTrade)
      .filter((trade): trade is TradeEntry => trade !== null)
      .slice(0, 5000);
  } catch {
    return [];
  }
}

function announceChange() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function writeTrades(trades: TradeEntry[]): boolean {
  try {
    window.localStorage.setItem(TRADES_KEY, JSON.stringify(trades.slice(0, 5000)));
    return true;
  } catch {
    return false;
  }
}

export function saveTradeLocal(trade: TradeEntry, userId?: string, notify = true): boolean {
  const ownedTrade: TradeEntry = userId ? { ...trade, accountUserId: userId } : trade;
  const trades = readTrades();
  const next = [ownedTrade, ...trades.filter((item) => item.id !== ownedTrade.id)];
  const saved = writeTrades(next);
  if (saved && notify) announceChange();
  return saved;
}

export function saveTrade(trade: TradeEntry, userId?: string) {
  return saveTradeLocal(trade, userId, true);
}

export function deleteTradeLocal(tradeId: string, notify = true): void {
  const remaining = readTrades().filter((trade) => trade.id !== tradeId);
  if (writeTrades(remaining) && notify) announceChange();
}

function readPending(key: string): PendingOp[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingOp =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as PendingOp).id === "string" &&
        typeof (item as PendingOp).userId === "string",
    );
  } catch {
    return [];
  }
}

function writePending(key: string, ops: PendingOp[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(ops));
  } catch {
    // Retry metadata is best-effort; the local trade still remains on this device.
  }
}

function addPending(key: string, id: string, userId: string): void {
  const ops = readPending(key);
  if (ops.some((op) => op.id === id && op.userId === userId)) return;
  writePending(key, [...ops, { id, userId }].slice(-1000));
}

function removePending(key: string, id: string, userId: string): void {
  writePending(
    key,
    readPending(key).filter((op) => !(op.id === id && op.userId === userId)),
  );
}

export function markPendingSave(id: string, userId: string): void {
  addPending(PENDING_SAVES_KEY, id, userId);
}

export function clearPendingSave(id: string, userId: string): void {
  removePending(PENDING_SAVES_KEY, id, userId);
}

export function markPendingDelete(id: string, userId: string): void {
  addPending(PENDING_DELETES_KEY, id, userId);
}

export function clearPendingDelete(id: string, userId: string): void {
  removePending(PENDING_DELETES_KEY, id, userId);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const JOURNAL_PAGE_SIZE = 1000;
const JOURNAL_COLUMNS =
  "id,user_id,instrument,direction,outcome,pnl_usd,risk_percent,risk_reward,emotion,setup_rating,reflection,traded_at,created_at,session,setup_type,followed_plan,mistake_tags,r_multiple,before_image_path,after_image_path";

function toJournalRow(trade: TradeEntry, userId: string): Omit<JournalTradeRow, "created_at"> {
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
    session: normalizeSession(trade.session),
    setup_type: trade.setupType.trim().slice(0, 60),
    followed_plan: typeof trade.followedPlan === "boolean" ? trade.followedPlan : null,
    mistake_tags: normalizeMistakeTags(trade.mistakeTags),
    r_multiple: trade.rMultiple,
    // Device-only guest data URLs never leave the browser; account charts live in the private bucket.
    before_image_path: isStorageImagePath(trade.beforeImagePath) ? trade.beforeImagePath : null,
    after_image_path: isStorageImagePath(trade.afterImagePath) ? trade.afterImagePath : null,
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
    session: normalizeSession(row.session),
    setupType: typeof row.setup_type === "string" ? row.setup_type : "",
    followedPlan: typeof row.followed_plan === "boolean" ? row.followed_plan : null,
    mistakeTags: normalizeMistakeTags(row.mistake_tags),
    rMultiple:
      typeof row.r_multiple === "number" && Number.isFinite(row.r_multiple)
        ? Number(row.r_multiple)
        : null,
    beforeImagePath: normalizeImageValue(row.before_image_path),
    afterImagePath: normalizeImageValue(row.after_image_path),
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

function sortByTradedAtDesc(trades: TradeEntry[]): TradeEntry[] {
  return [...trades].sort((a, b) => Date.parse(b.tradedAt) - Date.parse(a.tradedAt));
}

async function syncAndLoadTrades(userId: string): Promise<TradeEntry[]> {
  const client = getSupabaseClient();
  if (!client) return localTradesForUser(userId);

  const deletedOps = readPending(PENDING_DELETES_KEY).filter((op) => op.userId === userId);
  const deletedIds = new Set(deletedOps.map((op) => op.id));
  const deletableIds = [...deletedIds].filter((id) => UUID_PATTERN.test(id));
  if (deletableIds.length) {
    const { error } = await client
      .from("journal_trades")
      .delete()
      .eq("user_id", userId)
      .in("id", deletableIds);
    if (!error) {
      writePending(
        PENDING_DELETES_KEY,
        readPending(PENDING_DELETES_KEY).filter(
          (op) => !(op.userId === userId && deletedIds.has(op.id)),
        ),
      );
    }
  }

  const localTrades = readTrades();
  const migrationOwner = readJournalMigrationOwner();
  const importableTrades = localTrades.filter(
    (trade) =>
      !deletedIds.has(trade.id) &&
      (trade.accountUserId === userId ||
        (trade.accountUserId === undefined &&
          migrationOwner !== undefined &&
          (migrationOwner === null || migrationOwner === userId))),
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

  const pendingSaves = readPending(PENDING_SAVES_KEY).filter((op) => op.userId === userId);
  for (const op of pendingSaves) {
    if (deletedIds.has(op.id)) {
      clearPendingSave(op.id, userId);
      continue;
    }
    const localTrade = localTrades.find((trade) => trade.id === op.id);
    if (!localTrade) {
      clearPendingSave(op.id, userId);
      continue;
    }
    if (!UUID_PATTERN.test(localTrade.id)) continue;
    const { error } = await client
      .from("journal_trades")
      .upsert(toJournalRow(localTrade, userId), { onConflict: "id" });
    if (!error) clearPendingSave(op.id, userId);
  }

  const rows: JournalTradeRow[] = [];
  for (let offset = 0; ; offset += JOURNAL_PAGE_SIZE) {
    const { data, error } = await client
      .from("journal_trades")
      .select(JOURNAL_COLUMNS)
      .eq("user_id", userId)
      .order("traded_at", { ascending: false })
      .range(offset, offset + JOURNAL_PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as JournalTradeRow[]));
    if (!data || data.length < JOURNAL_PAGE_SIZE) break;
  }

  const remainingPending = new Set(
    readPending(PENDING_SAVES_KEY)
      .filter((op) => op.userId === userId)
      .map((op) => op.id),
  );
  const localById = new Map(
    readTrades()
      .filter((trade) => trade.accountUserId === userId)
      .map((trade) => [trade.id, trade]),
  );
  const merged = rows
    .filter((row) => !deletedIds.has(row.id))
    .map((row) => {
      const trade = fromJournalRow(row);
      if (!remainingPending.has(trade.id)) return trade;
      return localById.get(trade.id) ?? trade;
    });
  for (const id of remainingPending) {
    if (deletedIds.has(id) || merged.some((trade) => trade.id === id)) continue;
    const pendingTrade = localById.get(id);
    if (pendingTrade) merged.push(pendingTrade);
  }
  return sortByTradedAtDesc(merged);
}

export async function saveTradeToAccount(trade: TradeEntry, userId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !UUID_PATTERN.test(trade.id)) return false;
  try {
    const { error } = await client
      .from("journal_trades")
      .upsert(toJournalRow(trade, userId), { onConflict: "id" });
    return !error;
  } catch {
    return false;
  }
}

export async function deleteTradeFromAccount(tradeId: string, userId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !UUID_PATTERN.test(tradeId)) return false;
  try {
    const { error } = await client
      .from("journal_trades")
      .delete()
      .eq("id", tradeId)
      .eq("user_id", userId);
    return !error;
  } catch {
    return false;
  }
}

function useTradesQuery(): { trades: TradeEntry[]; loading: boolean } {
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

  // Keep first render identical on the server (no storage access) and the client.
  if (sessionQuery.isPending) return { trades: [], loading: true };
  if (sessionQuery.isError) return { trades: [], loading: false };
  const localTrades = localTradesForUser(userId);
  return {
    trades: tradesQuery.data ?? localTrades,
    loading: !tradesQuery.data && tradesQuery.isPending && localTrades.length === 0,
  };
}

export function useTrades(): TradeEntry[] {
  return useTradesQuery().trades;
}

export function useTradesState(): { trades: TradeEntry[]; loading: boolean } {
  return useTradesQuery();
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

export function suggestSession(date: Date): TradeSession {
  const hour = date.getUTCHours();
  if (hour >= 7 && hour < 12) return "London";
  if (hour >= 12 && hour < 21) return "New York";
  return "Asia";
}

export { isLocalImageDataUrl, isStorageImagePath };
