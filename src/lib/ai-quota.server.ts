import type { SupabaseClient } from "@supabase/supabase-js";

export const AI_FEATURES = ["screenshot_scan", "mentor_trade", "mentor_weekly"] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

export const AI_DAILY_LIMITS: Record<AiFeature, number> = {
  screenshot_scan: 20,
  mentor_trade: 10,
  mentor_weekly: 3,
};

export type AiQuotaState = {
  allowed: boolean;
  remaining: number;
  limit: number;
};

export type AiQuotaSummary = {
  limit: number;
  used: number;
  remaining: number;
  resetAt: string;
};

export function utcDateKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Daily counters reset at 00:00 UTC. */
export function utcResetAt(now = new Date()): string {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
  ).toISOString();
}

function rowFromRpc(data: unknown): { allowed?: unknown; remaining?: unknown } | null {
  const value = Array.isArray(data) ? data[0] : data;
  return value && typeof value === "object"
    ? (value as { allowed?: unknown; remaining?: unknown })
    : null;
}

/** Atomically increments the user's daily counter through the service-role-only SQL function. */
export async function consumeAiQuota(
  database: SupabaseClient,
  userId: string,
  feature: AiFeature,
): Promise<AiQuotaState> {
  const limit = AI_DAILY_LIMITS[feature];
  const { data, error } = await database.rpc("consume_ai_quota", {
    p_user_id: userId,
    p_feature: feature,
    p_limit: limit,
  });
  if (error) throw error;
  const row = rowFromRpc(data);
  const remainingRaw = Number(row?.remaining);
  return {
    allowed: row?.allowed === true,
    remaining: Number.isFinite(remainingRaw) ? Math.max(0, Math.trunc(remainingRaw)) : 0,
    limit,
  };
}

/** Returns one unit after a failed AI call so provider errors do not burn the daily allowance. */
export async function refundAiQuota(
  database: SupabaseClient,
  userId: string,
  feature: AiFeature,
): Promise<void> {
  const usageDate = utcDateKey();
  try {
    const { data } = await database
      .from("ai_daily_usage")
      .select("used")
      .eq("user_id", userId)
      .eq("usage_date", usageDate)
      .eq("feature", feature)
      .maybeSingle();
    const used = Number((data as { used?: number } | null)?.used ?? 0);
    if (used <= 0) return;
    await database
      .from("ai_daily_usage")
      .update({ used: used - 1, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("usage_date", usageDate)
      .eq("feature", feature)
      .gt("used", 0);
  } catch {
    // Refunds are best-effort; the quota still fails closed at the database.
  }
}

export async function readAiQuota(
  database: SupabaseClient,
  userId: string,
  feature: AiFeature,
): Promise<AiQuotaSummary> {
  const limit = AI_DAILY_LIMITS[feature];
  const usageDate = utcDateKey();
  const { data, error } = await database
    .from("ai_daily_usage")
    .select("used")
    .eq("user_id", userId)
    .eq("usage_date", usageDate)
    .eq("feature", feature)
    .maybeSingle();
  if (error) throw error;
  const used = Math.max(0, Math.trunc(Number((data as { used?: number } | null)?.used ?? 0)));
  return { limit, used, remaining: Math.max(0, limit - used), resetAt: utcResetAt() };
}
