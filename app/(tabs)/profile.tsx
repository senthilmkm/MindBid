import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RankCrest } from '../../src/components/GameVisuals';
import { runAfterModalDismiss } from '../../src/components/safeNavigation';
import { useResponsiveLayout } from '../../src/components/useResponsiveLayout';
import {
  canUseTheme,
  FREE_DAILY_ONLINE_LIMIT,
  getRankProgress,
  LEGAL_URLS,
} from '../../src/engine';
import { useAppStore } from '../../src/store/useAppStore';
import { THEME_LIST, ThemeId } from '../../src/theme/themes';

export default function ProfileTabScreen() {
  const router = useRouter();
  const theme = useAppStore((s) => s.getTheme());
  const themeId = useAppStore((s) => s.themeId);
  const profile = useAppStore((s) => s.profile);
  const currentWinStreak = useAppStore((s) => s.currentWinStreak);
  const bestWinStreak = useAppStore((s) => s.bestWinStreak);
  const isOnlineAuthenticated = useAppStore((s) => s.isOnlineAuthenticated);
  const isAppleLinked = useAppStore((s) => s.isAppleLinked);
  const soundEnabled = useAppStore((s) => s.soundEnabled);
  const priceString = useAppStore((s) => s.lifetimePriceString);
  const setTheme = useAppStore((s) => s.setTheme);
  const toggleSound = useAppStore((s) => s.toggleSound);
  const updateUsername = useAppStore((s) => s.updateUsername);
  const resetTutorial = useAppStore((s) => s.resetTutorial);
  const restoreLifetime = useAppStore((s) => s.restoreLifetime);
  const connectAppleAccount = useAppStore((s) => s.connectAppleAccount);
  const deleteAccount = useAppStore((s) => s.deleteAccount);
  const refreshProfile = useAppStore((s) => s.refreshProfile);

  const [nameInput, setNameInput] = useState(profile.username);
  const [msg, setMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [themesExpanded, setThemesExpanded] = useState(false);
  const layout = useResponsiveLayout();
  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const navLockRef = useRef(false);
  const msgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelDeferredRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
      cancelDeferredRef.current?.();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      navLockRef.current = false;
      void refreshProfile();
    }, [refreshProfile])
  );

  const pushOnce = (href: '/paywall' | '/paywall?reason=theme' | '/history' | '/faq') => {
    if (navLockRef.current || busyRef.current) return;
    navLockRef.current = true;
    router.push(href);
  };

  // Keep input synced if profile loads from cloud or changes via Apple Sign-In
  useEffect(() => {
    setNameInput(profile.username);
  }, [profile.username]);

  const rankProgress = getRankProgress(profile.elo);
  const { tier } = rankProgress;
  const winRateLabel =
    profile.matches_played > 0
      ? `${Math.min(100, Math.max(0, Math.round((profile.wins / profile.matches_played) * 100)))}%`
      : '—';
  const nameUnchanged = nameInput.trim() === profile.username;

  const handleSaveName = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyAction('name');
    try {
      await updateUsername(nameInput);
      if (!mountedRef.current) return;
      setMsg({ text: 'Username saved!', isError: false });
      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
      msgTimerRef.current = setTimeout(() => {
        msgTimerRef.current = null;
        if (mountedRef.current) setMsg(null);
      }, 2000);
    } catch (err) {
      if (mountedRef.current) {
        setMsg({
          text: err instanceof Error ? err.message : 'Could not update username',
          isError: true,
        });
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusyAction(null);
    }
  };

  const handleSelectTheme = (id: ThemeId, isPremium: boolean) => {
    if (busyRef.current) return;
    if (!canUseTheme(isPremium, profile.is_lifetime)) {
      pushOnce('/paywall?reason=theme');
      return;
    }
    void setTheme(id);
  };

  const handleAppleSignIn = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyAction('apple');
    try {
      const res = await connectAppleAccount();
      if (!mountedRef.current) return;
      if (!res.cancelled) {
        cancelDeferredRef.current?.();
        cancelDeferredRef.current = runAfterModalDismiss(() => {
          if (mountedRef.current) {
            Alert.alert(res.linked ? 'Account Backed Up' : 'Sign in with Apple', res.message);
          }
        });
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusyAction(null);
    }
  };

  const handleRestore = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyAction('restore');
    try {
      const res = await restoreLifetime();
      if (!mountedRef.current) return;
      cancelDeferredRef.current?.();
      cancelDeferredRef.current = runAfterModalDismiss(() => {
        if (mountedRef.current) {
          Alert.alert(res.unlocked ? 'Restored! ⚡' : 'Restore Purchases', res.message);
        }
      });
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusyAction(null);
    }
  };

  const handleDeleteAccount = () => {
    if (busyRef.current) return;
    Alert.alert(
      'Delete Account Permanently?',
      'This will permanently remove your MindBid profile, rating, match history, and leaderboard entries. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Forever',
          style: 'destructive',
          onPress: () => {
            if (busyRef.current) return;
            busyRef.current = true;
            setBusyAction('delete');
            void (async () => {
              try {
                await deleteAccount();
                if (!mountedRef.current) return;
                cancelDeferredRef.current?.();
                cancelDeferredRef.current = runAfterModalDismiss(() => {
                  if (mountedRef.current) router.replace('/tutorial');
                });
              } catch (err) {
                if (!mountedRef.current) return;
                const errMsg = err instanceof Error ? err.message : 'Please try again.';
                cancelDeferredRef.current?.();
                cancelDeferredRef.current = runAfterModalDismiss(() => {
                  if (mountedRef.current) Alert.alert('Delete Failed', errMsg);
                });
              } finally {
                busyRef.current = false;
                if (mountedRef.current) setBusyAction(null);
              }
            })();
          },
        },
      ]
    );
  };

  const handleReplayTutorial = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyAction('tutorial');
    try {
      await resetTutorial();
      if (mountedRef.current) router.replace('/tutorial');
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusyAction(null);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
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
          <View style={styles.header}>
            <Text style={[styles.title, { fontSize: layout.titleSize, color: theme.text }]}>
              Profile
            </Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>
              {isAppleLinked
                ? '✓ Backed up with Apple ID'
                : isOnlineAuthenticated
                  ? 'Not backed up · Sign in with Apple below to save progress'
                  : 'Playing Offline'}
            </Text>
          </View>

          {/* Player Rank Crest & Next-Tier Progress Banner */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: tier.color },
            ]}
          >
            <View style={styles.rankHeader}>
              <RankCrest tier={tier} size={52} bgColor={theme.bg} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.tierName, { color: tier.color }]}>
                  {tier.name.toUpperCase()} TIER
                  {currentWinStreak >= 2
                    ? ` · 🔥 ${currentWinStreak} STREAK`
                    : bestWinStreak >= 2
                      ? ` · BEST STREAK ${bestWinStreak}`
                      : ''}
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={[styles.bigElo, { color: theme.text }]}
                >
                  {profile.elo} Rating
                </Text>
              </View>
            </View>

            {/* Next-Tier Progress Bar */}
            <View style={styles.progressBlock}>
              <View style={styles.progressLabels}>
                <Text style={[styles.progressMeta, { color: theme.textMuted }]}>
                  {rankProgress.nextTierName
                    ? `${rankProgress.pointsToNext} pts to ${rankProgress.nextTierName}`
                    : 'Highest Tier Reached'}
                </Text>
                <Text style={[styles.progressPct, { color: tier.color }]}>
                  {rankProgress.progressPct}%
                </Text>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: theme.bg, borderColor: theme.border }]}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${rankProgress.progressPct}%`, backgroundColor: tier.color },
                  ]}
                />
              </View>
            </View>

            <View style={styles.statsGrid}>
              <View style={[styles.statCell, { backgroundColor: theme.bg }]}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.statVal, { color: theme.text }]}
                >
                  {profile.wins}–{profile.losses}
                  {profile.draws > 0 ? `–${profile.draws}` : ''}
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.statLbl, { color: theme.textMuted }]}
                >
                  {profile.draws > 0 ? 'Ranked W–L–D' : 'Ranked W–L'}
                </Text>
              </View>
              <View style={[styles.statCell, { backgroundColor: theme.bg }]}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.statVal, { color: theme.text }]}
                >
                  {winRateLabel}
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.statLbl, { color: theme.textMuted }]}
                >
                  Win Rate
                </Text>
              </View>
              <View style={[styles.statCell, { backgroundColor: theme.bg }]}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.statVal, { color: theme.activeBid }]}
                >
                  {profile.best_bait_amount}⚡
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.statLbl, { color: theme.textMuted }]}
                >
                  Best 0⚡ Bait
                </Text>
              </View>
            </View>
          </View>

          {/* Lifetime Pass Status / Upgrade Card */}
          <Pressable
            accessibilityRole="button"
            onPress={() => pushOnce('/paywall')}
            style={({ pressed }) => [
              styles.passCard,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: profile.is_lifetime ? theme.success : theme.activeBid,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <View
              style={[
                styles.passIconWrap,
                {
                  backgroundColor: theme.bg,
                  borderColor: profile.is_lifetime ? theme.success : theme.activeBid,
                },
              ]}
            >
              <Ionicons
                name={profile.is_lifetime ? 'checkmark-done' : 'sparkles'}
                size={18}
                color={profile.is_lifetime ? theme.success : theme.activeBid}
              />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                style={[
                  styles.passTitle,
                  { color: profile.is_lifetime ? theme.success : theme.activeBid },
                ]}
              >
                {profile.is_lifetime
                  ? 'MindBid Lifetime Member'
                  : `Lifetime Pass — ${priceString}`}
              </Text>
              <Text style={[styles.passSub, { color: theme.textMuted }]}>
                {profile.is_lifetime
                  ? 'Unlimited Ranked 1v1 & all 6 board themes unlocked forever.'
                  : `Free: ${FREE_DAILY_ONLINE_LIMIT} Ranked games/day · Pay once for unlimited.`}
              </Text>
            </View>
            {!profile.is_lifetime && (
              <Text style={[styles.upgradeLink, { color: theme.activeBid, flexShrink: 0 }]}>
                Upgrade →
              </Text>
            )}
          </Pressable>

          {/* Display Name Editor */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Display Name
            </Text>
            <View style={styles.nameRow}>
              <TextInput
                value={nameInput}
                onChangeText={(t) => {
                  setNameInput(t);
                  if (msg) setMsg(null);
                }}
                maxLength={18}
                returnKeyType="done"
                onSubmitEditing={() => void handleSaveName()}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                disabled={busyAction !== null || nameUnchanged}
                onPress={() => void handleSaveName()}
                style={({ pressed }) => [
                  styles.saveBtn,
                  {
                    backgroundColor: theme.p1,
                    opacity: busyAction !== null || nameUnchanged ? 0.45 : pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text style={[styles.saveBtnText, { color: theme.p1Text }]}>
                  Save
                </Text>
              </Pressable>
            </View>
            {msg && (
              <Text
                style={[
                  styles.msg,
                  { color: msg.isError ? theme.danger : theme.success },
                ]}
              >
                {msg.text}
              </Text>
            )}
          </View>

          {/* Board Themes (Collapsed by Default for Cleaner Profile Scroll) */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => setThemesExpanded((v) => !v)}
              style={({ pressed }) => [
                styles.themeHeaderRow,
                { opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <View style={styles.themeHeaderLeft}>
                <Ionicons name="color-palette-outline" size={18} color={theme.p1} />
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Board Themes
                </Text>
              </View>
              <View style={styles.themeHeaderRight}>
                <View style={styles.swatchRow}>
                  <View style={[styles.swatchSmall, { backgroundColor: theme.p1 }]} />
                  <View style={[styles.swatchSmall, { backgroundColor: theme.p2 }]} />
                  <View style={[styles.swatchSmall, { backgroundColor: theme.activeBid }]} />
                </View>
                <Text
                  numberOfLines={1}
                  style={[styles.activeThemeLabel, { color: theme.textMuted }]}
                >
                  {theme.name}
                </Text>
                <Ionicons
                  name={themesExpanded ? 'chevron-up' : 'chevron-down'}
                  size={17}
                  color={theme.textMuted}
                />
              </View>
            </Pressable>

            {themesExpanded && (
              <View style={styles.themeGrid}>
                {THEME_LIST.map((t) => {
                  const active = t.id === themeId;
                  const locked = !canUseTheme(t.premium, profile.is_lifetime);
                  return (
                    <Pressable
                      key={t.id}
                      accessibilityRole="button"
                      onPress={() => handleSelectTheme(t.id as ThemeId, t.premium)}
                      style={({ pressed }) => [
                        styles.themeChip,
                        {
                          backgroundColor: t.bg,
                          borderColor: active ? theme.p1 : t.border,
                          borderWidth: active ? 2.5 : 1,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <View style={styles.themeTopRow}>
                        <View style={styles.swatchRow}>
                          <View style={[styles.swatch, { backgroundColor: t.p1 }]} />
                          <View style={[styles.swatch, { backgroundColor: t.p2 }]} />
                          <View style={[styles.swatch, { backgroundColor: t.activeBid }]} />
                        </View>
                        <View style={styles.themeBadgeRow}>
                          {locked && (
                            <Ionicons name="lock-closed" size={10} color={t.activeBid} />
                          )}
                          <Text
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.8}
                            maxFontSizeMultiplier={1.15}
                            style={{
                              fontSize: 9,
                              fontWeight: '900',
                              color: locked ? t.activeBid : t.textMuted,
                            }}
                          >
                            {locked ? 'LIFETIME' : active ? 'ACTIVE' : t.premium ? 'OWNED' : 'FREE'}
                          </Text>
                        </View>
                      </View>
                      <Text numberOfLines={1} style={[styles.themeName, { color: t.text }]}>
                        {t.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {/* Account & App Store Required Controls */}
          {!isAppleLinked && (
            <Pressable
              accessibilityRole="button"
              disabled={busyAction !== null}
              onPress={() => void handleAppleSignIn()}
              style={({ pressed }) => [
                styles.appleBtn,
                { opacity: busyAction !== null ? 0.6 : pressed ? 0.84 : 1 },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                style={styles.appleBtnText}
              >
                 Sign in with Apple (Back Up Progress)
              </Text>
            </Pressable>
          )}

          <Pressable
            accessibilityRole="button"
            onPress={() => pushOnce('/history')}
            style={({ pressed }) => [
              styles.actionRow,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <View style={styles.actionLeft}>
              <Ionicons name="calendar-outline" size={18} color={theme.p1} />
              <Text style={[styles.actionText, { color: theme.text }]}>
                Match History
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => void toggleSound()}
            style={({ pressed }) => [
              styles.actionRow,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <View style={styles.actionLeft}>
              <Ionicons
                name={soundEnabled ? 'volume-high' : 'volume-mute'}
                size={18}
                color={soundEnabled ? theme.p1 : theme.textMuted}
              />
              <Text style={[styles.actionText, { color: theme.text }]}>
                Sound Effects
              </Text>
            </View>
            <Text style={[styles.actionVal, { color: soundEnabled ? theme.p1 : theme.textMuted }]}>
              {soundEnabled ? 'ON' : 'OFF'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={busyAction !== null}
            onPress={() => void handleRestore()}
            style={({ pressed }) => [
              styles.actionRow,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <View style={styles.actionLeft}>
              <Ionicons name="refresh-circle-outline" size={19} color={theme.textMuted} />
              <Text style={[styles.actionText, { color: theme.text }]}>
                Restore Purchases
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => pushOnce('/faq')}
            style={({ pressed }) => [
              styles.actionRow,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <View style={styles.actionLeft}>
              <Ionicons name="help-circle-outline" size={19} color={theme.p1} />
              <Text style={[styles.actionText, { color: theme.text }]}>
                How to Play & FAQ
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={busyAction !== null}
            onPress={() => void handleReplayTutorial()}
            style={({ pressed }) => [
              styles.actionRow,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <View style={styles.actionLeft}>
              <Ionicons name="school-outline" size={18} color={theme.textMuted} />
              <Text style={[styles.actionText, { color: theme.text }]}>
                Replay 30-Second Tutorial
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
          </Pressable>

          <View style={styles.legalLinksRow}>
            <Pressable
              accessibilityRole="link"
              hitSlop={8}
              onPress={() => void Linking.openURL(LEGAL_URLS.privacy).catch(() => {})}
              style={({ pressed }) => [styles.legalLinkBtn, { opacity: pressed ? 0.65 : 1 }]}
            >
              <Text style={[styles.legalLinkText, { color: theme.textMuted }]}>
                Privacy Policy
              </Text>
            </Pressable>
            <Text style={[styles.legalDot, { color: theme.textMuted }]}>·</Text>
            <Pressable
              accessibilityRole="link"
              hitSlop={8}
              onPress={() => void Linking.openURL(LEGAL_URLS.terms).catch(() => {})}
              style={({ pressed }) => [styles.legalLinkBtn, { opacity: pressed ? 0.65 : 1 }]}
            >
              <Text style={[styles.legalLinkText, { color: theme.textMuted }]}>
                Terms of Use
              </Text>
            </Pressable>
            <Text style={[styles.legalDot, { color: theme.textMuted }]}>·</Text>
            <Pressable
              accessibilityRole="link"
              hitSlop={8}
              onPress={() => void Linking.openURL(LEGAL_URLS.support).catch(() => {})}
              style={({ pressed }) => [styles.legalLinkBtn, { opacity: pressed ? 0.65 : 1 }]}
            >
              <Text style={[styles.legalLinkText, { color: theme.textMuted }]}>
                Support
              </Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={busyAction !== null}
            onPress={handleDeleteAccount}
            style={({ pressed }) => [
              styles.dangerRow,
              {
                borderColor: theme.danger,
                opacity: busyAction !== null ? 0.5 : pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons name="trash-outline" size={16} color={theme.danger} />
            <Text style={[styles.dangerText, { color: theme.danger }]}>
              Delete Account Permanently
            </Text>
          </Pressable>

          <Text style={[styles.versionFooter, { color: theme.textMuted }]}>
            MindBid v{Constants.expoConfig?.version ?? '1.1.0'}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, gap: 14, paddingBottom: 36 },
  header: { gap: 2 },
  title: { fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  sub: { fontSize: 13, fontWeight: '600' },
  passCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 14,
    gap: 11,
  },
  passIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  passTitle: { fontSize: 15, fontWeight: '900', marginBottom: 2 },
  passSub: { fontSize: 12, fontWeight: '500', lineHeight: 16 },
  upgradeLink: { fontSize: 13, fontWeight: '900' },
  card: { borderRadius: 18, borderWidth: 1.2, padding: 16, gap: 12 },
  rankHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tierName: { fontSize: 11, fontWeight: '900', letterSpacing: 0.9 },
  bigElo: { fontSize: 26, fontWeight: '900', fontVariant: ['tabular-nums'] },
  progressBlock: { gap: 5 },
  progressLabels: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressMeta: { fontSize: 11, fontWeight: '700' },
  progressPct: { fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  statsGrid: { flexDirection: 'row', gap: 8 },
  statCell: { flex: 1, borderRadius: 12, padding: 11, alignItems: 'center', gap: 2 },
  statVal: { fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLbl: { fontSize: 11, fontWeight: '600' },
  sectionTitle: { fontSize: 14, fontWeight: '800' },
  nameRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '700',
  },
  saveBtn: {
    minHeight: 46,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { fontSize: 14, fontWeight: '900' },
  msg: { fontSize: 12, fontWeight: '700' },
  themeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
    gap: 8,
  },
  themeHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  themeHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 0,
  },
  swatchSmall: { width: 10, height: 10, borderRadius: 99 },
  activeThemeLabel: { fontSize: 12, fontWeight: '700', maxWidth: 96 },
  themeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  themeChip: {
    width: '48.5%',
    minHeight: 68,
    borderRadius: 12,
    padding: 12,
    justifyContent: 'center',
    gap: 8,
  },
  themeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  themeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 1,
  },
  swatchRow: { flexDirection: 'row', gap: 5, flexShrink: 0 },
  swatch: { width: 14, height: 14, borderRadius: 99 },
  themeName: { fontSize: 13, fontWeight: '800' },
  appleBtn: {
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  appleBtnText: { fontSize: 15, fontWeight: '800', color: '#000000' },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    gap: 10,
  },
  actionLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  actionText: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  actionVal: { fontSize: 13, fontWeight: '900', flexShrink: 0 },
  dangerRow: {
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: 'rgba(239,68,68,0.08)',
  },
  dangerText: { fontSize: 14, fontWeight: '800' },
  versionFooter: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    opacity: 0.6,
    marginTop: 4,
  },
  legalLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  legalLinkBtn: {
    minHeight: 44,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legalLinkText: {
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  legalDot: { fontSize: 12, fontWeight: '800', opacity: 0.6 },
});
