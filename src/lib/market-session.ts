export type MarketSession = {
  name: string;
  status: string;
  utcTime: string;
  localTime: string;
  countdownLabel: string;
  countdownMinutes: number;
  closed: boolean;
};

export function getMarketSession(now: Date): MarketSession {
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const weekday = now.getUTCDay();
  const isWeekend = weekday === 0 || weekday === 6;
  const windows = [
    { start: 0, end: 8 * 60, name: "Asian / Tokyo", status: "Active" },
    { start: 8 * 60, end: 13 * 60, name: "London", status: "Active" },
    { start: 13 * 60, end: 16 * 60, name: "London / New York Overlap", status: "High Volatility" },
    { start: 16 * 60, end: 21 * 60, name: "New York", status: "Active" },
    {
      start: 21 * 60,
      end: 24 * 60,
      name: "Market Closed / Low Liquidity",
      status: "Low Liquidity",
    },
  ];
  const active = isWeekend
    ? undefined
    : windows.find((window) => utcMinutes >= window.start && utcMinutes < window.end);
  const window = active ?? windows[4]!;
  let minutesUntilChange: number;
  let countdownLabel: string;

  if (isWeekend) {
    const daysUntilMonday = weekday === 6 ? 2 : 1;
    minutesUntilChange = daysUntilMonday * 24 * 60 - utcMinutes;
    countdownLabel = "Market reopens";
  } else if (active) {
    minutesUntilChange = window.end - utcMinutes;
    countdownLabel =
      window.name === "Market Closed / Low Liquidity" ? "Tokyo session opens" : "Session changes";
  } else {
    minutesUntilChange = 24 * 60 - utcMinutes;
    countdownLabel = "Tokyo session opens";
  }

  const hours = Math.floor(minutesUntilChange / 60);
  const minutes = minutesUntilChange % 60;
  return {
    name: isWeekend ? "Market Closed" : window.name,
    status: isWeekend ? "Weekend" : window.status,
    utcTime: new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now),
    localTime: new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(
      now,
    ),
    countdownLabel,
    countdownMinutes: minutesUntilChange,
    closed: isWeekend || !active,
  };
}

export function formatCountdown(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m`;
}
