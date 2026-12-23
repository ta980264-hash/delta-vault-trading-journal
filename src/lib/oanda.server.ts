import { timeframeSeconds, type MarketCandle, type ScannerTimeframe } from "@/lib/scanner-analysis";

const INSTRUMENT = "XAU_USD";
const CACHE_TTL_MS = 1_200;

const granularities: Record<ScannerTimeframe, string> = {
  "1M": "M1",
  "5M": "M5",
  "15M": "M15",
  "1H": "H1",
  "4H": "H4",
  "1D": "D",
};

export type OandaLiveFeed = {
  provider: "oanda";
  environment: "practice" | "live";
  instrument: string;
  granularity: string;
  completed: MarketCandle[];
  forming: MarketCandle | null;
  candles: MarketCandle[];
  delayed: boolean;
  delaySeconds: number;
  fetchedAt: string;
  source: string;
};

export class OandaFeedError extends Error {
  code: "oanda_not_configured" | "oanda_auth" | "oanda_rate_limited" | "oanda_unavailable";

  constructor(message: string, code: OandaFeedError["code"]) {
    super(message);
    this.name = "OandaFeedError";
    this.code = code;
  }
}

function oandaToken(): string | undefined {
  const token = process.env["OANDA_API_TOKEN"]?.trim();
  return token ? token : undefined;
}

export function oandaConfigured(): boolean {
  return Boolean(oandaToken());
}

export function oandaEnvironment(): "practice" | "live" {
  return process.env["OANDA_ENV"]?.trim().toLowerCase() === "live" ? "live" : "practice";
}

export function oandaHost(): string {
  return oandaEnvironment() === "live" ? "api-fxtrade.oanda.com" : "api-fxpractice.oanda.com";
}

export function oandaSourceLabel(timeframe: ScannerTimeframe): string {
  return `OANDA v20 ${oandaEnvironment()} · ${INSTRUMENT} spot mid (${granularities[timeframe]})`;
}

type CacheEntry = { expiresAt: number; data: OandaLiveFeed };
const liveCache = new Map<ScannerTimeframe, CacheEntry>();
const lastGood = new Map<ScannerTimeframe, OandaLiveFeed>();
const inFlight = new Map<ScannerTimeframe, Promise<OandaLiveFeed>>();

function parseOandaTime(value: string | undefined): number {
  if (!value) return NaN;
  const match = value.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?)/);
  if (!match) return NaN;
  const iso = `${match[1]}Z`;
  return Math.floor(Date.parse(iso) / 1000);
}

function toNumber(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

type OandaCandle = {
  complete?: boolean;
  volume?: number;
  time?: string;
  mid?: { o?: string; h?: string; l?: string; c?: string };
};

async function requestOandaFeed(timeframe: ScannerTimeframe): Promise<OandaLiveFeed> {
  const token = oandaToken();
  if (!token) {
    throw new OandaFeedError(
      "OANDA_API_TOKEN is not configured. Real-time 1M/5M candles need an OANDA v20 practice API token.",
      "oanda_not_configured",
    );
  }
  const granularity = granularities[timeframe];
  const url = new URL(`https://${oandaHost()}/v3/instruments/${INSTRUMENT}/candles`);
  url.searchParams.set("granularity", granularity);
  url.searchParams.set("count", timeframe === "1D" ? "180" : "240");
  url.searchParams.set("price", "M");
  const timeout = AbortSignal.timeout(8_000);
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      signal: timeout,
      cache: "no-store",
    });
  } catch (error) {
    if (timeout.aborted || (error instanceof Error && error.name === "TimeoutError")) {
      throw new OandaFeedError("OANDA v20 feed timeout.", "oanda_unavailable");
    }
    throw new OandaFeedError("OANDA v20 feed is unreachable.", "oanda_unavailable");
  }
  if (response.status === 401 || response.status === 403) {
    throw new OandaFeedError(
      "OANDA_API_TOKEN was rejected by OANDA v20. Check the token in project Vars.",
      "oanda_auth",
    );
  }
  if (response.status === 429) {
    throw new OandaFeedError("OANDA v20 rate limit reached.", "oanda_rate_limited");
  }
  if (!response.ok) {
    throw new OandaFeedError(
      `OANDA v20 candles request failed (${response.status}).`,
      "oanda_unavailable",
    );
  }
  const payload = (await response.json().catch(() => null)) as {
    candles?: OandaCandle[];
  } | null;
  const raw = Array.isArray(payload?.candles) ? payload.candles : [];
  const parsed = raw.flatMap((item): Array<MarketCandle & { complete: boolean }> => {
    const time = parseOandaTime(item.time);
    const open = toNumber(item.mid?.o);
    const high = toNumber(item.mid?.h);
    const low = toNumber(item.mid?.l);
    const close = toNumber(item.mid?.c);
    if (![time, open, high, low, close].every(Number.isFinite)) return [];
    return [
      {
        time,
        open,
        high,
        low,
        close,
        volume: typeof item.volume === "number" && Number.isFinite(item.volume) ? item.volume : 0,
        complete: item.complete === true,
      },
    ];
  });
  parsed.sort((left, right) => left.time - right.time);
  const deduped = parsed.filter(
    (candle, index) => index === 0 || candle.time !== parsed[index - 1]!.time,
  );
  const completed = deduped
    .filter((candle) => candle.complete)
    .map(({ complete: _complete, ...candle }) => candle);
  const formingRaw = [...deduped].reverse().find((candle) => !candle.complete);
  const forming = formingRaw ? (({ complete: _complete, ...candle }) => candle)(formingRaw) : null;
  if (completed.length < 24) {
    throw new OandaFeedError("OANDA v20 returned too few completed candles.", "oanda_unavailable");
  }
  const candles = forming ? [...completed, forming] : completed;
  const last = candles.at(-1)!;
  const nowSeconds = Math.floor(Date.now() / 1000);
  const interval = timeframeSeconds[timeframe];
  const delaySeconds = Math.max(0, nowSeconds - last.time);
  // A live candle should never be more than one full interval behind the current clock.
  const delayed = delaySeconds > interval + 20;
  const fetchedAt = new Date().toISOString();
  return {
    provider: "oanda",
    environment: oandaEnvironment(),
    instrument: INSTRUMENT,
    granularity,
    completed,
    forming,
    candles,
    delayed,
    delaySeconds,
    fetchedAt,
    source: oandaSourceLabel(timeframe),
  };
}

export async function getOandaLiveFeed(timeframe: ScannerTimeframe): Promise<OandaLiveFeed> {
  const hit = liveCache.get(timeframe);
  if (hit && hit.expiresAt > Date.now()) return hit.data;
  const pending = inFlight.get(timeframe);
  if (pending) return pending;
  const task = requestOandaFeed(timeframe)
    .then((data) => {
      liveCache.set(timeframe, { expiresAt: Date.now() + CACHE_TTL_MS, data });
      lastGood.set(timeframe, data);
      return data;
    })
    .catch((error: unknown) => {
      const cached = lastGood.get(timeframe);
      if (cached) {
        // Serve the last good reading flagged DELAYED so the scanner fails closed to WAIT
        // instead of showing an outage when OANDA has a brief hiccup.
        return { ...cached, delayed: true, fetchedAt: new Date().toISOString() };
      }
      throw error;
    })
    .finally(() => {
      inFlight.delete(timeframe);
    });
  inFlight.set(timeframe, task);
  return task;
}
