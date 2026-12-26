import {
  computeDailyStreak,
  DailyStreakState,
  generateDefaultCallsign,
  getDailyDateKey,
  MatchHistoryItem,
  mergeHistoryItems,
  sanitizeMatchHistory,
  sanitizeProfile,
  sanitizeUsername,
} from '@engine';
import { AppTheme, ThemeId, THEMES } from '@themes';
import { create } from 'zustand';
import {
  fetchActiveOnlineMatches,
  fetchFinishedOnlineMatches,
  MatchRow,
  ProfileRow,
  signInAnonymouslyOrRestore,
  updateProfileFields,
} from '../services/supabase';

const STORAGE_KEY = 'mindbid_web_state_v1';

export type WebTab = 'play' | 'daily' | 'friends' | 'profile';

interface PersistedWebState {
  profile: ProfileRow;
  soundEnabled: boolean;
  themeId: ThemeId;
  winStreak: number;
  dailyStreak: DailyStreakState;
  completedDailyDateKey: string | null;
  officialDailyLockedDateKey: string | null;
  matchHistory: MatchHistoryItem[];
}

function createDefaultProfile(): ProfileRow {
  return {
    id: `local-${Math.random().toString(36).slice(2, 10)}`,
    username: generateDefaultCallsign(),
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
    daily_reset_date: getDailyDateKey(),
    expo_push_token: null,
    created_at: new Date().toISOString(),
  };
}

function loadPersistedState(): PersistedWebState {
  const fallbackProfile = createDefaultProfile();
  const defaults: PersistedWebState = {
    profile: fallbackProfile,
    soundEnabled: true,
    themeId: 'midnight',
    winStreak: 0,
    dailyStreak: { current: 0, best: 0, lastDateKey: null },
    completedDailyDateKey: null,
    officialDailyLockedDateKey: null,
    matchHistory: [],
  };

  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedWebState>;
    const themeId: ThemeId =
      parsed.themeId && parsed.themeId in THEMES ? parsed.themeId : 'midnight';
    return {
      profile: sanitizeProfile(parsed.profile, fallbackProfile),
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      themeId,
      winStreak:
        typeof parsed.winStreak === 'number' && Number.isFinite(parsed.winStreak)
          ? Math.max(0, Math.floor(parsed.winStreak))
          : 0,
      dailyStreak:
        parsed.dailyStreak && typeof parsed.dailyStreak === 'object'
          ? {
              current: Math.max(0, Math.floor(Number(parsed.dailyStreak.current) || 0)),
              best: Math.max(0, Math.floor(Number(parsed.dailyStreak.best) || 0)),
              lastDateKey:
                typeof parsed.dailyStreak.lastDateKey === 'string'
                  ? parsed.dailyStreak.lastDateKey
                  : null,
            }
          : defaults.dailyStreak,
      completedDailyDateKey:
        typeof parsed.completedDailyDateKey === 'string'
          ? parsed.completedDailyDateKey
          : null,
      officialDailyLockedDateKey:
        typeof parsed.officialDailyLockedDateKey === 'string'
          ? parsed.officialDailyLockedDateKey
          : null,
      matchHistory: sanitizeMatchHistory(parsed.matchHistory),
    };
  } catch {
    return defaults;
  }
}

