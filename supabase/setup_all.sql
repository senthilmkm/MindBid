-- MindBid â€” Migration 001: Core Tables, Indexes, RLS, and Realtime
-- Target: Supabase PostgreSQL 15+

create extension if not exists pgcrypto;

-- 1. Player Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (char_length(username) between 3 and 20),
  avatar_color text not null default '#38BDF8',
  theme_id text not null default 'midnight',
  elo integer not null default 1000,
  matches_played integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  best_bait_amount integer not null default 0,
  is_lifetime boolean not null default false,
  daily_online_matches integer not null default 0,
  daily_reset_date date not null default current_date,
  expo_push_token text,
  created_at timestamptz not null default now()
);

-- 2. Matches (Public Authoritative State Broadcast via Supabase Realtime)
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_code text unique,
  mode text not null check (mode in ('ranked', 'friend_live', 'friend_async')),
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished', 'abandoned')),
  seed integer not null,
  auction_order smallint[] not null,
  surge_round smallint not null,
  player1_id uuid not null references public.profiles(id) on delete cascade,
  player2_id uuid references public.profiles(id) on delete set null,
  p1_energy smallint not null default 100,
  p2_energy smallint not null default 100,
  p1_locked boolean not null default false,
  p2_locked boolean not null default false,
  board_state smallint[] not null default array_fill(0::smallint, array[25]),
  current_round smallint not null default 1,
  round_deadline timestamptz,
  last_round_result jsonb,
  winner_id uuid references public.profiles(id) on delete set null,
  win_reason text check (win_reason in ('4_in_a_row', 'most_tiles', 'energy_tiebreak', 'draw', 'forfeit')),
  win_line smallint[],
  biggest_bluff jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_matches_room_code on public.matches(room_code) where status = 'waiting';
create index if not exists idx_matches_p1_status on public.matches(player1_id, status);
create index if not exists idx_matches_p2_status on public.matches(player2_id, status);

-- 3. Private Round Bids (Hidden by RLS while unresolved!)
create table if not exists public.match_rounds (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches(id) on delete cascade,
  round_num smallint not null,
  tile_index smallint not null,
  p1_bid smallint check (p1_bid >= 0 and p1_bid <= 200),
  p2_bid smallint check (p2_bid >= 0 and p2_bid <= 200),
  outcome smallint check (outcome in (1, 2, 3)),
  resolved_at timestamptz,
  unique (match_id, round_num)
);

create index if not exists idx_match_rounds_match on public.match_rounds(match_id, round_num);

-- 4. Live Matchmaking Queue
create table if not exists public.matchmaking_queue (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  elo integer not null,
  created_at timestamptz not null default now()
);

-- 5. Daily Mind Duel Leaderboard
create table if not exists public.daily_runs (
  id bigint generated always as identity primary key,
  day_key date not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  won boolean not null,
  tiles_owned smallint not null,
  energy_left smallint not null,
  rounds_played smallint not null,
  created_at timestamptz not null default now(),
  unique (day_key, user_id)
);

create index if not exists idx_daily_runs_leaderboard
  on public.daily_runs(day_key, won desc, energy_left desc, tiles_owned desc);

-- 6. Row-Level Security (Strict Anti-Cheat)
alter table public.profiles enable row level security;
alter table public.matches enable row level security;
alter table public.match_rounds enable row level security;
alter table public.matchmaking_queue enable row level security;
alter table public.daily_runs enable row level security;

drop policy if exists "profiles_select_all" on public.profiles;
create policy "profiles_select_all"
  on public.profiles for select
  using (true);

drop policy if exists "profiles_update_own_cosmetics" on public.profiles;
create policy "profiles_update_own_cosmetics"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "matches_select_participant" on public.matches;
create policy "matches_select_participant"
  on public.matches for select
  using (auth.uid() = player1_id or auth.uid() = player2_id);

