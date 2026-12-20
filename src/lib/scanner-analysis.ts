export type MarketCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type NewsEvent = {
  title: string;
  impact: "High" | "Medium";
  timestamp: string;
  kind: "headline" | "calendar";
};

export type ScannerPlan = {
  entry: number;
  stopLoss: number;
  takeProfit: number;
};

export type ScannerTimeframe = "15M" | "1H" | "4H" | "1D";
type EngineTimeframe = "15m" | "1h" | "4h" | "1d";

export type ScannerAnalysis = {
  verdict: "BUY" | "SELL" | "WAIT";
  confidence: number;
  reason: string;
  blockingReasons: string[];
  mentorNote: string;
  checkedAt: string;
  reasoning: { condition: string; zone: string; trigger: string; macro: string };
  execution: { breakevenAt: number | null; trailRule: string };
  context: {
    requestedTimeframe: ScannerTimeframe;
    requestedSession: string | null;
    activeSession: string;
    cvdBias: "bullish" | "bearish" | "neutral" | null;
  };
  market: {
    price: number;
    source: string;
    candleAt: string;
    timeframe: EngineTimeframe;
    atr: number;
    atrPercent: number;
    poc: number;
    vah: number;
    val: number;
    lvn: number | null;
    swingHigh: number;
    swingLow: number;
    cvdProxy: number;
    volumeDeltaProxy: number;
    stale: boolean;
  };
  checks: {
    sessionOpen: boolean;
    dataFresh: boolean;
    volatilityValid: boolean;
    trigger: boolean;
    sweep: boolean;
    volumeAligned: boolean;
    cvdAligned: boolean;
    riskRewardValid: boolean;
    newsClear: boolean;
    newsCaution: boolean;
  };
  levels: {
    entry: number | null;
    stopLoss: number | null;
    takeProfit: number | null;
    riskReward: number | null;
  };
  news: { fetchedAt: string; stale: boolean; event: NewsEvent | null };
};

const round = (value: number, digits = 2) => Number(value.toFixed(digits));
const intervalSeconds: Record<EngineTimeframe, number> = {
  "15m": 900,
  "1h": 3600,
  "4h": 14_400,
  "1d": 86_400,
};
const frameCode: Record<ScannerTimeframe, EngineTimeframe> = {
  "15M": "15m",
  "1H": "1h",
  "4H": "4h",
  "1D": "1d",
};

function averageTrueRange(candles: MarketCandle[], period = 14): number {
  const recent = candles.slice(-(period + 1));
  const ranges = recent.slice(1).map((candle, index) => {
    const previousClose = recent[index]?.close ?? candle.close;
    return Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - previousClose),
      Math.abs(candle.low - previousClose),
    );
  });
  return ranges.length ? ranges.reduce((sum, range) => sum + range, 0) / ranges.length : 0;
}

function volumeProfile(candles: MarketCandle[], bins = 32) {
  const low = Math.min(...candles.map((candle) => candle.low));
  const high = Math.max(...candles.map((candle) => candle.high));
  const step = (high - low) / bins || 1;
  const volume = Array.from({ length: bins }, () => 0);
  for (const candle of candles) {
    const typical = (candle.high + candle.low + candle.close) / 3;
    const index = Math.max(0, Math.min(bins - 1, Math.floor((typical - low) / step)));
    volume[index] = (volume[index] ?? 0) + Math.max(0, candle.volume);
  }
  const total = volume.reduce((sum, value) => sum + value, 0);
  const pocIndex = volume.indexOf(Math.max(...volume));
  let left = pocIndex;
  let right = pocIndex;
  let covered = volume[pocIndex] ?? 0;
  while (total > 0 && covered / total < 0.7 && (left > 0 || right < bins - 1)) {
    const below = left > 0 ? (volume[left - 1] ?? 0) : -1;
    const above = right < bins - 1 ? (volume[right + 1] ?? 0) : -1;
    if (above >= below && right < bins - 1) {
      right += 1;
      covered += volume[right] ?? 0;
    } else if (left > 0) {
      left -= 1;
      covered += volume[left] ?? 0;
    }
  }
  const lvnCandidates = volume
    .map((value, index) => ({ value, index }))
    .filter(
      ({ value, index }) => value > 0 && index !== pocIndex && (index < left || index > right),
    )
    .sort((a, b) => a.value - b.value);
  return {
    poc: low + (pocIndex + 0.5) * step,
    val: low + left * step,
    vah: low + (right + 1) * step,
    lvn: lvnCandidates.length ? low + ((lvnCandidates[0]?.index ?? 0) + 0.5) * step : null,
  };
}

