import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  calculateEloDelta,
  computeDailyStreak,
  countTiles,
  generateDefaultCallsign,
  getDailyDateKey,
  getLocalDateKey,
  MatchHistoryItem,
  mergeHistoryItems,
  sanitizeHistoryItem,
  sanitizeMatchHistory,
  sanitizeProfile,
  sanitizeUsername,
} from '../engine';
import { AppleSignInOutcome, performAppleSignIn } from '../services/appleAuth';
import {
  checkLifetimeEntitlement,
  DEFAULT_LIFETIME_PRICE,
  fetchLifetimePriceString,
  initPurchases,
  PurchaseOutcome,
  purchaseLifetimePass,
  restoreLifetimePurchases,
} from '../services/purchases';
import { soundFx } from '../services/sound';
import {
  deleteMyAccount,
  fetchActiveOnlineMatches,
  fetchFinishedOnlineMatches,
  fetchProfileById,
  hasCompletedDailyRun,
  MatchRow,
  ProfileRow,
  recordBotRankedResult,
  signInAnonymouslyOrRestore,
  updateProfileFields,
} from '../services/supabase';
import { AppTheme, ThemeId, THEMES } from '../theme/themes';

const STORAGE_KEYS = {
  TUTORIAL_DONE: 'mindbid_tutorial_done_v1',
  THEME_ID: 'mindbid_theme_v1',
  SOUND_ON: 'mindbid_sound_v1',
  LOCAL_PROFILE: 'mindbid_local_profile_v1',
  DAILY_DONE_KEY: 'mindbid_daily_done_v1',
  MATCH_HISTORY: 'mindbid_match_history_v1',
  WIN_STREAKS: 'mindbid_win_streaks_v1',
  DAILY_STREAK: 'mindbid_daily_streak_v1',
};

