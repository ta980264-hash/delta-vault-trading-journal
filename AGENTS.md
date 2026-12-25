<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

## DELTA VAULT architecture

- Keep each primary bottom-navigation destination in a separate TanStack route so navigation remains shareable.
- Shared presentation lives in src/components/vault.tsx; use semantic theme tokens in src/styles.css for consistent dark surfaces.
- The scanner uses authenticated live market/news inputs and stores user-owned signals in Supabase. Keep price feeds, volume-derived CVD and risk gates clearly labeled as approximations; never imply exchange-level order flow, guaranteed results, or order execution. Results show key levels and liquidity zones (equal highs/lows, previous-day high/low from the last completed daily candle, swing points, POC/VAH/VAL/LVN). When there is no confirmed market entry (WAIT), show a Limit plan (Buy/Sell Limit zone, SL, TP at minimum 1:3, reason, invalidation, expiry) instead of a bare WAIT, and skip any zone the live spot price has already reached or passed. News bias for gold is derived only from published actual vs forecast values of released high-impact USD releases (TradingView economic calendar, server-side, cached; actual/forecast are never invented, unavailable means "bias unavailable"), combined with active zones as a scenario ("from X, may move to Y"), clearly labeled a scenario, not a guarantee. No new entries from 30 minutes before to 30 minutes after any high-impact USD release; every high-impact USD calendar event is gated regardless of its title.
- Automated scans stay disabled on 1M, 3M and 5M; those timeframes (and every chart timeframe) use Screenshot scan. Screenshot scan sends one fresh TradingView image to the authenticated scanner endpoint for that request only. AI vision (Google Gemini API directly from the server, model `gemini-3.5-flash-lite`, `GEMINI_API_KEY` server-side only — never the Vercel AI Gateway, never in browser code, never logged) transcribes only legible symbol, timeframe, swing highs/lows, visible candles and the latest price; volume is never invented. The rules engine derives trend, key levels (visible swing points, equal highs/lows), liquidity, what to wait for, a Limit plan when there is no confirmed entry, and BUY/SELL/WAIT with Entry, SL, breakeven (+1R), TP and R:R (minimum 1:3) from the visible read only; volume profile, previous-day high/low and news bias are not verified from a screenshot and are never invented. Non-XAUUSD symbols, mismatched timeframes and unclear images return WAIT. The user confirms the AI-read price, results are labeled "Screenshot estimate", and they expire after 2 candles. Volume, CVD, news and session are disclosed as unverified, never treated as passed.
- Journal AI mentor (`/api/mentor`, Pro only): per-trade reviews use journal fields plus the private before/after chart images; weekly reviews cover the seven most recent journal days (grouped in the user's timezone), write three rules for next week and check last week's saved rules. Results are cached in `mentor_reviews` and only regenerated when the trade/week fingerprint changes. Daily per-user limits live in `ai_daily_usage` via the service-role-only `consume_ai_quota` function (screenshot_scan 20, mentor_trade 10, mentor_weekly 3; resets 00:00 UTC). AI failures refund the quota and return rule-based feedback instead. All AI calls check auth and an active subscription server-side and reply in EN or Burmese+Eng.
