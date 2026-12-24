import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

const ADMIN_EMAIL = "acagaming75@gmail.com";
export const ADMIN_SESSION_COOKIE = "dv-admin-session";
type AuthenticatedAdmin = { user: User; database: SupabaseClient };
type AuthResult = { admin: AuthenticatedAdmin } | { response: Response };

function serverEnv(name: string): string | undefined {
  return process.env[name];
}

function noStoreJson(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export async function verifySubscriptionAdminToken(
  token: string | undefined,
): Promise<{ user: User } | { response: Response }> {
  if (!token) return { response: noStoreJson({ error: "Sign in to continue." }, 401) };
  const url = serverEnv("SUPABASE_URL") ?? serverEnv("NEXT_PUBLIC_SUPABASE_URL");
  const publicKey =
    serverEnv("SUPABASE_PUBLISHABLE_KEY") ??
    serverEnv("SUPABASE_ANON_KEY") ??
    serverEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ??
    serverEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !publicKey) {
    return { response: noStoreJson({ error: "Admin service is temporarily unavailable." }, 503) };
  }

  const authClient = createClient(url, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user)
    return { response: noStoreJson({ error: "Your session has expired." }, 401) };
  if (data.user.email?.toLowerCase() !== ADMIN_EMAIL || !data.user.email_confirmed_at) {
    return { response: noStoreJson({ error: "Forbidden." }, 403) };
  }
  return { user: data.user };
}

export async function requireSubscriptionAdmin(request: Request): Promise<AuthResult> {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  const identity = await verifySubscriptionAdminToken(token);
  if ("response" in identity) return identity;

  const url = serverEnv("SUPABASE_URL") ?? serverEnv("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = serverEnv("SUPABASE_SECRET_KEY") ?? serverEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    return { response: noStoreJson({ error: "Admin service is temporarily unavailable." }, 503) };
  }
  const database = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return { admin: { user: identity.user, database } };
}

export type ScannerSubscriptionState = {
  active: boolean;
  status: string;
  plan: string | null;
  expiresAt: string | null;
};

type ScannerAccess = {
  user: User;
  subscription: ScannerSubscriptionState;
  database: SupabaseClient;
};

type ScannerSubscriptionRecord = {
  status: string;
  plan: string | null;
  expires_at: string | null;
};

export function resolveScannerSubscriptionState(
  rows: readonly ScannerSubscriptionRecord[],
  now = Date.now(),
): ScannerSubscriptionState {
  const active = rows.find(
    (row) =>
      row.status === "active" && Boolean(row.expires_at) && Date.parse(row.expires_at!) > now,
  );
  const pending = rows.find((row) => row.status === "pending");
  const expired = rows.find(
    (row) =>
      row.status === "expired" ||
      (row.status === "active" && Boolean(row.expires_at) && Date.parse(row.expires_at!) <= now),
  );
  const current = active ?? expired;
  return {
    active: Boolean(active),
    status: active
      ? "active"
      : pending
        ? "pending"
        : expired
          ? expired.status === "active"
            ? "expired"
            : expired.status
          : "none",
    plan: current?.plan ?? null,
    expiresAt: current?.expires_at ?? null,
  };
}
type ScannerAccessResult =
  { access: ScannerAccess } | { response: Response; reason: string; userId?: string };

export async function getScannerSubscriptionAccess(request: Request): Promise<ScannerAccessResult> {
  const url = serverEnv("SUPABASE_URL") ?? serverEnv("NEXT_PUBLIC_SUPABASE_URL");
  const publicKey =
    serverEnv("SUPABASE_PUBLISHABLE_KEY") ??
    serverEnv("SUPABASE_ANON_KEY") ??
    serverEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ??
    serverEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const serviceKey = serverEnv("SUPABASE_SECRET_KEY") ?? serverEnv("SUPABASE_SERVICE_ROLE_KEY");
  const token = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if (!token)
    return {
      response: noStoreJson({ error: "Sign in to run a scan." }, 401),
      reason: "Authentication failed: sign in to run a scan.",
    };
  if (!url || !publicKey || !serviceKey)
    return {
      response: noStoreJson({ error: "Subscription access is temporarily unavailable." }, 503),
      reason: "Subscription service configuration is unavailable.",
    };

  const authClient = createClient(url, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user)
    return {
      response: noStoreJson({ error: "Your session has expired. Sign in again to scan." }, 401),
      reason: "Authentication failed: session expired.",
    };
  if (!authData.user.email_confirmed_at)
    return {
      response: noStoreJson({ error: "Verify your email before running a scan." }, 403),
      reason: "Authentication failed: email is not verified.",
      userId: authData.user.id,
    };

  const database = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: records, error } = await database
    .from("subscriptions")
    .select("plan,status,expires_at,created_at")
    .eq("user_id", authData.user.id)
    .order("created_at", { ascending: false });
  if (error)
    return {
      response: noStoreJson({ error: "Subscription status is temporarily unavailable." }, 503),
      reason: "Subscription status query failed.",
      userId: authData.user.id,
    };

  const subscription = resolveScannerSubscriptionState(records ?? []);
  return { access: { user: authData.user, subscription, database } };
}

export async function requireActiveSubscriber(
  request: Request,
): Promise<{ subscriber: { user: User; database: SupabaseClient } } | { response: Response }> {
  const url = serverEnv("SUPABASE_URL") ?? serverEnv("NEXT_PUBLIC_SUPABASE_URL");
  const publicKey =
    serverEnv("SUPABASE_PUBLISHABLE_KEY") ??
    serverEnv("SUPABASE_ANON_KEY") ??
    serverEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ??
    serverEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const serviceKey = serverEnv("SUPABASE_SECRET_KEY") ?? serverEnv("SUPABASE_SERVICE_ROLE_KEY");
  const token = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if (!token) return { response: noStoreJson({ error: "Sign in to continue." }, 401) };
  if (!url || !publicKey || !serviceKey) {
    return {
      response: noStoreJson({ error: "Subscription access is temporarily unavailable." }, 503),
    };
  }

  const authClient = createClient(url, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user)
    return { response: noStoreJson({ error: "Your session has expired." }, 401) };
  if (!data.user.email_confirmed_at) {
    return {
      response: noStoreJson({ error: "Verify your email before accessing premium features." }, 403),
    };
  }

  const database = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: passes, error: passError } = await database
    .from("subscriptions")
    .select("id")
    .eq("user_id", data.user.id)
    .eq("status", "active")
    .gt("expires_at", new Date().toISOString())
    .limit(1);
  if (passError) {
    return {
      response: noStoreJson({ error: "Subscription access is temporarily unavailable." }, 503),
    };
  }
  if (!passes?.length) {
    return { response: noStoreJson({ error: "An active subscription is required." }, 403) };
  }
  return { subscriber: { user: data.user, database } };
}

export { noStoreJson };
