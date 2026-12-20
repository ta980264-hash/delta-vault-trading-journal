import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSupabaseClient, mockSignUp, mockSignIn } = vi.hoisted(() => ({
  mockGetSupabaseClient: vi.fn(),
  mockSignUp: vi.fn(),
  mockSignIn: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: mockGetSupabaseClient,
}));

import { AccountPanel } from "@/components/subscriptions";

const mockClient = {
  auth: {
    getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    signUp: mockSignUp,
    signInWithPassword: mockSignIn,
    signOut: vi.fn(),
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

describe("DELTA VAULT email and password authentication", () => {
  beforeEach(() => {
    mockGetSupabaseClient.mockReturnValue(mockClient);
    mockSignUp.mockReset();
    mockSignIn.mockReset();
    mockSignUp.mockResolvedValue({ data: { session: { access_token: "signed-in" } }, error: null });
    mockSignIn.mockResolvedValue({ error: null });
  });

  afterEach(() => cleanup());

  it("validates matching passwords before sending a signup request", async () => {
    renderAccountPanel();
    fireEvent.click(await screen.findByRole("button", { name: "New here? Create an account" }));
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "trader@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "secure-password" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "different-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Passwords do not match");
    expect(mockSignUp).not.toHaveBeenCalled();
    expect(screen.queryByText(/6-digit|verify your email|Resend OTP/i)).toBeNull();
  });

  it("signs up with email and password and immediately uses the returned session", async () => {
    renderAccountPanel();
    fireEvent.click(await screen.findByRole("button", { name: "New here? Create an account" }));
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "trader@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "secure-password" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "secure-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Account created. You are now signed in.",
    );
    expect(mockSignUp).toHaveBeenCalledWith({
      email: "trader@example.com",
      password: "secure-password",
    });
  });

  it("explains the Supabase Confirm email setting when sign-in is blocked", async () => {
    mockSignIn.mockResolvedValue({
      error: { code: "email_not_confirmed", message: "Email not confirmed" },
    });
    renderAccountPanel();
    fireEvent.change(await screen.findByLabelText("Email address"), {
      target: { value: "trader@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "secure-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /disable Confirm email in Supabase Auth settings/,
    );
    expect(mockSignIn).toHaveBeenCalledWith({
      email: "trader@example.com",
      password: "secure-password",
    });
  });
});
