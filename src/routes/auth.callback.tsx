import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { VaultBrand } from "@/components/vault";
import { getSupabaseClient } from "@/lib/supabase";

export const Route = createFileRoute("/auth/callback")({
  validateSearch: (search: Record<string, unknown>) => ({
    code: typeof search["code"] === "string" ? search["code"] : undefined,
    error: typeof search["error"] === "string" ? search["error"] : undefined,
  }),
  component: AuthCallback,
});

function AuthCallback() {
  const { code, error } = Route.useSearch();
  const navigate = useNavigate();
  const [message, setMessage] = useState("Verifying your email link…");

  useEffect(() => {
    let active = true;
    async function completeSignIn() {
      if (error) {
        setMessage(
          "The confirmation link could not be verified. Return to the scanner and request a new one.",
        );
        return;
      }
      if (!code) {
        setMessage("The confirmation link is missing its verification code.");
        return;
      }
      const client = getSupabaseClient();
      if (!client) {
        setMessage("Account settings are unavailable. Please try again later.");
        return;
      }
      const { error: exchangeError } = await client.auth.exchangeCodeForSession(code);
      if (exchangeError) {
        setMessage(
          "This confirmation link is expired or has already been used. Sign in or request a new link.",
        );
        return;
      }
      if (active) await navigate({ to: "/scanner", search: { timeframe: "15M" }, replace: true });
    }
    void completeSignIn();
    return () => {
      active = false;
    };
  }, [code, error, navigate]);

  return (
    <main className="auth-callback-page">
      <VaultBrand className="auth-callback-brand" />
      <section className="glass auth-callback-card" role="status" aria-live="polite">
        <div className="scanner-auth-mark">
          <ShieldCheck size={19} />
        </div>
        <span className="eyebrow">SECURE ACCOUNT ACCESS</span>
        <h1>Email verification</h1>
        <p>{message}</p>
        {message.startsWith("Verifying") && (
          <LoaderCircle size={17} className="spin" aria-hidden="true" />
        )}
      </section>
    </main>
  );
}
