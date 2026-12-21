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
