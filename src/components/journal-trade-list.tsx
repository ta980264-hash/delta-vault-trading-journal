import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Loader2,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { TradeMentor } from "@/components/trade-mentor";
import { Skeleton } from "@/components/skeleton";
import { useLanguage, useRecordLabel } from "@/lib/i18n";
import { useJournalImageUrl } from "@/lib/journal-images";
import { mistakeTagLabel } from "@/lib/journal-labels";
import { formatRMultiple, formatSignedUsd, pnlTone } from "@/lib/journal-stats";
import type { TradeEntry } from "@/lib/trades";

type JournalTradeListProps = {
  trades: TradeEntry[];
  loading?: boolean;
  onEdit: (trade: TradeEntry) => void;
  onDelete: (trade: TradeEntry) => Promise<void>;
  onAdd: () => void;
};

type PreviewImage = { url: string; title: string; alt: string };

function pnlClass(value: number): string {
  const tone = pnlTone(value);
  if (tone === "profit") return "journal-pnl pnl-profit";
  if (tone === "loss") return "journal-pnl pnl-loss";
  return "journal-pnl pnl-flat";
}

export function JournalTradeList({
  trades,
  loading = false,
  onEdit,
  onDelete,
  onAdd,
}: JournalTradeListProps) {
  const { t } = useLanguage();
  const [preview, setPreview] = useState<PreviewImage | null>(null);

  if (loading) {
    return (
      <div
        className="journal-trade-list"
        aria-busy="true"
        aria-label={t("Loading trades", "Trade များ ရယူနေသည်")}
      >
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="journal-trade-card journal-trade-card-skeleton">
            <div className="journal-trade-head">
              <div className="journal-trade-id">
                <Skeleton className="h-9 w-9 rounded-xl" />
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-2.5 w-28" />
                </div>
              </div>
              <div className="journal-trade-result">
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-2.5 w-14" />
              </div>
            </div>
            <div className="journal-chip-row">
              <Skeleton className="h-6 w-16 rounded-full" />
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-6 w-14 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (!trades.length) {
    return (
      <div className="journal-empty">
        <BookOpen size={18} aria-hidden="true" />
        <strong>{t("No trades logged for this day", "ဤနေ့အတွက် Trade မှတ်တမ်း မရှိသေးပါ")}</strong>
        <p>
          {t(
            "Capture the setup, risk, and what you noticed while the trade is fresh.",
            "Trade မမေ့မီ setup, risk နှင့် သတိထားမိသည်များကို မှတ်တမ်းတင်ပါ။",
          )}
        </p>
        <button type="button" className="journal-secondary-button" onClick={onAdd}>
          <Plus size={14} /> {t("Log a trade", "Trade မှတ်တမ်းတင်ရန်")}
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="journal-trade-list">
        {trades.map((trade) => (
          <TradeCard
            key={trade.id}
            trade={trade}
            onEdit={onEdit}
            onDelete={onDelete}
            onPreview={setPreview}
          />
        ))}
      </div>
      <Dialog.Root
        open={Boolean(preview)}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="journal-sheet-overlay journal-lightbox-overlay" />
          <Dialog.Content className="journal-lightbox journal-scope" aria-describedby={undefined}>
            {preview && (
              <>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="journal-lightbox-close"
                    aria-label={t("Close chart image", "Chart ပုံ ပိတ်ရန်")}
                  >
                    <X size={18} />
                  </button>
                </Dialog.Close>
                <img src={preview.url} alt={preview.alt} className="journal-lightbox-image" />
                <Dialog.Title className="journal-lightbox-caption">{preview.title}</Dialog.Title>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

type TradeCardProps = {
  trade: TradeEntry;
  onEdit: (trade: TradeEntry) => void;
  onDelete: (trade: TradeEntry) => Promise<void>;
  onPreview: (image: PreviewImage) => void;
};

function TradeCard({ trade, onEdit, onDelete, onPreview }: TradeCardProps) {
  const { t } = useLanguage();
  const recordLabel = useRecordLabel();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const tradeTime = new Date(trade.tradedAt).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const hasImages = Boolean(trade.beforeImagePath || trade.afterImagePath);
  const isBuy = trade.direction === "Buy";

  async function confirmDelete() {
    setDeleting(true);
    setDeleteError("");
    try {
      await onDelete(trade);
      setConfirming(false);
    } catch {
      setDeleteError(
        t("Could not delete this trade. Try again.", "ဤ Trade ကို မဖျက်နိုင်ပါ။ ထပ်စမ်းပါ။"),
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <article
      className="journal-trade-card"
      aria-label={`${trade.instrument} ${trade.direction} trade`}
    >
      <header className="journal-trade-head">
        <div className="journal-trade-id">
          <span className={`journal-direction ${isBuy ? "is-buy" : "is-sell"}`} aria-hidden="true">
            {isBuy ? <ArrowUpRight size={16} /> : <ArrowDownLeft size={16} />}
          </span>
          <div>
            <strong>{trade.instrument}</strong>
            <small>
              {trade.direction} · {tradeTime}
            </small>
          </div>
        </div>
        <div className="journal-trade-result">
          <strong className={pnlClass(trade.pnlUsd)}>{formatSignedUsd(trade.pnlUsd)}</strong>
          <small>
            {recordLabel(trade.outcome)}
            {trade.rMultiple !== null ? ` · ${formatRMultiple(trade.rMultiple)}` : ""}
          </small>
        </div>
      </header>

      <div className="journal-chip-row">
        {trade.session && <span className="journal-chip">{trade.session}</span>}
        {trade.setupType && <span className="journal-chip">{trade.setupType}</span>}
        <span className="journal-chip">
          {t("Risk", "Risk")} {trade.riskPercent}%
        </span>
        {trade.riskReward !== null && (
          <span className="journal-chip">R:R 1 : {trade.riskReward}</span>
        )}
        {trade.followedPlan === true && (
          <span className="journal-chip plan-yes">
            <ShieldCheck size={12} aria-hidden="true" /> {t("Followed plan", "Plan လိုက်နာခဲ့သည်")}
          </span>
        )}
        {trade.followedPlan === false && (
          <span className="journal-chip plan-no">
            <ShieldAlert size={12} aria-hidden="true" /> {t("Broke plan", "Plan ချိုးဖောက်ခဲ့သည်")}
          </span>
        )}
      </div>

      <div className="journal-chip-row">
        <span className="journal-chip review">{recordLabel(trade.emotion)}</span>
        <span className="journal-chip review">{recordLabel(trade.setupRating)}</span>
        {trade.mistakeTags.map((tag) => (
          <span key={tag} className="journal-chip mistake">
            {mistakeTagLabel(tag, t)}
          </span>
        ))}
      </div>

      {trade.reflection && <p className="journal-trade-reflection">{trade.reflection}</p>}

      {hasImages && (
        <div className="journal-images">
          {trade.beforeImagePath && (
            <TradeImageFigure
              path={trade.beforeImagePath}
              label={t("Before", "မဝင်မီ")}
              alt={t(
                `Before chart for ${trade.instrument} trade`,
                `${trade.instrument} Trade မဝင်မီ chart`,
              )}
              onOpen={onPreview}
            />
          )}
          {trade.afterImagePath && (
            <TradeImageFigure
              path={trade.afterImagePath}
              label={t("After", "ထွက်ပြီးနောက်")}
              alt={t(
                `After chart for ${trade.instrument} trade`,
                `${trade.instrument} Trade ထွက်ပြီးနောက် chart`,
              )}
              onOpen={onPreview}
            />
          )}
        </div>
      )}

      <TradeMentor trade={trade} />

      {deleteError && (
        <p className="journal-delete-error" role="alert">
          {deleteError}
        </p>
      )}

      <footer className="journal-trade-footer">
        {confirming ? (
          <div
            className="journal-confirm"
            role="group"
            aria-label={t("Confirm delete", "ဖျက်ရန် အတည်ပြုခြင်း")}
          >
            <span>{t("Delete this trade?", "ဤ Trade ကို ဖျက်မည်လား?")}</span>
            <button
              type="button"
              className="journal-icon-btn danger"
              onClick={confirmDelete}
              disabled={deleting}
            >
              {deleting ? (
                <Loader2 size={13} className="journal-spin" aria-hidden="true" />
              ) : (
                <Trash2 size={13} aria-hidden="true" />
              )}
              {t("Delete", "ဖျက်ရန်")}
            </button>
            <button
              type="button"
              className="journal-icon-btn"
              onClick={() => setConfirming(false)}
              disabled={deleting}
            >
              {t("Cancel", "ပယ်ဖျက်")}
            </button>
          </div>
        ) : (
          <>
            <button type="button" className="journal-icon-btn" onClick={() => onEdit(trade)}>
              <Pencil size={13} aria-hidden="true" /> {t("Edit", "တည်းဖြတ်")}
            </button>
            <button
              type="button"
              className="journal-icon-btn danger"
              onClick={() => setConfirming(true)}
            >
              <Trash2 size={13} aria-hidden="true" /> {t("Delete", "ဖျက်ရန်")}
            </button>
          </>
        )}
      </footer>
    </article>
  );
}

type TradeImageFigureProps = {
  path: string;
  label: string;
  alt: string;
  onOpen: (image: PreviewImage) => void;
};

function TradeImageFigure({ path, label, alt, onOpen }: TradeImageFigureProps) {
  const { t } = useLanguage();
  const { url, loading } = useJournalImageUrl(path);

  return (
    <figure className="journal-image-figure">
      <figcaption className="journal-image-label">{label}</figcaption>
      {loading ? (
        <div className="journal-image-skeleton" aria-hidden="true" />
      ) : url ? (
        <button
          type="button"
          className="journal-image-btn"
          onClick={() => onOpen({ url, title: label, alt })}
          aria-label={t(
            `Open ${label.toLowerCase()} chart larger`,
            `${label} chart ကို ပိုကြီးစွာ ကြည့်ရန်`,
          )}
        >
          <img src={url} alt={alt} loading="lazy" />
        </button>
      ) : (
        <div className="journal-image-missing">{t("Image unavailable", "ပုံ မရနိုင်ပါ")}</div>
      )}
    </figure>
  );
}
