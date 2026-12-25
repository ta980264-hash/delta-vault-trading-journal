import { describe, expect, it } from "vitest";
import {
  localDateKeyAt,
  mondayOf,
  mentorTradeFingerprint,
  mentorWeeklyWindow,
  parseMentorContent,
  ruleBasedTradeReview,
  ruleBasedWeeklyReview,
  weeklyMentorFingerprint,
  type TradeLikeForMentor,
} from "@/lib/mentor-review";

const MYANMAR = /[\u1000-\u109F]/;

function trade(overrides: Partial<TradeLikeForMentor> = {}): TradeLikeForMentor {
  return {
    id: overrides.id ?? "trade-1",
    instrument: "XAUUSD",
    direction: "Buy",
    outcome: "Loss",
    pnlUsd: -50,
    riskPercent: 1,
    riskReward: null,
    emotion: "FOMO",
    setupRating: "C — Outside my plan",
    reflection: "",
    tradedAt: "2026-12-20T10:00:00.000Z",
    session: "London",
    setupType: "",
    followedPlan: false,
    mistakeTags: ["fomo"],
    rMultiple: null,
    beforeImagePath: null,
    afterImagePath: null,
    ...overrides,
  };
}

describe("rule-based trade mentor fallback", () => {
  it("turns journal fields into grounded feedback", () => {
    const content = ruleBasedTradeReview(trade(), [trade({ id: "old-1" })], "en");
    expect(content.summary).toContain("XAUUSD Buy");
    expect(content.whatWasGood.length).toBeGreaterThan(0);
    expect(content.whatToFix.join(" ")).toMatch(/outside your plan/i);
    expect(content.whatToFix.join(" ")).toMatch(/FOMO/);
    expect(content.whatToAvoid.join(" ")).toMatch(/FOMO/);
    expect(content.nextStep).toMatch(/Before the next entry/i);
    expect(content.repeatedMistakes.join(" ")).toMatch(/FOMO appears on 2/);
  });

  it("does not report repeated mistakes without journal evidence", () => {
    const content = ruleBasedTradeReview(trade(), [], "en");
    expect(content.repeatedMistakes).toEqual([]);
  });

  it("replies in Burmese when the user's language is Burmese", () => {
    const content = ruleBasedTradeReview(trade(), [], "my");
    expect(content.summary).toMatch(MYANMAR);
    expect(content.whatToFix.join(" ")).toMatch(MYANMAR);
    expect(content.nextStep).toMatch(MYANMAR);
    expect(content.whatToAvoid.join(" ")).toMatch(MYANMAR);
  });

  it("recognises disciplined trades", () => {
    const content = ruleBasedTradeReview(
      trade({
        outcome: "Win",
        pnlUsd: 120,
        riskReward: 3,
        rMultiple: 2.5,
        emotion: "Focused",
        setupRating: "A — Strong setup",
        reflection: "Waited for the sweep and reclaim.",
        followedPlan: true,
        mistakeTags: [],
        beforeImagePath: "a.jpg",
        afterImagePath: "b.jpg",
      }),
      [],
      "en",
    );
    expect(content.whatWasGood.join(" ")).toMatch(/followed your written plan/i);
    expect(content.whatWasGood.join(" ")).toMatch(/2\.50R/);
    expect(content.whatWasGood.join(" ")).toMatch(/before and after chart images/i);
    expect(content.whatToFix.join(" ")).not.toMatch(/no planned R:R/i);
  });
});

describe("weekly mentor window", () => {
  it("groups journal days in the user's timezone and keys the week by its Monday", () => {
    expect(localDateKeyAt(new Date("2026-12-20T18:30:00.000Z"), 390)).toBe("2026-12-21");
    expect(localDateKeyAt(new Date("2026-12-20T18:30:00.000Z"), 0)).toBe("2026-12-20");
    expect(mondayOf("2026-12-20")).toBe("2026-12-14");
    expect(mondayOf("2026-12-16")).toBe("2026-12-14");
    expect(mondayOf("2026-12-21")).toBe("2026-12-21");
  });

  it("selects the seven most recent journal days and ignores older trades", () => {
    const trades = [
      trade({ id: "old", tradedAt: "2026-12-01T10:00:00.000Z" }),
      ...Array.from({ length: 7 }, (_, index) =>
        trade({
          id: `d${index}`,
          tradedAt: `2026-12-${String(14 + index).padStart(2, "0")}T10:00:00.000Z`,
        }),
      ),
      trade({ id: "d1b", tradedAt: "2026-12-15T15:00:00.000Z" }),
    ];
    const window = mentorWeeklyWindow(trades, 0);
    expect(window.dayKeys).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
    expect(window.weekStart).toBe("2026-12-14");
    expect(window.trades.map((item) => item.id)).not.toContain("old");
    expect(window.trades).toHaveLength(8);
  });
});

