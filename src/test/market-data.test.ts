import { describe, expect, it } from "vitest";
import { fetchGoldCandles, MarketDataError } from "@/lib/market-data.server";

describe("market data gateway", () => {
  it.each(["1M", "5M"] as const)(
    "rejects %s scans as chart-only without requiring an OANDA token",
    async (timeframe) => {
      const error = await fetchGoldCandles(timeframe).catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(MarketDataError);
      expect((error as MarketDataError).code).toBe("live_data_required");
    },
  );
});
