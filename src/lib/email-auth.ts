import type { AuthError, SupabaseClient } from "@supabase/supabase-js";

export type EmailAuthMode = "signin" | "signup";
export type Translate = (english: string, burmese: string) => string;

export type EmailAuthOutcome =
  | { status: "signed-in" }
  | { status: "signed-up"; email: string }
  | { status: "existing-account"; email: string; message: string }
  | { status: "error"; message: string };

export const MIN_PASSWORD_LENGTH = 8;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
    generic: t(
      "We could not complete that request. Check your details and try again.",
      "ထိုတောင်းဆိုမှုကို မပြီးမြောက်နိုင်ပါ။ အချက်အလက်များကို စစ်ပြီး ထပ်စမ်းပါ။",
    ),
  };
}

export function signUpSuccessMessage(t: Translate) {
  return t(
    "Sign up successful. Sign in with your email and password.",
    "Sign up အောင်မြင်ပါသည်။ သင့်အီးမေးလ်နှင့် စကားဝှက်ဖြင့် Sign in ဝင်ပါ။",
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

async function confirmLegacyAccount(email: string, password: string): Promise<boolean> {
  try {
    const response = await fetch("/api/auth/confirm-account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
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

export async function submitEmailAuth(
  client: SupabaseClient,
  input: EmailAuthInput,
  t: Translate,
): Promise<EmailAuthOutcome> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;
  const invalid = validateCredentials(input.mode, email, password, input.confirmPassword ?? "", t);
  if (invalid) return { status: "error", message: invalid };

  if (input.mode === "signup") {
    const { data, error } = await client.auth.signUp({ email, password });
    if (error) {
      if (isExistingAccountError(error)) {
        return { status: "existing-account", email, message: authCopy(t).alreadyRegistered };
      }
      return { status: "error", message: mapAuthError(error, t) };
    }
    // Supabase hides existing emails behind a fake user with no identities.
    if (data.user && data.user.identities?.length === 0) {
      return { status: "existing-account", email, message: authCopy(t).alreadyRegistered };
    }
    // New accounts always go through an explicit sign in right after sign up.
    if (data.session) await client.auth.signOut();
    return { status: "signed-up", email };
  }

  const attempt = await client.auth.signInWithPassword({ email, password });
  if (!attempt.error) return { status: "signed-in" };

  if (isEmailNotConfirmed(attempt.error)) {
    // Supabase reports email_not_confirmed only after the password is verified,
    // so legacy accounts created before confirmation was turned off can be confirmed safely.
    if (await confirmLegacyAccount(email, password)) {
      const retry = await client.auth.signInWithPassword({ email, password });
      if (!retry.error) return { status: "signed-in" };
      return { status: "error", message: authCopy(t).unconfirmed };
    }
  }
  return { status: "error", message: mapAuthError(attempt.error, t) };
}
