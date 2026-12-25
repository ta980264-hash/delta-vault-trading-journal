import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { useVaultAccount } from "@/components/subscriptions";
import { SuccessCheck } from "@/components/success-check";
import { hapticError, hapticSuccess } from "@/lib/haptics";
import { useLanguage, useRecordLabel } from "@/lib/i18n";
import { mistakeTagLabel } from "@/lib/journal-labels";
import {
  blobToDataUrl,
  compressJournalImage,
  isLocalImageDataUrl,
  isStorageImagePath,
  removeJournalImages,
  uploadJournalImage,
  useJournalImageUrl,
  type TradeImageKind,
} from "@/lib/journal-images";
import {
  clearPendingSave,
  INSTRUMENTS,
  markPendingSave,
  MISTAKE_TAGS,
  parseRiskReward,
  SESSIONS,
  saveTradeLocal,
  saveTradeToAccount,
  suggestSession,
  type MistakeTag,
  type TradeEntry,
} from "@/lib/trades";

const setupRatings = [
  "A+ — Followed my plan",
  "A — Strong setup",
  "B — Room to improve",
  "C — Outside my plan",
];
const emotions = ["Calm", "Focused", "Confident", "Hesitant", "FOMO", "Frustrated"];
const setupTypePresets = [
  "Breakout",
  "Pullback",
  "Trend continuation",
  "Reversal",
  "Range",
  "News",
];

export type JournalSavedResult = {
  mode: "create" | "edit";
  trade: TradeEntry;
  syncPending: boolean;
};

type JournalEntrySheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trade: TradeEntry | null;
  defaultTradedAt: string;
  onSaved: (result: JournalSavedResult) => void;
};

type ImageSlotState = {
  existing: string | null;
  blob: Blob | null;
  preview: string | null;
  label: string;
  error: string;
  compressing: boolean;
};

function emptySlot(existing: string | null): ImageSlotState {
  return { existing, blob: null, preview: null, label: "", error: "", compressing: false };
}

function localDateTimeInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function sortTradesDesc(trades: TradeEntry[]): TradeEntry[] {
  return [...trades].sort((a, b) => Date.parse(b.tradedAt) - Date.parse(a.tradedAt));
}

export function JournalEntrySheet({
  open,
  onOpenChange,
  trade,
  defaultTradedAt,
  onSaved,
}: JournalEntrySheetProps) {
  const [mounted, setMounted] = useState(open);
  const [session, setSession] = useState(0);
  const wasOpen = useRef(open);
  const lastTrade = useRef<TradeEntry | null>(trade);
  if (open) lastTrade.current = trade;

  useEffect(() => {
    if (open && !wasOpen.current) setSession((count) => count + 1);
    wasOpen.current = open;
  }, [open]);

  // Keep the sheet mounted briefly after closing so the slide-down exit can play.
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setMounted(false), reduceMotion ? 0 : 220);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);

  const sheetTrade = open ? trade : lastTrade.current;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        {mounted && <Dialog.Overlay forceMount className="journal-sheet-overlay" />}
        {mounted && (
          <SheetInner
            key={`${sheetTrade?.id ?? "new"}-${session}`}
            trade={sheetTrade}
            defaultTradedAt={defaultTradedAt}
            onOpenChange={onOpenChange}
            onSaved={onSaved}
          />
        )}
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type SheetInnerProps = {
  trade: TradeEntry | null;
  defaultTradedAt: string;
  onOpenChange: (open: boolean) => void;
  onSaved: (result: JournalSavedResult) => void;
};

