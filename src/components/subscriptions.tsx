import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Copy, ShieldCheck } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient, type SubscriptionRow } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";
import { MIN_PASSWORD_LENGTH } from "@/lib/email-auth";
import { useEmailAuthForm } from "@/hooks/use-email-auth-form";
import { PasswordField } from "@/components/password-field";
import { Skeleton } from "@/components/skeleton";
import { SuccessCheck } from "@/components/success-check";
import { hapticError, hapticSuccess } from "@/lib/haptics";

const ADMIN_EMAIL = "acagaming75@gmail.com";
const sessionKey = ["vault-session"] as const;
const syncedAdminTokens = new WeakMap<object, string | null>();

const adminTelegramHandle = (
  (
    import.meta.env as ImportMetaEnv & {
      readonly NEXT_PUBLIC_ADMIN_TELEGRAM_HANDLE?: string;
    }
  ).NEXT_PUBLIC_ADMIN_TELEGRAM_HANDLE ?? "mg_aye_chan_official"
)
  .replace(/^@/, "")
  .trim();

export function useVaultAccount() {
  const client = getSupabaseClient();
  const queryClient = useQueryClient();
  const sessionQuery = useQuery({
    queryKey: sessionKey,
    queryFn: async () => {
      if (!client) return null;
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      return data.session;
    },
  });
  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      // supabase-js awaits every auth listener while session state is changing, so
      // this callback stays synchronous and hands all work to a separate task.
      window.setTimeout(() => {
        queryClient.setQueryData(sessionKey, session);
        if (session?.user.id) {
          void queryClient.invalidateQueries({ queryKey: ["vault-subscription", session.user.id] });
        }
        const token = session?.access_token ?? null;
        if (syncedAdminTokens.get(client) === token) return;
        syncedAdminTokens.set(client, token);
        const headers = new Headers();
        if (token) headers.set("Authorization", `Bearer ${token}`);
        void fetch("/api/admin/session", {
          method: token ? "POST" : "DELETE",
          headers,
          cache: "no-store",
        }).catch(() => {
          if (syncedAdminTokens.get(client) === token) syncedAdminTokens.delete(client);
        });
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [client, queryClient]);

  const session = sessionQuery.data ?? null;
  const user = session?.user ?? null;
  const subscriptionQuery = useQuery({
    queryKey: ["vault-subscription", user?.id],
    enabled: Boolean(client && user?.id),
    staleTime: 0,
    refetchInterval: 5_000,
    queryFn: async () => {
      if (!client || !user) return [] as SubscriptionRow[];
      const { data, error } = await client
        .from("subscriptions")
        .select(
          "id,user_id,plan,status,price_cents,request_note,starts_at,expires_at,reviewed_at,reviewed_by,created_at",
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(25);
      if (error) throw error;
      return data ?? [];
    },
  });
  const rows = subscriptionQuery.data ?? [];
  const active = rows.find(
    (row) => row.status === "active" && row.expires_at && Date.parse(row.expires_at) > Date.now(),
  );
  const latest = rows[0] ?? null;
  return {
    client,
    session,
    user,
    loading: sessionQuery.isPending,
    subscriptionLoading: subscriptionQuery.isPending,
    subscriptionError: subscriptionQuery.isError,
    activeSubscription: active ?? null,
    latestSubscription: latest,
    isAdmin: user?.email?.toLowerCase() === ADMIN_EMAIL && Boolean(user.email_confirmed_at),
  };
}

export function AccountPanel({ compact = false }: { compact?: boolean }) {
  const { t } = useLanguage();
  const { client, user, loading } = useVaultAccount();
  const form = useEmailAuthForm(client);
  const [signOutError, setSignOutError] = useState("");

  useEffect(() => {
    if (form.error) hapticError();
  }, [form.error]);

  useEffect(() => {
    if (form.createdEmail) hapticSuccess();
  }, [form.createdEmail]);

  async function signOut() {
    if (!client) return;
    setSignOutError("");
    const signOutFailedCopy = t(
      "We could not sign you out. Please try again.",
      "Sign out မလုပ်နိုင်ပါ။ ထပ်စမ်းပါ။",
    );
    try {
      // Local scope clears this device's session before the server revoke, so a
      // slow network cannot keep the signed-in view on screen.
      const { error: localSignOutError } = await client.auth.signOut({ scope: "local" });
      if (localSignOutError) setSignOutError(signOutFailedCopy);
    } catch {
      setSignOutError(signOutFailedCopy);
    }
  }

  if (loading)
    return (
      <section
        className={`account-panel account-panel-skeleton ${compact ? "account-panel-compact" : ""}`}
        aria-busy="true"
        aria-label={t("Checking account…", "အကောင့်ကို စစ်ဆေးနေသည်…")}
      >
        <Skeleton className="h-11 w-11 rounded-2xl" />
        <div className="account-panel-copy flex flex-col gap-2.5">
          <Skeleton className="h-2.5 w-28" />
          <Skeleton className="h-6 w-52 max-w-full" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </div>
        <div className="account-form account-skeleton-form">
          <Skeleton className="h-2.5 w-24" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-2.5 w-16" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="mt-2 h-12 w-full rounded-xl" />
          <Skeleton className="mx-auto h-3 w-40" />
        </div>
      </section>
    );
  if (user) {
    return (
      <section className={`account-panel ${compact ? "account-panel-compact" : ""}`}>
        <span className="account-icon">
          <ShieldCheck size={18} />
        </span>
        <div className="account-panel-copy">
          <span className="eyebrow">
            {t("ACCOUNT SESSION ACTIVE", "အကောင့် SESSION ဝင်ထားသည်")}
          </span>
          <h2>{user.email}</h2>
          <p>
            {t(
              "Signed in securely with your email and password.",
              "အီးမေးလ်နှင့် စကားဝှက်ဖြင့် လုံခြုံစွာ sign in ဝင်ထားသည်။",
            )}
          </p>
        </div>
        <button type="button" className="secondary-button" onClick={signOut}>
          {t("Sign out", "Sign out")}
        </button>
        {signOutError && (
          <p className="account-message error" role="alert">
            {signOutError}
          </p>
        )}
      </section>
    );
  }
  if (form.createdEmail) {
    return (
      <section
        className={`account-panel account-panel-created ${compact ? "account-panel-compact" : ""}`}
      >
        <span className="account-icon account-icon-created" aria-hidden="true">
          <SuccessCheck size={22} />
        </span>
        <div className="account-panel-copy" role="status">
          <span className="eyebrow">{t("ACCOUNT CREATED", "အကောင့် ဖန်တီးပြီးပါပြီ")}</span>
          <h2>{t("Account created", "အကောင့် ဖန်တီးပြီးပါပြီ")}</h2>
          <p>
            {t(
              "Your account is ready. Sign in with your email and password to continue.",
              "သင့်အကောင့် အသင့်ဖြစ်ပါပြီ။ ဆက်လုပ်ရန် သင့်အီးမေးလ်နှင့် စကားဝှက်ဖြင့် Sign in ဝင်ပါ။",
            )}
          </p>
          <p className="account-created-email">{form.createdEmail}</p>
        </div>
        <button type="button" className="primary-button" onClick={form.continueToSignIn}>
          {t("Continue to sign in", "Sign in ဆက်လုပ်ရန်")}
          <ArrowRight size={15} aria-hidden="true" />
        </button>
      </section>
    );
  }

  return (
    <section className={`account-panel ${compact ? "account-panel-compact" : ""}`}>
      <span className="account-icon">
        <ShieldCheck size={18} />
      </span>
      <div className="account-panel-copy">
        <span className="eyebrow">
          {t("SECURE ACCOUNT ACCESS", "လုံခြုံသော အကောင့်ဝင်ရောက်မှု")}
        </span>
        <h2>
          {form.mode === "signup"
            ? t("Create your account", "သင့်အကောင့် ဖန်တီးပါ")
            : t("Sign in to DELTA VAULT", "DELTA VAULT သို့ Sign in လုပ်ပါ")}
        </h2>
        <p>
          {form.mode === "signup"
            ? t(
                "Create an account with your email and password.",
                "သင့်အီးမေးလ်နှင့် စကားဝှက်ဖြင့် အကောင့် ဖန်တီးပါ။",
              )
            : t(
                "Sign in with your DELTA VAULT email and password.",
                "သင့် DELTA VAULT အီးမေးလ်နှင့် စကားဝှက်ဖြင့် Sign in လုပ်ပါ။",
              )}
        </p>
      </div>
      {form.error && (
        <p className="account-message error" role="alert">
          {form.error}
        </p>
      )}
      <form key={form.mode} className="account-form" onSubmit={form.submit}>
        <label htmlFor="account-email">{t("Email address", "အီးမေးလ်လိပ်စာ")}</label>
        <input
          id="account-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={form.email}
          onChange={(event) => form.setEmail(event.target.value)}
        />
        <label htmlFor="account-password">{t("Password", "စကားဝှက်")}</label>
        <PasswordField
          id="account-password"
          name="password"
          autoComplete={form.mode === "signup" ? "new-password" : "current-password"}
          minLength={form.mode === "signup" ? MIN_PASSWORD_LENGTH : undefined}
          required
          autoFocus={form.focusPassword}
          value={form.password}
          onChange={(event) => form.setPassword(event.target.value)}
        />
        {form.mode === "signup" && (
          <>
            <label htmlFor="account-confirm-password">
              {t("Confirm password", "စကားဝှက် ထပ်မံထည့်ပါ")}
            </label>
            <PasswordField
              id="account-confirm-password"
              name="confirmPassword"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
              value={form.confirmPassword}
              onChange={(event) => form.setConfirmPassword(event.target.value)}
            />
          </>
        )}
        <button className="primary-button" type="submit" disabled={form.busy} aria-busy={form.busy}>
          {form.busy
            ? form.slowNetwork
              ? t("Slow connection — still trying…", "အင်တာနက် နှေးနေသည် — ဆက်လုပ်နေဆဲ…")
              : form.mode === "signup"
                ? t("Creating account…", "အကောင့် ဖန်တီးနေသည်…")
                : t("Signing in…", "Sign in ဝင်နေသည်…")
            : form.mode === "signup"
              ? t("Create account", "အကောင့်ဖန်တီးရန်")
              : t("Sign in", "Sign in")}
        </button>
        {form.busy && form.slowNetwork && (
          <p className="account-slow-network" role="status">
            {t(
              "Slow connection — still working on it. This stops automatically after 15 seconds.",
              "အင်တာနက် နှေးနေသည် — ဆက်လုပ်နေဆဲဖြစ်သည်။ ၁၅ စက္ကန့်ပြည့်ပါက အလိုအလျောက် ရပ်တန့်မည်။",
            )}
          </p>
        )}
        <button
          className="text-button"
          type="button"
          disabled={form.busy}
          onClick={form.toggleMode}
        >
          {form.mode === "signup"
            ? t("Already have an account? Sign in", "အကောင့်ရှိပြီးလား? Sign in လုပ်ပါ")
            : t("New here? Create an account", "အသစ်လား? အကောင့်ဖန်တီးပါ")}
        </button>
      </form>
    </section>
  );
}

function SubscriptionStatus({
  row,
  active,
}: {
  row: SubscriptionRow | null;
  active: SubscriptionRow | null;
}) {
  const { t } = useLanguage();
  const planLabel = (plan: SubscriptionRow["plan"]) =>
    plan === "weekly" ? "Weekly $4.99" : "Monthly $14.99";
  if (active) {
    return (
      <span className="subscription-status active">
        {planLabel(active.plan)} · {t("Active", "အသုံးပြုနိုင်သည်")} ·{" "}
        {t("expires", "သက်တမ်းကုန်ဆုံးချိန်")} {active.expires_at!.slice(0, 10)} ·{" "}
        {Math.ceil((Date.parse(active.expires_at!) - Date.now()) / 86_400_000)}{" "}
        {t("days left", "ရက် ကျန်ရှိ")}
      </span>
    );
  }
  if (row?.status === "pending")
    return (
      <span className="subscription-status pending">
        {t("Pending", "စောင့်ဆိုင်းနေသည်")} · {planLabel(row.plan)}
      </span>
    );
  if (row?.status === "active" || row?.status === "expired")
    return (
      <span className="subscription-status expired">
        {t("Free · Previous pass expired", "Free · ယခင်အစီအစဉ် သက်တမ်းကုန်ဆုံးပြီး")}
      </span>
    );
  return <span className="subscription-status">{t("Free", "Free")}</span>;
}

function PlanCard({
  plan,
  price,
  duration,
  selected,
  hasPending = selected,
}: {
  plan: "weekly" | "monthly";
  price: number;
  duration: string;
  selected: boolean;
  hasPending?: boolean;
}) {
  const { t } = useLanguage();
  const { client, user } = useVaultAccount();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const note = requestNote.trim().slice(0, 500);

  useEffect(() => {
    if (error) hapticError();
  }, [error]);

  useEffect(() => {
    if (message) hapticSuccess();
  }, [message]);
  const request = `DELTA VAULT subscription request\nUser Email: ${user?.email ?? ""}\nUser ID: ${user?.id ?? ""}\nSelected Plan: ${plan === "weekly" ? "Weekly Pass" : "Monthly Pro"}\nPrice: $${(price / 100).toFixed(2)}${note ? `\nRequest note: ${note}` : ""}`;
  const telegramUrl = `https://t.me/${encodeURIComponent(adminTelegramHandle)}?text=${encodeURIComponent(request)}`;

  async function requestPlan() {
    setError("");
    setMessage("");
    if (!client || !user)
      return setError(t("Sign in before requesting a pass.", "Pass တောင်းဆိုမီ Sign in လုပ်ပါ။"));
    if (!/^\w{5,32}$/.test(adminTelegramHandle))
      return setError(
        t(
          "Telegram requests are temporarily unavailable.",
          "Telegram တောင်းဆိုမှုကို ယာယီ မရနိုင်ပါ။",
        ),
      );
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    setBusy(true);
    const { data: pendingRows, error: pendingError } = await client
      .from("subscriptions")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "pending")
      .limit(1);
    if (pendingError) {
      popup?.close();
      setBusy(false);
      setError(
        t(
          "We could not check your current requests. Please try again later.",
          "လက်ရှိတောင်းဆိုမှုများကို စစ်ဆေး၍ မရပါ။ နောက်မှ ထပ်စမ်းပါ။",
        ),
      );
      return;
    }
    if (pendingRows?.length) {
      popup?.close();
      setBusy(false);
      setError(
        t(
          "You already have a request pending review.",
          "သုံးသပ်ရန် စောင့်ဆိုင်းနေသော တောင်းဆိုမှု ရှိပြီးဖြစ်သည်။",
        ),
      );
      await queryClient.invalidateQueries({ queryKey: ["vault-subscription", user.id] });
      return;
    }
    const { error: insertError } = await client.from("subscriptions").insert({
      user_id: user.id,
      plan,
      status: "pending",
      price_cents: price,
      request_note: note || null,
    });
    setBusy(false);
    if (insertError) {
      popup?.close();
      setError(
        t(
          "We could not save your request. Sign in again or try later.",
          "တောင်းဆိုမှုကို သိမ်း၍ မရပါ။ ထပ်မံ sign in လုပ်ပါ သို့မဟုတ် နောက်မှ ထပ်စမ်းပါ။",
        ),
      );
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["vault-subscription", user.id] });
    if (popup) popup.location.replace(telegramUrl);
    setMessage(
      t(
        "Request saved. Complete your payment details with the admin on Telegram.",
        "တောင်းဆိုမှု သိမ်းပြီးပါပြီ။ Telegram တွင် admin နှင့် ငွေပေးချေမှု အချက်အလက် ပြီးမြောက်အောင် ဆက်လုပ်ပါ။",
      ),
    );
  }

  async function copyRequest() {
    setError("");
    setMessage("");
    if (!client || !user)
      return setError(t("Sign in before requesting a pass.", "Pass တောင်းဆိုမီ Sign in လုပ်ပါ။"));
    setBusy(true);
    const { data: pendingRows, error: pendingError } = await client
      .from("subscriptions")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "pending")
      .limit(1);
    if (pendingError) {
      setBusy(false);
      return setError(
        t(
          "We could not check your current requests. Please try again later.",
          "လက်ရှိတောင်းဆိုမှုများကို စစ်ဆေး၍ မရပါ။ နောက်မှ ထပ်စမ်းပါ။",
        ),
      );
    }
    if (pendingRows?.length) {
      setBusy(false);
      return setError(
        t(
          "You already have a request pending review.",
          "သုံးသပ်ရန် စောင့်ဆိုင်းနေသော တောင်းဆိုမှု ရှိပြီးဖြစ်သည်။",
        ),
      );
    }
    {
      const { error: insertError } = await client.from("subscriptions").insert({
        user_id: user.id,
        plan,
        status: "pending",
        price_cents: price,
        request_note: note || null,
      });
      if (insertError) {
        setBusy(false);
        return setError(
          t(
            "We could not save your request. Sign in again or try later.",
            "တောင်းဆိုမှုကို သိမ်း၍ မရပါ။ ထပ်မံ sign in လုပ်ပါ သို့မဟုတ် နောက်မှ ထပ်စမ်းပါ။",
          ),
        );
      }
    }
    await queryClient.invalidateQueries({ queryKey: ["vault-subscription", user.id] });
    setBusy(false);
    try {
      await navigator.clipboard.writeText(request);
      setMessage(
        pendingRows?.length
          ? t(
              "Your existing request was copied. Paste it into the admin Telegram chat.",
              "သင့်ရှိပြီးသား တောင်းဆိုမှုကို copy လုပ်ပြီးပါပြီ။ Admin Telegram chat တွင် paste လုပ်ပါ။",
            )
          : t(
              "Request saved and copied. Paste it into the admin Telegram chat.",
              "တောင်းဆိုမှုကို သိမ်းပြီး copy လုပ်ပြီးပါပြီ။ Admin Telegram chat တွင် paste လုပ်ပါ။",
            ),
      );
    } catch {
      setError(
        t(
          "Request saved. Clipboard access is unavailable; copy the request text below.",
          "တောင်းဆိုမှု သိမ်းပြီးပါပြီ။ Clipboard ကို မသုံးနိုင်ပါ၊ အောက်ရှိ တောင်းဆိုချက်စာသားကို copy လုပ်ပါ။",
        ),
      );
    }
  }

  return (
    <article className={`plan-card ${selected ? "plan-card-selected" : ""}`}>
      <div className="plan-card-top">
        <span className="eyebrow">
          {plan === "weekly"
            ? t("SHORT PASS", "ကာလတို PASS")
            : t("BEST VALUE", "တန်ဖိုးအမြင့်ဆုံး")}
        </span>
        {selected && (
          <span className="subscription-status pending">
            {t("Pending Approval", "အတည်ပြုချက် စောင့်ဆိုင်းနေသည်")}
          </span>
        )}
      </div>
      <h3>{plan === "weekly" ? "Weekly Pass" : "Monthly Pro"}</h3>
      <p className="plan-duration">{duration}</p>
      <p className="plan-price">
        <strong>${(price / 100).toFixed(2)}</strong>
        <span> / {plan === "weekly" ? t("week", "ပတ်") : t("month", "လ")}</span>
      </p>
      <ul>
        <li>
          <Check size={15} /> {t("Scanner access", "Scanner အသုံးပြုခွင့်")}
        </li>
        <li>
          <Check size={15} /> {t("Market news", "ဈေးကွက်သတင်း")}
        </li>
        <li>
          <Check size={15} />{" "}
          {t("7-day mentor psychology review", "7 ရက် Mentor Psychology Review")}
        </li>
      </ul>
      {user && !hasPending && (
        <label className="plan-request-note">
          {t(
            "Payment reference or note (optional)",
            "ငွေပေးချေမှု ရည်ညွှန်း သို့မဟုတ် မှတ်ချက် (မဖြစ်မနေ မဟုတ်)",
          )}
          <textarea
            value={requestNote}
            onChange={(event) => setRequestNote(event.target.value.slice(0, 500))}
            maxLength={500}
            rows={3}
            placeholder={t(
              "Add a payment reference for the admin",
              "Admin အတွက် ငွေပေးချေမှု ရည်ညွှန်း ထည့်ပါ",
            )}
            disabled={busy}
          />
        </label>
      )}
      {user ? (
        <button
          type="button"
          className={selected ? "primary-button" : "secondary-button"}
          onClick={requestPlan}
          disabled={busy || hasPending}
        >
          {busy
            ? t("Saving request…", "တောင်းဆိုမှု သိမ်းနေသည်…")
            : hasPending
              ? t("Request pending", "တောင်းဆိုမှု စောင့်ဆိုင်းနေသည်")
              : t("Request access", "အသုံးပြုခွင့် တောင်းဆိုရန်")}
          <ArrowRight size={15} />
        </button>
      ) : (
        <Link to="/account" className="secondary-button">
          {t("Sign in to request", "တောင်းဆိုရန် Sign in လုပ်ပါ")} <ArrowRight size={15} />
        </Link>
      )}
      {user && !hasPending && (
        <button type="button" className="text-button" onClick={copyRequest}>
          <Copy size={14} /> {t("Copy Payment Request", "ငွေပေးချေမှု တောင်းဆိုချက် Copy လုပ်ရန်")}
        </button>
      )}
      {user && !hasPending && (
        <a className="telegram-fallback" href={telegramUrl} target="_blank" rel="noreferrer">
          {t("Open Telegram directly", "Telegram ကို တိုက်ရိုက်ဖွင့်ရန်")}
        </a>
      )}
      {message && (
        <p className="account-message" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="account-message error" role="alert">
          {error}
        </p>
      )}
      <details className="request-details">
        <summary>{t("Copy request text", "တောင်းဆိုချက် စာသား Copy လုပ်ရန်")}</summary>
        <pre>{request}</pre>
      </details>
    </article>
  );
}

