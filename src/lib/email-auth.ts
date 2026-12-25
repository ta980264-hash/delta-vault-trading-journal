import type { AuthError, SupabaseClient } from "@supabase/supabase-js";
import { createEmailSignupClient } from "@/lib/supabase";

export type EmailAuthMode = "signin" | "signup";
export type Translate = (english: string, burmese: string) => string;

export type EmailAuthOutcome =
  | { status: "signed-in" }
  | { status: "signed-up"; email: string }
  | { status: "existing-account"; email: string; message: string }
  | { status: "timeout"; email: string; message: string }
  | { status: "error"; message: string };

export const MIN_PASSWORD_LENGTH = 8;
export const AUTH_REQUEST_TIMEOUT_MS = 15_000;
export const AUTH_SLOW_NETWORK_HINT_MS = 6_000;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const TIMED_OUT = Symbol("auth-request-timed-out");
type TimedOut = typeof TIMED_OUT;

function authCopy(t: Translate) {
  return {
    invalidEmail: t("Enter a valid email address.", "မှန်ကန်သော အီးမေးလ်လိပ်စာ ထည့်ပါ။"),
    passwordTooShort: t(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      `စကားဝှက်သည် အနည်းဆုံး စာလုံး ${MIN_PASSWORD_LENGTH} လုံး ရှိရမည်။`,
    ),
    passwordMismatch: t("Passwords do not match.", "စကားဝှက်များ မကိုက်ညီပါ။"),
    wrongCredentials: t("Invalid email or password.", "အီးမေးလ် သို့မဟုတ် စကားဝှက် မှားနေသည်။"),
    weakPassword: t(
      "Password is too weak. Use at least 8 characters.",
      "စကားဝှက် အားနည်းနေသည်။ အနည်းဆုံး စာလုံး 8 လုံး သုံးပါ။",
    ),
    alreadyRegistered: t(
      "This email is already registered. Sign in instead.",
      "ဤအီးမေးလ်ဖြင့် အကောင့်ရှိပြီးဖြစ်သည်။ Sign in ဝင်ပါ။",
    ),
    rateLimited: t(
      "Too many attempts. Wait a moment, then try again.",
      "ကြိုးစားမှု များလွန်းနေသည်။ ခဏစောင့်ပြီး ထပ်စမ်းပါ။",
    ),
    unconfirmed: t(
      "Your account still needs email confirmation. Please try signing in again.",
      "သင့်အကောင့်ကို အီးမေးလ် အတည်ပြုရန် လိုနေသေးသည်။ Sign in ထပ်ဝင်ကြည့်ပါ။",
    ),
    slowSignUp: t(
      "Your connection is too slow, so creating your account timed out. If the account was created, sign in with your email and password.",
      "သင့်အင်တာနက် နှေးလွန်းသဖြင့် အကောင့်ဖန်တီးမှု အချိန်ကုန်သွားသည်။ အကောင့် ဖန်တီးပြီးသားဖြစ်ပါက သင့်အီးမေးလ်နှင့် စကားဝှက်ဖြင့် Sign in ဝင်ပါ။",
    ),
    slowSignIn: t(
      "Your connection is too slow, so signing in timed out. Check your internet connection and try again.",
      "သင့်အင်တာနက် နှေးလွန်းသဖြင့် Sign in မပြီးမြောက်ပါ။ အင်တာနက်ချိတ်ဆက်မှုကို စစ်ပြီး ထပ်စမ်းပါ။",
    ),
    network: t(
      "We could not reach the server. Check your internet connection and try again.",
      "ဆာဗာကို မချိတ်ဆက်နိုင်ပါ။ အင်တာနက်ချိတ်ဆက်မှုကို စစ်ပြီး ထပ်စမ်းပါ။",
    ),
    unavailable: t(
      "Account service is temporarily unavailable. Please try again later.",
      "အကောင့်ဝန်ဆောင်မှုကို ယာယီ မရနိုင်ပါ။ နောက်မှ ထပ်စမ်းပါ။",
    ),
    generic: t(
      "We could not complete that request. Check your details and try again.",
      "ထိုတောင်းဆိုမှုကို မပြီးမြောက်နိုင်ပါ။ အချက်အလက်များကို စစ်ပြီး ထပ်စမ်းပါ။",
    ),
  };
}

async function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T | TimedOut> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<TimedOut>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), Math.max(0, timeoutMs));
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function isNetworkFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (!error || typeof error !== "object") return false;
  const candidate = error as Partial<AuthError> & { name?: string };
  if (candidate.name === "AuthRetryableFetchError" || candidate.status === 0) return true;
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(
    candidate.message ?? "",
  );
}

function isEmailNotConfirmed(error: AuthError) {
  return error.code === "email_not_confirmed" || /email not confirmed/i.test(error.message);
}

function isExistingAccountError(error: AuthError) {
  if (error.code === "user_already_exists" || error.code === "email_exists") return true;
  return /already (registered|exists)/i.test(error.message);
}

