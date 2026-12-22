export type SpotQuote = { price: number; updatedAt: string; stale?: boolean };

let cachedQuote: { expiresAt: number; data: SpotQuote } | undefined;

export async function fetchSpotQuote(requestSignal?: AbortSignal): Promise<SpotQuote> {
  if (cachedQuote && cachedQuote.expiresAt > Date.now()) return cachedQuote.data;
  const timeout = AbortSignal.timeout(7000);
  const signal = requestSignal ? AbortSignal.any([requestSignal, timeout]) : timeout;
  try {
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
    const data: SpotQuote = { price: quote.price, updatedAt: quote.updatedAt };
    cachedQuote = { expiresAt: Date.now() + 30_000, data };
    return data;
  } catch (error) {
    if (cachedQuote && !requestSignal?.aborted) return { ...cachedQuote.data, stale: true };
    if (requestSignal?.aborted) throw error;
    throw error instanceof Error ? error : new Error("Gold quote is unavailable.");
  }
}