-- Anti-cheat: unresolved bids are NEVER readable by clients
drop policy if exists "rounds_select_resolved_only" on public.match_rounds;
create policy "rounds_select_resolved_only"
  on public.match_rounds for select
  using (
    resolved_at is not null
    and exists (
      select 1 from public.matches m
      where m.id = match_rounds.match_id
        and (m.player1_id = auth.uid() or m.player2_id = auth.uid())
    )
  );

drop policy if exists "daily_select_all" on public.daily_runs;
create policy "daily_select_all"
  on public.daily_runs for select
  using (true);

drop policy if exists "daily_insert_own" on public.daily_runs;
create policy "daily_insert_own"
  on public.daily_runs for insert
  with check (auth.uid() = user_id);

-- 7. Enable Supabase Realtime on public.matches
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'matches'
  ) then
    alter publication supabase_realtime add table public.matches;
  end if;
end $$;
-- MindBid â€” Migration 002: Atomic Anti-Cheat RPCs, Matchmaking, Friend Rooms, ELO & Timeouts

-- Helper: Generate balanced 25-tile auction order (first 5 in center 3x3 core)
create or replace function public.generate_auction_order()
returns smallint[]
language plpgsql
as $$
declare
  inner_shuffled smallint[];
  outer_pool smallint[];
  tail_shuffled smallint[];
begin
  select array_agg(x order by random()) into inner_shuffled
  from unnest(array[6,7,8,11,12,13,16,17,18]::smallint[]) as x;

  select array_agg(x) into outer_pool
  from unnest(array[0,1,2,3,4,5,9,10,14,15,19,20,21,22,23,24]::smallint[]) as x;

  select array_agg(x order by random()) into tail_shuffled
  from unnest(inner_shuffled[6:9] || outer_pool) as x;

  return inner_shuffled[1:5] || tail_shuffled;
end;
$$;

-- Helper: Generate unique 4-char friend room code (no ambiguous 0/O/1/I)
create or replace function public.generate_room_code()
returns text
language plpgsql
as $$
declare
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
  i int;
begin
  loop
    code := '';
    for i in 1..4 loop
      code := code || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.matches where room_code = code);
  end loop;
  return code;
end;
$$;

-- Helper: Check all 28 four-in-a-row lines on a 5x5 board (0-based indices returned)
create or replace function public.check_four_in_a_row(p_board smallint[], p_slot smallint)
returns smallint[]
language plpgsql
immutable
as $$
declare
  r int;
  c int;
  i1 int; i2 int; i3 int; i4 int;
begin
  -- Horizontal
  for r in 0..4 loop
    for c in 0..1 loop
      i1 := r * 5 + c; i2 := i1 + 1; i3 := i1 + 2; i4 := i1 + 3;
      if p_board[i1+1] = p_slot and p_board[i2+1] = p_slot and p_board[i3+1] = p_slot and p_board[i4+1] = p_slot then
        return array[i1, i2, i3, i4]::smallint[];
      end if;
    end loop;
  end loop;

  -- Vertical
  for c in 0..4 loop
    for r in 0..1 loop
      i1 := r * 5 + c; i2 := i1 + 5; i3 := i1 + 10; i4 := i1 + 15;
      if p_board[i1+1] = p_slot and p_board[i2+1] = p_slot and p_board[i3+1] = p_slot and p_board[i4+1] = p_slot then
        return array[i1, i2, i3, i4]::smallint[];
      end if;
    end loop;
  end loop;

  -- Main diagonals (\)
  for r in 0..1 loop
    for c in 0..1 loop
      i1 := r * 5 + c; i2 := i1 + 6; i3 := i1 + 12; i4 := i1 + 18;
      if p_board[i1+1] = p_slot and p_board[i2+1] = p_slot and p_board[i3+1] = p_slot and p_board[i4+1] = p_slot then
        return array[i1, i2, i3, i4]::smallint[];
      end if;
    end loop;
  end loop;

  -- Anti diagonals (/)
  for r in 0..1 loop
    for c in 3..4 loop
      i1 := r * 5 + c; i2 := i1 + 4; i3 := i1 + 8; i4 := i1 + 12;
      if p_board[i1+1] = p_slot and p_board[i2+1] = p_slot and p_board[i3+1] = p_slot and p_board[i4+1] = p_slot then
        return array[i1, i2, i3, i4]::smallint[];
      end if;
    end loop;
  end loop;

  return null;
