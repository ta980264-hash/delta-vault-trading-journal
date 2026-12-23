import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Copy, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient, type SubscriptionRow } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";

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
      queryClient.setQueryData(sessionKey, session);
      if (session?.user.id) {
        void queryClient.invalidateQueries({ queryKey: ["vault-subscription", session.user.id] });
      }
      const token = session?.access_token ?? null;
      if (syncedAdminTokens.get(client) === token) return;
      syncedAdminTokens.set(client, token);
      window.setTimeout(() => {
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
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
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
    const data = new FormData(event.currentTarget);
    const nextEmail = String(data.get("email") ?? "")
      .trim()
      .toLowerCase();
    const password = String(data.get("password") ?? "");
    const confirmPassword = String(data.get("confirmPassword") ?? "");
    if (mode === "signup" && password.length < 8) {
      setError(
        t(
          "Password must be at least 8 characters long.",
          "စကားဝှက်သည် အနည်းဆုံး စာလုံး 8 လုံး ရှိရမည်။",
        ),
      );
      return;
    }
    if (mode === "signup" && password !== confirmPassword) {
      setError(
        t(
          "Passwords do not match. Please enter the same password in both fields.",
          "စကားဝှက်များ မကိုက်ညီပါ။ အကွက်နှစ်ခုစလုံးတွင် တူညီသော စကားဝှက် ထည့်ပါ။",
        ),
      );
      return;
    }
    setEmail(nextEmail);
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data: signUpData, error: signUpError } = await client.auth.signUp({
          email: nextEmail,
          password,
        });
        if (signUpError) {
          setError(
            signUpError.code === "weak_password"
              ? t(
                  "Choose a stronger password and try again.",
                  "ပိုအားကောင်းသော စကားဝှက် ရွေးပြီး ထပ်စမ်းပါ။",
                )
              : t(
                  "We could not create this account. Check your details and try again.",
                  "ဤအကောင့်ကို ဖန်တီး၍ မရပါ။ အချက်အလက်များကို စစ်ပြီး ထပ်စမ်းပါ။",
                ),
          );
        } else if (signUpData.session) {
          setNotice(
            t(
              "Account created. You are now signed in.",
              "အကောင့် ဖန်တီးပြီးပါပြီ။ ယခု sign in ဝင်ထားသည်။",
            ),
          );
        } else {
          setNotice(
            t(
              "Account created, but Supabase email confirmation prevented sign-in. Ask the admin to disable Confirm email in Supabase Auth settings or confirm the address in the Supabase dashboard.",
              "အကောင့် ဖန်တီးပြီးပါပြီ၊ သို့သော် Supabase email confirmation ကြောင့် sign in မဝင်နိုင်ပါ။ Admin ကို Supabase Auth settings တွင် Confirm email ပိတ်ရန် သို့မဟုတ် Supabase dashboard တွင် အီးမေးလ်ကို အတည်ပြုရန် တောင်းဆိုပါ။",
            ),
          );
        }
        return;
      }
      const { error: signInError } = await client.auth.signInWithPassword({
        email: nextEmail,
        password,
      });
      if (!signInError) return;
      if (
        signInError.code === "email_not_confirmed" ||
        signInError.message.toLowerCase().includes("email not confirmed")
      ) {
        setError(
          t(
            "This email is not confirmed. Ask the admin to disable Confirm email in Supabase Auth settings or confirm the address in the Supabase dashboard.",
            "ဤအီးမေးလ်ကို အတည်မပြုရသေးပါ။ Admin ကို Supabase Auth settings တွင် Confirm email ပိတ်ရန် သို့မဟုတ် Supabase dashboard တွင် အီးမေးလ်ကို အတည်ပြုရန် တောင်းဆိုပါ။",
          ),
        );
      } else if (signInError.status === 429) {
        setError(
          t(
            "Too many attempts. Wait a moment, then try again.",
            "ကြိုးစားမှု များလွန်းနေသည်။ ခဏစောင့်ပြီး ထပ်စမ်းပါ။",
          ),
        );
      } else {
        setError(t("Invalid email or password.", "အီးမေးလ် သို့မဟုတ် စကားဝှက် မှားနေသည်။"));
      }
    } catch {
      setError(
        t(
          "We could not complete that request. Check your details and try again shortly.",
          "ထိုတောင်းဆိုမှုကို မပြီးမြောက်နိုင်ပါ။ အချက်အလက်များကို စစ်ပြီး ခဏအကြာ ထပ်စမ်းပါ။",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!client) return;
    const { error: signOutError } = await client.auth.signOut();
    if (signOutError)
      setError(
        t("We could not sign you out. Please try again.", "Sign out မလုပ်နိုင်ပါ။ ထပ်စမ်းပါ။"),
      );
  }

  if (loading)
    return (
      <div className="account-panel" role="status">
        {t("Checking account…", "အကောင့်ကို စစ်ဆေးနေသည်…")}
      </div>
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
        {error && (
          <p className="account-message error" role="alert">
            {error}
          </p>
        )}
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
          {mode === "signup"
            ? t("Create your account", "သင့်အကောင့် ဖန်တီးပါ")
            : t("Sign in to DELTA VAULT", "DELTA VAULT သို့ Sign in လုပ်ပါ")}
        </h2>
        <p>
          {mode === "signup"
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
      <form className="account-form" onSubmit={submitCredentials}>
        <label htmlFor="account-email">{t("Email address", "အီးမေးလ်လိပ်စာ")}</label>
        <input
          id="account-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <label htmlFor="account-password">{t("Password", "စကားဝှက်")}</label>
        <input
          id="account-password"
          name="password"
          type="password"
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          minLength={8}
          required
        />
        {mode === "signup" && (
          <>
            <label htmlFor="account-confirm-password">
              {t("Confirm password", "စကားဝှက် ထပ်မံထည့်ပါ")}
            </label>
            <input
              id="account-confirm-password"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </>
        )}
        <button className="primary-button" type="submit" disabled={busy}>
          {busy
            ? t("Please wait…", "ခဏစောင့်ပါ…")
            : mode === "signup"
              ? t("Create account", "အကောင့်ဖန်တီးရန်")
              : t("Sign in", "Sign in")}
        </button>
        <button
          className="text-button"
          type="button"
          onClick={() => {
            setMode(mode === "signup" ? "signin" : "signup");
            setError("");
            setNotice("");
          }}
        >
          {mode === "signup"
            ? t("Already have an account? Sign in", "အကောင့်ရှိပြီးလား? Sign in လုပ်ပါ")
            : t("New here? Create an account", "အသစ်လား? အကောင့်ဖန်တီးပါ")}
        </button>
      </form>
      {notice && (
        <p className="account-message" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="account-message error" role="alert">
          {error}
        </p>
      )}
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
    return compact ? null : (
      <div className="account-panel" role="status">
        {t("Checking account…", "အကောင့်ကို စစ်ဆေးနေသည်…")}
      </div>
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
      <div className="account-panel" role="status">
        {t("Checking your pass…", "သင့် pass ကို စစ်ဆေးနေသည်…")}
      </div>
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
  if (!user || subscriptionLoading) return null;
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
