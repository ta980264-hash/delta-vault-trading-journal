import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { analyzeCzt, type ScannerTimeframe } from "@/lib/scanner-analysis";
import { getMarketSession } from "@/lib/market-session";
import { fetchGoldCandles } from "@/lib/market-data.server";
import { getScannerSubscriptionAccess } from "@/lib/subscription-admin.server";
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

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function logScannerAttempt(
  attemptId: string,
  userId: string | undefined,
  mode: string,
  outcome: string,
  reason: string,
) {
  console.info(
    "[scanner-attempt]",
    JSON.stringify({ attemptId, userId, mode, outcome, reason, at: new Date().toISOString() }),
  );
}

function attemptResponse(
  attemptId: string,
  reason: string,
  error: string,
  status: number,
  subscription?: unknown,
) {
  return Response.json(
    { attemptId, reason, error, ...(subscription ? { subscription } : {}) },
    { status, headers: noStoreHeaders },
  );
}

export const Route = createFileRoute("/api/scanner/analyze")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const result = await getScannerSubscriptionAccess(request);
        if ("response" in result) return result.response;
        return Response.json(
          { subscription: result.access.subscription },
          { headers: noStoreHeaders },
        );
      },
      POST: async ({ request }) => {
        const deadline = AbortSignal.timeout(12_000);
        const rawAttemptId = request.headers.get("x-scanner-attempt-id") ?? "";
        const attemptId = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(
          rawAttemptId,
        )
          ? rawAttemptId
          : crypto.randomUUID();
        let mode = "unknown";
        let userId: string | undefined;
        const accessResult = await getScannerSubscriptionAccess(request);
        if ("response" in accessResult) {
          userId = accessResult.userId;
          const payload = (await accessResult.response
            .clone()
            .json()
            .catch(() => ({}))) as {
            error?: string;
          };
          logScannerAttempt(attemptId, userId, mode, "rejected", accessResult.reason);
          return attemptResponse(
            attemptId,
            accessResult.reason,
            payload.error ?? "Authentication or subscription check failed.",
            accessResult.response.status,
          );
        }
        const { user, subscription } = accessResult.access;
        userId = user.id;
        if (!subscription.active) {
          const reason = "Missing subscription";
          logScannerAttempt(attemptId, userId, mode, "rejected", reason);
          return attemptResponse(
            attemptId,
            reason,
            "An active subscription is required to run a scan.",
            403,
            subscription,
          );
        }

        const contentLength = Number(request.headers.get("content-length") ?? 0);
        if (contentLength > 10 * 1024 * 1024 + 16_384) {
          const reason = "Screenshot exceeds the 10 MB request limit.";
          logScannerAttempt(attemptId, userId, mode, "rejected", reason);
          return attemptResponse(attemptId, reason, reason, 413);
        }

        let parsed: z.infer<typeof bodySchema>;
        let screenshot: File | null = null;
        try {
          const form = await request.formData();
          const payload = form.get("payload");
          const image = form.get("image");
          if (typeof payload !== "string") throw new Error("Scan parameters are missing.");
          parsed = bodySchema.parse(JSON.parse(payload));
          mode = parsed.mode;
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
          const reason = error instanceof Error ? error.message : "Invalid scan parameters.";
          logScannerAttempt(attemptId, userId, mode, "rejected", reason);
          return attemptResponse(attemptId, reason, reason, 400);
        }
        if (
          parsed.mode === "screenshot" &&
          (!parsed.plan || !parsed.timeframe || !parsed.session)
        ) {
          const reason =
            "Enter entry, stop-loss, take-profit, timeframe and observed session for screenshot mode.";
          logScannerAttempt(attemptId, userId, mode, "rejected", reason);
          return attemptResponse(attemptId, reason, reason, 400);
        }

        const signal = AbortSignal.any([request.signal, deadline]);
        try {
          const timeframe = parsed.mode === "screenshot" ? parsed.timeframe! : "15M";
          const [candleResult, newsResult] = await Promise.allSettled([
            fetchGoldCandles(timeframe, signal),
            getNewsPayload(signal),
          ]);
          if (deadline.aborted) throw new Error("Scan request timeout after 12 seconds.");
          if (candleResult.status === "rejected") {
            const message = candleResult.reason instanceof Error ? candleResult.reason.message : "";
            const reason = message.includes("OHLCV feed timeout")
              ? "OHLCV feed timeout"
              : "OHLCV feed unavailable";
            throw new Error(reason);
          }
          if (newsResult.status === "rejected") {
            const message = newsResult.reason instanceof Error ? newsResult.reason.message : "";
            throw new Error(
              message.includes("timeout") ? "News gate timeout" : "News gate unavailable",
            );
          }
          const news = newsResult.value;
          if (news.stale) throw new Error("News gate stale");

          const now = new Date();
          const active = getMarketSession(now);
          const sessionMatches = !parsed.session || parsed.session === active.name;
          const analysis = analyzeCzt({
            candles: candleResult.value,
            events: news.items,
            newsFetchedAt: news.fetchedAt,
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
          const outcome = analysis.verdict === "WAIT" ? "blocked" : "completed";
          const reason =
            analysis.verdict === "WAIT" ? analysis.reason : "All required gates passed.";
          logScannerAttempt(attemptId, userId, mode, outcome, reason);
          return Response.json(
            { ...analysis, mode: parsed.mode, attemptId },
            { headers: noStoreHeaders },
          );
        } catch (error) {
          const reason = deadline.aborted
            ? "Scan request timeout after 12 seconds"
            : error instanceof Error
              ? error.message
              : "Unknown scanner error";
          logScannerAttempt(attemptId, userId, mode, "failed", reason);
          return attemptResponse(attemptId, reason, `${reason}. No signal was issued.`, 503);
        }
      },
    },
  },
});
