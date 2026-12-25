import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { MentorReviewRow } from "@/lib/mentor-review";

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

export type SubscriptionRow = {
  id: string;
  user_id: string;
  plan: "weekly" | "monthly";
  status: "pending" | "active" | "rejected" | "revoked" | "expired";
  price_cents: number;
  request_note: string | null;
  starts_at: string | null;
  expires_at: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  created_at: string;
};

export type JournalTradeRow = {
  id: string;
  user_id: string;
  instrument: "XAUUSD" | "EURUSD" | "GBPUSD" | "USDJPY";
  direction: "Buy" | "Sell";
  outcome: "Win" | "Loss" | "Break-even";
  pnl_usd: number;
  risk_percent: number;
  risk_reward: number | null;
  emotion: string;
  setup_rating: string;
  reflection: string;
  traded_at: string;
  created_at: string;
  session: string;
  setup_type: string;
  followed_plan: boolean | null;
  mistake_tags: string[];
  r_multiple: number | null;
  before_image_path: string | null;
  after_image_path: string | null;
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
      subscriptions: {
        Row: SubscriptionRow;
        Insert: Omit<
          SubscriptionRow,
          | "id"
          | "created_at"
          | "starts_at"
          | "expires_at"
          | "reviewed_at"
          | "reviewed_by"
          | "request_note"
        > & {
          id?: string;
          created_at?: string;
          request_note?: string | null;
          starts_at?: string | null;
          expires_at?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
        };
        Update: Partial<Omit<SubscriptionRow, "id" | "user_id" | "created_at">>;
        Relationships: [];
      };
      journal_trades: {
        Row: JournalTradeRow;
        Insert: Omit<JournalTradeRow, "created_at"> & { created_at?: string };
        Update: Partial<Omit<JournalTradeRow, "id" | "user_id" | "created_at">>;
        Relationships: [];
      };
      profiles: {
        Row: { id: string; email: string; role: "user" | "admin"; created_at: string };
        Insert: { id: string; email: string; role?: "user" | "admin"; created_at?: string };
        Update: Partial<{ email: string; role: "user" | "admin" }>;
        Relationships: [];
      };
      mentor_reviews: {
        Row: MentorReviewRow;
        Insert: Omit<MentorReviewRow, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<MentorReviewRow, "id" | "user_id" | "created_at">>;
        Relationships: [];
      };
      ai_daily_usage: {
        Row: {
          user_id: string;
          usage_date: string;
          feature: "mentor_trade" | "mentor_weekly" | "screenshot_scan";
          used: number;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          usage_date?: string;
          feature: "mentor_trade" | "mentor_weekly" | "screenshot_scan";
          used?: number;
          updated_at?: string;
        };
        Update: Partial<{ used: number; updated_at: string }>;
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

// Sign-up runs on a throwaway client that never persists its session. The shared
// app client therefore never receives a SIGNED_IN session, so the new account
// always goes through the explicit sign-in step without a sign-out request.
export function createEmailSignupClient(): SupabaseClient<Database> | null {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const key = publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient<Database>(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: "delta-vault-signup",
    },
  });
}

export async function getVaultAccessToken(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error) return null;
  return data.session?.access_token ?? null;
}

export type ScannerSignalRow = SignalRow;
