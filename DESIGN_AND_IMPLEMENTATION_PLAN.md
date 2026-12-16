# MindBid — End-to-End Game Design & Technical Implementation Plan

> **Working Folder:** `C:\Workspaces\MindBid`  
> **Official App Name:** **MindBid**  
> **App Store Listing Title:** `MindBid — Bluff & Connect 4`  
> **Subtitle:** `90-Second Secret-Bid Strategy`  
> **Target Platform:** iOS (iPhone first, iPad compatible) built from **Windows** via **React Native (Expo)**  
> **Target Audience:** Ages 14+ to adults (zero-confusion rules, learned in 10 seconds)  
> **Business Model:** Free to Try (Zero Ads) + **$9.99 One-Time Lifetime Pass**

---

## 1. App Naming & Market Verification

Before selecting the name, candidate titles were checked against the Apple App Store (`apps.apple.com`) and wider app ecosystems:

| Candidate | Status | Notes |
| :--- | :--- | :--- |
| **MindBid** *(Selected)* | **Available / Clean** | No conflicting app or game on the iOS App Store. Short (7 letters, 2 syllables), memorable, fits cleanly under an iOS icon, and directly communicates the core thrill (*Mind games + Secret Bidding*). |
| **TileBluff** *(Backup)* | **Available / Clean** | Strong secondary option if ever needed. |
| Outbid | Conflict | Taken by *Outbid: Blind Auction* on iOS. |
| BidLine | Conflict | Taken by *Bidline: Contractor Quotes* on iOS. |
| FourBid | Conflict | Existing patented tabletop board game. |
| GridBid / SparkBid / ZeroBid | Conflict | Existing web/App Store utilities or contractor tools. |

**Recommended Identifiers & Live Configuration:**
- **iOS Bundle ID:** `com.mindbid.app`
- **Deep Link Scheme:** `mindbid://` (Universal Link: `https://mindbid.app/join/<CODE>`)
- **Backup Name:** `TileBluff`
- **Supabase Project URL:** `https://<YOUR_PROJECT_REF>.supabase.co` *(set in local `.env`)*
- **Supabase Publishable Key:** `<YOUR_SUPABASE_PUBLISHABLE_KEY>` *(set in local `.env`)*
- **Direct PostgreSQL Connection String:** `postgresql://postgres:[YOUR-DATABASE-PASSWORD]@db.<YOUR_PROJECT_REF>.supabase.co:5432/postgres`
  *(Store all project URLs, keys, and passwords in `.env` excluded from Git; never commit real keys or passwords into source control.)*

---

## 2. Game Design Document (GDD) — "Ultra-Simple, Deeply Thrilling"

### 2.1 The 3-Sentence Rulebook (Zero Confusion)
Any 14-year-old or adult should understand the entire game in 10 seconds without reading a manual:

1. **Both players start with 100 Energy** on an empty **5×5 board**.
2. Each round, one glowing **`BID`** square goes up for auction—**both players secretly pick how much Energy to spend.** The higher bid wins the square, and **both players spend what they bid** *(an exact tie locks the square permanently with `✕`)*.
3. **First player to connect 4 squares in a row** (horizontal, vertical, or diagonal) **wins immediately!** If nobody connects 4, the player with the **most squares** wins.

> **Apple App Store Safety Rule:** Never call the in-match resource "Coins", "Chips", "Cash", or "Wager". Always call it **Energy** (⚡). This ensures Apple Review classifies MindBid as a pure strategy board game (Age Rating 9+/12+), never simulated gambling.

---

### 2.2 The 4 Core Mechanics That Create Thrill & Curiosity

| Mechanic | How It Works | Why It Thrills Players |
| :--- | :--- | :--- |
| **1. `NEXT` Square Preview** | While bidding on the active **`BID`** square, the upcoming square is shown with a dashed **`NEXT`** ring. | Creates instant 1-move-ahead mind games: *"Do I bid `0` right now to save Energy for `NEXT`, or steal this one cheap for `2`?"* |
| **2. One `+20⚡` Surge Square** | Every match places **1 glowing `+20⚡` square** in the inner/middle zone of the board. Whoever wins it immediately gains **+20 Energy**. | Simple enough for anyone to understand in 1 second, yet triggers hilarious bidding wars (*"If I bid 18, I profit +2 Energy—unless they bid 25 just to deny me!"*). |
| **3. The 1-Second Card-Flip Reveal** | Once both players lock in, both hidden Energy cards pause for `350ms` and flip face-up simultaneously with sound + iPhone haptics (`expo-haptics`). | Replicates the exact micro-suspense of flipping cards in Poker—turning every 6-second round into a dramatic reveal. |
| **4. Live 10-Second Shot Clock** | In Live Online mode, each round has a crisp 10-second countdown (pulses at 3-2-1). If time expires, auto-bids `0`. | Prevents stalling, keeps matches under 90 seconds, and forces thrilling gut-instinct bluffs. |

