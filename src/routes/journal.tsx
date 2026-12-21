import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { BookOpen, CalendarDays, ChevronLeft, ChevronRight, Plus, ShieldCheck } from "lucide-react";
import { VaultShell, PageHeading, ResultPills, TradeList } from "@/components/vault";
import { MentorReview } from "@/components/mentor-review";
import { useVaultAccount } from "@/components/subscriptions";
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
      setFormError("Enter a valid P/L, risk percentage and trade date.");
      return;
    }
    if (
      (outcome === "Win" && pnlUsd <= 0) ||
      (outcome === "Loss" && pnlUsd >= 0) ||
      (outcome === "Break-even" && pnlUsd !== 0)
    ) {
      setFormError(
        "Match the outcome to the P/L: wins are positive, losses negative, and break-even is zero.",
      );
      return;
    }
    if (tradedAt.getTime() > Date.now()) {
      setFormError("A trade date cannot be in the future.");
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
      setFormError("This browser could not save the trade. Check available storage and try again.");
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

  return (
    <VaultShell>
      <PageHeading
        eyebrow="YOUR PROCESS. YOUR PROGRESS."
        title="Trading journal"
        description="Track trades, reflect on decisions, and build a record you can trust."
        action={
          <Link to="/journal" search={{ ...search, entry: true }} className="primary-button">
            <Plus size={16} /> New entry
          </Link>
        }
      />
      <div className="overview-strip">
        <div className="section-label">
          <BookOpen size={19} className="text-primary" /> Logged trade outcomes
        </div>
        <ResultPills />
      </div>
      <MentorReview />
      <div className="two-column">
        <div>
          <section className="glass calendar-card">
            <div className="row">
              <div className="section-label">
                <CalendarDays size={17} className="text-muted-foreground" /> Performance calendar
              </div>
              <div className="calendar-month">
                <Link
                  to="/journal"
                  search={{ ...search, ...monthSearch(previousMonth), day: undefined }}
                  className="icon-button"
                  aria-label="Previous month"
                >
                  <ChevronLeft size={15} />
                </Link>
                <h2>{date.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h2>
                <Link
                  to="/journal"
                  search={{ ...search, ...monthSearch(nextMonth), day: undefined }}
                  className="icon-button"
                  aria-label="Next month"
                >
                  <ChevronRight size={15} />
                </Link>
              </div>
            </div>
            <div className="calendar-grid">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((weekday) => (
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
                    aria-label={`${date.toLocaleDateString("en-US", { month: "long" })} ${currentDay}${dayTrades.length ? `, ${dayTrades.length} trades, ${dayTotal.toFixed(2)} dollars net` : ", no trades logged"}`}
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
                <i /> Net positive
              </span>
              <span className="loss">
                <i /> Net negative
              </span>
              <span className="be">
                <i /> Break-even
              </span>
            </div>
            <div className="calendar-detail">
              {selectedDate.toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}{" "}
              · {selectedTrades.length} trade{selectedTrades.length === 1 ? "" : "s"} ·{" "}
              {new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: "USD",
                signDisplay: "always",
              }).format(total)}{" "}
              net P&amp;L
            </div>
          </section>
          <section className="glass recent-card journal-history">
            <div className="row">
              <div>
                <h2>Trade history</h2>
                <p className="caption">Entries for the selected day</p>
              </div>
              <span className="tiny-badge">{selectedTrades.length} ENTRIES</span>
            </div>
            <TradeList dateKey={selectedKey} />
          </section>
        </div>
        <aside className="right-column">
          <section className="glass entry-card" id="trade-entry">
            <div className="row">
              <h2>{search.entry ? "New trade entry" : "Log a trade"}</h2>
              <BookOpen size={16} className="text-primary" />
            </div>
            <p>
              {user
                ? "Your journal is linked to your account and this browser."
                : "Your journal is saved in this browser. Sign in to sync it across devices."}
            </p>
            <form key={`${year}-${month}-${day}`} className="entry-form" onSubmit={submit}>
              <div className="form-pair">
                <label>
                  Instrument
                  <select name="instrument" defaultValue="XAUUSD">
                    <option value="XAUUSD">XAUUSD</option>
                    <option value="EURUSD">EURUSD</option>
                    <option value="GBPUSD">GBPUSD</option>
                    <option value="USDJPY">USDJPY</option>
                  </select>
                </label>
                <label>
                  Direction
                  <select name="direction" defaultValue="Buy">
                    <option>Buy</option>
                    <option>Sell</option>
                  </select>
                </label>
              </div>
              <div className="form-pair">
                <label>
                  Outcome
                  <select name="outcome" required defaultValue="">
                    <option value="" disabled>
                      Choose
                    </option>
                    <option>Win</option>
                    <option>Loss</option>
                    <option>Break-even</option>
                  </select>
                </label>
                <label>
                  Profit / Loss (USD)
                  <input
                    name="pnlUsd"
                    type="number"
                    step="0.01"
                    placeholder="e.g. 240.00"
                    required
                  />
                </label>
              </div>
              <div className="form-pair">
                <label>
                  Risk per trade (%)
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
                  Risk : Reward
                  <input name="riskReward" placeholder="e.g. 1 : 3" />
                </label>
              </div>
              <label>
                Trade date and time
                <input
                  name="tradedAt"
                  type="datetime-local"
                  defaultValue={dateInputDefault}
                  required
                />
              </label>
              <div className="form-pair">
                <label>
                  Emotion
                  <select name="emotion" defaultValue="">
                    <option value="" disabled>
                      Choose
                    </option>
                    {emotions.map((emotion) => (
                      <option key={emotion}>{emotion}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Setup rating
                  <select name="setupRating" defaultValue="">
                    <option value="" disabled>
                      Choose
                    </option>
                    {setupRatings.map((rating) => (
                      <option key={rating}>{rating}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Trading reflection
                <textarea name="reflection" maxLength={2000} placeholder="What did you notice?" />
              </label>
              <button type="submit" className="primary-button" disabled={saving}>
                <Plus size={15} /> {saving ? "Saving…" : "Save trade"}
              </button>
              {saved && (
                <p className="status-note" role="status">
                  <ShieldCheck
                    size={14}
                    style={{ display: "inline", verticalAlign: "middle", marginRight: 5 }}
                  />{" "}
                  {syncPending
                    ? "Trade saved on this device. Account sync is pending and will retry when you return."
                    : user
                      ? "Trade saved to your account. Your dashboard and risk guard are updated."
                      : "Trade saved on this device. Your dashboard and risk guard are updated."}
                </p>
              )}
              {formError && (
                <p className="status-note form-error" role="alert">
                  {formError}
                </p>
              )}
              <p className="caption">
                {user
                  ? "Signed-in entries are synced to your private account. Existing device entries are imported once when first synced."
                  : "Sign in to back up this journal privately and continue it on another device."}
              </p>
            </form>
          </section>
        </aside>
      </div>
    </VaultShell>
  );
}
