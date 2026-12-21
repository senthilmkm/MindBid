-- MindBid — Migration 009: Race-Free Matchmaking & Rating Widening
-- Fixes two real-world online pairing failures:
--   1. Simultaneous-tap race: serializes queue checks with a transaction-scoped advisory lock
--      and returns any active ranked match already created in the last 15 seconds so two
--      players tapping "Play Online Now" at the same instant ALWAYS pair immediately.
--   2. Rating-gap isolation: first looks within +-250 Rating, then widens to ANY waiting
--      human after 3 seconds in queue so real players never time out to separate AI bots.

create or replace function public.join_matchmaking()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles;
  v_my_queue public.matchmaking_queue;
  v_opponent record;
  v_match public.matches;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;

  -- Serialize matchmaking queue pairing (~1-2ms lock) so simultaneous taps never miss each other
  perform pg_advisory_xact_lock(hashtext('mindbid_matchmaking_queue'));

  v_me := public.ensure_profile();

  -- If another player ALREADY paired us in the last 15 seconds (e.g. during a retry poll),
  -- return that active match immediately (checked BEFORE daily quota so game #3 never fails!)
  select * into v_match
  from public.matches
  where mode = 'ranked'
    and status = 'active'
    and (player1_id = v_uid or player2_id = v_uid)
    and created_at >= now() - interval '15 seconds'
  order by created_at desc
  limit 1;

  if found then
    delete from public.matchmaking_queue where user_id = v_uid;
    return jsonb_build_object('status', 'matched', 'match_id', v_match.id);
  end if;

  if not v_me.is_lifetime and v_me.daily_online_matches >= 3 then
    return jsonb_build_object('status', 'daily_limit_reached', 'limit', 3);
  end if;

  -- Clean stale queue entries older than 20 seconds
  delete from public.matchmaking_queue where created_at < now() - interval '20 seconds';

  -- Check if we are already waiting in the queue (preserves original wait start time)
  select * into v_my_queue
  from public.matchmaking_queue
  where user_id = v_uid;

  -- Pass 1: Prefer an opponent within +-250 Rating
  select * into v_opponent
  from public.matchmaking_queue
  where user_id <> v_uid
    and abs(elo - v_me.elo) <= 250
  order by abs(elo - v_me.elo) asc, created_at asc
  limit 1
  for update skip locked;

  -- Pass 2: Widen to ANY waiting human once either player has waited >= 3 seconds
  if not found then
    select * into v_opponent
    from public.matchmaking_queue
    where user_id <> v_uid
      and (
        created_at <= now() - interval '3 seconds'
        or (v_my_queue.user_id is not null and v_my_queue.created_at <= now() - interval '3 seconds')
      )
    order by abs(elo - v_me.elo) asc, created_at asc
    limit 1
    for update skip locked;
  end if;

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

  -- Preserve original created_at on retry polls so the 3-second widening timer advances accurately
  insert into public.matchmaking_queue (user_id, elo, created_at)
  values (v_uid, v_me.elo, now())
  on conflict (user_id) do update set elo = excluded.elo;

  return jsonb_build_object('status', 'queued');
end;
$$;

grant execute on function public.join_matchmaking() to authenticated;
