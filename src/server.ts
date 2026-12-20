import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import {
  ADMIN_SESSION_COOKIE,
  verifySubscriptionAdminToken,
} from "./lib/subscription-admin.server";

function readCookie(request: Request, name: string): string | undefined {
  const prefix = `${name}=`;
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  if (!cookie) return undefined;
  try {
    return decodeURIComponent(cookie.slice(prefix.length));
  } catch {
    return undefined;
  }
}

async function guardAdminRequest(request: Request): Promise<Response | null> {
  const pathname =
    decodeURIComponent(new URL(request.url).pathname).replace(/\/+$/, "").toLowerCase() || "/";
  const isAdminPage = pathname === "/admin";
  const isSessionSyncRoute =
    pathname === "/api/admin/session" && ["POST", "DELETE"].includes(request.method);
  const isAdminApi =
    (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) && !isSessionSyncRoute;
  if (!isAdminPage && !isAdminApi) return null;

  const bearer = isAdminApi
    ? request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1]
    : undefined;
  const token = bearer ?? readCookie(request, ADMIN_SESSION_COOKIE);
  const authorization = await verifySubscriptionAdminToken(token);
  return "response" in authorization ? authorization.response : null;
}

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const forbidden = await guardAdminRequest(request);
      if (forbidden) return forbidden;
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
