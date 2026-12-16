-- MindBid Migration 005: Security Hardening
-- Fixes 2 critical client-side tamper vectors:
--   1. Column-level UPDATE privileges on public.profiles so authenticated clients
--      can ONLY edit cosmetic fields (username, theme_id, avatar_color, expo_push_token)
--      and can NEVER self-grant is_lifetime, modify elo/wins/losses, or reset daily_online_matches.
--   2. Removes direct client INSERT on public.daily_runs (forces all submissions through
--      bounds-validated submit_daily_run RPC) and enforces daily free quota + ELO/bait bounds
--      inside record_bot_ranked_result().

-- 1. Lock down direct column updates on public.profiles
revoke update on public.profiles from anon, authenticated;
grant update (username, theme_id, avatar_color, expo_push_token) on public.profiles to authenticated;

-- 2. Block direct client inserts into public.daily_runs (use validated RPC only)
drop policy if exists "daily_insert_own" on public.daily_runs;

-- 3. Harden submit_daily_run with strict server-side range validation (matching exact smallint signature)
drop function if exists public.submit_daily_run(date, boolean, integer, integer, integer);

create or replace function public.submit_daily_run(
  p_day_key date,
  p_won boolean,
  p_tiles_owned smallint,
  p_energy_left smallint,
  p_rounds_played smallint
)
returns public.daily_runs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.daily_runs;
  v_today date := (now() at time zone 'utc')::date;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if p_day_key is null or p_day_key < v_today - 1 or p_day_key > v_today + 1 then
    raise exception 'Invalid daily date key';
  end if;
  if p_tiles_owned < 0 or p_tiles_owned > 25 then
    raise exception 'Invalid tiles_owned value';
  end if;
  if p_energy_left < 0 or p_energy_left > 125 then
    raise exception 'Invalid energy_left value';
  end if;
  if p_rounds_played < 1 or p_rounds_played > 25 then
    raise exception 'Invalid rounds_played value';
  end if;

  perform public.ensure_profile();

  insert into public.daily_runs (day_key, user_id, won, tiles_owned, energy_left, rounds_played)
  values (p_day_key, v_uid, p_won, p_tiles_owned, p_energy_left, p_rounds_played)
  on conflict (day_key, user_id) do nothing
  returning * into v_row;

  if v_row.id is null then
    select * into v_row from public.daily_runs where day_key = p_day_key and user_id = v_uid;
  end if;
  return v_row;
end;
$$;

-- 4. Harden record_bot_ranked_result with 3/day free quota & bounded ELO/bait inputs
create or replace function public.record_bot_ranked_result(
  p_won boolean,
  p_draw boolean,
  p_opponent_elo integer,
  p_best_bait integer default 0
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles;
  v_k numeric;
  v_safe_opp_elo integer;
  v_safe_bait integer;
  v_expected numeric;
  v_score numeric;
  v_delta int;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  v_me := public.ensure_profile();

  -- Enforce free-tier 3/day online ranked cap server-side
  if not v_me.is_lifetime and v_me.daily_online_matches >= 3 then
    raise exception 'Daily free ranked limit reached';
  end if;

  -- Clamp opponent ELO within realistic matchmaking band (+-150 of player ELO)
  v_safe_opp_elo := least(greatest(coalesce(p_opponent_elo, v_me.elo), v_me.elo - 150), v_me.elo + 150);
  v_safe_bait := least(greatest(coalesce(p_best_bait, 0), 0), 125);

  v_k := case when v_me.matches_played < 20 then 32 else 20 end;
  v_expected := 1.0 / (1.0 + power(10.0, (v_safe_opp_elo - v_me.elo)::numeric / 400.0));
  v_score := case when p_draw then 0.5 when p_won then 1.0 else 0.0 end;
  v_delta := round(v_k * (v_score - v_expected))::int;

  update public.profiles
  set elo = greatest(100, elo + v_delta),
      matches_played = matches_played + 1,
      wins = wins + case when p_won and not p_draw then 1 else 0 end,
      losses = losses + case when not p_won and not p_draw then 1 else 0 end,
      draws = draws + case when p_draw then 1 else 0 end,
      best_bait_amount = greatest(best_bait_amount, v_safe_bait),
      daily_online_matches = daily_online_matches + 1
  where id = v_uid
  returning * into v_me;

  return v_me;
end;
$$;
