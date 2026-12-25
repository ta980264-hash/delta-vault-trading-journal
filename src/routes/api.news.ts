import { createFileRoute } from "@tanstack/react-router";
import { requireActiveSubscriber } from "@/lib/subscription-admin.server";
import { getUsdHighImpactCalendar } from "@/lib/economic-calendar.server";
import type { UsdCalendarPayload } from "@/lib/economic-calendar";

type FeedItem = {
  id: string;
  kind: "headline" | "calendar";
  title: string;
  category: string;
  impact: "High" | "Medium";
  impactOnGold: string;
  source: string;
  sourceUrl: string;
  timestamp: string;
};

type NewsPayload = {
  items: FeedItem[];
  fetchedAt: string;
  usdCalendar?: UsdCalendarPayload;
};

let cachedNews: { expiresAt: number; data: NewsPayload } | undefined;
const CACHE_TTL_MS = 5 * 60 * 1000;
const feedSources = [
  { name: "MarketWatch", url: "https://feeds.marketwatch.com/marketwatch/marketpulse/" },
  { name: "FXStreet", url: "https://www.fxstreet.com/rss/news" },
];
const goldUsdRelevant =
  /gold|bullion|xau|\\busd\\b|u\\.s\\.|united states|us dollar|dollar index|\\bdxy\\b|greenback|federal reserve|\\bfed\\b|treasury|yields?|\\bcpi\\b|\\bpce\\b|payroll|employment|jobless|unemployment|interest rate|\\bgdp\\b/i;
const highImpact =
  /federal reserve|\bfed\b|interest rate|inflation|\bcpi\b|\bpce\b|payroll|employment report|unemployment|\bgdp\b|powell/i;

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(item: string, name: string): string {
  const match = item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i"));
  return match ? decodeXml(match[1] ?? "") : "";
}

function absoluteHttpUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function explainGoldImpact(title: string): string {
  if (/gold|bullion|xau/i.test(title))
    return "Gold-specific coverage; price direction depends on USD, yields and positioning.";
  if (/dollar|\busd\b|treasury|yields?|interest rate|federal reserve|\bfed\b/i.test(title)) {
    return "USD / rates catalyst; stronger yields or dollar can pressure gold.";
  }
  return "Macro catalyst; gold may react through USD and rate expectations.";
}

function parseRss(xml: string, source: string): FeedItem[] {
  const entries = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ?? [];
  const results: FeedItem[] = [];
  for (const entry of entries) {
    const title = tag(entry, "title");
    const dateText = tag(entry, "pubDate") || tag(entry, "published") || tag(entry, "updated");
    const timestamp = new Date(dateText);
    const link = absoluteHttpUrl(tag(entry, "link"));
    if (!title || !link || Number.isNaN(timestamp.getTime()) || !goldUsdRelevant.test(title))
      continue;
    results.push({
      id: `${source}:${link}`,
      kind: "headline",
      title,
      category: "MARKET NEWS",
      impact: highImpact.test(title) ? "High" : "Medium",
      impactOnGold: explainGoldImpact(title),
      source,
      sourceUrl: link,
      timestamp: timestamp.toISOString(),
    });
  }
  return results;
}

function parseCalendar(raw: unknown, now: Date): FeedItem[] {
  if (!Array.isArray(raw)) return [];
  const latest = now.getTime() - 12 * 60 * 60 * 1000;
  const horizon = now.getTime() + 7 * 24 * 60 * 60 * 1000;
  return raw.flatMap((value: unknown): FeedItem[] => {
    if (!value || typeof value !== "object") return [];
    const event = value as { title?: unknown; country?: unknown; impact?: unknown; date?: unknown };
    if (
      event.country !== "USD" ||
      typeof event.title !== "string" ||
      typeof event.date !== "string"
    )
      return [];
    const date = new Date(event.date);
    if (Number.isNaN(date.getTime()) || date.getTime() < latest || date.getTime() > horizon)
      return [];
    const impact = event.impact === "High" ? "High" : event.impact === "Medium" ? "Medium" : null;
    if (!impact) return [];
    return [
      {
        id: `calendar:${event.date}:${event.title}`,
        kind: "calendar",
        title: event.title,
        category: "USD ECONOMIC CALENDAR",
        impact,
        impactOnGold: explainGoldImpact(event.title),
        source: "Forex Factory calendar",
        sourceUrl: "https://www.forexfactory.com/calendar",
        timestamp: date.toISOString(),
      },
    ];
  });
}

async function fetchNews(requestSignal?: AbortSignal): Promise<NewsPayload> {
  const now = new Date();
  const [sourceResponses, calendarResponse, usdCalendar] = await Promise.all([
    Promise.allSettled(
      feedSources.map(async ({ name, url }) => {
        const response = await fetch(url, {
          headers: {
            Accept: "application/rss+xml, application/xml, text/xml",
            "User-Agent": "DeltaVault/1.0",
          },
          signal: requestSignal
            ? AbortSignal.any([requestSignal, AbortSignal.timeout(9000)])
            : AbortSignal.timeout(9000),
        });
        if (!response.ok) throw new Error(`${name} RSS returned ${response.status}`);
        return parseRss(await response.text(), name);
      }),
    ),
    fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
      headers: { Accept: "application/json" },
      signal: requestSignal
        ? AbortSignal.any([requestSignal, AbortSignal.timeout(9000)])
        : AbortSignal.timeout(9000),
    }).catch((error: unknown) => {
      if (requestSignal?.aborted) throw error;
      return undefined;
    }),
    getUsdHighImpactCalendar(requestSignal),
  ]);
  const headlines = sourceResponses.flatMap((result) =>
    result.status === "fulfilled" ? result.value : [],
  );
  const anyNewsFeedWorked = sourceResponses.some((result) => result.status === "fulfilled");
  if (requestSignal?.aborted) throw new Error("News gate request timeout.");
  const calendarItems = calendarResponse?.ok
    ? parseCalendar(await calendarResponse.json().catch(() => []), now)
    : [];
  if (!anyNewsFeedWorked && !calendarResponse?.ok)
    throw new Error("All live news sources are unavailable");

  const items = [...headlines, ...calendarItems]
    .sort((left, right) => Date.parse(right.timestamp) - Date.parse(left.timestamp))
    .slice(0, 40);
  return { items, fetchedAt: now.toISOString(), usdCalendar };
}

export async function getNewsPayload(
  requestSignal?: AbortSignal,
): Promise<NewsPayload & { stale?: boolean }> {
  if (cachedNews && cachedNews.expiresAt > Date.now()) return cachedNews.data;
  try {
    const data = await fetchNews(requestSignal);
    cachedNews = { expiresAt: Date.now() + CACHE_TTL_MS, data };
    return data;
  } catch (error) {
    if (requestSignal?.aborted) throw new Error("News gate request timeout.");
    if (cachedNews) return { ...cachedNews.data, stale: true };
    throw new Error(
      error instanceof Error ? error.message : "Live news is temporarily unavailable.",
    );
  }
}

export const Route = createFileRoute("/api/news")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const access = await requireActiveSubscriber(request);
        if ("response" in access) return access.response;
        try {
          const data = await getNewsPayload();
          return Response.json(data, {
            headers: { "Cache-Control": "private, no-store" },
          });
        } catch {
          return Response.json(
            { error: "Live news is temporarily unavailable." },
            { status: 503, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
