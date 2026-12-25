import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { noStoreJson, requireActiveSubscriber } from "@/lib/subscription-admin.server";
import { generateTradeMentor, generateWeeklyMentor, MentorServiceError } from "@/lib/mentor.server";

const bodySchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("trade"),
      tradeId: z.string().uuid(),
      language: z.enum(["en", "my"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("weekly"),
      language: z.enum(["en", "my"]),
      tzOffsetMinutes: z.number().int().min(-840).max(840).optional(),
    })
    .strict(),
]);

function bilingualError(
  status: number,
  error: string,
  errorMy: string,
  extra: Record<string, unknown> = {},
) {
  return noStoreJson({ error, errorMy, ...extra }, status);
}

async function localizedAccessError(response: Response): Promise<Response> {
  const status = response.status;
  const payload = (await response
    .clone()
    .json()
    .catch(() => ({}))) as { error?: string };
  const english = payload.error ?? "Access check failed.";
  if (status === 401) {
    return bilingualError(401, "Sign in to continue.", "ဆက်လုပ်ရန် sign in လုပ်ပါ။");
  }
  if (status === 403) {
    if (/verify your email/i.test(english)) {
      return bilingualError(
        403,
        english,
        "Premium feature များ အသုံးပြုရန် သင့်အီးမေးလ်ကို အတည်ပြုပါ။",
      );
    }
    return bilingualError(403, english, "ဤ feature အတွက် active Pro subscription လိုအပ်သည်။");
  }
  if (status === 503) {
    return bilingualError(503, english, "Mentor service ခေတ္တ မရနိုင်ပါ။ ခဏစောင့်ပြီး ထပ်စမ်းပါ။");
  }
  return bilingualError(status, english, english);
}

export const Route = createFileRoute("/api/mentor")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const contentLength = Number(request.headers.get("content-length") ?? 0);
        if (contentLength > 4096) {
          return bilingualError(413, "Request is too large.", "တောင်းဆိုမှု ကြီးလွန်းသည်။");
        }
        let input: z.infer<typeof bodySchema>;
        try {
          input = bodySchema.parse(await request.json());
        } catch {
          return bilingualError(400, "Invalid mentor request.", "Mentor တောင်းဆိုမှု မမှန်ကန်ပါ။");
        }

        const access = await requireActiveSubscriber(request);
        if ("response" in access) return localizedAccessError(access.response);
        const { user, database } = access.subscriber;

        try {
          const result =
            input.kind === "trade"
              ? await generateTradeMentor({
                  database,
                  userId: user.id,
                  tradeId: input.tradeId,
                  language: input.language,
                })
              : await generateWeeklyMentor({
                  database,
                  userId: user.id,
                  language: input.language,
                  tzOffsetMinutes: input.tzOffsetMinutes ?? 0,
                });
          return noStoreJson(result);
        } catch (error) {
          if (error instanceof MentorServiceError) {
            if (error.code === "not_found") {
              return bilingualError(
                404,
                "This trade was not found in your account journal.",
                "ဤ trade ကို သင့်အကောင့် ဂျာနယ်တွင် မတွေ့ရပါ။",
              );
            }
            if (error.code === "insufficient_history") {
              return bilingualError(
                400,
                "Log trades on 7 different days to unlock the weekly mentor review.",
                "အပတ်စဉ် mentor review ရရန် ရက်စွဲ ၇ ရက်တွင် trade မှတ်တမ်းတင်ပါ။",
              );
            }
            if (error.code === "quota") {
              const limit = error.limit ?? 0;
              return bilingualError(
                429,
                `Daily AI mentor limit reached (${limit}/day). It resets at 00:00 UTC.`,
                `ယနေ့အတွက် AI mentor ကန့်သတ်ချက် (တစ်နေ့ ${limit} ခု) ပြည့်သွားပါပြီ။ 00:00 UTC တွင် ပြန်လည်ရနိုင်မည်ဖြစ်သည်။`,
                { limit },
              );
            }
            return bilingualError(
              503,
              "The AI mentor is temporarily unavailable. Try again shortly.",
              "AI mentor ခေတ္တ မရနိုင်ပါ။ ခဏစောင့်ပြီး ထပ်စမ်းပါ။",
            );
          }
          console.error(
            "[mentor] unexpected failure:",
            error instanceof Error ? error.message : String(error),
          );
          return bilingualError(
            503,
            "The AI mentor is temporarily unavailable. Try again shortly.",
            "AI mentor ခေတ္တ မရနိုင်ပါ။ ခဏစောင့်ပြီး ထပ်စမ်းပါ။",
          );
        }
      },
    },
  },
});
