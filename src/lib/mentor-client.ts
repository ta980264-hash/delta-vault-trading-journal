import { getVaultAccessToken, getSupabaseClient } from "@/lib/supabase";
import {
  parseMentorContent,
  type MentorLanguage,
  type MentorReviewRow,
  type MentorTradeContent,
  type MentorWeeklyContent,
} from "@/lib/mentor-review";

export type MentorRequestInput =
  { kind: "trade"; tradeId: string } | { kind: "weekly"; tzOffsetMinutes: number };

type MentorResponsePayload = {
  kind: "trade" | "weekly";
  source: "ai" | "rules";
  content: unknown;
  savedAt: string | null;
  cached: boolean;
  remaining: number | null;
  limit: number;
  notice: string | null;
  error?: string;
  errorMy?: string;
};

export type MentorTradeOutcome = {
  source: "ai" | "rules";
  content: MentorTradeContent;
  savedAt: string | null;
  notice: string | null;
  remaining: number | null;
  limit: number;
};

export type MentorWeeklyOutcome = {
  source: "ai" | "rules";
  content: MentorWeeklyContent;
  savedAt: string | null;
  notice: string | null;
  remaining: number | null;
  limit: number;
};

export class MentorRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "MentorRequestError";
    this.status = status;
  }
}

async function postMentor(
  input: MentorRequestInput,
  language: MentorLanguage,
): Promise<MentorResponsePayload> {
  const token = await getVaultAccessToken();
  if (!token) {
    throw new MentorRequestError(
      language === "my" ? "AI mentor ကို သုံးရန် sign in လုပ်ပါ။" : "Sign in to use the AI mentor.",
      401,
    );
  }
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 55_000);
  try {
    const response = await fetch("/api/mentor", {
      method: "POST",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ...input, language }),
      signal: controller.signal,
    });
    const payload = (await response.json().catch(() => ({}))) as Partial<MentorResponsePayload>;
    if (!response.ok) {
      const message =
        (language === "my" ? (payload.errorMy ?? payload.error) : payload.error) ??
        (language === "my"
          ? "AI mentor ခေတ္တ မရနိုင်ပါ။ ခဏစောင့်ပြီး ထပ်စမ်းပါ။"
          : "The AI mentor is temporarily unavailable. Try again shortly.");
      throw new MentorRequestError(message, response.status);
    }
    return payload as MentorResponsePayload;
  } catch (error) {
    if (error instanceof MentorRequestError) throw error;
    if (controller.signal.aborted) {
      throw new MentorRequestError(
        language === "my"
          ? "AI mentor ဖြေကြားချက် အချိန်ကုန်သွားသည်။ ထပ်စမ်းပါ။"
          : "The AI mentor took too long to answer. Please try again.",
        504,
      );
    }
    throw new MentorRequestError(
      language === "my"
        ? "AI mentor ကို ဆက်သွယ်၍ မရပါ။ Connection ကို စစ်ပြီး ထပ်စမ်းပါ။"
        : "Could not reach the AI mentor. Check your connection and try again.",
      503,
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function requestTradeMentor(
  tradeId: string,
  language: MentorLanguage,
): Promise<MentorTradeOutcome> {
  const payload = await postMentor({ kind: "trade", tradeId }, language);
  const content = parseMentorContent("trade", payload.content);
  if (!content) {
    throw new MentorRequestError(
      language === "my"
        ? "AI mentor ၏ အဖြေကို မဖတ်နိုင်ပါ။ ထပ်စမ်းပါ။"
        : "The AI mentor reply could not be read. Please try again.",
      502,
    );
  }
  return {
    source: payload.source === "rules" ? "rules" : "ai",
    content,
    savedAt: payload.savedAt ?? null,
    notice: payload.notice ?? null,
    remaining: payload.remaining ?? null,
    limit: payload.limit ?? 0,
  };
}

export async function requestWeeklyMentor(
  tzOffsetMinutes: number,
  language: MentorLanguage,
): Promise<MentorWeeklyOutcome> {
  const payload = await postMentor({ kind: "weekly", tzOffsetMinutes }, language);
  const content = parseMentorContent("weekly", payload.content);
  if (!content) {
    throw new MentorRequestError(
      language === "my"
        ? "AI mentor ၏ အဖြေကို မဖတ်နိုင်ပါ။ ထပ်စမ်းပါ။"
        : "The AI mentor reply could not be read. Please try again.",
      502,
    );
  }
  return {
    source: payload.source === "rules" ? "rules" : "ai",
    content,
    savedAt: payload.savedAt ?? null,
    notice: payload.notice ?? null,
    remaining: payload.remaining ?? null,
    limit: payload.limit ?? 0,
  };
}

export async function fetchSavedTradeReview(
  tradeId: string,
  language: MentorLanguage,
): Promise<{ row: MentorReviewRow; content: MentorTradeContent } | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from("mentor_reviews")
    .select("*")
    .eq("kind", "trade")
    .eq("trade_id", tradeId)
    .eq("language", language)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as MentorReviewRow;
  const content = parseMentorContent("trade", row.content);
  if (!content) return null;
  return { row, content };
}

export async function fetchSavedWeeklyReview(
  weekStart: string,
  language: MentorLanguage,
): Promise<{ row: MentorReviewRow; content: MentorWeeklyContent } | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from("mentor_reviews")
    .select("*")
    .eq("kind", "weekly")
    .eq("week_start", weekStart)
    .eq("language", language)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as MentorReviewRow;
  const content = parseMentorContent("weekly", row.content);
  if (!content) return null;
  return { row, content };
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
