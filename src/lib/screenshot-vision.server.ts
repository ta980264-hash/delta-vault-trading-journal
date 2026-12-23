import { generateText, Output } from "ai";
import { screenshotReadSchema, type ScreenshotRead } from "@/lib/screenshot-czt";
import type { ScannerTimeframe } from "@/lib/scanner-analysis";

export const SCREENSHOT_VISION_MODEL = "google/gemini-4-neon";

export type ScreenshotVisionErrorCode =
  "billing_required" | "timeout" | "unavailable" | "invalid_output";

export class ScreenshotVisionError extends Error {
  code: ScreenshotVisionErrorCode;

  constructor(message: string, code: ScreenshotVisionErrorCode) {
    super(message);
    this.name = "ScreenshotVisionError";
    this.code = code;
  }
}

const SYSTEM_PROMPT = `You read TradingView candlestick chart screenshots for a gold (XAUUSD) checklist scanner.
Transcribe only what is visibly legible in the image. Never estimate, extrapolate or fill gaps with typical market values.

Rules:
- readable: true only when the image is a legible candlestick chart with a readable price axis. Otherwise false, with null fields and an empty candles array.
- symbol: the ticker text printed in the chart header or top toolbar (for example "OANDA:XAUUSD"). Null if no ticker is legible. Do not guess the symbol from the chart shape.
- timeframe: the timeframe label printed in the chart header or toolbar, exactly as shown (for example "1m", "3m", "5m", "15m", "1h"). Null if not legible.
- price: the latest price shown in the right-hand price axis price label or price tag, as a plain number. Null if it cannot be read.
- candles: the most recent visible candles in chronological order (oldest first), up to 40. Read open, high, low and close from each candle body and wick against the price axis. Include only candles you can actually read; if the axis or candles are blurry, overlapping or ambiguous, return fewer or none. Never output volume — volume cannot be read reliably from a screenshot.
- notes: up to four short notes describing legibility problems (for example "price axis cropped"), or an empty array.
Do not perform technical analysis, do not predict direction and do not give trade advice.`;

function userPrompt(requestedTimeframe: ScannerTimeframe) {
  return `Read this TradingView screenshot for a ${requestedTimeframe} XAUUSD scan. The app page is set to ${requestedTimeframe}, but read the timeframe printed in the image independently and report it exactly as shown — do not assume it matches. Return the structured read.`;
}

function errorDetails(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const record = error as Error & { responseBody?: unknown; cause?: unknown; statusCode?: number };
  return [
    record.name,
    record.message,
    typeof record.responseBody === "string" ? record.responseBody : "",
    record.statusCode ? String(record.statusCode) : "",
    typeof record.cause === "string" ? record.cause : "",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 2000);
}

export async function readTradingViewScreenshot(input: {
  bytes: Uint8Array;
  mediaType: string;
  requestedTimeframe: ScannerTimeframe;
  signal: AbortSignal;
}): Promise<{ read: ScreenshotRead; model: string }> {
  try {
    const result = await generateText({
      model: SCREENSHOT_VISION_MODEL,
      system: SYSTEM_PROMPT,
      output: Output.object({ schema: screenshotReadSchema }),
      temperature: 0,
      abortSignal: input.signal,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: userPrompt(input.requestedTimeframe) },
            { type: "file", mediaType: input.mediaType, data: input.bytes },
          ],
        },
      ],
    });
    if (!result.output) {
      throw new ScreenshotVisionError(
        "AI vision returned no structured read. No signal was issued.",
        "invalid_output",
      );
    }
    const parsed = screenshotReadSchema.safeParse(result.output);
    if (!parsed.success) {
      throw new ScreenshotVisionError(
        "AI vision returned a read that failed validation. No signal was issued.",
        "invalid_output",
      );
    }
    return { read: parsed.data, model: SCREENSHOT_VISION_MODEL };
  } catch (error) {
    if (error instanceof ScreenshotVisionError) throw error;
    const details = errorDetails(error);
    if (/credit card|billing|customer_verification_required|payment required/i.test(details)) {
      throw new ScreenshotVisionError(
        "AI vision is unavailable: Vercel AI Gateway requires billing verification for this team. Add a card in the Vercel dashboard under AI Gateway, then run the screenshot scan again. No signal was issued.",
        "billing_required",
      );
    }
    if (input.signal.aborted || /abort|timeout|timed out/i.test(details)) {
      throw new ScreenshotVisionError(
        "Vision read timed out. Try a smaller, sharper screenshot. No signal was issued.",
        "timeout",
      );
    }
    console.error("[scanner-vision] read failed:", details);
    throw new ScreenshotVisionError(
      "AI vision is temporarily unavailable. No signal was issued.",
      "unavailable",
    );
  }
}
