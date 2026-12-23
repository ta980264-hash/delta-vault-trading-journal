import { useEffect, useRef } from "react";
import { isScannerTimeframe, type ScannerTimeframe } from "@/lib/scanner-analysis";
import { useLanguage } from "@/lib/i18n";

const TRADINGVIEW_EMBED =
  "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";

const TRADINGVIEW_INTERVALS: Record<ScannerTimeframe, string> = {
  "1M": "1",
  "3M": "3",
  "5M": "5",
  "15M": "15",
  "1H": "60",
  "4H": "240",
  "1D": "D",
};

const monochromeOverrides = {
  "paneProperties.background": "#0a0a0a",
  "paneProperties.backgroundType": "solid",
  "paneProperties.vertGridProperties.color": "rgba(255, 255, 255, 0.05)",
  "paneProperties.horzGridProperties.color": "rgba(255, 255, 255, 0.05)",
  "paneProperties.crossHairProperties.color": "rgba(255, 255, 255, 0.22)",
  "mainSeriesProperties.candleStyle.upColor": "#fafafa",
  "mainSeriesProperties.candleStyle.downColor": "#737373",
  "mainSeriesProperties.candleStyle.borderUpColor": "#fafafa",
  "mainSeriesProperties.candleStyle.borderDownColor": "#737373",
  "mainSeriesProperties.candleStyle.wickUpColor": "#fafafa",
  "mainSeriesProperties.candleStyle.wickDownColor": "#737373",
  "mainSeriesProperties.priceLineColor": "#fafafa",
  "scalesProperties.textColor": "#a3a3a3",
  "scalesProperties.lineColor": "rgba(255, 255, 255, 0.08)",
};

export function MarketChart({
  compact = false,
  period = "15M",
}: {
  compact?: boolean;
  period?: string;
}) {
  const { t } = useLanguage();
  const timeframe: ScannerTimeframe = isScannerTimeframe(period) ? period : "15M";
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = frameRef.current;
    if (!host) return;
    host.replaceChildren();

    const widget = document.createElement("div");
    widget.className = "tradingview-widget-container__widget";
    host.appendChild(widget);

    const script = document.createElement("script");
    script.type = "text/javascript";
    script.src = TRADINGVIEW_EMBED;
    script.async = true;
    script.text = JSON.stringify({
      autosize: true,
      symbol: "OANDA:XAUUSD",
      interval: TRADINGVIEW_INTERVALS[timeframe],
      timezone: "Etc/UTC",
      theme: "dark",
      style: "1",
      locale: "en",
      backgroundColor: "#0a0a0a",
      gridColor: "rgba(255, 255, 255, 0.05)",
      hide_volume: true,
      hide_side_toolbar: true,
      allow_symbol_change: false,
      withdateranges: !compact,
      details: false,
      hotlist: false,
      calendar: false,
      studies: [],
      support_host: "https://www.tradingview.com",
      overrides: monochromeOverrides,
    });
    host.appendChild(script);

    return () => {
      host.replaceChildren();
    };
  }, [compact, timeframe]);

  return (
    <div
      className={compact ? "tv-chart compact" : "tv-chart"}
      role="region"
      aria-label={t(
        `TradingView Advanced Chart for OANDA:XAUUSD, ${timeframe} timeframe`,
        `OANDA:XAUUSD အတွက် TradingView Advanced Chart — ${timeframe} timeframe`,
      )}
      data-symbol="OANDA:XAUUSD"
      data-timeframe={timeframe}
    >
      <div ref={frameRef} className="tv-chart-frame" />
      <div className="tv-chart-credit">
        <span>{t("Chart by TradingView", "Chart ကို TradingView မှ ပံ့ပိုးသည်")}</span>
        <a
          href="https://www.tradingview.com/symbols/XAUUSD/?exchange=OANDA"
          target="_blank"
          rel="noopener noreferrer nofollow"
        >
          OANDA:XAUUSD
        </a>
      </div>
    </div>
  );
}
