import { motion } from "framer-motion";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  BookmarkPlus,
  CalendarClock,
  Check,
  CircleAlert,
  Clock3,
  Gauge,
  Layers,
  ListChecks,
  LoaderCircle,
  ScanLine,
  ShieldCheck,
  TrendingUp,
  Waves,
  X,
} from "lucide-react";
import type {
  AnalysisSection,
  MarketCandle,
  ScannerScanResponse,
  WaitPlans,
} from "@/lib/scanner-analysis";
import type { ScreenshotEstimateMeta } from "@/lib/screenshot-czt";
import { useLanguage } from "@/lib/i18n";

const priceFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const money = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value) ? priceFormat.format(value) : "—";
const dateTime = (value: string) =>
  new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const SECTION_ICONS: Record<AnalysisSection["key"], typeof TrendingUp> = {
  trend: TrendingUp,
  keyLevels: Layers,
  liquidity: Waves,
  plan: ListChecks,
  volume: BarChart3,
  volatility: Gauge,
  news: CalendarClock,
};

export function ScannerResultCard({
  result,
  onSave,
  isSaving,
  isSaved,
  expired = false,
  remainingLabel = null,
}: {
  result: ScannerScanResponse & { screenshot?: ScreenshotEstimateMeta };
  onSave: () => void;
  isSaving: boolean;
  isSaved: boolean;
  expired?: boolean;
  remainingLabel?: string | null;
}) {
  const { t, isBurmese } = useLanguage();
  const verdictClass = result.verdict.toLowerCase();
  const screenshot = result.screenshot ?? null;
  const timeframe = result.context.requestedTimeframe;
  const sections: AnalysisSection[] = result.analysisSections ?? [
    { key: "trend", title: "Trend", text: result.reasoning.condition },
    { key: "keyLevels", title: "Key levels", text: result.reasoning.zone },
    { key: "liquidity", title: "Liquidity", text: result.reasoning.trigger },
    { key: "news", title: "News", text: result.reasoning.macro },
  ];
  const failedDataGates = [
    !result.checks.sessionOpen ? "session" : null,
    !result.checks.dataFresh ? "OHLCV freshness" : null,
    !result.checks.newsClear ? "USD news" : null,
  ].filter((gate): gate is string => Boolean(gate));
  const failedGates = screenshot
    ? [
        ...(screenshot.checks.imageReadable ? [] : ["image read"]),
        ...(screenshot.checks.symbolMatches ? [] : ["XAUUSD symbol"]),
        ...(screenshot.checks.timeframeMatches ? [] : ["timeframe"]),
        ...(screenshot.checks.priceConsistent ? [] : ["price read"]),
        ...(screenshot.checks.volatilityValid ? [] : ["ATR"]),
        ...(screenshot.checks.trigger ? [] : ["CZT structure"]),
        ...(screenshot.checks.riskRewardValid ? [] : ["R:R"]),
        ...(screenshot.checks.cvdAligned ? [] : ["CVD bias"]),
      ]
    : [
        ...(!result.checks.riskRewardValid ? ["R:R"] : []),
        ...(failedDataGates.length ? ["data"] : []),
      ];
  if (result.verdict === "WAIT" && failedGates.length === 0) {
    failedGates.push(screenshot ? "screenshot CZT checklist" : "CZT checklist");
  }
  const checks: ReadonlyArray<readonly [string, boolean]> = screenshot
    ? [
        ["Image readable", screenshot.checks.imageReadable],
        ["Symbol is XAUUSD", screenshot.checks.symbolMatches],
        ["Timeframe matches", screenshot.checks.timeframeMatches],
        ["Read price confirmed", screenshot.checks.priceConfirmed],
        ["Price read consistent", screenshot.checks.priceConsistent],
        ["ATR regime", screenshot.checks.volatilityValid],
        ["Level reaction", screenshot.checks.trigger],
        ["Liquidity sweep / swing test", screenshot.checks.sweep],
        ["Risk / reward ≥ 1:3", screenshot.checks.riskRewardValid],
        ["CVD bias not conflicting", screenshot.checks.cvdAligned],
      ]
    : [
        ["Session open", result.checks.sessionOpen],
        ["Candle freshness", result.checks.dataFresh],
        ["ATR regime", result.checks.volatilityValid],
        ["Level reaction", result.checks.trigger],
        ["Volume aligned", result.checks.volumeAligned],
        ["OHLCV Approx. / Non-L2 CVD", result.checks.cvdAligned],
        ["Risk / reward ≥ 1:3", result.checks.riskRewardValid],
        ["USD news gate", result.checks.newsClear],
      ];
  const ringCircumference = 2 * Math.PI * 27;
  const ringOffset = ringCircumference * (1 - Math.max(0, Math.min(100, result.confidence)) / 100);
  const spot = result.spot;
  const profileLabels = screenshot
    ? { vah: "HIGH", poc: "MID", val: "LOW" }
    : { vah: "VAH", poc: "POC", val: "VAL" };
  const saveLocked =
    (expired && Boolean(screenshot)) || Boolean(screenshot && !screenshot.priceConfirmed);

  return (
    <section
      className={`scanner-result-v2 ${verdictClass}${screenshot ? " estimate" : ""}${expired && screenshot ? " expired" : ""}`}
      aria-live="polite"
    >
      {expired && screenshot && (
        <div className="scanner-result-expired-banner" role="status">
          <Clock3 size={14} aria-hidden="true" />
          <span>
            {t(
              `Screenshot estimate expired after 2 × ${timeframe} candles. Upload a fresh screenshot to run a new scan.`,
              `Screenshot ခန့်မှန်းချက်သည် ${timeframe} candle ၂ ခုပြီးလျှင် သက်တမ်းကုန်သွားသည်။ Scan အသစ်အတွက် screenshot အသစ်တင်ပါ။`,
            )}
          </span>
        </div>
      )}
      <header className="result-head">
        <div>
          <span className="scanner-kicker">
            <ScanLine size={13} />{" "}
            {result.mode === "automated"
              ? t("SCAN RESULT · AUTOMATED CZT", "SCAN ရလဒ် · AUTOMATED CZT")
              : expired
                ? t("SCREENSHOT ESTIMATE · EXPIRED", "SCREENSHOT ESTIMATE · သက်တမ်းကုန်")
                : t("SCREENSHOT ESTIMATE · AI VISION READ", "SCREENSHOT ESTIMATE · AI VISION READ")}
          </span>
          {screenshot ? (
            <p className="result-meta">
              {t("Evaluated", "စစ်ဆေးချိန်")} {dateTime(result.checkedAt)} ·{" "}
              {screenshot.symbol ?? t("symbol unknown", "symbol မသိ")} ·{" "}
              {screenshot.timeframe ?? t("timeframe unknown", "timeframe မသိ")} ·{" "}
              {screenshot.readPrice === null
                ? t("no price read", "ဈေး မဖတ်နိုင်")
                : t(
                    `AI read ${money(screenshot.readPrice)}`,
                    `AI ဖတ်ဈေး ${money(screenshot.readPrice)}`,
                  )}
              {" · "}
              {screenshot.priceConfirmed
                ? t(
                    `confirmed ${money(screenshot.confirmedPrice)}`,
                    `အတည်ပြုဈေး ${money(screenshot.confirmedPrice)}`,
                  )
                : t("awaiting price confirmation", "ဈေး အတည်ပြုချက် စောင့်နေသည်")}
            </p>
          ) : (
            <p className="result-meta">
              {t("Evaluated", "စစ်ဆေးချိန်")} {dateTime(result.checkedAt)} · {t("Candle", "Candle")}{" "}
              {dateTime(result.market.candleAt)} · {t("News", "News")}{" "}
              {result.news.stale ? t("stale", "နောက်ကျ") : t("checked", "စစ်ပြီး")}
            </p>
          )}
        </div>
        <span className="result-spot-chip-group">
          {screenshot ? (
            <>
              <span className="result-spot-chip estimate">
                <i aria-hidden="true" /> {t("Screenshot estimate", "Screenshot ခန့်မှန်းချက်")}
              </span>
              <span className={`result-spot-chip estimate-expiry${expired ? " expired" : ""}`}>
                <i aria-hidden="true" />{" "}
                {expired
                  ? t("Expired after 2 candles", "Candle ၂ ခုပြီး သက်တမ်းကုန်")
                  : remainingLabel
                    ? t(
                        `Expires in ${remainingLabel} · 2 candles`,
                        `${remainingLabel} · candle ၂ ခု`,
                      )
                    : t("Expires after 2 candles", "Candle ၂ ခုပြီး သက်တမ်းကုန်")}
              </span>
              <span
                className={`result-spot-chip estimate-price ${screenshot.priceConfirmed ? "confirmed" : "unconfirmed"}`}
              >
                <i aria-hidden="true" />{" "}
                {screenshot.priceConfirmed
                  ? t("Price confirmed", "ဈေး အတည်ပြုပြီး")
                  : t("Price unconfirmed", "ဈေး မအတည်ပြုရသေး")}
              </span>
            </>
          ) : (
            <>
              {result.market.delayed && (
                <span className="result-spot-chip delayed">
                  <i aria-hidden="true" /> {t("DELAYED data", "DELAYED data")}
                </span>
              )}
              <span className="result-spot-chip">
                <i aria-hidden="true" /> {spot?.label ?? "Spot (adjusted)"}
              </span>
            </>
          )}
        </span>
      </header>

      <div className="result-hero">
        <motion.div
          className={`verdict-badge ${verdictClass}`}
          initial={{ scale: 0.82, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 240, damping: 17 }}
        >
          {result.verdict === "BUY" ? (
            <ArrowUpRight size={30} />
          ) : result.verdict === "SELL" ? (
            <ArrowDownRight size={30} />
          ) : (
            <CircleAlert size={27} />
          )}
          <span>{result.verdict}</span>
        </motion.div>

        <div className="verdict-side">
          <div className="score-block">
            <span className="pulse-label">{t("CHECKLIST SCORE", "CHECKLIST ရမှတ်")}</span>
            <div className="score-ring-row">
              <svg className="score-ring" viewBox="0 0 64 64" aria-hidden="true">
                <circle cx="32" cy="32" r="27" className="score-ring-track" />
                <motion.circle
                  cx="32"
                  cy="32"
                  r="27"
                  className="score-ring-fill"
                  strokeDasharray={ringCircumference}
                  initial={{ strokeDashoffset: ringCircumference }}
                  animate={{ strokeDashoffset: ringOffset }}
                  transition={{ duration: 0.9, ease: "easeOut" }}
                />
              </svg>
              <strong className="numeric">{result.confidence}%</strong>
            </div>
            <small>
              {t(
                "Confluence checklist, not a win-probability estimate.",
                "Confluence checklist သာဖြစ်ပြီး အောင်နိုင်ခြေခန့်မှန်းချက် မဟုတ်ပါ။",
              )}
            </small>
          </div>
          <div className="verdict-copy">
            <p>{result.reason}</p>
            {result.verdict === "WAIT" && (
              <p className="scanner-decision-note" role="status">
                <strong>
                  {t(
                    `Rejected by ${failedGates.join(" + ")} gate${failedGates.length > 1 ? "s" : ""}.`,
                    `${failedGates.join(" + ")} gate ကြောင့် ပယ်ချထားသည်။`,
                  )}
                </strong>
                {!screenshot &&
                  failedDataGates.length > 0 &&
                  t(
                    ` Failed data checks: ${failedDataGates.join(", ")}.`,
                    ` မအောင်မြင်သော data check များ: ${failedDataGates.join(", ")}။`,
                  )}
              </p>
            )}
            {result.blockingReasons.length > 1 && (
              <ul className="scanner-blocking-reasons">
                {result.blockingReasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <div className="result-chart-block">
        <div className="result-chart-head">
          <span>
            XAUUSD · {timeframe} ·{" "}
            {screenshot ? "Screenshot estimate" : (spot?.label ?? "Spot (adjusted)")}
          </span>
          {spot && !screenshot && (
            <span className="result-basis">
              GC=F {money(spot.futuresClose)} · {t("basis", "basis")} {spot.basis < 0 ? "−" : "+"}
              {money(Math.abs(spot.basis))} · {t("spot", "spot")} {money(spot.spotPrice)}
            </span>
          )}
        </div>
        <ResultZoneChart
          candles={result.candles ?? []}
          verdict={result.verdict}
          levels={result.levels}
          levelsAt={{
            poc: result.market.poc,
            vah: result.market.vah,
            val: result.market.val,
          }}
          profileLabels={profileLabels}
          timeframe={timeframe}
        />
        <div className="result-chart-legend">
          {result.verdict !== "WAIT" && (
            <>
              <span>
                <i className="legend-profit" aria-hidden="true" />{" "}
                {t("Profit zone (entry → TP)", "အမြတ်ဇုန် (Entry → TP)")}
              </span>
              <span>
                <i className="legend-risk" aria-hidden="true" />{" "}
                {t("Risk zone (entry → SL)", "အန္တရာယ်ဇုန် (Entry → SL)")}
              </span>
            </>
          )}
          {result.verdict === "WAIT" && (
            <>
              <span>
                <i className="legend-vah" aria-hidden="true" /> {profileLabels.vah}
              </span>
              <span>
                <i className="legend-poc" aria-hidden="true" /> {profileLabels.poc}
              </span>
              <span>
                <i className="legend-val" aria-hidden="true" /> {profileLabels.val}
              </span>
            </>
          )}
          <span>
            <i className="legend-entry" aria-hidden="true" /> Entry
          </span>
        </div>
      </div>

      <div className="result-levels">
        <Level label="Entry" value={result.levels.entry} />
        <Level label="Stop loss" value={result.levels.stopLoss} tag="SL" tagTone="risk" />
        <Level
          label={t("Breakeven (+1R)", "Breakeven (+1R)")}
          value={result.execution.breakevenAt}
        />
        <Level label="Take profit" value={result.levels.takeProfit} tag="TP" tagTone="profit" />
        <Level
          label="R : R"
          value={result.levels.riskReward}
          prefix={result.levels.riskReward === null ? "" : "1:"}
          digits={2}
        />
      </div>
      {screenshot && (
        <p className="result-wait-note">
          {t(
            "Screenshot estimate: levels are derived only from the visible candles and the read/confirmed price on the image. Volume, CVD order flow, news and session are not verified, and no price or volume was invented.",
            "Screenshot ခန့်မှန်းချက် — level များကို ပုံတွင် မြင်ရသော candle များနှင့် ဖတ်/အတည်ပြုထားသော ဈေးမှသာ တွက်ထားသည်။ Volume, CVD order flow, သတင်းနှင့် session တို့ကို အတည်မပြုရသေးပါ၊ ဈေး သို့မဟုတ် volume ကို ခန့်မှန်းမထည့်ပါ။",
          )}
        </p>
      )}
      {result.verdict === "WAIT" && (
        <p className="result-wait-note">
          {screenshot
            ? t(
                "No active trade levels: the screenshot estimate did not pass the verifiable CZT rules. Upload a fresh screenshot after the next candle close to try again.",
                "Active trade level မရှိပါ — screenshot ခန့်မှန်းချက်သည် အတည်ပြုနိုင်သော CZT စည်းမျဉ်းများကို မကျော်ဖြတ်နိုင်ပါ။ နောက်ထပ် candle ပိတ်ပြီးနောက် screenshot အသစ်တင်ပါ။",
              )
            : t(
                "No active trade levels: the CZT checklist has not issued a setup. The exact candle-close triggers for both directions are listed below.",
                "Active trade level မရှိပါ — CZT checklist မှ setup မထုတ်ရသေးပါ။ BUY နှင့် SELL အတွက် candle ပိတ်မှု trigger အတိအကျကို အောက်တွင် ဖော်ပြထားသည်။",
              )}
        </p>
      )}
      <p className="scanner-trailing-rule">
        {isBurmese
          ? "ဈေးသည် +1R ရောက်ပါက SL ကို breakeven သို့ ရွှေ့ပါ။ +2R ရောက်ပါက candle ပိတ်မှု အတည်ပြုပြီးမှသာ နောက်ဆုံး structure နောက်တွင် trail လုပ်ပါ။"
          : result.execution.trailRule}
      </p>

      <div className="result-analysis-grid">
        {sections.map((section) => {
          const Icon = SECTION_ICONS[section.key] ?? Layers;
          const title = isBurmese && section.titleMy ? section.titleMy : section.title;
          const text =
            isBurmese && section.textMy
              ? section.textMy
              : isBurmese
                ? t(section.text, section.text)
                : section.text;
          return (
            <article key={section.key} className="result-analysis-item">
              <span className="result-analysis-title">
                <Icon size={13} /> {title}
              </span>
              <p>{text}</p>
            </article>
          );
        })}
      </div>

      <div className="result-mentor">
        <span className="scanner-section-label">
          <ShieldCheck size={13} /> {isBurmese ? "AI MENTOR · မြန်မာ+Eng" : "AI MENTOR · ENGLISH"}
        </span>
        <p lang={isBurmese ? "my" : "en"} className="mentor-burmese">
          {isBurmese
            ? (result.mentorBurmese ?? result.mentorNote)
            : `${result.verdict} ${result.verdict === "WAIT" ? "—" : "setup —"} ${result.mentorNote}`}
        </p>
      </div>

      {result.verdict === "WAIT" && result.waitPlans && (
        <WaitPlansBlock waitPlans={result.waitPlans} />
      )}

      <div className="scanner-check-grid">
        {checks.map(([label, passed]) => (
          <span key={label} className={passed ? "passed" : "failed"}>
            {passed ? <Check size={12} /> : <X size={12} />}
            {checkLabel(label, t)}
          </span>
        ))}
      </div>

      {screenshot && (
        <p className="screenshot-unverified">
          <CircleAlert size={13} aria-hidden="true" />{" "}
          {t(
            `Not verifiable from a screenshot: ${screenshot.unverified.join(", ")}. These gates are disclosed and never treated as passed.`,
            `Screenshot မှ အတည်မပြုနိုင်သည် — ${screenshot.unverified.join(", ")}။ ဤ gate များကို ဖော်ပြထားပြီး အောင်မြင်သည်ဟု မသတ်မှတ်ပါ။`,
          )}
        </p>
      )}

      {!screenshot && result.news.event && (
        <div className={`scanner-news-warning ${result.checks.newsCaution ? "caution" : ""}`}>
          <CalendarClock size={14} />
          <span>
            {result.news.event.title}
            <small>
              {dateTime(result.news.event.timestamp)} ·{" "}
              {result.checks.newsCaution
                ? t("high impact USD window", "high-impact USD သတင်းအချိန်")
                : t("high impact USD release", "high-impact USD သတင်းထွက်ချိန်")}
            </small>
          </span>
        </div>
      )}

      <button
        type="button"
        className="primary-button scanner-save-action"
        onClick={onSave}
        disabled={isSaving || isSaved || saveLocked}
      >
        {isSaved ? (
          <Check size={14} />
        ) : isSaving ? (
          <LoaderCircle size={14} className="spin" />
        ) : (
          <BookmarkPlus size={14} />
        )}
        {isSaved
          ? t("Saved to Journal", "Journal သို့ သိမ်းပြီး")
          : isSaving
            ? t("Saving…", "သိမ်းနေသည်…")
            : expired && screenshot
              ? t(
                  "Estimate expired — run a new screenshot scan",
                  "သက်တမ်းကုန် — Screenshot scan အသစ် လုပ်ပါ",
                )
              : screenshot && !screenshot.priceConfirmed
                ? t("Confirm read price to save", "Save လုပ်ရန် ဖတ်ထားသော ဈေးကို အတည်ပြုပါ")
                : screenshot
                  ? t(
                      "Save Screenshot estimate to Journal",
                      "Screenshot ခန့်မှန်းချက်ကို Journal သို့ သိမ်းရန်",
                    )
                  : t("Save to Journal", "Journal သို့ သိမ်းရန်")}
      </button>
    </section>
  );
}

function Level({
  label,
  tag,
  tagTone = "profit",
  value,
  suffix = "",
  prefix = "",
  digits = 2,
}: {
  label: string;
  tag?: string | undefined;
  tagTone?: "profit" | "risk";
  value: number | null;
  suffix?: string;
  prefix?: string;
  digits?: number;
}) {
  const formatted =
    value === null
      ? "—"
      : value.toLocaleString("en-US", {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        });
  return (
    <div>
      <span className="level-label">
        {tag && <b className={`level-tag ${tagTone}`}>{tag}</b>}
        <span>{label}</span>
      </span>
      <strong className="numeric">{value === null ? "—" : `${prefix}${formatted}${suffix}`}</strong>
    </div>
  );
}

function ResultZoneChart({
  candles,
  verdict,
  levels,
  levelsAt,
  profileLabels,
  timeframe,
}: {
  candles: MarketCandle[];
  verdict: "BUY" | "SELL" | "WAIT";
  levels: { entry: number | null; stopLoss: number | null; takeProfit: number | null };
  levelsAt: { poc: number; vah: number; val: number };
  profileLabels: { vah: string; poc: string; val: string };
  timeframe: string;
}) {
  const { t } = useLanguage();
  if (!candles.length) {
    return (
      <div className="result-chart-empty">
        {t(
          "Spot-adjusted candle snapshot unavailable for this saved result.",
          "ဤသိမ်းထားသော ရလဒ်အတွက် spot-adjusted candle snapshot မရနိုင်ပါ။",
        )}
      </div>
    );
  }
  const width = 440;
  const height = 244;
  const padLeft = 8;
  const padRight = 94;
  const padTop = 14;
  const padBottom = 20;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const actionable =
    verdict !== "WAIT" &&
    levels.entry !== null &&
    levels.stopLoss !== null &&
    levels.takeProfit !== null;
  const referencePrices = actionable
    ? [levels.entry!, levels.stopLoss!, levels.takeProfit!]
    : [
        levelsAt.poc,
        levelsAt.vah,
        levelsAt.val,
        ...(levels.entry === null ? [] : [levels.entry]),
        ...(levels.stopLoss === null ? [] : [levels.stopLoss]),
        ...(levels.takeProfit === null ? [] : [levels.takeProfit]),
      ];
  const rawHigh = Math.max(...candles.map((candle) => candle.high), ...referencePrices);
  const rawLow = Math.min(...candles.map((candle) => candle.low), ...referencePrices);
  const padding = (rawHigh - rawLow) * 0.06 || 1;
  const top = rawHigh + padding;
  const bottom = rawLow - padding;
  const xAt = (index: number) => padLeft + (index + 0.5) * (plotWidth / candles.length);
  const yAt = (price: number) => padTop + ((top - price) / (top - bottom)) * plotHeight;
  const bodyWidth = Math.max(1.6, Math.min(9, (plotWidth / candles.length) * 0.62));
  const ticks = Array.from({ length: 5 }, (_, index) => bottom + ((top - bottom) * index) / 4);
  const entryY = levels.entry === null ? null : yAt(levels.entry);
  const stopY = levels.stopLoss === null ? null : yAt(levels.stopLoss);
  const targetY = levels.takeProfit === null ? null : yAt(levels.takeProfit);
  const formatAxis = (time: number) =>
    new Date(time * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  const rawTags = actionable
    ? [
        { label: "TP", value: levels.takeProfit!, y: targetY!, className: "tp" },
        { label: "ENTRY", value: levels.entry!, y: entryY!, className: "entry" },
        { label: "SL", value: levels.stopLoss!, y: stopY!, className: "sl" },
      ]
    : [
        { label: profileLabels.vah, value: levelsAt.vah, y: yAt(levelsAt.vah), className: "vah" },
        { label: profileLabels.poc, value: levelsAt.poc, y: yAt(levelsAt.poc), className: "poc" },
        { label: profileLabels.val, value: levelsAt.val, y: yAt(levelsAt.val), className: "val" },
      ];
  const tagGap = 36;
  const bandTop = 16;
  const bandBottom = height - 16;
  const sortedTags = [...rawTags].sort((left, right) => left.y - right.y);
  let cursor = bandTop;
  const levelTags = sortedTags.map((tag) => {
    const drawY = Math.max(bandTop, Math.min(tag.y, bandBottom), cursor);
    cursor = drawY + tagGap;
    return { ...tag, drawY };
  });
  const overflow = (levelTags.at(-1)?.drawY ?? bandBottom) - bandBottom;
  if (overflow > 0) {
    for (let index = levelTags.length - 1; index >= 0; index -= 1) {
      const limit =
        index === levelTags.length - 1 ? bandBottom : levelTags[index + 1]!.drawY - tagGap;
      levelTags[index]!.drawY = Math.min(levelTags[index]!.drawY, limit);
    }
  }
  const visibleTicks = ticks.filter(
    (price) => !levelTags.some((tag) => Math.abs(yAt(price) - tag.drawY) < 19),
  );

  return (
    <svg
      className="result-zone-chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={
        actionable
          ? `Spot-adjusted XAUUSD ${timeframe} chart with ${verdict} entry, stop-loss and take-profit zones`
          : `Spot-adjusted XAUUSD ${timeframe} chart with volume profile levels; verdict is WAIT`
      }
    >
      <defs>
        <linearGradient id="zone-profit-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.05" />
        </linearGradient>
        <linearGradient id="zone-risk-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3f3f46" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#3f3f46" stopOpacity="0.34" />
        </linearGradient>
      </defs>

      {ticks.map((price) => (
        <g key={price}>
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={yAt(price)}
            y2={yAt(price)}
            className="rz-grid"
          />
          {visibleTicks.includes(price) && (
            <text x={width - padRight + 6} y={yAt(price) + 3} className="rz-axis-label">
              {money(price)}
            </text>
          )}
        </g>
      ))}

      {actionable && entryY !== null && stopY !== null && targetY !== null && (
        <>
          <motion.rect
            x={padLeft}
            width={plotWidth}
            y={Math.min(entryY, targetY)}
            height={Math.max(2, Math.abs(targetY - entryY))}
            fill="url(#zone-profit-fill)"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
          <motion.rect
            x={padLeft}
            width={plotWidth}
            y={Math.min(entryY, stopY)}
            height={Math.max(2, Math.abs(stopY - entryY))}
            fill="url(#zone-risk-fill)"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, ease: "easeOut", delay: 0.1 }}
          />
        </>
      )}

      {candles.map((candle, index) => {
        const rising = candle.close >= candle.open;
        const x = xAt(index);
        const bodyTop = yAt(Math.max(candle.open, candle.close));
        const bodyHeight = Math.max(1.2, Math.abs(yAt(candle.open) - yAt(candle.close)));
        return (
          <g key={candle.time} className={rising ? "rz-candle up" : "rz-candle down"}>
            <line x1={x} x2={x} y1={yAt(candle.high)} y2={yAt(candle.low)} />
            <rect
              x={x - bodyWidth / 2}
              y={bodyTop}
              width={bodyWidth}
              height={bodyHeight}
              rx={0.6}
            />
          </g>
        );
      })}

      {levelTags.map((tag) => (
        <g key={tag.label} className={`rz-level ${tag.className}`}>
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={tag.y}
            y2={tag.y}
            strokeDasharray={tag.className === "entry" ? undefined : "5 4"}
          />
          {Math.abs(tag.drawY - tag.y) > 2 && (
            <line
              x1={width - padRight}
              x2={width - padRight + 2}
              y1={tag.y}
              y2={tag.drawY}
              className="rz-tag-leader"
            />
          )}
          <rect
            x={width - padRight + 2}
            y={tag.drawY - 14}
            width={88}
            height={28}
            rx={3.5}
            className="rz-level-tag-bg"
          />
          <text x={width - padRight + 8} y={tag.drawY - 3} className="rz-level-tag-label">
            {tag.label}
          </text>
          <text x={width - padRight + 8} y={tag.drawY + 9.5} className="rz-level-tag">
            {money(tag.value)}
          </text>
        </g>
      ))}

      <text x={padLeft} y={height - 6} className="rz-time-label">
        {formatAxis(candles[0]!.time)}
      </text>
      <text x={width - padRight} y={height - 6} textAnchor="end" className="rz-time-label">
        {formatAxis(candles.at(-1)!.time)}
      </text>
    </svg>
  );
}

function checkLabel(label: string, t: (english: string, burmese: string) => string): string {
  switch (label) {
    case "Session open":
      return t(label, "Session ဖွင့်နေခြင်း");
    case "Candle freshness":
      return t(label, "Candle အသစ်စစ်ဆေးမှု");
    case "ATR regime":
      return t(label, "ATR regime");
    case "Level reaction":
      return t(label, "Level reaction");
    case "Volume aligned":
      return t(label, "Volume ကိုက်ညီမှု");
    case "Risk / reward ≥ 1:3":
      return t(label, "R:R ≥ 1:3");
    case "USD news gate":
      return t(label, "USD news gate");
    case "Image readable":
      return t(label, "ပုံ ဖတ်နိုင်မှု");
    case "Symbol is XAUUSD":
      return t(label, "Symbol XAUUSD ဖြစ်မှု");
    case "Timeframe matches":
      return t(label, "Timeframe ကိုက်ညီမှု");
    case "Read price confirmed":
      return t(label, "ဖတ်ထားသော ဈေး အတည်ပြုပြီး");
    case "Price read consistent":
      return t(label, "ဖတ်ထားသော ဈေး ကိုက်ညီမှု");
    case "Liquidity sweep / swing test":
      return t(label, "Sweep / swing စမ်းသပ်မှု");
    case "CVD bias not conflicting":
      return t(label, "CVD bias မကွဲလွဲမှု");
    default:
      return label;
  }
}

function WaitPlansBlock({ waitPlans }: { waitPlans: WaitPlans }) {
  const { t, isBurmese } = useLanguage();
  return (
    <div className="wait-plans">
      <div className="wait-plans-head">
        <span className="scanner-section-label">
          <ScanLine size={13} />{" "}
          {t("WAIT · EXACT CANDLE-CLOSE TRIGGERS", "WAIT · CANDLE ပိတ်မှု TRIGGER အတိအကျ")}
        </span>
        <p>
          {t(
            "You need one completed candle close that satisfies a condition below. The engine re-checks every gate on the next scan; these levels do not place an order.",
            "အောက်ပါ အခြေအနေတစ်ခုနှင့် ကိုက်ညီသော ပိတ်ပြီးသား candle တစ်ခု လိုအပ်သည်။ နောက် scan တွင် engine က gate အားလုံးကို ပြန်စစ်မည်ဖြစ်ပြီး ဤ level များသည် order တင်ခြင်း မဟုတ်ပါ။",
          )}
        </p>
      </div>
      <div className="wait-plan-grid">
        {[waitPlans.buy, waitPlans.sell].map((plan) => {
          const conditions =
            isBurmese && plan.conditionsMy?.length ? plan.conditionsMy : plan.conditions;
          return (
            <article key={plan.direction} className={`wait-plan ${plan.direction.toLowerCase()}`}>
              <header>
                <span className={`wait-dir ${plan.direction.toLowerCase()}`}>
                  {plan.direction === "BUY" ? (
                    <ArrowUpRight size={15} />
                  ) : (
                    <ArrowDownRight size={15} />
                  )}
                  {plan.direction} SETUP
                </span>
                <small>{isBurmese ? "Spot (candle data)" : "Spot (adjusted)"}</small>
              </header>
              <div className="wait-scenarios">
                <div>
                  <span className="wait-scenario-label">
                    {t("Breakout close", "Breakout ပိတ်မှု")}
                  </span>
                  <strong className="numeric">
                    {plan.direction === "BUY" ? ">" : "<"} {money(plan.breakout.level)}
                  </strong>
                  <small>
                    Entry {money(plan.breakout.entry)} · SL {money(plan.breakout.stopLoss)} · TP{" "}
                    {money(plan.breakout.takeProfit)} · 1:{plan.breakout.riskReward}
                  </small>
                </div>
                <div>
                  <span className="wait-scenario-label">
                    {t("Sweep & reclaim", "Sweep & reclaim")}
                  </span>
                  <strong className="numeric">
                    {plan.direction === "BUY" ? "reclaim" : "reject"} {money(plan.reclaim.level)}
                  </strong>
                  <small>
                    Entry {money(plan.reclaim.entry)} · SL {money(plan.reclaim.stopLoss)} · TP{" "}
                    {money(plan.reclaim.takeProfit)} · 1:{plan.reclaim.riskReward}
                  </small>
                </div>
              </div>
              <ul className="wait-conditions">
                {conditions.map((condition) => (
                  <li key={condition}>{condition}</li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>
    </div>
  );
}
