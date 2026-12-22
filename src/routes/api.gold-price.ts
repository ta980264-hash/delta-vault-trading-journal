import { createFileRoute } from "@tanstack/react-router";
import { requireActiveSubscriber } from "@/lib/subscription-admin.server";
import { fetchSpotQuote } from "@/lib/spot-price.server";

export const Route = createFileRoute("/api/gold-price")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const access = await requireActiveSubscriber(request);
        if ("response" in access) return access.response;
        try {
          const quote = await fetchSpotQuote(request.signal);
          return Response.json(quote, { headers: { "Cache-Control": "private, no-store" } });
        } catch {
          return Response.json(
            { error: "Live gold quote is temporarily unavailable." },
            { status: 503, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
