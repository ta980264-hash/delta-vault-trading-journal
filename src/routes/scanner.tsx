import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { z } from "zod";
import {
  ArrowUpRight,
  ChevronDown,
  Crosshair,
  ImagePlus,
  LockKeyhole,
  ScanLine,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { VaultShell, PageHeading, MarketChart } from "@/components/vault";

type GoldQuote = { price: number; updatedAt: string; stale?: boolean };

export const Route = createFileRoute("/scanner")({
  validateSearch: z.object({ timeframe: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Market Scanner — DELTA VAULT" },
      { name: "description", content: "Review a live gold chart and market quote." },
      { property: "og:title", content: "Market Scanner — DELTA VAULT" },
      { property: "og:description", content: "Live XAUUSD market view." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Scanner,
});

function Scanner() {
  const search = Route.useSearch();
  const timeframe = ["15M", "1H", "4H", "1D"].includes(search.timeframe ?? "")
    ? search.timeframe!
    : "1H";
  const input = useRef<HTMLInputElement>(null);
  const [quote, setQuote] = useState<GoldQuote | null>(null);
  const [quoteFailed, setQuoteFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/gold-price", { cache: "no-store" });
        if (!response.ok) throw new Error("Gold quote unavailable");
        const result = (await response.json()) as GoldQuote;
        if (!active) return;
        setQuote(result);
        setQuoteFailed(false);
      } catch {
        if (active) setQuoteFailed(true);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [retry]);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function chooseFile(selectedFile: File | undefined) {
    if (!selectedFile) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(selectedFile.type)) {
      setError("Choose a PNG, JPG or WebP chart image.");
      return;
    }
    if (selectedFile.size > 10 * 1024 * 1024) {
      setError("Choose an image smaller than 10 MB.");
      return;
    }
    setError("");
    setFile(selectedFile);
  }

  const formatPrice = (value: number) =>
    new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
      value,
    );

  return (
    <VaultShell>
      <PageHeading
        eyebrow="CLARITY BEFORE EXECUTION"
        title="Market scanner"
        description="Review live gold pricing and chart context before planning a trade."
        action={
          <span className="live-label">
            <i /> XAUUSD LIVE
          </span>
        }
      />
      <div className="filter-tags">
        <span className="filter-tag selected">
          <span className="gold-symbol">Au</span> XAUUSD <ChevronDown size={12} />
        </span>
        {["15M", "1H", "4H", "1D"].map((period) => (
          <Link
            key={period}
            to="/scanner"
            search={{ ...search, timeframe: period }}
            className={`filter-tag ${timeframe === period ? "selected" : ""}`}
          >
            {period}
          </Link>
        ))}
      </div>
      <div className="two-column">
        <div>
          <section className="glass scanner-market">
            <div className="row">
              <div className="section-label">
                <ScanLine size={17} className="text-primary" /> XAUUSD{" "}
                <span className="caption">{timeframe} · Gold / US Dollar</span>
              </div>
              <span className="tiny-badge">SPOT QUOTE</span>
            </div>
            <div className="market-price-row">
              <div className="price">
                {quote ? formatPrice(quote.price) : "—"}
                <small>USD / oz</small>
              </div>
              <div className="market-change">
                {quote ? (
                  <>
                    <span className="quote-status">
                      {quote.stale || quoteFailed ? "Cached quote" : "Live quote"}
                    </span>
                    <small>Updated {new Date(quote.updatedAt).toLocaleTimeString()}</small>
                  </>
                ) : (
                  <>
                    <span className="quote-status">
                      {quoteFailed ? "Quote unavailable" : "Loading quote…"}
                    </span>
                    <button
                      className="text-link"
                      type="button"
                      onClick={() => setRetry((count) => count + 1)}
                    >
                      Retry
                    </button>
                  </>
                )}
              </div>
            </div>
            <MarketChart period={timeframe} />
            <div className="market-bottom">
              <span>
                <i /> TradingView live chart
              </span>
              <a
                className="caption"
                href="https://www.gold-api.com/"
                target="_blank"
                rel="noreferrer"
              >
                Spot quote source
              </a>
            </div>
          </section>
          <section className="glass setup-card">
            <div className="section-label">
              <Crosshair size={17} className="text-primary" /> Signal status
            </div>
            <h3>No automated setup signal</h3>
            <p>
              This page displays a live chart and spot quote; it does not calculate technical
              entries, targets or risk/reward levels. Verify your own levels and review the live
              calendar before execution.
            </p>
          </section>
        </div>
        <aside className="right-column">
          <section className="glass upload-card">
            <div className="section-label">
              <ImagePlus size={17} className="text-primary" /> Private chart preview
            </div>
            <p>
              Choose a chart image to preview it in this browser. The image is not uploaded or
              analyzed.
            </p>
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label="Choose a chart image"
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                chooseFile(event.target.files?.[0])
              }
            />
            <div
              className={`upload-zone ${dragging ? "dragging" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                chooseFile(event.dataTransfer.files[0]);
              }}
            >
              {preview ? (
                <>
                  <img
                    className="upload-preview"
                    src={preview}
                    alt="Chart screenshot preview"
                    width="300"
                    height="190"
                  />
                  <strong>{file?.name}</strong>
                  <button
                    className="text-link"
                    type="button"
                    onClick={() => {
                      setFile(null);
                      if (input.current) input.current.value = "";
                    }}
                  >
                    <X size={12} /> Remove screenshot
                  </button>
                </>
              ) : (
                <>
                  <Upload size={29} />
                  <strong>Preview a chart screenshot</strong>
                  <small>Drop an image or choose a file</small>
                  <button
                    className="primary-button"
                    type="button"
                    onClick={() => input.current?.click()}
                  >
                    <ImagePlus size={15} /> Choose image
                  </button>
                  <small>PNG, JPG or WebP · Up to 10 MB</small>
                </>
              )}
            </div>
            {error && (
              <p className="text-primary caption" role="alert">
                {error}
              </p>
            )}
            <div className="upload-help">
              <LockKeyhole size={12} /> Image preview stays on this device.
            </div>
          </section>
          <section className="glass setup-card">
            <div className="section-label">
              <ShieldCheck size={16} className="text-success" /> Before you execute
            </div>
            <p>
              Confirm the setup, define risk and review relevant calendar events before placing a
              trade.
            </p>
            <Link
              to="/journal"
              search={{ entry: true }}
              className="text-link"
              style={{ marginTop: 15 }}
            >
              Log your trade <ArrowUpRight size={14} />
            </Link>
          </section>
        </aside>
      </div>
    </VaultShell>
  );
}
