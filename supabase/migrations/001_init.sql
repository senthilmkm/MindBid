-- MindBid — Migration 001: Core Tables, Indexes, RLS, and Realtime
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
