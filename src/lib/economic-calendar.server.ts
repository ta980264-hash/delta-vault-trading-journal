import { parseTradingViewCalendar, type UsdCalendarPayload } from "@/lib/economic-calendar";

const CALENDAR_SOURCE = "TradingView economic calendar";
const CALENDAR_ENDPOINT = "https://economic-calendar.tradingview.com/events";
const CACHE_TTL_MS = 5 * 60_000;
const FAILURE_TTL_MS = 60_000;
const LOOKBACK_MS = 6 * 24 * 60 * 60_000;
const LOOKAHEAD_MS = 9 * 24 * 60 * 60_000;

let cachedCalendar: { expiresAt: number; data: UsdCalendarPayload } | undefined;

/**
 * High-impact US releases (with published actual, forecast and previous values) for the
 * economic-calendar window around now. The feed is server-only and cached for 5 minutes.
 * When it cannot be reached the result is marked unavailable and carries no events, so
 * callers never infer or invent economic values.
 */
export async function getUsdHighImpactCalendar(
  requestSignal?: AbortSignal,
): Promise<UsdCalendarPayload> {
  if (cachedCalendar && cachedCalendar.expiresAt > Date.now()) return cachedCalendar.data;

  const now = new Date();
  const url = new URL(CALENDAR_ENDPOINT);
  url.searchParams.set("from", new Date(now.getTime() - LOOKBACK_MS).toISOString());
  url.searchParams.set("to", new Date(now.getTime() + LOOKAHEAD_MS).toISOString());
  url.searchParams.set("countries", "US");

  const timeout = AbortSignal.timeout(8000);
  const signal = requestSignal ? AbortSignal.any([requestSignal, timeout]) : timeout;

  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        Origin: "https://www.tradingview.com",
        Referer: "https://www.tradingview.com/",
        "User-Agent": "Mozilla/5.0 DeltaVault/1.0",
      },
      signal,
    });
    if (!response.ok) throw new Error(`Calendar feed returned ${response.status}`);
    const events = parseTradingViewCalendar(await response.json());
    const data: UsdCalendarPayload = {
      source: CALENDAR_SOURCE,
      fetchedAt: now.toISOString(),
      available: true,
      events,
    };
    cachedCalendar = { expiresAt: Date.now() + CACHE_TTL_MS, data };
    return data;
  } catch {
    const data: UsdCalendarPayload = {
      source: CALENDAR_SOURCE,
      fetchedAt: now.toISOString(),
      available: false,
      events: [],
      reason: "The high-impact USD actual-vs-forecast calendar is unavailable right now.",
    };
    cachedCalendar = { expiresAt: Date.now() + FAILURE_TTL_MS, data };
    return data;
  }
}
