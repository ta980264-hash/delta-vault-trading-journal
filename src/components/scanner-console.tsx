import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import type { ScannerAnalysis, ScannerTimeframe } from "@/lib/scanner-analysis";
import { getMarketSession } from "@/lib/market-session";

const supabase = getSupabaseClient();

type ScanResponse = ScannerAnalysis & { mode: "automated" | "screenshot"; attemptId?: string };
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

export function ScannerConsole() {
  const queryClient = useQueryClient();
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
  const [referenceTimeframe, setReferenceTimeframe] = useState<ScannerTimeframe>("15M");
  const [referenceSession, setReferenceSession] = useState(() => getMarketSession(new Date()).name);
  const [cvdBias, setCvdBias] = useState<"bullish" | "bearish" | "neutral">("neutral");
  const [showFrvpLevels, setShowFrvpLevels] = useState(true);
  const [showTradeMarkers, setShowTradeMarkers] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [fileError, setFileError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [savedResultAt, setSavedResultAt] = useState<string | null>(null);
  const [lastAttempt, setLastAttempt] = useState<ScanAttempt | null>(null);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const lastAutoWindow = useRef("");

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
        mentor_note: result.mentorNote,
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
    if (!session || !autoEnabled || !subscriptionStatusQuery.data?.active) return;
    const timer = window.setInterval(() => {
      const now = new Date();
      if (now.getUTCMinutes() % 15 !== 0 || now.getUTCSeconds() > 15) return;
      const windowKey = new Date(Math.floor(now.getTime() / 900_000) * 900_000).toISOString();
      if (lastAutoWindow.current === windowKey || scanPending) return;
      lastAutoWindow.current = windowKey;
      triggerScan({ scanMode: "automated", attemptId: crypto.randomUUID() });
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [session, autoEnabled, scanPending, subscriptionStatusQuery.data?.active, triggerScan]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    setAuthMessage("");
    if (!supabase) {
      setAuthError(
        "Supabase client settings are unavailable. Check the project environment variables.",
      );
      return;
    }
    if (authMode === "signup" && password.length < 8) {
      setAuthError("Password must be at least 8 characters long.");
      return;
    }
    if (authMode === "signup" && password !== confirmPassword) {
      setAuthError("Passwords do not match. Please enter the same password in both fields.");
      return;
    }
    try {
      const { data, error } =
        authMode === "signin"
          ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
          : await supabase.auth.signUp({ email: email.trim(), password });
      if (error) {
        const messages: Record<string, string> = {
          invalid_credentials: "Email or password is incorrect.",
          user_not_found: "Email or password is incorrect.",
          email_not_confirmed:
            "This email is not confirmed. Ask the admin to disable Confirm email in Supabase Auth settings or confirm the address in the Supabase dashboard.",
          weak_password: "Choose a stronger password with at least 8 characters.",
          email_address_invalid: "Enter a valid email address.",
          over_request_rate_limit: "Too many attempts. Wait a moment before trying again.",
        };
        setAuthError(
          messages[error.code ?? ""] ??
            "Authentication could not be completed. Check your details and try again.",
        );
        return;
      }
      if (authMode === "signup" && !data.session) {
        setAuthMessage(
          "Account created, but Supabase email confirmation prevented sign-in. Ask the admin to disable Confirm email in Supabase Auth settings or confirm the address in the Supabase dashboard.",
        );
      }
    } catch {
      setAuthError("Authentication could not be completed. Check your details and try again.");
    }
  }

  function setField(field: keyof typeof levels, value: string) {
    setLevels((current) => ({ ...current, [field]: value }));
  }

  function chooseFile(selected?: File) {
    if (!selected) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(selected.type)) {
      setFile(null);
      setFileError("Choose a PNG, JPG or WebP image.");
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setFile(null);
      setFileError("Choose an image smaller than 10 MB.");
      return;
    }
    setFileError("");
    setFile(selected);
  }

  function runScan(scanMode: ScannerMode) {
    setSaveError("");
    if (scanMode === "screenshot") {
      if (!file) {
        setFileError("Select a chart screenshot before analyzing.");
        return;
      }
      const plan = {
        entry: Number(levels.entry),
        stopLoss: Number(levels.stopLoss),
        takeProfit: Number(levels.takeProfit),
      };
      if (Object.values(plan).some((value) => !Number.isFinite(value) || value <= 0)) {
        setFileError("Enter positive entry, stop-loss and take-profit levels before analyzing.");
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
      scanMutation.mutate({ scanMode, attemptId: crypto.randomUUID() });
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
        <LoaderCircle size={18} className="spin" /> Restoring secure session
      </section>
    );
  }

  if (!session) {
    return (
      <section className="glass scanner-auth-card">
        <div className="scanner-auth-mark">
          <LockKeyhole size={19} />
        </div>
        <div className="eyebrow">PRIVATE SIGNAL HISTORY</div>
        <h2>Sign in to your scanner</h2>
        <p>Use your DELTA VAULT account to run scans and keep your notes and outcomes private.</p>
        <form className="scanner-auth-form" onSubmit={submitAuth}>
          <label htmlFor="scanner-email">Email</label>
          <input
            id="scanner-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label htmlFor="scanner-password">Password</label>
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
              <label htmlFor="scanner-confirm-password">Confirm password</label>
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
            {authMode === "signin" ? "Sign in" : "Create account"}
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
            ? "New to DELTA VAULT? Create an account"
            : "Already registered? Sign in"}
        </button>
        <div className="scanner-auth-foot">
          <ShieldCheck size={14} /> Row-level security isolates each account&apos;s signals.
        </div>
      </section>
    );
  }

  const result = scanMutation.data;
  const rows = history.data ?? [];
  const overlayAnalysis = result ?? (rows[0]?.analysis as unknown as ScannerAnalysis | undefined);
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
            <Activity size={13} /> XAUUSD · 15-MINUTE STRUCTURE
          </span>
          <p className="caption">
            Signed in as <strong className="scanner-email">{session.user.email}</strong>
          </p>
        </div>
        <div className="scanner-toolbar-actions">
          <label className="scanner-auto-toggle">
            <input
              type="checkbox"
              checked={autoEnabled}
              onChange={(event) => setAutoEnabled(event.target.checked)}
            />
            <span>Auto scan each 15m close</span>
          </label>
          <button
            type="button"
            className="icon-button scanner-signout"
            onClick={signOut}
            aria-label="Sign out"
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

      {overlayAnalysis && (
        <div className="scanner-chart-overlay-panel glass">
          <div className="scanner-overlay-toggles">
            <button
              type="button"
              className={showFrvpLevels ? "active" : ""}
              aria-pressed={showFrvpLevels}
              onClick={() => setShowFrvpLevels((value) => !value)}
            >
              FRVP levels
            </button>
            <button
              type="button"
              className={showTradeMarkers ? "active" : ""}
              aria-pressed={showTradeMarkers}
              onClick={() => setShowTradeMarkers((value) => !value)}
            >
              Entry / SL / BE / TP markers
            </button>
          </div>
          <div className="scanner-overlay-values">
            {showFrvpLevels && (
              <>
                <span>
                  VAH <b className="numeric">{money(overlayAnalysis.market.vah)}</b>
                </span>
                <span>
                  POC <b className="numeric">{money(overlayAnalysis.market.poc)}</b>
                </span>
                <span>
                  VAL <b className="numeric">{money(overlayAnalysis.market.val)}</b>
                </span>
                <span>
                  LVN <b className="numeric">{money(overlayAnalysis.market.lvn)}</b>
                </span>
              </>
            )}
            {showTradeMarkers && (
              <>
                <span>
                  ENTRY <b className="numeric">{money(overlayAnalysis.levels.entry)}</b>
                </span>
                <span>
                  SL <b className="numeric">{money(overlayAnalysis.levels.stopLoss)}</b>
                </span>
                <span>
                  BE (+1R) <b className="numeric">{money(overlayAnalysis.execution.breakevenAt)}</b>
                </span>
                <span>
                  TP <b className="numeric">{money(overlayAnalysis.levels.takeProfit)}</b>
                </span>
              </>
            )}
          </div>
        </div>
      )}

      <div className="scanner-layout">
        <div className="scanner-primary-column">
          <section className="glass scanner-mode-card">
            <div className="scanner-section-head">
              <div>
                <span className="eyebrow">CZT · RULE-BASED ENGINE</span>
                <h2>Run a disciplined scan</h2>
              </div>
              <span className="scanner-private">
                <LockKeyhole size={12} /> ACCOUNT PRIVATE
              </span>
            </div>
            <div className="scanner-mode-switch" role="group" aria-label="Choose scan mode">
              <button
                type="button"
                className={mode === "automated" ? "selected" : ""}
                aria-pressed={mode === "automated"}
                onClick={() => setMode("automated")}
              >
                <Activity size={15} /> Automated scan
              </button>
              <button
                type="button"
                className={mode === "screenshot" ? "selected" : ""}
                aria-pressed={mode === "screenshot"}
                onClick={() => setMode("screenshot")}
              >
                <ImagePlus size={15} /> Screenshot levels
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
                          ? "Stop loss"
                          : "Take profit"}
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
                      : "R:R pending"}
                  </strong>
                  <span>
                    {!riskRewardPreview
                      ? "Enter entry, stop loss and take profit to check the 1:3 minimum."
                      : !riskRewardPreview.directional
                        ? "Stop loss and target must be on opposite sides of entry."
                        : riskRewardPreview.ratio !== null && riskRewardPreview.ratio >= 3
                          ? "Meets the minimum 1:3 reward-to-risk gate."
                          : `Below the 1:3 minimum; the scan will be rejected by the R:R gate.`}
                  </span>
                </div>
                <div className="scanner-context-grid">
                  <label>
                    Chart timeframe
                    <select
                      value={referenceTimeframe}
                      onChange={(event) =>
                        setReferenceTimeframe(event.target.value as ScannerTimeframe)
                      }
                    >
                      <option value="15M">15 minutes</option>
                      <option value="1H">1 hour</option>
                      <option value="4H">4 hours</option>
                      <option value="1D">1 day</option>
                    </select>
                  </label>
                  <label>
                    Observed session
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
                    OHLCV Approx. / Non-L2 CVD bias
                    <select
                      value={cvdBias}
                      onChange={(event) => setCvdBias(event.target.value as typeof cvdBias)}
                    >
                      <option value="neutral">Neutral / unknown</option>
                      <option value="bullish">Bullish</option>
                      <option value="bearish">Bearish</option>
                    </select>
                  </label>
                </div>
                <div className="scanner-upload-row">
                  {preview ? (
                    <div className="scanner-image-preview">
                      <img src={preview} alt="Selected chart screenshot preview" />
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => {
                          setFile(null);
                          setFileError("");
                        }}
                        aria-label="Remove screenshot"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ) : (
                    <div className="scanner-upload-note">
                      <Upload size={15} />
                      <span>
                        <strong>{file?.name ?? "No chart screenshot selected"}</strong>
                        <small>Sent securely to the scanner endpoint for this analysis only</small>
                      </span>
                    </div>
                  )}
                  <label className="scanner-browse-button">
                    Browse image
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
                  The screenshot and inputs are sent to the authenticated scanner endpoint. No
                  vision provider is configured, so analysis uses fresh OHLCV candles and the live
                  USD news gate rather than reading image pixels; CVD is an OHLCV approximation, not
                  L2 order flow.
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
              className="primary-button scanner-run-button"
              type="button"
              disabled={scanMutation.isPending}
              onClick={() => runScan(mode)}
            >
              {scanMutation.isPending ? (
                <>
                  <LoaderCircle size={15} className="spin" /> Evaluating gates…
                </>
              ) : (
                <>
                  <ScanLine size={15} />{" "}
                  {mode === "screenshot" ? "Analyze Screenshot (CZT + News)" : "Analyze XAUUSD"}
                </>
              )}
            </button>
            <p className="scanner-schedule-note">
              <Clock3 size={13} /> Auto mode checks once per 15-minute close while this page is
              open.
            </p>
          </section>

          {result && (
            <SignalResultCard
              result={result}
              onSave={() => saveMutation.mutate(result)}
              isSaving={saveMutation.isPending}
              isSaved={savedResultAt === result.checkedAt}
            />
          )}

          <section className="glass scanner-history-card">
            <div className="scanner-history-header">
              <div>
                <span className="eyebrow">PRIVATE JOURNAL</span>
                <h2>
                  Signal history <small>{rows.length}</small>
                </h2>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Refresh signal history"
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
                  <strong>Latest attempt · {lastAttempt.state}</strong>
                  <time dateTime={lastAttempt.startedAt}>{dateTime(lastAttempt.startedAt)}</time>
                </div>
                <p>{lastAttempt.message}</p>
                <small>
                  {lastAttempt.mode === "screenshot" ? "Screenshot levels" : "Automated"} · attempt{" "}
                  {lastAttempt.attemptId}
                </small>
              </div>
            )}
            {history.isLoading ? (
              <p className="scanner-empty">Loading saved signals…</p>
            ) : history.error ? (
              <p className="scanner-inline-error" role="alert">
                History could not be loaded. Check your connection.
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
                No signals saved yet. Completed signals appear here; scan failures and blocked
                attempts are shown above.
              </div>
            )}
          </section>
        </div>

        <aside className="scanner-secondary-column">
          <section className="glass scanner-method-card">
            <div className="scanner-section-label">
              <ShieldCheck size={15} /> CHECKLIST GATES
            </div>
            <p>Signals fail closed if any required data or risk gate is missing.</p>
            <ul>
              <li>
                <Check size={13} /> Liquidity sweep / value-area reaction
              </li>
              <li>
                <Check size={13} /> Bar-volume delta proxy aligns
              </li>
              <li>
                <Check size={13} /> ATR regime within configured bounds
              </li>
              <li>
                <Check size={13} /> Minimum 1:3 planned reward-to-risk
              </li>
              <li>
                <Check size={13} /> USD high-impact event window clear
              </li>
              <li>
                <Check size={13} /> Fresh selected-timeframe candle and open session
              </li>
            </ul>
          </section>
          <section className="glass scanner-source-card">
            <div className="scanner-section-label">
              <CalendarClock size={15} /> SOURCE &amp; LIMITATIONS
            </div>
            <p>
              Analysis OHLCV comes from Yahoo Finance continuous COMEX Gold Futures (GC=F), a
              futures proxy—not XAUUSD spot. Futures basis can differ from the OANDA spot chart and
              quote above.
            </p>
            <p>
              FX spot volume is not centralized; CVD is labeled OHLCV Approx. / Non-L2, not exchange
              order flow.
            </p>
            <p>
              Macro calendar and headlines use DELTA VAULT&apos;s existing USD news feed. If either
              the candle stream or news gate is unavailable or stale, the result is WAIT.
            </p>
            <p>
              Rules-based educational analysis only. Not a forecast, investment advice, or order
              execution.
            </p>
          </section>
        </aside>
      </div>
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
  const statusLabel = !status
    ? null
    : status.active
      ? "Active"
      : status.status === "pending"
        ? "Pending"
        : status.status === "expired"
          ? "Expired / No active pass"
          : status.status === "none"
            ? "No active pass"
            : `${status.status} / No active pass`;
  const planLabel = status?.plan
    ? status.plan === "weekly"
      ? "Weekly pass"
      : status.plan === "monthly"
        ? "Monthly pass"
        : status.plan
    : null;
  const expiryLabel = status?.expiresAt
    ? `Expires ${new Date(status.expiresAt).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      })} UTC`
    : "No expiry on record";

  return (
    <section
      className={`scanner-subscription-panel ${status?.active ? "active" : "blocked"}`}
      role={error ? "alert" : "status"}
      aria-live="polite"
    >
      <div className="scanner-subscription-copy">
        <strong>Scanner subscription</strong>
        <p>
          {status?.active
            ? "Your pass is approved. The scanner rechecks access on every request."
            : "An active subscription is required to run a scan."}
        </p>
      </div>
      {loading ? (
        <p className="scanner-subscription-value">Checking current server status…</p>
      ) : error ? (
        <p className="scanner-subscription-value">Status unavailable: {error.message}</p>
      ) : status ? (
        <div className="scanner-subscription-value">
          <strong>{[statusLabel, planLabel].filter(Boolean).join(" · ")}</strong>
          <span>{expiryLabel}</span>
        </div>
      ) : null}
      <small>
        Verified from the live subscriptions table; this display is not the access control.
      </small>
    </section>
  );
}

