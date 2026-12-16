import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useResponsiveLayout } from '../src/components/useResponsiveLayout';
import { FREE_DAILY_ONLINE_LIMIT } from '../src/engine';
import { useAppStore } from '../src/store/useAppStore';

interface FaqItem {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  question: string;
  answer: string;
}

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: 'goal',
    icon: 'grid-outline',
    question: 'How do I win a match?',
    answer:
      'Be the first player to connect 4 of your squares in a row—horizontally, vertically, or diagonally. If all rounds finish (or both players hit 0⚡ Energy) with no 4-in-a-row, the player with more squares wins. If squares are tied, the player with more Energy left wins!',
  },
  {
    id: 'bidding',
    icon: 'flash-outline',
    question: 'How do secret bids & exact ties work?',
    answer:
      'Both players start with 100⚡ Energy and secretly pick a bid for the pulsing BID square. Higher bid claims the square—but BOTH players spend what they bid, even the loser! If both players bid the exact same number, the square is locked forever (✕) and nobody gets it.',
  },
  {
    id: 'bait',
    icon: 'flame-outline',
    question: 'What is a 0⚡ Bait and the NEXT square?',
    answer:
      'You can always bid 0⚡ to pass a round for free. If you bid 0⚡ while your rival bids big (18⚡ or more), they waste all that Energy on one square—that is a BAIT! Watch the dashed NEXT square so you can save Energy for the squares that matter most.',
  },
  {
    id: 'mystery',
    icon: 'help-circle-outline',
    question: 'What is inside the glowing ? Mystery square?',
    answer:
      'One square per match is a hidden ? Mystery square. Whoever wins it opens one of 3 surprises: +25⚡ Energy Jackpot, Full Bid Refund (you keep the square and get your whole bid back), or Double Claim (claims an adjacent open square automatically—which can even trigger an instant 4-in-a-row!).',
  },
  {
    id: 'matchpoint',
    icon: 'alert-circle-outline',
    question: 'What do Match Point and Danger alerts mean?',
    answer:
      'When either player already has 3 squares in a row and the current BID square would finish 4-in-a-row, the board lights up with a Match Point or Danger alert so neither player misses a game-ending round.',
  },
  {
    id: 'zero_energy',
    icon: 'battery-dead-outline',
    question: 'What happens if I run out of Energy (0⚡)?',
    answer:
      'If you hit 0⚡ Energy while your rival still has Energy, you can only pass (0⚡) for the remaining rounds. Tap "Auto-Pass Rest" to automatically pass remaining rounds so the match wraps up quickly without tapping Pass every turn.',
  },
  {
    id: 'review_history',
    icon: 'calendar-outline',
    question: 'How do I see round-by-round bids & past games?',
    answer:
      'When any match finishes, tap "View Board & Bids" on the Match Over screen to inspect the final 5×5 board and tap any square or round to see what both players bid. You can also view all completed games by day from the Home screen or Profile → Match History, including the top-right Calendar picker.',
  },
  {
    id: 'friends',
    icon: 'people-outline',
    question: 'How do Private Friend Rooms work?',
    answer:
      'Open the Friends tab, pick Play Live (10s per round) or Take Turns (24h per round), and tap Create Invite Room. Share the 4-letter code or invite link—the match begins the moment your friend joins. When the game ends, tap Rematch for an instant 1-tap rematch with the same friend—no new room code needed. Friend Rooms are free forever.',
  },
  {
    id: 'daily',
    icon: 'trophy-outline',
    question: 'How does Daily Duel work?',
    answer:
      'Every day at midnight UTC, every player worldwide gets the exact same 5×5 board order and Mystery square against the Daily Master. Your 1st completed run of the day posts to today’s global leaderboard (ranked by Win, then most Energy left). You can replay anytime for practice.',
  },
  {
    id: 'ranks',
    icon: 'shield-checkmark-outline',
    question: 'How do Rating, Ranks, and Win Streaks work?',
    answer:
      'Playing Online Ranked 1v1 updates your skill Rating across 5 tiers: Bronze (<1000), Silver (1000+), Gold (1200+), Platinum (1400+), and Master (1600+). Practice vs. AI is unranked and never hurts your Rating. Winning games in a row builds your live Win Streak (draws preserve your streak; losses reset it while saving your all-time Best Streak).',
  },
  {
    id: 'lifetime',
    icon: 'sparkles-outline',
    question: 'What is free vs. the Lifetime Pass?',
    answer: `MindBid is 100% ad-free. Free players get ${FREE_DAILY_ONLINE_LIMIT} Online Ranked 1v1 matches every day, plus unlimited Practice vs. AI, Daily Duel, and Private Friend Rooms. The one-time Lifetime Pass unlocks unlimited Online Ranked 1v1 matches and all 6 custom board themes forever—never a subscription.`,
  },
];

export default function FaqScreen() {
  const router = useRouter();
  const theme = useAppStore((s) => s.getTheme());
  const layout = useResponsiveLayout();
  const navLockRef = useRef(false);
  const [openId, setOpenId] = useState<string>('goal');

  const handleBack = () => {
    if (navLockRef.current) return;
    navLockRef.current = true;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      <View
        style={[
          styles.topRow,
          {
            paddingHorizontal: layout.screenPadding,
            maxWidth: layout.contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          onPress={handleBack}
          style={({ pressed }) => [styles.backBtn, { opacity: pressed ? 0.65 : 1 }]}
        >
          <Text style={[styles.back, { color: theme.p1 }]}>← Back</Text>
        </Pressable>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: theme.text, flexShrink: 1 }]}
        >
          How to Play & FAQ
        </Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          {
            padding: layout.screenPadding,
            maxWidth: layout.contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
      >
        <Text style={[styles.intro, { color: theme.textMuted }]}>
          Tap any question below for a quick answer.
        </Text>

        {FAQ_ITEMS.map((item) => {
          const isOpen = openId === item.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() => setOpenId((prev) => (prev === item.id ? '' : item.id))}
              style={({ pressed }) => [
                styles.card,
                {
                  backgroundColor: isOpen ? theme.surfaceElevated : theme.surface,
                  borderColor: isOpen ? theme.p1 : theme.border,
                  opacity: pressed ? 0.84 : 1,
                },
              ]}
            >
              <View style={styles.qRow}>
                <Ionicons
                  name={item.icon}
                  size={18}
                  color={isOpen ? theme.p1 : theme.textMuted}
                  style={{ flexShrink: 0 }}
                />
                <Text style={[styles.question, { color: theme.text }]}>
                  {item.question}
                </Text>
                <Ionicons
                  name={isOpen ? 'chevron-up' : 'chevron-down'}
                  size={17}
                  color={theme.textMuted}
                  style={{ flexShrink: 0 }}
                />
              </View>
              {isOpen && (
                <Text style={[styles.answer, { color: theme.textMuted }]}>
                  {item.answer}
                </Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
  },
  backBtn: { minHeight: 44, width: 64, justifyContent: 'center' },
  back: { fontSize: 15, fontWeight: '700' },
  title: { fontSize: 18, fontWeight: '900' },
  scroll: { paddingBottom: 36, gap: 10 },
  intro: { fontSize: 13, fontWeight: '600', marginBottom: 4 },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  qRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 28,
  },
  question: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 20,
  },
  answer: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 20,
    paddingLeft: 28,
  },
});
