import { GameMode, WinReason } from './constants';

export interface MatchHistoryItem {
  id: string;
  dateKey: string; // Local YYYY-MM-DD
  playedAt: string; // ISO timestamp
  mode: GameMode;
  opponentName: string;
  outcome: 'win' | 'loss' | 'draw';
  myTiles: number;
  oppTiles: number;
  myEnergyLeft: number;
  roundsPlayed: number;
  winReason: WinReason | null;
  biggestBaitEnergy: number;
  isShadow?: boolean;
}

export interface HistoryDateGroup {
  dateKey: string;
  items: MatchHistoryItem[];
}

export interface DailySummary {
  total: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface CalendarCell {
  day: number | null;
  dateKey: string | null;
}

const FULL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatMonthYearLabel(year: number, monthIndex: number): string {
  const safeMonth = ((monthIndex % 12) + 12) % 12;
  return `${FULL_MONTH_NAMES[safeMonth]} ${year}`;
}

/**
 * Builds a complete Sunday-Saturday month calendar grid (multiple of 7 cells)
 * with YYYY-MM-DD local dateKeys for each valid day.
 */
export function buildMonthCalendarGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const mm = String(monthIndex + 1).padStart(2, '0');
  const cells: CalendarCell[] = [];

  for (let i = 0; i < firstWeekday; i++) {
    cells.push({ day: null, dateKey: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dd = String(d).padStart(2, '0');
    cells.push({ day: d, dateKey: `${year}-${mm}-${dd}` });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ day: null, dateKey: null });
  }
  return cells;
}

/**
 * Local calendar YYYY-MM-DD so "Today" matches the user's phone date.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateParts(dateKey: string): { y: number; m: number; d: number } {
  const [y, m, d] = dateKey.split('-').map((n) => Number(n));
  return { y, m, d };
}

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function formatShortDate(dateKey: string): string {
  const { y, m, d } = parseDateParts(dateKey);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d) || m < 1 || m > 12 || d < 1 || d > 31) {
    return dateKey;
  }
  return `${MONTH_NAMES[m - 1]} ${d}`;
}

export function formatDateHeader(
  dateKey: string,
  todayKey: string = getLocalDateKey()
): string {
  const { y, m, d } = parseDateParts(dateKey);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d) || m < 1 || m > 12) {
    return dateKey;
  }
  const shortLabel = `${MONTH_NAMES[m - 1]} ${d}`;

  if (dateKey === todayKey) {
    return `Today · ${shortLabel}`;
  }

  const t = parseDateParts(todayKey);
  const todayUtc = Date.UTC(t.y, t.m - 1, t.d);
  const targetUtc = Date.UTC(y, m - 1, d);
  const diffDays = Math.round((todayUtc - targetUtc) / 86400000);

  if (diffDays === 1) {
    return `Yesterday · ${shortLabel}`;
  }
  return `${shortLabel}, ${y}`;
}

export function formatModeLabel(mode: GameMode, isShadow = false): string {
  switch (mode) {
    case 'ranked':
      return 'Ranked Online';
    case 'ranked_bot':
      return 'Ranked AI';
    case 'friend_live':
      return isShadow ? 'Friend Shadow (10s)' : 'Friend (10s Timer)';
    case 'friend_async':
      return isShadow ? 'Friend Shadow' : 'Friend (No Timer)';
    case 'daily':
      return 'Daily Duel';
    case 'tutorial':
      return 'Tutorial';
    default:
      return isShadow ? 'Practice AI (Shadow)' : 'Practice AI';
  }
}

/**
 * Deduplicates by `id`, sorts newest-first, and caps at maxItems.
 */
export function mergeHistoryItems(
  primary: readonly MatchHistoryItem[],
  secondary: readonly MatchHistoryItem[],
  maxItems = 100
): MatchHistoryItem[] {
  const map = new Map<string, MatchHistoryItem>();
  for (const item of secondary) map.set(item.id, item);
  for (const item of primary) map.set(item.id, item);
  return Array.from(map.values())
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt))
    .slice(0, maxItems);
}