describe("review fingerprints", () => {
  it("changes when a trade field or image changes", () => {
    const base = trade();
    const fingerprint = mentorTradeFingerprint(base);
    expect(mentorTradeFingerprint({ ...base })).toBe(fingerprint);
    expect(mentorTradeFingerprint({ ...base, reflection: "changed" })).not.toBe(fingerprint);
    expect(mentorTradeFingerprint({ ...base, mistakeTags: ["fomo", "revenge"] })).not.toBe(
      fingerprint,
    );
    expect(mentorTradeFingerprint({ ...base, afterImagePath: "user/trade/after-1.jpg" })).not.toBe(
      fingerprint,
    );
  });

  it("changes the weekly fingerprint when a trade is added or edited", () => {
    const first = trade({ id: "a" });
    const second = trade({ id: "b", tradedAt: "2026-12-19T10:00:00.000Z" });
    const initial = weeklyMentorFingerprint([first, second]);
    expect(weeklyMentorFingerprint([second, first])).toBe(initial);
    expect(weeklyMentorFingerprint([first])).not.toBe(initial);
    expect(weeklyMentorFingerprint([first, { ...second, outcome: "Win" }])).not.toBe(initial);
  });
});

describe("rule-based weekly fallback", () => {
  const reviewTrades = [
    trade({
      id: "w1",
      tradedAt: "2026-12-15T10:00:00.000Z",
      outcome: "Win",
      pnlUsd: 100,
      riskReward: 2,
      followedPlan: true,
      mistakeTags: [],
      emotion: "Focused",
    }),
    trade({
      id: "w2",
      tradedAt: "2026-12-16T10:00:00.000Z",
      outcome: "Loss",
      mistakeTags: ["fomo"],
    }),
    trade({
      id: "w3",
      tradedAt: "2026-12-17T10:00:00.000Z",
      outcome: "Loss",
      mistakeTags: ["fomo"],
      riskReward: 1,
    }),
  ];

  it("writes exactly three rules for next week and checks last week's rules", () => {
    const content = ruleBasedWeeklyReview(reviewTrades, ["Old rule one", "Old rule two"], "en");
    expect(content.rulesForNextWeek).toHaveLength(3);
    expect(content.rulesForNextWeek.join(" ")).toMatch(/planned R:R/i);
    expect(content.rulesForNextWeek.join(" ")).toMatch(/FOMO/);
    expect(content.lastWeekRuleCheck).toHaveLength(2);
    expect(content.lastWeekRuleCheck[0]).toMatchObject({
      rule: "Old rule one",
      followed: "unclear",
    });
    expect(content.repeatedMistakes.join(" ")).toMatch(/FOMO/);
    expect(content.whatToFix.join(" ")).toMatch(/planned R:R/);
  });

  it("returns no rule checks when last week has no saved rules and replies in Burmese", () => {
    const content = ruleBasedWeeklyReview(reviewTrades, [], "my");
    expect(content.lastWeekRuleCheck).toEqual([]);
    expect(content.rulesForNextWeek).toHaveLength(3);
    expect(content.summary).toMatch(MYANMAR);
    expect(content.rulesForNextWeek.join(" ")).toMatch(MYANMAR);
  });
});

describe("mentor content validation", () => {
  it("only accepts complete structures", () => {
    expect(parseMentorContent("trade", { summary: "x" })).toBeNull();
    expect(
      parseMentorContent("trade", {
        summary: "ok",
        whatWasGood: ["a"],
        whatToFix: ["b"],
        nextStep: "c",
        whatToAvoid: ["d"],
        repeatedMistakes: [],
      }),
    ).not.toBeNull();
    expect(
      parseMentorContent("weekly", {
        summary: "ok",
        whatWorked: ["a"],
        whatToFix: ["b"],
        repeatedMistakes: [],
        whatToAvoid: ["d"],
        nextStep: "c",
        rulesForNextWeek: ["one", "two"],
        lastWeekRuleCheck: [],
      }),
    ).toBeNull();
  });
});