end;
$$;

-- Helper: Internal ELO update
create or replace function public.apply_match_elo(
  p_p1_id uuid,
  p_p2_id uuid,
  p_winner_slot smallint -- 1, 2, or 0 for draw
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r1 public.profiles%rowtype;
  r2 public.profiles%rowtype;
  k1 numeric;
  k2 numeric;
  e1 numeric;
  s1 numeric;
  d1 int;
  d2 int;
begin
  select * into r1 from public.profiles where id = p_p1_id for update;
  select * into r2 from public.profiles where id = p_p2_id for update;
  if not found then return; end if;

  k1 := case when r1.matches_played < 20 then 32 else 20 end;
  k2 := case when r2.matches_played < 20 then 32 else 20 end;
  e1 := 1.0 / (1.0 + power(10.0, (r2.elo - r1.elo)::numeric / 400.0));
  s1 := case when p_winner_slot = 1 then 1.0 when p_winner_slot = 2 then 0.0 else 0.5 end;

  d1 := round(k1 * (s1 - e1))::int;
  d2 := round(k2 * ((1.0 - s1) - (1.0 - e1)))::int;

  update public.profiles
  set elo = greatest(100, elo + d1),
      matches_played = matches_played + 1,
      wins = wins + case when p_winner_slot = 1 then 1 else 0 end,
      losses = losses + case when p_winner_slot = 2 then 1 else 0 end,
      draws = draws + case when p_winner_slot = 0 then 1 else 0 end
  where id = p_p1_id;

  update public.profiles
  set elo = greatest(100, elo + d2),
      matches_played = matches_played + 1,
      wins = wins + case when p_winner_slot = 2 then 1 else 0 end,
      losses = losses + case when p_winner_slot = 1 then 1 else 0 end,
      draws = draws + case when p_winner_slot = 0 then 1 else 0 end
  where id = p_p2_id;
end;
$$;

-- Helper: Resolve a round once both bids exist on match_rounds
create or replace function public.resolve_match_round_internal(
  p_match public.matches,
  p_round public.match_rounds
)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p1_bid smallint := coalesce(p_round.p1_bid, 0);
  v_p2_bid smallint := coalesce(p_round.p2_bid, 0);
  v_p1_energy smallint := greatest(0, p_match.p1_energy - v_p1_bid);
  v_p2_energy smallint := greatest(0, p_match.p2_energy - v_p2_bid);
  v_outcome smallint := 3;
  v_surge_won boolean := false;
  v_board smallint[] := p_match.board_state;
  v_tile smallint := p_round.tile_index;
  v_coord text;
  v_tag text := 'NORMAL';
  v_win_bid smallint;
  v_lose_bid smallint;
  v_bluff jsonb := p_match.biggest_bluff;
  v_win_line smallint[];
  v_status text := 'active';
  v_winner_id uuid := null;
  v_winner_slot smallint := 0;
  v_win_reason text := null;
  v_p1_tiles int := 0;
  v_p2_tiles int := 0;
  v_next_round smallint := p_match.current_round;
  v_next_deadline timestamptz := null;
  v_last_result jsonb;
  v_updated public.matches;
begin
  if v_p1_bid > v_p2_bid then
    v_outcome := 1;
  elsif v_p2_bid > v_p1_bid then
    v_outcome := 2;
  else
    v_outcome := 3;
  end if;

  v_board[v_tile + 1] := v_outcome;

  if p_match.current_round = p_match.surge_round and v_outcome in (1, 2) then
    v_surge_won := true;
    if v_outcome = 1 then
      v_p1_energy := v_p1_energy + 20;
    else
      v_p2_energy := v_p2_energy + 20;
    end if;
  end if;

  v_coord := chr(65 + (v_tile % 5)) || ((v_tile / 5) + 1)::text;

  if v_outcome = 3 then
    v_tag := case when v_p1_bid > 0 then 'CLASH' else 'NORMAL' end;
  else
    v_win_bid := case when v_outcome = 1 then v_p1_bid else v_p2_bid end;
    v_lose_bid := case when v_outcome = 1 then v_p2_bid else v_p1_bid end;
    if v_lose_bid = 0 and v_win_bid >= 18 then
      v_tag := 'BAITED';
    elsif v_surge_won then
      v_tag := 'SURGE';
    elsif v_lose_bid = 0 and v_win_bid <= 3 then
      v_tag := 'SNIPE';
    elsif (v_win_bid - v_lose_bid) = 1 then
      v_tag := 'BY_ONE';
    end if;
  end if;

  -- Track biggest bait (0 vs >0)
  if v_p1_bid = 0 and v_p2_bid > 0 then
    if v_bluff is null or v_p2_bid > coalesce((v_bluff->>'wastedEnergy')::int, 0) then
      v_bluff := jsonb_build_object(
        'round', p_match.current_round,
        'coord', v_coord,
        'victimSlot', 2,
        'winnerSlot', 1,
        'wastedEnergy', v_p2_bid
      );
    end if;
  elsif v_p2_bid = 0 and v_p1_bid > 0 then
    if v_bluff is null or v_p1_bid > coalesce((v_bluff->>'wastedEnergy')::int, 0) then
      v_bluff := jsonb_build_object(
        'round', p_match.current_round,
        'coord', v_coord,
        'victimSlot', 1,
        'winnerSlot', 2,
        'wastedEnergy', v_p1_bid
      );
    end if;
  end if;

  v_last_result := jsonb_build_object(
    'round', p_match.current_round,
    'tileIndex', v_tile,
    'coord', v_coord,
    'p1Bid', v_p1_bid,
    'p2Bid', v_p2_bid,
    'winner', v_outcome,
    'tag', v_tag,
    'surgeWon', v_surge_won
  );

  -- Mark round resolved
  update public.match_rounds
  set p1_bid = v_p1_bid,
      p2_bid = v_p2_bid,
      outcome = v_outcome,
      resolved_at = now()
  where id = p_round.id;

  -- Check 4-in-a-row win
  if v_outcome in (1, 2) then
    v_win_line := public.check_four_in_a_row(v_board, v_outcome);
    if v_win_line is not null then
      v_status := 'finished';
      v_winner_slot := v_outcome;
      v_winner_id := case when v_outcome = 1 then p_match.player1_id else p_match.player2_id end;
      v_win_reason := '4_in_a_row';
    end if;
  end if;

  -- Check board end or double 0-Energy end
  if v_status = 'active' and (p_match.current_round >= 25 or (v_p1_energy = 0 and v_p2_energy = 0)) then
    v_status := 'finished';
    select count(*) into v_p1_tiles from unnest(v_board) x where x = 1;
    select count(*) into v_p2_tiles from unnest(v_board) x where x = 2;

    if v_p1_tiles > v_p2_tiles then
      v_winner_slot := 1; v_winner_id := p_match.player1_id; v_win_reason := 'most_tiles';
    elsif v_p2_tiles > v_p1_tiles then
      v_winner_slot := 2; v_winner_id := p_match.player2_id; v_win_reason := 'most_tiles';
    elsif v_p1_energy > v_p2_energy then
      v_winner_slot := 1; v_winner_id := p_match.player1_id; v_win_reason := 'energy_tiebreak';
    elsif v_p2_energy > v_p1_energy then
      v_winner_slot := 2; v_winner_id := p_match.player2_id; v_win_reason := 'energy_tiebreak';
    else
      v_winner_slot := 0; v_winner_id := null; v_win_reason := 'draw';
    end if;
  end if;

  if v_status = 'active' then
    v_next_round := p_match.current_round + 1;
    v_next_deadline := case
      when p_match.mode = 'friend_async' then now() + interval '24 hours'
      else now() + interval '12 seconds' -- 10s clock + 2s reveal buffer
    end;
  end if;

  update public.matches
  set p1_energy = v_p1_energy,
      p2_energy = v_p2_energy,
      p1_locked = false,
      p2_locked = false,
      board_state = v_board,
      current_round = v_next_round,
      round_deadline = v_next_deadline,
      last_round_result = v_last_result,
      status = v_status,
      winner_id = v_winner_id,
      win_reason = v_win_reason,
      win_line = v_win_line,
      biggest_bluff = v_bluff,
      updated_at = now()
  where id = p_match.id
  returning * into v_updated;

  if v_status = 'finished' and p_match.mode = 'ranked' and p_match.player2_id is not null then
    perform public.apply_match_elo(p_match.player1_id, p_match.player2_id, v_winner_slot);
  end if;

  return v_updated;
end;
$$;

-- 1. Ensure profile exists on first launch (Guest or Apple Sign-In)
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

  v_name := coalesce(nullif(trim(p_username), ''), 'Player' || (1000 + floor(random() * 8999)::int)::text);
  loop
    begin
      insert into public.profiles (id, username)
      values (v_uid, v_name)
      returning * into v_profile;
      exit;
    exception when unique_violation then
      v_name := 'Mind' || (10000 + floor(random() * 89999)::int)::text;
    end;
  end loop;

  return v_profile;
end;
$$;

-- 2. Create Friend Room (4-letter code)
create or replace function public.create_friend_room(p_mode text default 'friend_live')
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
    room_code, mode, status, seed, auction_order, surge_round, player1_id
  )
  values (
    public.generate_room_code(),
    p_mode,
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

-- 3. Join Friend Room by 4-letter code
create or replace function public.join_friend_room(p_room_code text)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches;
  v_deadline timestamptz;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  perform public.ensure_profile();

  select * into v_match
  from public.matches
  where room_code = upper(trim(p_room_code))
    and status = 'waiting'
  for update;

  if not found then
    raise exception 'Room not found or already started';
  end if;
  if v_match.player1_id = v_uid then
    return v_match;
  end if;

  v_deadline := case
    when v_match.mode = 'friend_async' then now() + interval '24 hours'
    else now() + interval '12 seconds'
  end;

  update public.matches
  set player2_id = v_uid,
      status = 'active',
      round_deadline = v_deadline,
      updated_at = now()
  where id = v_match.id
  returning * into v_match;

  return v_match;
end;
$$;

-- 4. Join Live Ranked Matchmaking Queue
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

  -- Clean stale queue entries older than 20 seconds
  delete from public.matchmaking_queue where created_at < now() - interval '20 seconds';

  -- Try to pair with an existing waiting opponent within +-250 ELO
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

create or replace function public.leave_matchmaking()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.matchmaking_queue where user_id = auth.uid();
end;
$$;

-- 5. Atomic Anti-Cheat Secret Bid Submission
create or replace function public.submit_bid(
  p_match_id uuid,
  p_round_num smallint,
  p_bid smallint
)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches;
  v_round public.match_rounds;
  v_is_p1 boolean;
  v_energy smallint;
  v_tile smallint;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;

  -- Lock match row to prevent simultaneous-bid race conditions
  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then raise exception 'Match not found'; end if;
  if v_match.status <> 'active' then return v_match; end if;
  if v_match.current_round <> p_round_num then return v_match; end if;

  if v_match.player1_id = v_uid then
    v_is_p1 := true;
    v_energy := v_match.p1_energy;
  elsif v_match.player2_id = v_uid then
    v_is_p1 := false;
    v_energy := v_match.p2_energy;
  else
    raise exception 'Not a participant in this match';
  end if;

  if p_bid < 0 or p_bid > v_energy then
    raise exception 'Invalid bid amount (%) for remaining energy (%)', p_bid, v_energy;
  end if;

  v_tile := v_match.auction_order[p_round_num];

  insert into public.match_rounds (match_id, round_num, tile_index)
  values (p_match_id, p_round_num, v_tile)
  on conflict (match_id, round_num) do nothing;

  select * into v_round
  from public.match_rounds
  where match_id = p_match_id and round_num = p_round_num
  for update;

  if v_round.resolved_at is not null then
    return v_match;
  end if;

  if v_is_p1 then
    if v_round.p1_bid is not null then return v_match; end if;
    update public.match_rounds set p1_bid = p_bid where id = v_round.id returning * into v_round;
    update public.matches set p1_locked = true, updated_at = now() where id = p_match_id returning * into v_match;
  else
    if v_round.p2_bid is not null then return v_match; end if;
    update public.match_rounds set p2_bid = p_bid where id = v_round.id returning * into v_round;
    update public.matches set p2_locked = true, updated_at = now() where id = p_match_id returning * into v_match;
  end if;

  -- Both bids submitted -> resolve atomically!
  if v_round.p1_bid is not null and v_round.p2_bid is not null then
    return public.resolve_match_round_internal(v_match, v_round);
  end if;

  return v_match;
end;
$$;

-- 6. AFK / Shot-Clock Timeout Handler
create or replace function public.claim_round_timeout(
  p_match_id uuid,
  p_round_num smallint
)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches;
  v_round public.match_rounds;
  v_tile smallint;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;

  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found or v_match.status <> 'active' or v_match.current_round <> p_round_num then
    return v_match;
  end if;

  if v_match.player1_id <> v_uid and v_match.player2_id <> v_uid then
    raise exception 'Not a participant';
  end if;

  if v_match.round_deadline is null or now() < v_match.round_deadline + interval '1 second' then
    return v_match;
  end if;

  v_tile := v_match.auction_order[p_round_num];
  insert into public.match_rounds (match_id, round_num, tile_index)
  values (p_match_id, p_round_num, v_tile)
  on conflict (match_id, round_num) do nothing;

  select * into v_round
  from public.match_rounds
  where match_id = p_match_id and round_num = p_round_num
  for update;

  if v_round.resolved_at is not null then
    return v_match;
  end if;

  update public.match_rounds
  set p1_bid = coalesce(p1_bid, 0),
      p2_bid = coalesce(p2_bid, 0)
  where id = v_round.id
  returning * into v_round;

  return public.resolve_match_round_internal(v_match, v_round);
end;
$$;

-- 7. Record Daily Mind Duel Run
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
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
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

-- 8. Record 7-Second Fallback Ranked Bot Match Result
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
  v_expected numeric;
  v_score numeric;
  v_delta int;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  v_me := public.ensure_profile();

  v_k := case when v_me.matches_played < 20 then 32 else 20 end;
  v_expected := 1.0 / (1.0 + power(10.0, (p_opponent_elo - v_me.elo)::numeric / 400.0));
  v_score := case when p_draw then 0.5 when p_won then 1.0 else 0.0 end;
  v_delta := round(v_k * (v_score - v_expected))::int;

  update public.profiles
  set elo = greatest(100, elo + v_delta),
      matches_played = matches_played + 1,
      wins = wins + case when p_won and not p_draw then 1 else 0 end,
      losses = losses + case when not p_won and not p_draw then 1 else 0 end,
      draws = draws + case when p_draw then 1 else 0 end,
      best_bait_amount = greatest(best_bait_amount, coalesce(p_best_bait, 0)),
      daily_online_matches = daily_online_matches + 1
  where id = v_uid
  returning * into v_me;

  return v_me;
end;
$$;
-- MindBid â€” Migration 003 (Phase 4): Account Deletion (Apple Guideline 5.1.1(v)),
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
