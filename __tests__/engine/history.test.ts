import {
  buildMonthCalendarGrid,
  computeDailyStreak,
  formatDateHeader,
  formatModeLabel,
  formatMonthYearLabel,
  formatShortDate,
  getActiveDailyStreak,
  getHeadToHeadRecord,
  getLocalDateKey,
  groupHistoryByDate,
  MatchHistoryItem,
  mergeHistoryItems,
  summarizeHistory,
} from '../../src/engine';

function makeItem(overrides: Partial<MatchHistoryItem>): MatchHistoryItem {
  return {
    id: 'h1',
    dateKey: '2026-12-15',
    playedAt: '2026-12-15T18:00:00.000Z',
    mode: 'ranked',
    opponentName: 'Alex',
    outcome: 'win',
    myTiles: 7,
    oppTiles: 4,
    myEnergyLeft: 25,
    roundsPlayed: 11,
    winReason: '4_in_a_row',
    biggestBaitEnergy: 20,
    ...overrides,
  };
}

describe('MindBid Match History Helpers Regression (100% Coverage)', () => {
  test('getLocalDateKey and formatDateHeader format Today, Yesterday, and older dates', () => {
    expect(getLocalDateKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(getLocalDateKey(new Date(2026, 11, 15))).toBe('2026-12-15');

    expect(formatShortDate('2026-12-18')).toBe('Dec 18');
    expect(formatShortDate('bad-date')).toBe('bad-date');

    expect(formatDateHeader('2026-12-15', '2026-12-15')).toBe('Today · Dec 15');
    expect(formatDateHeader('2026-12-14', '2026-12-15')).toBe('Yesterday · Dec 14');
    expect(formatDateHeader('2026-12-10', '2026-12-15')).toBe('Dec 10, 2026');
    expect(formatDateHeader('invalid', '2026-12-15')).toBe('invalid');
    expect(formatDateHeader(getLocalDateKey())).toContain('Today · ');
  });

  test('formatModeLabel covers every GameMode cleanly (Classic & Shadow)', () => {
    expect(formatModeLabel('ranked')).toBe('Ranked Online');
    expect(formatModeLabel('ranked_bot')).toBe('Ranked AI');
    expect(formatModeLabel('friend_live')).toBe('Friend (10s Timer)');
    expect(formatModeLabel('friend_live', true)).toBe('Friend Shadow (10s)');
    expect(formatModeLabel('friend_async')).toBe('Friend (No Timer)');
    expect(formatModeLabel('friend_async', true)).toBe('Friend Shadow');
    expect(formatModeLabel('daily')).toBe('Daily Duel');
    expect(formatModeLabel('tutorial')).toBe('Tutorial');
    expect(formatModeLabel('practice')).toBe('Practice AI');
    expect(formatModeLabel('practice', true)).toBe('Practice AI (Shadow)');
  });

  test('mergeHistoryItems deduplicates, preserves primary override, sorts newest-first, and caps length', () => {
    const a = makeItem({ id: '1', playedAt: '2026-12-15T12:00:00Z', opponentName: 'Updated' });
    const b = makeItem({ id: '2', playedAt: '2026-12-15T15:00:00Z' });
    const c = makeItem({ id: '3', playedAt: '2026-12-15T15:00:00Z' });
    const aOld = makeItem({ id: '1', playedAt: '2026-12-15T12:00:00Z', opponentName: 'Old' });

    const merged = mergeHistoryItems([a, b], [aOld, c], 2);
    expect(merged).toHaveLength(2);
    expect(merged[0].playedAt).toBe('2026-12-15T15:00:00Z');

    const full = mergeHistoryItems([a, b], [aOld, c]);
    expect(full.find((x) => x.id === '1')?.opponentName).toBe('Updated');
  });

  test('groupHistoryByDate groups newest day first and summarizes wins, losses, and draws', () => {
    const items = [
      makeItem({ id: '1', dateKey: '2026-12-14', playedAt: '2026-12-14T10:00:00Z', outcome: 'loss' }),
      makeItem({ id: '2', dateKey: '2026-12-15', playedAt: '2026-12-15T09:00:00Z', outcome: 'win' }),
      makeItem({ id: '3', dateKey: '2026-12-15', playedAt: '2026-12-15T14:00:00Z', outcome: 'draw' }),
      makeItem({ id: '4', dateKey: '2026-12-15', playedAt: '2026-12-15T14:00:00Z', outcome: 'win' }),
    ];

    const groups = groupHistoryByDate(items);
    expect(groups.map((g) => g.dateKey)).toEqual(['2026-12-15', '2026-12-14']);
    expect(groups[0].items).toHaveLength(3);
    expect(groups[1].items).toHaveLength(1);

    expect(summarizeHistory(items)).toEqual({ total: 4, wins: 2, losses: 1, draws: 1 });
  });

  test('buildMonthCalendarGrid and formatMonthYearLabel produce exact 7-column calendar weeks', () => {
    expect(formatMonthYearLabel(2026, 11)).toBe('December 2026');
    expect(formatMonthYearLabel(2026, 0)).toBe('January 2026');

    const dec2026 = buildMonthCalendarGrid(2026, 11);
    expect(dec2026.length % 7).toBe(0);
    const validDays = dec2026.filter((c) => c.day !== null);
    expect(validDays).toHaveLength(31);
    expect(validDays[0]).toEqual({ day: 1, dateKey: '2026-12-01' });
    expect(validDays[30]).toEqual({ day: 31, dateKey: '2026-12-31' });

    // Month that starts on Sunday (March 2026 -> 0 leading nulls, 4 trailing nulls)
    const mar2026 = buildMonthCalendarGrid(2026, 2);
    expect(mar2026[0]).toEqual({ day: 1, dateKey: '2026-03-01' });
    expect(mar2026.length).toBe(35);
  });

  test('computeDailyStreak, getActiveDailyStreak, and getHeadToHeadRecord handle all streak & rivalry edges', () => {
    const empty = { current: 0, best: 0, lastDateKey: null };
    expect(getActiveDailyStreak(empty, '2026-12-18')).toBe(0);

    // Day 1
    const d1 = computeDailyStreak(empty, '2026-12-16');
    expect(d1).toEqual({ current: 1, best: 1, lastDateKey: '2026-12-16' });
    // Same-day replay is idempotent
    expect(computeDailyStreak(d1, '2026-12-16')).toEqual(d1);
    // Older backfill ignored
    expect(computeDailyStreak(d1, '2026-12-15')).toEqual(d1);
    // Next consecutive day increments streak
    const d2 = computeDailyStreak(d1, '2026-12-17');
    expect(d2).toEqual({ current: 2, best: 2, lastDateKey: '2026-12-17' });
    expect(getActiveDailyStreak(d2, '2026-12-17')).toBe(2);
    expect(getActiveDailyStreak(d2, '2026-12-18')).toBe(2); // still active yesterday
    expect(getActiveDailyStreak(d2, '2026-12-19')).toBe(0); // lapsed after 2 days

    // Corrupted date key resets gracefully instead of NaN
    expect(getActiveDailyStreak({ current: 3, best: 3, lastDateKey: 'bad' }, '2026-12-18')).toBe(0);
    expect(computeDailyStreak({ current: 3, best: 3, lastDateKey: 'bad' }, '2026-12-18')).toEqual({
      current: 1,
      best: 3,
      lastDateKey: '2026-12-18',
    });

    // Missing a day resets current to 1 while preserving best
    const dReset = computeDailyStreak(d2, '2026-12-20');
    expect(dReset).toEqual({ current: 1, best: 2, lastDateKey: '2026-12-20' });

    // Head-to-head friend series tally
    const items = [
      makeItem({ id: 'f1', mode: 'friend_async', opponentName: 'Alex', outcome: 'win' }),
      makeItem({ id: 'f2', mode: 'friend_live', opponentName: 'alex', outcome: 'loss' }),
      makeItem({ id: 'f3', mode: 'friend_async', opponentName: 'Alex', outcome: 'draw' }),
      makeItem({ id: 'f4', mode: 'friend_async', opponentName: 'Sam', outcome: 'win' }),
      makeItem({ id: 'r1', mode: 'ranked', opponentName: 'Alex', outcome: 'win' }), // ignored (ranked)
    ];
    expect(getHeadToHeadRecord(items, 'Alex')).toEqual({ wins: 1, losses: 1, draws: 1, total: 3 });
    expect(getHeadToHeadRecord(items, '')).toEqual({ wins: 0, losses: 0, draws: 0, total: 0 });
    expect(getHeadToHeadRecord(items, 'Waiting...')).toEqual({ wins: 0, losses: 0, draws: 0, total: 0 });
  });
});
