import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TactileButton } from '../../src/components/GameVisuals';
import { useResponsiveLayout } from '../../src/components/useResponsiveLayout';
import { decodeBoardChallenge, PERSONALITY_DISPLAY_NAME } from '../../src/engine';
import {
  createFriendRoom,
  joinFriendRoom,
  leaveFriendMatch,
  MatchRow,
} from '../../src/services/supabase';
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

  const [isShadow, setIsShadow] = useState(false);
  const [blitzClock, setBlitzClock] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [resumingId, setResumingId] = useState<string | null>(null);
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const codeInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const layout = useResponsiveLayout();

  const roomMode: 'friend_async' | 'friend_live' = blitzClock
    ? 'friend_live'
    : 'friend_async';
  const detectedDare = decodeBoardChallenge(joinInput);
  const trimmedInput = joinInput.trim();
  const isRoomCodeStyle =
    trimmedInput.length > 0 &&
    trimmedInput.length <= 4 &&
    /^[A-Za-z0-9]+$/.test(trimmedInput) &&
    !detectedDare;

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
      const match = await createFriendRoom(roomMode, isShadow);
      await loadOnlineMatch(match.id, profile.id, profile.username);
      if (mountedRef.current) router.push(`/match/${match.id}`);
    } catch (err) {
      busyRef.current = false;
      void refreshActiveMatches();
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Failed to create room');
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleJoinOrDare = async () => {
    if (busyRef.current) return;
    Keyboard.dismiss();

    // Smart detection: pasted MB-... Board Dare code or full dare message
    const challenge = decodeBoardChallenge(joinInput);
    if (challenge) {
      setError(null);
      setJoinInput('');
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
      return;
    }

    // Standard 4-letter Private Friend Room code
    const cleaned = joinInput.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (cleaned.length !== 4) {
      setError('Enter a 4-letter room code (e.g. K7MP), or paste a friend’s dare link.');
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
        setJoinInput('');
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
    if (busyRef.current || resumingId || leavingId) return;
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

  const executeLeaveFriendRoom = async (matchId: string) => {
    if (busyRef.current || leavingId || resumingId) return;
    busyRef.current = true;
    setLeavingId(matchId);
    setError(null);
    try {
      await leaveFriendMatch(matchId);
      await refreshActiveMatches();
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Could not leave this room.');
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setLeavingId(null);
    }
  };

  const handleConfirmLeave = (m: MatchRow) => {
    if (busyRef.current || leavingId || resumingId) return;
    const isWaiting = m.status === 'waiting';
    const label = m.room_code ? `Room ${m.room_code}` : 'this friend room';
    const title = isWaiting ? `Cancel ${label}?` : `Leave ${label}?`;
    const body = isWaiting
      ? 'This invite code will expire immediately.'
      : 'Your friend will win this match by forfeit.';

    if (Platform.OS === 'web') {
      const ok =
        typeof globalThis !== 'undefined' && 'confirm' in globalThis
          ? (globalThis as unknown as { confirm: (msg: string) => boolean }).confirm(
              `${title} ${body}`
            )
          : true;
      if (ok) void executeLeaveFriendRoom(m.id);
      return;
    }

    Alert.alert(title, body, [
      { text: isWaiting ? 'Keep Waiting' : 'Stay', style: 'cancel' },
      {
        text: isWaiting ? 'Cancel Room' : 'Leave Match',
        style: 'destructive',
        onPress: () => void executeLeaveFriendRoom(m.id),
      },
    ]);
  };

  const createBtnLabel = isShadow
    ? blitzClock
      ? 'Create Shadow Room (10s)'
      : 'Create Shadow Room'
    : blitzClock
      ? 'Create Timed Room (10s)'
      : 'Create Private Room';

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
              Play a friend free — live or at your own pace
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
              {activeOnlineMatches.map((m) => {
                const isFriend = m.mode === 'friend_live' || m.mode === 'friend_async';
                return (
                  <View
                    key={m.id}
                    style={[
                      styles.activeMatchCard,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.surge,
                        opacity: leavingId === m.id ? 0.55 : 1,
                      },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void handleResume(m.id)}
                      style={({ pressed }) => [
                        styles.activeMatchBody,
                        { opacity: pressed ? 0.75 : 1 },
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
                            : `Round ${m.current_round} / 25 · ${m.mode === 'friend_async' ? 'No Timer' : '10s Timer'}${m.is_shadow ? ' · Shadow' : ''}`}
                        </Text>
                      </View>
                      <Text style={[styles.resumeText, { color: theme.surge, flexShrink: 0 }]}>
                        {resumingId === m.id ? 'Opening...' : 'Resume →'}
                      </Text>
                    </Pressable>

                    {isFriend && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          m.status === 'waiting' ? 'Cancel room' : 'Leave match'
                        }
                        hitSlop={6}
                        disabled={leavingId !== null || resumingId !== null}
                        onPress={() => handleConfirmLeave(m)}
                        style={({ pressed }) => [
                          styles.leaveRoomBtn,
                          {
                            backgroundColor: theme.bg,
                            borderColor: theme.border,
                            opacity: pressed ? 0.65 : 1,
                          },
                        ]}
                      >
                        <Ionicons name="close" size={16} color={theme.textMuted} />
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {/* Card 1: Create Private Room (2 clean switches + 1 primary CTA) */}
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
                  Get a 4-letter code to share with your friend.
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.optionsBox,
                { backgroundColor: theme.bg, borderColor: theme.border },
              ]}
            >
              <View style={styles.optionRow}>
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: isShadow }}
                  onPress={() => setIsShadow((v) => !v)}
                  style={({ pressed }) => [
                    styles.optionTouch,
                    { opacity: pressed ? 0.78 : 1 },
                  ]}
                >
                  <Ionicons
                    name="eye-off-outline"
                    size={18}
                    color={isShadow ? theme.surge : theme.textMuted}
                    style={{ flexShrink: 0 }}
                  />
                  <View style={styles.optionCopy}>
                    <Text
                      style={[
                        styles.optionTitle,
                        { color: isShadow ? theme.surge : theme.text },
                      ]}
                    >
                      Shadow Mode
                    </Text>
                    <Text style={[styles.optionSub, { color: theme.textMuted }]}>
                      Hide rival’s exact Energy &amp; bids until end
                    </Text>
                  </View>
                </Pressable>
                <Switch
                  value={isShadow}
                  onValueChange={setIsShadow}
                  trackColor={{ false: theme.border, true: theme.surge }}
                  thumbColor="#FFFFFF"
                  ios_backgroundColor={theme.border}
                />
              </View>

              <View style={[styles.optionDivider, { backgroundColor: theme.border }]} />

              <View style={styles.optionRow}>
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: blitzClock }}
                  onPress={() => setBlitzClock((v) => !v)}
                  style={({ pressed }) => [
                    styles.optionTouch,
                    { opacity: pressed ? 0.78 : 1 },
                  ]}
                >
                  <Ionicons
                    name="flash-outline"
                    size={18}
                    color={blitzClock ? theme.activeBid : theme.textMuted}
                    style={{ flexShrink: 0 }}
                  />
                  <View style={styles.optionCopy}>
                    <Text
                      style={[
                        styles.optionTitle,
                        { color: blitzClock ? theme.activeBid : theme.text },
                      ]}
                    >
                      10s Turn Timer
                    </Text>
                    <Text style={[styles.optionSub, { color: theme.textMuted }]}>
                      Off = No Timer (take your time)
                    </Text>
                  </View>
                </Pressable>
                <Switch
                  value={blitzClock}
                  onValueChange={setBlitzClock}
                  trackColor={{ false: theme.border, true: theme.activeBid }}
                  thumbColor="#FFFFFF"
                  ios_backgroundColor={theme.border}
                />
              </View>
            </View>

            {busy ? (
              <View style={[styles.busyBtn, { backgroundColor: theme.p1 }]}>
                <ActivityIndicator color={theme.p1Text} />
              </View>
            ) : (
              <TactileButton
                label={createBtnLabel}
                icon={isShadow ? 'eye-off' : 'paper-plane'}
                bgColor={theme.p1}
                lipColor={theme.isDark ? '#0284C7' : '#0369A1'}
                textColor={theme.p1Text}
                compact={layout.isCompact}
                onPress={() => void handleCreate()}
              />
            )}
          </View>

          {/* Card 2: Smart Join (4-letter room code OR pasted MB- Board Dare) */}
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
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: detectedDare ? theme.activeBid : theme.p1,
                  },
                ]}
              >
                <Ionicons
                  name={detectedDare ? 'flame' : 'key'}
                  size={18}
                  color={detectedDare ? theme.activeBid : theme.p1}
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  Join a Friend
                </Text>
                <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                  Enter a 4-letter room code, or paste a friend’s dare link.
                </Text>
              </View>
            </View>

            <TextInput
              ref={codeInputRef}
              value={joinInput}
              onChangeText={(t) => {
                setError(null);
                const next =
                  t.length <= 4 && /^[A-Za-z0-9]*$/.test(t) ? t.toUpperCase() : t;
                setJoinInput(next);
              }}
              placeholder="4-letter code (e.g. K7MP)"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="go"
              onSubmitEditing={() => void handleJoinOrDare()}
              maxFontSizeMultiplier={1.2}
              style={[
                styles.codeInput,
                isRoomCodeStyle ? styles.codeInputFilled : styles.codeInputEmpty,
                {
                  backgroundColor: theme.bg,
                  borderColor: detectedDare
                    ? theme.activeBid
                    : trimmedInput.length > 0
                      ? theme.p1
                      : theme.border,
                  color: theme.text,
                },
              ]}
            />
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleJoinOrDare()}
              style={({ pressed }) => [
                styles.secondaryBtn,
                {
                  backgroundColor: detectedDare
                    ? 'rgba(245,158,11,0.14)'
                    : theme.surfaceElevated,
                  borderColor: detectedDare ? theme.activeBid : theme.p1,
                  opacity: busy ? 0.55 : pressed ? 0.78 : 1,
                },
              ]}
            >
              <Ionicons
                name={detectedDare ? 'flame' : 'enter-outline'}
                size={17}
                color={detectedDare ? theme.activeBid : theme.p1}
              />
              <Text
                style={[
                  styles.secondaryText,
                  { color: detectedDare ? theme.activeBid : theme.p1 },
                ]}
              >
                {detectedDare
                  ? detectedDare.isShadow
                    ? 'Play Shadow Board Dare'
                    : 'Play Board Dare'
                  : 'Join Room'}
              </Text>
            </Pressable>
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
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 8,
    gap: 8,
  },
  activeMatchBody: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 42,
  },
  leaveRoomBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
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
  optionsBox: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  optionTouch: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  optionCopy: { flex: 1, minWidth: 0, gap: 1 },
  optionTitle: { fontSize: 13.5, fontWeight: '800' },
  optionSub: { fontSize: 11.5, fontWeight: '500', lineHeight: 15 },
  optionDivider: { height: 1, marginLeft: 40 },
  busyBtn: {
    minHeight: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeInput: {
    minHeight: 56,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingVertical: 12,
    paddingHorizontal: 14,
    textAlign: 'center',
  },
  codeInputEmpty: {
    fontSize: 14.5,
    fontWeight: '600',
    letterSpacing: 0.2,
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
});