---

### 2.3 The 4 Signature "Mind-Game Moments" (Highlighted Post-Match)
Every match automatically tracks and celebrates peak emotional moments on the **Match Summary Card**:
1. **BAITED! (`0` vs `18+`):** You bid `0` while your opponent burned 18+ Energy on thin air. Triggers a special gold `"BAITED!"` toast during the reveal.
2. **HEARTBREAKER (`+1` Win):** Winning a square by exactly 1 Energy (e.g., `15` vs `14`). Triggers a `"BY ONE!"` micro-callout.
3. **CLASH (`Tie`):** Both players bid the exact same number (`> 0`) and mutually destroy the square (`✕`).
4. **SNIPE (`1` vs `0`):** Stealing a square for just 1 Energy while the opponent passed.

---

### 2.4 Match Rules & Edge Cases (100% Deterministic)

- **Board Size:** `5 × 5` (25 indices `0..24`).
- **Auction Order Generation:** Seeded shuffle where the **first 5 rounds** are drawn from the inner `3 × 3` core (indices `6,7,8, 11,12,13, 16,17,18`) so tactical tension starts on Round 1 instead of dead corners. The remaining 20 squares are shuffled after.
- **`+20⚡` Surge Tile Placement:** Placed deterministically on one of Rounds `4..10` (so players have spent some Energy and genuinely crave a refill).
- **Win Detection:** Checked after every round resolution:
  1. Scan all 28 possible 4-in-a-row lines (10 horizontal, 10 vertical, 4 main-diagonals, 4 anti-diagonals).
  2. If a player owns all 4 cells of any line → **Instant Victory (`4_in_a_row`)**.
  3. If `current_round == 25` OR `(p1_energy == 0 AND p2_energy == 0)` → compare owned tile count (`most_tiles`).
  4. Tiebreaker if tile counts are equal → higher remaining Energy wins (`energy_tiebreak`); if still equal → **Draw**.
- **ELO Rating System:** Standard chess ELO starting at `1000`, `K = 32` for first 20 matches, `K = 20` thereafter. Ranks: *Bronze (<1000)*, *Silver (1000–1199)*, *Gold (1200–1399)*, *Platinum (1400–1599)*, *Master (1600+)*.

---

### 2.5 Game Modes (v1 Launch Scope)

1. **Quick Match (Online 1v1 Ranked):**
   - Tap **Play Online** → joins live matchmaking queue.
   - **Zero-Empty-Lobby Guarantee:** If no human matches within **7 seconds**, seamlessly pairs with a skill-matched Ranked AI Opponent (with realistic 1.5–4.5s decision timing and human-like bluff profiles) so players never wait in empty lobbies on Day 1.
2. **Play a Friend (Room Code & Invite Link):**
   - Tap **Play Friend** → generates a 4-character room code (e.g., `K7MP`) + native iOS Share Sheet (`"Beat me on MindBid! Room: K7MP https://mindbid.app/join/K7MP"`).
   - Supports **Live Mode** (10s timer) or **Async Mode** (24h per round with iOS push notifications).
3. **Daily Mind Duel (1 Free Board Per Day):**
   - Everyone worldwide gets the exact same daily seed & Surge Tile position against a curated Daily Master AI.
   - Generates a spoiler-free emoji share grid for iMessage/WhatsApp (free viral acquisition loop).
4. **Practice vs. AI (Always Free & Offline):**
   - 3 distinct personalities: **Steady** (Beginner), **Bluffer** (Medium — loves 0-baits), **Shark** (Hard — aggressive 4-in-a-row threat calculator).

---

### 2.6 Quick Preset Reactions (No Free-Text Chat!)
To keep the app **100% safe for ages 14+** and pass Apple App Store Review smoothly without needing toxic-chat moderation systems, players communicate in-match using **6 one-tap preset reaction chips** (with 3-second cooldown):
- `"Nice Bluff!"` · `"Gotcha!"` · `"No Way!"` · `"Thinking..."` · `"Close One!"` · `"GG!"`

---

## 3. UX / UI Architecture & Visual Design

### 3.1 Navigation Flow

```mermaid
flowchart TD
    Launch["App Launch (Auto Guest Session)"] --> FTUE{"First Launch?"}
    FTUE -- Yes --> QuickIntro["3-Round Interactive Tutorial (30s)"]
    QuickIntro --> Home["Home Screen"]
    FTUE -- No --> Home

    Home --> QuickMatch["Play Online (7s Queue + Smart Bot Fallback)"]
    Home --> FriendModal["Play a Friend (Create Code / Join Code)"]
    Home --> Daily["Daily Mind Duel"]
    Home --> Practice["Practice vs AI"]
    Home --> Profile["Stats / Themes / Apple Sign-In"]
    Home --> Paywall["Lifetime Pass ($9.99)"]

    QuickMatch --> Arena["5x5 Live Match Arena"]
    FriendModal --> Arena
    Daily --> Arena
    Practice --> Arena

    Arena --> Summary["Match Summary & Biggest Bluff Card"]
    Summary -- Rematch --> Arena
    Summary -- Home --> Home
    Summary -- Free Limit Hit --> Paywall
```

