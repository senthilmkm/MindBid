import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import {
  BiggestBluff,
  CellOwner,
  QuickReactionId,
  RoundResult,
  WinReason,
} from '../engine';

const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://your-project-ref.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? 'your-supabase-publishable-key';

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

export interface ProfileRow {
  id: string;
  username: string;
  avatar_color: string;
  theme_id: string;
  elo: number;
  matches_played: number;
  wins: number;
  losses: number;
  draws: number;
  best_bait_amount: number;
  is_lifetime: boolean;
  daily_online_matches: number;
  daily_reset_date: string;
  expo_push_token: string | null;
  created_at: string;
}

export interface MatchRow {
  id: string;
  room_code: string | null;
  mode: 'ranked' | 'friend_live' | 'friend_async';
  status: 'waiting' | 'active' | 'finished' | 'abandoned';
  seed: number;
  auction_order: number[];
  surge_round: number;
  player1_id: string;
  player2_id: string | null;
  p1_energy: number;
  p2_energy: number;
  p1_locked: boolean;
  p2_locked: boolean;
  board_state: CellOwner[];
  current_round: number;
  round_deadline: string | null;
  last_round_result: RoundResult | null;
  winner_id: string | null;
  win_reason: WinReason | null;
  win_line: number[] | null;
  biggest_bluff: BiggestBluff | null;
  rematch_match_id?: string | null;
  is_shadow?: boolean;
  created_at: string;
  updated_at: string;
}

export interface ResolvedMatchRoundRow {
  round_num: number;
  tile_index: number;
  p1_bid: number;
  p2_bid: number;
  outcome: 1 | 2 | 3;
}

export interface DailyLeaderboardEntry {
  id: number;
  day_key: string;
  user_id: string;
  won: boolean;
  tiles_owned: number;
  energy_left: number;
  rounds_played: number;
  profiles?: { username: string; elo: number } | null;
}

export async function signInAnonymouslyOrRestore(): Promise<{
  userId: string;
  isAppleLinked: boolean;
  profile: ProfileRow;
}> {
  const { data: sessionData } = await supabase.auth.getSession();
  let user = sessionData.session?.user ?? null;

  if (!user) {
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error || !data.user) {
      throw new Error(error?.message ?? 'Anonymous sign-in failed');
    }
    user = data.user;
  }

  const { data: profile, error: profErr } = await supabase.rpc('ensure_profile');
  if (profErr || !profile) {
    throw new Error(profErr?.message ?? 'Failed to initialize profile');
  }

  const isAppleLinked =
    user.app_metadata?.provider === 'apple' ||
    (user.identities ?? []).some((i) => i.provider === 'apple');

  return { userId: user.id, isAppleLinked, profile: profile as ProfileRow };
}

export async function signInWithAppleIdToken(identityToken: string): Promise<{
  userId: string;
  profile: ProfileRow;
}> {
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: identityToken,
  });
  if (error || !data.user) {
    throw new Error(error?.message ?? 'Apple sign-in failed');
  }
  const { data: profile, error: profErr } = await supabase.rpc('ensure_profile');
  if (profErr || !profile) {
    throw new Error(profErr?.message ?? 'Failed to load profile after Apple sign-in');
  }
  return { userId: data.user.id, profile: profile as ProfileRow };
}

export async function deleteMyAccount(): Promise<void> {
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw new Error(error.message);
  await supabase.auth.signOut();
}

export async function createFriendRoom(
  mode: 'friend_live' | 'friend_async' = 'friend_async',
  isShadow = false
): Promise<MatchRow> {
  const payload = isShadow
    ? { p_mode: mode, p_is_shadow: true }
    : { p_mode: mode };
  const { data, error } = await supabase.rpc('create_friend_room', payload);
  if (error || !data) throw new Error(error?.message ?? 'Could not create room');
  return data as MatchRow;
}

export async function joinFriendRoom(roomCode: string): Promise<MatchRow> {
  const { data, error } = await supabase.rpc('join_friend_room', {
    p_room_code: roomCode.trim().toUpperCase(),
  });
  if (error || !data) throw new Error(error?.message ?? 'Room not found or full');
  return data as MatchRow;
}