function SignalResultCard({
  result,
  onSave,
  isSaving,
  isSaved,
}: {
  result: ScanResponse;
  onSave: () => void;
  isSaving: boolean;
  isSaved: boolean;
}) {
  const failedDataGates = [
    !result.checks.sessionOpen ? "session" : null,
    !result.checks.dataFresh ? "OHLCV freshness" : null,
    !result.checks.newsClear ? "USD news" : null,
  ].filter((gate): gate is string => Boolean(gate));
  const failedGates = [
    ...(!result.checks.riskRewardValid ? ["R:R"] : []),
    ...(failedDataGates.length ? ["data"] : []),
  ];
  if (result.verdict === "WAIT" && failedGates.length === 0) failedGates.push("CZT checklist");
  const checks = [
    ["Session open", result.checks.sessionOpen],
    ["Fresh candle", result.checks.dataFresh],
    ["ATR regime", result.checks.volatilityValid],
    ["Level reaction", result.checks.trigger],
    ["Volume aligned", result.checks.volumeAligned],
    ["OHLCV Approx. / Non-L2 CVD", result.checks.cvdAligned],
    ["Risk / reward ≥ 1:3", result.checks.riskRewardValid],
    ["USD news gate", result.checks.newsClear],
  ] as const;
  return (
    <section
      className={`glass scanner-result-card ${result.verdict.toLowerCase()}`}
      aria-live="polite"
    >
      <div className="scanner-result-top">
        <span className="scanner-kicker">
          <ScanLine size={13} />{" "}
          {result.mode === "automated"
            ? "MENTOR SIGNAL · AUTOMATED CZT"
            : "MENTOR SIGNAL · SCREENSHOT CZT + NEWS"}
        </span>
        <span className={`scanner-verdict ${result.verdict.toLowerCase()}`}>
          {result.verdict === "BUY" ? (
            <ArrowUpRight size={16} />
          ) : result.verdict === "SELL" ? (
            <ArrowDownRight size={16} />
          ) : (
            <CircleAlert size={15} />
          )}
          {result.verdict}
        </span>
      </div>
      <div className="scanner-result-summary">
        <div>
          <span className="pulse-label">CHECKLIST SCORE</span>
          <strong className="numeric">{result.confidence}%</strong>
        </div>
        <div>
          <p>{result.reason}</p>
          {result.verdict === "WAIT" && (
            <p className="scanner-decision-note" role="status">
              <strong>
                Rejected by {failedGates.join(" + ")} gate{failedGates.length > 1 ? "s" : ""}.
              </strong>
              {failedDataGates.length > 0 && ` Failed data checks: ${failedDataGates.join(", ")}.`}
            </p>
          )}
          {result.blockingReasons.length > 1 && (
            <ul className="scanner-blocking-reasons">
              {result.blockingReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          )}
          <small className="scanner-confidence-note">
            Confluence checklist, not a win-probability estimate.
          </small>
        </div>
      </div>
      <div className="scanner-reasoning-grid">
        <div>
          <span>CONDITION</span>
          <p>{result.reasoning.condition}</p>
        </div>
        <div>
          <span>ZONE</span>
          <p>{result.reasoning.zone}</p>
        </div>
        <div>
          <span>TRIGGER</span>
          <p>{result.reasoning.trigger}</p>
        </div>
        <div>
          <span>NEWS / MACRO</span>
          <p>{result.reasoning.macro}</p>
        </div>
      </div>
      <div className="scanner-levels-row">
        <Level label="Entry" value={result.levels.entry} />
        <Level label="Stop loss" value={result.levels.stopLoss} />
        <Level label="Breakeven (+1R)" value={result.execution.breakevenAt} />
        <Level label="Take profit" value={result.levels.takeProfit} />
        <Level
          label="R : R"
          value={result.levels.riskReward}
          suffix={result.levels.riskReward === null ? "" : "R"}
        />
      </div>
      <p className="scanner-trailing-rule">{result.execution.trailRule}</p>
      <div className="scanner-check-grid">
        {checks.map(([label, passed]) => (
          <span key={label} className={passed ? "passed" : "failed"}>
            {passed ? <Check size={12} /> : <X size={12} />}
            {label}
          </span>
        ))}
      </div>
      {result.news.event && (
        <div className={`scanner-news-warning ${result.checks.newsCaution ? "caution" : ""}`}>
          <CalendarClock size={14} />
          <span>
            {result.news.event.title}
            <small>
              {dateTime(result.news.event.timestamp)} · high impact USD{" "}
              {result.checks.newsCaution ? "window" : "release"}
            </small>
          </span>
        </div>
      )}
      <div className="scanner-market-readings">
        <span>
          ATR{" "}
          <b className="numeric">
            {money(result.market.atr)} ({result.market.atrPercent}%)
          </b>
        </span>
        <span>
          POC <b className="numeric">{money(result.market.poc)}</b>
        </span>
        <span>
          VAH / VAL{" "}
          <b className="numeric">
            {money(result.market.vah)} / {money(result.market.val)}
          </b>
        </span>
        <span>
          LVN <b className="numeric">{money(result.market.lvn)}</b>
        </span>
        <span>
          CVD proxy <b className="numeric">{result.market.cvdProxy.toLocaleString()}</b>
        </span>
        <span>
          Bar delta <b className="numeric">{result.market.volumeDeltaProxy.toLocaleString()}</b>
        </span>
      </div>
      <div className="scanner-mentor-note">
        <span className="scanner-section-label">
          <ShieldCheck size={13} /> PROCESS NOTE
        </span>
        <p>{result.mentorNote}</p>
      </div>
      <p className="scanner-result-timestamp">
        Evaluated {dateTime(result.checkedAt)} · Candle {dateTime(result.market.candleAt)} · News{" "}
        {result.news.stale ? "stale" : "checked"} · {result.market.source}
      </p>
      <button
        type="button"
        className="primary-button scanner-save-action"
        onClick={onSave}
        disabled={isSaving || isSaved}
      >
        {isSaved ? (
          <Check size={14} />
        ) : isSaving ? (
          <LoaderCircle size={14} className="spin" />
        ) : (
          <RefreshCw size={14} />
        )}
        {isSaved
          ? "Saved to Journal / Signals"
          : isSaving
            ? "Saving signal…"
            : "Save to Journal / Signals"}
      </button>
    </section>
  );
}

function Level({
  label,
  value,
  suffix = "",
}: {
  label: string;
  value: number | null;
  suffix?: string;
}) {
  return (
    <div>
      <span>{label}</span>
      <strong className="numeric">
        {value === null ? "—" : money(value)}
        {suffix && value !== null ? suffix : ""}
      </strong>
    </div>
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
          <strong>{row.mode === "automated" ? "Automated scan" : "Screenshot levels"}</strong>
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
            Process note
            <textarea
              defaultValue={row.mentor_note}
              maxLength={500}
              rows={3}
              onBlur={(event) => void onNote(row, event.target.value)}
            />
          </label>
          {row.verdict !== "WAIT" && (
            <label className="scanner-outcome-field">
              Outcome
              <select
                value={row.outcome}
                onChange={(event) => void onOutcome(row, event.target.value as SignalOutcome)}
              >
                <option value="Open">Open</option>
                <option value="TP">TP</option>
                <option value="SL">SL</option>
                <option value="BE">BE</option>
                <option value="Trailed">Trailed</option>
              </select>
            </label>
          )}
          {result?.market && (
            <p className="scanner-history-footnote">
              Candle closed {dateTime(result.market.candleAt)} · OHLCV Approx. / Non-L2
            </p>
          )}
        </div>
      )}
    </article>
  );
}
