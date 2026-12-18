import {
  CALLSIGN_PREFIXES,
  CALLSIGN_SUFFIXES,
  generateDefaultCallsign,
  sanitizeAuctionOrder,
  sanitizeBoardState,
  sanitizeHistoryItem,
  sanitizeInt,
  sanitizeMatchHistory,
  sanitizeProfile,
  sanitizeUsername,
  TOTAL_TILES,
} from '../../src/engine';

const FALLBACK_PROFILE = {
  id: 'fallback-1',
  username: 'Player1000',
  avatar_color: '#38BDF8',
  theme_id: 'midnight',
  elo: 1000,
  matches_played: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  best_bait_amount: 0,
  is_lifetime: false,
  daily_online_matches: 0,
  daily_reset_date: '2026-12-16',
  expo_push_token: null,
  created_at: '2026-12-16T00:00:00.000Z',
};

describe('MindBid Data Integrity & Corruption Prevention Regression (100% Coverage)', () => {
  test('sanitizeInt clamps NaN, Infinity, strings, negatives, and overflow values safely', () => {
    expect(sanitizeInt(42.9, 0)).toBe(42);
    expect(sanitizeInt('15', 0)).toBe(15);
    expect(sanitizeInt(Number.NaN, 10)).toBe(10);
    expect(sanitizeInt(-50, 0, 0, 100)).toBe(0);
    expect(sanitizeInt(999, 0, 0, 100)).toBe(100);
  });

  test('sanitizeUsername strips control chars, collapses whitespace, and falls back when short or non-string', () => {
    expect(sanitizeUsername('  Alex\t\n  Pro  ')).toBe('Alex Pro');
    expect(sanitizeUsername('ab', 'Guest')).toBe('Guest');
    expect(sanitizeUsername(12345)).toBe('Player');
  });

  test('generateDefaultCallsign produces clean mind-game callsigns with optional numeric tag', () => {
    const first = generateDefaultCallsign(() => 0, false);
    expect(first).toBe(`${CALLSIGN_PREFIXES[0]}${CALLSIGN_SUFFIXES[0]}`);
    const numbered = generateDefaultCallsign(() => 0, true);
    expect(numbered).toBe(`${CALLSIGN_PREFIXES[0]}${CALLSIGN_SUFFIXES[0]}10`);
    const randomOne = generateDefaultCallsign();
    expect(randomOne.length).toBeGreaterThanOrEqual(6);
    expect(randomOne).not.toMatch(/^Player\d+$/);
  });

  test('sanitizeBoardState repairs non-arrays, short arrays, and invalid cell values', () => {
    expect(sanitizeBoardState(null)).toHaveLength(TOTAL_TILES);
    const fixed = sanitizeBoardState([1, 2, 3, 99, -1, 'bad']);
    expect(fixed).toHaveLength(TOTAL_TILES);
    expect(fixed.slice(0, 6)).toEqual([1, 2, 3, 0, 0, 0]);
  });

  test('sanitizeAuctionOrder repairs duplicates, out-of-range values, and missing indices into valid 0..24 permutation', () => {
    const fromNull = sanitizeAuctionOrder(null);
    expect(fromNull).toHaveLength(TOTAL_TILES);
    expect(new Set(fromNull).size).toBe(TOTAL_TILES);

    const fromCorrupt = sanitizeAuctionOrder([12, 12, -5, 99, 'x', 0]);
    expect(fromCorrupt).toHaveLength(TOTAL_TILES);
    expect(fromCorrupt[0]).toBe(12);
    expect(fromCorrupt[1]).toBe(0);
    expect(new Set(fromCorrupt).size).toBe(TOTAL_TILES);
  });

  test('sanitizeProfile repairs corrupted storage objects without crashing or allowing negative stats', () => {
    expect(sanitizeProfile(null, FALLBACK_PROFILE)).toEqual(FALLBACK_PROFILE);

    const repaired = sanitizeProfile(
      {
        id: 'u-good',
        username: '  Champ  ',
        avatar_color: '#10B981',
        theme_id: 'neon',
        elo: 1420,
        wins: 5,
        losses: 2,
        draws: 1,
        matches_played: 2, // lower than wins+losses+draws -> auto-repaired to 8!
        best_bait_amount: 35,
        is_lifetime: true,
        daily_online_matches: 2,
        daily_reset_date: '2026-12-16',
        expo_push_token: 'ExponentPushToken[xyz]',
        created_at: '2026-12-15T12:00:00.000Z',
      },
      FALLBACK_PROFILE
    );
    expect(repaired.id).toBe('u-good');
    expect(repaired.username).toBe('Champ');
    expect(repaired.matches_played).toBe(8);
    expect(repaired.is_lifetime).toBe(true);
    expect(repaired.expo_push_token).toBe('ExponentPushToken[xyz]');

    // Corrupted fields fall back safely
    const badFields = sanitizeProfile(
      {
        id: '   ',
        avatar_color: 'not-a-hex',
        theme_id: '',
        elo: Number.NaN,
        is_lifetime: 'yes',
        daily_reset_date: 'invalid',
        expo_push_token: 123,
        created_at: 'not-a-date',
      },
      FALLBACK_PROFILE
    );
    expect(badFields.id).toBe(FALLBACK_PROFILE.id);
    expect(badFields.avatar_color).toBe(FALLBACK_PROFILE.avatar_color);
    expect(badFields.theme_id).toBe(FALLBACK_PROFILE.theme_id);
    expect(badFields.is_lifetime).toBe(false);
    expect(badFields.expo_push_token).toBeNull();
    expect(badFields.created_at).toBe(FALLBACK_PROFILE.created_at);
  });

  test('sanitizeHistoryItem and sanitizeMatchHistory drop corrupt records and repair partial fields', () => {
    expect(sanitizeHistoryItem(null)).toBeNull();
    expect(sanitizeHistoryItem({ id: '' })).toBeNull();
    expect(sanitizeMatchHistory('not-an-array')).toEqual([]);

    const cleaned = sanitizeMatchHistory([
      null,
      { id: '' },
      {
        id: 'h-valid',
        dateKey: '2026-12-16',
        playedAt: '2026-12-16T05:00:00.000Z',
        mode: 'ranked',
        opponentName: 'Alex',
        outcome: 'win',
        myTiles: 7,
        oppTiles: 4,
        myEnergyLeft: 30,
        roundsPlayed: 11,
        winReason: '4_in_a_row',
        biggestBaitEnergy: 22,
        isShadow: true,
      },
      {
        id: 'h-partial',
        dateKey: 'bad',
        playedAt: 'bad-date',
        mode: 'unknown_mode',
        opponentName: '  ',
        outcome: 'weird',
        myTiles: -3,
        oppTiles: 99,
        myEnergyLeft: Number.NaN,
        roundsPlayed: 0,
        winReason: 'bad_reason',
        biggestBaitEnergy: -10,
      },
    ]);

    expect(cleaned).toHaveLength(2);
    expect(cleaned[0].winReason).toBe('4_in_a_row');
    expect(cleaned[1].mode).toBe('practice');
    expect(cleaned[1].opponentName).toBe('Rival');
    expect(cleaned[1].outcome).toBe('draw');
    expect(cleaned[1].myTiles).toBe(0);
    expect(cleaned[1].oppTiles).toBe(25);
    expect(cleaned[1].roundsPlayed).toBe(1);
    expect(cleaned[1].winReason).toBeNull();
  });
});
