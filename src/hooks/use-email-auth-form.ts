import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useLanguage } from "@/lib/i18n";
import { AUTH_SLOW_NETWORK_HINT_MS, submitEmailAuth, type EmailAuthMode } from "@/lib/email-auth";

export function useEmailAuthForm(client: SupabaseClient | null) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<EmailAuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [slowNetwork, setSlowNetwork] = useState(false);
  const [createdEmail, setCreatedEmail] = useState<string | null>(null);
  const [focusPassword, setFocusPassword] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    if (!busy) {
      setSlowNetwork(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowNetwork(true), AUTH_SLOW_NETWORK_HINT_MS);
    return () => window.clearTimeout(timer);
  }, [busy]);

  function changeMode(nextMode: EmailAuthMode) {
    if (submitting.current) return;
    setMode(nextMode);
    setPassword("");
    setConfirmPassword("");
    setError("");
    setCreatedEmail(null);
    setFocusPassword(false);
  }

  function toggleMode() {
    changeMode(mode === "signup" ? "signin" : "signup");
  }

  function continueToSignIn() {
    setCreatedEmail(null);
    setMode("signin");
    setPassword("");
    setConfirmPassword("");
    setError("");
    setFocusPassword(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setError("");
    if (!client) {
      setError(
        t(
          "Account service is temporarily unavailable. Please try again later.",
          "အကောင့်ဝန်ဆောင်မှုကို ယာယီ မရနိုင်ပါ။ နောက်မှ ထပ်စမ်းပါ။",
        ),
      );
      return;
    }

    submitting.current = true;
    setBusy(true);
    setFocusPassword(false);
    try {
      const outcome = await submitEmailAuth(client, { mode, email, password, confirmPassword }, t);
      if (outcome.status === "signed-in") {
        setPassword("");
        setConfirmPassword("");
        return;
      }
      if (outcome.status === "signed-up") {
        setMode("signin");
        setEmail(outcome.email);
        setPassword("");
        setConfirmPassword("");
        setCreatedEmail(outcome.email);
        return;
      }
      if (outcome.status === "existing-account") {
        setMode("signin");
        setEmail(outcome.email);
        setPassword("");
        setConfirmPassword("");
      }
      setError(outcome.message);
    } catch {
      setError(
        t(
          "We could not complete that request. Check your details and try again shortly.",
          "ထိုတောင်းဆိုမှုကို မပြီးမြောက်နိုင်ပါ။ အချက်အလက်များကို စစ်ပြီး ခဏအကြာ ထပ်စမ်းပါ။",
        ),
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return {
    mode,
    email,
    password,
    confirmPassword,
    error,
    busy,
    slowNetwork,
    createdEmail,
    focusPassword,
    setEmail,
    setPassword,
    setConfirmPassword,
    changeMode,
    toggleMode,
    continueToSignIn,
    submit,
  };
}
