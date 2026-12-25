import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  analyzeCzt,
  buildScannerInsights,
  candlesToSpot,
  computeBasis,
  isScannerScanTimeframe,
  SCANNER_TIMEFRAMES,
  type NewsEvent,
  type PreviousDayLevels,
  type ScannerScanResponse,
  type ScannerTimeframe,
  type SpotMeta,
} from "@/lib/scanner-analysis";
import { evaluateScreenshotCzt } from "@/lib/screenshot-czt";
import { readTradingViewScreenshot, ScreenshotVisionError } from "@/lib/screenshot-vision.server";
import { getMarketSession } from "@/lib/market-session";
import { fetchGoldCandles, MarketDataError } from "@/lib/market-data.server";
import { fetchSpotQuote } from "@/lib/spot-price.server";
import { getScannerSubscriptionAccess } from "@/lib/subscription-admin.server";
import { consumeAiQuota, readAiQuota, refundAiQuota } from "@/lib/ai-quota.server";
import { getNewsPayload } from "@/routes/api.news";

const bodySchema = z
  .object({
    mode: z.enum(["automated", "screenshot"]),
    timeframe: z.enum(SCANNER_TIMEFRAMES as [ScannerTimeframe, ...ScannerTimeframe[]]).optional(),
    cvdBias: z.enum(["bullish", "bearish", "neutral"]).optional(),
    language: z.enum(["en", "my"]).optional(),
  })
  .strict();

function quotaMessage(language: "en" | "my", limit: number) {
  return language === "my"
    ? `ယနေ့ (UTC) အတွက် Screenshot scan ${limit} ခု ပြည့်သွားပါပြီ။ နောက်နေ့ 00:00 UTC တွင် ပြန်လည်ရနိုင်မည်ဖြစ်သည်။`
    : `You have used all ${limit} Screenshot scans for today (UTC). The limit resets at 00:00 UTC.`;
}

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

type ScreenshotMediaType = "image/png" | "image/jpeg" | "image/webp";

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
  extras: { errorMy?: string; screenshotQuota?: unknown } = {},
) {
  return Response.json(
    {
      attemptId,
      reason,
      error,
      ...(extras.errorMy ? { errorMy: extras.errorMy } : {}),
      ...(extras.screenshotQuota ? { screenshotQuota: extras.screenshotQuota } : {}),
      ...(subscription ? { subscription } : {}),
    },
    { status, headers: noStoreHeaders },
  );
}

function detectImageType(bytes: Uint8Array): ScreenshotMediaType | null {
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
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
  if (isPng) return "image/png";
  if (isJpeg) return "image/jpeg";
  if (isWebp) return "image/webp";
  return null;
}