### 3.2 Match Arena Wireframe (One-Handed Portrait iPhone Layout)

```text
┌─────────────────────────────────────────┐
│  [<-]   Round 7 / 25      [⏱ 08s]  [🔊] │  <- Compact Top Bar
├─────────────────────────────────────────┤
│  ● YOU (1042)      vs     ▲ ALEX (1068) │
│   ⚡ 64  (4 tiles)        ⚡ 51  (3 tiles)│  <- Live HUD (Tabular Mono)
├─────────────────────────────────────────┤
│  [ Reveal Strip: YOU 0 vs ALEX 24 🔥BAITED! ]
├─────────────────────────────────────────┤
│         ┌───┬───┬───┬───┬───┐           │
│         │   │   │ ▲ │   │   │           │
│         ├───┼───┼───┼───┼───┤           │
│         │   │ ● │BID│ +20   │           │  <- 5x5 Tactile Grid
│         ├───┼───┼───┼───┼───┤           │     (Pulsing BID, Dashed NEXT,
│         │   │ ● │ ▲ │NXT│   │           │      Colorblind-safe ● / ▲ / ✕)
│         ├───┼───┼───┼───┼───┤           │
│         │   │   │ ✕ │ ● │   │           │
│         ├───┼───┼───┼───┼───┤           │
│         │   │   │   │   │   │           │
│         └───┴───┴───┴───┴───┘           │
├─────────────────────────────────────────┤
│  [Nice Bluff!] [Gotcha!] [No Way!] [GG] │  <- 1-Tap Reactions
├─────────────────────────────────────────┤
│  SECRET BID: [ 15 ⚡ ]   (49⚡ left)    │
│  [ 0 ]──●────────────────────────[ 64 ] │  <- Thumb Slider
│  [0 Pass]  [5]   [12]   [25]   [ALL IN] │  <- 1-Tap Preset Chips
│  ┌───────────────────────────────────┐  │
│  │      LOCK SECRET BID (15 ⚡)      │  │  <- Primary CTA (Haptic Thump)
│  └───────────────────────────────────┘  │
└─────────────────────────────────────────┘
```

### 3.3 Visual Identity & "Juice" Specifications
- **Aesthetic:** Minimalist dark-first Apple-Design-Award palette (Deep Slate `#0B0F19` background, Elevated Card `#141B2D`, Subtle Border `#232E47`), with crisp Light Mode and unlockable themes (Paper, Neon, Monochrome, Emerald).
- **Colorblind-Safe Tokens:** Never rely on color alone!
  - Player 1 (You): Electric Cyan (`#38BDF8`) + solid circle **`●`**
  - Player 2 (Rival): Warm Coral (`#FB7185`) + solid triangle **`▲`**
  - Tied/Locked Square: Muted Slate + **`✕`**
  - Active `BID` Square: Glowing Amber (`#FBBF24`) animated pulse ring
  - `+20⚡` Surge Square: Vivid Emerald (`#34D399`) glow badge
- **Haptic Choreography (`expo-haptics`):**
  - Moving bid slider across multiples of 5 → `selectionAsync()` (subtle mechanical tick)
  - Locking in secret bid → `impactAsync(Medium)`
  - Opponent locks in while you're still deciding → subtle `impactAsync(Light)` + `"Alex locked in!"` pill (spikes tension!)
  - Winning a square / BAITED reveal → `notificationAsync(Success)`
  - Losing a square / Tie-Lock → `impactAsync(Heavy)`
  - Connecting 4-in-a-row victory → staggered 3-beat celebration haptic + particle burst

---

## 4. End-to-End Tech Stack (Windows → iOS App Store, No Mac Needed)