function PaywallSkeleton({ compact, label }: { compact: boolean; label: string }) {
  return (
    <section
      className={`paywall-skeleton ${compact ? "paywall-skeleton-compact" : ""}`}
      aria-busy="true"
      aria-label={label}
    >
      <div className="paywall-skeleton-head">
        <Skeleton className="h-2.5 w-32" />
        <Skeleton className="h-6 w-56 max-w-full" />
        {!compact && <Skeleton className="h-3 w-72 max-w-full" />}
      </div>
      <div className="plans-grid">
        {Array.from({ length: 2 }, (_, index) => (
          <div key={index} className="plan-skeleton">
            <Skeleton className="h-2.5 w-20" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-7 w-24" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="mt-2 h-11 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function Paywall({
  compact = false,
  children,
}: {
  compact?: boolean;
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  const {
    user,
    loading,
    activeSubscription,
    latestSubscription,
    subscriptionLoading,
    subscriptionError,
  } = useVaultAccount();
  if (loading) {
    return (
      <PaywallSkeleton
        compact={compact}
        label={t("Checking account…", "အကောင့်ကို စစ်ဆေးနေသည်…")}
      />
    );
  }
  if (!user) {
    return (
      <section className="paywall-wrap">
        {!compact && <AccountPanel compact />}
        <div className="paywall-heading">
          <span className="eyebrow">DELTA VAULT PRO</span>
          <h2>{t("Unlock your trading edge", "သင့် Trade Edge ကို ဖွင့်လှစ်ပါ")}</h2>
          <p>
            {t(
              "Sign in to request a pass. An admin will manually review your payment before access is activated.",
              "Pass တောင်းဆိုရန် Sign in လုပ်ပါ။ အသုံးပြုခွင့်မပေးမီ admin က ငွေပေးချေမှုကို ကိုယ်တိုင် စစ်ဆေးမည်ဖြစ်သည်။",
            )}
          </p>
        </div>
        <div className="plans-grid">
          <PlanCard
            plan="weekly"
            price={499}
            duration={t("7 days of access", "အသုံးပြုခွင့် 7 ရက်")}
            selected={false}
          />
          <PlanCard
            plan="monthly"
            price={1499}
            duration={t("30 days of access", "အသုံးပြုခွင့် 30 ရက်")}
            selected={false}
          />
        </div>
      </section>
    );
  }
  if (subscriptionLoading)
    return (
      <PaywallSkeleton
        compact={compact}
        label={t("Checking your pass…", "သင့် pass ကို စစ်ဆေးနေသည်…")}
      />
    );
  if (subscriptionError)
    return (
      <div className="account-panel" role="alert">
        {t(
          "Subscription status is temporarily unavailable. Refresh to try again.",
          "Subscription အခြေအနေကို ယာယီ မရနိုင်ပါ။ Refresh လုပ်ပြီး ထပ်စမ်းပါ။",
        )}
      </div>
    );
  if (activeSubscription) return <>{children}</>;
  return (
    <section className="paywall-wrap">
      <div className="paywall-heading">
        <span className="eyebrow">DELTA VAULT PRO</span>
        <h2>{t("Unlock your trading edge", "သင့် Trade Edge ကို ဖွင့်လှစ်ပါ")}</h2>
        <p>
          {t(
            "Request a pass and an admin will manually review your payment before access is activated.",
            "Pass တောင်းဆိုပြီး အသုံးပြုခွင့်မပေးမီ admin က ငွေပေးချေမှုကို ကိုယ်တိုင် စစ်ဆေးမည်ဖြစ်သည်။",
          )}
        </p>
        <SubscriptionStatus row={latestSubscription} active={null} />
      </div>
      <div className="plans-grid">
        <PlanCard
          plan="weekly"
          price={499}
          duration={t("7 days of access", "အသုံးပြုခွင့် 7 ရက်")}
          selected={
            latestSubscription?.status === "pending" && latestSubscription.plan === "weekly"
          }
          hasPending={latestSubscription?.status === "pending"}
        />
        <PlanCard
          plan="monthly"
          price={1499}
          duration={t("30 days of access", "အသုံးပြုခွင့် 30 ရက်")}
          selected={
            latestSubscription?.status === "pending" && latestSubscription.plan === "monthly"
          }
          hasPending={latestSubscription?.status === "pending"}
        />
      </div>
    </section>
  );
}

export function FeatureGate({ children }: { children: ReactNode }) {
  return <Paywall>{children}</Paywall>;
}

export function AccountStatusCard() {
  const { t } = useLanguage();
  const { user, activeSubscription, latestSubscription, subscriptionLoading } = useVaultAccount();
  if (!user) return null;
  if (subscriptionLoading) {
    return (
      <div className="account-status-card account-status-skeleton" aria-busy="true">
        <Skeleton className="h-3 w-40 max-w-full" />
        <Skeleton className="h-2.5 w-56 max-w-full" />
        <Skeleton className="h-6 w-28 rounded-full" />
      </div>
    );
  }
  return (
    <div className="account-status-card">
      <span>Profile · {user.email}</span>
      <span className="caption">
        {t(
          "Email verified · Signed-in session active",
          "အီးမေးလ် အတည်ပြုပြီး · Sign-in session ဝင်ထားသည်",
        )}
      </span>
      <SubscriptionStatus row={latestSubscription} active={activeSubscription} />
      <Link to="/account" className="text-link">
        {t("Manage account", "အကောင့် စီမံရန်")} <ArrowRight size={14} />
      </Link>
    </div>
  );
}

export function SignOutButton() {
  const { t } = useLanguage();
  const { client, user } = useVaultAccount();
  if (!user)
    return (
      <Link to="/account" className="account-nav">
        {t("Sign in", "Sign in")}
      </Link>
    );
  return (
    <button
      className="account-nav"
      type="button"
      onClick={() => {
        void client?.auth.signOut();
      }}
    >
      {t("Sign out", "Sign out")}
    </button>
  );
}
