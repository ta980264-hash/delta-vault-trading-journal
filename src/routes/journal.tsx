import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { BookOpen, CalendarDays, ChevronLeft, ChevronRight, Plus, ShieldCheck } from "lucide-react";
import { VaultShell, PageHeading, ResultPills, ResultPillsSkeleton } from "@/components/vault";
import { MentorReview } from "@/components/mentor-review";
import { JournalEntrySheet, type JournalSavedResult } from "@/components/journal-entry-sheet";
import { JournalBreakdown, JournalStats, JournalStatsSkeleton } from "@/components/journal-stats";
import { JournalTradeList } from "@/components/journal-trade-list";
import { Skeleton } from "@/components/skeleton";
import { SuccessCheck } from "@/components/success-check";
import { useVaultAccount } from "@/components/subscriptions";
import { useLanguage } from "@/lib/i18n";
import { removeJournalImages } from "@/lib/journal-images";
import { formatSignedUsd, pnlTone } from "@/lib/journal-stats";
import {
  clearPendingDelete,
  deleteTradeFromAccount,
  deleteTradeLocal,
  localDateKey,
  markPendingDelete,
  useTradesState,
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

function localDateTimeInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function Journal() {
  const { t } = useLanguage();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { trades, loading: tradesLoading } = useTradesState();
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
  const selectedTrades = trades
    .filter((trade) => localDateKey(new Date(trade.tradedAt)) === selectedKey)
    .sort((a, b) => Date.parse(b.tradedAt) - Date.parse(a.tradedAt));

  const [sheetOpen, setSheetOpen] = useState(Boolean(search.entry));
  const [editingTrade, setEditingTrade] = useState<TradeEntry | null>(null);
  const [toast, setToast] = useState("");
  const entryParamRef = useRef(Boolean(search.entry));

  useEffect(() => {
    const entry = Boolean(search.entry);
    if (entry && !entryParamRef.current) {
      setEditingTrade(null);
      setSheetOpen(true);
    }
    entryParamRef.current = entry;
  }, [search.entry]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const selectedNoon = new Date(year, month, day, 12, 0);
  const defaultNewTradeTime = selectedNoon.getTime() > Date.now() ? now : selectedNoon;
  const dateInputDefault = localDateTimeInput(defaultNewTradeTime);

  function openNew() {
    setEditingTrade(null);
    setSheetOpen(true);
  }

  function openEdit(trade: TradeEntry) {
    setEditingTrade(trade);
    setSheetOpen(true);
  }

  function handleSheetOpenChange(next: boolean) {
    if (next) {
      setSheetOpen(true);
      return;
    }
    setSheetOpen(false);
    setEditingTrade(null);
    if (search.entry) {
      navigate({
        to: "/journal",
        search: { ...search, entry: undefined },
        replace: true,
        resetScroll: false,
      });
    }
  }

  function handleSaved(result: JournalSavedResult) {
    if (result.syncPending) {
      setToast(
        t(
          "Saved on this device. Account sync will retry when you return.",
          "ဤ device တွင် သိမ်းပြီးပါပြီ။ အကောင့်သို့ sync လုပ်ခြင်း စောင့်ဆိုင်းနေပြီး ပြန်လာချိန်တွင် ထပ်စမ်းပါမည်။",
        ),
      );
    } else if (result.mode === "edit") {
      setToast(t("Trade updated.", "Trade ကို အပ်ဒိတ်လုပ်ပြီးပါပြီ။"));
    } else if (user) {
      setToast(t("Trade saved to your account.", "Trade ကို သင့်အကောင့်တွင် သိမ်းပြီးပါပြီ။"));
    } else {
      setToast(t("Trade saved on this device.", "Trade ကို ဤ device တွင် သိမ်းပြီးပါပြီ။"));
    }
  }

  async function handleDelete(trade: TradeEntry) {
    if (editingTrade?.id === trade.id) {
      setSheetOpen(false);
      setEditingTrade(null);
    }
    if (!user) {
      deleteTradeLocal(trade.id, true);
      return;
    }
    deleteTradeLocal(trade.id, false);
    queryClient.setQueryData<TradeEntry[]>(["journal-trades", user.id], (current) =>
      (current ?? []).filter((item) => item.id !== trade.id),
    );
    const removed = await deleteTradeFromAccount(trade.id, user.id);
    if (removed) {
      clearPendingDelete(trade.id, user.id);
      void removeJournalImages([trade.beforeImagePath, trade.afterImagePath]);
    } else {
      markPendingDelete(trade.id, user.id);
      setToast(
        t(
          "Deleted on this device. Account sync will retry when you return.",
          "ဤ device တွင် ဖျက်ပြီးပါပြီ။ အကောင့်သို့ sync လုပ်ခြင်း စောင့်ဆိုင်းနေပြီး ပြန်လာချိန်တွင် ထပ်စမ်းပါမည်။",
        ),
      );
    }
    void queryClient.invalidateQueries({ queryKey: ["journal-trades", user.id] });
  }

  const monthSearch = (target: Date) => ({
    ...search,
    entry: undefined,
    month: target.getMonth(),
    year: target.getFullYear(),
  });
  const previousMonth = new Date(year, month - 1, 1);
  const nextMonth = new Date(year, month + 1, 1);
  const total = selectedTrades.reduce((sum, trade) => sum + trade.pnlUsd, 0);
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
      <div className="journal-scope">
        <PageHeading
          eyebrow={t("YOUR PROCESS. YOUR PROGRESS.", "သင့်လုပ်ငန်းစဉ်။ သင့်တိုးတက်မှု။")}
          title={t("Trading journal", "Trade ဂျာနယ်")}
          description={t(
            "Track trades, reflect on decisions, and build a record you can trust.",
            "Trade များကို မှတ်တမ်းတင်ပြီး ဆုံးဖြတ်ချက်များကို ပြန်လည်သုံးသပ်ကာ ယုံကြည်ရသော မှတ်တမ်း တည်ဆောက်ပါ။",
          )}
          action={
            <button type="button" className="primary-button" onClick={openNew}>
              <Plus size={16} /> {t("New entry", "မှတ်တမ်းအသစ်")}
            </button>
          }
        />
        <div className="overview-strip" aria-busy={tradesLoading || undefined}>
          <div className="section-label">
            <BookOpen size={19} className="text-primary" />{" "}
            {t("Logged trade outcomes", "မှတ်တမ်းတင်ထားသော Trade ရလဒ်များ")}
          </div>
          {tradesLoading ? <ResultPillsSkeleton /> : <ResultPills trades={trades} />}
        </div>
        {tradesLoading ? (
          <JournalStatsSkeleton />
        ) : (
          trades.length > 0 && <JournalStats trades={trades} />
        )}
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
                      search={{ ...search, entry: undefined, month, year, day: currentDay }}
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
                {tradesLoading ? (
                  <Skeleton className="h-3 w-60 max-w-full" />
                ) : (
                  <>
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
                    <span className={`journal-pnl pnl-${pnlTone(total)}`}>
                      {formatSignedUsd(total)}
                    </span>{" "}
                    {t("net P&L", "အသားတင် P&L")}
                  </>
                )}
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
              <JournalTradeList
                trades={selectedTrades}
                loading={tradesLoading}
                onEdit={openEdit}
                onDelete={handleDelete}
                onAdd={openNew}
              />
            </section>
          </div>
          <aside className="right-column">
            {trades.length > 0 && <JournalBreakdown trades={trades} />}
            <section className="glass journal-account-note">
              <div className="section-label">
                <ShieldCheck size={15} className="text-muted-foreground" />{" "}
                {user
                  ? t("Synced to your private account", "သင့်ကိုယ်ပိုင်အကောင့်သို့ sync လုပ်ထားသည်")
                  : t("Saved on this device", "ဤ device တွင် သိမ်းထားသည်")}
              </div>
              <p className="caption">
                {user
                  ? t(
                      "Entries sync to your account and import existing device trades once. Chart images stay in private storage only you can open.",
                      "မှတ်တမ်းများကို သင့်အကောင့်သို့ sync လုပ်ပြီး ဤ device ရှိ မှတ်တမ်းများကို တစ်ကြိမ် ထည့်သွင်းသည်။ Chart ပုံများကို သင်တစ်ဦးတည်းသာ ဖွင့်နိုင်သော ကိုယ်ပိုင် storage တွင် သိမ်းထားသည်။",
                    )
                  : t(
                      "Sign in to back up this journal privately, sync across devices, and store chart images in your account.",
                      "ဤဂျာနယ်ကို ကိုယ်ပိုင်အနေဖြင့် backup လုပ်ရန်၊ device များကြား sync လုပ်ရန်နှင့် chart ပုံများကို သင့်အကောင့်တွင် သိမ်းရန် Sign in လုပ်ပါ။",
                    )}
              </p>
            </section>
          </aside>
        </div>
        {toast && (
          <div className="journal-toast" role="status" aria-live="polite">
            <SuccessCheck size={16} />
            <span>{toast}</span>
          </div>
        )}
        <JournalEntrySheet
          open={sheetOpen}
          onOpenChange={handleSheetOpenChange}
          trade={editingTrade}
          defaultTradedAt={dateInputDefault}
          onSaved={handleSaved}
        />
      </div>
    </VaultShell>
  );
}
