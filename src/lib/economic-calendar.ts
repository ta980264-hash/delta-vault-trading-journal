export type EconomicRelease = {
  id: string;
  title: string;
  timestamp: string;
  impact: "High" | "Medium";
  currency: string;
  actual: number | null;
  forecast: number | null;
  previous: number | null;
  actualText: string | null;
  forecastText: string | null;
  previousText: string | null;
  period: string | null;
};

export type UsdCalendarPayload = {
  source: string;
  fetchedAt: string;
  available: boolean;
  events: EconomicRelease[];
  reason?: string;
};

type TradingViewEvent = {
  id?: unknown;
  title?: unknown;
  country?: unknown;
  actual?: unknown;
  forecast?: unknown;
  previous?: unknown;
  unit?: unknown;
  scale?: unknown;
  importance?: unknown;
  date?: unknown;
  currency?: unknown;
  period?: unknown;
};

const finiteNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

export function formatCalendarNumber(
  value: number | null,
  unit?: string | null,
  scale?: string | null,
): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  const rounded = Number(value.toFixed(3));
  const text = String(rounded);
  const suffix = scale ? scale.toUpperCase() : "";
  if (unit === "%") return `${text}%`;
  if (unit === "$") return `${text}${suffix} USD`;
  if (suffix) return `${text}${suffix}`;
  if (unit) return `${text}${unit}`;
  return text;
}

/**
 * Reads the public TradingView economic calendar payload and keeps only high-impact US
 * releases. Values are transcribed exactly as published (actual/forecast/previous); nothing
 * is estimated when a field is missing.
 */
export function parseTradingViewCalendar(raw: unknown): EconomicRelease[] {
  const result = (raw as { result?: unknown } | null)?.result;
  if (!Array.isArray(result)) return [];
  const seen = new Set<string>();
  const events: EconomicRelease[] = [];
  for (const entry of result) {
    if (!entry || typeof entry !== "object") continue;
    const event = entry as TradingViewEvent;
    // TradingView importance: -1 low, 0 medium, 1 high.
    if (event.country !== "US" || event.importance !== 1) continue;
    if (typeof event.title !== "string" || typeof event.date !== "string") continue;
    const time = Date.parse(event.date);
    if (!Number.isFinite(time)) continue;
    const title = event.title.replace(/\s+/g, " ").trim();
    if (!title) continue;
    const id =
      typeof event.id === "string" && event.id.trim() ? event.id : `${event.date}:${title}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const unit = typeof event.unit === "string" ? event.unit : null;
    const scale = typeof event.scale === "string" ? event.scale : null;
    const actual = finiteNumber(event.actual);
    const forecast = finiteNumber(event.forecast);
    const previous = finiteNumber(event.previous);
    events.push({
      id,
      title,
      timestamp: new Date(time).toISOString(),
      impact: "High",
      currency: typeof event.currency === "string" ? event.currency : "USD",
      actual,
      forecast,
      previous,
      actualText: formatCalendarNumber(actual, unit, scale),
      forecastText: formatCalendarNumber(forecast, unit, scale),
      previousText: formatCalendarNumber(previous, unit, scale),
      period: typeof event.period === "string" ? event.period : null,
    });
  }
  return events.sort((left, right) => Date.parse(left.timestamp) - Date.parse(right.timestamp));
}
