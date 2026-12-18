import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TactileButton } from '../../src/components/GameVisuals';
import { useResponsiveLayout } from '../../src/components/useResponsiveLayout';
import { decodeBoardChallenge, PERSONALITY_DISPLAY_NAME } from '../../src/engine';
import { createFriendRoom, joinFriendRoom } from '../../src/services/supabase';
import { useAppStore } from '../../src/store/useAppStore';
import { useMatchStore } from '../../src/store/useMatchStore';

export default function FriendsTabScreen() {
  const router = useRouter();
  const theme = useAppStore((s) => s.getTheme());
  const profile = useAppStore((s) => s.profile);
  const isOnlineAuthenticated = useAppStore((s) => s.isOnlineAuthenticated);
  const activeOnlineMatches = useAppStore((s) => s.activeOnlineMatches);
  const refreshActiveMatches = useAppStore((s) => s.refreshActiveMatches);
  const loadOnlineMatch = useMatchStore((s) => s.loadOnlineMatch);
  const startLocalMatch = useMatchStore((s) => s.startLocalMatch);

  const [mode, setMode] = useState<'friend_async' | 'friend_live'>('friend_async');
  const [isShadow, setIsShadow] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [dareExpanded, setDareExpanded] = useState(false);
  const [dareInput, setDareInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [resumingId, setResumingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const codeInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const layout = useResponsiveLayout();

  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      busyRef.current = false;
      void refreshActiveMatches();
    }, [refreshActiveMatches])
  );

  const handleCreate = async () => {
    if (busyRef.current) return;
    if (!isOnlineAuthenticated) {
      setError('You need an internet connection to play with friends online.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const match = await createFriendRoom(mode, isShadow);
      await loadOnlineMatch(match.id, profile.id, profile.username);
      if (mountedRef.current) router.push(`/match/${match.id}`);
    } catch (err) {
      busyRef.current = false;
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Failed to create room');
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleLaunchBoardDare = () => {
    if (busyRef.current) return;
    Keyboard.dismiss();
    const challenge = decodeBoardChallenge(dareInput);
    if (!challenge) {
      setError('Paste a valid Board Dare code (starts with MB-) or your friend’s full dare text.');
      return;
    }
    setError(null);
    setDareInput('');
    startLocalMatch({
      mode: 'practice',
      myName: profile.username,
      opponentName: PERSONALITY_DISPLAY_NAME[challenge.personality],
      opponentElo: profile.elo,
      personality: challenge.personality,
      seed: challenge.seed,
      challenge,
      isShadow: Boolean(challenge.isShadow),
    });
    router.push(`/match/challenge-${challenge.seed}`);
  };

  const handleJoin = async () => {
    if (busyRef.current) return;
    Keyboard.dismiss();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length !== 4) {
      setError('Enter all 4 letters of your friend’s room code first.');
      codeInputRef.current?.focus();
      return;
    }
    if (!isOnlineAuthenticated) {
      setError('Online connection unavailable.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const match = await joinFriendRoom(cleaned);
      await loadOnlineMatch(match.id, profile.id, profile.username);
      if (mountedRef.current) {
        setJoinCode('');
        router.push(`/match/${match.id}`);
      }
    } catch (err) {
      busyRef.current = false;
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Room not found or already full');
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleResume = async (matchId: string) => {
    if (busyRef.current || resumingId) return;
    busyRef.current = true;
    setResumingId(matchId);
    setError(null);
    try {
      await loadOnlineMatch(matchId, profile.id, profile.username);
      if (mountedRef.current) router.push(`/match/${matchId}`);
    } catch (err) {
      busyRef.current = false;
      await refreshActiveMatches();
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Could not resume this match.');
      }
    } finally {
      if (mountedRef.current) setResumingId(null);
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
            styles.container,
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
              Friends
            </Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>
              Duel privately using a 4-letter room code
            </Text>
          </View>

          {error && (
            <View
              style={[
                styles.errBox,
                { borderColor: theme.danger, backgroundColor: 'rgba(239,68,68,0.12)' },
              ]}
            >
              <Ionicons name="alert-circle" size={16} color={theme.danger} />
              <Text style={[styles.errText, { color: theme.danger, flex: 1 }]}>{error}</Text>
            </View>
          )}

          {/* Active Friend / Online Matches */}
          {activeOnlineMatches.length > 0 && (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
                ACTIVE MATCHES ({activeOnlineMatches.length})
              </Text>
              {activeOnlineMatches.map((m) => (
                <Pressable
                  key={m.id}
                  accessibilityRole="button"
                  onPress={() => void handleResume(m.id)}
                  style={({ pressed }) => [
                    styles.activeMatchCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.surge,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.matchIconBadge,
                      { backgroundColor: theme.surfaceElevated, borderColor: theme.surge },
                    ]}
                  >
                    <Ionicons
                      name={m.status === 'waiting' ? 'hourglass' : 'radio'}
                      size={16}
                      color={theme.surge}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      numberOfLines={1}
                      style={[styles.activeMatchTitle, { color: theme.text }]}
                    >
                      {m.room_code ? `Room ${m.room_code}` : 'Ranked Match'}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.cardSub, { color: theme.textMuted }]}
                    >
                      {m.status === 'waiting'
                        ? `Waiting for friend to join...${m.is_shadow ? ' · Shadow' : ''}`
                        : `Round ${m.current_round} / 25 · ${m.mode === 'friend_async' ? 'No Timer' : 'Blitz (10s)'}${m.is_shadow ? ' · Shadow' : ''}`}
                    </Text>
                  </View>
                  <Text style={[styles.resumeText, { color: theme.surge, flexShrink: 0 }]}>
                    {resumingId === m.id ? 'Opening...' : 'Resume →'}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          {/* Create Private Room */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.cardHeaderRow}>
              <View
                style={[
                  styles.cardIconWrap,
                  { backgroundColor: theme.surfaceElevated, borderColor: theme.p1 },
                ]}
              >
                <Ionicons name="add-circle" size={19} color={theme.p1} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  Create Private Room
                </Text>
                <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                  Unranked · Free forever · Share a 4-letter room code.
                </Text>
              </View>
            </View>

            <View style={styles.modeToggle}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setMode('friend_async')}
                style={({ pressed }) => [
                  styles.modeBtn,
                  {
                    backgroundColor:
                      mode === 'friend_async' ? theme.surfaceElevated : theme.bg,
                    borderColor: mode === 'friend_async' ? theme.p1 : theme.border,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Ionicons
                  name="time"
                  size={14}
                  color={mode === 'friend_async' ? theme.p1 : theme.textMuted}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                  style={[
                    styles.modeBtnText,
                    { color: mode === 'friend_async' ? theme.p1 : theme.textMuted },
                  ]}
                >
                  No Timer
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setMode('friend_live')}
                style={({ pressed }) => [
                  styles.modeBtn,
                  {
                    backgroundColor:
                      mode === 'friend_live' ? theme.surfaceElevated : theme.bg,
                    borderColor: mode === 'friend_live' ? theme.p1 : theme.border,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Ionicons
                  name="flash"
                  size={14}
                  color={mode === 'friend_live' ? theme.p1 : theme.textMuted}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                  style={[
                    styles.modeBtnText,
                    { color: mode === 'friend_live' ? theme.p1 : theme.textMuted },
                  ]}
                >
                  Blitz (10s)
                </Text>
              </Pressable>
            </View>

            {/* Classic vs Shadow Mode Toggle */}
            <View style={styles.modeToggle}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsShadow(false)}
                style={({ pressed }) => [
                  styles.modeBtn,
                  {
                    backgroundColor: !isShadow ? theme.surfaceElevated : theme.bg,
                    borderColor: !isShadow ? theme.p1 : theme.border,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Ionicons
                  name="eye-outline"
                  size={14}
                  color={!isShadow ? theme.p1 : theme.textMuted}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                  style={[
                    styles.modeBtnText,
                    { color: !isShadow ? theme.p1 : theme.textMuted },
                  ]}
                >
                  Classic (Open ⚡)
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsShadow(true)}
                style={({ pressed }) => [
                  styles.modeBtn,
                  {
                    backgroundColor: isShadow ? theme.surfaceElevated : theme.bg,
                    borderColor: isShadow ? theme.surge : theme.border,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Ionicons
                  name="eye-off-outline"
                  size={14}
                  color={isShadow ? theme.surge : theme.textMuted}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                  style={[
                    styles.modeBtnText,
                    { color: isShadow ? theme.surge : theme.textMuted },
                  ]}
                >
                  Shadow (Hidden ⚡)
                </Text>
              </Pressable>
            </View>

            <View
              style={[
                styles.shadowNoteBox,
                {
                  backgroundColor: theme.bg,
                  borderColor: isShadow ? theme.surge : theme.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.shadowNoteText,
                  { color: isShadow ? theme.surge : theme.textMuted },
                ]}
              >
                {isShadow
                  ? mode === 'friend_async'
                    ? '🕶️ No clock (live or async) · Rival Energy shows HIGH / MID / LOW · Exact bids unlock at Match Over.'
                    : '🕶️ 10s shot clock per round · Rival Energy shows HIGH / MID / LOW · Exact bids unlock at Match Over.'
                  : mode === 'friend_async'
                    ? 'Play live at your own pace (or leave & resume anytime) · Both Energy stacks visible.'
                    : '10s shot clock per round (auto-passes 0⚡ on timeout) · Both Energy stacks visible.'}
              </Text>
            </View>

            {busy ? (
              <View style={[styles.busyBtn, { backgroundColor: theme.p1 }]}>
                <ActivityIndicator color={theme.p1Text} />
              </View>
            ) : (
              <TactileButton
                label={isShadow ? 'Create Shadow Room' : 'Create Invite Room'}
                icon={isShadow ? 'eye-off' : 'paper-plane'}
                bgColor={theme.p1}
                lipColor={theme.isDark ? '#0284C7' : '#0369A1'}
                textColor={theme.p1Text}
                compact={layout.isCompact}
                onPress={() => void handleCreate()}
              />
            )}
          </View>

          {/* Join Friend's Code */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.cardHeaderRow}>
              <View
                style={[
                  styles.cardIconWrap,
                  { backgroundColor: theme.surfaceElevated, borderColor: theme.activeBid },
                ]}
              >
                <Ionicons name="key" size={18} color={theme.activeBid} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  Join Friend’s Room
                </Text>
                <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                  Ask your friend to create a room and share their 4-letter code.
                </Text>
              </View>
            </View>

            <TextInput
              ref={codeInputRef}
              value={joinCode}
              onChangeText={(t) => {
                const cleaned = t.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4);
                setError(null);
                setJoinCode(cleaned);
                if (cleaned.length === 4) {
                  Keyboard.dismiss();
                }
              }}
              placeholder="Type 4-letter code here"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="go"
              onSubmitEditing={() => void handleJoin()}
              maxLength={4}
              maxFontSizeMultiplier={1.2}
              style={[
                styles.codeInput,
                joinCode.length > 0 ? styles.codeInputFilled : styles.codeInputEmpty,
                {
                  backgroundColor: theme.bg,
                  borderColor: joinCode.length > 0 ? theme.p1 : theme.border,
                  color: theme.text,
                },
              ]}
            />
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleJoin()}
              style={({ pressed }) => [
                styles.secondaryBtn,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.p1,
                  opacity: busy ? 0.55 : pressed ? 0.78 : 1,
                },
              ]}
            >
              <Ionicons name="enter-outline" size={17} color={theme.p1} />
              <Text style={[styles.secondaryText, { color: theme.p1 }]}>
                Join Match
              </Text>
            </Pressable>
          </View>

          {/* Board Dare Code (Collapsed by Default so 4-Letter Room Codes Stay 100% Clear) */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setError(null);
                setDareExpanded((v) => !v);
              }}
              style={({ pressed }) => [
                styles.dareToggleRow,
                { opacity: pressed ? 0.75 : 1 },
              ]}
            >
              <View style={styles.cardHeaderRow}>
                <View
                  style={[
                    styles.cardIconWrap,
                    { backgroundColor: theme.surfaceElevated, borderColor: theme.activeBid },
                  ]}
                >
                  <Ionicons name="flame" size={18} color={theme.activeBid} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>
                    Accept a Board Dare
                  </Text>
                  <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                    Paste a friend’s MB- dare code to beat their exact 5×5 board.
                  </Text>
                </View>
                <Ionicons
                  name={dareExpanded ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={theme.textMuted}
                />
              </View>
            </Pressable>

            {dareExpanded && (
              <>
                <TextInput
                  value={dareInput}
                  onChangeText={(t) => {
                    setError(null);
                    setDareInput(t);
                  }}
                  placeholder="Paste MB-... code or dare message"
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={handleLaunchBoardDare}
                  style={[
                    styles.dareInput,
                    {
                      backgroundColor: theme.bg,
                      borderColor: dareInput.trim().length > 0 ? theme.activeBid : theme.border,
                      color: theme.text,
                    },
                  ]}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={handleLaunchBoardDare}
                  style={({ pressed }) => [
                    styles.secondaryBtn,
                    {
                      backgroundColor: 'rgba(245,158,11,0.14)',
                      borderColor: theme.activeBid,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <Ionicons name="flame" size={17} color={theme.activeBid} />
                  <Text style={[styles.secondaryText, { color: theme.activeBid }]}>
                    Play Friend’s Board Dare
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flexGrow: 1, padding: 18, paddingBottom: 32, gap: 16 },
  header: { gap: 2 },
  title: { fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  sub: { fontSize: 13, fontWeight: '600' },
  errBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  errText: { fontSize: 13, fontWeight: '600' },
  section: { gap: 8 },
  sectionTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  activeMatchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 12,
    gap: 10,
  },
  matchIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  activeMatchTitle: { fontSize: 15, fontWeight: '800' },
  resumeText: { fontSize: 13, fontWeight: '900' },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 12 },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  cardIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardTitle: { fontSize: 16, fontWeight: '900' },
  cardSub: { fontSize: 12, fontWeight: '500', marginTop: 1 },
  modeToggle: { flexDirection: 'row', gap: 8 },
  modeBtn: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  modeBtnText: { fontSize: 12, fontWeight: '800' },
  shadowNoteBox: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  shadowNoteText: { fontSize: 11.5, fontWeight: '700', lineHeight: 16 },
  busyBtn: {
    minHeight: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeInput: {
    minHeight: 58,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingVertical: 12,
    paddingHorizontal: 14,
    textAlign: 'center',
  },
  codeInputEmpty: {
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  codeInputFilled: {
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 8,
  },
  secondaryBtn: {
    minHeight: 50,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  secondaryText: { fontSize: 14, fontWeight: '900' },
  dareToggleRow: { minHeight: 44, justifyContent: 'center' },
  dareInput: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '700',
  },
});
