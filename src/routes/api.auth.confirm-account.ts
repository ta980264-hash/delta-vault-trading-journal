import { createFileRoute } from "@tanstack/react-router";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const requestSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(200),
  })
  .strict();

const ADMIN_PAGE_SIZE = 200;
const ADMIN_MAX_PAGES = 25;

function serverEnv(name: string): string | undefined {
  return process.env[name];
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const requestOrigin = new URL(request.url).origin;
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (origin === requestOrigin) return true;
  if (!forwardedHost) return false;
  try {
    return new URL(origin).host === forwardedHost;
  } catch {
    return false;
  }
}

async function findUserByEmail(admin: SupabaseClient, email: string) {
  for (let page = 1; page <= ADMIN_MAX_PAGES; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: ADMIN_PAGE_SIZE,
    });
    if (error) return null;
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) return match;
    if (data.users.length < ADMIN_PAGE_SIZE) return null;
  }
  return null;
}

export const Route = createFileRoute("/api/auth/confirm-account")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginRequest(request)) return json({ ok: false }, 403);

        let input: z.infer<typeof requestSchema>;
        try {
          const contentLength = Number(request.headers.get("content-length") ?? 0);
          if (contentLength > 2_048) return json({ ok: false }, 413);
          input = requestSchema.parse(await request.json());
        } catch {
          return json({ ok: false }, 400);
        }

        const url = serverEnv("SUPABASE_URL") ?? serverEnv("NEXT_PUBLIC_SUPABASE_URL");
        const publicKey =
          serverEnv("SUPABASE_PUBLISHABLE_KEY") ??
          serverEnv("SUPABASE_ANON_KEY") ??
          serverEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ??
          serverEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
        const serviceKey =
          serverEnv("SUPABASE_SECRET_KEY") ?? serverEnv("SUPABASE_SERVICE_ROLE_KEY");
        if (!url || !publicKey || !serviceKey) return json({ ok: false }, 503);

        const email = input.email.toLowerCase();
        const authClient = createClient(url, publicKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const attempt = await authClient.auth.signInWithPassword({
          email,
          password: input.password,
        });
        if (!attempt.error) return json({ ok: true });

        // Supabase only returns email_not_confirmed after validating the password,
        // so confirming here can never be triggered by someone who lacks the password.
        const unconfirmed =
          attempt.error.code === "email_not_confirmed" ||
          /email not confirmed/i.test(attempt.error.message);
        if (!unconfirmed) return json({ ok: false }, 401);

        const admin = createClient(url, serviceKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const target = await findUserByEmail(admin, email);
        if (!target) return json({ ok: false }, 404);
        if (!target.email_confirmed_at) {
          const { error } = await admin.auth.admin.updateUserById(target.id, {
            email_confirm: true,
          });
          if (error) return json({ ok: false }, 500);
        }
        return json({ ok: true });
      },
    },
  },
});