| Layer | Technology | Why This Choice for MindBid |
| :--- | :--- | :--- |
| **Framework** | **React Native + Expo (SDK 52+, TypeScript)** | Code on Windows, test live on a physical iPhone via **Expo Go**, and compile/submit to Apple via cloud **EAS Build**—zero Mac required. |
| **Routing & Deep Links** | **Expo Router** | File-based navigation + built-in support for Universal Links (`https://mindbid.app/join/K7MP`) so tapping an iMessage link opens the match directly. |
| **Animations** | **React Native Reanimated 3 + Gesture Handler** | Runs card-flip reveals, pulsing tiles, and 4-in-a-row bursts natively on the iOS UI thread at 60/120fps. |
| **Haptics & Audio** | **`expo-haptics` + `expo-av`** | Crisp tactile feel and short `<30KB` sound effects (tick, lock, flip, win, bait chime). |
| **Client State** | **Zustand + TanStack Query** | Zustand handles active match UI & timer state cleanly; TanStack Query caches profile, ELO, and match history. |
| **Database & Backend** | **Supabase (PostgreSQL + Realtime + Auth + RPCs)** | **Best DB choice for this app:** ACID Postgres transactions prevent simultaneous-bid race conditions; Row-Level Security (RLS) hides secret bids until both players lock in; Realtime WebSockets broadcast round flips in `<200ms`; **Free tier covers 50,000 MAU ($0/mo)** and Pro ($25/mo) scales to hundreds of thousands of matches. |
| **Authentication** | **Supabase Anonymous Auth + Sign in with Apple** | Zero-friction instant guest play on launch; 1-tap upgrade to Apple Sign-In to sync ELO and Lifetime Pass across devices. |
| **Payments ($9.99 Lifetime)** | **RevenueCat (`react-native-purchases`) + StoreKit 2** | Industry standard for Expo iOS IAP. Handles Apple receipt verification, Restore Purchases, Family Sharing, and webhook sync to Supabase with minimal code. |
| **Push Notifications** | **Expo Notifications (APNs)** | Alerts players on async friend turns, rematches, and Daily Mind Duel resets. |
| **Build & CI/CD** | **Expo EAS Build & EAS Submit** | Builds signed `.ipa` binaries in the cloud from Windows and uploads directly to TestFlight & App Store Connect. |
| **Monitoring** | **Sentry (`@sentry/react-native`)** | Free tier crash & error tracking for production iOS builds. |

---

## 5. Database Architecture, Full SQL Schema & Anti-Cheat Design

### 5.1 Why PostgreSQL (Supabase) Is Ideal
In a blind-bid game, **two technical problems can break everything if poorly designed**:
1. **Peeking / Cheating:** If clients read raw bid columns, a hacked client can peek at the opponent's bid before submitting.
2. **Simultaneous Race Conditions:** If both players tap *Lock* at the exact same millisecond, a naive NoSQL document overwrite drops one player's bid.

**Our Solution:** All bids go through a single **atomic PostgreSQL `SECURITY DEFINER` RPC function** with `SELECT ... FOR UPDATE` row locking on the match row. Clients have **zero direct `INSERT/UPDATE` permissions** on `matches` or `match_rounds`, and **zero `SELECT` permission** on unresolved `match_rounds` rows!

### 5.2 Complete Database Schema (`supabase/migrations/001_init.sql`)

```sql
-- 1. Player Profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (char_length(username) between 3 and 16),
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

-- 2. Matches (Authoritative Public State Broadcast via Supabase Realtime)
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  room_code text unique,                           -- e.g. 'K7MP' for Friend Rooms
  mode text not null check (mode in ('ranked', 'friend_live', 'friend_async')),
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished', 'abandoned')),
  seed integer not null,
  auction_order smallint[] not null,               -- length 25 array of board indices 0..24
  surge_round smallint not null,                   -- round (1..25) that awards +20 Energy
  player1_id uuid not null references public.profiles(id),
  player2_id uuid references public.profiles(id),
  p1_energy smallint not null default 100,
  p2_energy smallint not null default 100,
  p1_locked boolean not null default false,        -- TRUE once P1 locked current round (hides value!)
  p2_locked boolean not null default false,        -- TRUE once P2 locked current round (hides value!)
  board_state smallint[] not null default array_fill(0, array[25]),
  -- board_state values: 0 = empty, 1 = player1, 2 = player2, 3 = tie_locked
  current_round smallint not null default 1,       -- 1..25
  round_deadline timestamptz,                      -- 10s for live, 24h for async
  last_round_result jsonb,                         -- populated upon resolution for instant card flip!
  -- e.g. { round: 4, tile: 12, p1Bid: 0, p2Bid: 24, winner: 2, tag: 'BAITED', surgeWon: false }
  winner_id uuid references public.profiles(id),
  win_reason text check (win_reason in ('4_in_a_row', 'most_tiles', 'energy_tiebreak', 'draw', 'forfeit')),
  win_line smallint[],                             -- 4 indices if 4_in_a_row
  biggest_bluff jsonb,                             -- { round, victim_slot, amount }
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_matches_room_code on public.matches(room_code) where status = 'waiting';
create index idx_matches_players on public.matches(player1_id, player2_id, status);

-- 3. Private Round Bids (Protected by RLS — NEVER readable while unresolved)
create table public.match_rounds (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches(id) on delete cascade,
  round_num smallint not null,
  tile_index smallint not null,
  p1_bid smallint check (p1_bid >= 0 and p1_bid <= 200),
  p2_bid smallint check (p2_bid >= 0 and p2_bid <= 200),
  outcome smallint,                                -- 1 = p1, 2 = p2, 3 = tie
  resolved_at timestamptz,
  unique (match_id, round_num)
);

-- 4. Live Matchmaking Queue
create table public.matchmaking_queue (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  elo integer not null,
  created_at timestamptz not null default now()
);

-- 5. Daily Mind Duel Leaderboard
create table public.daily_runs (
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

-- 6. Row-Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.matches enable row level security;
alter table public.match_rounds enable row level security;
alter table public.matchmaking_queue enable row level security;
alter table public.daily_runs enable row level security;

-- Profiles: anyone can read basic profile (username/elo); user updates only own cosmetic fields
create policy "profiles_select_all" on public.profiles for select using (true);
create policy "profiles_update_own" on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Matches: participants can read their own matches (all writes go through RPCs)
create policy "matches_select_participant" on public.matches for select
  using (auth.uid() = player1_id or auth.uid() = player2_id);

-- Match Rounds: participants can ONLY read ALREADY RESOLVED rounds (anti-cheat!)
create policy "rounds_select_resolved_only" on public.match_rounds for select
  using (
    resolved_at is not null
    and exists (
      select 1 from public.matches m
      where m.id = match_rounds.match_id
        and (m.player1_id = auth.uid() or m.player2_id = auth.uid())
    )
  );

-- Daily runs: readable for leaderboard, insert own run
create policy "daily_select_all" on public.daily_runs for select using (true);
create policy "daily_insert_own" on public.daily_runs for insert with check (auth.uid() = user_id);
```