function SheetInner({ trade, defaultTradedAt, onOpenChange, onSaved }: SheetInnerProps) {
  const { t } = useLanguage();
  const recordLabel = useRecordLabel();
  const { user } = useVaultAccount();
  const queryClient = useQueryClient();
  const isEditing = Boolean(trade);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [formError, setFormError] = useState("");
  const [mistakeTags, setMistakeTags] = useState<MistakeTag[]>(trade?.mistakeTags ?? []);
  const [followedPlan, setFollowedPlan] = useState<"" | "yes" | "no">(
    trade?.followedPlan === true ? "yes" : trade?.followedPlan === false ? "no" : "",
  );
  const [beforeImage, setBeforeImage] = useState<ImageSlotState>(() =>
    emptySlot(trade?.beforeImagePath ?? null),
  );
  const [afterImage, setAfterImage] = useState<ImageSlotState>(() =>
    emptySlot(trade?.afterImagePath ?? null),
  );
  const previewUrls = useRef<Set<string>>(new Set());
  const closeTimer = useRef<number | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    pointerId: number;
    startY: number;
    delta: number;
    dragging: boolean;
  } | null>(null);

  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);

  useEffect(() => {
    if (formError) hapticError();
  }, [formError]);

  useEffect(() => {
    if (success) hapticSuccess();
  }, [success]);

  const busy = saving || success;
  const compressing = beforeImage.compressing || afterImage.compressing;

  function clearDrag() {
    drag.current = null;
    const node = sheetRef.current;
    if (!node) return;
    node.classList.remove("is-dragging");
    node.style.removeProperty("--sheet-drag");
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (busy || drag.current) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target?.closest(".journal-sheet-head, .journal-sheet-grabber")) return;
    if (target.closest("button, a, input, select, textarea")) return;
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      delta: 0,
      dragging: false,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is unavailable for synthetic or already-released pointers.
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const delta = Math.max(0, event.clientY - state.startY);
    if (!state.dragging && delta < 6) return;
    state.dragging = true;
    state.delta = delta;
    const node = sheetRef.current;
    if (!node) return;
    node.classList.add("is-dragging");
    node.style.setProperty("--sheet-drag", `${delta}px`);
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    if (state.delta > 96) {
      drag.current = null;
      sheetRef.current?.classList.remove("is-dragging");
      onOpenChange(false);
      return;
    }
    clearDrag();
  }
  const suggestedSession = trade?.session || suggestSession(new Date(`${defaultTradedAt}:00`));
  const tradedAtDefault = trade ? localDateTimeInput(new Date(trade.tradedAt)) : defaultTradedAt;

  function toggleMistakeTag(tag: MistakeTag) {
    setMistakeTags((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag],
    );
  }

  function handleImageFile(kind: TradeImageKind, file: File) {
    const setSlot = kind === "before" ? setBeforeImage : setAfterImage;
    setSlot((previous) => ({ ...previous, compressing: true, error: "" }));
    void compressJournalImage(file)
      .then((compressed) => {
        const preview = URL.createObjectURL(compressed.blob);
        previewUrls.current.add(preview);
        setSlot((previous) => {
          if (previous.preview) URL.revokeObjectURL(previous.preview);
          return {
            ...previous,
            blob: compressed.blob,
            preview,
            label: `${compressed.width}×${compressed.height} · ${formatBytes(compressed.bytes)}`,
            error: "",
            compressing: false,
          };
        });
      })
      .catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : "";
        const message =
          reason === "too-large"
            ? t(
                "That image is larger than 12 MB. Choose a smaller screenshot.",
                "ပုံသည် 12 MB ထက်ကြီးနေသည်။ ပိုသေးသော screenshot ကို ရွေးပါ။",
              )
            : reason === "unsupported-type"
              ? t("Choose a JPG, PNG or WebP image.", "JPG, PNG သို့မဟုတ် WebP ပုံကို ရွေးပါ။")
              : t(
                  "Could not read that image. Try another screenshot.",
                  "ထိုပုံကို ဖတ်၍မရပါ။ အခြား screenshot ကို စမ်းပါ။",
                );
        setSlot((previous) => ({ ...previous, compressing: false, error: message }));
      });
  }

  function removeImage(kind: TradeImageKind) {
    const setSlot = kind === "before" ? setBeforeImage : setAfterImage;
    setSlot((previous) => {
      if (previous.preview) URL.revokeObjectURL(previous.preview);
      return emptySlot(null);
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || compressing) return;
    setFormError("");
    const formData = new FormData(event.currentTarget);
    const pnlRaw = String(formData.get("pnlUsd") ?? "").trim();
    const pnlUsd = Number(pnlRaw);
    const riskPercent = Number(formData.get("riskPercent"));
    const outcome = String(formData.get("outcome")) as TradeEntry["outcome"];
    const instrument = String(formData.get("instrument"));
    const direction = String(formData.get("direction")) as TradeEntry["direction"];
    const emotion = String(formData.get("emotion"));
    const setupRating = String(formData.get("setupRating"));
    const tradedAtRaw = String(formData.get("tradedAt"));
    const tradedAt = new Date(tradedAtRaw);
    const riskRewardRaw = String(formData.get("riskReward") ?? "").trim();
    const riskReward = riskRewardRaw ? parseRiskReward(riskRewardRaw) : null;
    const rRaw = String(formData.get("rMultiple") ?? "").trim();
    const rMultiple = rRaw ? Number(rRaw) : null;
    const sessionRaw = String(formData.get("session") ?? "");
    const session = (SESSIONS as readonly string[]).includes(sessionRaw) ? sessionRaw : "";

    if (
      pnlRaw === "" ||
      !Number.isFinite(pnlUsd) ||
      Math.abs(pnlUsd) > 1_000_000_000 ||
      !Number.isFinite(riskPercent) ||
      riskPercent <= 0 ||
      riskPercent > 100 ||
      Number.isNaN(tradedAt.getTime()) ||
      !(INSTRUMENTS as readonly string[]).includes(instrument) ||
      (direction !== "Buy" && direction !== "Sell") ||
      !["Win", "Loss", "Break-even"].includes(outcome) ||
      !emotions.includes(emotion) ||
      !setupRatings.includes(setupRating)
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
    if (riskRewardRaw && riskReward === null) {
      setFormError(
        t(
          "Enter risk : reward like 1 : 2 or 2.5.",
          "Risk : reward ကို 1 : 2 သို့မဟုတ် 2.5 ပုံစံဖြင့် ထည့်ပါ။",
        ),
      );
      return;
    }
    if (rMultiple !== null && (!Number.isFinite(rMultiple) || Math.abs(rMultiple) > 100)) {
      setFormError(
        t(
          "Enter R multiple as a number between -100 and 100.",
          "R multiple ကို -100 နှင့် 100 ကြား ဂဏန်းအဖြစ် ထည့်ပါ။",
        ),
      );
      return;
    }

    const id = trade?.id ?? crypto.randomUUID();
    setSaving(true);

    let beforePath: string | null = beforeImage.existing;
    let afterPath: string | null = afterImage.existing;
    const uploadedPaths: string[] = [];

    if (user) {
      try {
        if (beforeImage.blob) {
          beforePath = await uploadJournalImage(user.id, id, "before", beforeImage.blob);
          uploadedPaths.push(beforePath);
        }
        if (afterImage.blob) {
          afterPath = await uploadJournalImage(user.id, id, "after", afterImage.blob);
          uploadedPaths.push(afterPath);
        }
      } catch {
        await removeJournalImages(uploadedPaths);
        setSaving(false);
        setFormError(
          t(
            "Could not upload the chart image. Check your connection and try again.",
            "Chart ပုံကို upload မလုပ်နိုင်ပါ။ ချိတ်ဆက်မှုကို စစ်ပြီး ထပ်စမ်းပါ။",
          ),
        );
        return;
      }
    } else {
      try {
        if (beforeImage.blob) {
          const dataUrl = await blobToDataUrl(beforeImage.blob);
          if (!isLocalImageDataUrl(dataUrl)) throw new Error("too-large");
          beforePath = dataUrl;
        }
        if (afterImage.blob) {
          const dataUrl = await blobToDataUrl(afterImage.blob);
          if (!isLocalImageDataUrl(dataUrl)) throw new Error("too-large");
          afterPath = dataUrl;
        }
      } catch {
        setSaving(false);
        setFormError(
          t(
            "This device cannot store that chart image. Try a smaller image or sign in to save charts privately.",
            "ဤ device တွင် ထို chart ပုံကို မသိမ်းနိုင်ပါ။ ပိုသေးသောပုံ စမ်းပါ သို့မဟုတ် chart များကို ကိုယ်ပိုင်သိမ်းရန် sign in လုပ်ပါ။",
          ),
        );
        return;
      }
    }

    const entry: TradeEntry = {
      id,
      instrument,
      direction,
      outcome,
      pnlUsd,
      riskPercent,
      riskReward,
      emotion,
      setupRating,
      reflection: String(formData.get("reflection") ?? "")
        .trim()
        .slice(0, 2000),
      tradedAt: tradedAt.toISOString(),
      session,
      setupType: String(formData.get("setupType") ?? "")
        .trim()
        .slice(0, 60),
      followedPlan: followedPlan === "yes" ? true : followedPlan === "no" ? false : null,
      mistakeTags,
      rMultiple,
      beforeImagePath: beforePath,
      afterImagePath: afterPath,
    };

    const localSaved = saveTradeLocal(entry, user?.id, !user);
    if (!user && !localSaved) {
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
    if (user) {
      markPendingSave(entry.id, user.id);
      queryClient.setQueryData<TradeEntry[]>(["journal-trades", user.id], (current) =>
        sortTradesDesc([entry, ...(current ?? []).filter((item) => item.id !== entry.id)]),
      );
      try {
        synced = await saveTradeToAccount(entry, user.id);
      } catch {
        synced = false;
      }
      if (synced) {
        clearPendingSave(entry.id, user.id);
        const replacedImages = [
          trade?.beforeImagePath && trade.beforeImagePath !== beforePath
            ? trade.beforeImagePath
            : null,
          trade?.afterImagePath && trade.afterImagePath !== afterPath ? trade.afterImagePath : null,
        ].filter((path): path is string => isStorageImagePath(path));
        if (replacedImages.length) void removeJournalImages(replacedImages);
        void queryClient.invalidateQueries({ queryKey: ["journal-trades", user.id] });
      } else if (!localSaved) {
        await removeJournalImages(uploadedPaths);
        setSaving(false);
        setFormError(
          t(
            "This browser could not save the trade. Check available storage and try again.",
            "ဤ browser တွင် Trade ကို မသိမ်းနိုင်ပါ။ Storage နေရာလွတ်ကို စစ်ပြီး ထပ်စမ်းပါ။",
          ),
        );
        return;
      }
    }

    setSaving(false);
    setSuccess(true);
    onSaved({
      mode: isEditing ? "edit" : "create",
      trade: entry,
      syncPending: Boolean(user && !synced),
    });
    closeTimer.current = window.setTimeout(() => onOpenChange(false), 820);
  }

  return (
    <Dialog.Content
      ref={sheetRef}
      forceMount
      className="journal-sheet journal-scope"
      aria-describedby={undefined}
      data-success={success ? "true" : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onEscapeKeyDown={(event) => {
        if (busy) event.preventDefault();
      }}
      onInteractOutside={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      <div className="journal-sheet-grabber" aria-hidden="true" />
      <div className="journal-sheet-head">
        <div>
          <Dialog.Title className="journal-sheet-title">
            {isEditing
              ? t("Edit trade entry", "Trade မှတ်တမ်း တည်းဖြတ်ရန်")
              : t("New trade entry", "Trade မှတ်တမ်းအသစ်")}
          </Dialog.Title>
          <p className="journal-sheet-subtitle">
            {isEditing
              ? t(
                  "Update the details. Changes show immediately.",
                  "အသေးစိတ်ကို အပ်ဒိတ်လုပ်ပါ။ ပြောင်းလဲမှုများ ချက်ချင်းပေါ်ပါမည်။",
                )
              : t("Log the trade while it is fresh.", "Trade ကို မမေ့မီ မှတ်တမ်းတင်ပါ။")}
          </p>
        </div>
        <Dialog.Close asChild>
          <button
            type="button"
            className="journal-sheet-close"
            disabled={busy}
            aria-label={t("Close entry form", "မှတ်တမ်းဖောင် ပိတ်ရန်")}
          >
            <X size={18} />
          </button>
        </Dialog.Close>
      </div>
      <form className="journal-form" onSubmit={handleSubmit} noValidate>
        <div className="journal-sheet-body">
          {formError && (
            <p className="status-note form-error journal-form-error" role="alert">
              {formError}
            </p>
          )}
          <fieldset className="journal-form-section" disabled={busy}>
            <legend>{t("Trade", "Trade")}</legend>
            <div className="journal-form-grid">
              <label>
                {t("Instrument", "Instrument")}
                <select name="instrument" defaultValue={trade?.instrument ?? "XAUUSD"}>
                  {INSTRUMENTS.map((instrument) => (
                    <option key={instrument} value={instrument}>
                      {instrument}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Direction", "Direction")}
                <select name="direction" defaultValue={trade?.direction ?? "Buy"}>
                  <option value="Buy">Buy</option>
                  <option value="Sell">Sell</option>
                </select>
              </label>
              <label>
                {t("Outcome", "ရလဒ်")}
                <select name="outcome" defaultValue={trade?.outcome ?? ""} required>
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
                  inputMode="decimal"
                  placeholder={t("e.g. 240.00", "ဥပမာ 240.00")}
                  defaultValue={trade ? String(trade.pnlUsd) : ""}
                  required
                />
              </label>
              <label className="span-mobile-2">
                {t("Trade date and time", "Trade ရက်စွဲနှင့် အချိန်")}
                <input
                  name="tradedAt"
                  type="datetime-local"
                  defaultValue={tradedAtDefault}
                  required
                />
              </label>
              <label>
                {t("Session", "Session")}
                <select name="session" defaultValue={suggestedSession}>
                  <option value="">{t("Not set", "မသတ်မှတ်ထား")}</option>
                  {SESSIONS.map((session) => (
                    <option key={session} value={session}>
                      {session}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>

          <fieldset className="journal-form-section" disabled={busy}>
            <legend>{t("Risk & execution", "Risk နှင့် လုပ်ဆောင်မှု")}</legend>
            <div className="journal-form-grid">
              <label>
                {t("Risk per trade (%)", "Trade တစ်ခုလျှင် Risk (%)")}
                <input
                  name="riskPercent"
                  type="number"
                  min="0.01"
                  max="100"
                  step="0.01"
                  inputMode="decimal"
                  defaultValue={trade ? String(trade.riskPercent) : "1"}
                  required
                />
              </label>
              <label>
                {t("Risk : Reward", "Risk : Reward")}
                <input
                  name="riskReward"
                  placeholder={t("e.g. 1 : 3", "ဥပမာ 1 : 3")}
                  defaultValue={trade?.riskReward != null ? `1 : ${trade.riskReward}` : ""}
                />
              </label>
              <label>
                <span className="journal-field-label">
                  {t("R multiple", "R multiple")}{" "}
                  <small className="journal-field-hint">{t("optional", "မဖြစ်မနေမဟုတ်")}</small>
                </span>
                <input
                  name="rMultiple"
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  placeholder={t("e.g. 2.0 or -1", "ဥပမာ 2.0 သို့မဟုတ် -1")}
                  defaultValue={trade?.rMultiple != null ? String(trade.rMultiple) : ""}
                />
              </label>
              <label>
                <span className="journal-field-label">
                  {t("Setup type", "Setup အမျိုးအစား")}{" "}
                  <small className="journal-field-hint">{t("optional", "မဖြစ်မနေမဟုတ်")}</small>
                </span>
                <input
                  name="setupType"
                  list="journal-setup-types"
                  maxLength={60}
                  placeholder={t("e.g. Breakout", "ဥပမာ Breakout")}
                  defaultValue={trade?.setupType ?? ""}
                />
                <datalist id="journal-setup-types">
                  {setupTypePresets.map((preset) => (
                    <option key={preset} value={preset} />
                  ))}
                </datalist>
              </label>
              <div className="span-2">
                <span className="journal-field-label" id="journal-followed-plan-label">
                  {t("Followed the plan?", "Plan ကို လိုက်နာခဲ့သလား?")}
                </span>
                <div
                  className="journal-choice-row"
                  role="radiogroup"
                  aria-labelledby="journal-followed-plan-label"
                >
                  <label className="journal-choice journal-choice-yes">
                    <input
                      type="radio"
                      name="followedPlanChoice"
                      value="yes"
                      checked={followedPlan === "yes"}
                      onChange={() => setFollowedPlan("yes")}
                    />
                    <span>{t("Yes", "ဟုတ်")}</span>
                  </label>
                  <label className="journal-choice journal-choice-no">
                    <input
                      type="radio"
                      name="followedPlanChoice"
                      value="no"
                      checked={followedPlan === "no"}
                      onChange={() => setFollowedPlan("no")}
                    />
                    <span>{t("No", "မဟုတ်")}</span>
                  </label>
                </div>
              </div>
            </div>
          </fieldset>

          <fieldset className="journal-form-section" disabled={busy}>
            <legend>{t("Review", "ပြန်လည်သုံးသပ်ချက်")}</legend>
            <div className="journal-form-grid">
              <div className="span-2">
                <span className="journal-field-label" id="journal-mistake-tags-label">
                  {t("Mistake tags", "အမှားအမှတ်အသားများ")}
                </span>
                <div
                  className="journal-tag-row"
                  role="group"
                  aria-labelledby="journal-mistake-tags-label"
                >
                  {MISTAKE_TAGS.map((tag) => {
                    const active = mistakeTags.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        className="journal-tag-toggle"
                        aria-pressed={active}
                        onClick={() => toggleMistakeTag(tag.id)}
                      >
                        {mistakeTagLabel(tag.id, t)}
                      </button>
                    );
                  })}
                </div>
              </div>
              <label>
                {t("Emotion", "စိတ်အခြေအနေ")}
                <select name="emotion" defaultValue={trade?.emotion ?? ""}>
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
                <select name="setupRating" defaultValue={trade?.setupRating ?? ""}>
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
              <label className="span-2">
                {t("Trading reflection", "Trade ပြန်လည်သုံးသပ်ချက်")}
                <textarea
                  name="reflection"
                  rows={3}
                  maxLength={2000}
                  placeholder={t("What did you notice?", "ဘာကို သတိထားမိခဲ့သလဲ?")}
                  defaultValue={trade?.reflection ?? ""}
                />
              </label>
            </div>
          </fieldset>

          <fieldset className="journal-form-section" disabled={busy}>
            <legend>{t("Charts", "Chart ပုံများ")}</legend>
            <div className="journal-image-grid">
              <ImageField
                kind="before"
                title={t("Before", "မဝင်မီ")}
                slot={beforeImage}
                disabled={busy}
                onFile={handleImageFile}
                onRemove={removeImage}
              />
              <ImageField
                kind="after"
                title={t("After", "ထွက်ပြီးနောက်")}
                slot={afterImage}
                disabled={busy}
                onFile={handleImageFile}
                onRemove={removeImage}
              />
            </div>
            <p className="journal-upload-note">
              {user
                ? t(
                    "Images are compressed to 1280px JPEG and stored in your private account storage.",
                    "ပုံများကို 1280px JPEG သို့ ချုံ့ပြီး သင့်ကိုယ်ပိုင် account storage တွင် သိမ်းထားသည်။",
                  )
                : t(
                    "Images are compressed and kept on this device only. Sign in to store charts privately in your account.",
                    "ပုံများကို ချုံ့ပြီး ဤ device တွင်သာ သိမ်းထားသည်။ Chart များကို ကိုယ်ပိုင်အကောင့်တွင် သိမ်းရန် sign in လုပ်ပါ။",
                  )}
            </p>
          </fieldset>
        </div>
        <div className="journal-sheet-foot">
          <button
            type="button"
            className="journal-secondary-button"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            {t("Cancel", "ပယ်ဖျက်")}
          </button>
          <button
            type="submit"
            className={`primary-button ${success ? "is-success" : ""}`.trim()}
            disabled={busy || compressing}
          >
            {success ? (
              <>
                <SuccessCheck size={17} /> {t("Saved", "သိမ်းပြီးပါပြီ")}
              </>
            ) : saving ? (
              <>
                <Loader2 size={16} className="journal-spin" /> {t("Saving…", "သိမ်းနေသည်…")}
              </>
            ) : isEditing ? (
              t("Update trade", "Trade အပ်ဒိတ်လုပ်ရန်")
            ) : (
              t("Save trade", "Trade သိမ်းရန်")
            )}
          </button>
        </div>
      </form>
      {success && (
        <div className="journal-sheet-success" role="status" aria-live="polite">
          <SuccessCheck size={46} />
          <span>
            {isEditing
              ? t("Changes saved", "အပြောင်းအလဲ သိမ်းပြီးပါပြီ")
              : t("Trade saved", "Trade သိမ်းပြီးပါပြီ")}
          </span>
        </div>
      )}
    </Dialog.Content>
  );
}

type ImageFieldProps = {
  kind: TradeImageKind;
  title: string;
  slot: ImageSlotState;
  disabled: boolean;
  onFile: (kind: TradeImageKind, file: File) => void;
  onRemove: (kind: TradeImageKind) => void;
};

function ImageField({ kind, title, slot, disabled, onFile, onRemove }: ImageFieldProps) {
  const { t } = useLanguage();
  const { url: existingUrl } = useJournalImageUrl(slot.existing);
  const inputRef = useRef<HTMLInputElement>(null);
  const imageUrl = slot.preview ?? existingUrl;
  const fieldBusy = slot.compressing;
  const labelLower = title.toLowerCase();

  return (
    <div className="journal-upload">
      <div className="journal-upload-head">
        <span>{title}</span>
        {(imageUrl || fieldBusy) && (
          <button
            type="button"
            className="journal-upload-remove"
            onClick={() => onRemove(kind)}
            disabled={disabled || fieldBusy}
            aria-label={t(`Remove ${labelLower} chart`, `${title} chart ကို ဖယ်ရှားရန်`)}
          >
            <X size={12} /> {t("Remove", "ဖယ်ရှား")}
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(kind, file);
        }}
      />
      {imageUrl ? (
        <button
          type="button"
          className="journal-upload-preview-button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || fieldBusy}
          aria-label={t(`Replace ${labelLower} chart`, `${title} chart ကို အစားထိုးရန်`)}
        >
          <img src={imageUrl} alt="" className="journal-upload-preview" />
          <span className="journal-upload-change">
            <ImagePlus size={13} /> {t("Replace", "အစားထိုး")}
          </span>
        </button>
      ) : (
        <button
          type="button"
          className="journal-upload-drop"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || fieldBusy}
        >
          {fieldBusy ? <Loader2 size={18} className="journal-spin" /> : <ImagePlus size={18} />}
          <strong>
            {fieldBusy
              ? t("Compressing…", "ချုံ့နေသည်…")
              : t("Add chart screenshot", "Chart screenshot ထည့်ရန်")}
          </strong>
          <small>JPG, PNG, WebP</small>
        </button>
      )}
      {slot.label && <small className="journal-upload-meta">{slot.label}</small>}
      {slot.error && (
        <small className="journal-upload-error" role="alert">
          {slot.error}
        </small>
      )}
    </div>
  );
}
