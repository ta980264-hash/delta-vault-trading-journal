import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { JournalTradeRow } from "@/lib/supabase";
import type { MentorReviewRow } from "@/lib/mentor-review";

const { mockGenerate } = vi.hoisted(() => ({ mockGenerate: vi.fn() }));

vi.mock("@/lib/gemini.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/gemini.server")>();
  return { ...actual, generateGeminiJson: mockGenerate };
});

import { GeminiError } from "@/lib/gemini.server";
import { generateTradeMentor, generateWeeklyMentor, MentorServiceError } from "@/lib/mentor.server";
import { MENTOR_FALLBACK_NOTICE } from "@/lib/mentor-review";

const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TRADE_ID = "11111111-1111-4111-8111-111111111111";
const RECENT_ID = "22222222-2222-4222-8222-222222222222";
const BEFORE_PATH = `${USER_ID}/${TRADE_ID}/before-1.jpg`;

type UsageRow = {
  user_id: string;
  usage_date: string;
  feature: string;
  used: number;
  updated_at: string;
};

type FakeState = {
  trades: JournalTradeRow[];
  reviews: MentorReviewRow[];
  usage: UsageRow[];
  images: Record<string, Uint8Array>;
};

type Filter = { col: string; kind: "eq" | "lt" | "gt"; val: unknown };

function fakeDatabase(initial: Partial<FakeState> = {}) {
  const state: FakeState = {
    trades: [],
    reviews: [],
    usage: [],
    images: {},
    ...initial,
  };
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];

  function rowsFor(table: string): Array<Record<string, unknown>> {
    if (table === "journal_trades")
      return state.trades as unknown as Array<Record<string, unknown>>;
    if (table === "mentor_reviews")
      return state.reviews as unknown as Array<Record<string, unknown>>;
    if (table === "ai_daily_usage") return state.usage as unknown as Array<Record<string, unknown>>;
    return [];
  }

  function matches(row: Record<string, unknown>, filters: Filter[]) {
    return filters.every((filter) => {
      const value = row[filter.col];
      if (filter.kind === "eq") return value === filter.val;
      if (filter.kind === "lt") return String(value ?? "") < String(filter.val);
      return Number(value) > Number(filter.val);
    });
  }

  function builder(table: string) {
    let op: "select" | "insert" | "update" = "select";
    let payload: Record<string, unknown> | null = null;
    const filters: Filter[] = [];
    let orderBy: { col: string; asc: boolean } | null = null;
    let limit: number | null = null;

    const run = (mode: "many" | "single" | "maybe") => {
      if (op === "insert" && payload) {
        if (table === "mentor_reviews") {
          const insertPayload = payload;
          const duplicate = state.reviews.some(
            (row) =>
              row.user_id === insertPayload["user_id"] &&
              row.kind === insertPayload["kind"] &&
              row.language === insertPayload["language"] &&
              (row.kind === "trade"
                ? row.trade_id === insertPayload["trade_id"]
                : row.week_start === insertPayload["week_start"]),
          );
          if (duplicate) {
            return { data: null, error: { code: "23505", message: "duplicate key" } };
          }
        }
        const now = new Date().toISOString();
        const row = {
          id: crypto.randomUUID(),
          created_at: now,
          ...payload,
        } as Record<string, unknown>;
        if (table === "mentor_reviews") {
          state.reviews.push(row as unknown as MentorReviewRow);
        }
        return { data: mode === "many" ? [row] : row, error: null };
      }

      const source = rowsFor(table);
      const matched = source.filter((row) => matches(row, filters));
      if (op === "update" && payload) {
        const updated = matched.map((row) => Object.assign(row, payload));
        return { data: mode === "many" ? updated : (updated[0] ?? null), error: null };
      }

      let result = [...matched];
      if (orderBy) {
        const { col, asc } = orderBy;
        result.sort((left, right) => {
          const a = String(left[col] ?? "");
          const b = String(right[col] ?? "");
          return asc ? a.localeCompare(b) : b.localeCompare(a);
        });
      }
      if (limit !== null) result = result.slice(0, limit);
      if (mode === "single") {
        if (!result[0]) {
          return { data: null, error: { code: "PGRST116", message: "no rows" } };
        }
        return { data: result[0], error: null };
      }
      if (mode === "maybe") return { data: result[0] ?? null, error: null };
      return { data: result, error: null };
    };

    const chain: Record<string, unknown> = {
      then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
        return Promise.resolve()
          .then(() => run("many"))
          .then(resolve, reject);
      },
      select: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push({ col, kind: "eq", val });
        return chain;
      },
      lt: (col: string, val: unknown) => {
        filters.push({ col, kind: "lt", val });
        return chain;
      },
      gt: (col: string, val: unknown) => {
        filters.push({ col, kind: "gt", val });
        return chain;
      },
      order: (col: string, options?: { ascending?: boolean }) => {
        orderBy = { col, asc: options?.ascending !== false };
        return chain;
      },
      limit: (count: number) => {
        limit = count;
        return chain;
      },
      insert: (value: Record<string, unknown>) => {
        op = "insert";
        payload = value;
        return chain;
      },
      update: (value: Record<string, unknown>) => {
        op = "update";
        payload = value;
        return chain;
      },
      maybeSingle: () => Promise.resolve(run("maybe")),
      single: () => Promise.resolve(run("single")),
    };
    return chain;
  }

  const database = {
    from: (table: string) => builder(table),
    storage: {
      from: () => ({
        download: async (path: string) => {
          const bytes = state.images[path];
          return bytes
            ? {
                data: {
                  size: bytes.length,
                  arrayBuffer: async () =>
                    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
                },
                error: null,
              }
            : { data: null, error: { message: "not found" } };
        },
      }),
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      const today = new Date().toISOString().slice(0, 10);
      const limit = Number(args["p_limit"]);
      let row = state.usage.find(
        (item) =>
          item.user_id === args["p_user_id"] &&
          item.usage_date === today &&
          item.feature === args["p_feature"],
      );
      if (!row) {
        row = {
          user_id: String(args["p_user_id"]),
          usage_date: today,
          feature: String(args["p_feature"]),
          used: 0,
          updated_at: new Date().toISOString(),
        };
        state.usage.push(row);
      }
      if (row.used >= limit) return { data: [{ allowed: false, remaining: 0 }], error: null };
      row.used += 1;
      return { data: [{ allowed: true, remaining: Math.max(0, limit - row.used) }], error: null };
    },
  };

  return {
    database: database as unknown as SupabaseClient,
    state,
    rpcCalls,
    todayUsage: (feature: string) =>
      state.usage.find(
        (row) =>
          row.feature === feature && row.usage_date === new Date().toISOString().slice(0, 10),
      )?.used ?? 0,
  };
}

