import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useResponsiveLayout } from '../../src/components/useResponsiveLayout';
import { decodeBoardChallenge, PERSONALITY_DISPLAY_NAME } from '../../src/engine';
import { useAppStore } from '../../src/store/useAppStore';
import { useMatchStore } from '../../src/store/useMatchStore';

export default function ChallengeDeepLinkScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const theme = useAppStore((s) => s.getTheme());
  const authReady = useAppStore((s) => s.authReady);
  const profile = useAppStore((s) => s.profile);
  const startLocalMatch = useMatchStore((s) => s.startLocalMatch);
  const [error, setError] = useState<string | null>(null);
  const layout = useResponsiveLayout();

  useEffect(() => {
    if (!authReady) return;
    const raw = String(code ?? '').trim();
    const challenge = decodeBoardChallenge(raw);
    if (!challenge) {
      setError('Invalid Board Dare code. Ask your friend to resend their MindBid dare link.');
      return;
    }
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
    router.replace(`/match/challenge-${challenge.seed}`);
  }, [authReady, code, profile.username, profile.elo, startLocalMatch, router]);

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
        {error ? (
          <>
            <Text style={[styles.title, { color: theme.danger }]}>
              Invalid Board Dare
            </Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/')}
              style={({ pressed }) => [
                styles.btn,
                { backgroundColor: theme.p1, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Text style={[styles.btnText, { color: theme.p1Text }]}>
                Back to Home
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color={theme.activeBid} />
            <Text style={[styles.title, { color: theme.text }]}>
              Loading Friend’s Board Dare...
            </Text>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 19, fontWeight: '900', textAlign: 'center' },
  sub: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  btn: {
    marginTop: 10,
    minHeight: 48,
    paddingHorizontal: 24,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontSize: 15, fontWeight: '900' },
});