export async function requestFriendRematch(matchId: string): Promise<MatchRow> {
  const { data, error } = await supabase.rpc('request_friend_rematch', {
    p_match_id: matchId,
  });
  if (error || !data) throw new Error(error?.message ?? 'Could not start rematch');
  return data as MatchRow;
}

export async function leaveFriendMatch(matchId: string): Promise<MatchRow> {
  const { data, error } = await supabase.rpc('leave_friend_match', {
    p_match_id: matchId,
  });
  if (error || !data) throw new Error(error?.message ?? 'Could not leave room');
  return data as MatchRow;
}

export async function joinMatchmaking(): Promise<{
  status: 'queued' | 'matched' | 'daily_limit_reached';
  match_id?: string;
  limit?: number;
}> {
  const { data, error } = await supabase.rpc('join_matchmaking');
  if (error || !data) throw new Error(error?.message ?? 'Matchmaking unavailable');
  return data as {
    status: 'queued' | 'matched' | 'daily_limit_reached';
    match_id?: string;
    limit?: number;
  };
}

export async function leaveMatchmaking(): Promise<void> {
  await supabase.rpc('leave_matchmaking');
}

export async function submitOnlineBid(
  matchId: string,
  roundNum: number,
  bid: number
): Promise<MatchRow> {
  const { data, error } = await supabase.rpc('submit_bid', {
    p_match_id: matchId,
    p_round_num: roundNum,
    p_bid: bid,
  });
  if (error || !data) throw new Error(error?.message ?? 'Bid submission failed');
  return data as MatchRow;
}

export async function claimRoundTimeout(
  matchId: string,
  roundNum: number
): Promise<MatchRow> {
  const { data, error } = await supabase.rpc('claim_round_timeout', {
    p_match_id: matchId,
    p_round_num: roundNum,
  });
  if (error || !data) throw new Error(error?.message ?? 'Timeout claim failed');
  return data as MatchRow;
}

export async function fetchMatchById(matchId: string): Promise<MatchRow> {
  const { data, error } = await supabase
    .from('matches')
    .select('*')
    .eq('id', matchId)
    .single();
  if (error || !data) throw new Error(error?.message ?? 'Match not found');
  return data as MatchRow;
}

export async function fetchResolvedMatchRounds(
  matchId: string
): Promise<ResolvedMatchRoundRow[]> {
  const { data, error } = await supabase
    .from('match_rounds')
    .select('round_num, tile_index, p1_bid, p2_bid, outcome')
    .eq('match_id', matchId)
    .not('resolved_at', 'is', null)
    .order('round_num', { ascending: true });
  if (error || !data) return [];
  return data as ResolvedMatchRoundRow[];
}

export async function fetchActiveOnlineMatches(userId: string): Promise<MatchRow[]> {
  const { data, error } = await supabase
    .from('matches')
    .select('*')
    .or(`player1_id.eq.${userId},player2_id.eq.${userId}`)
    .in('status', ['waiting', 'active'])
    .order('updated_at', { ascending: false })
    .limit(10);
  if (error) return [];
  return (data ?? []) as MatchRow[];
}

export async function findRecentMatchedRankedGame(
  userId: string,
  sinceIso: string
): Promise<MatchRow | null> {
  const { data, error } = await supabase
    .from('matches')
    .select('*')
    .eq('mode', 'ranked')
    .eq('status', 'active')
    .or(`player1_id.eq.${userId},player2_id.eq.${userId}`)
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error || !data || data.length === 0) return null;
  return data[0] as MatchRow;
}

export async function fetchFinishedOnlineMatches(userId: string): Promise<MatchRow[]> {
  const { data, error } = await supabase
    .from('matches')
    .select('*')
    .or(`player1_id.eq.${userId},player2_id.eq.${userId}`)
    .eq('status', 'finished')
    .order('updated_at', { ascending: false })
    .limit(50);
  if (error) return [];
  return (data ?? []) as MatchRow[];
}

export async function fetchProfileById(userId: string): Promise<ProfileRow | null> {
  const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
  return (data as ProfileRow) ?? null;
}

