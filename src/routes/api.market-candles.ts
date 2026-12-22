import { createFileRoute } from "@tanstack/react-router";
import { requireActiveSubscriber } from "@/lib/subscription-admin.server";
import { fetchGoldCandles } from "@/lib/market-data.server";
import { fetchSpotQuote } from "@/lib/spot-price.server";
import { candlesToSpot, computeBasis, type ScannerTimeframe } from "@/lib/scanner-analysis";

const timeframes = new Set<ScannerTimeframe>(["15M", "1H", "4H", "1D"]);

export const Route = createFileRoute("/api/market-candles")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const access = await requireActiveSubscriber(request);
        if ("response" in access) return access.response;
        const timeframe = new URL(request.url).searchParams.get("timeframe");
        if (!timeframe || !timeframes.has(timeframe as ScannerTimeframe)) {
          return Response.json(
            { error: "Choose a supported chart timeframe." },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }
        try {
          const [candles, quote] = await Promise.all([
            fetchGoldCandles(timeframe as ScannerTimeframe),
            fetchSpotQuote(),
          ]);
          const spotTime = Date.parse(quote.updatedAt);
          if (!Number.isFinite(spotTime) || Math.abs(Date.now() - spotTime) > 10 * 60_000) {
            throw new Error("Spot quote is stale.");
          }
          const last = candles.at(-1);
          if (!last) throw new Error("No completed candles.");
          const basis = computeBasis(last.close, quote.price);
          return Response.json(
            {
              candles: candlesToSpot(candles, basis),
              basis,
              label: "Spot (adjusted)",
              spotPrice: quote.price,
              spotUpdatedAt: quote.updatedAt,
              source: "Yahoo Finance GC=F · converted to XAUUSD spot with live futures–spot basis",
            },
            { headers: { "Cache-Control": "private, no-store" } },
          );
        } catch {
          return Response.json(
            { error: "Spot-adjusted gold candles are temporarily unavailable." },
            { status: 503, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