export const Route = createFileRoute("/api/scanner/analyze")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const result = await getScannerSubscriptionAccess(request);
        if ("response" in result) return result.response;
        const screenshotQuota = await readAiQuota(
          result.access.database,
          result.access.user.id,
          "screenshot_scan",
        ).catch(() => null);
        return Response.json(
          {
            subscription: result.access.subscription,
            ...(screenshotQuota ? { screenshotQuota } : {}),
          },
          { headers: noStoreHeaders },
        );
      },
      POST: async ({ request }) => {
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
        const { user, subscription, database } = accessResult.access;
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
        } catch (error) {
          const reason = error instanceof Error ? error.message : "Invalid scan parameters.";
          logScannerAttempt(attemptId, userId, mode, "rejected", reason);
          return attemptResponse(attemptId, reason, reason, 400);
        }

        if (parsed.mode === "screenshot") {
          const requestedTimeframe = parsed.timeframe;
          if (!requestedTimeframe) {
            const reason = "Select a chart timeframe before running a Screenshot scan.";
            logScannerAttempt(attemptId, userId, mode, "rejected", reason);
            return attemptResponse(attemptId, reason, reason, 400);
          }
          if (!screenshot || screenshot.size === 0 || screenshot.size > 10 * 1024 * 1024) {
            const reason = "Choose a chart screenshot smaller than 10 MB.";
            logScannerAttempt(attemptId, userId, mode, "rejected", reason);
            return attemptResponse(attemptId, reason, reason, 400);
          }
          const bytes = new Uint8Array(await screenshot.arrayBuffer());
          const mediaType = detectImageType(bytes.slice(0, 12));
          if (!mediaType) {
            const reason = "The selected file is not a valid PNG, JPG or WebP image.";
            logScannerAttempt(attemptId, userId, mode, "rejected", reason);
            return attemptResponse(attemptId, reason, reason, 400);
          }

          const language = parsed.language ?? "en";
          let quota;
          try {
            quota = await consumeAiQuota(database, user.id, "screenshot_scan");
          } catch {
            const reason = "Screenshot scan quota unavailable";
            logScannerAttempt(attemptId, userId, mode, "failed", reason);
            return attemptResponse(
              attemptId,
              reason,
              "The daily Screenshot scan limit is temporarily unavailable. Try again shortly.",
              503,
              subscription,
              {
                errorMy:
                  "Screenshot scan ကန့်သတ်ချက် စစ်ဆေးမှု ခေတ္တမရနိုင်ပါ။ ခဏစောင့်ပြီး ထပ်စမ်းပါ။",
              },
            );
          }
          if (!quota.allowed) {
            const reason = "Daily screenshot scan limit reached";
            logScannerAttempt(attemptId, userId, mode, "rejected", reason);
            return attemptResponse(
              attemptId,
              reason,
              quotaMessage(language, quota.limit),
              429,
              subscription,
              {
                errorMy: quotaMessage("my", quota.limit),
                screenshotQuota: {
                  limit: quota.limit,
                  used: quota.limit,
                  remaining: 0,
                },
              },
            );
          }

          const visionDeadline = AbortSignal.timeout(40_000);
          const signal = AbortSignal.any([request.signal, visionDeadline]);
          try {
            const { read } = await readTradingViewScreenshot({
              bytes,
              mediaType,
              requestedTimeframe,
              signal,
            });
            const analysis = evaluateScreenshotCzt({
              read,
              requestedTimeframe,
              now: new Date(),
              ...(parsed.cvdBias ? { cvdBias: parsed.cvdBias } : {}),
            });
            const response = {
              ...analysis,
              attemptId,
              candles: analysis.candles.slice(-48),
              screenshotQuota: {
                limit: quota.limit,
                used: quota.limit - quota.remaining,
                remaining: quota.remaining,
              },
            };
            const outcome = analysis.verdict === "WAIT" ? "blocked" : "completed";
            const reason =
              analysis.verdict === "WAIT" ? analysis.reason : "Verifiable screenshot rules passed.";
            logScannerAttempt(attemptId, userId, mode, outcome, reason);
            return Response.json(response, { headers: noStoreHeaders });
          } catch (error) {
            await refundAiQuota(database, user.id, "screenshot_scan");
            const visionError =
              error instanceof ScreenshotVisionError
                ? error
                : new ScreenshotVisionError(
                    "AI vision is temporarily unavailable. No signal was issued.",
                    "unavailable",
                    "AI vision ခေတ္တ မရနိုင်ပါ။ Signal မထုတ်ပါ။",
                  );
            const status = visionError.code === "timeout" ? 504 : 503;
            const reason =
              visionError.code === "not_configured"
                ? "Vision provider not configured"
                : visionError.code === "rate_limited"
                  ? "Vision provider rate limited"
                  : visionError.code === "timeout"
                    ? "Vision read timeout"
                    : visionError.code === "invalid_output"
                      ? "Vision read invalid"
                      : "Vision provider unavailable";
            logScannerAttempt(attemptId, userId, mode, "failed", reason);
            return attemptResponse(attemptId, reason, visionError.message, status, subscription, {
              errorMy: visionError.messageMy,
            });
          }
        }

        const deadline = AbortSignal.timeout(12_000);
        const requestedTimeframe: ScannerTimeframe = parsed.timeframe ?? "15M";
        if (!isScannerScanTimeframe(requestedTimeframe)) {
          const reason = "Automated scan disabled";
          const message =
            "Automated scan is disabled on 1M, 3M and 5M. Use Screenshot scan, or scan 15M or higher using DELAYED data.";
          logScannerAttempt(attemptId, userId, mode, "rejected", reason);
          return attemptResponse(attemptId, reason, message, 422, subscription);
        }

        const signal = AbortSignal.any([request.signal, deadline]);
        try {
          const timeframe = requestedTimeframe;
          const [candleResult, newsResult, spotResult, dailyResult] = await Promise.allSettled([
            fetchGoldCandles(timeframe, signal),
            getNewsPayload(signal),
            fetchSpotQuote(signal),
            timeframe === "1D" ? Promise.resolve(null) : fetchGoldCandles("1D", signal),
          ]);
          if (deadline.aborted) throw new Error("Scan request timeout after 12 seconds.");
          if (candleResult.status === "rejected") {
            const error = candleResult.reason;
            const message = error instanceof Error ? error.message : "";
            if (error instanceof MarketDataError && error.code === "live_data_required") {
              throw error;
            }
            if (error instanceof MarketDataError) {
              throw new Error(message || "Live market data is unavailable");
            }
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
          const candleFeed = candleResult.value;

          const engineCandles = candleFeed.candles;
          let spotCandles = candleFeed.candles;
          let basis = 0;
          let spotMeta: SpotMeta;
          if (candleFeed.provider === "yahoo") {
            if (spotResult.status === "rejected") {
              const message = spotResult.reason instanceof Error ? spotResult.reason.message : "";
              throw new Error(
                message.includes("timeout") ? "Spot quote timeout" : "Spot quote unavailable",
              );
            }
            const spotQuote = spotResult.value;
            const spotAt = Date.parse(spotQuote.updatedAt);
            if (!Number.isFinite(spotAt) || Math.abs(Date.now() - spotAt) > 10 * 60_000) {
              throw new Error("Spot quote stale for basis adjustment");
            }
            const futuresClose = engineCandles.at(-1)!.close;
            basis = computeBasis(futuresClose, spotQuote.price);
            spotCandles = candlesToSpot(engineCandles, basis);
            spotMeta = {
              adjusted: true,
              label: "Spot (adjusted)",
              basis,
              futuresClose: Number(futuresClose.toFixed(2)),
              spotPrice: spotQuote.price,
              spotUpdatedAt: spotQuote.updatedAt,
            };
          } else {
            const last = engineCandles.at(-1)!;
            spotMeta = {
              adjusted: false,
              label: "Spot (live)",
              basis: 0,
              futuresClose: Number(last.close.toFixed(2)),
              spotPrice: Number(last.close.toFixed(2)),
              spotUpdatedAt: new Date(last.time * 1000).toISOString(),
            };
          }

          const liveSpotQuote = spotResult.status === "fulfilled" ? spotResult.value : null;
          const liveSpotAt = liveSpotQuote ? Date.parse(liveSpotQuote.updatedAt) : NaN;
          const liveSpotFresh = Boolean(
            liveSpotQuote &&
            Number.isFinite(liveSpotQuote.price) &&
            liveSpotQuote.price > 0 &&
            Number.isFinite(liveSpotAt) &&
            Math.abs(Date.now() - liveSpotAt) <= 10 * 60_000 &&
            !liveSpotQuote.stale,
          );
          const liveSpot = liveSpotFresh && liveSpotQuote ? liveSpotQuote.price : null;
          const liveSpotSource = liveSpotFresh
            ? `Live spot quote (${liveSpotQuote?.source ?? "spot feed"})`
            : "Latest completed candle close (live spot unavailable)";

          const dailyFeed =
            timeframe === "1D"
              ? candleFeed
              : dailyResult.status === "fulfilled" && dailyResult.value
                ? dailyResult.value
                : null;
          let previousDay: PreviousDayLevels | null = null;
          if (dailyFeed && dailyFeed.candles.length > 0) {
            const lastDaily = dailyFeed.candles.at(-1)!;
            previousDay = {
              high: Number((lastDaily.high - basis).toFixed(2)),
              low: Number((lastDaily.low - basis).toFixed(2)),
              date: new Date(lastDaily.time * 1000).toISOString(),
            };
          }

          const usdCalendar = news.usdCalendar;
          const events: NewsEvent[] = [
            ...news.items,
            ...(usdCalendar?.available
              ? usdCalendar.events.map((event) => ({
                  title: event.title,
                  impact: event.impact,
                  timestamp: event.timestamp,
                  kind: "calendar" as const,
                  actual: event.actual,
                  forecast: event.forecast,
                  previous: event.previous,
                }))
              : []),
          ];

          const active = getMarketSession(now);
          const analysis = analyzeCzt({
            candles: engineCandles,
            events,
            newsFetchedAt: news.fetchedAt,
            now,
            sessionOpen: !active.closed,
            activeSession: active.name,
            timeframe,
            basisOffset: basis,
            marketSource: candleFeed.source,
            delayed: candleFeed.delayed,
          });
          const insights = buildScannerInsights({
            candles: spotCandles,
            analysis,
            timeframe,
            previousDay,
            liveSpot,
            liveSpotSource,
            calendar: usdCalendar
              ? {
                  available: usdCalendar.available,
                  fetchedAt: usdCalendar.fetchedAt,
                  source: usdCalendar.source,
                  releases: usdCalendar.events,
                  ...(usdCalendar.reason ? { reason: usdCalendar.reason } : {}),
                }
              : null,
          });
          const payload: ScannerScanResponse = {
            ...analysis,
            ...insights,
            mode: "automated",
            attemptId,
            spot: spotMeta,
            candles: spotCandles.slice(-64),
          };
          const outcome = analysis.verdict === "WAIT" ? "blocked" : "completed";
          const reason =
            analysis.verdict === "WAIT" ? analysis.reason : "All required gates passed.";
          logScannerAttempt(attemptId, userId, mode, outcome, reason);
          return Response.json(payload, { headers: noStoreHeaders });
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