### 5.3 Server-Side Atomic RPCs (Anti-Cheat Core)

All game mutations are executed inside PostgreSQL `SECURITY DEFINER` RPCs (or Supabase Edge Functions):

1. **`join_matchmaking()`**
   - Checks free-tier daily quota (`is_lifetime = true OR daily_online_matches < 3`).
   - Locks `matchmaking_queue`, searches for an existing waiting player within `±250 ELO` created in the last 15 seconds.
   - If found: deletes both from queue, creates an `active` match with seeded `auction_order` and `surge_round`, returns `match_id`.
   - If not found: inserts caller into `matchmaking_queue` and returns `{ status: 'queued' }`.
2. **`create_friend_room(p_mode)` & `join_friend_room(p_room_code)`**
   - Generates unique 4-character alphanumeric code avoiding ambiguous characters (`O/0/I/1`).
   - Sets `player2_id`, transitions `status` → `'active'`, starts `round_deadline`.
3. **`submit_bid(p_match_id, p_round_num, p_bid)`**
   - Acquires row lock: `SELECT * FROM matches WHERE id = p_match_id FOR UPDATE`.
   - Verifies `status = 'active'`, `current_round = p_round_num`, caller is `player1_id` or `player2_id`, and `0 <= p_bid <= caller_energy`.
   - Writes `p1_bid` or `p2_bid` into `match_rounds`, sets `p1_locked = true` or `p2_locked = true`.
   - **If only 1 player has locked:** updates `matches` so the opponent instantly sees `"Rival locked in!"` via Realtime without learning the bid amount.
   - **If both players have locked:**
     - Deducts both bids from `p1_energy` and `p2_energy`.
     - Computes round winner (`1`, `2`, or `3` for tie) and writes tile to `board_state[tile_index]`.
     - If `current_round == surge_round` and winner is `1` or `2`, awards `+20` Energy to the winner.
     - Computes fun tag (`BAITED`, `BY_ONE`, `SNIPE`, `CLASH`, or `NORMAL`) and stores in `last_round_result`.
     - Runs 4-in-a-row check (`check_four_in_a_row(board_state)`).
     - If match ends: sets `status = 'finished'`, `winner_id`, `win_reason`, `win_line`, updates ELO ratings for both players in `profiles`.
     - Otherwise: increments `current_round`, resets `p1_locked = false, p2_locked = false`, sets new `round_deadline`.
   - Commits transaction → **Supabase Realtime automatically pushes the updated `matches` row to both iPhones simultaneously!**
4. **`claim_round_timeout(p_match_id, p_round_num)`**
   - Called automatically by either client if `now() > round_deadline + interval '2 seconds'`.
   - Auto-submits `0` for whichever player failed to lock in and resolves the round cleanly.

---

## 6. Multiplayer & Zero-Empty-Lobby Architecture

### 6.1 Live Secret-Bid Sequence Flow

```mermaid
sequenceDiagram
    participant P1 as Player 1 (iPhone)
    participant DB as Supabase Postgres + Realtime
    participant P2 as Player 2 (iPhone)

    P1->>DB: RPC submit_bid(matchId, round=4, bid=0)
    DB-->>DB: Lock match row, store hidden p1_bid=0, set p1_locked=true
    DB-->>P2: Realtime update (p1_locked=true, bid still hidden!)
    Note over P2: Haptic pulse: "Rival locked in!"
    P2->>DB: RPC submit_bid(matchId, round=4, bid=24)
    DB-->>DB: Both locked! Deduct Energy, update board, tag="BAITED"
    DB-->>P1: Realtime update (last_round_result + new board_state)
    DB-->>P2: Realtime update (last_round_result + new board_state)
    Note over P1,P2: Simultaneous 1s Card-Flip Reveal + Haptics!
```

