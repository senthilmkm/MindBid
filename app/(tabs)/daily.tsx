import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TactileButton } from '../../src/components/GameVisuals';
import { useResponsiveLayout } from '../../src/components/useResponsiveLayout';
import {
  formatShortDate,
  getActiveDailyStreak,
  getDailyDateKey,
  getDailySeed,
  getDailyTwist,
} from '../../src/engine';
import {
  DailyLeaderboardEntry,
  fetchDailyLeaderboard,
} from '../../src/services/supabase';
import { useAppStore } from '../../src/store/useAppStore';
import { useMatchStore } from '../../src/store/useMatchStore';

const PODIUM_COLORS = ['#FBBF24', '#CBD5E1', '#D97706'];

export default function DailyTabScreen() {
  const router = useRouter();
  const theme = useAppStore((s) => s.getTheme());
  const profile = useAppStore((s) => s.profile);
  const dailyCompletedKey = useAppStore((s) => s.dailyCompletedKey);
  const dailyStreak = useAppStore((s) => s.dailyStreak);
  const bestDailyStreak = useAppStore((s) => s.bestDailyStreak);
  const lastDailyStreakDate = useAppStore((s) => s.lastDailyStreakDate);
  const syncDailyCompletion = useAppStore((s) => s.syncDailyCompletion);
  const startLocalMatch = useMatchStore((s) => s.startLocalMatch);

  const todayKey = getDailyDateKey();
  const todaySeed = getDailySeed(todayKey);
  const todayTwist = getDailyTwist(todayKey);
  const completedToday = dailyCompletedKey === todayKey;
  const activeDailyStreak = getActiveDailyStreak(
    { current: dailyStreak, best: bestDailyStreak, lastDateKey: lastDailyStreakDate },
    todayKey
  );

  const [entries, setEntries] = useState<DailyLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const navLockRef = useRef(false);
  const layout = useResponsiveLayout();

  useFocusEffect(
    useCallback(() => {
      navLockRef.current = false;
      let active = true;
      setLoading(true);
      void syncDailyCompletion();
      void fetchDailyLeaderboard(todayKey).then((rows) => {
        if (active) {
          setEntries(rows);
          setLoading(false);
        }
      });
      return () => {
        active = false;
      };
    }, [todayKey, syncDailyCompletion])
  );

  const handlePlayDaily = () => {
    if (navLockRef.current) return;
    navLockRef.current = true;
    startLocalMatch({
      mode: 'daily',
      myName: profile.username,
      opponentName: 'Daily Master',
      personality: 'shark',
      seed: todaySeed,
      dailyTwist: todayTwist,
    });
    router.push('/match/daily');
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            padding: layout.screenPadding,
            gap: layout.sectionGap,
            maxWidth: layout.contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <View style={styles.header}>
            <Text style={[styles.title, { fontSize: layout.titleSize, color: theme.text }]}>
              Daily Duel
            </Text>
            <View style={styles.subRow}>
              <Ionicons
                name={completedToday ? 'checkmark-circle' : 'calendar-outline'}
                size={14}
                color={completedToday ? theme.success : theme.textMuted}
              />
              <Text style={[styles.sub, { color: completedToday ? theme.success : theme.textMuted }]}>
                {completedToday
                  ? `Completed · ${formatShortDate(todayKey)}`
                  : `${formatShortDate(todayKey)} · Global Board`}
              </Text>
            </View>
          </View>
          {(activeDailyStreak > 0 || bestDailyStreak > 0) && (
            <View
              style={[
                styles.streakBadge,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: activeDailyStreak > 0 ? theme.activeBid : theme.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.streakNum,
                  { color: activeDailyStreak > 0 ? theme.activeBid : theme.textMuted },
                ]}
              >
                🔥 {activeDailyStreak}d
              </Text>
              <Text style={[styles.streakSub, { color: theme.textMuted }]}>
                Best {bestDailyStreak}d
              </Text>
            </View>
          )}
        </View>

        <View
          style={[
            styles.hero,
            { backgroundColor: theme.surface, borderColor: theme.activeBid },
          ]}
        >
          <View style={[styles.topGlow, { backgroundColor: theme.activeBid }]} />
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={[styles.dateBadge, { color: theme.activeBid }]}>
                TODAY’S BOARD · 1ST GAME COUNTS
              </Text>
              <Text style={[styles.heroTitle, { color: theme.text }]}>
                Beat Today’s Master
              </Text>
            </View>
            <View
              style={[
                styles.trophyBadge,
                { backgroundColor: theme.bg, borderColor: theme.activeBid },
              ]}
            >
              <Ionicons name="trophy" size={24} color={theme.activeBid} />
            </View>
          </View>
          <Text style={[styles.heroSub, { color: theme.textMuted }]}>
            Same 5×5 board worldwide. Win with the most Energy left to claim #1.
          </Text>

          <View
            style={[
              styles.twistBanner,
              {
                backgroundColor: theme.bg,
                borderColor:
                  todayTwist.id === 'classic' ? theme.border : theme.surge,
              },
            ]}
          >
            <Text
              style={[
                styles.twistEyebrow,
                {
                  color:
                    todayTwist.id === 'classic' ? theme.activeBid : theme.surge,
                },
              ]}
            >
              TODAY’S TWIST · {todayTwist.emoji} {todayTwist.title.toUpperCase()}
            </Text>
            <Text style={[styles.twistDesc, { color: theme.text }]}>
              {todayTwist.description}
            </Text>
          </View>

          <View style={styles.metaPills}>
            <View style={[styles.metaPill, { backgroundColor: theme.bg, borderColor: theme.border }]}>
              <Text style={[styles.metaPillText, { color: theme.textMuted }]}>No Timer</Text>
            </View>
            <View style={[styles.metaPill, { backgroundColor: theme.bg, borderColor: theme.border }]}>
              <Text style={[styles.metaPillText, { color: theme.textMuted }]}>Free · Unranked</Text>
            </View>
          </View>

          <TactileButton
            label={
              completedToday
                ? 'Replay for Practice'
                : 'Play Today’s Duel'
            }
            icon="play"
            bgColor={theme.p1}
            lipColor={theme.isDark ? '#0284C7' : '#0369A1'}
            textColor={theme.p1Text}
            compact={layout.isCompact}
            onPress={handlePlayDaily}
          />
        </View>

        <View style={styles.boardSection}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="podium" size={14} color={theme.activeBid} />
            <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
              TODAY’S GLOBAL LEADERBOARD
            </Text>
          </View>

          {loading ? (
            <ActivityIndicator color={theme.p1} style={{ marginTop: 20 }} />
          ) : entries.length === 0 ? (
            <View
              style={[
                styles.emptyBox,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Ionicons name="trophy-outline" size={26} color={theme.textMuted} />
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                Be the first on today’s podium! Play Today’s Daily Duel above.
              </Text>
            </View>
          ) : (
            entries.map((row, idx) => {
              const isPodium = idx < 3;
              const medalColor = isPodium ? PODIUM_COLORS[idx] : theme.border;
              return (
                <View
                  key={row.id}
                  style={[
                    styles.leaderRow,
                    {
                      backgroundColor: theme.surface,
                      borderColor: isPodium ? medalColor : theme.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.rankMedallion,
                      {
                        backgroundColor: isPodium ? theme.surfaceElevated : theme.bg,
                        borderColor: medalColor,
                      },
                    ]}
                  >
                    {idx === 0 ? (
                      <Ionicons name="trophy" size={15} color={medalColor} />
                    ) : (
                      <Text
                        style={[
                          styles.rankNum,
                          { color: isPodium ? medalColor : theme.textMuted },
                        ]}
                      >
                        {idx + 1}
                      </Text>
                    )}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      numberOfLines={1}
                      style={[styles.leaderName, { color: theme.text }]}
                    >
                      {row.profiles?.username ?? 'Player'}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.leaderMeta, { color: theme.textMuted }]}
                    >
                      {row.won ? 'Victory' : 'Played'} · {row.tiles_owned}{' '}
                      {row.tiles_owned === 1 ? 'square' : 'squares'} ·{' '}
                      {row.rounds_played}{' '}
                      {row.rounds_played === 1 ? 'round' : 'rounds'}
                    </Text>
                  </View>
                  <View style={[styles.energyPill, { backgroundColor: theme.bg, borderColor: theme.border }]}>
                    <Text style={[styles.leaderEnergy, { color: theme.surge }]}>
                      {row.energy_left}⚡
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, paddingBottom: 28, gap: 16 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  header: { gap: 3, flex: 1, minWidth: 0 },
  streakBadge: {
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    alignItems: 'center',
    flexShrink: 0,
  },
  streakNum: { fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
  streakSub: { fontSize: 10, fontWeight: '700', fontVariant: ['tabular-nums'] },
  title: { fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  sub: { fontSize: 13, fontWeight: '700' },
  hero: {
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 18,
    gap: 12,
    overflow: 'hidden',
  },
  topGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  trophyBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateBadge: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  heroTitle: { fontSize: 20, fontWeight: '900' },
  heroSub: { fontSize: 13, lineHeight: 19 },
  twistBanner: {
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
  },
  twistEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  twistDesc: { fontSize: 12.5, fontWeight: '600', lineHeight: 17 },
  metaPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  metaPillText: { fontSize: 11, fontWeight: '700' },
  boardSection: { gap: 9 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  emptyBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1.2,
    padding: 11,
    gap: 11,
  },
  rankMedallion: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rankNum: { fontSize: 13, fontWeight: '900' },
  leaderName: { fontSize: 14, fontWeight: '800' },
  leaderMeta: { fontSize: 12, fontWeight: '500' },
  energyPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    flexShrink: 0,
  },
  leaderEnergy: { fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
});
