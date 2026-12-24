import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  Check,
  CircleAlert,
  Clock3,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import type { Json, ScannerSignalRow } from "@/lib/supabase";
import { getSupabaseClient } from "@/lib/supabase";
import {
  isScannerScanTimeframe,
  timeframeSeconds,
  type ScannerAnalysis,
  type ScannerScanResponse,
  type ScannerTimeframe,
} from "@/lib/scanner-analysis";
import { evaluateScreenshotCzt, type ScreenshotEstimateMeta } from "@/lib/screenshot-czt";
import { ScannerScanOverlay } from "@/components/scanner-scan-overlay";
import { ScannerResultCard } from "@/components/scanner-result";
import { useLanguage } from "@/lib/i18n";

const supabase = getSupabaseClient();

type ScreenshotQuota = {
  limit: number;
  used: number;
  remaining: number;
  resetAt?: string;
};
type ScanResponse = ScannerScanResponse & {
  screenshot?: ScreenshotEstimateMeta;
  screenshotQuota?: ScreenshotQuota;
};
type ScannerMode = "automated" | "screenshot";
type SignalOutcome = ScannerSignalRow["outcome"];
type SubscriptionStatus = {
  active: boolean;
  status: string;
  plan: string | null;
  expiresAt: string | null;
  screenshotQuota?: ScreenshotQuota;
};
type ScanAttempt = {
  attemptId: string;
  mode: ScannerMode;
  startedAt: string;
  state: "running" | "completed" | "blocked" | "failed";
  message: string;
};

const money = (value: number | null | undefined) =>
  typeof value === "number"
    ? new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
        value,
      )
    : "—";