function mapAuthError(error: AuthError, t: Translate): string {
  const copy = authCopy(t);
  if (isNetworkFailure(error)) return copy.network;
  if (isExistingAccountError(error)) return copy.alreadyRegistered;
  if (error.code === "weak_password") return copy.weakPassword;
  if (error.code === "email_address_invalid") return copy.invalidEmail;
  if (
    error.status === 429 ||
    error.code === "over_request_rate_limit" ||
    error.code === "over_email_send_rate_limit"
  ) {
    return copy.rateLimited;
  }
  if (isEmailNotConfirmed(error)) return copy.unconfirmed;
  if (
    error.code === "invalid_credentials" ||
    error.code === "user_not_found" ||
    error.code === "invalid_grant" ||
    (error.status === 400 && /invalid login credentials/i.test(error.message))
  ) {
    return copy.wrongCredentials;
  }
  return copy.generic;
}

function validateCredentials(
  mode: EmailAuthMode,
  email: string,
  password: string,
  confirmPassword: string,
  t: Translate,
): string | null {
  const copy = authCopy(t);
  if (!EMAIL_PATTERN.test(email)) return copy.invalidEmail;
  if (!password) return copy.wrongCredentials;
  if (mode === "signup") {
    if (password.length < MIN_PASSWORD_LENGTH) return copy.passwordTooShort;
    if (password !== confirmPassword) return copy.passwordMismatch;
  }
  return null;
}

async function confirmLegacyAccount(
  email: string,
  password: string,
  timeoutMs: number,
): Promise<boolean> {
  try {
    const response = await fetch("/api/auth/confirm-account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(Math.max(1_000, timeoutMs)),
    });
    if (!response.ok) return false;
    const payload = (await response.json()) as { ok?: boolean };
    return payload.ok === true;
  } catch {
    return false;
  }
}

export type EmailAuthInput = {
  mode: EmailAuthMode;
  email: string;
  password: string;
  confirmPassword?: string;
};

export type EmailAuthOptions = {
  timeoutMs?: number;
  signupClient?: Pick<SupabaseClient, "auth"> | null;
};

type SignUpResult = Awaited<ReturnType<SupabaseClient["auth"]["signUp"]>>;
type SignInResult = Awaited<ReturnType<SupabaseClient["auth"]["signInWithPassword"]>>;

export async function submitEmailAuth(
  client: SupabaseClient,
  input: EmailAuthInput,
  t: Translate,
  options: EmailAuthOptions = {},
): Promise<EmailAuthOutcome> {
  const copy = authCopy(t);
  const email = input.email.trim().toLowerCase();
  const password = input.password;
  const invalid = validateCredentials(input.mode, email, password, input.confirmPassword ?? "", t);
  if (invalid) return { status: "error", message: invalid };

  const deadline = Date.now() + (options.timeoutMs ?? AUTH_REQUEST_TIMEOUT_MS);
  const remaining = () => deadline - Date.now();

  if (input.mode === "signup") {
    const signupClient = options.signupClient ?? createEmailSignupClient();
    if (!signupClient) return { status: "error", message: copy.unavailable };

    let result: SignUpResult | TimedOut;
    try {
      result = await withTimeout(signupClient.auth.signUp({ email, password }), remaining());
    } catch (thrown) {
      return { status: "error", message: isNetworkFailure(thrown) ? copy.network : copy.generic };
    }
    if (result === TIMED_OUT) return { status: "timeout", email, message: copy.slowSignUp };

    const { data, error } = result;
    if (error) {
      if (isExistingAccountError(error)) {
        return { status: "existing-account", email, message: copy.alreadyRegistered };
      }
      return { status: "error", message: mapAuthError(error, t) };
    }
    // Supabase hides existing emails behind a fake user with no identities.
    if (data.user && data.user.identities?.length === 0) {
      return { status: "existing-account", email, message: copy.alreadyRegistered };
    }
    // Any session returned by the throwaway signup client is discarded with it,
    // so there is no signOut() round-trip before the explicit sign-in step.
    return { status: "signed-up", email };
  }

  let attempt: SignInResult | TimedOut;
  try {
    attempt = await withTimeout(client.auth.signInWithPassword({ email, password }), remaining());
  } catch (thrown) {
    return { status: "error", message: isNetworkFailure(thrown) ? copy.network : copy.generic };
  }
  if (attempt === TIMED_OUT) return { status: "timeout", email, message: copy.slowSignIn };
  if (!attempt.error) return { status: "signed-in" };

  if (isEmailNotConfirmed(attempt.error)) {
    // Supabase reports email_not_confirmed only after the password is verified,
    // so legacy accounts created before confirmation was turned off can be confirmed safely.
    if (remaining() <= 0) return { status: "timeout", email, message: copy.slowSignIn };
    if (await confirmLegacyAccount(email, password, remaining())) {
      let retry: SignInResult | TimedOut;
      try {
        retry = await withTimeout(client.auth.signInWithPassword({ email, password }), remaining());
      } catch (thrown) {
        return { status: "error", message: isNetworkFailure(thrown) ? copy.network : copy.generic };
      }
      if (retry === TIMED_OUT) return { status: "timeout", email, message: copy.slowSignIn };
      if (!retry.error) return { status: "signed-in" };
      return { status: "error", message: copy.unconfirmed };
    }
  }
  return { status: "error", message: mapAuthError(attempt.error, t) };
}
