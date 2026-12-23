import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGenerateText } = vi.hoisted(() => ({ mockGenerateText: vi.fn() }));

vi.mock("ai", () => ({
  generateText: mockGenerateText,
  Output: { object: (options: unknown) => options },
}));

import { readTradingViewScreenshot, ScreenshotVisionError } from "@/lib/screenshot-vision.server";

const validRead = {
  readable: true,
  symbol: "OANDA:XAUUSD",
  timeframe: "3m",
  price: 3312,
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

describe("screenshot vision reader", () => {
  beforeEach(() => mockGenerateText.mockClear());

  it("returns the validated structured read from AI vision", async () => {
    mockGenerateText.mockImplementation(async () => ({ output: validRead }));
    const result = await readTradingViewScreenshot(baseInput);
    expect(result.read.symbol).toBe("OANDA:XAUUSD");
    expect(result.read.price).toBe(3312);
    expect(mockGenerateText).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "google/gemini-4-neon",
        temperature: 0,
      }),
    );
    const call = mockGenerateText.mock.calls[0]![0];
    const content = call.messages[0].content;
    expect(content[0].type).toBe("text");
    expect(content[1]).toMatchObject({ type: "file", mediaType: "image/png" });
  });

  it("fails closed when the model returns no valid read", async () => {
    mockGenerateText.mockImplementation(async () => ({ output: undefined }));
    await expect(readTradingViewScreenshot(baseInput)).rejects.toMatchObject({
      code: "invalid_output",
    });

    mockGenerateText.mockImplementation(async () => ({ output: { readable: true } }));
    await expect(readTradingViewScreenshot(baseInput)).rejects.toBeInstanceOf(
      ScreenshotVisionError,
    );
  });

  it("reports gateway billing verification clearly and never invents a result", async () => {
    mockGenerateText.mockImplementation(async () => ({
      get output(): never {
        throw new Error(
          '{"error":{"message":"To use free AI Gateway credit, add a credit card in the Vercel dashboard","type":"customer_verification_required"}}',
        );
      },
    }));
    await expect(readTradingViewScreenshot(baseInput)).rejects.toMatchObject({
      code: "billing_required",
      message: expect.stringMatching(/billing verification/i),
    });
  });

  it("reports vision timeouts", async () => {
    mockGenerateText.mockImplementation(async () => ({
      get output(): never {
        throw new Error("The operation was aborted due to timeout");
      },
    }));
    await expect(readTradingViewScreenshot(baseInput)).rejects.toMatchObject({
      code: "timeout",
    });
  });
});
