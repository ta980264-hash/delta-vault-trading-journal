import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSupabaseClient, mockSignUp } = vi.hoisted(() => ({
  mockGetSupabaseClient: vi.fn(),
  mockSignUp: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: mockGetSupabaseClient,
  getSupabaseEmailRedirectUrl: () => "https://delta-vault.test/auth/callback",
}));

import { AccountPanel } from "@/components/subscriptions";

const mockClient = {
  auth: {
    getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    signUp: mockSignUp,
    signInWithPassword: vi.fn(),
    signOut: vi.fn(),
    resend: vi.fn(),
    verifyOtp: vi.fn(),
  },
};

function renderAccountPanel() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AccountPanel />
    </QueryClientProvider>,
  );
}

describe("email OTP verification", () => {
  beforeEach(() => {
    mockGetSupabaseClient.mockReturnValue(mockClient);
    mockSignUp.mockReset();
    mockSignUp.mockResolvedValue({ error: null });
  });

  afterEach(() => cleanup());

  it("keeps the recipient separate and the initial 6-digit field empty and numeric", async () => {
    renderAccountPanel();
    fireEvent.click(await screen.findByRole("button", { name: "New here? Create an account" }));
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "acagaming75@gmail.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "a-long-test-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    const otp = (await screen.findByLabelText("6-digit verification code")) as HTMLInputElement;
    expect(otp.value).toBe("");
    expect(otp.type).toBe("text");
    expect(otp.inputMode).toBe("numeric");
    expect(otp.maxLength).toBe(6);
    expect(otp.autocomplete).toBe("one-time-code");
    expect(screen.getByText("acagaming75@gmail.com")).toBeTruthy();
    expect(screen.getByText(/Confirm signup/)).toBeTruthy();
    expect(screen.getByText(/\.Token/)).toBeTruthy();
    expect(screen.getByText(/Custom SMTP/)).toBeTruthy();
  });
});
