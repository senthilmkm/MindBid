import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MiniBoardEmblem, TactileButton } from '../src/components/GameVisuals';
import { runAfterModalDismiss } from '../src/components/safeNavigation';
import { useResponsiveLayout } from '../src/components/useResponsiveLayout';
import { FREE_DAILY_ONLINE_LIMIT, LEGAL_URLS } from '../src/engine';
import { useAppStore } from '../src/store/useAppStore';

export default function PaywallScreen() {
  const router = useRouter();
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const theme = useAppStore((s) => s.getTheme());
  const isLifetime = useAppStore((s) => s.profile.is_lifetime);
  const priceString = useAppStore((s) => s.lifetimePriceString);
  const purchaseLifetime = useAppStore((s) => s.purchaseLifetime);
  const restoreLifetime = useAppStore((s) => s.restoreLifetime);

  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const layout = useResponsiveLayout();
  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const closingRef = useRef(false);
  const cancelDeferredRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      cancelDeferredRef.current?.();
    };
  }, []);

  const headline =
    reason === 'daily_limit'
      ? `You’ve played your ${FREE_DAILY_ONLINE_LIMIT} free online matches today`
      : reason === 'theme'
        ? 'Unlock All 6 Board Themes Forever'
        : 'MindBid Lifetime Pass';

  const handleClose = () => {
    if (closingRef.current || busyRef.current) return;
    closingRef.current = true;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const closeAfterAlert = () => {
    cancelDeferredRef.current?.();
    cancelDeferredRef.current = runAfterModalDismiss(() => {
      if (mountedRef.current) handleClose();
    });
  };

  const handlePurchase = async () => {
    if (busyRef.current || closingRef.current) return;
    busyRef.current = true;
    setBusy('buy');
    setStatusMsg(null);
    try {
      const res = await purchaseLifetime();
      if (!mountedRef.current) return;
      if (res.unlocked) {
        Alert.alert('Unlocked Forever! ⚡', res.message, [
          { text: 'Awesome', onPress: closeAfterAlert },
        ]);
        return;
      }
      if (!res.cancelled) {
        setStatusMsg(res.message);
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(null);
    }
  };

  const handleRestore = async () => {
    if (busyRef.current || closingRef.current) return;
    busyRef.current = true;
    setBusy('restore');
    setStatusMsg(null);
    try {
      const res = await restoreLifetime();
      if (!mountedRef.current) return;
      if (res.unlocked) {
        Alert.alert('Restored! ⚡', res.message, [
          { text: 'Continue', onPress: closeAfterAlert },
        ]);
        return;
      }
      setStatusMsg(res.message);
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(null);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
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
        <Pressable
          accessibilityRole="button"
          disabled={busy !== null}
          hitSlop={10}
          onPress={handleClose}
          style={({ pressed }) => [
            styles.closeBtn,
            { opacity: busy !== null ? 0.35 : pressed ? 0.65 : 1 },
          ]}
        >
          <Text style={[styles.close, { color: theme.textMuted }]}>✕ Close</Text>
        </Pressable>

        <View style={styles.hero}>
          <MiniBoardEmblem theme={theme} size={layout.isCompact ? 76 : 86} />
          <View style={styles.badgeRow}>
            <Ionicons name="sparkles" size={13} color={theme.activeBid} />
            <Text style={[styles.badge, { color: theme.activeBid }]}>
              ONE-TIME PURCHASE · NO SUBSCRIPTIONS
            </Text>
          </View>
          <Text style={[styles.title, { color: theme.text }]}>{headline}</Text>
          <Text style={[styles.price, { color: theme.p1 }]}>
            {isLifetime ? 'Owned Forever ✓' : `${priceString} once`}
          </Text>
          <Text style={[styles.sub, { color: theme.textMuted }]}>
            Pay once, own MindBid forever. Zero ads. Zero pay-to-win.
          </Text>
        </View>

        <View
          style={[
            styles.perksCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          {(
            [
              { icon: 'flash', color: theme.activeBid, text: 'Unlimited Online Ranked 1v1 Matches' },
              { icon: 'color-palette', color: theme.surge, text: 'All 6 Custom Board Themes Unlocked' },
              { icon: 'sparkles', color: theme.p1, text: 'Lifetime Member Badge on Your Profile' },
              { icon: 'heart', color: theme.p2, text: 'Zero Ads Forever · Support Indie Development' },
            ] as const
          ).map((perk) => (
            <View key={perk.text} style={styles.perkRow}>
              <View style={[styles.perkIcon, { backgroundColor: theme.bg, borderColor: theme.border }]}>
                <Ionicons name={perk.icon} size={15} color={perk.color} />
              </View>
              <Text style={[styles.perk, { color: theme.text, flex: 1 }]}>
                {perk.text}
              </Text>
            </View>
          ))}
        </View>

        {statusMsg && (
          <View
            style={[
              styles.msgBox,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.msgText, { color: theme.textMuted }]}>
              {statusMsg}
            </Text>
          </View>
        )}

        {!isLifetime &&
          (busy === 'buy' ? (
            <View style={[styles.ctaBtn, { backgroundColor: theme.p1, opacity: 0.7 }]}>
              <ActivityIndicator color={theme.p1Text} />
            </View>
          ) : (
            <TactileButton
              label={`Unlock Lifetime Pass — ${priceString}`}
              icon="sparkles"
              bgColor={theme.p1}
              lipColor={theme.isDark ? '#0284C7' : '#0369A1'}
              textColor={theme.p1Text}
              disabled={busy !== null}
              compact={layout.isCompact}
              onPress={() => void handlePurchase()}
            />
          ))}

        <Pressable
          accessibilityRole="button"
          disabled={busy !== null}
          onPress={() => void handleRestore()}
          style={({ pressed }) => [
            styles.restoreBtn,
            { opacity: busy !== null ? 0.5 : pressed ? 0.65 : 1 },
          ]}
        >
          {busy === 'restore' ? (
            <ActivityIndicator size="small" color={theme.textMuted} />
          ) : (
            <Text style={[styles.restoreText, { color: theme.textMuted }]}>
              Restore Purchases
            </Text>
          )}
        </Pressable>

        <Text style={[styles.legal, { color: theme.textMuted }]}>
          One-time purchase billed by Apple — never renews. Practice, Daily Duel, and Friend Rooms stay free forever with zero ads.
        </Text>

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
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, paddingBottom: 40, gap: 16 },
  closeBtn: {
    minHeight: 44,
    minWidth: 72,
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  close: { fontSize: 15, fontWeight: '700' },
  hero: { alignItems: 'center', gap: 9, marginTop: 2 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  badge: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  title: { fontSize: 24, fontWeight: '900', textAlign: 'center' },
  price: { fontSize: 32, fontWeight: '900' },
  sub: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  perksCard: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 11 },
  perkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  perkIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  perk: { fontSize: 14, fontWeight: '700' },
  msgBox: { borderRadius: 12, borderWidth: 1, padding: 12 },
  msgText: { fontSize: 12, fontWeight: '600', textAlign: 'center', lineHeight: 17 },
  ctaBtn: {
    minHeight: 54,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: { fontSize: 16, fontWeight: '900' },
  restoreBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restoreText: { fontSize: 14, fontWeight: '700' },
  legal: { fontSize: 11, textAlign: 'center', lineHeight: 16, opacity: 0.75 },
  legalLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: -6,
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
