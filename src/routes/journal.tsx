import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { BookOpen, CalendarDays, ChevronLeft, ChevronRight, Plus, ShieldCheck } from "lucide-react";
import { VaultShell, PageHeading, ResultPills, TradeList } from "@/components/vault";
import { MentorReview } from "@/components/mentor-review";
import { useVaultAccount } from "@/components/subscriptions";
import { useLanguage, useRecordLabel } from "@/lib/i18n";
import {
  localDateKey,
  parseRiskReward,
  saveTrade,
  saveTradeToAccount,
  useTrades,
  type TradeEntry,
} from "@/lib/trades";

export const Route = createFileRoute("/journal")({
  validateSearch: z.object({
    entry: z.boolean().optional(),
    month: z.number().optional(),
    year: z.number().optional(),
    day: z.number().optional(),
  }),
  head: () => ({
    meta: [
      { title: "Trading Journal — DELTA VAULT" },
      {
        name: "description",
        content: "Record your trades and review performance from your journal.",
      },
      { property: "og:title", content: "Trading Journal — DELTA VAULT" },
      { property: "og:description", content: "Reflect. Refine. Repeat." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Journal,
});

const setupRatings = [
  "A+ — Followed my plan",
  "A — Strong setup",
  "B — Room to improve",
  "C — Outside my plan",
];
const emotions = ["Calm", "Focused", "Confident", "Hesitant", "FOMO", "Frustrated"];

function localDateTimeInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function Journal() {
  const { t } = useLanguage();
  const recordLabel = useRecordLabel();
  const search = Route.useSearch();
  const trades = useTrades();
  const { user } = useVaultAccount();
  const queryClient = useQueryClient();
  const now = new Date();
  const month = Math.max(0, Math.min(11, search.month ?? now.getMonth()));
  const year = Math.max(2000, Math.min(2100, search.year ?? now.getFullYear()));
  const days = new Date(year, month + 1, 0).getDate();
  const day = Math.max(
    1,
    Math.min(
      days,
      search.day ?? (year === now.getFullYear() && month === now.getMonth() ? now.getDate() : 1),
    ),
  );
  const date = new Date(year, month, 1);
  const offset = (date.getDay() + 6) % 7;
  const selectedDate = new Date(year, month, day);
  const selectedKey = localDateKey(selectedDate);
  const selectedTrades = trades.filter(
    (trade) => localDateKey(new Date(trade.tradedAt)) === selectedKey,
  );
  const [saved, setSaved] = useState(false);
  const [syncPending, setSyncPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    setSyncPending(false);
    setFormError("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    const pnlUsd = Number(formData.get("pnlUsd"));
    const riskPercent = Number(formData.get("riskPercent"));
    const outcome = String(formData.get("outcome")) as TradeEntry["outcome"];
    const tradedAt = new Date(String(formData.get("tradedAt")));
    const riskReward = parseRiskReward(String(formData.get("riskReward") ?? ""));
    if (
      !Number.isFinite(pnlUsd) ||
      !Number.isFinite(riskPercent) ||
      riskPercent <= 0 ||
      riskPercent > 100 ||
      Number.isNaN(tradedAt.getTime())
    ) {
      setFormError(
        t(
          "Enter a valid P/L, risk percentage and trade date.",
          "P/L, risk ရာခိုင်နှုန်းနှင့် Trade ရက်စွဲကို မှန်ကန်စွာ ထည့်ပါ။",
        ),
      );
      return;
    }
    if (
      (outcome === "Win" && pnlUsd <= 0) ||
      (outcome === "Loss" && pnlUsd >= 0) ||
      (outcome === "Break-even" && pnlUsd !== 0)
    ) {
      setFormError(
        t(
          "Match the outcome to the P/L: wins are positive, losses negative, and break-even is zero.",
          "ရလဒ်နှင့် P/L ကို ကိုက်ညီအောင် ထည့်ပါ — အနိုင်မှာ အပေါင်းဂဏန်း၊ အရှုံးမှာ အနုတ်ဂဏန်း၊ Break-even မှာ သုည ဖြစ်ရမည်။",
        ),
      );
      return;
    }
    if (tradedAt.getTime() > Date.now()) {
      setFormError(
        t("A trade date cannot be in the future.", "Trade ရက်စွဲသည် အနာဂတ်မဖြစ်နိုင်ပါ။"),
      );
      return;
    }
    const trade: TradeEntry = {
      id: crypto.randomUUID(),
      instrument: String(formData.get("instrument")),
      direction: String(formData.get("direction")) as TradeEntry["direction"],
      outcome,
      pnlUsd,
      riskPercent,
      riskReward,
      emotion: String(formData.get("emotion")),
      setupRating: String(formData.get("setupRating")),
      reflection: String(formData.get("reflection") ?? "")
        .trim()
        .slice(0, 2000),
      tradedAt: tradedAt.toISOString(),
    };
    setSaving(true);
    if (!saveTrade(trade, user?.id)) {
      setSaving(false);
      setFormError(
        t(
          "This browser could not save the trade. Check available storage and try again.",
          "ဤ browser တွင် Trade ကို မသိမ်းနိုင်ပါ။ Storage နေရာလွတ်ကို စစ်ပြီး ထပ်စမ်းပါ။",
        ),
      );
      return;
    }
    let synced = false;
    try {
      if (user) synced = await saveTradeToAccount(trade, user.id);
    } catch {
      synced = false;
    }
    setSyncPending(Boolean(user && !synced));
    if (user && synced) {
      await queryClient.invalidateQueries({ queryKey: ["journal-trades", user.id] });
    }
    form.reset();
    setSaved(true);
    setSaving(false);
  }

  const monthSearch = (target: Date) => ({
    ...search,
    month: target.getMonth(),
    year: target.getFullYear(),
  });
  const previousMonth = new Date(year, month - 1, 1);
  const nextMonth = new Date(year, month + 1, 1);
  const total = selectedTrades.reduce((sum, trade) => sum + trade.pnlUsd, 0);
  const dateInputDefault = localDateTimeInput(new Date(year, month, day, 12, 0));
  const weekdays = [
    t("Mon", "တနင်္လာ"),
    t("Tue", "အင်္ဂါ"),
    t("Wed", "ဗုဒ္ဓဟူး"),
    t("Thu", "ကြာသပတေး"),
    t("Fri", "သောကြာ"),
    t("Sat", "စနေ"),
    t("Sun", "တနင်္ဂနွေ"),
  ];

  return (
    <VaultShell>
      <PageHeading
        eyebrow={t("YOUR PROCESS. YOUR PROGRESS.", "သင့်လုပ်ငန်းစဉ်။ သင့်တိုးတက်မှု။")}
        title={t("Trading journal", "Trade ဂျာနယ်")}
        description={t(
          "Track trades, reflect on decisions, and build a record you can trust.",
          "Trade များကို မှတ်တမ်းတင်ပြီး ဆုံးဖြတ်ချက်များကို ပြန်လည်သုံးသပ်ကာ ယုံကြည်ရသော မှတ်တမ်း တည်ဆောက်ပါ။",
        )}
        action={
          <Link to="/journal" search={{ ...search, entry: true }} className="primary-button">
            <Plus size={16} /> {t("New entry", "မှတ်တမ်းအသစ်")}
          </Link>
        }
      />
      <div className="overview-strip">
        <div className="section-label">
          <BookOpen size={19} className="text-primary" />{" "}
          {t("Logged trade outcomes", "မှတ်တမ်းတင်ထားသော Trade ရလဒ်များ")}
        </div>
        <ResultPills />
      </div>
      <MentorReview />
      <div className="two-column">
        <div>
          <section className="glass calendar-card">
            <div className="row">
              <div className="section-label">
                <CalendarDays size={17} className="text-muted-foreground" />{" "}
                {t("Performance calendar", "စွမ်းဆောင်ရည် ပြက္ခဒိန်")}
              </div>
              <div className="calendar-month">
                <Link
                  to="/journal"
                  search={{ ...search, ...monthSearch(previousMonth), day: undefined }}
                  className="icon-button"
                  aria-label={t("Previous month", "ယခင်လ")}
                >
                  <ChevronLeft size={15} />
                </Link>
                <h2>{date.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h2>
                <Link
                  to="/journal"
                  search={{ ...search, ...monthSearch(nextMonth), day: undefined }}
                  className="icon-button"
                  aria-label={t("Next month", "နောက်လ")}
                >
                  <ChevronRight size={15} />
                </Link>
              </div>
            </div>
            <div className="calendar-grid">
              {weekdays.map((weekday) => (
                <span key={weekday} className="calendar-day-name">
                  {weekday}
                </span>
              ))}
              {Array.from({ length: offset }, (_, index) => (
                <span key={`blank-${index}`} />
              ))}
              {Array.from({ length: days }, (_, index) => {
                const currentDay = index + 1;
                const dayKey = localDateKey(new Date(year, month, currentDay));
                const dayTrades = trades.filter(
                  (trade) => localDateKey(new Date(trade.tradedAt)) === dayKey,
                );
                const dayTotal = dayTrades.reduce((sum, trade) => sum + trade.pnlUsd, 0);
                const state =
                  dayTotal > 0 ? "win" : dayTotal < 0 ? "loss" : dayTrades.length ? "be" : "";
                return (
                  <Link
                    key={currentDay}
                    to="/journal"
                    search={{ ...search, month, year, day: currentDay }}
                    className={`calendar-day ${state} ${day === currentDay ? "chosen" : ""}`}
                    aria-label={`${date.toLocaleDateString("en-US", { month: "long" })} ${currentDay}${
                      dayTrades.length
                        ? t(
                            `, ${dayTrades.length} trades, ${dayTotal.toFixed(2)} dollars net`,
                            `, Trade ${dayTrades.length} ခု, အသားတင် ${dayTotal.toFixed(2)} ဒေါ်လာ`,
                          )
                        : t(", no trades logged", ", Trade မှတ်တမ်း မရှိပါ")
                    }`}
                  >
                    <span>{currentDay}</span>
                    <small>
                      {dayTrades.length
                        ? `${dayTrades.length} · ${dayTotal >= 0 ? "+" : ""}${dayTotal.toFixed(0)}`
                        : ""}
                    </small>
                  </Link>
                );
              })}
            </div>
            <div className="legend">
              <span className="win">
                <i /> {t("Net positive", "အသားတင် အမြတ်")}
              </span>
              <span className="loss">
                <i /> {t("Net negative", "အသားတင် အရှုံး")}
              </span>
              <span className="be">
                <i /> {t("Break-even", "Break-even")}
              </span>
            </div>
            <div className="calendar-detail">
              {selectedDate.toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}{" "}
              ·{" "}
              {t(
                `${selectedTrades.length} trade${selectedTrades.length === 1 ? "" : "s"}`,
                `Trade ${selectedTrades.length} ခု`,
              )}{" "}
              ·{" "}
              {new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: "USD",
                signDisplay: "always",
              }).format(total)}{" "}
              {t("net P&L", "အသားတင် P&L")}
            </div>
          </section>
          <section className="glass recent-card journal-history">
            <div className="row">
              <div>
                <h2>{t("Trade history", "Trade မှတ်တမ်း")}</h2>
                <p className="caption">
                  {t("Entries for the selected day", "ရွေးထားသောနေ့အတွက် မှတ်တမ်းများ")}
                </p>
              </div>
              <span className="tiny-badge">
                {t(`${selectedTrades.length} ENTRIES`, `မှတ်တမ်း ${selectedTrades.length} ခု`)}
              </span>
            </div>
            <TradeList dateKey={selectedKey} />
          </section>
        </div>
        <aside className="right-column">
          <section className="glass entry-card" id="trade-entry">
            <div className="row">
              <h2>
                {search.entry
                  ? t("New trade entry", "Trade မှတ်တမ်းအသစ်")
                  : t("Log a trade", "Trade မှတ်တမ်းတင်ရန်")}
              </h2>
              <BookOpen size={16} className="text-primary" />
            </div>
            <p>
              {user
                ? t(
                    "Your journal is linked to your account and this browser.",
                    "သင့်ဂျာနယ်ကို သင့်အကောင့်နှင့် ဤ browser တွင် ချိတ်ဆက်ထားသည်။",
                  )
                : t(
                    "Your journal is saved in this browser. Sign in to sync it across devices.",
                    "သင့်ဂျာနယ်ကို ဤ browser တွင် သိမ်းထားသည်။ Device များကြား sync လုပ်ရန် Sign in လုပ်ပါ။",
                  )}
            </p>
            <form key={`${year}-${month}-${day}`} className="entry-form" onSubmit={submit}>
              <div className="form-pair">
                <label>
                  {t("Instrument", "Instrument")}
                  <select name="instrument" defaultValue="XAUUSD">
                    <option value="XAUUSD">XAUUSD</option>
                    <option value="EURUSD">EURUSD</option>
                    <option value="GBPUSD">GBPUSD</option>
                    <option value="USDJPY">USDJPY</option>
                  </select>
                </label>
                <label>
                  {t("Direction", "Direction")}
                  <select name="direction" defaultValue="Buy">
                    <option value="Buy">{t("Buy", "Buy")}</option>
                    <option value="Sell">{t("Sell", "Sell")}</option>
                  </select>
                </label>
              </div>
              <div className="form-pair">
                <label>
                  {t("Outcome", "ရလဒ်")}
                  <select name="outcome" required defaultValue="">
                    <option value="" disabled>
                      {t("Choose", "ရွေးပါ")}
                    </option>
                    <option value="Win">{t("Win", "အနိုင်")}</option>
                    <option value="Loss">{t("Loss", "အရှုံး")}</option>
                    <option value="Break-even">Break-even</option>
                  </select>
                </label>
                <label>
                  {t("Profit / Loss (USD)", "အမြတ် / အရှုံး (USD)")}
                  <input
                    name="pnlUsd"
                    type="number"
                    step="0.01"
                    placeholder={t("e.g. 240.00", "ဥပမာ 240.00")}
                    required
                  />
                </label>
              </div>
              <div className="form-pair">
                <label>
                  {t("Risk per trade (%)", "Trade တစ်ခုလျှင် Risk (%)")}
                  <input
                    name="riskPercent"
                    type="number"
                    min="0.01"
                    max="100"
                    step="0.01"
                    defaultValue="1"
                    required
                  />
                </label>
                <label>
                  {t("Risk : Reward", "Risk : Reward")}
                  <input name="riskReward" placeholder={t("e.g. 1 : 3", "ဥပမာ 1 : 3")} />
                </label>
              </div>
              <label>
                {t("Trade date and time", "Trade ရက်စွဲနှင့် အချိန်")}
                <input
                  name="tradedAt"
                  type="datetime-local"
                  defaultValue={dateInputDefault}
                  required
                />
              </label>
              <div className="form-pair">
                <label>
                  {t("Emotion", "စိတ်အခြေအနေ")}
                  <select name="emotion" defaultValue="">
                    <option value="" disabled>
                      {t("Choose", "ရွေးပါ")}
                    </option>
                    {emotions.map((emotion) => (
                      <option key={emotion} value={emotion}>
                        {recordLabel(emotion)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("Setup rating", "Setup အဆင့်သတ်မှတ်ချက်")}
                  <select name="setupRating" defaultValue="">
                    <option value="" disabled>
                      {t("Choose", "ရွေးပါ")}
                    </option>
                    {setupRatings.map((rating) => (
                      <option key={rating} value={rating}>
                        {recordLabel(rating)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                {t("Trading reflection", "Trade ပြန်လည်သုံးသပ်ချက်")}
                <textarea
                  name="reflection"
                  maxLength={2000}
                  placeholder={t("What did you notice?", "ဘာကို သတိထားမိခဲ့သလဲ?")}
                />
              </label>
              <button type="submit" className="primary-button" disabled={saving}>
                <Plus size={15} />{" "}
                {saving ? t("Saving…", "သိမ်းနေသည်…") : t("Save trade", "Trade သိမ်းရန်")}
              </button>
              {saved && (
                <p className="status-note" role="status">
                  <ShieldCheck
                    size={14}
                    style={{ display: "inline", verticalAlign: "middle", marginRight: 5 }}
                  />{" "}
                  {syncPending
                    ? t(
                        "Trade saved on this device. Account sync is pending and will retry when you return.",
                        "Trade ကို ဤ device တွင် သိမ်းပြီးပါပြီ။ အကောင့်သို့ sync လုပ်ခြင်း စောင့်ဆိုင်းနေပြီး ပြန်လာချိန်တွင် ထပ်စမ်းပါမည်။",
                      )
                    : user
                      ? t(
                          "Trade saved to your account. Your dashboard and risk guard are updated.",
                          "Trade ကို သင့်အကောင့်သို့ သိမ်းပြီးပါပြီ။ သင့်ဒက်ရှ်ဘုတ်နှင့် risk guard ကို အပ်ဒိတ်လုပ်ပြီးပါပြီ။",
                        )
                      : t(
                          "Trade saved on this device. Your dashboard and risk guard are updated.",
                          "Trade ကို ဤ device တွင် သိမ်းပြီးပါပြီ။ သင့်ဒက်ရှ်ဘုတ်နှင့် risk guard ကို အပ်ဒိတ်လုပ်ပြီးပါပြီ။",
                        )}
                </p>
              )}
              {formError && (
                <p className="status-note form-error" role="alert">
                  {formError}
                </p>
              )}
              <p className="caption">
                {user
                  ? t(
                      "Signed-in entries are synced to your private account. Existing device entries are imported once when first synced.",
                      "Sign in လုပ်ထားသော မှတ်တမ်းများကို သင့်ကိုယ်ပိုင်အကောင့်သို့ sync လုပ်သည်။ ဤ device ရှိ မှတ်တမ်းများကို ပထမဆုံး sync ချိန်တွင် တစ်ကြိမ် ထည့်သွင်းသည်။",
                    )
                  : t(
                      "Sign in to back up this journal privately and continue it on another device.",
                      "ဤဂျာနယ်ကို ကိုယ်ပိုင်အနေဖြင့် backup လုပ်ပြီး အခြား device တွင် ဆက်လက်သုံးရန် Sign in လုပ်ပါ။",
                    )}
              </p>
            </form>
          </section>
        </aside>
      </div>
    </VaultShell>
  );
}
