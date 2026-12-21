import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Copy, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient, type SubscriptionRow } from "@/lib/supabase";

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
      setError("Account service is temporarily unavailable. Please try again later.");
      return;
    }
    const data = new FormData(event.currentTarget);
    const nextEmail = String(data.get("email") ?? "")
      .trim()
      .toLowerCase();
    const password = String(data.get("password") ?? "");
    const confirmPassword = String(data.get("confirmPassword") ?? "");
    if (mode === "signup" && password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (mode === "signup" && password !== confirmPassword) {
      setError("Passwords do not match. Please enter the same password in both fields.");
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
              ? "Choose a stronger password and try again."
              : "We could not create this account. Check your details and try again.",
          );
        } else if (signUpData.session) {
          setNotice("Account created. You are now signed in.");
        } else {
          setNotice(
            "Account created, but Supabase email confirmation prevented sign-in. Ask the admin to disable Confirm email in Supabase Auth settings or confirm the address in the Supabase dashboard.",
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
          "This email is not confirmed. Ask the admin to disable Confirm email in Supabase Auth settings or confirm the address in the Supabase dashboard.",
        );
      } else if (signInError.status === 429) {
        setError("Too many attempts. Wait a moment, then try again.");
      } else {
        setError("Invalid email or password.");
      }
    } catch {
      setError("We could not complete that request. Check your details and try again shortly.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!client) return;
    const { error: signOutError } = await client.auth.signOut();
    if (signOutError) setError("We could not sign you out. Please try again.");
  }

  if (loading)
    return (
      <div className="account-panel" role="status">
        Checking account…
      </div>
    );
  if (user) {
    return (
      <section className={`account-panel ${compact ? "account-panel-compact" : ""}`}>
        <span className="account-icon">
          <ShieldCheck size={18} />
        </span>
        <div className="account-panel-copy">
          <span className="eyebrow">ACCOUNT SESSION ACTIVE</span>
          <h2>{user.email}</h2>
          <p>Signed in securely with your email and password.</p>
        </div>
        <button type="button" className="secondary-button" onClick={signOut}>
          Sign out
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
        <span className="eyebrow">SECURE ACCOUNT ACCESS</span>
        <h2>{mode === "signup" ? "Create your account" : "Sign in to DELTA VAULT"}</h2>
        <p>
          {mode === "signup"
            ? "Create an account with your email and password."
            : "Sign in with your DELTA VAULT email and password."}
        </p>
      </div>
      <form className="account-form" onSubmit={submitCredentials}>
        <label htmlFor="account-email">Email address</label>
        <input
          id="account-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <label htmlFor="account-password">Password</label>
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
            <label htmlFor="account-confirm-password">Confirm password</label>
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
          {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}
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
          {mode === "signup" ? "Already have an account? Sign in" : "New here? Create an account"}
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
  const planLabel = (plan: SubscriptionRow["plan"]) =>
    plan === "weekly" ? "Weekly $4.99" : "Monthly $14.99";
  if (active) {
    return (
      <span className="subscription-status active">
        {planLabel(active.plan)} · Active until{" "}
        {new Date(active.expires_at!).toLocaleString(undefined, {
          year: "numeric",
          month: "long",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZoneName: "short",
        })}
      </span>
    );
  }
  if (row?.status === "pending")
    return <span className="subscription-status pending">Pending · {planLabel(row.plan)}</span>;
  if (row?.status === "active" || row?.status === "expired")
    return <span className="subscription-status expired">Free · Previous pass expired</span>;
  return <span className="subscription-status">Free</span>;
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
    if (!client || !user) return setError("Sign in before requesting a pass.");
    if (!/^\w{5,32}$/.test(adminTelegramHandle))
      return setError("Telegram requests are temporarily unavailable.");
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
      setError("We could not check your current requests. Please try again later.");
      return;
    }
    if (pendingRows?.length) {
      popup?.close();
      setBusy(false);
      setError("You already have a request pending review.");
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
      setError("We could not save your request. Sign in again or try later.");
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["vault-subscription", user.id] });
    if (popup) popup.location.replace(telegramUrl);
    setMessage("Request saved. Complete your payment details with the admin on Telegram.");
  }

  async function copyRequest() {
    setError("");
    setMessage("");
    if (!client || !user) return setError("Sign in before requesting a pass.");
    setBusy(true);
    const { data: pendingRows, error: pendingError } = await client
      .from("subscriptions")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "pending")
      .limit(1);
    if (pendingError) {
      setBusy(false);
      return setError("We could not check your current requests. Please try again later.");
    }
    if (pendingRows?.length) {
      setBusy(false);
      return setError("You already have a request pending review.");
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
        return setError("We could not save your request. Sign in again or try later.");
      }
    }
    await queryClient.invalidateQueries({ queryKey: ["vault-subscription", user.id] });
    setBusy(false);
    try {
      await navigator.clipboard.writeText(request);
      setMessage(
        pendingRows?.length
          ? "Your existing request was copied. Paste it into the admin Telegram chat."
          : "Request saved and copied. Paste it into the admin Telegram chat.",
      );
    } catch {
      setError("Request saved. Clipboard access is unavailable; copy the request text below.");
    }
  }

  return (
    <article className={`plan-card ${selected ? "plan-card-selected" : ""}`}>
      <div className="plan-card-top">
        <span className="eyebrow">{plan === "weekly" ? "SHORT PASS" : "BEST VALUE"}</span>
        {selected && <span className="subscription-status pending">Pending Approval</span>}
      </div>
      <h3>{plan === "weekly" ? "Weekly Pass" : "Monthly Pro"}</h3>
      <p className="plan-duration">{duration}</p>
      <p className="plan-price">
        <strong>${(price / 100).toFixed(2)}</strong>
        <span> / {plan === "weekly" ? "week" : "month"}</span>
      </p>
      <ul>
        <li>
          <Check size={15} /> Scanner access
        </li>
        <li>
          <Check size={15} /> Market news
        </li>
        <li>
          <Check size={15} /> 7-day mentor psychology review
        </li>
      </ul>
      {user && !hasPending && (
        <label className="plan-request-note">
          Payment reference or note (optional)
          <textarea
            value={requestNote}
            onChange={(event) => setRequestNote(event.target.value.slice(0, 500))}
            maxLength={500}
            rows={3}
            placeholder="Add a payment reference for the admin"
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
          {busy ? "Saving request…" : hasPending ? "Request pending" : "Request access"}
          <ArrowRight size={15} />
        </button>
      ) : (
        <Link to="/account" className="secondary-button">
          Sign in to request <ArrowRight size={15} />
        </Link>
      )}
      {user && !hasPending && (
        <button type="button" className="text-button" onClick={copyRequest}>
          <Copy size={14} /> Copy Payment Request
        </button>
      )}
      {user && !hasPending && (
        <a className="telegram-fallback" href={telegramUrl} target="_blank" rel="noreferrer">
          Open Telegram directly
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
        <summary>Copy request text</summary>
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
        Checking account…
      </div>
    );
  }
  if (!user) {
    return (
      <section className="paywall-wrap">
        {!compact && <AccountPanel compact />}
        <div className="paywall-heading">
          <span className="eyebrow">DELTA VAULT PRO</span>
          <h2>Unlock your trading edge</h2>
          <p>
            Sign in to request a pass. An admin will manually review your payment before access is
            activated.
          </p>
        </div>
        <div className="plans-grid">
          <PlanCard plan="weekly" price={499} duration="7 days of access" selected={false} />
          <PlanCard plan="monthly" price={1499} duration="30 days of access" selected={false} />
        </div>
      </section>
    );
  }
  if (subscriptionLoading)
    return (
      <div className="account-panel" role="status">
        Checking your pass…
      </div>
    );
  if (subscriptionError)
    return (
      <div className="account-panel" role="alert">
        Subscription status is temporarily unavailable. Refresh to try again.
      </div>
    );
  if (activeSubscription) return <>{children}</>;
  return (
    <section className="paywall-wrap">
      <div className="paywall-heading">
        <span className="eyebrow">DELTA VAULT PRO</span>
        <h2>Unlock your trading edge</h2>
        <p>
          Request a pass and an admin will manually review your payment before access is activated.
        </p>
        <SubscriptionStatus row={latestSubscription} active={null} />
      </div>
      <div className="plans-grid">
        <PlanCard
          plan="weekly"
          price={499}
          duration="7 days of access"
          selected={
            latestSubscription?.status === "pending" && latestSubscription.plan === "weekly"
          }
          hasPending={latestSubscription?.status === "pending"}
        />
        <PlanCard
          plan="monthly"
          price={1499}
          duration="30 days of access"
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
  const { user, activeSubscription, latestSubscription, subscriptionLoading } = useVaultAccount();
  if (!user || subscriptionLoading) return null;
  return (
    <div className="account-status-card">
      <span>Profile · {user.email}</span>
      <span className="caption">Email verified · Signed-in session active</span>
      <SubscriptionStatus row={latestSubscription} active={activeSubscription} />
      <Link to="/account" className="text-link">
        Manage account <ArrowRight size={14} />
      </Link>
    </div>
  );
}

export function SignOutButton() {
  const { client, user } = useVaultAccount();
  if (!user)
    return (
      <Link to="/account" className="account-nav">
        Sign in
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
      Sign out
    </button>
  );
}
