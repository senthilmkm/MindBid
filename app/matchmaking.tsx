import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArenaRadar } from '../src/components/GameVisuals';
import { useResponsiveLayout } from '../src/components/useResponsiveLayout';
import {
  MATCHMAKING_TIMEOUT_SECONDS,
  personalityForElo,
} from '../src/engine';
import {
  findRecentMatchedRankedGame,
  joinMatchmaking,
  leaveMatchmaking,
  subscribeToNewMatchedGame,
  supabase,
} from '../src/services/supabase';
import { useAppStore } from '../src/store/useAppStore';
import { useMatchStore } from '../src/store/useMatchStore';

const RANKED_BOT_NAMES = [
  'NovaMind',
  'Kairo99',
  'VexPlay',
  'EchoFox',
  'ZedPulse',
  'MiloGrid',
  'LinaBolt',
];

export default function MatchmakingScreen() {
  const router = useRouter();
  const theme = useAppStore((s) => s.getTheme());
  const profile = useAppStore((s) => s.profile);
  const isOnlineAuthenticated = useAppStore((s) => s.isOnlineAuthenticated);
  const loadOnlineMatch = useMatchStore((s) => s.loadOnlineMatch);
  const startLocalMatch = useMatchStore((s) => s.startLocalMatch);

  const [secondsLeft, setSecondsLeft] = useState(MATCHMAKING_TIMEOUT_SECONDS);
  const [statusText, setStatusText] = useState('Looking for a rival near your Rating...');
  const resolvedRef = useRef(false);
  const layout = useResponsiveLayout();

  useEffect(() => {
    let channel: ReturnType<typeof subscribeToNewMatchedGame> | null = null;
    let countdown: ReturnType<typeof setInterval> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let retryTimer: ReturnType<typeof setInterval> | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let retrying = false;
    let unmounted = false;

    const clearAll = () => {
      if (countdown) {
        clearInterval(countdown);
        countdown = null;
      }
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (retryTimer) {
        clearInterval(retryTimer);
        retryTimer = null;
      }
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (channel) {
        void supabase.removeChannel(channel);
        channel = null;
      }
    };

    const launchRankedBotFallback = () => {
      if (unmounted || resolvedRef.current) return;
      resolvedRef.current = true;
      clearAll();
      if (isOnlineAuthenticated) void leaveMatchmaking();

      const botName =
        RANKED_BOT_NAMES[Math.floor(Math.random() * RANKED_BOT_NAMES.length)];
      const botElo = Math.max(
        850,
        profile.elo + Math.floor(Math.random() * 140) - 70
      );

      startLocalMatch({
        mode: 'ranked_bot',
        myName: profile.username,
        opponentName: `${botName} (AI)`,
        opponentElo: botElo,
        personality: personalityForElo(
          profile.elo,
          useAppStore.getState().currentWinStreak
        ),
      });
      router.replace('/match/ranked-bot');
    };

    const enterOnlineMatch = async (matchId: string) => {
      if (unmounted || resolvedRef.current) return;
      resolvedRef.current = true;
      clearAll();
      setStatusText('Opponent found! Loading arena...');
      try {
        await loadOnlineMatch(matchId, profile.id, profile.username);
        if (unmounted) return;
        router.replace(`/match/${matchId}`);
      } catch {
        if (unmounted) return;
        resolvedRef.current = false;
        launchRankedBotFallback();
      }
    };

    const begin = async () => {
      if (!isOnlineAuthenticated) {
        setStatusText('Connecting to Ranked Arena...');
        fallbackTimer = setTimeout(launchRankedBotFallback, 1100);
        return;
      }

      // 60s window absorbs device clock skew so poll fallback never misses a newly created match
      const searchSinceIso = new Date(Date.now() - 60000).toISOString();

      channel = subscribeToNewMatchedGame(profile.id, (match) => {
        void enterOnlineMatch(match.id);
      });

      try {
        const res = await joinMatchmaking();
        if (unmounted || resolvedRef.current) return;
        if (res.status === 'daily_limit_reached') {
          resolvedRef.current = true;
          clearAll();
          router.replace('/paywall?reason=daily_limit');
          return;
        }
        if (res.status === 'matched' && res.match_id) {
          await enterOnlineMatch(res.match_id);
          return;
        }
      } catch {
        if (unmounted || resolvedRef.current) return;
        fallbackTimer = setTimeout(launchRankedBotFallback, 900);
        return;
      }

      if (unmounted || resolvedRef.current) return;

      // 1.5s safety poll guarantees Player 1 never misses a pairing if Realtime handshake is still warming up
      pollTimer = setInterval(() => {
        if (unmounted || resolvedRef.current) return;
        void findRecentMatchedRankedGame(profile.id, searchSinceIso).then((matched) => {
          if (!unmounted && !resolvedRef.current && matched) {
            void enterOnlineMatch(matched.id);
          }
        });
      }, 1500);

      // 2.5s queue re-check triggers widened-Rating pairing after 3s and recovers from any simultaneous-tap race
      retryTimer = setInterval(() => {
        if (unmounted || resolvedRef.current || retrying) return;
        retrying = true;
        void joinMatchmaking()
          .then((retryRes) => {
            if (unmounted || resolvedRef.current) return;
            if (retryRes.status === 'matched' && retryRes.match_id) {
              void enterOnlineMatch(retryRes.match_id);
            } else if (retryRes.status === 'daily_limit_reached') {
              resolvedRef.current = true;
              clearAll();
              router.replace('/paywall?reason=daily_limit');
            }
          })
          .catch(() => {
            // Keep waiting; 10s countdown handles final fallback cleanly
          })
          .finally(() => {
            retrying = false;
          });
      }, 2500);

      let remaining = MATCHMAKING_TIMEOUT_SECONDS;
      countdown = setInterval(() => {
        if (unmounted || resolvedRef.current) {
          clearAll();
          return;
        }
        remaining -= 1;
        setSecondsLeft(Math.max(0, remaining));
        if (remaining <= 0) {
          clearAll();
          launchRankedBotFallback();
        }
      }, 1000);
    };

    void begin();

    return () => {
      unmounted = true;
      const wasResolved = resolvedRef.current;
      resolvedRef.current = true;
      clearAll();
      if (!wasResolved && isOnlineAuthenticated) {
        void leaveMatchmaking();
      }
    };
  }, [
    isOnlineAuthenticated,
    profile.id,
    profile.elo,
    profile.username,
    loadOnlineMatch,
    startLocalMatch,
    router,
  ]);

  const handleCancel = () => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    if (isOnlineAuthenticated) void leaveMatchmaking();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      <View
        style={[
          styles.center,
          { maxWidth: layout.contentMaxWidth, width: '100%', alignSelf: 'center' },
        ]}
      >
        <ArenaRadar theme={theme} />
        <Text style={[styles.heading, { color: theme.text }]}>
          Finding Rival
        </Text>
        <Text style={[styles.sub, { color: theme.textMuted }]}>
          {statusText}
        </Text>
        <View
          style={[
            styles.pill,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Ionicons name="shield-checkmark" size={14} color={theme.p1} />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            style={[styles.pillText, { color: theme.text }]}
          >
            {isOnlineAuthenticated
              ? `Rating ${profile.elo} · Starting in ${secondsLeft}s`
              : `Rating ${profile.elo}`}
          </Text>
        </View>
        <Text style={[styles.rulesHint, { color: theme.textMuted }]}>
          10s per turn · Counts toward your Rating
        </Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          onPress={handleCancel}
          style={({ pressed }) => [
            styles.cancelBtn,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <Text style={[styles.cancelText, { color: theme.textMuted }]}>
            Cancel Search
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  heading: { fontSize: 24, fontWeight: '900', marginTop: 6 },
  sub: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillText: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rulesHint: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  cancelBtn: {
    marginTop: 18,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  cancelText: { fontSize: 14, fontWeight: '700' },
});