const dateTime = (value: string) =>
  new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export function ScannerConsole({ timeframe = "15M" }: { timeframe?: ScannerTimeframe }) {
  const queryClient = useQueryClient();
  const { t, language } = useLanguage();
  const scanAvailable = isScannerScanTimeframe(timeframe);
  const automatedDisabledCopy = t(
    "Automated scan is disabled on 1M, 3M and 5M. Use Screenshot scan, or choose 15M or higher to scan with DELAYED data.",
    "1M, 3M နှင့် 5M တွင် အလိုအလျောက် scan ပိတ်ထားသည်။ Screenshot scan ကို သုံးပါ၊ သို့မဟုတ် 15M သို့မဟုတ် အထက်ကို ရွေးပြီး DELAYED data ဖြင့် scan လုပ်ပါ။",
  );
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authError, setAuthError] = useState("");
  const [mode, setMode] = useState<ScannerMode>(
    isScannerScanTimeframe(timeframe) ? "automated" : "screenshot",
  );
  const [lastScanTimeframe, setLastScanTimeframe] = useState<ScannerTimeframe>(timeframe);
  const [cvdBias, setCvdBias] = useState<"bullish" | "bearish" | "neutral">("neutral");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [fileError, setFileError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [savedResultAt, setSavedResultAt] = useState<string | null>(null);
  const [lastAttempt, setLastAttempt] = useState<ScanAttempt | null>(null);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [overlayKey, setOverlayKey] = useState(0);
  const [confirmedResult, setConfirmedResult] = useState<ScanResponse | null>(null);
  const [confirmPriceInput, setConfirmPriceInput] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const [clock, setClock] = useState(() => Date.now());
  const lastAutoWindow = useRef("");
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      setAuthError(
        "Supabase client settings are unavailable. Check the project environment variables.",
      );
      return;
    }
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
      setAuthError("");
      setAuthMessage("");
      void queryClient.invalidateQueries({ queryKey: ["scanner-signals"] });
      void queryClient.invalidateQueries({ queryKey: ["scanner-subscription-status"] });
    });
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [queryClient]);

  useEffect(() => {
    lastAutoWindow.current = "";
    setMode(isScannerScanTimeframe(timeframe) ? "automated" : "screenshot");
    setOverlayOpen(false);
    setConfirmedResult(null);
    setConfirmPriceInput("");
    setConfirmError("");
    setSaveError("");
    setSavedResultAt(null);
    setLastAttempt(null);
  }, [timeframe]);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const history = useQuery({
    queryKey: ["scanner-signals", session?.user.id],
    enabled: Boolean(session?.user.id && supabase),
    queryFn: async () => {
      if (!supabase || !session?.user.id) return [];
      const { data, error } = await supabase
        .from("scanner_signals")
        .select("*")
        .eq("user_id", session.user.id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data;
    },
  });

  const subscriptionStatusQuery = useQuery({
    queryKey: ["scanner-subscription-status", session?.user.id],
    enabled: Boolean(session?.user.id && supabase),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: "always",
    refetchInterval: 30_000,
    queryFn: async (): Promise<SubscriptionStatus> => {
      if (!supabase) throw new Error("Supabase client settings are unavailable.");
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (!accessToken) throw new Error("Sign in again to check scanner access.");
      const response = await fetch("/api/scanner/analyze", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(6_000),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        subscription?: SubscriptionStatus;
        screenshotQuota?: ScreenshotQuota;
        error?: string;
      };
      if (!response.ok || !payload.subscription)
        throw new Error(payload.error ?? "Subscription status is unavailable.");
      return {
        ...payload.subscription,
        ...(payload.screenshotQuota ? { screenshotQuota: payload.screenshotQuota } : {}),
      };
    },
  });

  const scanMutation = useMutation({
    mutationFn: async ({
      scanMode,
      timeframe,
      screenshot,
      selectedCvdBias,
      attemptId,
    }: {
      scanMode: ScannerMode;
      timeframe?: ScannerTimeframe;
      screenshot?: File;
      selectedCvdBias?: "bullish" | "bearish" | "neutral";
      attemptId: string;
    }) => {
      if (!supabase) throw new Error("Scanner storage is not configured.");
      const { data: authData } = await supabase.auth.getSession();
      const accessToken = authData.session?.access_token;
      if (!accessToken) throw new Error("Sign in before running a scan.");
      const form = new FormData();
      form.set(
        "payload",
        JSON.stringify({
          mode: scanMode,
          ...(timeframe ? { timeframe } : {}),
          ...(scanMode === "screenshot" && selectedCvdBias ? { cvdBias: selectedCvdBias } : {}),
          language,
        }),
      );
      if (screenshot) form.set("image", screenshot, screenshot.name);
      const controller = new AbortController();
      const timeoutMs = scanMode === "screenshot" ? 60_000 : 12_000;
      const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch("/api/scanner/analyze", {
          method: "POST",
          cache: "no-store",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "X-Scanner-Attempt-Id": attemptId,
          },
          body: form,
          signal: controller.signal,
        });
        const payload = (await response.json().catch(() => ({}))) as ScanResponse & {
          error?: string;
          errorMy?: string;
          reason?: string;
          attemptId?: string;
        };
        if (!response.ok) {
          const reason = payload.reason ?? "Scan request failed.";
          const localized = language === "my" ? (payload.errorMy ?? payload.error) : payload.error;
          const error = new Error(
            language === "my"
              ? (localized ?? reason)
              : localized
                ? `${reason} — ${localized}`
                : reason,
          ) as Error & { attemptId?: string };
          error.attemptId = payload.attemptId ?? attemptId;
          throw error;
        }
        return payload as ScanResponse;
      } catch (error) {
        if (controller.signal.aborted) {
          throw new Error(
            scanMode === "screenshot"
              ? "Screenshot scan timed out while waiting for AI vision. No signal was issued."
              : "Scan request timed out after 12 seconds.",
          );
        }
        throw error;
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    onMutate: (variables) => {
      setConfirmedResult(null);
      setConfirmError("");
      setLastAttempt({
        attemptId: variables.attemptId,
        mode: variables.scanMode,
        startedAt: new Date().toISOString(),
        state: "running",
        message:
          variables.scanMode === "screenshot"
            ? "AI vision is reading the screenshot; only visible symbol, timeframe, candles and price are transcribed."
            : "Scan request is being checked against live access and data gates.",
      });
    },
    onSuccess: (result, variables) => {
      setSaveError("");
      setSavedResultAt(null);
      setConfirmedResult(null);
      setConfirmError("");
      setConfirmPriceInput(
        result.screenshot?.readPrice != null ? String(result.screenshot.readPrice) : "",
      );
      setLastAttempt({
        attemptId: result.attemptId ?? variables.attemptId,
        mode: variables.scanMode,
        startedAt: result.checkedAt,
        state: result.verdict === "WAIT" ? "blocked" : "completed",
        message: result.reason,
      });
      if (variables.scanMode === "screenshot") {
        void queryClient.invalidateQueries({ queryKey: ["scanner-subscription-status"] });
      }
    },
    onError: (error: Error & { attemptId?: string }, variables) => {
      setLastAttempt({
        attemptId: error.attemptId ?? variables.attemptId,
        mode: variables.scanMode,
        startedAt: new Date().toISOString(),
        state: "failed",
        message: error.message,
      });
      void queryClient.invalidateQueries({ queryKey: ["scanner-subscription-status"] });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (result: ScanResponse) => {
      if (!supabase) throw new Error("Scanner storage is not configured.");
      if (result.screenshot) {
        if (!result.screenshot.priceConfirmed) {
          throw new Error("Confirm the AI-read price before saving this Screenshot estimate.");
        }
        if (Date.now() >= Date.parse(result.screenshot.expiresAt)) {
          throw new Error(
            "This Screenshot estimate has expired after 2 candles. Run a fresh Screenshot scan.",
          );
        }
      }
      const { data: authData } = await supabase.auth.getSession();
      const userId = authData.session?.user.id;
      if (!userId) throw new Error("Sign in before saving a signal.");
      const { error } = await supabase.from("scanner_signals").insert({
        user_id: userId,
        mode: result.mode,
        verdict: result.verdict,
        confidence: result.confidence,
        entry: result.levels.entry,
        stop_loss: result.levels.stopLoss,
        take_profit: result.levels.takeProfit,
        risk_reward: result.levels.riskReward,
        outcome: "Open",
        mentor_note: result.mentorBurmese ?? result.mentorNote,
        analysis: JSON.parse(JSON.stringify(result)) as Json,
      });
      if (error) throw new Error("Signal could not be saved. Check your connection and try again.");
      return { result, userId };
    },
    onSuccess: async ({ result, userId }) => {
      setSaveError("");
      setSavedResultAt(result.checkedAt);
      await queryClient.invalidateQueries({ queryKey: ["scanner-signals", userId] });
    },
    onError: (error: Error) => setSaveError(error.message),
  });

  const resetScanMutation = useRef(scanMutation.reset);
  resetScanMutation.current = scanMutation.reset;
  useEffect(() => {
    resetScanMutation.current();
  }, [timeframe]);

  const activeResult = confirmedResult ?? scanMutation.data ?? null;
  const estimateExpiresAt = activeResult?.screenshot?.expiresAt ?? null;

  useEffect(() => {
    if (!estimateExpiresAt) return;
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [estimateExpiresAt]);

  const estimateRemainingMs =
    estimateExpiresAt === null ? null : Math.max(0, Date.parse(estimateExpiresAt) - clock);
  const estimateExpired = estimateRemainingMs !== null && estimateRemainingMs <= 0;

  const triggerScan = scanMutation.mutate;
  const scanPending = scanMutation.isPending;

  useEffect(() => {
    if (
      !isScannerScanTimeframe(timeframe) ||
      mode !== "automated" ||
      !session ||
      !autoEnabled ||
      !subscriptionStatusQuery.data?.active
    )
      return;
    const intervalMs = timeframeSeconds[timeframe] * 1000;
    const graceMs = Math.min(15_000, intervalMs / 5);
    const tickMs = Math.min(5_000, Math.max(1_000, Math.floor(intervalMs / 12)));
    const timer = window.setInterval(() => {
      const now = Date.now();
      const windowStart = Math.floor(now / intervalMs) * intervalMs;
      if (now - windowStart > graceMs) return;
      const windowKey = `${timeframe}:${new Date(windowStart).toISOString()}`;
      if (lastAutoWindow.current === windowKey || scanPending) return;
      lastAutoWindow.current = windowKey;
      triggerScan({ scanMode: "automated", timeframe, attemptId: crypto.randomUUID() });
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [
    session,
    autoEnabled,
    mode,
    scanPending,
    subscriptionStatusQuery.data?.active,
    triggerScan,
    timeframe,
  ]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    setAuthMessage("");
    if (!supabase) {
      setAuthError(
        t(
          "Supabase client settings are unavailable. Check the project environment variables.",
          "Supabase ဆက်တင်များ မရနိုင်ပါ။ Project environment variables ကို စစ်ဆေးပါ။",
        ),
      );
      return;
    }
    if (authMode === "signup" && password.length < 8) {
      setAuthError(
        t("Password must be at least 8 characters long.", "စကားဝှက်သည် အနည်းဆုံး 8 လုံး ရှိရမည်။"),
      );
      return;
    }
    if (authMode === "signup" && password !== confirmPassword) {
      setAuthError(
        t(
          "Passwords do not match. Please enter the same password in both fields.",
          "စကားဝှက်များ မတူပါ။ နှစ်ခုလုံးတွင် တူညီသော စကားဝှက်ကို ထည့်ပါ။",
        ),
      );
      return;
    }
    try {
      const { data, error } =
        authMode === "signin"
          ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
          : await supabase.auth.signUp({ email: email.trim(), password });
      if (error) {
        const messages: Record<string, string> = {
          invalid_credentials: t(
            "Email or password is incorrect.",
            "အီးမေးလ် သို့မဟုတ် စကားဝှက် မှားနေသည်။",
          ),
          user_not_found: t(
            "Email or password is incorrect.",
            "အီးမေးလ် သို့မဟုတ် စကားဝှက် မှားနေသည်။",
          ),
          email_not_confirmed: t(
            "This email is not confirmed. Ask the admin to disable Confirm email in Supabase Auth settings or confirm the address in the Supabase dashboard.",
            "ဤအီးမေးလ်ကို အတည်ပြုမထားပါ။ Admin ကို Confirm email ပိတ်ရန် သို့မဟုတ် Supabase dashboard တွင် အတည်ပြုရန် ပြောပါ။",
          ),
          weak_password: t(
            "Choose a stronger password with at least 8 characters.",
            "အနည်းဆုံး 8 လုံးပါသော ပိုမိုခိုင်မာသည့် စကားဝှက်ကို ရွေးပါ။",
          ),
          email_address_invalid: t(
            "Enter a valid email address.",
            "မှန်ကန်သော အီးမေးလ်လိပ်စာ ထည့်ပါ။",
          ),
          over_request_rate_limit: t(
            "Too many attempts. Wait a moment before trying again.",
            "ကြိုးစားမှု များလွန်းသည်။ ခဏစောင့်ပြီး ထပ်စမ်းပါ။",
          ),
        };
        setAuthError(
          messages[error.code ?? ""] ??
            t(
              "Authentication could not be completed. Check your details and try again.",
              "အတည်ပြုခြင်း မပြီးမြောက်နိုင်ပါ။ အချက်အလက်များကို စစ်ဆေးပြီး ထပ်စမ်းပါ။",
            ),
        );
        return;
      }
      if (authMode === "signup" && !data.session) {
        setAuthMessage(
          t(
            "Account created, but Supabase email confirmation prevented sign-in. Ask the admin to disable Confirm email in Supabase Auth settings or confirm the address in the Supabase dashboard.",
            "အကောင့်ဖန်တီးပြီးပါပြီ၊ သို့သော် Supabase email confirmation ကြောင့် sign in မဝင်နိုင်ပါ။ Admin ကို Confirm email ပိတ်ရန် သို့မဟုတ် Supabase dashboard တွင် အတည်ပြုရန် ပြောပါ။",
          ),
        );
      }
    } catch {
      setAuthError(
        t(
          "Authentication could not be completed. Check your details and try again.",
          "အတည်ပြုခြင်း မပြီးမြောက်နိုင်ပါ။ အချက်အလက်များကို စစ်ဆေးပြီး ထပ်စမ်းပါ။",
        ),
      );
    }
  }

  function chooseFile(selected?: File) {
    if (!selected) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(selected.type)) {
      setFile(null);
      setFileError(t("Choose a PNG, JPG or WebP image.", "PNG, JPG သို့မဟုတ် WebP ပုံကို ရွေးပါ။"));
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setFile(null);
      setFileError(t("Choose an image smaller than 10 MB.", "10 MB အောက် ပုံကို ရွေးပါ။"));
      return;
    }
    setFileError("");
    setConfirmError("");
    setConfirmedResult(null);
    setConfirmPriceInput("");
    scanMutation.reset();
    setLastAttempt(null);
    setFile(selected);
  }

  function startMarketScan() {
    setSaveError("");
    if (!scanAvailable) {
      setSaveError(automatedDisabledCopy);
      return;
    }
    scanMutation.reset();
    setOverlayKey((key) => key + 1);
    setOverlayOpen(true);
    setLastScanTimeframe(timeframe);
    scanMutation.mutate({ scanMode: "automated", timeframe, attemptId: crypto.randomUUID() });
  }

  function retryOverlayScan() {
    setSaveError("");
    if (!scanAvailable) {
      setOverlayOpen(false);
      setSaveError(automatedDisabledCopy);
      return;
    }
    scanMutation.reset();
    setOverlayKey((key) => key + 1);
    setLastScanTimeframe(timeframe);
    scanMutation.mutate({ scanMode: "automated", timeframe, attemptId: crypto.randomUUID() });
  }

  function closeOverlay() {
    setOverlayOpen(false);
    window.setTimeout(() => {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 140);
  }

  function runScan(scanMode: ScannerMode) {
    setSaveError("");
    if (scanMode === "automated") {
      if (!scanAvailable) {
        setSaveError(automatedDisabledCopy);
        return;
      }
      startMarketScan();
      return;
    }
    if (!file) {
      setFileError(
        t(
          "Select a fresh TradingView screenshot before running a Screenshot scan.",
          "Screenshot scan မလုပ်မီ TradingView screenshot အသစ်ကို ရွေးပါ။",
        ),
      );
      return;
    }
    setFileError("");
    setSaveError("");
    setConfirmError("");
    setConfirmedResult(null);
    scanMutation.reset();
    scanMutation.mutate({
      scanMode: "screenshot",
      timeframe,
      screenshot: file,
      selectedCvdBias: cvdBias,
      attemptId: crypto.randomUUID(),
    });
  }

  function chooseMode(nextMode: ScannerMode) {
    if (nextMode === mode) return;
    if (nextMode === "automated" && !scanAvailable) return;
    setMode(nextMode);
    setFileError("");
    setSaveError("");
    setConfirmError("");
    setConfirmedResult(null);
    setConfirmPriceInput("");
    setSavedResultAt(null);
    setLastAttempt(null);
    setOverlayOpen(false);
    scanMutation.reset();
  }

  function confirmReadPrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const base = scanMutation.data;
    if (!base?.screenshot) return;
    const price = Number(confirmPriceInput);
    if (!Number.isFinite(price) || price <= 0) {
      setConfirmError(
        t(
          "Enter the latest price shown on your chart.",
          "သင့် chart တွင် မြင်ရသော နောက်ဆုံးဈေးကို ထည့်ပါ။",
        ),
      );
      return;
    }
    const evaluated = evaluateScreenshotCzt({
      read: base.screenshot.read,
      requestedTimeframe: base.screenshot.requestedTimeframe,
      now: new Date(base.checkedAt),
      ...(base.context.cvdBias ? { cvdBias: base.context.cvdBias } : {}),
      confirmedPrice: price,
    });
    setConfirmError("");
    setConfirmPriceInput(price.toFixed(2));
    setConfirmedResult({
      ...evaluated,
      ...(base.attemptId ? { attemptId: base.attemptId } : {}),
    });
  }

  async function updateOutcome(row: ScannerSignalRow, outcome: SignalOutcome) {
    if (!supabase || !session) return;
    const { error } = await supabase
      .from("scanner_signals")
      .update({ outcome })
      .eq("id", row.id)
      .eq("user_id", session.user.id);
    if (error) setSaveError(`Could not update this outcome: ${error.message}`);
    else await queryClient.invalidateQueries({ queryKey: ["scanner-signals", session.user.id] });
  }

  async function updateNote(row: ScannerSignalRow, note: string) {
    if (!supabase || !session || note === row.mentor_note) return;
    const { error } = await supabase
      .from("scanner_signals")
      .update({ mentor_note: note.slice(0, 500) })
      .eq("id", row.id)
      .eq("user_id", session.user.id);
    if (error) setSaveError(`Could not save this note: ${error.message}`);
    else await queryClient.invalidateQueries({ queryKey: ["scanner-signals", session.user.id] });
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setAutoEnabled(false);
  }

  if (!authReady) {
    return (
      <section className="glass scanner-auth-card scanner-loading">
        <LoaderCircle size={18} className="spin" />{" "}
        {t("Restoring secure session", "လုံခြုံသော session ပြန်လည်ရယူနေသည်")}
      </section>
    );
  }

  if (!session) {
    return (
      <section className="glass scanner-auth-card">
        <div className="scanner-auth-mark">
          <LockKeyhole size={19} />
        </div>
        <div className="eyebrow">{t("PRIVATE SIGNAL HISTORY", "ကိုယ်ပိုင် signal မှတ်တမ်း")}</div>
        <h2>{t("Sign in to your scanner", "သင့် scanner သို့ ဝင်ရန် sign in လုပ်ပါ")}</h2>
        <p>
          {t(
            "Use your DELTA VAULT account to run scans and keep your notes and outcomes private.",
            "Scan လုပ်ရန်နှင့် သင့်မှတ်စုများကို ကိုယ်ပိုင်ထားရန် DELTA VAULT အကောင့်ကို သုံးပါ။",
          )}
        </p>
        <form className="scanner-auth-form" onSubmit={submitAuth}>
          <label htmlFor="scanner-email">{t("Email", "အီးမေးလ်")}</label>
          <input
            id="scanner-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label htmlFor="scanner-password">{t("Password", "စကားဝှက်")}</label>
          <input
            id="scanner-password"
            type="password"
            autoComplete={authMode === "signin" ? "current-password" : "new-password"}
            minLength={8}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {authMode === "signup" && (
            <>
              <label htmlFor="scanner-confirm-password">
                {t("Confirm password", "စကားဝှက် ထပ်မံထည့်ပါ")}
              </label>
              <input
                id="scanner-confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </>
          )}
          {authError && (
            <p className="scanner-inline-error" role="alert">
              {authError}
            </p>
          )}
          {authMessage && (
            <p className="scanner-inline-success" role="status">
              {authMessage}
            </p>
          )}
          <button className="primary-button scanner-submit" type="submit">
            {authMode === "signin"
              ? t("Sign in", "Sign in")
              : t("Create account", "အကောင့်ဖန်တီးရန်")}
          </button>
        </form>
        <button
          className="scanner-text-button"
          type="button"
          onClick={() => {
            setAuthMode(authMode === "signin" ? "signup" : "signin");
            setAuthError("");
            setAuthMessage("");
          }}
        >
          {authMode === "signin"
            ? t("New to DELTA VAULT? Create an account", "DELTA VAULT အသစ်လား? အကောင့်ဖန်တီးပါ")
            : t("Already registered? Sign in", "အကောင့်ရှိပြီးလား? Sign in လုပ်ပါ")}
        </button>
        <div className="scanner-auth-foot">
          <ShieldCheck size={14} />{" "}
          {t(
            "Row-level security isolates each account's signals.",
            "Account တစ်ခုချင်းစီ၏ signal များကို row-level security ဖြင့် သီးခြားထားသည်။",
          )}
        </div>
      </section>
    );
  }

  const result = activeResult;
  const rows = history.data ?? [];
  const screenshot = result?.screenshot ?? null;
  const screenshotReadPrice = screenshot?.readPrice ?? null;
  const runDisabled = scanMutation.isPending || (mode === "automated" && !scanAvailable);
  const canConfirmPrice = Boolean(screenshot) && !screenshot?.priceConfirmed && !estimateExpired;
  const remainingLabel =
    estimateRemainingMs === null
      ? null
      : `${Math.floor(estimateRemainingMs / 60_000)}:${String(
          Math.floor((estimateRemainingMs % 60_000) / 1_000),
        ).padStart(2, "0")}`;

  return (
    <div className="scanner-workspace">
      <section className="scanner-toolbar glass">
        <div>
          <span className="scanner-kicker">
            <Activity size={13} /> XAUUSD · {timeframe} STRUCTURE
          </span>
          <p className="caption">
            {t("Signed in as", "အကောင့်ဝင်ထားသူ")}{" "}
            <strong className="scanner-email">{session.user.email}</strong>
          </p>
        </div>
        <div className="scanner-toolbar-actions">
          {scanAvailable && mode === "automated" && (
            <label className="scanner-auto-toggle">
              <input
                type="checkbox"
                checked={autoEnabled}
                onChange={(event) => setAutoEnabled(event.target.checked)}
              />
              <span>
                {t(
                  `Auto scan each ${timeframe} close · DELAYED data`,
                  `${timeframe} candle ပိတ်တိုင်း အလိုအလျောက် scan · DELAYED data`,
                )}
              </span>
            </label>
          )}
          <button
            type="button"
            className="icon-button scanner-signout"
            onClick={signOut}
            aria-label={t("Sign out", "Sign out လုပ်ရန်")}
          >
            <LogOut size={16} />
          </button>
        </div>
      </section>

      <SubscriptionStatusPanel
        status={subscriptionStatusQuery.data}
        loading={subscriptionStatusQuery.isLoading}
        error={subscriptionStatusQuery.error}
      />

      <div className="scanner-layout">
        <div className="scanner-primary-column">
          <section className="glass scanner-mode-card">
            <div className="scanner-section-head">
              <div>
                <span className="eyebrow">
                  CZT · RULE-BASED ENGINE ·{" "}
                  {scanAvailable
                    ? t("DELAYED data", "DELAYED data")
                    : t("SCREENSHOT SCAN", "SCREENSHOT SCAN")}
                </span>
                <h2>{t("Run a disciplined scan", "စည်းကမ်းရှိစွာ scan လုပ်ပါ")}</h2>
              </div>
              <span className="scanner-private">
                <LockKeyhole size={12} /> {t("ACCOUNT PRIVATE", "အကောင့်တွင်သာ")}
              </span>
            </div>
            {!scanAvailable && (
              <div className="scanner-live-required" role="status">
                <CircleAlert size={17} aria-hidden="true" />
                <div>
                  <strong>
                    {t(
                      "Automated scan off · Screenshot scan available",
                      "အလိုအလျောက် scan ပိတ် · Screenshot scan ရနိုင်သည်",
                    )}
                  </strong>
                  <p>
                    {t(
                      `Automated scan stays disabled on 1M, 3M and 5M. Upload a fresh TradingView ${timeframe} screenshot: AI vision reads the symbol, timeframe, candles and price levels, then applies only the CZT rules it can verify.`,
                      `1M, 3M နှင့် 5M တွင် အလိုအလျောက် scan ပိတ်ထားသည်။ TradingView ${timeframe} screenshot အသစ်ကို တင်ပါ — AI vision က symbol, timeframe, candle နှင့် ဈေးများကို ဖတ်ပြီး အတည်ပြုနိုင်သော CZT စည်းမျဉ်းများကိုသာ စစ်ဆေးသည်။`,
                    )}
                  </p>
                </div>
              </div>
            )}
            <div
              className="scanner-mode-switch"
              role="group"
              aria-label={t("Choose scan mode", "Scan မုဒ် ရွေးရန်")}
            >
              <button
                type="button"
                className={mode === "automated" ? "selected" : ""}
                aria-pressed={mode === "automated"}
                disabled={!scanAvailable}
                onClick={() => chooseMode("automated")}
              >
                <Activity size={15} /> {t("Automated scan", "အလိုအလျောက် scan")}
                {!scanAvailable && <small className="scanner-mode-off">OFF</small>}
              </button>
              <button
                type="button"
                className={mode === "screenshot" ? "selected" : ""}
                aria-pressed={mode === "screenshot"}
                onClick={() => chooseMode("screenshot")}
              >
                <ImagePlus size={15} /> {t("Screenshot scan", "Screenshot scan")}
              </button>
            </div>

            {mode === "screenshot" && (
              <div className="scanner-screenshot-flow">
                <div className="scanner-read-summary">
                  <div>
                    <span className="scanner-kicker">
                      <ScanLine size={13} /> {t("SCREENSHOT SCAN", "SCREENSHOT SCAN")}
                    </span>
                    <p>
                      {t(
                        `Google Gemini AI vision reads the symbol, timeframe, swing highs/lows, visible candles and price from one fresh TradingView screenshot, then shows trend, key levels, liquidity, what to wait for and a BUY/SELL/WAIT plan with Entry, SL, BE, TP and R:R (minimum 1:3). It must read XAUUSD on ${timeframe} to match this page; otherwise the result is WAIT.`,
                        `Google Gemini AI vision သည် TradingView screenshot အသစ်တစ်ခုမှ symbol, timeframe, swing highs/lows, candle များနှင့် ဈေးကို ဖတ်ပြီး လမ်းကြောင်း၊ အဓိက level များ၊ liquidity၊ စောင့်ရမည့်အချက်နှင့် Entry, SL, BE, TP, R:R (အနည်းဆုံး 1:3) ပါသော BUY/SELL/WAIT အစီအစဉ်ကို ပြသည်။ ဤစာမျက်နှာနှင့် ကိုက်ရန် XAUUSD နှင့် ${timeframe} ဖြစ်ရမည်၊ မဟုတ်ပါက WAIT ဖြစ်သည်။`,
                      )}
                    </p>
                  </div>
                  <label>
                    {t("CVD bias (optional conflict check)", "CVD bias (optional)")}
                    <select
                      value={cvdBias}
                      onChange={(event) => setCvdBias(event.target.value as typeof cvdBias)}
                    >
                      <option value="neutral">{t("Neutral / unknown", "Neutral / မသိ")}</option>
                      <option value="bullish">{t("Bullish", "Bullish")}</option>
                      <option value="bearish">{t("Bearish", "Bearish")}</option>
                    </select>
                  </label>
                </div>
                <div className="scanner-upload-row">
                  {preview ? (
                    <div className="scanner-image-preview">
                      <img
                        src={preview}
                        alt={t(
                          "Selected chart screenshot preview",
                          "ရွေးထားသော chart screenshot အစမ်းပြပုံ",
                        )}
                      />
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => {
                          setFile(null);
                          setFileError("");
                        }}
                        aria-label={t("Remove screenshot", "Screenshot ဖယ်ရှားရန်")}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ) : (
                    <div className="scanner-upload-note">
                      <Upload size={15} />
                      <span>
                        <strong>
                          {file?.name ??
                            t("No chart screenshot selected", "Chart screenshot မရွှေးထားပါ")}
                        </strong>
                        <small>
                          {t(
                            "Fresh TradingView screenshot · PNG, JPG or WebP · max 10 MB · sent only for this scan",
                            "TradingView screenshot အသစ် · PNG, JPG သို့မဟုတ် WebP · 10 MB အများဆုံး · ဤ scan အတွက်သာ ပို့သည်",
                          )}
                        </small>
                      </span>
                    </div>
                  )}
                  <label className="scanner-browse-button">
                    {t("Browse image", "ပုံရွှေးရန်")}
                    <input
                      className="sr-only"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(event: ChangeEvent<HTMLInputElement>) =>
                        chooseFile(event.target.files?.[0])
                      }
                    />
                  </label>
                </div>
                <p className="scanner-disclosure">
                  {t(
                    "Screenshot scan sends this image to the authenticated scanner endpoint for this request only. Google Gemini AI vision transcribes only what is legible: symbol, timeframe, swing highs/lows, visible candles and the latest price. Volume and prices are never invented; volume, CVD order flow, news and session are marked unverified. You must confirm the AI-read price. The result is labeled Screenshot estimate and expires after 2 candles. Each account has a daily Screenshot scan limit (20 per day, UTC).",
                    "Screenshot scan သည် ဤပုံကို authenticated scanner endpoint သို့ ဤတောင်းဆိုမှုအတွက်သာ ပို့သည်။ Google Gemini AI vision သည် မြင်နိုင်သော symbol, timeframe, swing highs/lows, candle များနှင့် နောက်ဆုံးဈေးကိုသာ ရေးမှတ်သည်။ Volume နှင့် ဈေးများကို ခန့်မှန်းမထည့်ပါ။ Volume, CVD order flow, သတင်းနှင့် session တို့ကို အတည်မပြုနိုင်ဟု မှတ်သားထားသည်။ AI ဖတ်ထားသော ဈေးကို သင်အတည်ပြုရမည်။ ရလဒ်ကို Screenshot estimate ဟု တံဆိပ်တပ်ပြီး candle ၂ ခုပြီးလျှင် သက်တမ်းကုန်သည်။ အကောင့်တစ်ခုလျှင် ယနေ့အတွက် Screenshot scan ကန့်သတ်ချက် (တစ်နေ့ ၂၀ ခု၊ UTC) ရှိသည်။",
                  )}
                </p>
              </div>
            )}

            {fileError && (
              <p className="scanner-inline-error" role="alert">
                {fileError}
              </p>
            )}
            {scanMutation.error && (
              <p className="scanner-inline-error" role="alert">
                {scanMutation.error.message}
              </p>
            )}
            {saveError && (
              <p className="scanner-inline-error" role="alert">
                {saveError}
              </p>
            )}
            <button
              className={`primary-button scanner-run-button ${mode === "automated" && !scanAvailable ? "live-required" : ""}`}
              type="button"
              disabled={runDisabled}
              onClick={() => runScan(mode)}
            >
              {mode === "automated" && !scanAvailable ? (
                <>
                  <CircleAlert size={15} />{" "}
                  {t(
                    `Automated scan off on ${timeframe}`,
                    `${timeframe} တွင် အလိုအလျောက် scan ပိတ်`,
                  )}
                </>
              ) : scanMutation.isPending ? (
                <>
                  <LoaderCircle size={15} className="spin" />{" "}
                  {mode === "screenshot"
                    ? t("AI vision reading screenshot…", "AI vision ဖြင့် screenshot ဖတ်နေသည်…")
                    : t("Evaluating gates…", "Gate များကို စစ်ဆေးနေသည်…")}
                </>
              ) : (
                <>
                  <ScanLine size={15} />{" "}
                  {mode === "screenshot"
                    ? t("Screenshot scan", "Screenshot scan")
                    : t(`Scan ${timeframe} Market`, `${timeframe} Market ကို Scan လုပ်ရန်`)}
                </>
              )}
            </button>
            <p className="scanner-schedule-note">
              <Clock3 size={13} />{" "}
              {mode === "screenshot"
                ? t(
                    `Screenshot estimate: confirm the read price, and the estimate expires after 2 × ${timeframe} candles. Automated scan stays off on 1M, 3M and 5M.`,
                    `Screenshot ခန့်မှန်းချက် — ဖတ်ထားသော ဈေးကို အတည်ပြုပါ၊ ${timeframe} candle ၂ ခုပြီးလျှင် သက်တမ်းကုန်သည်။ 1M, 3M နှင့် 5M တွင် အလိုအလျောက် scan ပိတ်ထားသည်။`,
                  )
                : t(
                    `Auto mode checks once per ${timeframe} candle close while this page is open. Data is delayed.`,
                    `ဤစာမျက်နှာ ဖွင့်ထားစဉ် ${timeframe} candle ပိတ်တိုင်းအလိုအလျောက် တစ်ကြိမ် စစ်ဆေးသည်။ Data နောက်ကျသည်။`,
                  )}
            </p>
          </section>

          {result && (
            <div ref={resultRef} className="scanner-result-anchor">
              {screenshot && (
                <section
                  className={`glass scanner-price-confirm ${screenshot.priceConfirmed ? "confirmed" : ""} ${estimateExpired ? "expired" : ""}`}
                  aria-live="polite"
                >
                  <div className="scanner-price-confirm-copy">
                    <span className="scanner-kicker">
                      <ShieldCheck size={13} />{" "}
                      {t("SCREENSHOT ESTIMATE · PRICE CHECK", "SCREENSHOT ESTIMATE · PRICE CHECK")}
                    </span>
                    <h3>{t("Confirm the AI-read price", "AI ဖတ်ထားသော ဈေးကို အတည်ပြုပါ")}</h3>
                    <p>
                      {t("AI vision read", "AI vision ဖတ်ထားသည်မှာ")}{" "}
                      <strong>{screenshot.symbol ?? t("unknown symbol", "symbol မသိ")}</strong> ·{" "}
                      <strong>
                        {screenshot.timeframe ?? t("unknown timeframe", "timeframe မသိ")}
                      </strong>{" "}
                      ·{" "}
                      <strong className="numeric">
                        {screenshotReadPrice === null ? "—" : money(screenshotReadPrice)}
                      </strong>{" "}
                      {t(
                        `with ${screenshot.candlesRead} candle${screenshot.candlesRead === 1 ? "" : "s"} visible on this ${screenshot.requestedTimeframe} page.`,
                        `— ${screenshot.requestedTimeframe} စာမျက်နှာအတွက် candle ${screenshot.candlesRead} ခု မြင်ရသည်။`,
                      )}
                    </p>
                    {(screenshot.market?.swingHighs.length ?? 0) > 0 ||
                    (screenshot.market?.swingLows.length ?? 0) > 0 ? (
                      <p className="caption scanner-swing-read">
                        {t("AI-marked swing highs", "AI မှတ်ထားသော swing highs")}:{" "}
                        <strong className="numeric">
                          {screenshot.market?.swingHighs.length
                            ? screenshot.market.swingHighs.map((value) => money(value)).join(", ")
                            : "—"}
                        </strong>{" "}
                        · {t("swing lows", "swing lows")}:{" "}
                        <strong className="numeric">
                          {screenshot.market?.swingLows.length
                            ? screenshot.market.swingLows.map((value) => money(value)).join(", ")
                            : "—"}
                        </strong>
                      </p>
                    ) : null}
                    {screenshot.issues.length > 0 && (
                      <p className="scanner-price-confirm-warning" role="status">
                        {screenshot.issues[0]}
                      </p>
                    )}
                    <small>
                      {screenshot.priceConfirmed
                        ? t(
                            `Price confirmed at ${money(screenshot.confirmedPrice)}.`,
                            `ဈေးကို ${money(screenshot.confirmedPrice)} တွင် အတည်ပြုပြီး။`,
                          )
                        : estimateExpired
                          ? t(
                              "This Screenshot estimate expired after 2 candles. Upload a fresh screenshot.",
                              "ဤ Screenshot ခန့်မှန်းချက်သည် candle ၂ ခုပြီးလျှင် သက်တမ်းကုန်သွားသည်။ Screenshot အသစ်တင်ပါ။",
                            )
                          : t(
                              "Check the latest price on your chart and confirm it. If the AI misread it, correct it here first.",
                              "သင့် chart ပေါ်ရှိ နောက်ဆုံးဈေးကို စစ်ဆေးပြီး အတည်ပြုပါ။ AI မှားဖတ်ထားပါက ဤနေရာတွင် ပြင်ပါ။",
                            )}
                    </small>
                  </div>
                  <form className="scanner-price-confirm-form" onSubmit={confirmReadPrice}>
                    <label htmlFor="scanner-confirm-price">
                      {t("Latest price on your chart", "သင့် chart ပေါ်ရှိ နောက်ဆုံးဈေး")}
                    </label>
                    <div>
                      <input
                        id="scanner-confirm-price"
                        type="number"
                        inputMode="decimal"
                        min="0.01"
                        step="0.01"
                        placeholder="0.00"
                        value={confirmPriceInput}
                        disabled={!canConfirmPrice}
                        onChange={(event) => setConfirmPriceInput(event.target.value)}
                      />
                      <button type="submit" className="primary-button" disabled={!canConfirmPrice}>
                        {screenshot.priceConfirmed ? (
                          <>
                            <Check size={14} /> {t("Confirmed", "အတည်ပြုပြီး")}
                          </>
                        ) : (
                          t("Confirm price", "ဈေး အတည်ပြုရန်")
                        )}
                      </button>
                    </div>
                    {confirmError && (
                      <p className="scanner-inline-error" role="alert">
                        {confirmError}
                      </p>
                    )}
                    {estimateRemainingMs !== null && (
                      <small>
                        {estimateExpired
                          ? t("Expired after 2 candles", "Candle ၂ ခုပြီး သက်တမ်းကုန်")
                          : t(
                              `Expires in ${remainingLabel} · after 2 × ${screenshot.requestedTimeframe} candles`,
                              `${remainingLabel} အတွင်း သက်တမ်းကုန်မည် · ${screenshot.requestedTimeframe} candle ၂ ခု`,
                            )}
                      </small>
                    )}
                  </form>
                </section>
              )}
              <ScannerResultCard
                result={result}
                onSave={() => saveMutation.mutate(result)}
                isSaving={saveMutation.isPending}
                isSaved={savedResultAt === result.checkedAt}
                expired={estimateExpired}
                remainingLabel={remainingLabel}
              />
            </div>
          )}

          <section className="glass scanner-history-card">
            <div className="scanner-history-header">
              <div>
                <span className="eyebrow">{t("PRIVATE JOURNAL", "ကိုယ်ပိုင်မှတ်တမ်း")}</span>
                <h2>
                  {t("Signal history", "Signal မှတ်တမ်း")} <small>{rows.length}</small>
                </h2>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label={t("Refresh signal history", "Signal မှတ်တမ်း ပြန်လည်ရယူရန်")}
                onClick={() => void history.refetch()}
              >
                <RefreshCw size={15} />
              </button>
            </div>
            {lastAttempt && (
              <div
                className={`scanner-attempt-log ${lastAttempt.state}`}
                role={lastAttempt.state === "failed" ? "alert" : "status"}
                aria-live="polite"
              >
                <div className="scanner-attempt-heading">
                  <strong>
                    {t("Latest attempt", "နောက်ဆုံးကြိုးစားမှု")} · {lastAttempt.state}
                  </strong>
                  <time dateTime={lastAttempt.startedAt}>{dateTime(lastAttempt.startedAt)}</time>
                </div>
                <p>{lastAttempt.message}</p>
                <small>
                  {lastAttempt.mode === "screenshot"
                    ? t("Screenshot estimate", "Screenshot ခန့်မှန်းချက်")
                    : t("Automated", "အလိုအလျောက်")}{" "}
                  · {t("attempt", "ကြိုးစားမှု")} {lastAttempt.attemptId}
                </small>
              </div>
            )}
            {history.isLoading ? (
              <p className="scanner-empty">
                {t("Loading saved signals…", "သိမ်းထားသော signal များ ရယူနေသည်…")}
              </p>
            ) : history.error ? (
              <p className="scanner-inline-error" role="alert">
                {t(
                  "History could not be loaded. Check your connection.",
                  "မှတ်တမ်းကို ရယူ၍ မရပါ။ သင့် connection ကို စစ်ဆေးပါ။",
                )}
              </p>
            ) : rows.length ? (
              <div className="scanner-history-list">
                {rows.map((row) => (
                  <HistoryRow
                    key={row.id}
                    row={row}
                    onOutcome={updateOutcome}
                    onNote={updateNote}
                  />
                ))}
              </div>
            ) : (
              <div className="scanner-empty">
                {t(
                  "No signals saved yet. Completed signals appear here; scan failures and blocked attempts are shown above.",
                  "Signal မသိမ်းရသေးပါ။ ပြီးစီးသော signal များ ဤနေရာတွင် ပေါ်ပါမည်။ Scan မအောင်မြင်မှုနှင့် ပိတ်ထားသော ကြိုးစားမှုများကို အပေါ်တွင် ပြထားသည်။",
                )}
              </div>
            )}
          </section>
        </div>

        <aside className="scanner-secondary-column">
          <section className="glass scanner-method-card">
            <div className="scanner-section-label">
              <ShieldCheck size={15} /> {t("CHECKLIST GATES", "CHECKLIST GATE များ")}
            </div>
            <p>
              {t(
                "Signals fail closed if any required data or risk gate is missing.",
                "လိုအပ်သော data သို့မဟုတ် risk gate တစ်ခုခု မပြည့်မီပါက signal မထုတ်ပါ။",
              )}
            </p>
            <p>
              {t(
                "Screenshot scan (1M, 3M, 5M and every chart timeframe) verifies only what the image shows: symbol, timeframe, visible candle structure, visible levels and 1:3 risk geometry. Volume, CVD order flow, news and session stay unverified, and the estimate expires after 2 candles.",
                "Screenshot scan (1M, 3M, 5M နှင့် chart timeframe အားလုံး) သည် ပုံတွင် မြင်ရသည့် symbol, timeframe, candle ဖွဲ့စည်းပုံ, level များနှင့် 1:3 risk geometry ကိုသာ စစ်ဆေးသည်။ Volume, CVD order flow, သတင်းနှင့် session တို့ကို အတည်မပြုနိုင်ဟု ထားရှိပြီး ခန့်မှန်းချက်သည် candle ၂ ခုပြီးလျှင် သက်တမ်းကုန်သည်။",
              )}
            </p>
            <ul>
              <li>
                <Check size={13} />{" "}
                {t(
                  "Liquidity sweep / value-area reaction",
                  "Liquidity sweep / value-area reaction",
                )}
              </li>
              <li>
                <Check size={13} />{" "}
                {t("Bar-volume delta proxy aligns", "Bar-volume delta proxy ကိုက်ညီမှု")}
              </li>
              <li>
                <Check size={13} />{" "}
                {t("ATR regime within configured bounds", "ATR regime သတ်မှတ်အပိုင်းအခြားအတွင်း")}
              </li>
              <li>
                <Check size={13} /> {t("Minimum 1:3 planned reward-to-risk", "အနည်းဆုံး R:R 1:3")}
              </li>
              <li>
                <Check size={13} />{" "}
                {t("USD high-impact event window clear", "USD high-impact သတင်းအချိန် လွတ်နေခြင်း")}
              </li>
              <li>
                <Check size={13} />{" "}
                {t(
                  "Fresh selected-timeframe candle (delayed data accepted) and open session",
                  "ရွှေးထားသော timeframe candle အသစ်နှင့် session ဖွင့်နေခြင်း (delayed data လက်ခံသည်)",
                )}
              </li>
            </ul>
          </section>
          <section className="glass scanner-source-card">
            <div className="scanner-section-label">
              <CalendarClock size={15} />{" "}
              {t("SOURCE & LIMITATIONS", "SOURCE နှင့် ကန့်သတ်ချက်များ")}
            </div>
            <p>
              {t(
                "The automated scanner runs on 15M, 1H, 4H and 1D using spot-adjusted Yahoo Finance GC=F candles labeled DELAYED data. Automated scan stays disabled on 1M, 3M and 5M; a configured live provider is used automatically for 15M+ when available.",
                "အလိုအလျောက် scanner သည် 15M, 1H, 4H နှင့် 1D ကို spot-adjusted Yahoo Finance GC=F candle များဖြင့် စစ်ဆေးပြီး DELAYED data အဖြစ် သတ်မှတ်သည်။ 1M, 3M နှင့် 5M တွင် အလိုအလျောက် scan ပိတ်ထားသည်။ Live provider သတ်မှတ်ထားပါက 15M နှင့် အထက်အတွက် အလိုအလျောက် သုံးမည်ဖြစ်သည်။",
              )}
            </p>
            <p>
              {t(
                "Screenshot scan is available on 1M, 3M, 5M and every chart timeframe. AI vision transcribes only what is legible in one fresh TradingView screenshot: symbol, timeframe, visible candles and the latest price. Unclear images, non-XAUUSD symbols or a timeframe that does not match the page return WAIT. You confirm the read price, the result is labeled Screenshot estimate, and it expires after 2 candles. AI vision can misread candles; volume, CVD order flow, news and session are never invented or treated as passed.",
                "Screenshot scan ကို 1M, 3M, 5M နှင့် chart timeframe အားလုံးတွင် သုံးနိုင်သည်။ AI vision သည် TradingView screenshot အသစ်တစ်ခုတွင် မြင်နိုင်သော symbol, timeframe, candle များနှင့် နောက်ဆုံးဈေးကိုသာ ရေးမှတ်သည်။ မရှင်းသောပုံ၊ XAUUSD မဟုတ်သော symbol သို့မဟုတ် စာမျက်နှာ timeframe နှင့် မကိုက်ညီပါက WAIT ဖြစ်သည်။ ဖတ်ထားသော ဈေးကို သင်အတည်ပြုရမည်၊ ရလဒ်ကို Screenshot estimate ဟု တံဆိပ်တပ်ပြီး candle ၂ ခုပြီးလျှင် သက်တမ်းကုန်သည်။ AI vision သည် candle များကို မှားဖတ်နိုင်သည်။ Volume, CVD order flow, သတင်းနှင့် session တို့ကို ခန့်မှန်းမထည့်ပါ၊ အောင်မြင်သော gate များအဖြစ်လည်း မသတ်မှတ်ပါ။",
              )}
            </p>
            <p>
              {t(
                "FX spot volume is not centralized; CVD is labeled OHLCV Approx. / Non-L2, not exchange order flow. Provider volume may be tick count, so CVD remains an OHLCV approximation.",
                "FX spot volume သည် ဗဟိုချုပ်ကိုင်မှုမရှိပါ။ CVD ကို OHLCV Approx. / Non-L2 ဟုသာ သတ်မှတ်ထားပြီး exchange order flow မဟုတ်ပါ။ Provider volume သည် tick count ဖြစ်နိုင်သဖြင့် CVD သည် OHLCV ခန့်မှန်းချက်သာ ဖြစ်သည်။",
              )}
            </p>
            <p>
              {t(
                "Macro calendar and headlines use DELTA VAULT's USD news feed. The news gate window scales with the selected timeframe; if the latest candle is stale or the news gate is unavailable, the result is WAIT. Fresh delayed candles are scanned and labeled DELAYED data.",
                "Macro calendar နှင့် သတင်းများကို DELTA VAULT ၏ USD news feed မှ ရယူသည်။ News gate သည် ရွှေးထားသော timeframe အလိုက် ပြောင်းလဲသည်။ Candle နောက်ဆုံးရချိန် နောက်ကျသွားခြင်း သို့မဟုတ် news gate မရနိုင်ပါက ရလဒ်သည် WAIT ဖြစ်သည်။ Candle အသစ်ဖြစ်သော်လည်း နောက်ကျသော data ကို DELAYED data အဖြစ် scan လုပ်သည်။",
              )}
            </p>
            <p>
              {t(
                "Rules-based educational analysis only. Not a forecast, investment advice, or order execution.",
                "စည်းမျဉ်းအခြေပြု ပညာပေးခွဲခြမ်းစိတ်ဖြာမှုသာ ဖြစ်သည်။ ခန့်မှန်းချက်၊ ရင်းနှီးမှုအကြံဉာဏ် သို့မဟုတ် အမှာတင်ခြင်း မဟုတ်ပါ။",
              )}
            </p>
          </section>
        </aside>
      </div>

      <AnimatePresence>
        {overlayOpen && (
          <ScannerScanOverlay
            key={overlayKey}
            data={scanMutation.data ?? null}
            error={scanMutation.error}
            timeframe={lastScanTimeframe}
            onClose={closeOverlay}
            onRetry={retryOverlayScan}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function SubscriptionStatusPanel({
  status,
  loading,
  error,
}: {
  status: SubscriptionStatus | undefined;
  loading: boolean;
  error: Error | null;
}) {
  const { t } = useLanguage();
  const statusLabel = !status
    ? null
    : status.active
      ? t("Active", "Active")
      : status.status === "pending"
        ? t("Pending", "စစ်ဆေးဆဲ")
        : status.status === "expired"
          ? t("Expired / No active pass", "သက်တမ်းကုန် / Pass မရှိ")
          : status.status === "none"
            ? t("No active pass", "Active pass မရှိ")
            : `${status.status} / ${t("No active pass", "Active pass မရှိ")}`;
  const planLabel = status?.plan
    ? status.plan === "weekly"
      ? t("Weekly pass", "Weekly pass")
      : status.plan === "monthly"
        ? t("Monthly pass", "Monthly pass")
        : status.plan
    : null;
  const expiryLabel = status?.expiresAt
    ? t(
        `Expires ${new Date(status.expiresAt).toLocaleString([], {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "UTC",
        })} UTC`,
        `သက်တမ်းကုန်ဆုံးချိန် ${new Date(status.expiresAt).toLocaleString([], {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "UTC",
        })} UTC`,
      )
    : t("No expiry on record", "သက်တမ်းကုန်ချိန် မမှတ်တမ်းတင်ရသေးပါ");

  return (
    <section
      className={`scanner-subscription-panel ${status?.active ? "active" : "blocked"}`}
      role={error ? "alert" : "status"}
      aria-live="polite"
    >
      <div className="scanner-subscription-copy">
        <strong>{t("Scanner subscription", "Scanner subscription")}</strong>
        <p>
          {status?.active
            ? t(
                "Your pass is approved. The scanner rechecks access on every request.",
                "သင့် pass အတည်ပြုပြီးပါပြီ။ Scanner သည် request တိုင်းတွင် access ကို ပြန်စစ်သည်။",
              )
            : t(
                "An active subscription is required to run a scan.",
                "Scan လုပ်ရန် active subscription လိုအပ်သည်။",
              )}
        </p>
      </div>
      {loading ? (
        <p className="scanner-subscription-value">
          {t("Checking current server status…", "Server status စစ်ဆေးနေသည်…")}
        </p>
      ) : error ? (
        <p className="scanner-subscription-value">
          {t("Status unavailable:", "Status မရနိုင်ပါ:")} {error.message}
        </p>
      ) : status ? (
        <div className="scanner-subscription-value">
          <strong>{[statusLabel, planLabel].filter(Boolean).join(" · ")}</strong>
          <span>{expiryLabel}</span>
          {status.screenshotQuota && (
            <span>
              {t(
                `Screenshot scans today: ${status.screenshotQuota.remaining} of ${status.screenshotQuota.limit} left (resets 00:00 UTC).`,
                `ယနေ့ Screenshot scan — ${status.screenshotQuota.limit} ခုအနက် ${status.screenshotQuota.remaining} ခု ကျန်သည် (00:00 UTC တွင် ပြန်စ)။`,
              )}
            </span>
          )}
        </div>
      ) : null}
      <small>
        {t(
          "Verified from the live subscriptions table; this display is not the access control.",
          "Live subscriptions table မှ စစ်ဆေးထားသည်။ ဤပြသမှုသည် access control မဟုတ်ပါ။",
        )}
      </small>
    </section>
  );
}

function HistoryRow({
  row,
  onOutcome,
  onNote,
}: {
  row: ScannerSignalRow;
  onOutcome: (row: ScannerSignalRow, outcome: SignalOutcome) => Promise<void>;
  onNote: (row: ScannerSignalRow, note: string) => Promise<void>;
}) {
  const { t, pick } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const result = row.analysis as unknown as ScannerAnalysis;
  return (
    <article className="scanner-history-row">
      <button
        type="button"
        className="scanner-history-summary"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
      >
        <span className={`scanner-history-verdict ${row.verdict.toLowerCase()}`}>
          {row.verdict === "BUY" ? (
            <ArrowUpRight size={14} />
          ) : row.verdict === "SELL" ? (
            <ArrowDownRight size={14} />
          ) : (
            <CircleAlert size={13} />
          )}
          {row.verdict}
        </span>
        <span className="scanner-history-meta">
          <strong>
            {row.mode === "automated"
              ? t("Automated scan", "အလိုအလျောက် scan")
              : t("Screenshot estimate", "Screenshot ခန့်မှန်းချက်")}
          </strong>
          <small>{dateTime(row.created_at)}</small>
        </span>
        <span className="scanner-history-price numeric">
          {money(row.entry)}
          <small>{row.confidence}%</small>
        </span>
        <span className="scanner-history-chevron">{expanded ? "−" : "+"}</span>
      </button>
      {expanded && (
        <div className="scanner-history-details">
          <div className="scanner-history-levels">
            <span>
              SL <b className="numeric">{money(row.stop_loss)}</b>
            </span>
            <span>
              TP <b className="numeric">{money(row.take_profit)}</b>
            </span>
            <span>
              R:R <b className="numeric">{row.risk_reward ? `${row.risk_reward}R` : "—"}</b>
            </span>
          </div>
          <label className="scanner-note-field">
            {t("Process note", "Process မှတ်စု")}
            <textarea
              defaultValue={row.mentor_note}
              maxLength={500}
              rows={3}
              onBlur={(event) => void onNote(row, event.target.value)}
            />
          </label>
          {row.verdict !== "WAIT" && (
            <label className="scanner-outcome-field">
              {t("Outcome", "ရလဒ်")}
              <select
                value={row.outcome}
                onChange={(event) => void onOutcome(row, event.target.value as SignalOutcome)}
              >
                <option value="Open">{pick({ en: "Open", my: "ဖွင့်ထား" })}</option>
                <option value="TP">TP</option>
                <option value="SL">SL</option>
                <option value="BE">BE</option>
                <option value="Trailed">{pick({ en: "Trailed", my: "Trail လုပ်ထား" })}</option>
              </select>
            </label>
          )}
          {result?.market && (
            <p className="scanner-history-footnote">
              {t("Candle closed", "Candle ပိတ်ချိန်")} {dateTime(result.market.candleAt)} ·{" "}
              {t("OHLCV Approx. / Non-L2", "OHLCV ခန့်မှန်း / Non-L2")}
            </p>
          )}
        </div>
      )}
    </article>
  );
}
