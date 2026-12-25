import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readTradingViewScreenshot, ScreenshotVisionError } from "@/lib/screenshot-vision.server";
import { SCREENSHOT_VISION_MODEL } from "@/lib/screenshot-vision.server";

const validRead = {
  readable: true,
  symbol: "OANDA:XAUUSD",
  timeframe: "3m",
  price: 3312,
  swingHighs: [3314.2],
  swingLows: [3306.8],
  candles: Array.from({ length: 12 }, () => ({
    open: 3310,
    high: 3313,
    low: 3309,
    close: 3312,
  })),
  notes: [],
};

const baseInput = {
  bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
  mediaType: "image/png",
  requestedTimeframe: "3M" as const,
  signal: new AbortController().signal,
};

function geminiOk(payload: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [
        { content: { parts: [{ text: JSON.stringify(payload) }] }, finishReason: "STOP" },
      ],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

describe("screenshot vision reader (Gemini API)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubEnv("GEMINI_API_KEY", "test-gemini-key");
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("calls the Gemini REST API directly and returns the validated structured read", async () => {
    fetchMock.mockResolvedValue(geminiOk(validRead));
    const result = await readTradingViewScreenshot(baseInput);

    expect(result.model).toBe(SCREENSHOT_VISION_MODEL);
    expect(result.read.symbol).toBe("OANDA:XAUUSD");
    expect(result.read.price).toBe(3312);
    expect(result.read.swingHighs).toEqual([3314.2]);
    expect(result.read.swingLows).toEqual([3306.8]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${SCREENSHOT_VISION_MODEL}:generateContent`,
    );
    expect(SCREENSHOT_VISION_MODEL).toBe("gemini-3.5-flash-lite");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("test-gemini-key");
    expect(url).not.toContain("test-gemini-key");
    const body = JSON.parse(String(init.body)) as {
      contents: Array<{ parts: Array<Record<string, unknown>> }>;
      generationConfig: {
        responseMimeType: string;
        responseSchema: { required: string[] };
      };
    };
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseSchema.required).toContain("swingHighs");
    const inline = body.contents[0]!.parts[1] as {
      inlineData: { mimeType: string; data: string };
    };
    expect(inline.inlineData.mimeType).toBe("image/png");
    expect(inline.inlineData.data).toBe(Buffer.from(baseInput.bytes).toString("base64"));
  });

  it("fails closed when the model returns an incomplete read", async () => {
    fetchMock.mockResolvedValue(geminiOk({ readable: true }));
    await expect(readTradingViewScreenshot(baseInput)).rejects.toMatchObject({
      code: "invalid_output",
    });
  });

  it("fails closed when Gemini returns non-JSON text", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }),
        { status: 200 },
      ),
    );
    await expect(readTradingViewScreenshot(baseInput)).rejects.toBeInstanceOf(
      ScreenshotVisionError,
    );
  });

  it("reports rate limits with a friendly bilingual error", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 429 }));
    await expect(readTradingViewScreenshot(baseInput)).rejects.toMatchObject({
      code: "rate_limited",
      message: expect.stringMatching(/busy/i),
      messageMy: expect.stringMatching(/[\u1000-\u109F]/),
    });
  });

  it("reports vision timeouts", async () => {
    fetchMock.mockRejectedValue(
      new DOMException("The operation was aborted due to timeout", "TimeoutError"),
    );
    await expect(readTradingViewScreenshot(baseInput)).rejects.toMatchObject({
      code: "timeout",
    });
  });

  it("fails closed without a configured key and never logs the key", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(readTradingViewScreenshot(baseInput)).rejects.toMatchObject({
      code: "not_configured",
    });
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv("GEMINI_API_KEY", "super-secret-key");
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "backend error" } }), { status: 500 }),
    );
    await expect(readTradingViewScreenshot(baseInput)).rejects.toMatchObject({
      code: "unavailable",
    });
    const logged = JSON.stringify(consoleSpy.mock.calls);
    expect(logged).not.toContain("super-secret-key");
  });
});
