import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/services/supabase', () => ({
  WEB_PLAY_URL: 'https://senthilmkm.github.io/MindBid/play/',
  supabase: { removeChannel: vi.fn() },
  signInAnonymouslyOrRestore: vi.fn().mockRejectedValue(new Error('offline')),
  fetchActiveOnlineMatches: vi.fn().mockResolvedValue([]),
  fetchFinishedOnlineMatches: vi.fn().mockResolvedValue([]),
  updateProfileFields: vi.fn().mockResolvedValue(null),
}));

import { useWebStore } from '../src/store/useWebStore';

describe('web/store/useWebStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useWebStore.setState({
      activeTab: 'play',
      isBooting: false,
      isOnlineReady: false,
      authError: null,
      liveOnlineCount: 0,
      themeId: 'midnight',
      soundEnabled: true,
      winStreak: 0,
      dailyStreak: { current: 0, best: 0, lastDateKey: null },
      completedDailyDateKey: null,
      officialDailyLockedDateKey: null,
      matchHistory: [],
      activeMatches: [],
      toast: null,
    });
  });

  it('switches themes and persists to localStorage', () => {
    useWebStore.getState().setThemeId('neon');
    expect(useWebStore.getState().themeId).toBe('neon');
    expect(useWebStore.getState().getTheme().name).toBe('Neon Pulse');
    expect(window.localStorage.getItem('mindbid_web_state_v1')).toContain('"themeId":"neon"');
  });

  it('validates and updates display name', async () => {
    const bad = await useWebStore.getState().updateDisplayName('ab');
    expect(bad.ok).toBe(false);

    const good = await useWebStore.getState().updateDisplayName('  ShadowKing  ');
    expect(good.ok).toBe(true);
    expect(useWebStore.getState().profile.username).toBe('ShadowKing');
  });

  it('tracks win streak and daily streak + anti-peek lock correctly', () => {
    useWebStore.getState().recordWinStreakResult('win');
    useWebStore.getState().recordWinStreakResult('win');
    expect(useWebStore.getState().winStreak).toBe(2);
    useWebStore.getState().recordWinStreakResult('loss');
    expect(useWebStore.getState().winStreak).toBe(0);

    // Peek-and-exit locks official attempt without awarding a streak
    useWebStore.getState().markDailyCompleted('2026-12-25', false);
    expect(useWebStore.getState().officialDailyLockedDateKey).toBe('2026-12-25');
    expect(useWebStore.getState().dailyStreak.current).toBe(0);

    // Completing normally builds consecutive daily streak
    useWebStore.getState().markDailyCompleted('2026-12-26', true);
    expect(useWebStore.getState().dailyStreak.current).toBe(1);
    useWebStore.getState().markDailyCompleted('2026-12-27', true);
    expect(useWebStore.getState().dailyStreak.current).toBe(2);
    expect(useWebStore.getState().dailyStreak.best).toBe(2);
  });

  it('falls back gracefully to offline mode if anonymous boot fails', async () => {
    await useWebStore.getState().bootOnlineSession();
    expect(useWebStore.getState().isOnlineReady).toBe(false);
    expect(useWebStore.getState().authError).toBe('offline');
  });
});
