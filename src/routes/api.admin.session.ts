import { createFileRoute } from "@tanstack/react-router";
import {
  ADMIN_SESSION_COOKIE,
  verifySubscriptionAdminToken,
} from "@/lib/subscription-admin.server";

const clearedSessionCookie = `${ADMIN_SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;

function isSameOriginRequest(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

function json(body: unknown, status: number, cookie?: string) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  if (cookie) headers.set("Set-Cookie", cookie);
  return new Response(JSON.stringify(body), { status, headers });
}

export const Route = createFileRoute("/api/admin/session")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginRequest(request))
          return json({ error: "Forbidden." }, 403, clearedSessionCookie);
        const token = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
        const identity = await verifySubscriptionAdminToken(token);
        if ("response" in identity) {
          const headers = new Headers(identity.response.headers);
          headers.set("Set-Cookie", clearedSessionCookie);
          return new Response(identity.response.body, {
            status: identity.response.status,
            statusText: identity.response.statusText,
            headers,
          });
        }
        const cookie = `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token!)}; Max-Age=3600; Path=/; HttpOnly; Secure; SameSite=Lax`;
        return json({ ok: true }, 200, cookie);
      },
      DELETE: async ({ request }) => {
        if (!isSameOriginRequest(request))
          return json({ error: "Forbidden." }, 403, clearedSessionCookie);
        return new Response(null, {
          status: 204,
          headers: { "Cache-Control": "no-store", "Set-Cookie": clearedSessionCookie },
        });
      },
    },
  },
});