### 6.2 The 7-Second Seamless Bot Fallback (Solving Day-1 Empty Lobbies)
- When Player 1 taps **Play Online**:
  1. Client subscribes to `matches` inserts where `player1_id = me OR player2_id = me`.
  2. Client calls `join_matchmaking()`.
  3. If matched with a real human within `7 seconds`, navigate straight to `/match/[matchId]`.
  4. If `7 seconds` elapse with no human match, client calls `leave_matchmaking()` and starts a **Local Ranked Bot Match** (with realistic matchmaking transition, skill-calibrated AI tuned to the player's ELO, and 1.5–4.5s thinking delay). On completion, client posts verified result to update local/ranked progress smoothly.
- Result: **100% instant matchmaking from User #1 onward.**

### 6.3 Disconnect & Reconnect Handling
- If a player backgrounds the app or switches Wi-Fi → 5G mid-match:
  - `AppState` listener detects return to `'active'` and immediately re-fetches the authoritative `matches` row + resubscribes to the Realtime channel.
  - Because every state lives in `matches`, reconnecting restores the exact round, remaining Energy, board, and countdown timer seamlessly.
- Quick Preset Reactions use **Supabase Realtime Broadcast** (ephemeral, zero database writes, instant delivery).

---

## 7. Monetization Strategy ($9.99 Lifetime Pass) & Economics

### 7.1 Free vs. $9.99 Lifetime Pass Breakdown

| Feature | Free Tier (**Zero Ads**) | **$9.99 Lifetime Pass** (One-Time IAP) |
| :--- | :---: | :---: |
| Practice vs. 3 AI Personalities (Offline) | Unlimited | Unlimited |
| Daily Mind Duel (Global Seed) | 1 / day | 1 / day + Full Archive |
| Online Ranked & Friend Matches | **3 / day** | **Unlimited Forever** |
| Async Multi-Game Friend Slots | 1 active | Unlimited active |
| Detailed Bluff Stats & Match Replays | Basic | Full Breakdown |
| Board Themes & Custom Energy Colors | Default Dark/Light | All 6+ Premium Themes |
| Ads / Energy Refill Timers / Pay-to-Win | **None** | **None (100% Fair)** |

> **Why Free-to-Try + $9.99 Unlock beats $9.99 Paid Upfront:** On iOS, unknown indie apps priced at $9.99 upfront convert poorly because users cannot test the game first. Offering **3 ad-free online matches/day** lets players experience the thrill with friends first—then hitting the clean, honest paywall (*"You've played your 3 free online matches today. Unlock MindBid Forever for $9.99 — no ads, no subscriptions, ever."*) converts at dramatically higher rates.

### 7.2 RevenueCat + Apple StoreKit 2 Setup
- **App Store Connect Product:** Create 1 Non-Consumable IAP:
  - Product ID: `mindbid_lifetime_pass`
  - Price Tier: `$9.99 USD`
  - Enable **Family Sharing** (optional bonus goodwill for families/teens!).
- **RevenueCat Entitlement:** `lifetime` linked to `mindbid_lifetime_pass`.
- **Sync to Supabase:** Configure a RevenueCat Webhook → Supabase Edge Function (`revenuecat-webhook`) that flips `profiles.is_lifetime = true` on `INITIAL_PURCHASE` / `NON_RENEWING_PURCHASE` / `RESTORE`, so server-side daily quota checks automatically allow unlimited matches.
- **Required Apple UI Elements:** Include a visible **Restore Purchases** button on the Paywall and Settings screen (mandatory for App Store Review).

### 7.3 Unit Economics (Why $9.99 Lifetime Stays Profitable Forever)
- Enroll in the **Apple Small Business Program** (free, takes 5 minutes if annual revenue < $1M) → Apple commission drops from **30% to 15%**.
- **Net Revenue per $9.99 sale:** `~$8.49`.
- **Supabase Database/Realtime cost per player over 2 years:** `~$0.02 – $0.05` (tiny JSON/integer rows, no heavy media or dedicated 60fps game servers).
- **Net Profit Margin after Apple & Hosting:** **~99%** of net payout (`~$8.44` per lifetime buyer).

---

## 8. React Native (Expo) Project Structure

```text
C:\Workspaces\MindBid\
├── DESIGN_AND_IMPLEMENTATION_PLAN.md
├── app.json / app.config.ts           # Expo config, bundleId, deep links, splash, icons
├── eas.json                           # EAS Build profiles (development, preview/TestFlight, production)
├── package.json
├── tsconfig.json
├── app/                               # Expo Router screens
│   ├── _layout.tsx                    # Root providers (Auth, RevenueCat, Audio, Theme)
│   ├── index.tsx                      # Home Dashboard (Play Online / Friend / Daily / Practice)
│   ├── tutorial.tsx                   # 3-Round Interactive First-Launch Onboarding
│   ├── matchmaking.tsx                # 7s Queue + Smart Bot Handoff
│   ├── friend-lobby.tsx               # Create 4-Letter Code / Enter Code / Share Sheet
│   ├── match/
│   │   └── [id].tsx                   # 5x5 Live & Async Match Arena + Card-Flip Reveal
│   ├── daily.tsx                      # Daily Mind Duel
│   ├── paywall.tsx                    # Clean $9.99 Lifetime Pass Screen + Restore Purchases
│   └── profile.tsx                    # ELO, Win/Bluff Stats, Themes, Apple Sign-In, Delete Account
├── src/
│   ├── engine/                        # 100% Pure TypeScript Game Logic (Unit Tested via Jest)
│   │   ├── constants.ts               # BOARD_SIZE=5, START_ENERGY=100, SURGE_BONUS=20
│   │   ├── prng.ts                    # Mulberry32 deterministic seed generator
│   │   ├── board.ts                   # Auction order, 4-in-a-row detection, tiebreakers
│   │   ├── scoring.ts                 # BAITED / BY_ONE / SNIPE / CLASH tagging & ELO math
│   │   └── botAI.ts                   # 3 personalities (Steady, Bluffer, Shark) + ELO scaling
│   ├── components/
│   │   ├── BoardGrid.tsx              # Animated 5x5 grid with pulsing BID, dashed NEXT, +20⚡
│   │   ├── BidControls.tsx            # Thumb slider + 5 preset chips + Lock CTA
│   │   ├── RevealOverlay.tsx          # 1-second simultaneous card-flip animation
│   │   ├── PlayerHud.tsx              # Energy counters, tile counts, opponent locked pill
│   │   ├── ReactionBar.tsx            # 6 safe preset reaction chips
│   │   └── ShareCard.tsx              # Spoiler-free emoji + Biggest Bluff share generator
│   ├── services/
│   │   ├── supabase.ts                # Supabase client + typed RPC wrappers
│   │   ├── auth.ts                    # Guest auto-login + Sign in with Apple + Account Deletion
│   │   ├── purchases.ts               # RevenueCat SDK init, purchase(), restore()
│   │   ├── notifications.ts           # Expo Push token registration
│   │   └── sound.ts                   # Preloaded audio cues & haptic helper
│   ├── store/
│   │   ├── useAuthStore.ts            # Session, profile, isLifetime
│   │   └── useMatchStore.ts           # Local active match state, timer, animations
│   └── theme/
│       └── themes.ts                  # Dark, Light, Paper, Neon, Emerald palettes
├── assets/
│   ├── sounds/                        # tick.wav, lock.wav, flip.wav, win.wav, bait.wav, clash.wav
│   └── images/                        # App icon (1024x1024), splash screen
└── supabase/
    ├── migrations/
    │   ├── 001_init.sql               # Tables, indexes, RLS policies
    │   └── 002_rpcs.sql               # submit_bid, join_matchmaking, friend_room, timeout RPCs
    └── functions/
        ├── revenuecat-webhook/        # Syncs $9.99 Lifetime purchase to profiles.is_lifetime
        └── send-turn-push/            # Sends APNs notification on async friend turns
```

---

## 9. Windows-to-iOS Build & App Store Submission Workflow (Zero Mac Required)

### Prerequisites
1. **Node.js LTS (v20+)** installed on Windows.
2. **Expo Go** app installed on your physical iPhone (for instant live reload testing over Wi-Fi while coding on Windows).
3. **Free Expo Account** (`expo.dev`) + **EAS CLI** (`npm install -g eas-cli`).
4. **Free Supabase Account** (`supabase.com`) + **Free RevenueCat Account** (`revenuecat.com`).
5. **Apple Developer Program Membership** ($99/year — needed once you're ready for TestFlight & App Store submission, NOT needed during Weeks 1–4 of coding!).

### Step-by-Step Windows Build Commands (When Ready to Build)
```powershell
# 1. Initialize Expo TypeScript app inside C:\Workspaces\MindBid
npx create-expo-app@latest . --template blank-typescript

# 2. Develop & test live on your iPhone from Windows
npx expo start

# 3. Run cloud iOS build for TestFlight (compiles on Expo's macOS servers!)
eas login
eas build:configure
eas build --platform ios --profile preview

# 4. Submit production build straight to App Store Connect from Windows
eas build --platform ios --profile production
eas submit --platform ios
```

### Apple App Store Review Safety Checklist (Avoid Rejections!)
- [ ] **No Forced Sign-In:** Guest mode works immediately on launch (Guideline 5.1.1).
- [ ] **Sign in with Apple + Delete Account:** Because optional Apple Sign-In is offered, Settings MUST include a working **"Delete Account"** button that permanently deletes the user row (Guideline 5.1.1(v)).
- [ ] **Restore Purchases Button:** Clearly visible on both Paywall and Settings screens (Guideline 3.1.1).
- [ ] **Zero Gambling Terminology:** Strictly use **Energy (⚡)** and **Power/Points**—never wager, bet, chips, or casino graphics.
- [ ] **Zero Free-Text Chat:** Only 6 preset reaction chips → clean `9+` / `12+` age rating with zero UGC moderation liabilities.
- [ ] **Privacy Policy URL:** Simple 1-page static privacy policy hosted free on GitHub Pages or Cloudflare Pages (`https://mindbid.app/privacy`).

---

## 10. Phased 6-Week Implementation Roadmap

### Week 1 — Pure Game Engine & Local Playable App (Windows → iPhone)
- Scaffold Expo Router + TypeScript project in `C:\Workspaces\MindBid`.
- Implement `src/engine/` (`prng.ts`, `board.ts`, `scoring.ts`, `botAI.ts`) with full Jest unit tests (4-in-a-row diagonals, `+20⚡` Surge Tile, Tie-Lock, edge cases).
- Build `BoardGrid`, `BidControls`, `PlayerHud`, and offline **Practice vs. AI** playable right on your iPhone via Expo Go.
- **Definition of Done:** You can play a full 90-second match vs. all 3 AI personalities on your iPhone with zero bugs.

### Week 2 — The "Thrill Layer" (Animations, Haptics, Audio & FTUE)
- Implement `RevealOverlay` (1-second simultaneous card-flip with `BAITED!`, `BY ONE!`, `CLASH!` badges).
- Add `expo-haptics` choreography and 6 crisp sound effects (`expo-av`).
- Build the 30-second interactive 3-round first-launch tutorial (`tutorial.tsx`) and the end-of-match **Biggest Bluff + Share Card**.
- **Definition of Done:** Hand your iPhone to a 14-year-old or friend—they understand the game in 10 seconds with zero verbal explanation and ask to play a second round.

### Week 3 — Supabase Backend, Anti-Cheat RPCs & Online Play
- Provision Supabase project, run `001_init.sql` and `002_rpcs.sql`.
- Implement Guest Auto-Auth (`useAuthStore`) + optional Sign in with Apple.
- Wire **Play a Friend** (4-letter room code + iMessage share link) and **Quick Match** (7-second queue + seamless Ranked Bot fallback) using Supabase Realtime.
- Add `ReactionBar` (Realtime Broadcast) and 10-second shot clock + timeout recovery RPC.
- **Definition of Done:** Two iPhones on separate networks play a smooth, lag-free 1v1 live match with hidden bids that cannot be peeked or desynced.

### Week 4 — Daily Mind Duel, Async Friend Mode & Push Notifications
- Implement **Daily Mind Duel** (deterministic date seed + global leaderboard + emoji share card).
- Add **Async Friend Mode** (24h round timer + Expo Push Notifications when it's your turn).
- Build **Profile & Stats** screen (ELO badge, win rate, biggest bait record, theme selector, Delete Account button).
- **Definition of Done:** Complete feature loop—daily habit + live PvP + async friend duels all working end-to-end.

### Week 5 — $9.99 Lifetime Pass, Polish & QA
- Configure App Store Connect (`mindbid_lifetime_pass` @ `$9.99`) and RevenueCat SDK + Supabase webhook.
- Implement the 3-free-online-matches/day soft limit and clean, honest **Lifetime Pass Paywall** + Restore Purchases.
- Add Sentry crash monitoring, polish dark/light & unlockable themes, and design crisp 1024×1024 app icon + App Store screenshots.
- **Definition of Done:** Sandbox IAP purchase and Restore Purchases succeed end-to-end; `is_lifetime` unlocks unlimited play immediately.

### Week 6 — TestFlight Beta & App Store Launch
- Build TestFlight binary from Windows via `eas build --platform ios --profile preview`.
- Invite 15–30 testers (mix of teens 14+ and adults) via TestFlight link; fix any UX friction or AI balance issues.
- Apply for Apple Small Business Program (15% fee).
- Submit production build via `eas submit --platform ios` and launch!

---

## 11. First-1,000-Players Organic Launch Plan ($0 Ad Spend)

1. **Built-In Viral Loop:** Every Friend Room link (`mindbid.app/join/K7MP`) and Daily Mind Duel emoji share card brings in warm players directly through iMessage and WhatsApp.
2. **Short-Form "BAITED!" Clips (TikTok / YouTube Shorts / Instagram Reels):** Record 15-second screen-capture clips of real hilarious reveals (*"He bid 34 Energy… I bid 0 💀"*). The mechanic is visually self-explanatory in 3 seconds.
3. **Reddit Launch Posts (`r/iOSGaming`, `r/indiegames`, `r/boardgames`):** Lead with the exact honest founder angle iOS gamers love: *"I built a 90-second secret-bid 4-in-a-row game — free daily play, $9.99 once to own forever, zero ads, zero pay-to-win."*
