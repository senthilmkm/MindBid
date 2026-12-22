import fs from 'fs';
import path from 'path';

describe('MindBid Backend — Supabase SQL Schema & Anti-Cheat Integrity Regression', () => {
  const root = path.join(__dirname, '..', '..');
  const initSql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '001_init.sql'),
    'utf8'
  );
  const rpcsSql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '002_rpcs.sql'),
    'utf8'
  );
  const phase4Sql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '003_phase4.sql'),
    'utf8'
  );
  const rematchSql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '006_rematch_and_callsigns.sql'),
    'utf8'
  );
  const shadowSql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '007_shadow_mode.sql'),
    'utf8'
  );
  const leaveSql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '008_leave_friend_match.sql'),
    'utf8'
  );
  const matchmakingSql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '009_matchmaking_widening.sql'),
    'utf8'
  );
  const friendLimitSql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '010_friend_room_limit.sql'),
    'utf8'
  );
  const mysteriesSql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '011_expanded_mysteries.sql'),
    'utf8'
  );
  const webhookSrc = fs.readFileSync(
    path.join(root, 'supabase', 'functions', 'revenuecat-webhook', 'index.ts'),
    'utf8'
  );
  const setupAllSql = fs.readFileSync(
    path.join(root, 'supabase', 'setup_all.sql'),
    'utf8'
  );

  test('all 5 core tables enable Row-Level Security (RLS)', () => {
    for (const table of [
      'public.profiles',
      'public.matches',
      'public.match_rounds',
      'public.matchmaking_queue',
      'public.daily_runs',
    ]) {
      expect(initSql).toContain(`alter table ${table} enable row level security;`);
    }
  });

  test('match_rounds RLS strictly prevents reading unresolved secret bids', () => {
    expect(initSql).toContain('resolved_at is not null');
  });

  test('public.matches is added to supabase_realtime publication', () => {
    expect(initSql).toContain('alter publication supabase_realtime add table public.matches');
  });

  test('all required online multiplayer RPCs exist with SECURITY DEFINER', () => {
    const requiredRpcs = [
      'ensure_profile',
      'create_friend_room',
      'join_friend_room',
      'join_matchmaking',
      'leave_matchmaking',
      'submit_bid',
      'claim_round_timeout',
      'submit_daily_run',
      'record_bot_ranked_result',
    ];
    for (const fn of requiredRpcs) {
      expect(rpcsSql).toContain(`create or replace function public.${fn}`);
    }
    expect(rpcsSql).toContain('security definer');
    expect(rpcsSql).toContain('for update');
  });

  test('combined setup_all.sql contains schema, RPC, and Phase 4 migrations', () => {
    expect(setupAllSql.length).toBeGreaterThan(
      initSql.length + rpcsSql.length + phase4Sql.length - 30
    );
    expect(setupAllSql).toContain('create table if not exists public.matches');
    expect(setupAllSql).toContain('create or replace function public.submit_bid');
    expect(setupAllSql).toContain('create or replace function public.delete_my_account');
    expect(setupAllSql).toContain('create or replace function public.set_lifetime_status');
  });

  test('Phase 4 migration protects set_lifetime_status to service_role and enforces daily quota', () => {
    expect(phase4Sql).toContain('daily_limit_reached');
    expect(phase4Sql).toContain('revoke all on function public.set_lifetime_status(uuid, boolean) from authenticated;');
    expect(phase4Sql).toContain('grant execute on function public.set_lifetime_status(uuid, boolean) to service_role;');
    expect(webhookSrc).toContain('REVENUECAT_WEBHOOK_SECRET');
    expect(webhookSrc).toContain('set_lifetime_status');
  });

  test('Migration 006 adds atomic instant friend rematch and fun callsign generation', () => {
    expect(rematchSql).toContain('add column if not exists rematch_match_id');
    expect(rematchSql).toContain('create or replace function public.generate_callsign');
    expect(rematchSql).toContain('create or replace function public.request_friend_rematch');
    expect(rematchSql).toContain('security definer');
    expect(rematchSql).toContain('for update');
  });

  test('Migration 007 adds backward-compatible Shadow Mode column, RPC overload cleanup, and rematch preservation', () => {
    expect(shadowSql).toContain('add column if not exists is_shadow boolean not null default false');
    expect(shadowSql).toContain('drop function if exists public.create_friend_room(text);');
    expect(shadowSql).toContain('create or replace function public.create_friend_room');
    expect(shadowSql).toContain('p_is_shadow boolean default false');
    expect(shadowSql).toContain('coalesce(v_orig.is_shadow, false)');
    expect(shadowSql).toContain('grant execute on function public.create_friend_room(text, boolean) to authenticated;');
  });

  test('Migration 008 adds leave_friend_match RPC with participant guard and forfeit/abandon cleanup', () => {
    expect(leaveSql).toContain('create or replace function public.leave_friend_match(p_match_id uuid)');
    expect(leaveSql).toContain('security definer');
    expect(leaveSql).toContain('for update');
    expect(leaveSql).toContain("status = 'abandoned'");
    expect(leaveSql).toContain("win_reason = 'forfeit'");
    expect(leaveSql).toContain('grant execute on function public.leave_friend_match(uuid) to authenticated;');
  });

  test('Migration 009 serializes join_matchmaking, prevents double-match, and widens after 3s', () => {
    expect(matchmakingSql).toContain('create or replace function public.join_matchmaking()');
    expect(matchmakingSql).toContain('pg_advisory_xact_lock');
    expect(matchmakingSql).toContain("interval '15 seconds'");
    expect(matchmakingSql).toContain("interval '3 seconds'");
    expect(matchmakingSql).toContain('on conflict (user_id) do update set elo = excluded.elo;');
    expect(matchmakingSql).toContain('grant execute on function public.join_matchmaking() to authenticated;');
  });

  test('Migration 010 enforces max 5 concurrent open friend rooms and auto-expires 24h stale waiting rooms', () => {
    expect(friendLimitSql).toContain('create or replace function public.create_friend_room');
    expect(friendLimitSql).toContain('pg_advisory_xact_lock');
    expect(friendLimitSql).toContain("interval '24 hours'");
    expect(friendLimitSql).toContain('v_open_count >= 5');
    expect(friendLimitSql).toContain('grant execute on function public.create_friend_room(text, boolean) to authenticated;');
  });

  test('Migration 011 expands live online Mystery Squares to 5 rewards (including energy_siphon and rival_shatter)', () => {
    expect(mysteriesSql).toContain('create or replace function public.find_rival_shatter_tile');
    expect(mysteriesSql).toContain('abs(p_match.seed) % 5');
    expect(mysteriesSql).toContain("'energy_siphon'");
    expect(mysteriesSql).toContain("'rival_shatter'");
    expect(mysteriesSql).toContain("'siphonAmount'");
  });
});
