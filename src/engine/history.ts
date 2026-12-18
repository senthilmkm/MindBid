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

export function formatDateHeader(
  dateKey: string,
  todayKey: string = getLocalDateKey()
): string {
  const { y, m, d } = parseDateParts(dateKey);
  const shortLabel = `${MONTH_NAMES[(m - 1) % 12]} ${d}`;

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
      return isShadow ? 'Friend Blitz (Shadow)' : 'Friend Blitz (10s)';
    case 'friend_async':
      return isShadow ? 'Friend (Shadow)' : 'Friend (No Timer)';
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
