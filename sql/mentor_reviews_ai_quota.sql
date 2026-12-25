-- AI mentor reviews (per trade + weekly) and daily per-user AI quotas.
-- Applied to the live Supabase project; keep in sync when the schema changes.

begin;

create table if not exists public.mentor_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('trade','weekly')),
  trade_id uuid,
  week_start date,
  language text not null check (language in ('en','my')),
  source text not null default 'ai' check (source in ('ai','rules')),
  fingerprint text,
  content jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mentor_reviews_target_check check (
    (kind = 'trade' and trade_id is not null and week_start is null)
    or (kind = 'weekly' and week_start is not null and trade_id is null)
  )
);

create unique index if not exists mentor_reviews_trade_unique
  on public.mentor_reviews (user_id, trade_id, language) where kind = 'trade';
create unique index if not exists mentor_reviews_weekly_unique
  on public.mentor_reviews (user_id, week_start, language) where kind = 'weekly';
create index if not exists mentor_reviews_user_idx on public.mentor_reviews (user_id, created_at desc);

alter table public.mentor_reviews enable row level security;

drop policy if exists mentor_reviews_select_own on public.mentor_reviews;
drop policy if exists mentor_reviews_insert_own on public.mentor_reviews;
drop policy if exists mentor_reviews_update_own on public.mentor_reviews;
drop policy if exists mentor_reviews_delete_own on public.mentor_reviews;
create policy mentor_reviews_select_own on public.mentor_reviews for select to authenticated using (auth.uid() = user_id);
create policy mentor_reviews_insert_own on public.mentor_reviews for insert to authenticated with check (auth.uid() = user_id);
create policy mentor_reviews_update_own on public.mentor_reviews for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy mentor_reviews_delete_own on public.mentor_reviews for delete to authenticated using (auth.uid() = user_id);

create table if not exists public.ai_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default ((now() at time zone 'utc')::date),
  feature text not null check (feature in ('mentor_trade','mentor_weekly','screenshot_scan')),
  used integer not null default 0 check (used >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date, feature)
);

alter table public.ai_daily_usage enable row level security;

drop policy if exists ai_daily_usage_select_own on public.ai_daily_usage;
create policy ai_daily_usage_select_own on public.ai_daily_usage for select to authenticated using (auth.uid() = user_id);

-- Atomic daily counter used only by the server (service_role). Daily limits:
-- screenshot_scan 20, mentor_trade 10, mentor_weekly 3 (resets 00:00 UTC).
create or replace function public.consume_ai_quota(p_user_id uuid, p_feature text, p_limit integer)
returns table (allowed boolean, remaining integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
  v_date date := (now() at time zone 'utc')::date;
begin
  if p_user_id is null or p_feature not in ('mentor_trade','mentor_weekly','screenshot_scan') or p_limit is null or p_limit <= 0 then
    return query select false, 0;
    return;
  end if;

  insert into public.ai_daily_usage as u (user_id, usage_date, feature, used)
  values (p_user_id, v_date, p_feature, 1)
  on conflict (user_id, usage_date, feature)
  do update set used = u.used + 1, updated_at = now()
  where u.used < p_limit
  returning u.used into v_used;

  if v_used is null then
    select u2.used into v_used
      from public.ai_daily_usage u2
     where u2.user_id = p_user_id and u2.usage_date = v_date and u2.feature = p_feature;
    return query select false, greatest(p_limit - coalesce(v_used, p_limit), 0);
    return;
  end if;

  return query select true, greatest(p_limit - v_used, 0);
end;
$$;

revoke all on function public.consume_ai_quota(uuid, text, integer) from public;
revoke all on function public.consume_ai_quota(uuid, text, integer) from anon;
revoke all on function public.consume_ai_quota(uuid, text, integer) from authenticated;
grant execute on function public.consume_ai_quota(uuid, text, integer) to service_role;

commit;
