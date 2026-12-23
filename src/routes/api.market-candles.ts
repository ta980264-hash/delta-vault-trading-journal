import { createFileRoute } from "@tanstack/react-router";
import { requireActiveSubscriber } from "@/lib/subscription-admin.server";
import { getLiveChartSnapshot } from "@/lib/market-data.server";
import { OandaFeedError } from "@/lib/oanda.server";
import { isScannerTimeframe, SCANNER_TIMEFRAMES } from "@/lib/scanner-analysis";

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export const Route = createFileRoute("/api/market-candles")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const access = await requireActiveSubscriber(request);
        if ("response" in access) return access.response;
        const timeframe = new URL(request.url).searchParams.get("timeframe");
        if (!isScannerTimeframe(timeframe)) {
          return Response.json(
            { error: `Choose a supported chart timeframe: ${SCANNER_TIMEFRAMES.join(", ")}.` },
            { status: 400, headers: noStoreHeaders },
          );
        }
        try {
          const snapshot = await getLiveChartSnapshot(timeframe);
          const completed = snapshot.candles.filter(
            (candle) => !snapshot.formingCandle || candle.time !== snapshot.formingCandle.time,
          );
          return Response.json(
            {
              candles: completed,
              basis: snapshot.basis ?? 0,
              label: snapshot.label,
              spotPrice: snapshot.spotPrice,
              spotUpdatedAt: snapshot.spotUpdatedAt,
              source: snapshot.source,
              provider: snapshot.provider,
              delayed: snapshot.delayed,
              stale: snapshot.stale,
              updatedAt: snapshot.updatedAt,
            },
            { headers: noStoreHeaders },
          );
        } catch (error) {
          if (error instanceof OandaFeedError) {
            return Response.json(
              { error: error.message, code: error.code },
              { status: 503, headers: noStoreHeaders },
            );
          }
          return Response.json(
            { error: "Spot-adjusted gold candles are temporarily unavailable." },
            { status: 503, headers: noStoreHeaders },
          );
        }
      },
    },
  },
});
