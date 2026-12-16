-- MindBid — Migration 006: Instant 1-Tap Friend Rematch & Fun Default Callsigns

-- 1. Link finished friend matches to their instant rematch room
alter table public.matches
  add column if not exists rematch_match_id uuid references public.matches(id) on delete set null;

create index if not exists idx_matches_rematch
  on public.matches(rematch_match_id)
  where rematch_match_id is not null;

-- 2. Fun mind-game default callsign generator (e.g., BluffFox, VoltViper, ZeroKing)
create or replace function public.generate_callsign(p_with_number boolean default false)
returns text
language plpgsql
as $$
declare
  v_prefixes constant text[] := array[
    'Bluff', 'Volt', 'Zero', 'Neon', 'Apex', 'Nova', 'Echo', 'Sly',
    'Pulse', 'Hex', 'Vex', 'Cipher', 'Flash', 'Kairo', 'Frost', 'Ghost'
  ];
  v_suffixes constant text[] := array[
    'Fox', 'Viper', 'Hawk', 'King', 'Wolf', 'Lynx', 'Ace', 'Mind',
    'Crow', 'Shark', 'Owl', 'Spark', 'Blade', 'Knight', 'Rook', 'Sage'
  ];
  v_base text;
begin
  v_base :=
    v_prefixes[1 + floor(random() * array_length(v_prefixes, 1))::int] ||
    v_suffixes[1 + floor(random() * array_length(v_suffixes, 1))::int];

  if p_with_number then
    return v_base || (10 + floor(random() * 89)::int)::text;
  end if;
  return v_base;
end;
$$;

-- 3. Upgrade ensure_profile to assign fun default callsigns instead of Player####
create or replace function public.ensure_profile(p_username text default null)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_name text;
  v_attempt int := 0;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if found then
    -- Reset daily counter on new UTC day
    if v_profile.daily_reset_date < current_date then
      update public.profiles
      set daily_online_matches = 0, daily_reset_date = current_date
      where id = v_uid
      returning * into v_profile;
    end if;
    return v_profile;
  end if;

  v_name := coalesce(nullif(trim(p_username), ''), public.generate_callsign(false));
  loop
    begin
      insert into public.profiles (id, username)
      values (v_uid, v_name)
      returning * into v_profile;
      exit;
    exception when unique_violation then
      v_attempt := v_attempt + 1;
      if v_attempt <= 4 then
        v_name := public.generate_callsign(true);
      else
        v_name := public.generate_callsign(false) || (100 + floor(random() * 899)::int)::text;
      end if;
    end;
  end loop;

  return v_profile;
end;
$$;

-- 4. Atomic 1-Tap Friend Rematch RPC (zero race conditions via SELECT ... FOR UPDATE)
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

  -- First friend tapping Rematch creates the new room in 'waiting' state (fair clock!)
  insert into public.matches (
    room_code, mode, status, seed, auction_order, surge_round, player1_id
  )
  values (
    public.generate_room_code(),
    v_orig.mode,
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

grant execute on function public.generate_callsign(boolean) to authenticated;
grant execute on function public.request_friend_rematch(uuid) to authenticated;
