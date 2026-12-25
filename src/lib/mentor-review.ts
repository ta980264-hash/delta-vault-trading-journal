import { z } from "zod";

export const MENTOR_LANGUAGES = ["en", "my"] as const;
export type MentorLanguage = (typeof MENTOR_LANGUAGES)[number];
export type MentorReviewKind = "trade" | "weekly";
export type MentorReviewSource = "ai" | "rules";

export const MINIMUM_JOURNAL_DAYS = 7;

export const mentorTradeContentSchema = z.object({
  summary: z.string().min(1).max(600),
  whatWasGood: z.array(z.string().min(1).max(240)).min(1).max(6),
  whatToFix: z.array(z.string().min(1).max(240)).min(1).max(6),
  nextStep: z.string().min(1).max(400),
  whatToAvoid: z.array(z.string().min(1).max(240)).min(1).max(6),
  repeatedMistakes: z.array(z.string().min(1).max(240)).max(6),
});
export type MentorTradeContent = z.infer<typeof mentorTradeContentSchema>;

export const mentorRuleCheckSchema = z.object({
  rule: z.string().min(1).max(240),
  followed: z.enum(["yes", "no", "unclear"]),
  evidence: z.string().min(1).max(300),
});
export type MentorRuleCheck = z.infer<typeof mentorRuleCheckSchema>;

export const mentorWeeklyContentSchema = z.object({
  summary: z.string().min(1).max(600),
  whatWorked: z.array(z.string().min(1).max(240)).min(1).max(6),
  whatToFix: z.array(z.string().min(1).max(240)).min(1).max(6),
  repeatedMistakes: z.array(z.string().min(1).max(240)).max(6),
  whatToAvoid: z.array(z.string().min(1).max(240)).min(1).max(6),
  nextStep: z.string().min(1).max(400),
  rulesForNextWeek: z.array(z.string().min(1).max(240)).length(3),
  lastWeekRuleCheck: z.array(mentorRuleCheckSchema).max(3),
});
export type MentorWeeklyContent = z.infer<typeof mentorWeeklyContentSchema>;

export type MentorReviewContent = MentorTradeContent | MentorWeeklyContent;

export type MentorReviewRow = {
  id: string;
  user_id: string;
  kind: MentorReviewKind;
  trade_id: string | null;
  week_start: string | null;
  language: MentorLanguage;
  source: MentorReviewSource;
  fingerprint: string | null;
  content: unknown;
  created_at: string;
  updated_at: string;
};

export function parseMentorContent(kind: "trade", content: unknown): MentorTradeContent | null;
export function parseMentorContent(kind: "weekly", content: unknown): MentorWeeklyContent | null;
export function parseMentorContent(kind: MentorReviewKind, content: unknown) {
  if (kind === "trade") {
    const parsed = mentorTradeContentSchema.safeParse(content);
    return parsed.success ? parsed.data : null;
  }
  const parsed = mentorWeeklyContentSchema.safeParse(content);
  return parsed.success ? parsed.data : null;
}

export type TradeLikeForMentor = {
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
  session: string;
  setupType: string;
  followedPlan: boolean | null;
  mistakeTags: string[];
  rMultiple: number | null;
  beforeImagePath: string | null;
  afterImagePath: string | null;
};

export type MentorTradeFields = {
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
  mistakeTags: string[];
  rMultiple: number | null;
  beforeImagePath: string | null;
  afterImagePath: string | null;
};

export function mentorTradeFields(trade: TradeLikeForMentor): MentorTradeFields {
  return {
    instrument: trade.instrument,
    direction: trade.direction,
    outcome: trade.outcome,
    pnlUsd: Number(trade.pnlUsd),
    riskPercent: Number(trade.riskPercent),
    riskReward: trade.riskReward === null ? null : Number(trade.riskReward),
    emotion: trade.emotion.slice(0, 40),
    setupRating: trade.setupRating.slice(0, 60),
    reflection: trade.reflection.trim().slice(0, 2000),
    tradedAt: new Date(trade.tradedAt).toISOString(),
    session: trade.session,
    setupType: trade.setupType.trim().slice(0, 60),
    followedPlan: typeof trade.followedPlan === "boolean" ? trade.followedPlan : null,
    mistakeTags: [...new Set(trade.mistakeTags)].sort(),
    rMultiple: trade.rMultiple === null ? null : Number(trade.rMultiple),
    beforeImagePath: trade.beforeImagePath,
    afterImagePath: trade.afterImagePath,
  };
}