function tradeRow(overrides: Partial<JournalTradeRow> = {}): JournalTradeRow {
  return {
    id: TRADE_ID,
    user_id: USER_ID,
    instrument: "XAUUSD",
    direction: "Buy",
    outcome: "Loss",
    pnl_usd: -50,
    risk_percent: 1,
    risk_reward: null,
    emotion: "FOMO",
    setup_rating: "C — Outside my plan",
    reflection: "",
    traded_at: "2026-12-20T10:00:00.000Z",
    created_at: "2026-12-20T10:05:00.000Z",
    session: "London",
    setup_type: "",
    followed_plan: false,
    mistake_tags: ["fomo"],
    r_multiple: null,
    before_image_path: null,
    after_image_path: null,
    ...overrides,
  };
}

const AI_TRADE = {
  summary: "AI trade summary",
  whatWasGood: ["AI good"],
  whatToFix: ["AI fix"],
  nextStep: "AI next",
  whatToAvoid: ["AI avoid"],
  repeatedMistakes: ["AI repeated"],
};

const AI_WEEKLY = {
  summary: "AI week summary",
  whatWorked: ["AI worked"],
  whatToFix: ["AI fix"],
  repeatedMistakes: ["AI repeated"],
  whatToAvoid: ["AI avoid"],
  nextStep: "AI next",
  rulesForNextWeek: ["Rule one", "Rule two", "Rule three"],
  lastWeekRuleCheck: [
    { rule: "Rule A", followed: "yes", evidence: "e1" },
    { rule: "Rule B", followed: "no", evidence: "e2" },
    { rule: "Rule C", followed: "unclear", evidence: "e3" },
  ],
};

function previousWeeklyRow(weekStart: string): MentorReviewRow {
  return {
    id: crypto.randomUUID(),
    user_id: USER_ID,
    kind: "weekly",
    trade_id: null,
    week_start: weekStart,
    language: "en",
    source: "ai",
    fingerprint: "old-fingerprint",
    content: {
      summary: "old",
      whatWorked: ["w"],
      whatToFix: ["f"],
      repeatedMistakes: [],
      whatToAvoid: ["a"],
      nextStep: "n",
      rulesForNextWeek: ["Rule A", "Rule B", "Rule C"],
      lastWeekRuleCheck: [],
    },
    created_at: "2026-12-13T10:00:00.000Z",
    updated_at: "2026-12-13T10:00:00.000Z",
  };
}

