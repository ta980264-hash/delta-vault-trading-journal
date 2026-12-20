import { createFileRoute } from "@tanstack/react-router";
import { requireActiveSubscriber } from "@/lib/subscription-admin.server";

let cachedQuote: { expiresAt: number; data: { price: number; updatedAt: string } } | undefined;

export const Route = createFileRoute("/api/gold-price")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const access = await requireActiveSubscriber(request);
        if ("response" in access) return access.response;
        if (cachedQuote && cachedQuote.expiresAt > Date.now()) {
          return Response.json(cachedQuote.data, {
            headers: { "Cache-Control": "private, no-store" },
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
            headers: { "Cache-Control": "private, no-store" },
          });
        } catch {
          if (cachedQuote)
            return Response.json(
              { ...cachedQuote.data, stale: true },
              { headers: { "Cache-Control": "private, no-store" } },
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
