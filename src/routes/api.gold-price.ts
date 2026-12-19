import { createFileRoute } from "@tanstack/react-router";

let cachedQuote: { expiresAt: number; data: { price: number; updatedAt: string } } | undefined;

export const Route = createFileRoute("/api/gold-price")({
  server: {
    handlers: {
      GET: async () => {
        if (cachedQuote && cachedQuote.expiresAt > Date.now()) {
          return Response.json(cachedQuote.data, {
            headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" },
          });
        }
        try {
          const response = await fetch("https://api.gold-api.com/price/XAU", {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(7000),
          });
          if (!response.ok) throw new Error(`Gold quote API returned ${response.status}`);
          const quote = (await response.json()) as { price?: number; updatedAt?: string };
          if (
            typeof quote.price !== "number" ||
            !Number.isFinite(quote.price) ||
            typeof quote.updatedAt !== "string"
          ) {
            throw new Error("Gold quote API returned an invalid reading");
          }
          cachedQuote = {
            expiresAt: Date.now() + 30_000,
            data: { price: quote.price, updatedAt: quote.updatedAt },
          };
          return Response.json(cachedQuote.data, {
            headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" },
          });
        } catch {
          if (cachedQuote)
            return Response.json(
              { ...cachedQuote.data, stale: true },
              { headers: { "Cache-Control": "public, s-maxage=15" } },
            );
          return Response.json(
            { error: "Live gold quote is temporarily unavailable." },
            { status: 503, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