describe("mentor server orchestration", () => {
  beforeEach(() => {
    mockGenerate.mockReset();
  });

  it("reviews a Pro trade with Gemini, images, and saves the result so it is not regenerated", async () => {
    const db = fakeDatabase({
      trades: [
        tradeRow({ before_image_path: BEFORE_PATH }),
        tradeRow({
          id: RECENT_ID,
          traded_at: "2026-12-19T10:00:00.000Z",
        }),
      ],
      images: { [BEFORE_PATH]: new Uint8Array([1, 2, 3]) },
    });
    mockGenerate.mockResolvedValue(AI_TRADE);

    const first = await generateTradeMentor({
      database: db.database,
      userId: USER_ID,
      tradeId: TRADE_ID,
      language: "en",
    });
    expect(first).toMatchObject({
      kind: "trade",
      source: "ai",
      cached: false,
      remaining: 9,
      limit: 10,
      notice: null,
    });
    expect(first.content).toMatchObject(AI_TRADE);
    expect(db.state.reviews).toHaveLength(1);
    expect(db.state.reviews[0]).toMatchObject({
      kind: "trade",
      trade_id: TRADE_ID,
      language: "en",
      source: "ai",
    });
    expect(db.state.reviews[0]!.fingerprint).toBeTruthy();
    expect(db.rpcCalls[0]).toMatchObject({
      name: "consume_ai_quota",
      args: { p_user_id: USER_ID, p_feature: "mentor_trade", p_limit: 10 },
    });

    const call = mockGenerate.mock.calls[0]![0] as {
      system: string;
      parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
    };
    expect(call.system).toContain("English");
    expect(call.system).toMatch(/Never invent prices/i);
    expect(call.parts.some((part) => part.inlineData?.mimeType === "image/jpeg")).toBe(true);
    expect(call.parts.find((part) => part.inlineData)?.inlineData?.data).toBe(
      Buffer.from([1, 2, 3]).toString("base64"),
    );
    const promptText = call.parts.find((part) => typeof part.text === "string")?.text ?? "";
    expect(promptText).toContain('"instrument":"XAUUSD"');
    expect(promptText).toMatch(/Before-entry chart image/);

    const second = await generateTradeMentor({
      database: db.database,
      userId: USER_ID,
      tradeId: TRADE_ID,
      language: "en",
    });
    expect(second).toMatchObject({ cached: true, remaining: null, source: "ai" });
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(db.rpcCalls).toHaveLength(1);

    // Editing the trade invalidates the saved fingerprint and regenerates once.
    db.state.trades[0]!.reflection = "Chased the entry after the sweep.";
    const third = await generateTradeMentor({
      database: db.database,
      userId: USER_ID,
      tradeId: TRADE_ID,
      language: "en",
    });
    expect(third.cached).toBe(false);
    expect(mockGenerate).toHaveBeenCalledTimes(2);
    expect(db.state.reviews).toHaveLength(1);
    expect(db.rpcCalls).toHaveLength(2);
  });

  it("drops repeated mistakes the journal history does not support", async () => {
    const db = fakeDatabase({ trades: [tradeRow()] });
    mockGenerate.mockResolvedValue(AI_TRADE);
    const result = await generateTradeMentor({
      database: db.database,
      userId: USER_ID,
      tradeId: TRADE_ID,
      language: "en",
    });
    expect((result.content as typeof AI_TRADE).repeatedMistakes).toEqual([]);
  });

  it("falls back to rule-based feedback and refunds quota when Gemini fails", async () => {
    const db = fakeDatabase({ trades: [tradeRow()] });
    mockGenerate.mockRejectedValue(new GeminiError("provider down", "unavailable"));
    const result = await generateTradeMentor({
      database: db.database,
      userId: USER_ID,
      tradeId: TRADE_ID,
      language: "en",
    });
    expect(result.source).toBe("rules");
    expect(result.notice).toBe(MENTOR_FALLBACK_NOTICE.en);
    expect(result.remaining).toBe(10);
    expect(result.savedAt).toBeNull();
    expect((result.content as { whatToFix: string[] }).whatToFix.join(" ")).toMatch(/FOMO/);
    expect(db.state.reviews).toHaveLength(0);
    expect(db.todayUsage("mentor_trade")).toBe(0);
  });

  it("enforces the daily per-user limit and isolates trades by owner", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const db = fakeDatabase({
      trades: [tradeRow()],
      usage: [
        {
          user_id: USER_ID,
          usage_date: today,
          feature: "mentor_trade",
          used: 10,
          updated_at: `${today}T00:00:00.000Z`,
        },
      ],
    });
    await expect(
      generateTradeMentor({
        database: db.database,
        userId: USER_ID,
        tradeId: TRADE_ID,
        language: "en",
      }),
    ).rejects.toMatchObject({ code: "quota", limit: 10 });
    expect(mockGenerate).not.toHaveBeenCalled();

    const empty = fakeDatabase({ trades: [tradeRow()] });
    await expect(
      generateTradeMentor({
        database: empty.database,
        userId: OTHER_USER,
        tradeId: TRADE_ID,
        language: "en",
      }),
    ).rejects.toBeInstanceOf(MentorServiceError);
    await expect(
      generateTradeMentor({
        database: empty.database,
        userId: OTHER_USER,
        tradeId: TRADE_ID,
        language: "en",
      }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("requires seven journal days and checks last week's saved rules in the weekly review", async () => {
    const weekTrades = Array.from({ length: 7 }, (_, index) =>
      tradeRow({
        id: `3333333${index}-3333-4333-8333-33333333333${index}`,
        traded_at: `2026-12-${String(14 + index).padStart(2, "0")}T10:00:00.000Z`,
        mistake_tags: index >= 5 ? ["fomo"] : [],
      }),
    );
    const tooFew = fakeDatabase({ trades: weekTrades.slice(0, 3) });
    await expect(
      generateWeeklyMentor({
        database: tooFew.database,
        userId: USER_ID,
        language: "en",
        tzOffsetMinutes: 0,
      }),
    ).rejects.toMatchObject({ code: "insufficient_history" });

    const db = fakeDatabase({
      trades: weekTrades,
      reviews: [previousWeeklyRow("2026-12-07")],
    });
    mockGenerate.mockResolvedValue(AI_WEEKLY);

    const result = await generateWeeklyMentor({
      database: db.database,
      userId: USER_ID,
      language: "en",
      tzOffsetMinutes: 0,
    });
    expect(result).toMatchObject({
      kind: "weekly",
      source: "ai",
      cached: false,
      remaining: 2,
      limit: 3,
    });
    expect((result.content as typeof AI_WEEKLY).rulesForNextWeek).toEqual(
      AI_WEEKLY.rulesForNextWeek,
    );
    expect((result.content as typeof AI_WEEKLY).lastWeekRuleCheck).toHaveLength(3);
    const weeklyRows = db.state.reviews.filter((row) => row.kind === "weekly");
    expect(weeklyRows).toHaveLength(2);
    expect(weeklyRows.some((row) => row.week_start === "2026-12-14")).toBe(true);

    const promptText = (mockGenerate.mock.calls[0]![0] as { parts: Array<{ text?: string }> })
      .parts[0]!.text!;
    expect(promptText).toContain("LAST WEEK'S RULES");
    expect(promptText).toContain("Rule A");
    expect(promptText).toMatch(/REVIEW WINDOW: journal days 2026-12-14 → 2026-12-20/);

    const cached = await generateWeeklyMentor({
      database: db.database,
      userId: USER_ID,
      language: "en",
      tzOffsetMinutes: 0,
    });
    expect(cached.cached).toBe(true);
    expect(mockGenerate).toHaveBeenCalledTimes(1);
  });

  it("returns a rule-based weekly fallback with three rules when Gemini fails", async () => {
    const weekTrades = Array.from({ length: 7 }, (_, index) =>
      tradeRow({
        id: `4444444${index}-4444-4444-8444-44444444444${index}`,
        traded_at: `2026-12-${String(14 + index).padStart(2, "0")}T10:00:00.000Z`,
      }),
    );
    const db = fakeDatabase({
      trades: weekTrades,
      reviews: [previousWeeklyRow("2026-12-07")],
    });
    mockGenerate.mockRejectedValue(new GeminiError("down", "unavailable"));
    const result = await generateWeeklyMentor({
      database: db.database,
      userId: USER_ID,
      language: "en",
      tzOffsetMinutes: 0,
    });
    const content = result.content as {
      rulesForNextWeek: string[];
      lastWeekRuleCheck: Array<{ followed: string }>;
    };
    expect(result.source).toBe("rules");
    expect(result.notice).toBe(MENTOR_FALLBACK_NOTICE.en);
    expect(result.remaining).toBe(3);
    expect(content.rulesForNextWeek).toHaveLength(3);
    expect(content.lastWeekRuleCheck).toHaveLength(3);
    expect(content.lastWeekRuleCheck.every((check) => check.followed === "unclear")).toBe(true);
    expect(db.state.reviews).toHaveLength(1);
    expect(db.todayUsage("mentor_weekly")).toBe(0);
  });
});
