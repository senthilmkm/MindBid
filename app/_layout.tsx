import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { registerForPushNotifications } from '../src/services/notifications';
import { useAppStore } from '../src/store/useAppStore';

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[MindBid ErrorBoundary]', error.message, error.stack, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <View style={errStyles.wrap}>
          <Text style={errStyles.title}>MindBid hit a snag</Text>
          <Text style={errStyles.msg}>{this.state.error.message}</Text>
          <Pressable
            onPress={() => this.setState({ error: null })}
            style={errStyles.btn}
          >
            <Text style={errStyles.btnText}>Reload</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function RootLayout() {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const isOnlineAuthenticated = useAppStore((s) => s.isOnlineAuthenticated);
  const userId = useAppStore((s) => s.userId);
  const theme = useAppStore((s) => s.getTheme());

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (isOnlineAuthenticated && userId) {
      void registerForPushNotifications(userId);
    }
  }, [isOnlineAuthenticated, userId]);

  return (
    <AppErrorBoundary>
      <SafeAreaProvider>
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.bg },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
          <Stack.Screen
            name="paywall"
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen name="tutorial" options={{ animation: 'fade' }} />
        </Stack>
      </SafeAreaProvider>
    </AppErrorBoundary>
  );
}

const errStyles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: '#0B0F19',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  title: { color: '#F8FAFC', fontSize: 20, fontWeight: '900' },
  msg: { color: '#FB7185', fontSize: 13, textAlign: 'center' },
  btn: {
    backgroundColor: '#38BDF8',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 8,
  },
  btnText: { color: '#04121D', fontWeight: '900', fontSize: 14 },
});
