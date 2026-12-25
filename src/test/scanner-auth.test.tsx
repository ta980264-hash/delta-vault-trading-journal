import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSupabaseClient, mockCreateSignupClient, mockClient, mockSignUp, mockSignOut } =
  vi.hoisted(() => {
    const signalsQuery = {
      select: () => signalsQuery,
      eq: () => signalsQuery,
      order: () => signalsQuery,
      limit: () => Promise.resolve({ data: [], error: null }),
    };
    const signUp = vi.fn();
    const signOut = vi.fn(async () => ({ error: null }));
    const client = {
      auth: {
        getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
        onAuthStateChange: vi.fn(() => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        })),
        signInWithPassword: vi.fn(),
        signOut,
      },
      from: vi.fn(() => signalsQuery),
      functions: { invoke: vi.fn() },
    };
    const signupClient = { auth: { signUp } };
    return {
      mockGetSupabaseClient: vi.fn(() => client),
      // Sign-up runs on a separate, non-persistent client; the shared client
      // never receives a session and is never signed out.
      mockCreateSignupClient: vi.fn(() => signupClient),
      mockClient: client,
      mockSignUp: signUp,
      mockSignOut: signOut,
    };
  });

vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: mockGetSupabaseClient,
  createEmailSignupClient: mockCreateSignupClient,
}));

import { ScannerConsole } from "@/components/scanner-console";

describe("Scanner console email authentication", () => {
  beforeEach(() => {
    mockSignUp.mockReset();
    mockSignUp.mockResolvedValue({
      data: { session: { access_token: "new-session" }, user: { identities: [{ id: "1" }] } },
      error: null,
    });
    mockSignOut.mockClear();
    mockClient.auth.signInWithPassword.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows account created, then returns to sign in with the email prefilled", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <ScannerConsole timeframe="15M" />
      </QueryClientProvider>,
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "New to DELTA VAULT? Create an account" }),
    );
    fireEvent.change(screen.getByLabelText("Email"), {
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

    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "secure-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    const success = await screen.findByRole("status");
    expect(success).toHaveTextContent("Account created");
    expect(success).toHaveTextContent("trader@example.com");
    expect(Reflect.get(mockClient.auth, "signUp")).toBeUndefined();
    expect(mockSignOut).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Continue to sign in" }));

    expect(screen.getByLabelText("Email")).toHaveValue("trader@example.com");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.queryByLabelText("Confirm password")).toBeNull();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it("confirms a legacy unconfirmed account and completes sign in", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    mockClient.auth.signInWithPassword
      .mockResolvedValueOnce({
        error: { code: "email_not_confirmed", message: "Email not confirmed", status: 400 },
      })
      .mockResolvedValueOnce({ error: null });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <ScannerConsole timeframe="15M" />
      </QueryClientProvider>,
    );

    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "trader@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "secure-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await vi.waitFor(() => expect(mockClient.auth.signInWithPassword).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/confirm-account",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
