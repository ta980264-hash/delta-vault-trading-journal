import { createFileRoute } from "@tanstack/react-router";
import { requireActiveSubscriber } from "@/lib/subscription-admin.server";
import { getLiveChartSnapshot } from "@/lib/market-data.server";
import { OandaFeedError } from "@/lib/oanda.server";
import { isScannerTimeframe, SCANNER_TIMEFRAMES } from "@/lib/scanner-analysis";

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export const Route = createFileRoute("/api/live-candles")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const access = await requireActiveSubscriber(request);
        if ("response" in access) return access.response;
        const timeframe = new URL(request.url).searchParams.get("timeframe");
        if (!isScannerTimeframe(timeframe)) {
          return Response.json(
            { error: `Choose a supported timeframe: ${SCANNER_TIMEFRAMES.join(", ")}.` },
            { status: 400, headers: noStoreHeaders },
          );
        }
        try {
          const snapshot = await getLiveChartSnapshot(timeframe);
          return Response.json(snapshot, { headers: noStoreHeaders });
        } catch (error) {
          if (error instanceof OandaFeedError) {
            return Response.json(
              { error: error.message, code: error.code },
              { status: 503, headers: noStoreHeaders },
            );
          }
          return Response.json(
            { error: "Live gold candles are temporarily unavailable." },
            { status: 503, headers: noStoreHeaders },
          );
        }
      },
    },
  },
});