/** Canonical hash so the client and server agree on when a saved review is stale. */
function hashString(value: string): string {
  let left = 0x811c9dc5;
  let right = 0x01000193;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    left = Math.imul(left ^ code, 0x01000193) >>> 0;
    right = Math.imul(right ^ code, 0x85ebca6b) >>> 0;
  }
  return `${left.toString(16).padStart(8, "0")}${right.toString(16).padStart(8, "0")}`;
}

export function mentorTradeFingerprint(trade: TradeLikeForMentor): string {
  return hashString(JSON.stringify(mentorTradeFields(trade)));
}

export function weeklyMentorFingerprint(trades: TradeLikeForMentor[]): string {
  const parts = [...trades]
    .sort(
      (left, right) =>
        Date.parse(left.tradedAt) - Date.parse(right.tradedAt) || left.id.localeCompare(right.id),
    )
    .map((trade) => `${trade.id}:${mentorTradeFingerprint(trade)}`);
  return hashString(parts.join("|"));
}

export function localTimezoneOffsetMinutes(date = new Date()): number {
  return -date.getTimezoneOffset();
}

/** Journal days are grouped in the user's local timezone, never the server's. */
export function localDateKeyAt(date: Date, tzOffsetMinutes: number): string {
  return new Date(date.getTime() + tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

export function mondayOf(dayKey: string): string {
  const date = new Date(`${dayKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export type MentorWeeklyWindow<T extends TradeLikeForMentor> = {
  weekStart: string;
  dayKeys: string[];
  trades: T[];
};

export function mentorWeeklyWindow<T extends TradeLikeForMentor>(
  trades: T[],
  tzOffsetMinutes: number,
): MentorWeeklyWindow<T> {
  const entries = trades.map((trade) => ({
    trade,
    day: localDateKeyAt(new Date(trade.tradedAt), tzOffsetMinutes),
  }));
  const dayKeys = [...new Set(entries.map((entry) => entry.day))]
    .sort()
    .slice(-MINIMUM_JOURNAL_DAYS);
  const daySet = new Set(dayKeys);
  const selected = entries
    .filter((entry) => daySet.has(entry.day))
    .map((entry) => entry.trade)
    .sort((left, right) => Date.parse(right.tradedAt) - Date.parse(left.tradedAt));
  const latestDay = dayKeys.at(-1) ?? localDateKeyAt(new Date(), tzOffsetMinutes);
  return { weekStart: mondayOf(latestDay), dayKeys, trades: selected };
}

const MISTAKE_LABELS: Record<string, { en: string; my: string }> = {
  fomo: { en: "FOMO", my: "FOMO" },
  revenge: { en: "Revenge trading", my: "Revenge trading" },
  moved_sl: { en: "Moved SL", my: "SL ရွှေ့ခဲ့သည်" },
  early_exit: { en: "Early exit", my: "စောစွာထွက်ခဲ့သည်" },
  overlot: { en: "Overlot", my: "Size ကြီးလွန်းသည်" },
  news: { en: "News", my: "News" },
};

export function mistakeLabelFor(tag: string, language: MentorLanguage): string {
  const entry = MISTAKE_LABELS[tag];
  if (!entry) return tag;
  return language === "my" ? entry.my : entry.en;
}

const RISKY_EMOTIONS = new Set(["FOMO", "Revenge", "Frustrated", "Hesitant", "Anxious", "Angry"]);

const pick = (language: MentorLanguage, english: string, burmese: string) =>
  language === "my" ? burmese : english;

export const MENTOR_FALLBACK_NOTICE: Record<MentorLanguage, string> = {
  en: "The AI mentor is temporarily unavailable, so this is rule-based feedback from your journal fields. You can try the AI review again later.",
  my: "AI mentor ခေတ္တ မရနိုင်သဖြင့် သင့်ဂျာနယ် အချက်အလက်များမှ စည်းမျဉ်းအလိုက် feedback ကို ပြထားသည်။ နောက်မှ AI review ကို ထပ်စမ်းနိုင်သည်။",
};

function repeatedMistakeNotes(trades: TradeLikeForMentor[], language: MentorLanguage): string[] {
  if (trades.length < 2) return [];
  const counts = new Map<string, number>();
  for (const trade of trades) {
    for (const tag of new Set(trade.mistakeTags)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 4)
    .map(([tag, count]) =>
      pick(
        language,
        `${mistakeLabelFor(tag, "en")} appears on ${count} of your last ${trades.length} trades.`,
        `${mistakeLabelFor(tag, "my")} သည် သင့်နောက်ဆုံး trade ${trades.length} ခုအနက် ${count} ခုတွင် ပါသည်။`,
      ),
    );
}

/** Deterministic feedback used when Gemini fails, so the journal never goes silent. */
export function ruleBasedTradeReview(
  trade: TradeLikeForMentor,
  recentTrades: TradeLikeForMentor[],
  language: MentorLanguage,
): MentorTradeContent {
  const fields = mentorTradeFields(trade);
  const L = (english: string, burmese: string) => pick(language, english, burmese);
  const tags = fields.mistakeTags;
  const hasBefore = Boolean(fields.beforeImagePath);
  const hasAfter = Boolean(fields.afterImagePath);

  const whatWasGood: string[] = [];
  if (fields.followedPlan === true) {
    whatWasGood.push(
      L(
        "You followed your written plan on this trade.",
        "ဤ trade တွင် သင်ရေးထားသော plan ကို လိုက်နာခဲ့သည်။",
      ),
    );
  }
  if (fields.outcome === "Win" && fields.rMultiple !== null && fields.rMultiple >= 1) {
    whatWasGood.push(
      L(
        `You let the trade reach ${fields.rMultiple.toFixed(2)}R instead of cutting it early.`,
        `စောစွာမဖြတ်ဘဲ trade ကို ${fields.rMultiple.toFixed(2)}R အထိ လွှတ်ထားနိုင်ခဲ့သည်။`,
      ),
    );
  }
  if (fields.riskPercent > 0 && fields.riskPercent <= 1) {
    whatWasGood.push(
      L(
        `Risk stayed capped at ${fields.riskPercent}% of the account.`,
        `Risk ကို အကောင့်၏ ${fields.riskPercent}% ဖြင့်သာ ကန့်သတ်ထားခဲ့သည်။`,
      ),
    );
  }
  if (fields.riskReward !== null && fields.riskReward >= 2) {
    whatWasGood.push(
      L(
        `You planned a 1:${fields.riskReward} reward-to-risk before entry.`,
        `မဝင်မီ 1:${fields.riskReward} reward-to-risk ကို ကြိုတင်စီစဉ်ထားခဲ့သည်။`,
      ),
    );
  }
  if (fields.reflection.length > 0) {
    whatWasGood.push(
      L(
        "You wrote a reflection while the trade was still fresh.",
        "Trade မမေ့မီ reflection ကို ရေးမှတ်ခဲ့သည်။",
      ),
    );
  }
  if (hasBefore && hasAfter) {
    whatWasGood.push(
      L(
        "You captured both before and after chart images for review.",
        "ပြန်လည်သုံးသပ်ရန် before နှင့် after chart ပုံ နှစ်ခုလုံးကို သိမ်းထားခဲ့သည်။",
      ),
    );
  } else if (hasBefore || hasAfter) {
    whatWasGood.push(
      L("You attached a chart image for review.", "ပြန်လည်သုံးသပ်ရန် chart ပုံတစ်ခု တွဲထားခဲ့သည်။"),
    );
  }
  if (tags.length === 0) {
    whatWasGood.push(
      L(
        "No mistake tags were recorded on this trade.",
        "ဤ trade တွင် mistake tag မမှတ်တမ်းတင်ရသေးပါ။",
      ),
    );
  }
  if (whatWasGood.length === 0) {
    whatWasGood.push(
      L(
        "You logged the trade with enough detail to review it.",
        "ပြန်လည်သုံးသပ်နိုင်ရန် အသေးစိတ်ဖြင့် trade ကို မှတ်တမ်းတင်ထားသည်။",
      ),
    );
  }

  const whatToFix: string[] = [];
  if (fields.followedPlan === false) {
    whatToFix.push(
      L(
        "You marked this trade as outside your plan — write the exact rule that was broken and the cue that triggered it.",
        "ဤ trade ကို plan ပြင်ပအဖြစ် မှတ်ထားသည် — ချိုးဖောက်ခဲ့သော စည်းမျဉ်းနှင့် ဖြစ်ပေါ်စေသော အကြောင်းရင်းကို အတိအကျ ရေးပါ။",
      ),
    );
  }
  if (fields.setupRating.startsWith("C")) {
    whatToFix.push(
      L(
        `Your setup rating was low (${fields.setupRating}) — wait for a setup that passes your A/B checklist.`,
        `Setup rating နိမ့်ခဲ့သည် (${fields.setupRating}) — A/B checklist ဖြတ်သော setup ကို စောင့်ပါ။`,
      ),
    );
  }
  for (const tag of tags.slice(0, 3)) {
    whatToFix.push(
      L(
        `Address ${mistakeLabelFor(tag, "en")}: name the rule that prevents it before your next session.`,
        `${mistakeLabelFor(tag, "my")} ကို ဖြေရှင်းပါ — နောက် session မတိုင်မီ ၎င်းကို တားဆီးမည့် စည်းမျဉ်း ရေးပါ။`,
      ),
    );
  }
  if (fields.riskReward === null) {
    whatToFix.push(
      L(
        "Record the planned R:R before every entry.",
        "Entry တိုင်းမတိုင်မီ planned R:R ကို မှတ်တမ်းတင်ပါ။",
      ),
    );
  }
  if (fields.rMultiple === null) {
    whatToFix.push(
      L(
        "Log the realised R multiple after the trade closes.",
        "Trade ပိတ်ပြီးနောက် ရရှိသော R multiple ကို မှတ်တမ်းတင်ပါ။",
      ),
    );
  }
  if (fields.reflection.length === 0) {
    whatToFix.push(
      L(
        "Write a two-sentence reflection: setup, trigger and emotion.",
        "Setup, trigger နှင့် စိတ်ခံစားမှုကို စာကြောင်းနှစ်ကြောင်းဖြင့် ရေးပါ။",
      ),
    );
  }
  if (RISKY_EMOTIONS.has(fields.emotion)) {
    whatToFix.push(
      L(
        `You logged ${fields.emotion} during this trade — pre-plan a pause when that feeling shows up.`,
        `ဤ trade တွင် ${fields.emotion} ဖြစ်ခဲ့သည် — ထိုခံစားချက် ပေါ်လာပါက ခေတ္တရပ်ရန် ကြိုတင်စီစဉ်ပါ။`,
      ),
    );
  }
  if (
    fields.outcome === "Loss" &&
    fields.followedPlan === true &&
    tags.length === 0 &&
    whatToFix.length === 0
  ) {
    whatToFix.push(
      L(
        "The loss was inside your plan — review the entry location without changing your risk.",
        "အရှုံးသည် plan အတွင်း ဖြစ်ခဲ့သည် — risk မပြောင်းဘဲ entry နေရာကိုသာ ပြန်စစ်ပါ။",
      ),
    );
  }
  if (whatToFix.length === 0) {
    whatToFix.push(
      L(
        "Keep the same routine and compare this trade with your next one.",
        "လုပ်ငန်းစဉ်ကို ဆက်လုပ်ပြီး ဤ trade ကို နောက် trade နှင့် နှိုင်းယှဉ်ပါ။",
      ),
    );
  }

  let nextStep: string;
  if (fields.followedPlan === false) {
    nextStep = L(
      "Before the next entry, write the rule you broke on this trade and read it once.",
      "နောက် entry မတိုင်မီ ဤ trade တွင် ချိုးဖောက်ခဲ့သော စည်းမျဉ်းကို ရေးပြီး တစ်ကြိမ် ဖတ်ပါ။",
    );
  } else if (tags.length > 0) {
    nextStep = L(
      `Before the next session, write one if-then rule for ${mistakeLabelFor(tags[0]!, "en")} and review it before every entry.`,
      `နောက် session မတိုင်မီ ${mistakeLabelFor(tags[0]!, "my")} အတွက် if-then စည်းမျဉ်းတစ်ခု ရေးပြီး entry တိုင်းမတိုင်မီ ပြန်ကြည့်ပါ။`,
    );
  } else if (fields.riskReward === null) {
    nextStep = L(
      "Add the planned R:R to your next journal entry before you enter.",
      "နောက် journal မှတ်တမ်းတွင် မဝင်မီ planned R:R ကို ထည့်ပါ။",
    );
  } else if (!hasBefore || !hasAfter) {
    nextStep = L(
      "Attach before and after charts to your next trade so the review has visual evidence.",
      "ပြန်လည်သုံးသပ်ရာတွင် အထောက်အထားရှိရန် နောက် trade တွင် before နှင့် after chart များ တွဲပါ။",
    );
  } else if (fields.outcome === "Loss") {
    nextStep = L(
      "Review this losing trade against your checklist and note the first point where the read changed.",
      "ဤအရှုံး trade ကို checklist နှင့် နှိုင်းစစ်ပြီး ဖတ်ချက် ပထမဆုံးပြောင်းသွားသည့် အချက်ကို မှတ်ပါ။",
    );
  } else {
    nextStep = L(
      "Repeat the same checklist on the next trade and log the result.",
      "နောက် trade တွင် အလားတူ checklist ကို ထပ်လုပ်ပြီး ရလဒ်ကို မှတ်တမ်းတင်ပါ။",
    );
  }

  const whatToAvoid: string[] = [];
  for (const tag of tags.slice(0, 2)) {
    whatToAvoid.push(
      L(
        `Avoid ${mistakeLabelFor(tag, "en")} — it is already tagged on this trade.`,
        `${mistakeLabelFor(tag, "my")} ကို ရှောင်ပါ — ဤ trade တွင် ၎င်းကို tag ထားပြီးဖြစ်သည်။`,
      ),
    );
  }
  if (fields.followedPlan === false) {
    whatToAvoid.push(
      L(
        "Avoid entering without a pre-written invalidation and target.",
        "Invalidation နှင့် target ကို ကြိုမရေးဘဲ မဝင်ပါနှင့်။",
      ),
    );
  }
  if (RISKY_EMOTIONS.has(fields.emotion)) {
    whatToAvoid.push(
      L(
        `Avoid taking the next trade while feeling ${fields.emotion}.`,
        `${fields.emotion} ခံစားနေစဉ် နောက် trade ကို မဝင်ပါနှင့်။`,
      ),
    );
  }
  if (whatToAvoid.length === 0) {
    whatToAvoid.push(
      L(
        "Avoid chasing price after the trigger candle has already closed.",
        "Trigger candle ပိတ်သွားပြီးနောက် ဈေးနောက် လိုက်မဝင်ပါနှင့်။",
      ),
    );
  }

  const recentMistakes = repeatedMistakeNotes([trade, ...recentTrades].slice(0, 30), language);
  const pnlSign = fields.pnlUsd > 0 ? "+" : fields.pnlUsd < 0 ? "−" : "";
  const summary = L(
    `${fields.instrument} ${fields.direction} · ${fields.outcome} · ${pnlSign}$${Math.abs(fields.pnlUsd).toFixed(2)}${
      fields.rMultiple !== null ? ` · ${fields.rMultiple.toFixed(2)}R` : ""
    }${fields.riskReward !== null ? ` · planned 1:${fields.riskReward}` : " · no planned R:R"}${
      fields.followedPlan === true
        ? " · plan followed"
        : fields.followedPlan === false
          ? " · plan broken"
          : ""
    }.`,
    `${fields.instrument} ${fields.direction} · ${fields.outcome} · ${pnlSign}$${Math.abs(fields.pnlUsd).toFixed(2)}${
      fields.rMultiple !== null ? ` · ${fields.rMultiple.toFixed(2)}R` : ""
    }${fields.riskReward !== null ? ` · planned 1:${fields.riskReward}` : " · planned R:R မရှိ"}${
      fields.followedPlan === true
        ? " · plan လိုက်နာခဲ့သည်"
        : fields.followedPlan === false
          ? " · plan ချိုးဖောက်ခဲ့သည်"
          : ""
    }။`,
  );

  return {
    summary,
    whatWasGood: whatWasGood.slice(0, 6),
    whatToFix: whatToFix.slice(0, 6),
    nextStep,
    whatToAvoid: whatToAvoid.slice(0, 6),
    repeatedMistakes: recentMistakes,
  };
}

export function ruleBasedWeeklyReview(
  trades: TradeLikeForMentor[],
  lastWeekRules: string[],
  language: MentorLanguage,
): MentorWeeklyContent {
  const L = (english: string, burmese: string) => pick(language, english, burmese);
  const wins = trades.filter((trade) => trade.outcome === "Win").length;
  const losses = trades.filter((trade) => trade.outcome === "Loss").length;
  const breakEven = trades.filter((trade) => trade.outcome === "Break-even").length;
  const decisive = wins + losses;
  const winRate = decisive > 0 ? Math.round((wins / decisive) * 100) : null;
  const rrTrades = trades.filter((trade) => trade.riskReward !== null);
  const avgRr = rrTrades.length
    ? rrTrades.reduce((sum, trade) => sum + (trade.riskReward ?? 0), 0) / rrTrades.length
    : null;
  const tracked = trades.filter((trade) => trade.followedPlan !== null);
  const followed = trades.filter((trade) => trade.followedPlan === true).length;
  const reflections = trades.filter((trade) => trade.reflection.trim().length > 0).length;
  const withCharts = trades.filter(
    (trade) => Boolean(trade.beforeImagePath) || Boolean(trade.afterImagePath),
  ).length;
  const tagCounts = new Map<string, number>();
  for (const trade of trades) {
    for (const tag of new Set(trade.mistakeTags)) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }
  const topTag = [...tagCounts.entries()].sort((left, right) => right[1] - left[1])[0] ?? null;
  const dayCount = new Set(trades.map((trade) => trade.tradedAt.slice(0, 10))).size;

  const summary = L(
    `${trades.length} trades across ${dayCount} journal days: ${wins}W · ${losses}L · ${breakEven} BE${
      winRate !== null ? ` (${winRate}% wins)` : ""
    }. Plan followed on ${followed} of ${tracked.length} tracked trades${
      avgRr !== null ? `; average planned R:R 1:${avgRr.toFixed(1)}` : "; planned R:R missing"
    }.`,
    `ဂျာနယ်ရက် ${dayCount} ရက်တွင် trade ${trades.length} ခု — ${wins}W · ${losses}L · ${breakEven} BE${
      winRate !== null ? ` (အနိုင် ${winRate}%)` : ""
    }။ Plan လိုက်နာမှု ${followed}/${tracked.length}${
      avgRr !== null ? `၊ ပျမ်းမျှ planned R:R 1:${avgRr.toFixed(1)}` : "၊ planned R:R မပြည့်စုံပါ"
    }။`,
  );

  const whatWorked: string[] = [];
  if (tracked.length > 0 && followed / tracked.length >= 0.6) {
    whatWorked.push(
      L(
        `Plan adherence was solid: ${followed} of ${tracked.length} tracked trades followed the plan.`,
        `Plan လိုက်နာမှု ကောင်းသည် — မှတ်တမ်းတင်ထားသော trade ${tracked.length} ခုအနက် ${followed} ခု plan လိုက်နာခဲ့သည်။`,
      ),
    );
  }
  if (avgRr !== null && avgRr >= 2) {
    whatWorked.push(
      L(
        `Planned reward-to-risk averaged 1:${avgRr.toFixed(1)}.`,
        `ပျမ်းမျှ planned reward-to-risk မှာ 1:${avgRr.toFixed(1)} ဖြစ်သည်။`,
      ),
    );
  }
  if (winRate !== null && winRate >= 50) {
    whatWorked.push(
      L(
        `${winRate}% of closed trades were wins.`,
        `ပိတ်ထားသော trade များတွင် အနိုင် ${winRate}% ရှိသည်။`,
      ),
    );
  }
  if (reflections > 0) {
    whatWorked.push(
      L(
        `You reflected on ${reflections} of ${trades.length} trades.`,
        `Trade ${trades.length} ခုအနက် ${reflections} ခုတွင် reflection ရေးခဲ့သည်။`,
      ),
    );
  }
  if (withCharts > 0) {
    whatWorked.push(
      L(
        `You attached chart images to ${withCharts} of ${trades.length} trades.`,
        `Trade ${trades.length} ခုအနက် ${withCharts} ခုတွင် chart ပုံ တွဲထားသည်။`,
      ),
    );
  }
  if (whatWorked.length === 0) {
    whatWorked.push(
      L(
        "You kept recording trades, which makes this review possible.",
        "Trade များကို ဆက်မှတ်တမ်းတင်ထားသဖြင့် ဤ review ကို ပြုလုပ်နိုင်ခဲ့သည်။",
      ),
    );
  }

  const whatToFix: string[] = [];
  const missingRr = trades.length - rrTrades.length;
  if (missingRr > 0) {
    whatToFix.push(
      L(
        `${missingRr} of ${trades.length} trades have no planned R:R recorded.`,
        `Trade ${trades.length} ခုအနက် ${missingRr} ခုတွင် planned R:R မမှတ်တမ်းတင်ရသေးပါ။`,
      ),
    );
  }
  const planBreaks = tracked.length - followed;
  if (planBreaks > 0) {
    whatToFix.push(
      L(
        `The plan was broken on ${planBreaks} tracked trade${planBreaks === 1 ? "" : "s"}.`,
        `မှတ်တမ်းတင်ထားသော trade ${planBreaks} ခုတွင် plan ချိုးဖောက်ခဲ့သည်။`,
      ),
    );
  }
  if (topTag) {
    whatToFix.push(
      L(
        `${mistakeLabelFor(topTag[0], "en")} was tagged on ${topTag[1]} trade${topTag[1] === 1 ? "" : "s"}.`,
        `${mistakeLabelFor(topTag[0], "my")} ကို trade ${topTag[1]} ခုတွင် tag ထားသည်။`,
      ),
    );
  }
  if (reflections < trades.length) {
    whatToFix.push(
      L(
        `${trades.length - reflections} trades were logged without a reflection.`,
        `Trade ${trades.length - reflections} ခုတွင် reflection မရေးရသေးပါ။`,
      ),
    );
  }
  if (withCharts < trades.length) {
    whatToFix.push(
      L(
        `${trades.length - withCharts} trades have no chart image attached.`,
        `Trade ${trades.length - withCharts} ခုတွင် chart ပုံ မတွဲထားပါ။`,
      ),
    );
  }
  if (avgRr !== null && avgRr < 2) {
    whatToFix.push(
      L(
        `Average planned R:R was only 1:${avgRr.toFixed(1)} — below the 1:3 target.`,
        `ပျမ်းမျှ planned R:R သည် 1:${avgRr.toFixed(1)} သာဖြစ်ပြီး 1:3 ပန်းတိုင်အောက် နည်းသည်။`,
      ),
    );
  }
  if (whatToFix.length === 0) {
    whatToFix.push(
      L(
        "No clear process gap appeared in the fields — keep the checklist unchanged.",
        "အချက်အလက်များတွင် ထင်ရှားသော လုပ်ငန်းစဉ် အားနည်းချက် မတွေ့ရပါ — checklist ကို မပြောင်းဘဲ ဆက်လုပ်ပါ။",
      ),
    );
  }

  const repeatedMistakes = repeatedMistakeNotes(trades, language);

  const whatToAvoid: string[] = [];
  if (topTag) {
    whatToAvoid.push(
      L(
        `Do not repeat ${mistakeLabelFor(topTag[0], "en")} next week — it is your most frequent mistake tag.`,
        `နောက်အပတ်တွင် ${mistakeLabelFor(topTag[0], "my")} ကို ထပ်မလုပ်ပါနှင့် — ၎င်းသည် သင့်အများဆုံး mistake tag ဖြစ်သည်။`,
      ),
    );
  }
  if (planBreaks > 0) {
    whatToAvoid.push(
      L(
        "Avoid taking entries that are not written in your plan.",
        "Plan တွင် မရေးထားသော entry များကို မယူပါနှင့်။",
      ),
    );
  }
  if (missingRr > 0) {
    whatToAvoid.push(
      L(
        "Avoid entering before the invalidation and target are written down.",
        "Invalidation နှင့် target ကို မရေးမီ မဝင်ပါနှင့်။",
      ),
    );
  }
  if (whatToAvoid.length === 0) {
    whatToAvoid.push(
      L(
        "Avoid adding risk after a loss to win it back.",
        "အရှုံးပြီးနောက် ပြန်ရရန် risk တိုးခြင်းကို ရှောင်ပါ။",
      ),
    );
  }

  const rulesForNextWeek: string[] = [
    missingRr > 0
      ? L(
          "Write the planned R:R (minimum 1:3) in the journal before every entry.",
          "Entry တိုင်းမတိုင်မီ planned R:R (အနည်းဆုံး 1:3) ကို ဂျာနယ်တွင် ရေးပါ။",
        )
      : L(
          `Keep planned R:R at 1:${Math.max(3, Math.round(avgRr ?? 3))} or better on every entry.`,
          `Entry တိုင်းတွင် planned R:R ကို 1:${Math.max(3, Math.round(avgRr ?? 3))} သို့မဟုတ် ထိုထက်ကောင်းအောင် ထားပါ။`,
        ),
    topTag
      ? L(
          `No entry while ${mistakeLabelFor(topTag[0], "en")} shows up — pause for one candle close and re-run the checklist.`,
          `${mistakeLabelFor(topTag[0], "my")} ပေါ်လာပါက မဝင်ပါနှင့် — candle တစ်ခုပိတ်သည်အထိ ရပ်ပြီး checklist ကို ပြန်စစ်ပါ။`,
        )
      : planBreaks > 0
        ? L(
            "Follow the written plan on every entry — no plan, no trade.",
            "Entry တိုင်းတွင် ရေးထားသော plan ကို လိုက်နာပါ — plan မရှိလျှင် trade မလုပ်ပါနှင့်။",
          )
        : L(
            "Mark plan followed or broken on every journal entry before the next session.",
            "နောက် session မတိုင်မီ journal မှတ်တမ်းတိုင်းတွင် plan လိုက်နာမှု / ချိုးဖောက်မှုကို မှတ်ပါ။",
          ),
    reflections < trades.length
      ? L(
          "Write one reflection line and attach the chart for every trade.",
          "Trade တိုင်းအတွက် reflection တစ်ကြောင်းနှင့် chart ပုံကို တွဲပါ။",
        )
      : L(
          "Read yesterday's journal notes before placing the first trade of the session.",
          "Session ၏ ပထမ trade မတိုင်မီ မနေ့က ဂျာနယ်မှတ်စုများကို ဖတ်ပါ။",
        ),
  ];

  const lastWeekRuleCheck: MentorRuleCheck[] = lastWeekRules.slice(0, 3).map((rule) => ({
    rule,
    followed: "unclear",
    evidence: L(
      "AI mentor is unavailable, so this rule could not be checked automatically. Review it manually against this week's trades.",
      "AI mentor မရနိုင်သဖြင့် ဤစည်းမျဉ်းကို အလိုအလျောက် စစ်ဆေး၍ မရပါ။ ယခုအပတ် trade များနှင့် ကိုယ်တိုင် နှိုင်းစစ်ပါ။",
    ),
  }));

  let nextStep: string;
  if (missingRr > 0) {
    nextStep = L(
      "For the next trade, write the entry, stop, target and R:R before you click.",
      "နောက် trade အတွက် မနှိပ်မီ entry, stop, target နှင့် R:R ကို ရေးပါ။",
    );
  } else if (topTag) {
    nextStep = L(
      `Before the next session, write one if-then rule for ${mistakeLabelFor(topTag[0], "en")} and keep it beside your chart.`,
      `နောက် session မတိုင်မီ ${mistakeLabelFor(topTag[0], "my")} အတွက် if-then စည်းမျဉ်းတစ်ခု ရေးပြီး chart နားတွင် ထားပါ။`,
    );
  } else if (planBreaks > 0) {
    nextStep = L(
      "Before the next entry, re-read your written plan and confirm every checklist gate.",
      "နောက် entry မတိုင်မီ ရေးထားသော plan ကို ပြန်ဖတ်ပြီး checklist gate တိုင်းကို အတည်ပြုပါ။",
    );
  } else {
    nextStep = L(
      "Keep journaling daily and repeat the same checklist next week.",
      "နေ့စဉ် ဂျာနယ်ဆက်ရေးပြီး နောက်အပတ်တွင် အလားတူ checklist ကို ထပ်လုပ်ပါ။",
    );
  }

  return {
    summary,
    whatWorked: whatWorked.slice(0, 6),
    whatToFix: whatToFix.slice(0, 6),
    repeatedMistakes: repeatedMistakes.slice(0, 6),
    whatToAvoid: whatToAvoid.slice(0, 6),
    nextStep,
    rulesForNextWeek,
    lastWeekRuleCheck,
  };
}
