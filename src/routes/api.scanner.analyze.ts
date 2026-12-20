import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { analyzeCzt, type ScannerTimeframe } from "@/lib/scanner-analysis";
import { getMarketSession } from "@/lib/market-session";
import { fetchGoldCandles } from "@/lib/market-data.server";
import { getNewsPayload } from "@/routes/api.news";

const planSchema = z
  .object({
    entry: z.number().finite().positive().max(1_000_000),
    stopLoss: z.number().finite().positive().max(1_000_000),
    takeProfit: z.number().finite().positive().max(1_000_000),
  })
  .strict();
const bodySchema = z
  .object({
    mode: z.enum(["automated", "screenshot"]),
    plan: planSchema.optional(),
    timeframe: z.enum(["15M", "1H", "4H", "1D"]).optional(),
    cvdBias: z.enum(["bullish", "bearish", "neutral"]).optional(),
    session: z
      .enum([
        "Asian / Tokyo",
        "London",
        "London / New York Overlap",
        "New York",
        "Market Closed / Low Liquidity",
        "Market Closed",
      ])
      .optional(),
  })
  .strict();

const env = import.meta.env as ImportMetaEnv & {
  readonly NEXT_PUBLIC_SUPABASE_URL?: string;
  readonly NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
};

export const Route = createFileRoute("/api/scanner/analyze")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authorization = request.headers.get("authorization") ?? "";
        const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
        if (!token || !env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
          return Response.json(
            { error: "Sign in to run a scan." },
            { status: 401, headers: { "Cache-Control": "no-store" } },
          );
        }
        const supabase = createClient(
          env.NEXT_PUBLIC_SUPABASE_URL,
          env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
          {
            auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
          },
        );
        const { data: authData, error: authError } = await supabase.auth.getUser(token);
        if (authError || !authData.user) {
          return Response.json(
            { error: "Your session has expired. Sign in again to scan." },
            { status: 401, headers: { "Cache-Control": "no-store" } },
          );
        }
        if (!authData.user.email_confirmed_at) {
          return Response.json(
            { error: "Verify your email before running a scan." },
            { status: 403, headers: { "Cache-Control": "no-store" } },
          );
        }
        const { data: activePasses, error: subscriptionError } = await supabase
          .from("subscriptions")
          .select("id")
          .eq("user_id", authData.user.id)
          .eq("status", "active")
          .gt("expires_at", new Date().toISOString())
          .limit(1);
        if (subscriptionError || !activePasses?.length) {
          return Response.json(
            { error: "An active subscription is required to run a scan." },
            { status: 403, headers: { "Cache-Control": "no-store" } },
          );
        }
        const contentLength = Number(request.headers.get("content-length") ?? 0);
        if (contentLength > 10 * 1024 * 1024 + 16_384) {
          return Response.json(
            { error: "Choose a screenshot smaller than 10 MB." },
            { status: 413, headers: { "Cache-Control": "no-store" } },
          );
        }
        let parsed: z.infer<typeof bodySchema>;
        let screenshot: File | null = null;
        try {
          const form = await request.formData();
          const payload = form.get("payload");
          const image = form.get("image");
          if (typeof payload !== "string") throw new Error("Scan parameters are missing.");
          parsed = bodySchema.parse(JSON.parse(payload));
          if (image instanceof File) screenshot = image;
          if (parsed.mode === "screenshot") {
            if (!screenshot || screenshot.size === 0 || screenshot.size > 10 * 1024 * 1024) {
              throw new Error("Choose a chart screenshot smaller than 10 MB.");
            }
            const bytes = new Uint8Array(await screenshot.slice(0, 12).arrayBuffer());
            const isPng =
              bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
            const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
            const isWebp =
              bytes[0] === 0x52 &&
              bytes[1] === 0x49 &&
              bytes[2] === 0x46 &&
              bytes[3] === 0x46 &&
              bytes[8] === 0x57 &&
              bytes[9] === 0x45 &&
              bytes[10] === 0x42 &&
              bytes[11] === 0x50;
            if (!isPng && !isJpeg && !isWebp)
              throw new Error("The selected file is not a valid PNG, JPG or WebP image.");
          }
        } catch (error) {
          return Response.json(
            {
              error:
                error instanceof Error
                  ? error.message
                  : "Choose a scan mode and provide valid positive price levels.",
            },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }
        if (
          parsed.mode === "screenshot" &&
          (!parsed.plan || !parsed.timeframe || !parsed.session)
        ) {
          return Response.json(
            {
              error:
                "Enter entry, stop-loss, take-profit, timeframe and observed session for screenshot mode.",
            },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }
        try {
          const timeframe = parsed.mode === "screenshot" ? parsed.timeframe! : "15M";
          const [candles, news] = await Promise.all([
            fetchGoldCandles(timeframe),
            getNewsPayload(),
          ]);
          const now = new Date();
          const active = getMarketSession(now);
          const sessionMatches = !parsed.session || parsed.session === active.name;
          const analysis = analyzeCzt({
            candles,
            events: news.items,
            newsFetchedAt: news.fetchedAt,
            newsStale: Boolean(news.stale),
            now,
            sessionOpen: !active.closed && sessionMatches,
            activeSession: active.name,
            timeframe,
            ...(parsed.mode === "screenshot" && parsed.plan ? { plan: parsed.plan } : {}),
            ...(parsed.mode === "screenshot" && parsed.cvdBias ? { cvdBias: parsed.cvdBias } : {}),
            ...(parsed.mode === "screenshot" && parsed.session
              ? { requestedSession: parsed.session }
              : {}),
          });
          return Response.json(
            { ...analysis, mode: parsed.mode },
            {
              headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
            },
          );
        } catch {
          return Response.json(
            { error: "Live candles or the USD news gate are unavailable. No signal was issued." },
            {
              status: 503,
              headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
            },
          );
        }
      },
    },
  },
});
