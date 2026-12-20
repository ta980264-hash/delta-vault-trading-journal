import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type SignalRow = {
  id: string;
  user_id: string;
  created_at: string;
  mode: "automated" | "screenshot";
  verdict: "BUY" | "SELL" | "WAIT";
  confidence: number;
  entry: number | null;
  stop_loss: number | null;
  take_profit: number | null;
  risk_reward: number | null;
  outcome: "Open" | "SL" | "BE" | "Trailed" | "TP";
  mentor_note: string;
  analysis: Json;
};

type Database = {
  public: {
    Tables: {
      scanner_signals: {
        Row: SignalRow;
        Insert: Omit<SignalRow, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Omit<SignalRow, "id" | "user_id" | "created_at">>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

const publicEnv = import.meta.env as ImportMetaEnv & {
  readonly NEXT_PUBLIC_SUPABASE_URL?: string;
  readonly NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL?: string;
};

let singleton: SupabaseClient<Database> | null = null;

export function getSupabaseClient(): SupabaseClient<Database> | null {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const key = publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  singleton ??= createClient<Database>(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce",
    },
  });
  return singleton;
}

export function getSupabaseEmailRedirectUrl(): string {
  return (
    publicEnv.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ?? `${window.location.origin}/auth/callback`
  );
}

export type ScannerSignalRow = SignalRow;
