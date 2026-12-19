import { createFileRoute } from "@tanstack/react-router";

type FearGreedResult = {
  score: number;
  classification: string;
  updatedAt: string;
};

export const Route = createFileRoute("/api/fear-greed")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const response = await fetch("https://api.alternative.me/fng/?limit=1", {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(8000),
          });
          if (!response.ok) throw new Error(`Fear & Greed API returned ${response.status}`);
          const payload = (await response.json()) as {
            data?: Array<{ value?: string; value_classification?: string; timestamp?: string }>;
          };
          const current = payload.data?.[0];
          const score = Number(current?.value);
          if (
            !Number.isInteger(score) ||
            score < 0 ||
            score > 100 ||
            !current?.value_classification
          ) {
            throw new Error("Fear & Greed API returned an invalid reading");
          }
          const data: FearGreedResult = {
            score,
            classification: current.value_classification,
            updatedAt: new Date(Number(current.timestamp) * 1000).toISOString(),
          };
          return Response.json(data, {
            headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
          });
        } catch {
          return Response.json(
            { error: "The Fear & Greed Index is temporarily unavailable." },
            { status: 503, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