function candleDelta(candle: MarketCandle): number {
  const range = candle.high - candle.low;
  if (range <= 0) return 0;
  return Math.max(0, candle.volume) * ((2 * candle.close - candle.high - candle.low) / range);
}

function buildNewsGuard(events: NewsEvent[], fetchedAt: string, stale: boolean, now: Date) {
  const relevant = events
    .filter((event) => {
      if (event.impact !== "High") return false;
      return /cpi|inflation|non.?farm|payroll|fomc|federal reserve|interest rate|powell|pce|unemployment/i.test(
        event.title,
      );
    })
    .map((event) => ({ ...event, time: Date.parse(event.timestamp) }))
    .filter(
      ({ time }) =>
        Number.isFinite(time) &&
        time >= now.getTime() - 15 * 60_000 &&
        time <= now.getTime() + 60 * 60_000,
    )
    .sort((a, b) => a.time - b.time);
  const event = relevant[0] ?? null;
  const caution = Boolean(
    event && event.time > now.getTime() && event.time - now.getTime() <= 30 * 60_000,
  );
  const blocking = Boolean(event && (event.time <= now.getTime() || caution));
  const age = now.getTime() - Date.parse(fetchedAt);
  return {
    event: event
      ? { title: event.title, impact: event.impact, timestamp: event.timestamp, kind: event.kind }
      : null,
    caution,
    blocking,
    stale: stale || !Number.isFinite(age) || age < -60_000 || age > 10 * 60_000,
  };
}

