-- MindBid — Migration 010: Concurrent Private Friend Room Limit (Max 5 Open) + 24h Stale Cleanup
-- Keeps total Private Friend games unlimited & free forever while preventing database spam:
--   1. Auto-expires unjoined 'waiting' rooms older than 24 hours so forgotten invites never count.
--   2. Caps concurrent open friend rooms (waiting or active) at 5 per player using an atomic
--      per-user advisory lock so rapid taps cannot bypass the cap.

create or replace function public.create_friend_room(
  p_mode text default 'friend_async',
  p_is_shadow boolean default false
)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_open_count int := 0;
  v_match public.matches;
  v_order smallint[];
  v_surge smallint;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if p_mode not in ('friend_live', 'friend_async') then
    raise exception 'Invalid friend mode';
  end if;

  -- Serialize room creation per user so rapid taps cannot bypass the 5-room cap
  perform pg_advisory_xact_lock(hashtext('friend_room:' || v_uid::text));

  perform public.ensure_profile();

  -- Auto-expire this user's unjoined waiting rooms older than 24 hours
  update public.matches
  set status = 'abandoned',
      round_deadline = null,
      updated_at = now()
  where player1_id = v_uid
    and mode in ('friend_live', 'friend_async')
    and status = 'waiting'
    and created_at < now() - interval '24 hours';

  -- Enforce max 5 concurrent open (waiting or active) friend rooms per player
  select count(*) into v_open_count
  from public.matches
  where mode in ('friend_live', 'friend_async')
    and status in ('waiting', 'active')
    and (player1_id = v_uid or player2_id = v_uid);

  if v_open_count >= 5 then
    raise exception 'You already have 5 open friend rooms. Finish or tap ✕ on an old room first.';
  end if;

  v_order := public.generate_auction_order();
  v_surge := (4 + floor(random() * 7))::smallint;

  insert into public.matches (
    room_code, mode, is_shadow, status, seed, auction_order, surge_round, player1_id
  )
  values (
    public.generate_room_code(),
    p_mode,
    coalesce(p_is_shadow, false),
    'waiting',
    (10000 + floor(random() * 900000))::int,
    v_order,
    v_surge,
    v_uid
  )
  returning * into v_match;

  return v_match;
end;
$$;

grant execute on function public.create_friend_room(text, boolean) to authenticated;
