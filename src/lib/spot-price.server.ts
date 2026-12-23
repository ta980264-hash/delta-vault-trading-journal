import { getOandaLiveFeed, oandaConfigured } from "@/lib/oanda.server";

export type SpotQuote = {
  price: number;
  updatedAt: string;
  stale?: boolean;
  delayed?: boolean;
  source?: string;
};

let cachedQuote: { expiresAt: number; data: SpotQuote } | undefined;
const CACHE_TTL_MS = 30_000;

async function fetchGoldApiQuote(requestSignal?: AbortSignal): Promise<SpotQuote> {
  const timeout = AbortSignal.timeout(7000);
  const signal = requestSignal ? AbortSignal.any([requestSignal, timeout]) : timeout;
  const response = await fetch("https://api.gold-api.com/price/XAU", {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) throw new Error(`Gold quote API returned ${response.status}`);
  const quote = (await response.json()) as { price?: number; updatedAt?: string };
  if (
    typeof quote.price !== "number" ||
    !Number.isFinite(quote.price) ||
    quote.price <= 0 ||
    typeof quote.updatedAt !== "string"
  ) {
    throw new Error("Gold quote API returned an invalid reading");
  }
  return {
    price: quote.price,
    updatedAt: quote.updatedAt,
    source: "gold-api.com",
    delayed: false,
  };
}

export async function fetchSpotQuote(requestSignal?: AbortSignal): Promise<SpotQuote> {
  if (oandaConfigured()) {
    try {
      const feed = await getOandaLiveFeed("1M");
      const last = feed.candles.at(-1);
      if (last) {
        return {
          price: Number(last.close.toFixed(2)),
          updatedAt: feed.fetchedAt,
          source: feed.source,
          delayed: feed.delayed,
          ...(feed.delayed ? { stale: true } : {}),
        };
      }
    } catch {
      // Fall through to the public quote endpoint when OANDA is unreachable.
    }
  }
  if (cachedQuote && cachedQuote.expiresAt > Date.now()) return cachedQuote.data;
  try {
    const data = await fetchGoldApiQuote(requestSignal);
    cachedQuote = { expiresAt: Date.now() + CACHE_TTL_MS, data };
    return data;
  } catch (error) {
    if (cachedQuote && !requestSignal?.aborted) return { ...cachedQuote.data, stale: true };
    if (requestSignal?.aborted) throw error;
    throw error instanceof Error ? error : new Error("Gold quote is unavailable.");
  }
}
