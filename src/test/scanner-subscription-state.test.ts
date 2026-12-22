import { describe, expect, it } from "vitest";
import { resolveScannerSubscriptionState } from "@/lib/subscription-admin.server";

const now = Date.parse("2026-12-22T12:00:00.000Z");

function row(status: string, expiresAt: string | null, plan = "weekly") {
  return { status, expires_at: expiresAt, plan };
}

describe("scanner subscription state", () => {
  it("accepts a currently active, unexpired pass", () => {
    expect(
      resolveScannerSubscriptionState([row("active", "2026-12-28T15:47:56.122Z")], now),
    ).toEqual({
      active: true,
      status: "active",
      plan: "weekly",
      expiresAt: "2026-12-28T15:47:56.122Z",
    });
  });

  it("reports expired active passes as expired and blocks access", () => {
    expect(
      resolveScannerSubscriptionState([row("active", "2026-12-20T00:00:00.000Z")], now),
    ).toMatchObject({
      active: false,
      status: "expired",
    });
  });

  it("does not treat pending or missing records as active", () => {
    expect(resolveScannerSubscriptionState([row("pending", null)], now)).toMatchObject({
      active: false,
      status: "pending",
    });
    expect(resolveScannerSubscriptionState([], now)).toEqual({
      active: false,
      status: "none",
      plan: null,
      expiresAt: null,
    });
  });
});
