import { CellOwner, GameMode, TOTAL_TILES, WinReason } from './constants';
import { getLocalDateKey, MatchHistoryItem } from './history';
import { getDailyDateKey } from './prng';

export interface SanitizableProfile {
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

const VALID_MODES = new Set<GameMode>([
  'practice',
  'daily',
  'ranked',
  'ranked_bot',
  'friend_live',
  'friend_async',
  'tutorial',
]);

const VALID_WIN_REASONS = new Set<WinReason>([
  '4_in_a_row',
  'most_tiles',
  'energy_tiebreak',
  'draw',
  'forfeit',
]);

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const CALLSIGN_PREFIXES = [
  'Bluff', 'Volt', 'Zero', 'Neon', 'Apex', 'Nova', 'Echo', 'Sly',
  'Pulse', 'Hex', 'Vex', 'Cipher', 'Flash', 'Kairo', 'Frost', 'Ghost',
] as const;

export const CALLSIGN_SUFFIXES = [
  'Fox', 'Viper', 'Hawk', 'King', 'Wolf', 'Lynx', 'Ace', 'Mind',
  'Crow', 'Shark', 'Owl', 'Spark', 'Blade', 'Knight', 'Rook', 'Sage',
] as const;

export function generateDefaultCallsign(
  rng: () => number = Math.random,
  withNumber = false
): string {
  const pIdx = Math.floor(rng() * CALLSIGN_PREFIXES.length) % CALLSIGN_PREFIXES.length;
  const sIdx = Math.floor(rng() * CALLSIGN_SUFFIXES.length) % CALLSIGN_SUFFIXES.length;
  const base = `${CALLSIGN_PREFIXES[pIdx]}${CALLSIGN_SUFFIXES[sIdx]}`;
  if (!withNumber) return base;
  const tag = 10 + (Math.floor(rng() * 89) % 89);
  return `${base}${tag}`;
}

export function sanitizeInt(value: unknown, fallback: number, min = 0, max = 1000000): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(num)));
}

export function sanitizeUsername(raw: unknown, fallback = 'Player'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return cleaned.length >= 3 ? cleaned : fallback;
}

export function sanitizeBoardState(raw: unknown): CellOwner[] {
  const result = new Array<CellOwner>(TOTAL_TILES).fill(0);
  if (!Array.isArray(raw)) return result;
  for (let i = 0; i < TOTAL_TILES; i++) {
    const v = raw[i];
    result[i] = v === 1 || v === 2 || v === 3 ? v : 0;
  }
  return result;
}

export function sanitizeAuctionOrder(raw: unknown): number[] {
  const seen = new Set<number>();
  const order: number[] = [];

  if (Array.isArray(raw)) {
    for (const item of raw) {
      const n = typeof item === 'number' ? Math.floor(item) : Number.NaN;
      if (Number.isInteger(n) && n >= 0 && n < TOTAL_TILES && !seen.has(n)) {
        seen.add(n);
        order.push(n);
      }
    }
  }

  for (let i = 0; i < TOTAL_TILES; i++) {
    if (!seen.has(i)) order.push(i);
  }
  return order;
}

export function sanitizeProfile<T extends SanitizableProfile>(
  raw: unknown,
  fallback: T
): T {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Record<string, unknown>;

  const wins = sanitizeInt(r.wins, fallback.wins);
  const losses = sanitizeInt(r.losses, fallback.losses);
  const draws = sanitizeInt(r.draws, fallback.draws);
  const matchesPlayed = Math.max(
    wins + losses + draws,
    sanitizeInt(r.matches_played, fallback.matches_played)
  );

  return {
    ...fallback,
    id: typeof r.id === 'string' && r.id.trim().length > 0 ? r.id : fallback.id,
    username: sanitizeUsername(r.username, fallback.username),
    avatar_color:
      typeof r.avatar_color === 'string' && r.avatar_color.startsWith('#')
        ? r.avatar_color
        : fallback.avatar_color,
    theme_id:
      typeof r.theme_id === 'string' && r.theme_id.length > 0
        ? r.theme_id
        : fallback.theme_id,
    elo: sanitizeInt(r.elo, fallback.elo, 100, 5000),
    matches_played: matchesPlayed,
    wins,
    losses,
    draws,
    best_bait_amount: sanitizeInt(r.best_bait_amount, fallback.best_bait_amount, 0, 200),
    is_lifetime: typeof r.is_lifetime === 'boolean' ? r.is_lifetime : fallback.is_lifetime,
    daily_online_matches: sanitizeInt(r.daily_online_matches, fallback.daily_online_matches, 0, 500),
    daily_reset_date:
      typeof r.daily_reset_date === 'string' && DATE_KEY_RE.test(r.daily_reset_date)
        ? r.daily_reset_date
        : getDailyDateKey(),
    expo_push_token: typeof r.expo_push_token === 'string' ? r.expo_push_token : null,
    created_at:
      typeof r.created_at === 'string' && !Number.isNaN(Date.parse(r.created_at))
        ? r.created_at
        : fallback.created_at,
  };
}

export function sanitizeHistoryItem(raw: unknown): MatchHistoryItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || r.id.trim().length === 0) return null;

  const playedAt =
    typeof r.playedAt === 'string' && !Number.isNaN(Date.parse(r.playedAt))
      ? r.playedAt
      : new Date().toISOString();

  const dateKey =
    typeof r.dateKey === 'string' && DATE_KEY_RE.test(r.dateKey)
      ? r.dateKey
      : getLocalDateKey(new Date(playedAt));

  const mode: GameMode =
    typeof r.mode === 'string' && VALID_MODES.has(r.mode as GameMode)
      ? (r.mode as GameMode)
      : 'practice';

  const outcome: 'win' | 'loss' | 'draw' =
    r.outcome === 'win' || r.outcome === 'loss' || r.outcome === 'draw'
      ? r.outcome
      : 'draw';

  const winReason: WinReason | null =
    typeof r.winReason === 'string' && VALID_WIN_REASONS.has(r.winReason as WinReason)
      ? (r.winReason as WinReason)
      : null;

  return {
    id: r.id,
    dateKey,
    playedAt,
    mode,
    opponentName:
      typeof r.opponentName === 'string' && r.opponentName.trim().length > 0
        ? r.opponentName.trim().slice(0, 24)
        : 'Rival',
    outcome,
    myTiles: sanitizeInt(r.myTiles, 0, 0, TOTAL_TILES),
    oppTiles: sanitizeInt(r.oppTiles, 0, 0, TOTAL_TILES),
    myEnergyLeft: sanitizeInt(r.myEnergyLeft, 0, 0, 200),
    roundsPlayed: sanitizeInt(r.roundsPlayed, 1, 1, TOTAL_TILES),
    winReason,
    biggestBaitEnergy: sanitizeInt(r.biggestBaitEnergy, 0, 0, 200),
    ...(r.isShadow === true ? { isShadow: true } : {}),
  };
}

export function sanitizeMatchHistory(raw: unknown): MatchHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const valid: MatchHistoryItem[] = [];
  for (const entry of raw) {
    const clean = sanitizeHistoryItem(entry);
    if (clean) valid.push(clean);
  }
  return valid;
}
