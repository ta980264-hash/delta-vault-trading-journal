import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AI_DAILY_LIMITS,
  consumeAiQuota,
  readAiQuota,
  refundAiQuota,
  utcDateKey,
} from "@/lib/ai-quota.server";

describe("AI daily quota helpers", () => {
  it("consumes quota through the service-role SQL function with the feature limit", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValue({ data: [{ allowed: true, remaining: 19 }], error: null });
    const database = { rpc } as unknown as SupabaseClient;
    const state = await consumeAiQuota(database, "user-1", "screenshot_scan");
    expect(rpc).toHaveBeenCalledWith("consume_ai_quota", {
      p_user_id: "user-1",
      p_feature: "screenshot_scan",
      p_limit: AI_DAILY_LIMITS.screenshot_scan,
    });
    expect(state).toEqual({ allowed: true, remaining: 19, limit: 20 });
  });

  it("fails closed when the quota function refuses or errors", async () => {
    const refused = {
      rpc: vi.fn().mockResolvedValue({ data: [{ allowed: false, remaining: 0 }], error: null }),
    } as unknown as SupabaseClient;
    expect(await consumeAiQuota(refused, "user-1", "mentor_weekly")).toEqual({
      allowed: false,
      remaining: 0,
      limit: 3,
    });

    const failing = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } }),
    } as unknown as SupabaseClient;
    await expect(consumeAiQuota(failing, "user-1", "mentor_trade")).rejects.toBeTruthy();
  });

  it("reads today's usage for the status display", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: { used: 4 }, error: null });
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle,
    };
    const database = { from: vi.fn(() => chain) } as unknown as SupabaseClient;
    const summary = await readAiQuota(database, "user-1", "mentor_trade");
    expect(summary).toMatchObject({ limit: 10, used: 4, remaining: 6 });
    expect(summary.resetAt).toMatch(/T00:00:00\.000Z$/);
  });

  it("refunds one unit only when usage exists", async () => {
    const updates: unknown[] = [];
    type Chain = {
      select: () => Chain;
      update: (payload: unknown) => Chain;
      eq: () => Chain;
      gt: () => Promise<{ data: null; error: null }>;
      maybeSingle: () => Promise<{ data: { used: number }; error: null }>;
    };
    const makeDb = (used: number) => {
      const chain: Chain = {
        select: () => chain,
        update: (payload) => {
          updates.push(payload);
          return chain;
        },
        eq: () => chain,
        gt: () => Promise.resolve({ data: null, error: null }),
        maybeSingle: () => Promise.resolve({ data: { used }, error: null }),
      };
      return { from: vi.fn(() => chain) } as unknown as SupabaseClient;
    };

    await refundAiQuota(makeDb(0), "user-1", "screenshot_scan");
    expect(updates).toHaveLength(0);

    await refundAiQuota(makeDb(2), "user-1", "screenshot_scan");
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ used: 1 });
    expect(utcDateKey(new Date("2026-12-24T23:59:59.000Z"))).toBe("2026-12-24");
  });
});