export function analyzeCzt(input: {
  candles: MarketCandle[];
  events: NewsEvent[];
  newsFetchedAt: string;
  newsStale?: boolean;
  now?: Date;
  sessionOpen: boolean;
  activeSession: string;
  timeframe: ScannerTimeframe;
  requestedSession?: string;
  plan?: ScannerPlan;
  cvdBias?: "bullish" | "bearish" | "neutral";
}): ScannerAnalysis {
  const now = input.now ?? new Date();
  const candles = input.candles.filter((candle) =>
    [candle.time, candle.open, candle.high, candle.low, candle.close, candle.volume].every(
      Number.isFinite,
    ),
  );
  if (candles.length < 24) throw new Error("At least 24 valid market candles are required.");
  const last = candles.at(-1)!;
  const engineTimeframe = frameCode[input.timeframe];
  const currentTime = Math.floor(now.getTime() / 1000);
  const candleAge = currentTime - last.time;
  const dataFresh =
    candleAge >= -120 && candleAge <= Math.max(30 * 60, intervalSeconds[engineTimeframe] * 1.75);
  const atr = averageTrueRange(candles);
  const atrPercent = last.close > 0 ? (atr / last.close) * 100 : 0;
  const volatilityValid = atrPercent >= 0.015 && atrPercent <= 1.25;
  const profile = volumeProfile(candles.slice(-48));
  const prior = candles.slice(-25, -5);
  const swingHigh = Math.max(...prior.map((candle) => candle.high));
  const swingLow = Math.min(...prior.map((candle) => candle.low));
  const lastRange = Math.max(last.high - last.low, 0.01);
  const body = Math.abs(last.close - last.open);
  const lowerWick = Math.min(last.open, last.close) - last.low;
  const upperWick = last.high - Math.max(last.open, last.close);
  const closeLocation = (last.close - last.low) / lastRange;
  const sweepDown = last.low < swingLow && last.close > swingLow;
  const sweepUp = last.high > swingHigh && last.close < swingHigh;
  const bullishRejection =
    last.close > last.open &&
    lowerWick >= Math.max(body * 1.1, atr * 0.12) &&
    closeLocation >= 0.62;
  const bearishRejection =
    last.close < last.open &&
    upperWick >= Math.max(body * 1.1, atr * 0.12) &&
    closeLocation <= 0.38;
  const touchedSupport = [profile.val, profile.lvn, swingLow].some(
    (level) => level !== null && Math.abs(last.low - level) <= atr * 0.22,
  );
  const touchedResistance = [profile.vah, profile.lvn, swingHigh].some(
    (level) => level !== null && Math.abs(last.high - level) <= atr * 0.22,
  );
  const volumeDeltaProxy = candleDelta(last);
  const bullishBreakout =
    last.close > swingHigh && last.open <= swingHigh && body >= atr * 0.5 && volumeDeltaProxy > 0;
  const bearishBreakout =
    last.close < swingLow && last.open >= swingLow && body >= atr * 0.5 && volumeDeltaProxy < 0;
  const bullishTrigger = (bullishRejection && (sweepDown || touchedSupport)) || bullishBreakout;
  const bearishTrigger = (bearishRejection && (sweepUp || touchedResistance)) || bearishBreakout;
  const cvdProxy = candles.slice(-20).reduce((sum, candle) => sum + candleDelta(candle), 0);
  const volumeAligned = bullishTrigger
    ? volumeDeltaProxy > 0
    : bearishTrigger
      ? volumeDeltaProxy < 0
      : false;
  const news = buildNewsGuard(input.events, input.newsFetchedAt, Boolean(input.newsStale), now);
  const candidate =
    bullishTrigger && volumeAligned ? "BUY" : bearishTrigger && volumeAligned ? "SELL" : "WAIT";
  let entry: number | null = null;
  let stopLoss: number | null = null;
  let takeProfit: number | null = null;
  let riskReward: number | null = null;
  let riskRewardValid = false;
  let planDirection: "BUY" | "SELL" | null = null;

  if (input.plan) {
    ({ entry, stopLoss, takeProfit } = input.plan);
    if (stopLoss < entry && takeProfit > entry) planDirection = "BUY";
    if (stopLoss > entry && takeProfit < entry) planDirection = "SELL";
  } else if (candidate !== "WAIT") {
    entry = last.close;
    const risk = Math.max(
      atr * 1.15,
      candidate === "BUY"
        ? entry - Math.min(swingLow, last.low) + atr * 0.15
        : Math.max(swingHigh, last.high) - entry + atr * 0.15,
    );
    stopLoss = candidate === "BUY" ? entry - risk : entry + risk;
    takeProfit = candidate === "BUY" ? entry + risk * 3 : entry - risk * 3;
    planDirection = candidate;
  }
  if (entry !== null && stopLoss !== null && takeProfit !== null && planDirection) {
    const risk = Math.abs(entry - stopLoss);
    const reward = Math.abs(takeProfit - entry);
    riskReward = risk > 0 ? reward / risk : null;
    riskRewardValid = Number.isFinite(riskReward) && riskReward! >= 3;
  }
  const planMatchesTrigger = !input.plan || planDirection === candidate;
  const cvdDirection = planDirection ?? candidate;
  const cvdAligned =
    !input.cvdBias || input.cvdBias === "neutral" || cvdDirection === input.cvdBias.toUpperCase();
  const gates = [
    input.sessionOpen,
    dataFresh,
    volatilityValid,
    candidate !== "WAIT",
    volumeAligned,
    cvdAligned,
    riskRewardValid,
    !news.blocking,
    !news.stale,
    planMatchesTrigger,
  ];
  let confidence = Math.round((gates.filter(Boolean).length / gates.length) * 100);
  if (news.caution) confidence = Math.min(confidence, 35);
  if (!input.sessionOpen || !dataFresh || news.stale || news.blocking)
    confidence = Math.min(confidence, 25);
  const actionable =
    candidate !== "WAIT" &&
    input.sessionOpen &&
    dataFresh &&
    volatilityValid &&
    riskRewardValid &&
    cvdAligned &&
    planMatchesTrigger &&
    !news.blocking &&
    !news.stale;
  const verdict = actionable ? candidate : "WAIT";
  const blockingReasons: string[] = [];
  if (!input.sessionOpen) {
    blockingReasons.push(
      input.requestedSession && input.requestedSession !== input.activeSession
        ? `Selected session ${input.requestedSession} does not match the current UTC session (${input.activeSession}).`
        : "The gold market is closed or outside the configured liquid sessions.",
    );
  }
  if (!dataFresh)
    blockingReasons.push(`The latest ${input.timeframe} candle is stale; no new setup is issued.`);
  if (news.stale)
    blockingReasons.push(
      "The live USD news/calendar feed is stale or unavailable; the news gate fails closed.",
    );
  if (news.blocking) {
    blockingReasons.push(
      `High-impact USD event gate: ${news.event?.title ?? "recent event"} at ${news.event ? new Date(news.event.timestamp).toLocaleString("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }) : "now"}. Wait for the release window to pass.`,
    );
  }
  if (!volatilityValid)
    blockingReasons.push("Current ATR is outside the scanner’s operating range; stand aside.");
  if (candidate === "WAIT")
    blockingReasons.push(
      "No confirmed rejection or breakout at a mapped liquidity/value-area level with aligned bar-volume pressure.",
    );
  if (input.plan && planDirection && !planMatchesTrigger) {
    blockingReasons.push(
      `The entered ${planDirection} levels do not match the live ${candidate} structure; no directional signal is issued.`,
    );
  }
  if (!cvdAligned)
    blockingReasons.push(
      `Selected OHLCV Approx. / Non-L2 CVD bias (${input.cvdBias}) conflicts with the ${cvdDirection} setup direction.`,
    );
  if (!riskRewardValid)
    blockingReasons.push(
      "The planned stop/target geometry is invalid or below the hard minimum 1:3 reward-to-risk requirement.",
    );
  const reason =
    blockingReasons[0] ??
    `${candidate} setup passed the ${input.timeframe} CZT, volume-proxy, news and minimum 1:3 risk gates.`;
  const mentorNote =
    verdict === "WAIT"
      ? "Protect capital first: wait for a fresh close, a clear level reaction, and a defined invalidation. Do not force a trade into a headline window."
      : `Keep risk fixed at the planned stop. The target is ${riskReward?.toFixed(2) ?? "—"}R; move to breakeven only after +1R, then trail structure after +2R. This is a rules-based checklist, not a prediction.`;
  const conditionReason = !input.sessionOpen
    ? `Condition failed: ${input.activeSession} is not an active liquid session${input.requestedSession && input.requestedSession !== input.activeSession ? `; the screenshot selected ${input.requestedSession}` : ""}.`
    : !dataFresh
      ? `Condition failed: the latest ${input.timeframe} candle is outside the freshness window.`
      : !volatilityValid
        ? `Condition failed: ATR is ${round(atrPercent, 3)}% of price, outside the configured range.`
        : `Condition passed: ${input.activeSession} is active; ATR is ${round(atrPercent, 3)}% and the ${input.timeframe} candle is fresh.`;
  const zoneReason = `FRVP approximation: POC ${round(profile.poc)}, VAH ${round(profile.vah)}, VAL ${round(profile.val)}, LVN ${profile.lvn === null ? "not resolved" : round(profile.lvn)}. Prior liquidity: high ${round(swingHigh)}, low ${round(swingLow)}${sweepDown ? "; sell-side sweep reclaimed" : sweepUp ? "; buy-side sweep rejected" : "; no confirmed sweep"}.`;
  const triggerReason = bullishBreakout
    ? `Bullish close broke prior swing high ${round(swingHigh)} with positive OHLCV volume pressure.`
    : bearishBreakout
      ? `Bearish close broke prior swing low ${round(swingLow)} with negative OHLCV volume pressure.`
      : bullishRejection && (sweepDown || touchedSupport)
        ? `Bullish rejection closed at ${Math.round(closeLocation * 100)}% of its range; OHLCV volume pressure ${volumeAligned ? "aligned" : "did not align"}.`
        : bearishRejection && (sweepUp || touchedResistance)
          ? `Bearish rejection closed at ${Math.round((1 - closeLocation) * 100)}% of its range; OHLCV volume pressure ${volumeAligned ? "aligned" : "did not align"}.`
          : "Trigger failed: no confirmed bar-close rejection or breakout with aligned OHLCV volume pressure.";
  const macroReason = news.stale
    ? "News gate unavailable or stale; directional signals are blocked."
    : news.event
      ? `${news.event.impact}-impact USD catalyst: ${news.event.title} at ${new Date(news.event.timestamp).toLocaleString("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", timeZoneName: "short" })}${news.blocking ? "; signal blocked" : news.caution ? "; caution window active" : "; monitored"}.`
      : "No imminent tracked high-impact USD event in the current 60-minute window.";
  const breakevenAt =
    planDirection && entry !== null && stopLoss !== null
      ? entry + (planDirection === "BUY" ? 1 : -1) * Math.abs(entry - stopLoss)
      : null;
  const activeSession = input.activeSession;

  return {
    verdict,
    confidence,
    reason,
    blockingReasons,
    mentorNote,
    checkedAt: now.toISOString(),
    reasoning: {
      condition: conditionReason,
      zone: zoneReason,
      trigger: triggerReason,
      macro: macroReason,
    },
    execution: {
      breakevenAt: breakevenAt === null ? null : round(breakevenAt, 4),
      trailRule:
        "At +1R, move SL to breakeven; at +2R, trail behind the last confirmed structure only after a candle close.",
    },
    context: {
      requestedTimeframe: input.timeframe,
      requestedSession: input.requestedSession ?? null,
      activeSession,
      cvdBias: input.cvdBias ?? null,
    },
    market: {
      price: round(last.close, 2),
      source: "Yahoo Finance GC=F · continuous COMEX Gold Futures proxy, not spot",
      candleAt: new Date(last.time * 1000).toISOString(),
      timeframe: engineTimeframe,
      atr: round(atr, 2),
      atrPercent: round(atrPercent, 3),
      poc: round(profile.poc, 2),
      vah: round(profile.vah, 2),
      val: round(profile.val, 2),
      lvn: profile.lvn === null ? null : round(profile.lvn, 2),
      swingHigh: round(swingHigh, 2),
      swingLow: round(swingLow, 2),
      cvdProxy: round(cvdProxy, 0),
      volumeDeltaProxy: round(volumeDeltaProxy, 0),
      stale: !dataFresh,
    },
    checks: {
      sessionOpen: input.sessionOpen,
      dataFresh,
      volatilityValid,
      trigger: candidate !== "WAIT",
      sweep: candidate === "BUY" ? sweepDown : candidate === "SELL" ? sweepUp : false,
      volumeAligned,
      cvdAligned,
      riskRewardValid,
      newsClear: !news.blocking && !news.stale,
      newsCaution: news.caution,
    },
    levels: {
      entry: entry === null ? null : round(entry, 4),
      stopLoss: stopLoss === null ? null : round(stopLoss, 4),
      takeProfit: takeProfit === null ? null : round(takeProfit, 4),
      riskReward: riskReward === null ? null : round(riskReward, 3),
    },
    news: { fetchedAt: input.newsFetchedAt, stale: news.stale, event: news.event },
  };
}
