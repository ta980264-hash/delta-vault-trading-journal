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
  SCANNER_SCAN_TIMEFRAMES,
  isScannerScanTimeframe,
  timeframeSeconds,
  type ScannerAnalysis,
  type ScannerScanResponse,
  type ScannerTimeframe,
} from "@/lib/scanner-analysis";
import { getMarketSession } from "@/lib/market-session";
import { ScannerScanOverlay } from "@/components/scanner-scan-overlay";
import { ScannerResultCard } from "@/components/scanner-result";
import { useLanguage } from "@/lib/i18n";

const supabase = getSupabaseClient();

type ScanResponse = ScannerScanResponse;
type ScannerMode = "automated" | "screenshot";
type SignalOutcome = ScannerSignalRow["outcome"];
type SubscriptionStatus = {
  active: boolean;
  status: string;
  plan: string | null;
  expiresAt: string | null;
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
  const { t } = useLanguage();
  const scanAvailable = isScannerScanTimeframe(timeframe);
  const liveDataRequiredCopy = t(
    "Live data required: 1M and 5M are chart-only. Choose 15M or higher to scan with DELAYED data.",
    "Live data လိုအပ်သည် — 1M နှင့် 5M သည် chart သာဖြစ်သည်။ 15M သို့မဟုတ် အထက်ကို ရွေးပြီး DELAYED data ဖြင့် scan လုပ်ပါ။",
  );
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authError, setAuthError] = useState("");
  const [mode, setMode] = useState<ScannerMode>("automated");
  const [levels, setLevels] = useState({ entry: "", stopLoss: "", takeProfit: "" });
  const [referenceTimeframe, setReferenceTimeframe] = useState<ScannerTimeframe>(
    isScannerScanTimeframe(timeframe) ? timeframe : "15M",
  );
  const [lastScanTimeframe, setLastScanTimeframe] = useState<ScannerTimeframe>(timeframe);
  const [referenceSession, setReferenceSession] = useState(() => getMarketSession(new Date()).name);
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
    setReferenceTimeframe(isScannerScanTimeframe(timeframe) ? timeframe : "15M");
    lastAutoWindow.current = "";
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
        error?: string;
      };
      if (!response.ok || !payload.subscription)
        throw new Error(payload.error ?? "Subscription status is unavailable.");
      return payload.subscription;
    },
  });

  const scanMutation = useMutation({
    mutationFn: async ({
      scanMode,
      plan,
      timeframe,
      selectedSession,
      screenshot,
      selectedCvdBias,
      attemptId,
    }: {
      scanMode: ScannerMode;
      plan?: { entry: number; stopLoss: number; takeProfit: number };
      timeframe?: ScannerTimeframe;
      selectedSession?: string;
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
          ...(plan ? { plan } : {}),
          ...(timeframe ? { timeframe } : {}),
          ...(selectedSession ? { session: selectedSession } : {}),
          ...(selectedCvdBias ? { cvdBias: selectedCvdBias } : {}),
        }),
      );
      if (screenshot) form.set("image", screenshot, screenshot.name);
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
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
          reason?: string;
          attemptId?: string;
        };
        if (!response.ok) {
          const reason = payload.reason ?? "Scan request failed.";
          const error = new Error(
            payload.error ? `${reason} — ${payload.error}` : reason,
          ) as Error & { attemptId?: string };
          error.attemptId = payload.attemptId ?? attemptId;
          throw error;
        }
        return payload as ScanResponse;
      } catch (error) {
        if (controller.signal.aborted) throw new Error("Scan request timed out after 12 seconds.");
        throw error;
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    onMutate: (variables) => {
      setLastAttempt({
        attemptId: variables.attemptId,
        mode: variables.scanMode,
        startedAt: new Date().toISOString(),
        state: "running",
        message: "Scan request is being checked against live access and data gates.",
      });
    },
    onSuccess: (result, variables) => {
      setSaveError("");
      setSavedResultAt(null);
      setLastAttempt({
        attemptId: result.attemptId ?? variables.attemptId,
        mode: variables.scanMode,
        startedAt: result.checkedAt,
        state: result.verdict === "WAIT" ? "blocked" : "completed",
        message: result.reason,
      });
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

  const triggerScan = scanMutation.mutate;
  const scanPending = scanMutation.isPending;

  useEffect(() => {
    if (
      !isScannerScanTimeframe(timeframe) ||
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

  function setField(field: keyof typeof levels, value: string) {
    setLevels((current) => ({ ...current, [field]: value }));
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
    setFile(selected);
  }

  function startMarketScan() {
    setSaveError("");
    if (!scanAvailable) {
      setSaveError(liveDataRequiredCopy);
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
      setSaveError(liveDataRequiredCopy);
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
    if (!scanAvailable) {
      setSaveError(liveDataRequiredCopy);
      return;
    }
    if (scanMode === "screenshot") {
      if (!file) {
        setFileError(
          t(
            "Select a chart screenshot before analyzing.",
            "မစစ်ဆေးမီ chart screenshot ကို ရွေးပါ။",
          ),
        );
        return;
      }
      const plan = {
        entry: Number(levels.entry),
        stopLoss: Number(levels.stopLoss),
        takeProfit: Number(levels.takeProfit),
      };
      if (Object.values(plan).some((value) => !Number.isFinite(value) || value <= 0)) {
        setFileError(
          t(
            "Enter positive entry, stop-loss and take-profit levels before analyzing.",
            "မစစ်ဆေးမီ Entry, Stop loss နှင့် Take profit ကို အပေါင်းကိန်းများဖြင့် ထည့်ပါ။",
          ),
        );
        return;
      }
      setFileError("");
      scanMutation.mutate({
        scanMode,
        plan,
        timeframe: referenceTimeframe,
        selectedSession: referenceSession,
        screenshot: file,
        selectedCvdBias: cvdBias,
        attemptId: crypto.randomUUID(),
      });
    } else {
      startMarketScan();
    }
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

  const result = scanMutation.data;
  const rows = history.data ?? [];
  const riskRewardPreview = (() => {
    const entry = Number(levels.entry);
    const stopLoss = Number(levels.stopLoss);
    const takeProfit = Number(levels.takeProfit);
    if (![entry, stopLoss, takeProfit].every((value) => Number.isFinite(value) && value > 0))
      return null;
    const directional =
      (stopLoss < entry && takeProfit > entry) || (stopLoss > entry && takeProfit < entry);
    const risk = Math.abs(entry - stopLoss);
    const reward = Math.abs(takeProfit - entry);
    return { ratio: directional && risk > 0 ? reward / risk : null, directional };
  })();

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
          {scanAvailable && (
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
                  {scanAvailable ? t("DELAYED data", "DELAYED data") : t("CHART ONLY", "CHART သာ")}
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
                    {t("Chart only · Live data required", "Chart သာ · Live data လိုအပ်သည်")}
                  </strong>
                  <p>
                    {t(
                      "1M and 5M are available on the TradingView chart only. Choose 15M, 1H, 4H or 1D to run a delayed-data scan.",
                      "1M နှင့် 5M ကို TradingView chart တွင်သာ ကြည့်နိုင်သည်။ 15M, 1H, 4H သို့မဟုတ် 1D ကို ရွေးပြီး နောက်ကျ data ဖြင့် scan လုပ်ပါ။",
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
                onClick={() => setMode("automated")}
              >
                <Activity size={15} /> {t("Automated scan", "အလိုအလျောက် scan")}
              </button>
              <button
                type="button"
                className={mode === "screenshot" ? "selected" : ""}
                aria-pressed={mode === "screenshot"}
                onClick={() => setMode("screenshot")}
              >
                <ImagePlus size={15} /> {t("Screenshot levels", "Screenshot level များ")}
              </button>
            </div>

            {mode === "screenshot" && (
              <div className="scanner-screenshot-flow">
                <div className="scanner-level-grid">
                  {(["entry", "stopLoss", "takeProfit"] as const).map((field) => (
                    <label key={field}>
                      {field === "entry"
                        ? "Entry"
                        : field === "stopLoss"
                          ? t("Stop loss", "SL")
                          : t("Take profit", "TP")}
                      <input
                        inputMode="decimal"
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={levels[field]}
                        onChange={(event) => setField(field, event.target.value)}
                        placeholder="0.00"
                      />
                    </label>
                  ))}
                </div>
                <div
                  className={`scanner-rr-preview ${
                    riskRewardPreview === null
                      ? "pending"
                      : riskRewardPreview.ratio !== null && riskRewardPreview.ratio >= 3
                        ? "passed"
                        : "failed"
                  }`}
                  role="status"
                  aria-live="polite"
                >
                  <strong>
                    {riskRewardPreview?.ratio !== null && riskRewardPreview?.ratio !== undefined
                      ? `R:R 1:${riskRewardPreview.ratio.toFixed(1)}`
                      : t("R:R pending", "R:R စောင့်ဆိုင်းနေသည်")}
                  </strong>
                  <span>
                    {!riskRewardPreview
                      ? t(
                          "Enter entry, stop loss and take profit to check the 1:3 minimum.",
                          "အနည်းဆုံး 1:3 စစ်ဆေးရန် Entry, Stop loss နှင့် Take profit ကို ထည့်ပါ။",
                        )
                      : !riskRewardPreview.directional
                        ? t(
                            "Stop loss and target must be on opposite sides of entry.",
                            "Stop loss နှင့် Target သည် Entry ၏ ဆန့်ကျင်ဘက်နှစ်ဖက်တွင် ရှိရမည်။",
                          )
                        : riskRewardPreview.ratio !== null && riskRewardPreview.ratio >= 3
                          ? t(
                              "Meets the minimum 1:3 reward-to-risk gate.",
                              "အနည်းဆုံး R:R 1:3 gate နှင့် ကိုက်ညီသည်။",
                            )
                          : t(
                              "Below the 1:3 minimum; the scan will be rejected by the R:R gate.",
                              "1:3 အောက် နည်းနေသဖြင့် R:R gate က scan ကို ပယ်ချမည်။",
                            )}
                  </span>
                </div>
                <div className="scanner-context-grid">
                  <label>
                    {t("Chart timeframe", "Chart timeframe")}
                    <select
                      value={referenceTimeframe}
                      onChange={(event) =>
                        setReferenceTimeframe(event.target.value as ScannerTimeframe)
                      }
                    >
                      {SCANNER_SCAN_TIMEFRAMES.map((period) => (
                        <option key={period} value={period}>
                          {period}
                          {" · "}
                          {period === "1M"
                            ? t("1 minute", "1 မိနစ်")
                            : period === "5M"
                              ? t("5 minutes", "5 မိနစ်")
                              : period === "15M"
                                ? t("15 minutes", "15 မိနစ်")
                                : period === "1H"
                                  ? t("1 hour", "1 နာရီ")
                                  : period === "4H"
                                    ? t("4 hours", "4 နာရီ")
                                    : t("1 day", "1 ရက်")}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("Observed session", "တွေ့ရှိသော session")}
                    <select
                      value={referenceSession}
                      onChange={(event) => setReferenceSession(event.target.value)}
                    >
                      {[
                        "Asian / Tokyo",
                        "London",
                        "London / New York Overlap",
                        "New York",
                        "Market Closed / Low Liquidity",
                        "Market Closed",
                      ].map((sessionName) => (
                        <option key={sessionName} value={sessionName}>
                          {sessionName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("OHLCV Approx. / Non-L2 CVD bias", "OHLCV ခန့်မှန်း / Non-L2 CVD bias")}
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
                            "Sent securely to the scanner endpoint for this analysis only",
                            "ဤခွဲခြမ်းစိတ်ဖြာမှုအတွက်သာ scanner endpoint သို့ လုံခြုံစွာ ပို့သည်",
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
                    "The screenshot and inputs are sent to the authenticated scanner endpoint. No vision provider is configured, so analysis uses fresh OHLCV candles and the live USD news gate rather than reading image pixels; CVD is an OHLCV approximation, not L2 order flow.",
                    "Screenshot နှင့် ထည့်သွင်းချက်များကို authenticated scanner endpoint သို့ ပို့သည်။ Vision provider မရှိသောကြောင့် ပုံ pixels ကို မဖတ်ဘဲ OHLCV candle အသစ်များနှင့် USD news gate ကို သုံးသည်။ CVD သည် OHLCV ခန့်မှန်းချက်ဖြစ်ပြီး L2 order flow မဟုတ်ပါ။",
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
              className={`primary-button scanner-run-button ${scanAvailable ? "" : "live-required"}`}
              type="button"
              disabled={scanMutation.isPending || !scanAvailable}
              onClick={() => runScan(mode)}
            >
              {!scanAvailable ? (
                <>
                  <CircleAlert size={15} /> {t("Live data required", "Live data လိုအပ်သည်")}
                </>
              ) : scanMutation.isPending ? (
                <>
                  <LoaderCircle size={15} className="spin" />{" "}
                  {t("Evaluating gates…", "Gate များကို စစ်ဆေးနေသည်…")}
                </>
              ) : (
                <>
                  <ScanLine size={15} />{" "}
                  {mode === "screenshot"
                    ? t("Analyze Screenshot (CZT + News)", "Screenshot စစ်ဆေးရန် (CZT + News)")
                    : t(`Scan ${timeframe} Market`, `${timeframe} Market ကို Scan လုပ်ရန်`)}
                </>
              )}
            </button>
            <p className="scanner-schedule-note">
              <Clock3 size={13} />{" "}
              {scanAvailable
                ? t(
                    `Auto mode checks once per ${timeframe} candle close while this page is open. Data is delayed.`,
                    `ဤစာမျက်နှာ ဖွင့်ထားစဉ် ${timeframe} candle ပိတ်တိုင်း အလိုအလျောက် တစ်ကြိမ် စစ်ဆေးသည်။ Data နောက်ကျသည်။`,
                  )
                : t(
                    "1M and 5M are chart-only. Select 15M or higher to scan with DELAYED data.",
                    "1M နှင့် 5M သည် chart သာဖြစ်သည်။ 15M သို့မဟုတ် အထက်ကို ရွေးပြီး DELAYED data ဖြင့် scan လုပ်ပါ။",
                  )}
            </p>
          </section>

          {result && (
            <div ref={resultRef} className="scanner-result-anchor">
              <ScannerResultCard
                result={result}
                onSave={() => saveMutation.mutate(result)}
                isSaving={saveMutation.isPending}
                isSaved={savedResultAt === result.checkedAt}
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
                    ? t("Screenshot levels", "Screenshot level များ")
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
                "The scanner runs on 15M, 1H, 4H and 1D using spot-adjusted Yahoo Finance GC=F candles labeled DELAYED data. 1M and 5M are chart-only; scanning them requires a live data provider. A configured live provider is used automatically for 15M+ when available.",
                "Scanner သည် 15M, 1H, 4H နှင့် 1D ကို spot-adjusted Yahoo Finance GC=F candle များဖြင့် စစ်ဆေးပြီး DELAYED data အဖြစ် သတ်မှတ်သည်။ 1M နှင့် 5M သည် chart သာဖြစ်ပြီး scan လုပ်ရန် live data provider လိုအပ်သည်။ Live provider သတ်မှတ်ထားပါက 15M နှင့် အထက်အတွက် အလိုအလျောက် သုံးမည်ဖြစ်သည်။",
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
              : t("Screenshot levels", "Screenshot level များ")}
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
