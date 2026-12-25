import { describe, expect, it } from "vitest";
import {
  fitImageDimensions,
  isLocalImageDataUrl,
  isStorageImagePath,
  isValidJournalImageValue,
} from "@/lib/journal-images";

const userId = "11111111-2222-4333-8444-555555555555";
const tradeId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("journal image path validation", () => {
  it("accepts owner-scoped bucket paths created by the uploader", () => {
    expect(isStorageImagePath(`${userId}/${tradeId}/before-1735000000000.jpg`)).toBe(true);
    expect(isStorageImagePath(`${userId}/${tradeId}/after-1735000000001.png`)).toBe(true);
  });

  it("rejects traversal, other buckets, foreign roots and unsupported types", () => {
    const badPaths = [
      `../${userId}/${tradeId}/before-1.jpg`,
      `other-bucket/${userId}/${tradeId}/before-1.jpg`,
      `${userId}/${tradeId}/before-1.svg`,
      `${userId}/${tradeId}/before-1.jpg?token=abc`,
      `${userId}/${tradeId}/before.jpg`,
      `${userId}/../before-1.jpg`,
      "data:image/svg+xml;base64,PHN2Zz4=",
    ];
    for (const path of badPaths) {
      expect(isStorageImagePath(path)).toBe(false);
      expect(isValidJournalImageValue(path)).toBe(false);
    }
  });

  it("accepts bounded raster data URLs for device-only guest images", () => {
    expect(isLocalImageDataUrl("data:image/jpeg;base64,/9j/4AAQSkZJRg==")).toBe(true);
    expect(isLocalImageDataUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isLocalImageDataUrl("data:text/html;base64,PHNjcmlwdD4=")).toBe(false);
    expect(isLocalImageDataUrl(`data:image/jpeg;base64,${"A".repeat(1_600_000)}`)).toBe(false);
    expect(isLocalImageDataUrl(null)).toBe(false);
  });
});

describe("fitImageDimensions", () => {
  it("scales the longest edge down to the cap while preserving aspect ratio", () => {
    expect(fitImageDimensions(2560, 1440)).toEqual({ width: 1280, height: 720 });
    expect(fitImageDimensions(1000, 3000)).toEqual({ width: 427, height: 1280 });
  });

  it("does not upscale smaller images", () => {
    expect(fitImageDimensions(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
