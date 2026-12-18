-- MindBid — Migration 007: Shadow Mode (Hidden-Stack Private Friend Rooms)
-- Adds `is_shadow` flag to public.matches, updates create_friend_room with an optional
-- backward-compatible `p_is_shadow` parameter, and preserves `is_shadow` on instant rematch.

-- 1. Add is_shadow column to matches (defaults to false for full v1.0 compatibility)
alter table public.matches
  add column if not exists is_shadow boolean not null default false;

-- 2. Replace 1-arg create_friend_room with 2-arg version (drop 1-arg overload to prevent PostgREST ambiguity)
drop function if exists public.create_friend_room(text);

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
  v_match public.matches;
  v_order smallint[];
  v_surge smallint;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if p_mode not in ('friend_live', 'friend_async') then
    raise exception 'Invalid friend mode';
  end if;

  perform public.ensure_profile();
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

-- 3. Preserve is_shadow when starting an instant 1-tap friend rematch
create or replace function public.request_friend_rematch(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_orig public.matches;
  v_rematch public.matches;
  v_deadline timestamptz;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  perform public.ensure_profile();

  -- Lock the finished match so simultaneous rematch taps never spawn 2 rooms
  select * into v_orig
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    raise exception 'Match not found';
  end if;

  if v_orig.mode not in ('friend_live', 'friend_async') then
    raise exception 'Instant rematch is only available for friend matches';
  end if;

  if v_orig.status <> 'finished' then
    raise exception 'Match is not finished yet';
  end if;

  if v_orig.player2_id is null then
    raise exception 'Match never had two players';
  end if;

  if v_uid <> v_orig.player1_id and v_uid <> v_orig.player2_id then
    raise exception 'You are not a player in this match';
  end if;

  -- If the other friend (or caller) already initiated a rematch, join or return it
  if v_orig.rematch_match_id is not null then
    select * into v_rematch
    from public.matches
    where id = v_orig.rematch_match_id
    for update;

    if found then
      -- Second friend accepting the waiting rematch starts Round 1 immediately
      if v_rematch.status = 'waiting' and v_rematch.player1_id <> v_uid then
        v_deadline := case
          when v_rematch.mode = 'friend_async' then now() + interval '24 hours'
          else now() + interval '12 seconds'
        end;

        update public.matches
        set player2_id = v_uid,
            status = 'active',
            round_deadline = v_deadline,
            updated_at = now()
        where id = v_rematch.id
        returning * into v_rematch;
      end if;

      return v_rematch;
    end if;
  end if;

  -- First friend tapping Rematch creates the new room in 'waiting' state (fair clock + same mode/shadow!)
  insert into public.matches (
    room_code, mode, is_shadow, status, seed, auction_order, surge_round, player1_id
  )
  values (
    public.generate_room_code(),
    v_orig.mode,
    coalesce(v_orig.is_shadow, false),
    'waiting',
    (10000 + floor(random() * 900000))::int,
    public.generate_auction_order(),
    (4 + floor(random() * 7))::smallint,
    v_uid
  )
  returning * into v_rematch;

  -- Link original match -> triggers Realtime UPDATE so the other friend sees Accept Rematch!
  update public.matches
  set rematch_match_id = v_rematch.id,
      updated_at = now()
  where id = v_orig.id;

  return v_rematch;
end;
$$;

grant execute on function public.create_friend_room(text, boolean) to authenticated;
grant execute on function public.request_friend_rematch(uuid) to authenticated;
