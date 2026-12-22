const mockStorage: Record<string, string> = {};
const mockGetItem = jest.fn(async (k: string) => mockStorage[k] ?? null);
const mockSetItem = jest.fn(async (k: string, v: string) => {
  mockStorage[k] = v;
});
const mockRemoveItem = jest.fn(async (k: string) => {
  delete mockStorage[k];
});

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: (k: string) => mockGetItem(k),
  setItem: (k: string, v: string) => mockSetItem(k, v),
  removeItem: (k: string) => mockRemoveItem(k),
}));

jest.mock('../../src/services/sound', () => ({
  soundFx: {
    setEnabled: jest.fn(),
    tick: jest.fn(),
  },
}));

const mockSignIn = jest.fn();
const mockFetchActive = jest.fn();
const mockFetchFinished = jest.fn();
const mockFetchProfile = jest.fn();
const mockHasCompletedDaily = jest.fn(async (..._args: unknown[]) => false);
const mockUpdateProfile = jest.fn();
const mockRecordBot = jest.fn();
const mockDeleteMyAccount = jest.fn();

const mockInitPurchases = jest.fn(async (..._args: unknown[]) => false);
const mockCheckLifetime = jest.fn(async () => false);
const mockFetchPrice = jest.fn(async () => '$9.99');
const mockPurchaseLifetimePass = jest.fn();
const mockRestoreLifetimePurchases = jest.fn();
const mockPerformAppleSignIn = jest.fn();

jest.mock('../../src/services/purchases', () => ({
  DEFAULT_LIFETIME_PRICE: '$9.99',
  initPurchases: (...args: unknown[]) => mockInitPurchases(...args),
  checkLifetimeEntitlement: () => mockCheckLifetime(),
  fetchLifetimePriceString: () => mockFetchPrice(),
  purchaseLifetimePass: () => mockPurchaseLifetimePass(),
  restoreLifetimePurchases: () => mockRestoreLifetimePurchases(),
}));

jest.mock('../../src/services/appleAuth', () => ({
  performAppleSignIn: () => mockPerformAppleSignIn(),
}));

jest.mock('../../src/services/supabase', () => ({
  signInAnonymouslyOrRestore: () => mockSignIn(),
  fetchActiveOnlineMatches: (...args: unknown[]) => mockFetchActive(...args),
  fetchFinishedOnlineMatches: (...args: unknown[]) => mockFetchFinished(...args),
  fetchProfileById: (...args: unknown[]) => mockFetchProfile(...args),
  hasCompletedDailyRun: (...args: unknown[]) => mockHasCompletedDaily(...args),
  updateProfileFields: (...args: unknown[]) => mockUpdateProfile(...args),
  recordBotRankedResult: (...args: unknown[]) => mockRecordBot(...args),
  deleteMyAccount: () => mockDeleteMyAccount(),
}));

import { useAppStore } from '../../src/store/useAppStore';
import { ThemeId } from '../../src/theme/themes';

const SAMPLE_PROFILE = {
  id: 'u-online-1',
  username: 'SenthilPro',
  avatar_color: '#38BDF8',
  theme_id: 'midnight',
  elo: 1050,
  matches_played: 5,
  wins: 3,
  losses: 2,
  draws: 0,
  best_bait_amount: 22,
  is_lifetime: false,
  daily_online_matches: 1,
  daily_reset_date: '2026-12-15',
  expo_push_token: null,
  created_at: '2026-12-15T00:00:00Z',
};

