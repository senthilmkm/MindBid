import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useResponsiveLayout } from '../../src/components/useResponsiveLayout';
import { joinFriendRoom } from '../../src/services/supabase';
import { useAppStore } from '../../src/store/useAppStore';
import { useMatchStore } from '../../src/store/useMatchStore';

export default function JoinRoomDeepLinkScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const theme = useAppStore((s) => s.getTheme());
  const authReady = useAppStore((s) => s.authReady);
  const profile = useAppStore((s) => s.profile);
  const loadOnlineMatch = useMatchStore((s) => s.loadOnlineMatch);
  const cleanup = useMatchStore((s) => s.cleanup);
  const [error, setError] = useState<string | null>(null);
  const layout = useResponsiveLayout();

  useEffect(() => {
    if (!authReady) return;
    const normalized = String(code ?? '').trim();
    if (!normalized) {
      setError('Missing room code. Ask your friend to send a valid invite link.');
      return;
    }
    let active = true;
    let joined = false;
    const join = async () => {
      try {
        const match = await joinFriendRoom(normalized);
        if (!active) return;
        await loadOnlineMatch(match.id, profile.id, profile.username);
        if (!active) {
          cleanup();
          return;
        }
        joined = true;
        router.replace(`/match/${match.id}`);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to join room');
        }
      }
    };
    void join();
    return () => {
      active = false;
      if (!joined) cleanup();
    };
  }, [authReady, code, profile.id, profile.username, loadOnlineMatch, cleanup, router]);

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
              Could Not Join Room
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
            <ActivityIndicator size="large" color={theme.p1} />
            <Text style={[styles.title, { color: theme.text }]}>
              Joining Room {String(code ?? '').toUpperCase()}...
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
  title: { fontSize: 19, fontWeight: '900' },
  sub: { fontSize: 14, textAlign: 'center' },
  btn: {
    minHeight: 48,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 8,
    justifyContent: 'center',
  },
  btnText: { fontSize: 14, fontWeight: '800' },
});
