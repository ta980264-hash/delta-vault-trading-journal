import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const { mockSignUp, mockCreateSignupClient } = vi.hoisted(() => ({
  mockSignUp: vi.fn(),
  mockCreateSignupClient: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  createEmailSignupClient: mockCreateSignupClient,
}));

import { AUTH_REQUEST_TIMEOUT_MS, submitEmailAuth } from "@/lib/email-auth";

const t = (english: string) => english;

function makeClient(signIn: ReturnType<typeof vi.fn>) {
  return {
    auth: {
      signUp: vi.fn(),
      signOut: vi.fn(),
      signInWithPassword: signIn,
    },
  } as unknown as SupabaseClient;
}

const signupInput = {
  mode: "signup" as const,
  email: "trader@example.com",
  password: "secure-password",
  confirmPassword: "secure-password",
};

describe("submitEmailAuth", () => {
  afterEach(() => {
    mockSignUp.mockReset();
    mockCreateSignupClient.mockReset();
    vi.useRealTimers();
  });

  it("signs up on the throwaway client and never signs out or touches the shared client", async () => {
    mockSignUp.mockResolvedValue({
      data: { session: { access_token: "new-session" }, user: { identities: [{ id: "1" }] } },
      error: null,
    });
    mockCreateSignupClient.mockReturnValue({ auth: { signUp: mockSignUp } });
    const sharedSignIn = vi.fn();
    const sharedClient = makeClient(sharedSignIn);

    const outcome = await submitEmailAuth(sharedClient, signupInput, t);

    expect(outcome).toEqual({ status: "signed-up", email: "trader@example.com" });
    expect(mockSignUp).toHaveBeenCalledWith({
      email: "trader@example.com",
      password: "secure-password",
    });
    expect(sharedClient.auth.signUp).not.toHaveBeenCalled();
    expect(sharedClient.auth.signOut).not.toHaveBeenCalled();
  });

  it("gives up after 15 seconds so the form can always finish loading", async () => {
    mockSignUp.mockReturnValue(new Promise(() => {}));
    mockCreateSignupClient.mockReturnValue({ auth: { signUp: mockSignUp } });
    expect(AUTH_REQUEST_TIMEOUT_MS).toBe(15_000);

    vi.useFakeTimers();
    const pending = submitEmailAuth(makeClient(vi.fn()), signupInput, t);
    await vi.advanceTimersByTimeAsync(14_999);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    const outcome = await pending;
    expect(outcome.status).toBe("timeout");
    if (outcome.status === "timeout") {
      expect(outcome.email).toBe("trader@example.com");
      expect(outcome.message).toMatch(/connection is too slow/i);
    }
  });

  it("reports an email that is already registered", async () => {
    mockSignUp.mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "user_already_exists", message: "User already registered", status: 422 },
    });
    mockCreateSignupClient.mockReturnValue({ auth: { signUp: mockSignUp } });

    const outcome = await submitEmailAuth(makeClient(vi.fn()), signupInput, t);

    expect(outcome.status).toBe("existing-account");
    if (outcome.status === "existing-account") {
      expect(outcome.message).toMatch(/already registered/i);
    }
  });

  it("explains a network failure instead of hanging", async () => {
    mockSignUp.mockRejectedValue(new TypeError("Failed to fetch"));
    mockCreateSignupClient.mockReturnValue({ auth: { signUp: mockSignUp } });

    const outcome = await submitEmailAuth(makeClient(vi.fn()), signupInput, t);

    expect(outcome).toEqual({
      status: "error",
      message: "We could not reach the server. Check your internet connection and try again.",
    });
  });

  it("times out sign in with a slow-connection message", async () => {
    const signIn = vi.fn(() => new Promise(() => {}));
    mockCreateSignupClient.mockReturnValue({ auth: { signUp: mockSignUp } });

    vi.useFakeTimers();
    const pending = submitEmailAuth(
      makeClient(signIn),
      { mode: "signin", email: "trader@example.com", password: "secure-password" },
      t,
    );
    await vi.advanceTimersByTimeAsync(15_000);
    const outcome = await pending;

    expect(outcome.status).toBe("timeout");
    if (outcome.status === "timeout") expect(outcome.message).toMatch(/signing in timed out/i);
  });
});
