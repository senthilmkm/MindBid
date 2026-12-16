-- MindBid — Migration 003 (Phase 4): Account Deletion (Apple Guideline 5.1.1(v)),
-- Server-Side Daily Free Quota Check, and RevenueCat Entitlement Sync

-- 1. Mandatory Apple App Store Account Deletion RPC
-- Permanently removes the authenticated user from auth.users (cascades to profiles, daily_runs, queue).
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  -- Mark any active matches involving this user as abandoned
  update public.matches
  set status = 'abandoned', updated_at = now()
  where status in ('waiting', 'active')
    and (player1_id = v_uid or player2_id = v_uid);

  -- Delete from auth.users (cascades to public.profiles, matchmaking_queue, daily_runs)
  delete from auth.users where id = v_uid;
end;
$$;

-- 2. Enforce Free-Tier Daily Online Limit (3/day) inside join_matchmaking
create or replace function public.join_matchmaking()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles;
  v_opponent record;
  v_match public.matches;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  v_me := public.ensure_profile();

  if not v_me.is_lifetime and v_me.daily_online_matches >= 3 then
    return jsonb_build_object('status', 'daily_limit_reached', 'limit', 3);
  end if;

  delete from public.matchmaking_queue where created_at < now() - interval '20 seconds';

  select * into v_opponent
  from public.matchmaking_queue
  where user_id <> v_uid
    and abs(elo - v_me.elo) <= 250
  order by abs(elo - v_me.elo) asc, created_at asc
  limit 1
  for update skip locked;

  if found then
    delete from public.matchmaking_queue where user_id in (v_uid, v_opponent.user_id);

    insert into public.matches (
      mode, status, seed, auction_order, surge_round,
      player1_id, player2_id, round_deadline
    )
    values (
      'ranked',
      'active',
      (10000 + floor(random() * 900000))::int,
      public.generate_auction_order(),
      (4 + floor(random() * 7))::smallint,
      v_opponent.user_id,
      v_uid,
      now() + interval '12 seconds'
    )
    returning * into v_match;

    update public.profiles
    set daily_online_matches = daily_online_matches + 1
    where id in (v_uid, v_opponent.user_id);

    return jsonb_build_object('status', 'matched', 'match_id', v_match.id);
  end if;

  insert into public.matchmaking_queue (user_id, elo, created_at)
  values (v_uid, v_me.elo, now())
  on conflict (user_id) do update set elo = excluded.elo, created_at = now();

  return jsonb_build_object('status', 'queued');
end;
$$;

-- 3. RevenueCat Webhook Entitlement Updater (callable by service_role only)
create or replace function public.set_lifetime_status(
  p_user_id uuid,
  p_is_lifetime boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set is_lifetime = p_is_lifetime
  where id = p_user_id;
end;
$$;

revoke all on function public.set_lifetime_status(uuid, boolean) from public;
revoke all on function public.set_lifetime_status(uuid, boolean) from anon;
revoke all on function public.set_lifetime_status(uuid, boolean) from authenticated;
grant execute on function public.set_lifetime_status(uuid, boolean) to service_role;
