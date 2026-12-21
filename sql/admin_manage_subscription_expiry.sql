-- Manual helper for Lovable to apply; this file is intentionally not executed by this workspace.
-- Approval timestamps continue to use the existing subscriptions.reviewed_at column.
-- Authorization remains server-verified and is rechecked against confirmed auth.users.email here.

CREATE OR REPLACE FUNCTION public.admin_manage_subscription(
  p_admin_user_id uuid,
  p_target_user_id uuid,
  p_operation text,
  p_plan text DEFAULT NULL::text,
  p_days integer DEFAULT NULL::integer,
  p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone,
  p_subscription_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_admin_email text;
  v_expiry timestamptz;
  v_subscription_id uuid;
  v_plan text;
  v_price integer;
  v_rows integer;
  v_action text;
begin
  select lower(u.email) into v_admin_email
  from auth.users u
  where u.id = p_admin_user_id and u.email_confirmed_at is not null;

  if v_admin_email is distinct from 'acagaming75@gmail.com' then
    raise exception 'forbidden';
  end if;

  -- Serialize grants and approvals for this member so parallel requests cannot lose an extension.
  perform 1 from auth.users u where u.id = p_target_user_id for update;
  if not found then raise exception 'target user not found'; end if;

  if p_operation in ('grant', 'approve') then
    if p_plan not in ('weekly', 'monthly') then raise exception 'invalid plan'; end if;

    if p_operation = 'grant' then
      if (p_days is null) = (p_expires_at is null) then
        raise exception 'invalid grant parameters';
      end if;
      if p_days is not null and (p_days < 1 or p_days > 3650) then
        raise exception 'grant days must be between 1 and 3650';
      end if;
      if p_days is not null and (
        (p_plan = 'weekly' and p_days <> 7) or
        (p_plan = 'monthly' and p_days <> 30)
      ) then
        raise exception 'grant duration must match the selected plan';
      end if;

      if p_days is not null then
        select greatest(now(), coalesce(max(s.expires_at), now()))
        into v_expiry
        from public.subscriptions s
        where s.user_id = p_target_user_id
          and s.status = 'active'
          and s.expires_at > now();
        v_expiry := v_expiry + make_interval(days => p_days);
      else
        v_expiry := p_expires_at;
      end if;

      if v_expiry <= now() or (p_days is null and v_expiry > now() + interval '3650 days') then
        raise exception 'invalid expiry';
      end if;
    else
      if p_subscription_id is null then raise exception 'subscription id required'; end if;
      select greatest(now(), coalesce(max(s.expires_at), now()))
        + case when p_plan = 'weekly' then interval '7 days' else interval '30 days' end
      into v_expiry
      from public.subscriptions s
      where s.user_id = p_target_user_id
        and s.status = 'active'
        and s.expires_at > now();
    end if;

    v_plan := p_plan;
    v_price := case when v_plan = 'weekly' then 499 else 1499 end;
    v_action := case
      when p_operation = 'grant' and p_days is null then 'grant_custom'
      when v_plan = 'weekly' then 'grant_weekly'
      else 'grant_monthly'
    end;

    if p_operation = 'approve' then
      update public.subscriptions
      set status = 'revoked', reviewed_at = now(), reviewed_by = p_admin_user_id
      where user_id = p_target_user_id and status = 'active' and expires_at > now();

      update public.subscriptions
      set status = 'active', starts_at = now(), expires_at = v_expiry,
          reviewed_at = now(), reviewed_by = p_admin_user_id
      where id = p_subscription_id
        and user_id = p_target_user_id
        and plan = p_plan
        and status = 'pending'
      returning id into v_subscription_id;
      if not found then raise exception 'pending request not found'; end if;
    else
      update public.subscriptions
      set status = 'revoked', reviewed_at = now(), reviewed_by = p_admin_user_id
      where user_id = p_target_user_id and status = 'active' and expires_at > now();

      insert into public.subscriptions
        (user_id, plan, status, price_cents, starts_at, expires_at, reviewed_at, reviewed_by)
      values
        (p_target_user_id, v_plan, 'active', v_price, now(), v_expiry, now(), p_admin_user_id)
      returning id into v_subscription_id;
    end if;

    insert into public.admin_audit_logs (admin_email, target_user_id, action, plan, new_expiry)
    values (v_admin_email, p_target_user_id, v_action, v_plan, v_expiry);

    return jsonb_build_object(
      'id', v_subscription_id,
      'user_id', p_target_user_id,
      'status', 'active',
      'plan', v_plan,
      'expires_at', v_expiry,
      'action', v_action
    );
  elsif p_operation = 'revoke' then
    select s.plan into v_plan
    from public.subscriptions s
    where s.user_id = p_target_user_id and s.status = 'active' and s.expires_at > now()
    order by s.expires_at desc
    limit 1;

    update public.subscriptions
    set status = 'revoked', reviewed_at = now(), reviewed_by = p_admin_user_id
    where user_id = p_target_user_id and status = 'active' and expires_at > now();
    get diagnostics v_rows = row_count;
    if v_rows = 0 then raise exception 'no active subscription'; end if;

    insert into public.admin_audit_logs (admin_email, target_user_id, action, plan, new_expiry)
    values (v_admin_email, p_target_user_id, 'revoke_pro', v_plan, null);

    return jsonb_build_object(
      'user_id', p_target_user_id,
      'status', 'revoked',
      'plan', v_plan,
      'action', 'revoke_pro'
    );
  elsif p_operation = 'reject' then
    if p_subscription_id is null then raise exception 'subscription id required'; end if;

    update public.subscriptions
    set status = 'rejected', reviewed_at = now(), reviewed_by = p_admin_user_id
    where id = p_subscription_id and user_id = p_target_user_id and status = 'pending'
    returning id, plan into v_subscription_id, v_plan;
    if not found then raise exception 'pending request not found'; end if;

    insert into public.admin_audit_logs (admin_email, target_user_id, action, plan, new_expiry)
    values (v_admin_email, p_target_user_id, 'reject_request', v_plan, null);

    return jsonb_build_object(
      'id', v_subscription_id,
      'user_id', p_target_user_id,
      'status', 'rejected',
      'plan', v_plan,
      'action', 'reject_request'
    );
  else
    raise exception 'invalid operation';
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.admin_manage_subscription(uuid, uuid, text, text, integer, timestamptz, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_manage_subscription(uuid, uuid, text, text, integer, timestamptz, uuid) TO service_role;

-- Verify the existing table policies are still present; do not grant client-side write access.
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'subscriptions'
order by policyname;