function makeLocalFallbackProfile(): ProfileRow {
  const num = 1000 + Math.floor(Math.random() * 8999);
  return {
    id: `local-${num}`,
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

interface AppStoreState {
  authReady: boolean;
  isOnlineAuthenticated: boolean;
  isAppleLinked: boolean;
  onlineError: string | null;
  userId: string;
  profile: ProfileRow;
  tutorialCompleted: boolean;
  themeId: ThemeId;
  soundEnabled: boolean;
  dailyCompletedKey: string | null;
  activeOnlineMatches: MatchRow[];
  matchHistory: MatchHistoryItem[];
  currentWinStreak: number;
  bestWinStreak: number;
  dailyStreak: number;
  bestDailyStreak: number;
  lastDailyStreakDate: string | null;
  lifetimePriceString: string;
  liveOnlineCount: number;

  bootstrap: () => Promise<void>;
  getTheme: () => AppTheme;
  setLiveOnlineCount: (count: number) => void;
  completeTutorial: () => Promise<void>;
  resetTutorial: () => Promise<void>;
  setTheme: (themeId: ThemeId) => Promise<void>;
  toggleSound: () => Promise<void>;
  updateUsername: (username: string) => Promise<void>;
  markDailyCompleted: (dateKey: string, advanceStreak?: boolean) => Promise<void>;
  syncDailyCompletion: () => Promise<void>;
  refreshActiveMatches: () => Promise<void>;
  refreshMatchHistory: () => Promise<void>;
  addMatchHistory: (item: MatchHistoryItem) => Promise<void>;
  refreshProfile: () => Promise<number>;
  purchaseLifetime: () => Promise<PurchaseOutcome>;
  restoreLifetime: () => Promise<PurchaseOutcome>;
  connectAppleAccount: () => Promise<AppleSignInOutcome>;
  deleteAccount: () => Promise<void>;
  recordBotMatchStats: (params: {
    won: boolean;
    draw: boolean;
    opponentElo: number;
    bestBait: number;
    ranked: boolean;
  }) => Promise<number>;
}

let inFlightBootstrap: Promise<void> | null = null;

export const useAppStore = create<AppStoreState>((set, get) => ({
  authReady: false,
  isOnlineAuthenticated: false,
  isAppleLinked: false,
  onlineError: null,
  userId: 'local-guest',
  profile: makeLocalFallbackProfile(),
  tutorialCompleted: false,
  themeId: 'midnight',
  soundEnabled: true,
  dailyCompletedKey: null,
  activeOnlineMatches: [],
  matchHistory: [],
  currentWinStreak: 0,
  bestWinStreak: 0,
  dailyStreak: 0,
  bestDailyStreak: 0,
  lastDailyStreakDate: null,
  lifetimePriceString: DEFAULT_LIFETIME_PRICE,
  liveOnlineCount: 0,

  getTheme: () => THEMES[get().themeId] ?? THEMES.midnight,

  setLiveOnlineCount: (count: number) => {
    const safe = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
    set({ liveOnlineCount: safe });
  },

  bootstrap: async () => {
    if (inFlightBootstrap) {
      return inFlightBootstrap;
    }
    inFlightBootstrap = (async () => {
      try {
        const [
          tutVal,
          themeVal,
          soundVal,
          localProfStr,
          dailyVal,
          historyStr,
          streaksStr,
          dailyStreakStr,
        ] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.TUTORIAL_DONE),
          AsyncStorage.getItem(STORAGE_KEYS.THEME_ID),
          AsyncStorage.getItem(STORAGE_KEYS.SOUND_ON),
          AsyncStorage.getItem(STORAGE_KEYS.LOCAL_PROFILE),
          AsyncStorage.getItem(STORAGE_KEYS.DAILY_DONE_KEY),
          AsyncStorage.getItem(STORAGE_KEYS.MATCH_HISTORY),
          AsyncStorage.getItem(STORAGE_KEYS.WIN_STREAKS),
          AsyncStorage.getItem(STORAGE_KEYS.DAILY_STREAK),
        ]);

        const themeId = (themeVal && themeVal in THEMES ? themeVal : 'midnight') as ThemeId;
        const soundEnabled = soundVal !== 'false';
        soundFx.setEnabled(soundEnabled);

        let fallbackProfile = makeLocalFallbackProfile();
        if (localProfStr) {
          try {
            fallbackProfile = sanitizeProfile(JSON.parse(localProfStr), fallbackProfile);
          } catch {}
        } else {
          await AsyncStorage.setItem(
            STORAGE_KEYS.LOCAL_PROFILE,
            JSON.stringify(fallbackProfile)
          );
        }

        let storedHistory: MatchHistoryItem[] = [];
        if (historyStr) {
          try {
            storedHistory = sanitizeMatchHistory(JSON.parse(historyStr));
          } catch {}
        }

        let currentWinStreak = 0;
        let bestWinStreak = 0;
        if (streaksStr) {
          try {
            const parsed = JSON.parse(streaksStr) as { current?: unknown; best?: unknown };
            currentWinStreak =
              typeof parsed.current === 'number' && Number.isFinite(parsed.current)
                ? Math.max(0, Math.floor(parsed.current))
                : 0;
            bestWinStreak =
              typeof parsed.best === 'number' && Number.isFinite(parsed.best)
                ? Math.max(currentWinStreak, Math.floor(parsed.best))
                : currentWinStreak;
          } catch {}
        }

        let dailyStreak = 0;
        let bestDailyStreak = 0;
        let lastDailyStreakDate: string | null = null;
        if (dailyStreakStr) {
          try {
            const parsed = JSON.parse(dailyStreakStr) as {
              current?: unknown;
              best?: unknown;
              lastDateKey?: unknown;
            };
            dailyStreak =
              typeof parsed.current === 'number' && Number.isFinite(parsed.current)
                ? Math.max(0, Math.floor(parsed.current))
                : 0;
            bestDailyStreak =
              typeof parsed.best === 'number' && Number.isFinite(parsed.best)
                ? Math.max(dailyStreak, Math.floor(parsed.best))
                : dailyStreak;
            lastDailyStreakDate =
              typeof parsed.lastDateKey === 'string' ? parsed.lastDateKey : null;
          } catch {}
        }

        set({
          tutorialCompleted: tutVal === 'true',
          themeId,
          soundEnabled,
          dailyCompletedKey: dailyVal,
          profile: fallbackProfile,
          userId: fallbackProfile.id,
          matchHistory: storedHistory,
          currentWinStreak,
          bestWinStreak,
          dailyStreak,
          bestDailyStreak,
          lastDailyStreakDate,
        });

        // Attempt live Supabase anonymous guest sign-in or restored Apple session
        try {
          const { userId, isAppleLinked, profile } = await signInAnonymouslyOrRestore();
          const todayKey = getDailyDateKey();
          const [activeMatches, completedDailyCloud] = await Promise.all([
            fetchActiveOnlineMatches(userId),
            hasCompletedDailyRun(userId, todayKey),
          ]);
          await initPurchases(userId);
          const [rcLifetime, priceStr] = await Promise.all([
            checkLifetimeEntitlement(),
            fetchLifetimePriceString(),
          ]);
          const mergedProfile: ProfileRow = sanitizeProfile(
            {
              ...profile,
              is_lifetime: profile.is_lifetime || rcLifetime,
            },
            fallbackProfile
          );
          if (completedDailyCloud && dailyVal !== todayKey) {
            await AsyncStorage.setItem(STORAGE_KEYS.DAILY_DONE_KEY, todayKey);
          }
          set({
            authReady: true,
            isOnlineAuthenticated: true,
            isAppleLinked,
            onlineError: null,
            userId,
            profile: mergedProfile,
            activeOnlineMatches: activeMatches,
            dailyCompletedKey: completedDailyCloud ? todayKey : dailyVal,
            lifetimePriceString: priceStr,
          });
        } catch (err) {
          set({
            authReady: true,
            isOnlineAuthenticated: false,
            isAppleLinked: false,
            onlineError: err instanceof Error ? err.message : 'Offline mode',
          });
        }
      } catch {
        set({ authReady: true });
      } finally {
        inFlightBootstrap = null;
      }
    })();
    return inFlightBootstrap;
  },

  completeTutorial: async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.TUTORIAL_DONE, 'true');
    set({ tutorialCompleted: true });
  },

  resetTutorial: async () => {
    await AsyncStorage.removeItem(STORAGE_KEYS.TUTORIAL_DONE);
    set({ tutorialCompleted: false });
  },

  setTheme: async (themeId: ThemeId) => {
    await AsyncStorage.setItem(STORAGE_KEYS.THEME_ID, themeId);
    set((s) => ({
      themeId,
      profile: { ...s.profile, theme_id: themeId },
    }));
    const { isOnlineAuthenticated, userId } = get();
    if (isOnlineAuthenticated) {
      try {
        await updateProfileFields(userId, { theme_id: themeId });
      } catch {}
    }
  },

  toggleSound: async () => {
    const next = !get().soundEnabled;
    soundFx.setEnabled(next);
    if (next) {
      soundFx.tick();
    }
    await AsyncStorage.setItem(STORAGE_KEYS.SOUND_ON, String(next));
    set({ soundEnabled: next });
  },

  updateUsername: async (rawName: string) => {
    const cleaned = sanitizeUsername(rawName, '');
    if (cleaned.length < 3) throw new Error('Name must be at least 3 characters');

    const { isOnlineAuthenticated, userId, profile } = get();
    if (isOnlineAuthenticated) {
      const updated = await updateProfileFields(userId, { username: cleaned });
      if (updated) set({ profile: sanitizeProfile(updated, profile) });
      return;
    }

    const updatedLocal = { ...profile, username: cleaned };
    await AsyncStorage.setItem(STORAGE_KEYS.LOCAL_PROFILE, JSON.stringify(updatedLocal));
    set({ profile: updatedLocal });
  },

  markDailyCompleted: async (dateKey: string, advanceStreak = true) => {
    if (!advanceStreak) {
      await AsyncStorage.setItem(STORAGE_KEYS.DAILY_DONE_KEY, dateKey);
      set({ dailyCompletedKey: dateKey });
      return;
    }
    const prev = get();
    const nextStreak = computeDailyStreak(
      {
        current: prev.dailyStreak,
        best: prev.bestDailyStreak,
        lastDateKey: prev.lastDailyStreakDate,
      },
      dateKey
    );
    await Promise.all([
      AsyncStorage.setItem(STORAGE_KEYS.DAILY_DONE_KEY, dateKey),
      AsyncStorage.setItem(STORAGE_KEYS.DAILY_STREAK, JSON.stringify(nextStreak)),
    ]);
    set({
      dailyCompletedKey: dateKey,
      dailyStreak: nextStreak.current,
      bestDailyStreak: nextStreak.best,
      lastDailyStreakDate: nextStreak.lastDateKey,
    });
  },

  syncDailyCompletion: async () => {
    const { isOnlineAuthenticated, userId, dailyCompletedKey } = get();
    const todayKey = getDailyDateKey();
    if (!isOnlineAuthenticated || dailyCompletedKey === todayKey) return;
    const doneInCloud = await hasCompletedDailyRun(userId, todayKey);
    if (doneInCloud && get().userId === userId) {
      await AsyncStorage.setItem(STORAGE_KEYS.DAILY_DONE_KEY, todayKey);
      set({ dailyCompletedKey: todayKey });
    }
  },

  refreshActiveMatches: async () => {
    const { isOnlineAuthenticated, userId } = get();
    if (!isOnlineAuthenticated) return;
    const active = await fetchActiveOnlineMatches(userId);
    if (get().userId !== userId) return;
    set({ activeOnlineMatches: active });
  },

  addMatchHistory: async (item: MatchHistoryItem) => {
    const clean = sanitizeHistoryItem(item);
    if (!clean) return;
    const prev = get();
    const isNewRecord = !prev.matchHistory.some((h) => h.id === clean.id);
    let nextStreak = prev.currentWinStreak;
    let nextBest = prev.bestWinStreak;
    if (isNewRecord) {
      if (clean.outcome === 'win') {
        nextStreak = prev.currentWinStreak + 1;
        nextBest = Math.max(prev.bestWinStreak, nextStreak);
      } else if (clean.outcome === 'loss') {
        nextStreak = 0;
      }
    }
    const merged = mergeHistoryItems([clean], prev.matchHistory);
    await Promise.all([
      AsyncStorage.setItem(STORAGE_KEYS.MATCH_HISTORY, JSON.stringify(merged)),
      AsyncStorage.setItem(
        STORAGE_KEYS.WIN_STREAKS,
        JSON.stringify({ current: nextStreak, best: nextBest })
      ),
    ]);
    set({
      matchHistory: merged,
      currentWinStreak: nextStreak,
      bestWinStreak: nextBest,
    });
  },

  refreshMatchHistory: async () => {
    const { isOnlineAuthenticated, userId } = get();
    if (!isOnlineAuthenticated) return;
    const rows = await fetchFinishedOnlineMatches(userId);
    if (get().userId !== userId) return;
    const mapped: MatchHistoryItem[] = rows.map((row) => {
      const mySlot = row.player1_id === userId ? 1 : 2;
      const oppSlot = mySlot === 1 ? 2 : 1;
      const outcome: 'win' | 'loss' | 'draw' =
        row.winner_id === null ? 'draw' : row.winner_id === userId ? 'win' : 'loss';
      const playedAt = row.updated_at;
      return {
        id: row.id,
        dateKey: getLocalDateKey(new Date(playedAt)),
        playedAt,
        mode: row.mode,
        opponentName: row.room_code ? `Friend (${row.room_code})` : 'Online Rival',
        outcome,
        myTiles: countTiles(row.board_state, mySlot),
        oppTiles: countTiles(row.board_state, oppSlot),
        myEnergyLeft: mySlot === 1 ? row.p1_energy : row.p2_energy,
        roundsPlayed: row.current_round,
        winReason: row.win_reason,
        biggestBaitEnergy:
          row.biggest_bluff && row.biggest_bluff.winnerSlot === mySlot
            ? row.biggest_bluff.wastedEnergy
            : 0,
        ...(row.is_shadow ? { isShadow: true } : {}),
      };
    });
    // Read latest local matchHistory AFTER await so newly finished games are never lost
    const merged = mergeHistoryItems(get().matchHistory, mapped);
    await AsyncStorage.setItem(STORAGE_KEYS.MATCH_HISTORY, JSON.stringify(merged));
    set({ matchHistory: merged });
  },

  refreshProfile: async () => {
    const { isOnlineAuthenticated, userId } = get();
    if (!isOnlineAuthenticated) return 0;
    const fresh = await fetchProfileById(userId);
    if (!fresh || get().userId !== userId) return 0;
    const current = get().profile;
    const delta = fresh.elo - current.elo;
    set({
      profile: {
        ...fresh,
        is_lifetime: fresh.is_lifetime || current.is_lifetime,
      },
    });
    return delta;
  },

  purchaseLifetime: async () => {
    await initPurchases(get().userId);
    const res = await purchaseLifetimePass();
    if (res.unlocked) {
      set((s) => ({
        profile: { ...s.profile, is_lifetime: true },
      }));
    }
    return res;
  },

  restoreLifetime: async () => {
    await initPurchases(get().userId);
    const res = await restoreLifetimePurchases();
    if (res.unlocked) {
      set((s) => ({
        profile: { ...s.profile, is_lifetime: true },
      }));
    }
    return res;
  },

  connectAppleAccount: async () => {
    const res = await performAppleSignIn();
    if (res.linked && res.userId) {
      const fresh = await fetchProfileById(res.userId);
      await initPurchases(res.userId);
      const rcLifetime = await checkLifetimeEntitlement();
      set((s) => {
        const base = fresh ?? s.profile;
        return {
          isAppleLinked: true,
          isOnlineAuthenticated: true,
          userId: res.userId!,
          profile: {
            ...base,
            is_lifetime: base.is_lifetime || rcLifetime,
          },
        };
      });
      await get().syncDailyCompletion();
    }
    return res;
  },

  deleteAccount: async () => {
    const { isOnlineAuthenticated } = get();
    if (isOnlineAuthenticated) {
      await deleteMyAccount();
    }
    await Promise.all([
      AsyncStorage.removeItem(STORAGE_KEYS.LOCAL_PROFILE),
      AsyncStorage.removeItem(STORAGE_KEYS.TUTORIAL_DONE),
      AsyncStorage.removeItem(STORAGE_KEYS.DAILY_DONE_KEY),
      AsyncStorage.removeItem(STORAGE_KEYS.MATCH_HISTORY),
      AsyncStorage.removeItem(STORAGE_KEYS.WIN_STREAKS),
      AsyncStorage.removeItem(STORAGE_KEYS.DAILY_STREAK),
    ]);
    const freshLocal = makeLocalFallbackProfile();
    set({
      isOnlineAuthenticated: false,
      isAppleLinked: false,
      userId: freshLocal.id,
      profile: freshLocal,
      tutorialCompleted: false,
      dailyCompletedKey: null,
      activeOnlineMatches: [],
      matchHistory: [],
      currentWinStreak: 0,
      bestWinStreak: 0,
      dailyStreak: 0,
      bestDailyStreak: 0,
      lastDailyStreakDate: null,
      liveOnlineCount: 0,
    });
  },

  recordBotMatchStats: async ({ won, draw, opponentElo, bestBait, ranked }) => {
    const { isOnlineAuthenticated, profile } = get();
    const score: 1 | 0.5 | 0 = draw ? 0.5 : won ? 1 : 0;
    const delta = ranked
      ? calculateEloDelta(profile.elo, opponentElo, score, profile.matches_played)
      : 0;

    if (isOnlineAuthenticated) {
      // Unranked Practice vs. AI should not temporarily skew cloud-synced Ranked W-L counts
      if (!ranked) {
        return 0;
      }
      const updated = await recordBotRankedResult({
        won,
        draw,
        opponentElo,
        bestBait,
      });
      if (updated) {
        const realDelta = updated.elo - profile.elo;
        set({
          profile: {
            ...updated,
            is_lifetime: updated.is_lifetime || profile.is_lifetime,
          },
        });
        return realDelta;
      }
    }

    const todayKey = getDailyDateKey();
    const baseDaily =
      profile.daily_reset_date < todayKey ? 0 : profile.daily_online_matches;

    const nextProfile: ProfileRow = {
      ...profile,
      elo: Math.max(100, profile.elo + delta),
      matches_played: profile.matches_played + 1,
      wins: profile.wins + (won && !draw ? 1 : 0),
      losses: profile.losses + (!won && !draw ? 1 : 0),
      draws: profile.draws + (draw ? 1 : 0),
      best_bait_amount: Math.max(profile.best_bait_amount, bestBait),
      daily_online_matches: ranked ? baseDaily + 1 : baseDaily,
      daily_reset_date: todayKey,
    };
    await AsyncStorage.setItem(STORAGE_KEYS.LOCAL_PROFILE, JSON.stringify(nextProfile));
    set({ profile: nextProfile });
    return delta;
  },
}));
