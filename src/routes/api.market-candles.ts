import { createFileRoute } from "@tanstack/react-router";
import { fetchGoldCandles } from "@/lib/market-data.server";
import type { ScannerTimeframe } from "@/lib/scanner-analysis";

const timeframes = new Set<ScannerTimeframe>(["15M", "1H", "4H", "1D"]);

export const Route = createFileRoute("/api/market-candles")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const timeframe = new URL(request.url).searchParams.get("timeframe");
        if (!timeframe || !timeframes.has(timeframe as ScannerTimeframe)) {
          return Response.json(
            { error: "Choose a supported chart timeframe." },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }
        try {
          const candles = await fetchGoldCandles(timeframe as ScannerTimeframe);
          return Response.json(
            { candles, source: "Yahoo Finance GC=F · COMEX gold futures proxy" },
            { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=30" } },
          );
        } catch {
          return Response.json(
            { error: "Gold candles are temporarily unavailable." },
            { status: 503, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