function savePersistedState(state: PersistedWebState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export interface WebStoreState extends PersistedWebState {
  activeTab: WebTab;
  isBooting: boolean;
  isOnlineReady: boolean;
  authError: string | null;
  liveOnlineCount: number;
  activeMatches: MatchRow[];
  toast: string | null;

  getTheme: () => AppTheme;
  setActiveTab: (tab: WebTab) => void;
  showToast: (msg: string | null) => void;
  setLiveOnlineCount: (count: number) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setThemeId: (themeId: ThemeId) => void;
  setProfile: (profile: ProfileRow) => void;
  updateDisplayName: (name: string) => Promise<{ ok: boolean; error?: string }>;
  recordWinStreakResult: (outcome: 'win' | 'loss' | 'draw') => void;
  markDailyCompleted: (dateKey: string, countForStreak?: boolean) => void;
  addHistoryItem: (item: MatchHistoryItem) => void;
  setActiveMatches: (matches: MatchRow[]) => void;
  refreshActiveMatches: () => Promise<void>;
  bootOnlineSession: () => Promise<void>;
}

const initialPersisted = loadPersistedState();

function persistSlice(get: () => WebStoreState): void {
  const s = get();
  savePersistedState({
    profile: s.profile,
    soundEnabled: s.soundEnabled,
    themeId: s.themeId,
    winStreak: s.winStreak,
    dailyStreak: s.dailyStreak,
    completedDailyDateKey: s.completedDailyDateKey,
    officialDailyLockedDateKey: s.officialDailyLockedDateKey,
    matchHistory: s.matchHistory,
  });
}

export const useWebStore = create<WebStoreState>((set, get) => ({
  ...initialPersisted,
  activeTab: 'play',
  isBooting: false,
  isOnlineReady: false,
  authError: null,
  liveOnlineCount: 0,
  activeMatches: [],
  toast: null,

  getTheme: () => THEMES[get().themeId] ?? THEMES.midnight,

  setActiveTab: (tab) => set({ activeTab: tab }),

  showToast: (msg) => set({ toast: msg }),

  setLiveOnlineCount: (count) => set({ liveOnlineCount: Math.max(0, Math.floor(count)) }),

  setSoundEnabled: (enabled) => {
    set({ soundEnabled: enabled });
    persistSlice(get);
  },

  setThemeId: (themeId) => {
    if (!(themeId in THEMES)) return;
    set({ themeId });
    persistSlice(get);
    const { isOnlineReady, profile } = get();
    if (isOnlineReady) {
      void updateProfileFields(profile.id, { theme_id: themeId }).catch(() => {});
    }
  },

  setProfile: (profile) => {
    const clean = sanitizeProfile(profile, get().profile);
    set({ profile: clean });
    persistSlice(get);
  },

  updateDisplayName: async (rawName) => {
    const cleaned = sanitizeUsername(rawName, '');
    if (cleaned.length < 3) {
      return { ok: false, error: 'Display name must be 3–18 characters.' };
    }
    const prev = get().profile;
    const optimistic = { ...prev, username: cleaned };
    set({ profile: optimistic });
    persistSlice(get);

    if (get().isOnlineReady) {
      try {
        const updated = await updateProfileFields(prev.id, { username: cleaned });
        if (updated) {
          set({ profile: sanitizeProfile(updated, optimistic) });
          persistSlice(get);
        }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Could not save name online.',
        };
      }
    }
    return { ok: true };
  },

  recordWinStreakResult: (outcome) => {
    set((s) => ({
      winStreak: outcome === 'win' ? s.winStreak + 1 : 0,
    }));
    persistSlice(get);
  },

  markDailyCompleted: (dateKey, countForStreak = true) => {
    set((s) => ({
      completedDailyDateKey: countForStreak ? dateKey : s.completedDailyDateKey,
      officialDailyLockedDateKey: dateKey,
      dailyStreak: countForStreak
        ? computeDailyStreak(s.dailyStreak, dateKey)
        : s.dailyStreak,
    }));
    persistSlice(get);
  },

  addHistoryItem: (item) => {
    set((s) => ({
      matchHistory: mergeHistoryItems([item], s.matchHistory, 100),
    }));
    persistSlice(get);
  },

  setActiveMatches: (matches) => set({ activeMatches: matches }),

  refreshActiveMatches: async () => {
    const { isOnlineReady, profile } = get();
    if (!isOnlineReady) return;
    try {
      const list = await fetchActiveOnlineMatches(profile.id);
      set({ activeMatches: list });
    } catch {
      // Non-fatal
    }
  },

  bootOnlineSession: async () => {
    if (get().isBooting) return;
    set({ isBooting: true, authError: null });
    try {
      const { profile } = await signInAnonymouslyOrRestore();
      const clean = sanitizeProfile(profile, get().profile);
      set({
        profile: clean,
        isOnlineReady: true,
        isBooting: false,
        authError: null,
      });
      persistSlice(get);

      const [activeList, finishedList] = await Promise.all([
        fetchActiveOnlineMatches(clean.id),
        fetchFinishedOnlineMatches(clean.id),
      ]);

      const remoteHistory: MatchHistoryItem[] = finishedList.map((m) => {
        const mySlot = m.player1_id === clean.id ? 1 : 2;
        const myTiles = m.board_state.filter((c) => c === mySlot).length;
        const oppTiles = m.board_state.filter((c) => c === (mySlot === 1 ? 2 : 1)).length;
        const outcome: 'win' | 'loss' | 'draw' =
          m.winner_id === clean.id ? 'win' : m.winner_id === null ? 'draw' : 'loss';
        const playedAt = m.updated_at || m.created_at;
        const dt = new Date(playedAt);
        const dateKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        return {
          id: m.id,
          dateKey,
          playedAt,
          mode: m.mode,
          opponentName: m.mode === 'ranked' ? 'Online Rival' : 'Friend',
          outcome,
          myTiles,
          oppTiles,
          myEnergyLeft: mySlot === 1 ? m.p1_energy : m.p2_energy,
          roundsPlayed: Math.min(25, Math.max(1, m.current_round)),
          winReason: m.win_reason,
          biggestBaitEnergy:
            m.biggest_bluff && m.biggest_bluff.winnerSlot === mySlot
              ? m.biggest_bluff.wastedEnergy
              : 0,
          ...(m.is_shadow ? { isShadow: true } : {}),
        };
      });

      set((s) => ({
        activeMatches: activeList,
        matchHistory: mergeHistoryItems(s.matchHistory, remoteHistory, 100),
      }));
      persistSlice(get);
    } catch (err) {
      set({
        isBooting: false,
        isOnlineReady: false,
        authError: err instanceof Error ? err.message : 'Offline mode active',
      });
    }
  },
}));
