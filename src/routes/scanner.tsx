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
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { VaultShell, PageHeading, MarketChart, PsychologyCard } from "@/components/vault";

export const Route = createFileRoute("/scanner")({
  validateSearch: z.object({ timeframe: z.string().optional(), setup: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Market Scanner — DELTA VAULT" },
      {
        name: "description",
        content: "Explore XAUUSD setups and preview your trading chart screenshots.",
      },
      { property: "og:title", content: "Market Scanner — DELTA VAULT" },
      { property: "og:description", content: "Find your next A+ setup." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Scanner,
});

function Scanner() {
  const search = Route.useSearch();
  const timeframe = ["15M", "1H", "4H", "1D"].includes(search.timeframe ?? "")
    ? search.timeframe!
    : "1H";
  const setup = search.setup === "Order block" ? "Order block" : "Liquidity sweep";
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [review, setReview] = useState(false);
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function chooseFile(f: File | undefined) {
    setReview(false);
    if (!f) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) {
      setError("Please choose a PNG, JPG or WebP chart image.");
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      setError("Please choose an image smaller than 10 MB.");
      return;
    }
    setError("");
    setFile(f);
  }
  return (
    <VaultShell>
      <PageHeading
        eyebrow="CLARITY BEFORE EXECUTION"
        title="Market scanner"
        description="Less noise. Better setups. Find the opportunity that fits your plan."
        action={
          <span className="live-label">
            <i /> XAUUSD WATCHLIST
          </span>
        }
      />
      <div className="filter-tags">
        <span className="filter-tag selected">
          <span className="gold-symbol">Au</span> XAUUSD <ChevronDown size={12} />
        </span>
        {["15M", "1H", "4H", "1D"].map((t) => (
          <Link
            key={t}
            to="/scanner"
            search={{ ...search, timeframe: t }}
            className={`filter-tag ${timeframe === t ? "selected" : ""}`}
          >
            {t}
          </Link>
        ))}
        <span className="filter-tag">
          <i className="text-success">●</i> London session
        </span>
        {["Liquidity sweep", "Order block"].map((s) => (
          <Link
            key={s}
            to="/scanner"
            search={{ ...search, setup: s }}
            className={`filter-tag ${setup === s ? "selected" : ""}`}
          >
            {s}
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
              <span className="tiny-badge">SAMPLE DATA</span>
            </div>
            <div className="market-price-row">
              <div className="price">
                2,342<span>.80</span>
                <small>USD</small>
              </div>
              <div className="market-change">
                <span>
                  <ArrowUpRight size={14} /> +18.45 (0.79%)
                </span>
                <small>Bullish market structure</small>
              </div>
            </div>
            <MarketChart period={timeframe} />
            <div className="market-bottom">
              <span>
                <i /> Higher highs. Higher lows.
              </span>
              <span className="caption">Illustrative chart</span>
            </div>
          </section>
          <section className="glass setup-card">
            <div className="row">
              <div className="section-label">
                <Crosshair size={17} className="text-primary" /> Setup watch
              </div>
              <span className="result win">
                A+ <small>Potential</small>
              </span>
            </div>
            <h3>
              {setup === "Liquidity sweep"
                ? "Liquidity sweep → bullish continuation"
                : "Bullish order block → retest"}
            </h3>
            <div className="catalyst-badge">
              <span className="catalyst-mark">NEWS CATALYST</span>
              <strong>U.S. CPI release</strong>
              <span className="impact-high">High impact</span>
              <p>Potential USD strength may pressure gold; wait for volatility to settle.</p>
            </div>
            <p>
              {setup === "Liquidity sweep"
                ? "Price has swept sell-side liquidity and reclaimed structure. Wait for a confirmed retest before considering an entry."
                : "Watch the demand zone for a clean rejection. A confirmed retest with strong displacement could support bullish continuation."}
            </p>
            <div className="setup-stats">
              <div>
                <small>Watch zone</small>
                <strong>{setup === "Liquidity sweep" ? "2,330 – 2,335" : "2,325 – 2,330"}</strong>
              </div>
              <div>
                <small>Potential R:R</small>
                <strong className="text-success">1 : 3.0</strong>
              </div>
              <div>
                <small>Bias</small>
                <strong className="text-success">Bullish</strong>
              </div>
            </div>
            <p className="caption">
              Sample setup for design preview. Not a trading signal or financial advice.
            </p>
          </section>
        </div>
        <aside className="right-column">
          <section className="glass upload-card">
            <div className="section-label">
              <ImagePlus size={17} className="text-primary" /> Your chart. A clearer perspective.
            </div>
            <p>Bring your own chart to your trading workspace.</p>
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label="Upload chart screenshot"
              onChange={(e: ChangeEvent<HTMLInputElement>) => chooseFile(e.target.files?.[0])}
            />
            <div
              className={`upload-zone ${dragging ? "dragging" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                chooseFile(e.dataTransfer.files[0]);
              }}
            >
              {preview ? (
                <>
                  <img
                    className="upload-preview"
                    src={preview}
                    alt="Your selected chart screenshot"
                    width="300"
                    height="190"
                  />
                  <strong>{file?.name}</strong>
                  <button
                    className="text-link"
                    onClick={() => {
                      setFile(null);
                      if (input.current) input.current.value = "";
                      setReview(false);
                    }}
                  >
                    <X size={12} /> Remove screenshot
                  </button>
                </>
              ) : (
                <>
                  <Upload size={29} />
                  <strong>Upload chart screenshot</strong>
                  <small>Drop your chart here or select a file</small>
                  <button className="primary-button" onClick={() => input.current?.click()}>
                    <ImagePlus size={15} /> Choose screenshot
                  </button>
                  <small>PNG, JPG or WebP · Up to 10 MB</small>
                </>
              )}
            </div>
            {preview && (
              <button
                className="primary-button"
                style={{ width: "100%", marginTop: 14 }}
                onClick={() => setReview(true)}
              >
                <Sparkles size={15} /> Review chart
              </button>
            )}
            {error && (
              <p className="text-primary caption" role="alert">
                {error}
              </p>
            )}
            {review && (
              <div className="status-note" role="status">
                Your screenshot is ready to review. Live chart analysis is not connected in this
                design preview.
              </div>
            )}
            <div className="upload-help">
              <LockKeyhole size={12} /> Private preview. Your chart stays on your device.
            </div>
          </section>
          <PsychologyCard />
          <section className="glass setup-card" style={{ marginTop: 0 }}>
            <div className="section-label">
              <ShieldCheck size={16} className="text-success" /> Before you execute
            </div>
            <p>
              Confirm your setup. Define your risk. Check your mindset. A good trade starts before
              the entry.
            </p>
            <Link
              to="/journal"
              search={{ entry: true }}
              className="text-link"
              style={{ marginTop: 15 }}
            >
              Make a trading plan <ArrowUpRight size={14} />
            </Link>
          </section>
        </aside>
      </div>
    </VaultShell>
  );
}
