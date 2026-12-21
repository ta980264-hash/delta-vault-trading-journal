import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const { mockCreateClient, mockGetUser } = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockGetUser: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mockCreateClient }));

import {
  requireSubscriptionAdmin,
  verifySubscriptionAdminToken,
} from "@/lib/subscription-admin.server";
import type { User } from "@supabase/supabase-js";

const adminUser = {
  id: "admin-user-id",
  email: "acagaming75@gmail.com",
  email_confirmed_at: "2026-12-01T00:00:00.000Z",
} as unknown as User;

function bearerRequest(token?: string) {
  return new Request(
    "https://delta-vault.test/api/admin/requests",
    token ? { headers: { Authorization: `Bearer ${token}` } } : {},
  );
}

describe("subscription admin authorization", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://supabase.test");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "test-public-key");
    vi.stubEnv("SUPABASE_SECRET_KEY", "test-service-key");
    mockGetUser.mockReset();
    mockCreateClient.mockReset();
    mockCreateClient.mockImplementation((_url: string, key: string) =>
      key === "test-public-key" ? { auth: { getUser: mockGetUser } } : { adminDatabase: true },
    );
  });

  afterEach(() => vi.unstubAllEnvs());

  it("rejects requests without a session", async () => {
    const result = await verifySubscriptionAdminToken(undefined);

    expect("response" in result && result.response.status).toBe(401);
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it("returns 403 for a verified non-admin email", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { ...adminUser, email: "trader@example.net" } },
      error: null,
    });

    const result = await verifySubscriptionAdminToken("valid-non-admin-token");

    expect("response" in result && result.response.status).toBe(403);
  });

  it("allows the designated, email-verified admin identity", async () => {
    mockGetUser.mockResolvedValue({ data: { user: adminUser }, error: null });

    const result = await verifySubscriptionAdminToken("valid-admin-token");

    expect("user" in result && result.user.email).toBe("acagaming75@gmail.com");
  });

  it("authorizes admin API requests before returning the privileged database client", async () => {
    mockGetUser.mockResolvedValue({ data: { user: adminUser }, error: null });

    const result = await requireSubscriptionAdmin(bearerRequest("valid-admin-token"));

    expect("admin" in result && result.admin.user.email).toBe("acagaming75@gmail.com");
    expect("admin" in result && result.admin.database).toEqual({ adminDatabase: true });
  });
});