describe('MindBid App Store Regression (100% Coverage)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const k of Object.keys(mockStorage)) delete mockStorage[k];
  });

  test('bootstrap loads saved storage and authenticates online with Supabase', async () => {
    mockStorage['mindbid_tutorial_done_v1'] = 'true';
    mockStorage['mindbid_theme_v1'] = 'neon';
    mockStorage['mindbid_sound_v1'] = 'false';
    mockStorage['mindbid_local_profile_v1'] = JSON.stringify(SAMPLE_PROFILE);
    mockStorage['mindbid_daily_done_v1'] = '2026-12-15';
    mockStorage['mindbid_win_streaks_v1'] = JSON.stringify({ current: 3, best: 5 });
    mockStorage['mindbid_daily_streak_v1'] = JSON.stringify({
      current: 4,
      best: 7,
      lastDateKey: '2026-12-17',
    });
    mockStorage['mindbid_match_history_v1'] = JSON.stringify([
      {
        id: 'h-saved',
        dateKey: '2026-12-15',
        playedAt: '2026-12-15T10:00:00Z',
        mode: 'practice',
        opponentName: 'Shark AI',
        outcome: 'win',
        myTiles: 6,
        oppTiles: 4,
        myEnergyLeft: 18,
        roundsPlayed: 10,
        winReason: '4_in_a_row',
        biggestBaitEnergy: 20,
      },
    ]);

    mockSignIn.mockResolvedValueOnce({
      userId: 'u-online-1',
      isAppleLinked: true,
      profile: SAMPLE_PROFILE,
    });
    mockFetchActive.mockResolvedValueOnce([{ id: 'm1' }]);
    mockHasCompletedDaily.mockResolvedValueOnce(true);
    mockCheckLifetime.mockResolvedValueOnce(true);
    mockFetchPrice.mockResolvedValueOnce('$9.99');

    await useAppStore.getState().bootstrap();

    const s = useAppStore.getState();
    expect(s.authReady).toBe(true);
    expect(s.isOnlineAuthenticated).toBe(true);
    expect(s.isAppleLinked).toBe(true);
    expect(s.profile.is_lifetime).toBe(true);
    expect(s.themeId).toBe('neon');
    expect(s.soundEnabled).toBe(false);
    expect(s.tutorialCompleted).toBe(true);
    expect(s.activeOnlineMatches).toHaveLength(1);
    expect(s.currentWinStreak).toBe(3);
    expect(s.bestWinStreak).toBe(5);
    expect(s.dailyStreak).toBe(4);
    expect(s.bestDailyStreak).toBe(7);
    expect(s.lastDailyStreakDate).toBe('2026-12-17');
    expect(s.getTheme().id).toBe('neon');
  });

  test('bootstrap falls back cleanly when offline, malformed local JSON, non-Error throw, or AsyncStorage error', async () => {
    mockStorage['mindbid_local_profile_v1'] = '{bad json';
    mockStorage['mindbid_match_history_v1'] = '{bad history';
    mockStorage['mindbid_win_streaks_v1'] = '{bad streaks';
    mockStorage['mindbid_daily_streak_v1'] = '{bad daily streak';
    mockSignIn.mockRejectedValueOnce(new Error('No internet'));

    await useAppStore.getState().bootstrap();
    expect(useAppStore.getState().isOnlineAuthenticated).toBe(false);
    expect(useAppStore.getState().onlineError).toBe('No internet');

    // Non-Error rejection (and non-numeric streaks fields)
    delete mockStorage['mindbid_local_profile_v1'];
    delete mockStorage['mindbid_match_history_v1'];
    mockStorage['mindbid_win_streaks_v1'] = JSON.stringify({ current: 'bad', best: 'bad' });
    mockStorage['mindbid_daily_streak_v1'] = JSON.stringify({
      current: 'bad',
      best: 'bad',
      lastDateKey: 123,
    });
    mockSignIn.mockRejectedValueOnce('plain string error');
    await useAppStore.getState().bootstrap();
    expect(useAppStore.getState().onlineError).toBe('Offline mode');
    expect(useAppStore.getState().currentWinStreak).toBe(0);
    expect(useAppStore.getState().dailyStreak).toBe(0);
    expect(useAppStore.getState().lastDailyStreakDate).toBeNull();

    // Outer AsyncStorage rejection
    mockGetItem.mockRejectedValueOnce(new Error('storage failure'));
    await useAppStore.getState().bootstrap();
    expect(useAppStore.getState().authReady).toBe(true);
  });

  test('getTheme falls back to midnight for invalid themeId', () => {
    useAppStore.setState({ themeId: 'invalid-id' as ThemeId });
    expect(useAppStore.getState().getTheme().id).toBe('midnight');
  });

  test('tutorial, theme, sound, username, daily, active matches, and profile refresh actions', async () => {
    // Offline first
    useAppStore.setState({
      isOnlineAuthenticated: false,
      userId: 'local-1',
      profile: { ...SAMPLE_PROFILE, id: 'local-1' },
      soundEnabled: true,
    });

    await useAppStore.getState().completeTutorial();
    expect(useAppStore.getState().tutorialCompleted).toBe(true);
    await useAppStore.getState().resetTutorial();
    expect(useAppStore.getState().tutorialCompleted).toBe(false);

    await useAppStore.getState().toggleSound();
    expect(useAppStore.getState().soundEnabled).toBe(false);
    await useAppStore.getState().toggleSound();
    expect(useAppStore.getState().soundEnabled).toBe(true);

    await useAppStore.getState().setTheme('emerald');
    expect(useAppStore.getState().themeId).toBe('emerald');
    expect(mockUpdateProfile).not.toHaveBeenCalled();

    await expect(useAppStore.getState().updateUsername('ab')).rejects.toThrow(
      'Name must be at least 3 characters'
    );
    await useAppStore.getState().updateUsername('LocalHero');
    expect(useAppStore.getState().profile.username).toBe('LocalHero');

    await useAppStore.getState().markDailyCompleted('2026-12-15');
    expect(useAppStore.getState().dailyCompletedKey).toBe('2026-12-15');

    // Offline early returns
    await useAppStore.getState().refreshActiveMatches();
    await useAppStore.getState().refreshMatchHistory();
    expect(await useAppStore.getState().refreshProfile()).toBe(0);

    // Reject corrupted history item cleanly without polluting state
    await useAppStore.getState().addMatchHistory({
      id: '',
      dateKey: '2026-12-15',
      playedAt: '2026-12-15T12:00:00Z',
      mode: 'practice',
      opponentName: 'Bad',
      outcome: 'win',
      myTiles: 5,
      oppTiles: 3,
      myEnergyLeft: 40,
      roundsPlayed: 8,
      winReason: '4_in_a_row',
      biggestBaitEnergy: 0,
    });
    expect(useAppStore.getState().matchHistory).toHaveLength(0);

    // Add local match history items -> win increments streak, duplicate id ignored, draw preserves, loss resets
    useAppStore.setState({ currentWinStreak: 0, bestWinStreak: 0, matchHistory: [] });
    await useAppStore.getState().addMatchHistory({
      id: 'local-1',
      dateKey: '2026-12-15',
      playedAt: '2026-12-15T12:00:00Z',
      mode: 'practice',
      opponentName: 'Bluffer AI',
      outcome: 'win',
      myTiles: 5,
      oppTiles: 3,
      myEnergyLeft: 40,
      roundsPlayed: 8,
      winReason: '4_in_a_row',
      biggestBaitEnergy: 22,
    });
    expect(useAppStore.getState().matchHistory).toHaveLength(1);
    expect(useAppStore.getState().currentWinStreak).toBe(1);
    expect(useAppStore.getState().bestWinStreak).toBe(1);

    // Duplicate id does not double-increment streak
    await useAppStore.getState().addMatchHistory({
      id: 'local-1',
      dateKey: '2026-12-15',
      playedAt: '2026-12-15T12:00:00Z',
      mode: 'practice',
      opponentName: 'Bluffer AI',
      outcome: 'win',
      myTiles: 5,
      oppTiles: 3,
      myEnergyLeft: 40,
      roundsPlayed: 8,
      winReason: '4_in_a_row',
      biggestBaitEnergy: 22,
    });
    expect(useAppStore.getState().currentWinStreak).toBe(1);

    // Draw keeps streak intact
    await useAppStore.getState().addMatchHistory({
      id: 'local-draw',
      dateKey: '2026-12-15',
      playedAt: '2026-12-15T12:05:00Z',
      mode: 'practice',
      opponentName: 'Bluffer AI',
      outcome: 'draw',
      myTiles: 4,
      oppTiles: 4,
      myEnergyLeft: 0,
      roundsPlayed: 10,
      winReason: 'draw',
      biggestBaitEnergy: 0,
    });
    expect(useAppStore.getState().currentWinStreak).toBe(1);

    // Loss resets currentWinStreak to 0 while keeping bestWinStreak
    await useAppStore.getState().addMatchHistory({
      id: 'local-loss',
      dateKey: '2026-12-15',
      playedAt: '2026-12-15T12:10:00Z',
      mode: 'practice',
      opponentName: 'Shark AI',
      outcome: 'loss',
      myTiles: 2,
      oppTiles: 5,
      myEnergyLeft: 10,
      roundsPlayed: 7,
      winReason: '4_in_a_row',
      biggestBaitEnergy: 0,
    });
    expect(useAppStore.getState().currentWinStreak).toBe(0);
    expect(useAppStore.getState().bestWinStreak).toBe(1);

    // Now switch online
    useAppStore.setState({
      isOnlineAuthenticated: true,
      userId: 'u-online-1',
      profile: SAMPLE_PROFILE,
    });

    mockUpdateProfile.mockResolvedValueOnce({ ...SAMPLE_PROFILE, theme_id: 'crimson' });
    await useAppStore.getState().setTheme('crimson');
    expect(mockUpdateProfile).toHaveBeenCalledWith('u-online-1', { theme_id: 'crimson' });

    // Theme update throw is safely caught
    mockUpdateProfile.mockRejectedValueOnce(new Error('net'));
    await useAppStore.getState().setTheme('paper');

    // Online username update (both non-null and null response)
    mockUpdateProfile.mockResolvedValueOnce({ ...SAMPLE_PROFILE, username: 'CloudKing' });
    await useAppStore.getState().updateUsername('CloudKing');
    expect(useAppStore.getState().profile.username).toBe('CloudKing');

    mockUpdateProfile.mockResolvedValueOnce(null);
    await useAppStore.getState().updateUsername('CloudKing2');

    // Online active matches + refreshMatchHistory + refreshProfile (fresh & null)
    mockFetchActive.mockResolvedValueOnce([{ id: 'm9' }]);
    await useAppStore.getState().refreshActiveMatches();
    expect(useAppStore.getState().activeOnlineMatches).toHaveLength(1);

    mockFetchFinished.mockResolvedValueOnce([
      {
        id: 'fin-1',
        room_code: 'K7MP',
        mode: 'friend_live',
        is_shadow: true,
        status: 'finished',
        player1_id: 'u-online-1',
        player2_id: 'u-other',
        p1_energy: 30,
        p2_energy: 10,
        board_state: Array(25).fill(0).map((_, i) => (i < 4 ? 1 : i === 4 ? 2 : 0)),
        current_round: 6,
        winner_id: 'u-online-1',
        win_reason: '4_in_a_row',
        biggest_bluff: { round: 2, coord: 'B2', victimSlot: 2, winnerSlot: 1, wastedEnergy: 25 },
        updated_at: '2026-12-15T15:00:00Z',
      },
      {
        id: 'fin-2',
        room_code: null,
        mode: 'ranked',
        status: 'finished',
        player1_id: 'u-other',
        player2_id: 'u-online-1',
        p1_energy: 20,
        p2_energy: 15,
        board_state: Array(25).fill(0),
        current_round: 10,
        winner_id: 'u-other',
        win_reason: 'most_tiles',
        biggest_bluff: null,
        updated_at: '2026-12-15T14:00:00Z',
      },
      {
        id: 'fin-3',
        room_code: null,
        mode: 'ranked',
        status: 'finished',
        player1_id: 'u-online-1',
        player2_id: 'u-other',
        p1_energy: 0,
        p2_energy: 0,
        board_state: Array(25).fill(0),
        current_round: 12,
        winner_id: null,
        win_reason: 'draw',
        biggest_bluff: { round: 3, coord: 'C3', victimSlot: 1, winnerSlot: 2, wastedEnergy: 18 },
        updated_at: '2026-12-15T13:00:00Z',
      },
    ]);
    await useAppStore.getState().refreshMatchHistory();
    expect(useAppStore.getState().matchHistory.length).toBeGreaterThanOrEqual(3);

    mockFetchProfile.mockResolvedValueOnce({ ...SAMPLE_PROFILE, elo: 1068 });
    expect(await useAppStore.getState().refreshProfile()).toBe(18);

    mockFetchProfile.mockResolvedValueOnce(null);
    expect(await useAppStore.getState().refreshProfile()).toBe(0);
  });

  test('recordBotMatchStats handles online ranked, offline ranked, practice, wins, losses, and draws', async () => {
    // 1. Online ranked success
    useAppStore.setState({
      isOnlineAuthenticated: true,
      profile: { ...SAMPLE_PROFILE, elo: 1000 },
    });
    mockRecordBot.mockResolvedValueOnce({ ...SAMPLE_PROFILE, elo: 1016, wins: 4 });
    const d1 = await useAppStore.getState().recordBotMatchStats({
      won: true,
      draw: false,
      opponentElo: 1000,
      bestBait: 25,
      ranked: true,
    });
    expect(d1).toBe(16);

    // 2. Online ranked returns null -> falls back to local update (loss)
    mockRecordBot.mockResolvedValueOnce(null);
    const d2 = await useAppStore.getState().recordBotMatchStats({
      won: false,
      draw: false,
      opponentElo: 1000,
      bestBait: 0,
      ranked: true,
    });
    expect(d2).toBeLessThan(0);

    // 2b. Online unranked practice does NOT mutate cloud-synced Ranked W-L counts
    const prevWins = useAppStore.getState().profile.wins;
    expect(
      await useAppStore.getState().recordBotMatchStats({
        won: true,
        draw: false,
        opponentElo: 1000,
        bestBait: 12,
        ranked: false,
      })
    ).toBe(0);
    expect(useAppStore.getState().profile.wins).toBe(prevWins);

    // 3. Offline draw (unranked practice -> 0 ELO delta) & new UTC day daily counter reset
    useAppStore.setState({
      isOnlineAuthenticated: false,
      profile: {
        ...useAppStore.getState().profile,
        daily_reset_date: '2020-01-01',
        daily_online_matches: 3,
      },
    });
    const d3 = await useAppStore.getState().recordBotMatchStats({
      won: false,
      draw: true,
      opponentElo: 1000,
      bestBait: 10,
      ranked: false,
    });
    expect(d3).toBe(0);
    expect(useAppStore.getState().profile.draws).toBeGreaterThanOrEqual(1);
    expect(useAppStore.getState().profile.daily_online_matches).toBe(0);

    // 4. Offline win (ranked_bot)
    const d4 = await useAppStore.getState().recordBotMatchStats({
      won: true,
      draw: false,
      opponentElo: 1050,
      bestBait: 30,
      ranked: true,
    });
    expect(d4).toBeGreaterThan(0);
  });

  test('Phase 4 actions: purchaseLifetime, restoreLifetime, connectAppleAccount, and deleteAccount', async () => {
    useAppStore.setState({
      isOnlineAuthenticated: true,
      isAppleLinked: false,
      profile: { ...SAMPLE_PROFILE, is_lifetime: false },
    });

    // Purchase cancelled / failed
    mockPurchaseLifetimePass.mockResolvedValueOnce({ unlocked: false, cancelled: true, message: 'Cancelled' });
    expect((await useAppStore.getState().purchaseLifetime()).unlocked).toBe(false);
    expect(useAppStore.getState().profile.is_lifetime).toBe(false);

    // Purchase unlocked
    mockPurchaseLifetimePass.mockResolvedValueOnce({ unlocked: true, message: 'Unlocked' });
    expect((await useAppStore.getState().purchaseLifetime()).unlocked).toBe(true);
    expect(useAppStore.getState().profile.is_lifetime).toBe(true);

    // Restore: not found then unlocked
    useAppStore.setState({ profile: { ...SAMPLE_PROFILE, is_lifetime: false } });
    mockRestoreLifetimePurchases.mockResolvedValueOnce({ unlocked: false, message: 'None' });
    expect((await useAppStore.getState().restoreLifetime()).unlocked).toBe(false);

    mockRestoreLifetimePurchases.mockResolvedValueOnce({ unlocked: true, message: 'Restored' });
    expect((await useAppStore.getState().restoreLifetime()).unlocked).toBe(true);
    expect(useAppStore.getState().profile.is_lifetime).toBe(true);

    // Apple Sign-In: cancelled, linked with profile, linked with null profile
    mockPerformAppleSignIn.mockResolvedValueOnce({ linked: false, cancelled: true, message: 'Cancel' });
    expect((await useAppStore.getState().connectAppleAccount()).linked).toBe(false);

    mockPerformAppleSignIn.mockResolvedValueOnce({ linked: true, userId: 'u-apple-9', message: 'Linked' });
    mockFetchProfile.mockResolvedValueOnce({ ...SAMPLE_PROFILE, id: 'u-apple-9', username: 'AppleChamp' });
    expect((await useAppStore.getState().connectAppleAccount()).linked).toBe(true);
    expect(useAppStore.getState().isAppleLinked).toBe(true);
    expect(useAppStore.getState().profile.username).toBe('AppleChamp');

    mockPerformAppleSignIn.mockResolvedValueOnce({ linked: true, userId: 'u-apple-10', message: 'Linked' });
    mockFetchProfile.mockResolvedValueOnce(null);
    await useAppStore.getState().connectAppleAccount();
    expect(useAppStore.getState().userId).toBe('u-apple-10');

    // Delete account (online & offline)
    mockDeleteMyAccount.mockResolvedValueOnce(undefined);
    await useAppStore.getState().deleteAccount();
    expect(mockDeleteMyAccount).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().isOnlineAuthenticated).toBe(false);
    expect(useAppStore.getState().tutorialCompleted).toBe(false);

    // Offline delete does not call Supabase RPC
    await useAppStore.getState().deleteAccount();
    expect(mockDeleteMyAccount).toHaveBeenCalledTimes(1);
  });

  test('race-condition guards: concurrent bootstrap dedupe and stale async refresh isolation', async () => {
    // 1. Concurrent bootstrap shares a single in-flight promise
    let resolveSignIn!: (v: unknown) => void;
    mockSignIn.mockReturnValueOnce(
      new Promise((r) => {
        resolveSignIn = r;
      })
    );
    mockFetchActive.mockResolvedValueOnce([]);
    const p1 = useAppStore.getState().bootstrap();
    const p2 = useAppStore.getState().bootstrap();
    resolveSignIn({
      userId: 'u-dedupe',
      isAppleLinked: false,
      profile: { ...SAMPLE_PROFILE, id: 'u-dedupe' },
    });
    await Promise.all([p1, p2]);
    expect(mockSignIn).toHaveBeenCalledTimes(1);

    // 2. Stale refreshActiveMatches / refreshMatchHistory / refreshProfile ignored if userId changes mid-flight
    useAppStore.setState({
      isOnlineAuthenticated: true,
      userId: 'u-old',
      profile: { ...SAMPLE_PROFILE, id: 'u-old', elo: 1000 },
      activeOnlineMatches: [],
      matchHistory: [],
    });

    let resolveAct!: (v: unknown[]) => void;
    mockFetchActive.mockReturnValueOnce(new Promise((r) => { resolveAct = r; }));
    const rAct = useAppStore.getState().refreshActiveMatches();
    useAppStore.setState({ userId: 'u-new' });
    resolveAct([{ id: 'stale-m' }]);
    await rAct;
    expect(useAppStore.getState().activeOnlineMatches).toHaveLength(0);

    useAppStore.setState({ userId: 'u-old' });
    let resolveFin!: (v: unknown[]) => void;
    mockFetchFinished.mockReturnValueOnce(new Promise((r) => { resolveFin = r; }));
    const rFin = useAppStore.getState().refreshMatchHistory();
    useAppStore.setState({ userId: 'u-new' });
    resolveFin([]);
    await rFin;

    useAppStore.setState({ userId: 'u-old' });
    let resolveProf!: (v: unknown) => void;
    mockFetchProfile.mockReturnValueOnce(new Promise((r) => { resolveProf = r; }));
    const rProf = useAppStore.getState().refreshProfile();
    useAppStore.setState({ userId: 'u-new' });
    resolveProf({ ...SAMPLE_PROFILE, id: 'u-old', elo: 1200 });
    expect(await rProf).toBe(0);

    // 3. refreshMatchHistory preserves local match added while cloud fetch is in flight
    useAppStore.setState({
      isOnlineAuthenticated: true,
      userId: 'u-online-1',
      matchHistory: [],
    });
    let resolveCloudHist!: (v: unknown[]) => void;
    mockFetchFinished.mockReturnValueOnce(new Promise((r) => { resolveCloudHist = r; }));
    const refreshP = useAppStore.getState().refreshMatchHistory();
    await useAppStore.getState().addMatchHistory({
      id: 'just-finished-local',
      dateKey: '2026-12-16',
      playedAt: '2026-12-16T05:00:00Z',
      mode: 'practice',
      opponentName: 'Shark AI',
      outcome: 'win',
      myTiles: 5,
      oppTiles: 2,
      myEnergyLeft: 30,
      roundsPlayed: 7,
      winReason: '4_in_a_row',
      biggestBaitEnergy: 15,
    });
    resolveCloudHist([]);
    await refreshP;
    expect(useAppStore.getState().matchHistory.some((m) => m.id === 'just-finished-local')).toBe(
      true
    );

    // 4. syncDailyCompletion syncs from cloud, skips when offline or already done, and ignores stale userId
    useAppStore.setState({
      isOnlineAuthenticated: false,
      userId: 'u-local',
      dailyCompletedKey: null,
    });
    await useAppStore.getState().syncDailyCompletion();
    expect(useAppStore.getState().dailyCompletedKey).toBeNull();

    useAppStore.setState({
      isOnlineAuthenticated: true,
      userId: 'u-sync-1',
      dailyCompletedKey: null,
    });
    mockHasCompletedDaily.mockResolvedValueOnce(true);
    await useAppStore.getState().syncDailyCompletion();
    expect(useAppStore.getState().dailyCompletedKey).not.toBeNull();
    // Already completed today -> early return without another query
    const callsBefore = mockHasCompletedDaily.mock.calls.length;
    await useAppStore.getState().syncDailyCompletion();
    expect(mockHasCompletedDaily.mock.calls.length).toBe(callsBefore);

    // Stale userId during syncDailyCompletion is ignored
    useAppStore.setState({
      isOnlineAuthenticated: true,
      userId: 'u-sync-old',
      dailyCompletedKey: null,
    });
    let resolveDaily!: (v: boolean) => void;
    mockHasCompletedDaily.mockReturnValueOnce(new Promise((r) => { resolveDaily = r; }));
    const syncP = useAppStore.getState().syncDailyCompletion();
    useAppStore.setState({ userId: 'u-sync-new' });
    resolveDaily(true);
    await syncP;
    expect(useAppStore.getState().dailyCompletedKey).toBeNull();

    // 5. markDailyCompleted(dateKey, false) locks today's official attempt without advancing Daily Streak
    useAppStore.setState({
      dailyCompletedKey: null,
      dailyStreak: 2,
      bestDailyStreak: 2,
      lastDailyStreakDate: '2026-12-21',
    });
    await useAppStore.getState().markDailyCompleted('2026-12-22', false);
    expect(useAppStore.getState().dailyCompletedKey).toBe('2026-12-22');
    expect(useAppStore.getState().dailyStreak).toBe(2);
    expect(useAppStore.getState().lastDailyStreakDate).toBe('2026-12-21');

    // 6. setLiveOnlineCount clamps non-finite and negative values safely
    useAppStore.getState().setLiveOnlineCount(14.9);
    expect(useAppStore.getState().liveOnlineCount).toBe(14);
    useAppStore.getState().setLiveOnlineCount(-5);
    expect(useAppStore.getState().liveOnlineCount).toBe(0);
    useAppStore.getState().setLiveOnlineCount(Number.NaN);
    expect(useAppStore.getState().liveOnlineCount).toBe(0);
  });
});