/**
 * Groups match history by local calendar dateKey (newest day first).
 */
export function groupHistoryByDate(
  items: readonly MatchHistoryItem[]
): HistoryDateGroup[] {
  const grouped = new Map<string, MatchHistoryItem[]>();
  const sorted = [...items].sort((a, b) => b.playedAt.localeCompare(a.playedAt));

  for (const item of sorted) {
    const existing = grouped.get(item.dateKey);
    if (existing) existing.push(item);
    else grouped.set(item.dateKey, [item]);
  }

  return Array.from(grouped.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dateKey, groupItems]) => ({ dateKey, items: groupItems }));
}

export function summarizeHistory(items: readonly MatchHistoryItem[]): DailySummary {
  let wins = 0;
  let losses = 0;
  let draws = 0;
  for (const item of items) {
    if (item.outcome === 'win') wins++;
    else if (item.outcome === 'loss') losses++;
    else draws++;
  }
  return { total: items.length, wins, losses, draws };
}

export interface DailyStreakState {
  current: number;
  best: number;
  lastDateKey: string | null;
}

function diffDateKeys(olderKey: string, newerKey: string): number {
  const a = parseDateParts(olderKey);
  const b = parseDateParts(newerKey);
  const utcA = Date.UTC(a.y, a.m - 1, a.d);
  const utcB = Date.UTC(b.y, b.m - 1, b.d);
  if (!Number.isFinite(utcA) || !Number.isFinite(utcB)) return Number.NaN;
  return Math.round((utcB - utcA) / 86400000);
}

/**
 * Advances a Wordle-style Daily Mind Duel streak using UTC YYYY-MM-DD keys.
 * Idempotent for same-day replays and ignores out-of-order older keys.
 */
export function computeDailyStreak(
  prev: DailyStreakState,
  completedDateKey: string
): DailyStreakState {
  if (prev.lastDateKey === completedDateKey) {
    return prev;
  }
  if (prev.lastDateKey) {
    const gap = diffDateKeys(prev.lastDateKey, completedDateKey);
    if (gap < 0) return prev;
    if (gap === 1) {
      const nextCurrent = prev.current + 1;
      return {
        current: nextCurrent,
        best: Math.max(prev.best, nextCurrent),
        lastDateKey: completedDateKey,
      };
    }
  }
  return {
    current: 1,
    best: Math.max(prev.best, 1),
    lastDateKey: completedDateKey,
  };
}

/**
 * Returns the live Daily Duel streak count if played today or yesterday; 0 if lapsed.
 */
export function getActiveDailyStreak(
  state: DailyStreakState,
  todayKey: string
): number {
  if (!state.lastDateKey || state.current <= 0) return 0;
  const gap = diffDateKeys(state.lastDateKey, todayKey);
  return gap >= 0 && gap <= 1 ? state.current : 0;
}

export interface HeadToHeadRecord {
  wins: number;
  losses: number;
  draws: number;
  total: number;
}

/**
 * Computes head-to-head series record against a specific friend across Private Friend Rooms.
 */
export function getHeadToHeadRecord(
  items: readonly MatchHistoryItem[],
  opponentName: string
): HeadToHeadRecord {
  const target = opponentName.trim().toLowerCase();
  if (!target || target === 'waiting...') {
    return { wins: 0, losses: 0, draws: 0, total: 0 };
  }
  let wins = 0;
  let losses = 0;
  let draws = 0;
  for (const item of items) {
    if (item.mode !== 'friend_live' && item.mode !== 'friend_async') continue;
    if (item.opponentName.trim().toLowerCase() !== target) continue;
    if (item.outcome === 'win') wins++;
    else if (item.outcome === 'loss') losses++;
    else draws++;
  }
  return { wins, losses, draws, total: wins + losses + draws };
}