export async function updateProfileFields(
  userId: string,
  fields: Partial<Pick<ProfileRow, 'username' | 'theme_id' | 'expo_push_token'>>
): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from('profiles')
    .update(fields)
    .eq('id', userId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return (data as ProfileRow) ?? null;
}

export async function submitDailyRun(params: {
  dayKey: string;
  won: boolean;
  tilesOwned: number;
  energyLeft: number;
  roundsPlayed: number;
}): Promise<void> {
  await supabase.rpc('submit_daily_run', {
    p_day_key: params.dayKey,
    p_won: params.won,
    p_tiles_owned: params.tilesOwned,
    p_energy_left: params.energyLeft,
    p_rounds_played: params.roundsPlayed,
  });
}

export async function fetchDailyLeaderboard(
  dayKey: string
): Promise<DailyLeaderboardEntry[]> {
  const { data, error } = await supabase
    .from('daily_runs')
    .select('id, day_key, user_id, won, tiles_owned, energy_left, rounds_played, profiles(username, elo)')
    .eq('day_key', dayKey)
    .order('won', { ascending: false })
    .order('energy_left', { ascending: false })
    .order('tiles_owned', { ascending: false })
    .limit(20);
  if (error) return [];
  return (data ?? []) as unknown as DailyLeaderboardEntry[];
}

export async function hasCompletedDailyRun(
  userId: string,
  dayKey: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from('daily_runs')
    .select('id')
    .eq('day_key', dayKey)
    .eq('user_id', userId)
    .limit(1);
  if (error || !data) return false;
  return data.length > 0;
}

export async function recordBotRankedResult(params: {
  won: boolean;
  draw: boolean;
  opponentElo: number;
  bestBait: number;
}): Promise<ProfileRow | null> {
  const { data, error } = await supabase.rpc('record_bot_ranked_result', {
    p_won: params.won,
    p_draw: params.draw,
    p_opponent_elo: params.opponentElo,
    p_best_bait: params.bestBait,
  });
  if (error) return null;
  return (data as ProfileRow) ?? null;
}

export function subscribeToMatch(
  matchId: string,
  onMatchUpdate: (match: MatchRow) => void,
  onReaction: (payload: { senderId: string; reactionId: QuickReactionId }) => void
): RealtimeChannel {
  const channel = supabase
    .channel(`match:${matchId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'matches',
        filter: `id=eq.${matchId}`,
      },
      (payload) => {
        if (payload.new) {
          onMatchUpdate(payload.new as MatchRow);
        }
      }
    )
    .on('broadcast', { event: 'reaction' }, (payload) => {
      const body = payload.payload as { senderId: string; reactionId: QuickReactionId };
      if (body?.reactionId) {
        onReaction(body);
      }
    })
    .subscribe();

  return channel;
}

export async function sendMatchReaction(
  channel: RealtimeChannel | null,
  senderId: string,
  reactionId: QuickReactionId
): Promise<void> {
  if (!channel) return;
  await channel.send({
    type: 'broadcast',
    event: 'reaction',
    payload: { senderId, reactionId },
  });
}

export function subscribeToNewMatchedGame(
  userId: string,
  onMatched: (match: MatchRow) => void
): RealtimeChannel {
  return supabase
    .channel(`queue:${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'matches',
        filter: `player1_id=eq.${userId}`,
      },
      (payload) => {
        const match = payload.new as MatchRow;
        if (match?.mode === 'ranked' && match?.status === 'active') {
          onMatched(match);
        }
      }
    )
    .subscribe();
}

/**
 * Joins a lightweight shared Realtime Presence channel keyed by userId
 * to count unique live players currently using MindBid (zero DB writes).
 */
export function subscribeToOnlinePresence(
  userId: string,
  onCountChange: (count: number) => void
): RealtimeChannel {
  const channel = supabase.channel('mindbid:online', {
    config: { presence: { key: userId } },
  });

  channel
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      onCountChange(Object.keys(state).length);
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void channel.track({ online_at: new Date().toISOString() }).catch(() => {});
      }
    });

  return channel;
}
