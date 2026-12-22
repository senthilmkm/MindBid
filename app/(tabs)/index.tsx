import { Ionicons } from '@expo/vector-icons';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  MiniBoardEmblem,
  RankCrest,
  TactileButton,
} from '../../src/components/GameVisuals';
import { useResponsiveLayout } from '../../src/components/useResponsiveLayout';
import {
  BotPersonality,
  getLocalDateKey,
  getOnlineQuotaStatus,
  getRankTier,
  LIVE_ONLINE_DISPLAY_THRESHOLD,
} from '../../src/engine';
import { useAppStore } from '../../src/store/useAppStore';
import { useMatchStore } from '../../src/store/useMatchStore';

export default function PlayTabScreen() {
  const router = useRouter();
  const authReady = useAppStore((s) => s.authReady);
  const tutorialCompleted = useAppStore((s) => s.tutorialCompleted);
  const profile = useAppStore((s) => s.profile);
  const isOnlineAuthenticated = useAppStore((s) => s.isOnlineAuthenticated);
  const activeOnlineMatches = useAppStore((s) => s.activeOnlineMatches);
  const matchHistory = useAppStore((s) => s.matchHistory);
  const currentWinStreak = useAppStore((s) => s.currentWinStreak);
  const liveOnlineCount = useAppStore((s) => s.liveOnlineCount);
  const soundEnabled = useAppStore((s) => s.soundEnabled);
  const toggleSound = useAppStore((s) => s.toggleSound);
  const refreshActiveMatches = useAppStore((s) => s.refreshActiveMatches);
  const refreshProfile = useAppStore((s) => s.refreshProfile);
  const refreshMatchHistory = useAppStore((s) => s.refreshMatchHistory);
  const theme = useAppStore((s) => s.getTheme());

  const startLocalMatch = useMatchStore((s) => s.startLocalMatch);
  const loadOnlineMatch = useMatchStore((s) => s.loadOnlineMatch);
  const [practiceShadow, setPracticeShadow] = useState(false);
  const [resuming, setResuming] = useState(false);
  const navLockRef = useRef(false);
  const mountedRef = useRef(true);
  const layout = useResponsiveLayout();

  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      navLockRef.current = false;
      void refreshActiveMatches();
      void refreshProfile();
      void refreshMatchHistory();
    }, [refreshActiveMatches, refreshProfile, refreshMatchHistory])
  );

  if (!authReady) {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={[styles.center, { backgroundColor: theme.bg }]}
      >
        <ActivityIndicator size="large" color={theme.p1} />
        <Text style={[styles.loadingText, { color: theme.textMuted }]}>
          Loading MindBid...
        </Text>
      </SafeAreaView>
    );
  }

  if (!tutorialCompleted) {
    return <Redirect href="/tutorial" />;
  }

  const tier = getRankTier(profile.elo);
  const quota = getOnlineQuotaStatus(profile);
  const todayGamesCount = matchHistory.filter(
    (m) => m.dateKey === getLocalDateKey()
  ).length;
  const activePlayableMatch = activeOnlineMatches.find((m) => m.status === 'active');

  const pushOnce = (
    href:
      | '/paywall'
      | '/paywall?reason=daily_limit'
      | '/matchmaking'
      | '/history?day=today'
      | '/match/local-practice'
  ) => {
    if (navLockRef.current) return;
    navLockRef.current = true;
    router.push(href);
  };

  const handlePlayOnline = () => {
    if (!quota.allowed) {
      pushOnce('/paywall?reason=daily_limit');
      return;
    }
    pushOnce('/matchmaking');
  };

  const handleStartPractice = (personality: BotPersonality) => {
    if (navLockRef.current) return;
    navLockRef.current = true;
    startLocalMatch({
      mode: 'practice',
      myName: profile.username,
      personality,
      isShadow: practiceShadow,
    });
    router.push('/match/local-practice');
  };

  const handleResumeTopMatch = async () => {
    if (!activePlayableMatch || resuming || navLockRef.current) return;
    navLockRef.current = true;
    setResuming(true);
    try {
      await loadOnlineMatch(activePlayableMatch.id, profile.id, profile.username);
      if (mountedRef.current) {
        router.push(`/match/${activePlayableMatch.id}`);
      }
    } catch (err) {
      navLockRef.current = false;
      await refreshActiveMatches();
      if (mountedRef.current) {
        Alert.alert(
          'Match Unavailable',
          err instanceof Error ? err.message : 'This match has already ended.'
        );
      }
    } finally {
      if (mountedRef.current) setResuming(false);
    }
  };

  const botOpponents: readonly {
    id: BotPersonality;
    icon: keyof typeof Ionicons.glyphMap;
    accent: string;
    label: string;
    desc: string;
  }[] = [
    { id: 'steady', icon: 'compass', accent: theme.surge, label: 'Steady', desc: 'Easy' },
    { id: 'bluffer', icon: 'flame', accent: theme.activeBid, label: 'Bluffer', desc: 'Tricky' },
    { id: 'shark', icon: 'skull', accent: theme.p2, label: 'Shark', desc: 'Hard' },
  ];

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
        keyboardShouldPersistTaps="handled"
      >
        {/* Game Studio Top Bar */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.brandRow}>
              <View
                style={[
                  styles.logoBadge,
                  { backgroundColor: theme.surfaceElevated, borderColor: theme.p1 },
                ]}
              >
                <Ionicons name="flash" size={16} color={theme.activeBid} />
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={[styles.brand, { fontSize: layout.brandSize, color: theme.text }]}
              >
                MindBid
              </Text>
            </View>
            <View style={styles.subRow}>
              <RankCrest tier={tier} size={20} bgColor={theme.surface} />
              <Text
                numberOfLines={1}
                style={[styles.subText, { color: theme.textMuted, flexShrink: 1 }]}
              >
                {tier.name} · {profile.elo} Rating
                {currentWinStreak >= 2 ? ` · 🔥 ${currentWinStreak} Streak` : ''}
                {!isOnlineAuthenticated ? ' · Offline' : ''}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            {!profile.is_lifetime && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="MindBid Lifetime Pass"
                hitSlop={6}
                onPress={() => pushOnce('/paywall')}
                style={({ pressed }) => [
                  styles.proPill,
                  layout.isCompact && styles.proPillCompact,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.activeBid,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Ionicons name="sparkles" size={13} color={theme.activeBid} />
                <Text
                  maxFontSizeMultiplier={1.15}
                  style={[styles.proText, { color: theme.activeBid }]}
                >
                  LIFETIME
                </Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle sound"
              hitSlop={6}
              onPress={() => void toggleSound()}
              style={({ pressed }) => [
                styles.iconBtn,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Ionicons
                name={soundEnabled ? 'volume-high' : 'volume-mute'}
                size={20}
                color={soundEnabled ? theme.p1 : theme.textMuted}
              />
            </Pressable>
          </View>
        </View>

        {/* Active Match Resume Pill (Only shown when an active game is in progress) */}
        {activePlayableMatch && (
          <Pressable
            accessibilityRole="button"
            onPress={() => void handleResumeTopMatch()}
            style={({ pressed }) => [
              styles.resumeBanner,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.surge,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <View style={[styles.liveIconWrap, { backgroundColor: 'rgba(45,212,191,0.16)' }]}>
              <Ionicons name="radio" size={18} color={theme.surge} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.resumeEyebrow, { color: theme.surge }]}>
                LIVE MATCH IN PROGRESS
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.resumeSub, { color: theme.text }]}
              >
                {activePlayableMatch.room_code
                  ? `Room ${activePlayableMatch.room_code}`
                  : 'Ranked Duel'}{' '}
                · Round {activePlayableMatch.current_round} / 25
                {activePlayableMatch.is_shadow ? ' · Shadow' : ''}
              </Text>
            </View>
            <Text style={[styles.resumeCta, { color: theme.surge }]}>
              {resuming ? 'Opening...' : 'Resume →'}
            </Text>
          </Pressable>
        )}

        {/* Signature Game Arena Hero Card with Animated Mini 5x5 Board + 3D Tactile CTA */}
        <View
          style={[
            styles.arenaHero,
            layout.isCompact && styles.arenaHeroCompact,
            { backgroundColor: theme.surface, borderColor: theme.p1 },
          ]}
        >
          <View style={[styles.arenaGlowBar, { backgroundColor: theme.p1 }]} />

          <View style={styles.arenaTopRow}>
            <View style={styles.arenaPillsLeft}>
              <View style={[styles.modePill, { backgroundColor: theme.bg, borderColor: theme.border }]}>
                <Ionicons name="flash" size={12} color={theme.activeBid} />
                <Text numberOfLines={1} style={[styles.modePillText, { color: theme.text }]}>
                  RANKED 1V1
                </Text>
              </View>
              {liveOnlineCount >= LIVE_ONLINE_DISPLAY_THRESHOLD && (
                <View
                  style={[
                    styles.livePill,
                    { backgroundColor: 'rgba(34,197,94,0.14)', borderColor: theme.success },
                  ]}
                >
                  <View style={[styles.liveDot, { backgroundColor: theme.success }]} />
                  <Text numberOfLines={1} style={[styles.livePillText, { color: theme.success }]}>
                    {liveOnlineCount} Online
                  </Text>
                </View>
              )}
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.quotaTag,
                { color: quota.isLifetime ? theme.activeBid : theme.p1 },
              ]}
            >
              {quota.isLifetime
                ? '★ UNLIMITED'
                : `${quota.remaining}/${quota.limit} FREE TODAY`}
            </Text>
          </View>

          <View style={styles.arenaBody}>
            <View style={styles.arenaCopy}>
              <Text
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={[
                  styles.arenaTitle,
                  layout.isCompact && styles.arenaTitleCompact,
                  { color: theme.text },
                ]}
              >
                Outbluff a Rival.{'\n'}Connect 4 to Win.
              </Text>
              <Text style={[styles.arenaSub, { color: theme.textMuted }]}>
                10s per turn · 5 hidden Mystery twists · Affects Rating
              </Text>
            </View>
            <MiniBoardEmblem theme={theme} size={layout.isCompact ? 76 : 88} />
          </View>

          <TactileButton
            label="Play Online Now"
            icon="play"
            bgColor={theme.p1}
            lipColor={theme.isDark ? '#0284C7' : '#0369A1'}
            textColor={theme.p1Text}
            compact={layout.isCompact}
            onPress={handlePlayOnline}
          />
        </View>

        {/* Compact Today's Games / Match History Link */}
        <Pressable
          accessibilityRole="button"
          onPress={() => pushOnce('/history?day=today')}
          style={({ pressed }) => [
            styles.historyRow,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <View style={styles.historyLeft}>
            <Ionicons name="calendar-outline" size={17} color={theme.p1} />
            <Text
              numberOfLines={1}
              style={[styles.historyText, { color: theme.text, flexShrink: 1 }]}
            >
              Today: {todayGamesCount} {todayGamesCount === 1 ? 'game' : 'games'} played
            </Text>
          </View>
          <View style={styles.historyRight}>
            <Text style={[styles.historyLink, { color: theme.p1 }]}>History</Text>
            <Ionicons name="chevron-forward" size={15} color={theme.p1} />
          </View>
        </Pressable>

        {/* Training Bots — Styled Opponent Selection Cards */}
        <View
          style={[
            styles.practiceBox,
            layout.isCompact && styles.practiceBoxCompact,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <View style={styles.practiceHeader}>
            <View style={styles.practiceTitleRow}>
              <Ionicons name="game-controller" size={17} color={theme.text} />
              <Text
                numberOfLines={1}
                style={[styles.sectionTitle, { color: theme.text, flexShrink: 1 }]}
              >
                Practice vs. AI
              </Text>
            </View>
            <Text
              numberOfLines={1}
              style={[styles.offlineTag, { color: theme.textMuted }]}
            >
              Offline · No Timer
            </Text>
          </View>

          {/* Classic vs Shadow (Hidden Energy) Toggle */}
          <View style={styles.practiceRuleRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setPracticeShadow(false)}
              style={({ pressed }) => [
                styles.rulePill,
                {
                  backgroundColor: !practiceShadow ? theme.surfaceElevated : theme.bg,
                  borderColor: !practiceShadow ? theme.p1 : theme.border,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <Ionicons
                name="eye-outline"
                size={14}
                color={!practiceShadow ? theme.p1 : theme.textMuted}
              />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.84}
                style={[
                  styles.rulePillText,
                  { color: !practiceShadow ? theme.p1 : theme.textMuted },
                ]}
              >
                Classic (Open ⚡)
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setPracticeShadow(true)}
              style={({ pressed }) => [
                styles.rulePill,
                {
                  backgroundColor: practiceShadow ? theme.surfaceElevated : theme.bg,
                  borderColor: practiceShadow ? theme.surge : theme.border,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <Ionicons
                name="eye-off-outline"
                size={14}
                color={practiceShadow ? theme.surge : theme.textMuted}
              />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.84}
                style={[
                  styles.rulePillText,
                  { color: practiceShadow ? theme.surge : theme.textMuted },
                ]}
              >
                Shadow (Hidden ⚡)
              </Text>
            </Pressable>
          </View>

          {practiceShadow && (
            <View
              style={[
                styles.shadowHintBar,
                { backgroundColor: theme.bg, borderColor: theme.surge },
              ]}
            >
              <Text style={[styles.shadowHintText, { color: theme.surge }]}>
                🕶️ Rival’s Energy shows only HIGH / MID / LOW · Exact bids unlock at Match Over.
              </Text>
            </View>
          )}

          <View style={styles.aiButtons}>
            {botOpponents.map((bot) => (
              <Pressable
                key={bot.id}
                accessibilityRole="button"
                onPress={() => handleStartPractice(bot.id)}
                style={({ pressed }) => [
                  styles.aiChip,
                  layout.isCompact && styles.aiChipCompact,
                  {
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                    borderBottomColor: bot.accent,
                    borderBottomWidth: pressed ? 2 : 3,
                    transform: [{ translateY: pressed ? 1 : 0 }],
                  },
                ]}
              >
                <View
                  style={[
                    styles.aiIconBadge,
                    { backgroundColor: theme.surfaceElevated, borderColor: bot.accent },
                  ]}
                >
                  <Ionicons name={bot.icon} size={18} color={bot.accent} />
                </View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={[styles.aiName, { color: theme.text }]}
                >
                  {bot.label}
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.aiDesc, { color: theme.textMuted }]}
                >
                  {bot.desc}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { fontSize: 14, fontWeight: '600' },
  scroll: { padding: 18, paddingBottom: 24, gap: 16 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  headerLeft: { flex: 1, minWidth: 0, gap: 4 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoBadge: {
    width: 30,
    height: 30,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: { fontSize: 30, fontWeight: '900', letterSpacing: -0.7 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  subText: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  proPill: {
    height: 42,
    paddingHorizontal: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  proPillCompact: {
    paddingHorizontal: 9,
  },
  proText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  liveIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumeEyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  resumeSub: { fontSize: 14, fontWeight: '800', marginTop: 2 },
  resumeCta: { fontSize: 14, fontWeight: '900', flexShrink: 0 },
  arenaHero: {
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 18,
    gap: 14,
    overflow: 'hidden',
  },
  arenaHeroCompact: {
    borderRadius: 18,
    padding: 14,
    gap: 11,
  },
  arenaGlowBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  arenaTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  arenaPillsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 1,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 99,
  },
  livePillText: {
    fontSize: 10,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 1,
  },
  modePillText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  quotaTag: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5, flexShrink: 0 },
  arenaBody: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  arenaCopy: { flex: 1, minWidth: 0, gap: 5 },
  arenaTitle: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4, lineHeight: 27 },
  arenaTitleCompact: { fontSize: 19, lineHeight: 24 },
  arenaSub: { fontSize: 12, fontWeight: '600' },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 14,
    gap: 8,
  },
  historyLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  historyRight: { flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 0 },
  historyText: { fontSize: 13, fontWeight: '700' },
  historyLink: { fontSize: 13, fontWeight: '800' },
  practiceBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 13,
  },
  practiceBoxCompact: {
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  practiceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  practiceTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1, minWidth: 0 },
  sectionTitle: { fontSize: 16, fontWeight: '900' },
  offlineTag: { fontSize: 12, fontWeight: '600', flexShrink: 0 },
  practiceRuleRow: { flexDirection: 'row', gap: 8 },
  rulePill: {
    flex: 1,
    minHeight: 40,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  rulePillText: { fontSize: 12, fontWeight: '800' },
  shadowHintBar: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  shadowHintText: { fontSize: 11.5, fontWeight: '700', lineHeight: 16 },
  aiButtons: { flexDirection: 'row', gap: 9 },
  aiChip: {
    flex: 1,
    minHeight: 92,
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  aiChipCompact: {
    minHeight: 82,
    padding: 8,
  },
  aiIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
  },
  aiName: { fontSize: 13, fontWeight: '900' },
  aiDesc: { fontSize: 11, fontWeight: '600', textAlign: 'center' },
});
