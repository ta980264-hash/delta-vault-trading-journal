import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSupabaseClient, mockCreateSignupClient, mockSignUp, mockSignIn, mockSignOut } =
  vi.hoisted(() => ({
    mockGetSupabaseClient: vi.fn(),
    mockCreateSignupClient: vi.fn(),
    mockSignUp: vi.fn(),
    mockSignIn: vi.fn(),
    mockSignOut: vi.fn(),
  }));

vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: mockGetSupabaseClient,
  createEmailSignupClient: mockCreateSignupClient,
}));

import { AccountPanel } from "@/components/subscriptions";

const mockClient = {
  auth: {
    getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    signInWithPassword: mockSignIn,
    signOut: mockSignOut,
  },
};

// Sign-up runs on a separate, non-persistent client; the shared client never
// receives a session and is never signed out.
const mockSignupClient = {
  auth: {
    signUp: mockSignUp,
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

async function openSignUpForm() {
  fireEvent.click(await screen.findByRole("button", { name: "New here? Create an account" }));
}

function fillSignUp(email: string, password: string, confirmPassword: string) {
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("Confirm password"), {
    target: { value: confirmPassword },
  });
}

describe("DELTA VAULT email and password authentication", () => {
  beforeEach(() => {
    mockGetSupabaseClient.mockReturnValue(mockClient);
    mockCreateSignupClient.mockReturnValue(mockSignupClient);
    mockSignUp.mockReset();
    mockSignIn.mockReset();
    mockSignOut.mockReset();
    mockSignUp.mockResolvedValue({
      data: { session: { access_token: "signed-in" }, user: { identities: [{ id: "1" }] } },
      error: null,
    });
    mockSignIn.mockResolvedValue({ error: null });
    mockSignOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("validates matching passwords before sending a signup request", async () => {
    renderAccountPanel();
    await openSignUpForm();
    fillSignUp("trader@example.com", "secure-password", "different-password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Passwords do not match");
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it("creates the account without signing out, shows the success screen, then signs in with the email prefilled", async () => {
    renderAccountPanel();
    await openSignUpForm();
    fillSignUp("Trader@Example.com", "secure-password", "secure-password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    const success = await screen.findByRole("status");
    expect(success).toHaveTextContent("Account created");
    expect(success).toHaveTextContent("trader@example.com");
    expect(mockSignUp).toHaveBeenCalledWith({
      email: "trader@example.com",
      password: "secure-password",
    });
    expect(Reflect.get(mockClient.auth, "signUp")).toBeUndefined();
    expect(mockSignOut).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Continue to sign in" }));

    expect(screen.getByLabelText("Email address")).toHaveValue("trader@example.com");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.queryByLabelText("Confirm password")).toBeNull();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it("sends existing signups to the sign in form", async () => {
    mockSignUp.mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "user_already_exists", message: "User already registered", status: 422 },
    });
    renderAccountPanel();
    await openSignUpForm();
    fillSignUp("trader@example.com", "secure-password", "secure-password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This email is already registered. Sign in instead.",
    );
    expect(screen.getByLabelText("Email address")).toHaveValue("trader@example.com");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it("treats a hidden existing account as already registered", async () => {
    mockSignUp.mockResolvedValue({
      data: { user: { identities: [] }, session: null },
      error: null,
    });
    renderAccountPanel();
    await openSignUpForm();
    fillSignUp("trader@example.com", "secure-password", "secure-password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This email is already registered. Sign in instead.",
    );
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it("shows a slow-network hint and ends loading after the 15 second timeout", async () => {
    mockSignUp.mockReturnValue(new Promise(() => {}));
    renderAccountPanel();
    await openSignUpForm();
    fillSignUp("trader@example.com", "secure-password", "secure-password");

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole("button", { name: "Creating account…" })).toBeDisabled();
    expect(screen.queryByText(/still working on it/)).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });
    expect(screen.getByRole("button", { name: "Slow connection — still trying…" })).toBeDisabled();
    expect(screen.getByText(/still working on it/)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000);
    });
    expect(screen.getByRole("alert")).toHaveTextContent("creating your account timed out");
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
    expect(screen.getByLabelText("Email address")).toHaveValue("trader@example.com");
  });

  it("ignores double submits while a request is in flight", async () => {
    let finishSignUp: (value: unknown) => void = () => {};
    mockSignUp.mockReturnValue(
      new Promise((resolve) => {
        finishSignUp = resolve;
      }),
    );
    renderAccountPanel();
    await openSignUpForm();
    fillSignUp("trader@example.com", "secure-password", "secure-password");
    const form = screen.getByRole("button", { name: "Create account" }).closest("form")!;

    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(mockSignUp).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishSignUp({
        data: { session: null, user: { identities: [{ id: "1" }] } },
        error: null,
      });
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Account created");
  });

  it("confirms a legacy unconfirmed account after the password is verified and retries sign in", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    mockSignIn
      .mockResolvedValueOnce({
        error: { code: "email_not_confirmed", message: "Email not confirmed", status: 400 },
      })
      .mockResolvedValueOnce({ error: null });
    renderAccountPanel();
    fireEvent.change(await screen.findByLabelText("Email address"), {
      target: { value: "trader@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "secure-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(mockSignIn).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/confirm-account",
      expect.objectContaining({ method: "POST" }),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains that an unconfirmed account still needs confirmation when the retry fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 })),
    );
    mockSignIn.mockResolvedValue({
      error: { code: "email_not_confirmed", message: "Email not confirmed", status: 400 },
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
      "Your account still needs email confirmation",
    );
    expect(screen.queryByText(/Confirm email in Supabase Auth settings/)).toBeNull();
  });

  it("shows a clear message for wrong credentials", async () => {
    mockSignIn.mockResolvedValue({
      error: { code: "invalid_credentials", message: "Invalid login credentials", status: 400 },
    });
    renderAccountPanel();
    fireEvent.change(await screen.findByLabelText("Email address"), {
      target: { value: "trader@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");
  });

  it("lets the user reveal and hide the password", async () => {
    renderAccountPanel();
    const password = await screen.findByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
  });
});
