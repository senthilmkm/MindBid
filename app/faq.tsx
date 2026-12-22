import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useResponsiveLayout } from '../src/components/useResponsiveLayout';
import { FREE_DAILY_ONLINE_LIMIT, getRankProgress } from '../src/engine';
import { useAppStore } from '../src/store/useAppStore';

interface FaqItem {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  question: string;
  answer: string;
}

const WIN_PATTERNS: readonly {
  title: string;
  example: string;
  cells: readonly number[];
}[] = [
  { title: 'Across (Row)', example: 'A2–D2', cells: [5, 6, 7, 8] },
  { title: 'Down (Column)', example: 'C1–C4', cells: [2, 7, 12, 17] },
  { title: 'Diagonal (\\)', example: 'A1–D4', cells: [0, 6, 12, 18] },
  { title: 'Diagonal (/)', example: 'E2–B5', cells: [9, 13, 17, 21] },
];

const RANK_TIER_ROWS: readonly {
  name: string;
  range: string;
  color: string;
}[] = [
  { name: 'Bronze', range: '< 1000', color: '#D97706' },
  { name: 'Silver', range: '1000+', color: '#94A3B8' },
  { name: 'Gold', range: '1200+', color: '#FBBF24' },
  { name: 'Platinum', range: '1400+', color: '#38BDF8' },
  { name: 'Master', range: '1600+', color: '#F59E0B' },
];

const GAME_MODE_ROWS: readonly {
  name: string;
  badge: string;
  color: string;
  summary: string;
}[] = [
  {
    name: 'Online Ranked 1v1',
    badge: '10s Timer · Affects Rating',
    color: '#38BDF8',
    summary:
      'Matches you with a rival near your Rating (or a tough, fair Ranked AI after 10s so you never wait). 3 free games/day, unlimited with Lifetime Pass.',
  },
  {
    name: 'Private Friend Rooms',
    badge: 'No Timer or 10s Timer · Free',
    color: '#22C55E',
    summary:
      'Share a 4-letter code or clickable invite link to duel a friend live or at your own pace. Supports Shadow Mode, 1-Tap Rematch, and Head-to-Head Series tracking. Unranked.',
  },
  {
    name: 'Shadow Mode (Hidden Energy)',
    badge: 'Practice AI & Friend Rooms',
    color: '#2DD4BF',
    summary:
      'Rival Energy shows only a rough HIGH / MID / LOW / 0⚡ gauge and exact bids stay hidden until the match ends.',
  },
  {
    name: 'Daily Duel',
    badge: 'No Timer · Global Board · Free',
    color: '#F59E0B',
    summary:
      'One shared 5×5 board worldwide every day vs. the Daily Master. Your 1st game posts to today’s leaderboard and builds your 🔥 Daily Streak. Unranked.',
  },
  {
    name: 'Practice vs. AI',
    badge: 'Offline · No Timer · Free',
    color: '#A855F7',
    summary:
      'Unlimited offline games vs. Steady (Easy), Bluffer (Tricky), or Shark (Hard) in Classic or Shadow Mode. Unranked.',
  },
  {
    name: 'Board Dares',
    badge: 'Same Exact Board · Free',
    color: '#FB7185',
    summary:
      'After winning solo, send a clickable dare link so a friend plays your exact 5×5 board order (Classic or Shadow) and tries to beat your leftover Energy.',
  },
];

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: 'goal',
    icon: 'grid-outline',
    question: 'How do I win a match? (All Win Types)',
    answer:
      'There are 3 ways a match can be won—connecting 4 in a row wins immediately, even if rounds or Energy remain:',
  },
  {
    id: 'modes',
    icon: 'layers-outline',
    question: 'All Game Modes at a Glance (Timers, Rating & Rules)',
    answer:
      'Every mode uses the same core 5×5 blind-bidding rules—here is how timers, skill Rating, and Energy visibility work in each:',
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
      'Every match hides a glowing ? Mystery square with 1 of 5 thrilling surprises for whoever wins it: ⚡ +25⚡ Energy Jackpot, 💸 Full Bid Refund (keep the square for free!), ⚡⚡ Double Claim (grabs an adjacent open square automatically), 🧛 Energy Siphon (steals up to 15⚡ straight from your rival’s tank!), or 💥 Rival Shatter (locks one of your rival’s squares into ✕, smashing their 3-in-a-row threat!).',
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
      'Open the Friends tab, optionally turn on Shadow Mode or the 10s Turn Timer (No Timer & Classic are on by default), and tap Create Private Room. Share the 4-letter code or clickable invite link—the game begins the instant your friend joins. After a game, tap Rematch for an instant rematch and track your Head-to-Head Series score (You W–L) across games. Need to clear an old room? Tap the ✕ button on any room in the Friends tab to cancel a waiting room or leave an active match. Friend Rooms are free forever.',
  },
  {
    id: 'shadow',
    icon: 'eye-off-outline',
    question: 'What is Shadow Mode (Hidden Energy)?',
    answer:
      'In Shadow Mode (available in Practice vs. AI and Private Friend Rooms), your rival’s exact Energy and round bids stay hidden while you play! Instead of exact numbers, you only see a rough HIGH / MID / LOW / 0⚡ gauge and reveals like Close Call! or Exact Tie. Once the match ends, tap "Reveal All Hidden Bids" to see every secret bid from the entire game.',
  },
  {
    id: 'dare',
    icon: 'flame-outline',
    question: 'What is "Dare a Friend (Same Board)"?',
    answer:
      'After winning any Practice, Daily Duel, or Ranked AI match, tap "Dare a Friend (Same Board)" on the Match Over screen to share a clickable dare link. Your friend plays the exact same 5×5 square order, Mystery Square, and AI rival (including Shadow Mode if you won in Shadow!) to see if they can win with even more Energy left than you.',
  },
  {
    id: 'daily',
    icon: 'trophy-outline',
    question: 'How do Daily Duel, Daily Twists & Streaks work?',
    answer:
      'Every day at midnight UTC, every player worldwide gets the exact same 5×5 board and a fresh Daily Twist (Shadow Monday, 65⚡ Tight Tank Tuesday, Double Mystery Wednesday, High-Stakes Clash Thursday, Center Bounty Friday, and Classic Weekend Championship). Your 1st game of the day posts to today’s global leaderboard and builds your 🔥 Daily Streak on consecutive days. You can replay anytime for practice.',
  },
  {
    id: 'ranks',
    icon: 'shield-checkmark-outline',
    question: 'How do Rating, Ranks & Win Streaks work?',
    answer:
      'Only Online Ranked 1v1 ("Play Online Now") changes your Rating and Ranked W–L record. Practice vs. AI, Daily Duel, and Private Friend Rooms are unranked so you can play freely without risking your Rating. Winning against someone near your Rating earns roughly +14 to +18 Rating (more if they are rated higher). Winning 2+ games in a row builds your 🔥 Win Streak and brings out tougher Ranked rivals!',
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
  const profileElo = useAppStore((s) => s.profile.elo);
  const rankProgress = getRankProgress(profileElo);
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
                <View style={styles.answerWrap}>
                  <Text style={[styles.answer, { color: theme.textMuted }]}>
                    {item.answer}
                  </Text>
                  {item.id === 'goal' && (
                    <View style={styles.winGuideWrap}>
                      <Text style={[styles.winGuideHeading, { color: theme.p1 }]}>
                        1. INSTANT WIN — CONNECT 4 IN A ROW
                      </Text>
                      <View style={styles.patternGrid}>
                        {WIN_PATTERNS.map((pat) => (
                          <View
                            key={pat.title}
                            style={[
                              styles.patternCard,
                              { backgroundColor: theme.bg, borderColor: theme.border },
                            ]}
                          >
                            <View style={styles.miniGrid}>
                              {[0, 1, 2, 3, 4].map((r) => (
                                <View key={r} style={styles.miniGridRow}>
                                  {[0, 1, 2, 3, 4].map((c) => {
                                    const idx = r * 5 + c;
                                    const lit = pat.cells.includes(idx);
                                    return (
                                      <View
                                        key={c}
                                        style={[
                                          styles.miniGridCell,
                                          {
                                            backgroundColor: lit
                                              ? theme.p1
                                              : theme.surfaceElevated,
                                            borderColor: lit
                                              ? theme.activeBid
                                              : theme.border,
                                            borderWidth: lit ? 1.5 : 0.75,
                                          },
                                        ]}
                                      />
                                    );
                                  })}
                                </View>
                              ))}
                            </View>
                            <Text
                              numberOfLines={1}
                              style={[styles.patternTitle, { color: theme.text }]}
                            >
                              {pat.title}
                            </Text>
                            <Text
                              numberOfLines={1}
                              style={[styles.patternSub, { color: theme.textMuted }]}
                            >
                              e.g. {pat.example}
                            </Text>
                          </View>
                        ))}
                      </View>
                      <Text style={[styles.ruleNote, { color: theme.textMuted }]}>
                        Must be 4 touching squares in an unbroken straight line (any of the 28 lines on the 5×5 board). Gaps, tie locks (✕), rival squares (▲), or L-shapes do not count.
                      </Text>

                      <Text style={[styles.winGuideHeading, { color: theme.activeBid }]}>
                        IF NOBODY CONNECTS 4 (END OF BOARD OR BOTH AT 0⚡)
                      </Text>
                      <View
                        style={[
                          styles.tiebreakBox,
                          { backgroundColor: theme.bg, borderColor: theme.border },
                        ]}
                      >
                        <Text style={[styles.tiebreakRow, { color: theme.text }]}>
                          <Text style={{ fontWeight: '900', color: theme.p1 }}>2. Most Squares: </Text>
                          Player with more owned squares wins (e.g. 9 vs 7 squares).
                        </Text>
                        <Text style={[styles.tiebreakRow, { color: theme.text }]}>
                          <Text style={{ fontWeight: '900', color: theme.activeBid }}>3. Energy Tiebreaker: </Text>
                          If squares are equal, the player with more Energy left wins (e.g. 14⚡ vs 6⚡).
                        </Text>
                        <Text style={[styles.tiebreakRow, { color: theme.textMuted }]}>
                          <Text style={{ fontWeight: '900', color: theme.text }}>Draw: </Text>
                          Exact tie on both squares and remaining Energy.
                        </Text>
                      </View>
                    </View>
                  )}
                  {item.id === 'modes' && (
                    <View style={styles.winGuideWrap}>
                      {GAME_MODE_ROWS.map((m) => (
                        <View
                          key={m.name}
                          style={[
                            styles.modeGuideCard,
                            { backgroundColor: theme.bg, borderColor: theme.border },
                          ]}
                        >
                          <View style={styles.modeGuideTop}>
                            <Text style={[styles.modeGuideName, { color: theme.text }]}>
                              {m.name}
                            </Text>
                            <View
                              style={[
                                styles.modeGuidePill,
                                { borderColor: m.color, backgroundColor: theme.surface },
                              ]}
                            >
                              <Text
                                maxFontSizeMultiplier={1.1}
                                style={[styles.modeGuidePillText, { color: m.color }]}
                              >
                                {m.badge}
                              </Text>
                            </View>
                          </View>
                          <Text style={[styles.modeGuideDesc, { color: theme.textMuted }]}>
                            {m.summary}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                  {item.id === 'ranks' && (
                    <View style={styles.winGuideWrap}>
                      <View
                        style={[
                          styles.liveRankBanner,
                          { backgroundColor: theme.bg, borderColor: rankProgress.tier.color },
                        ]}
                      >
                        <Text style={[styles.liveRankText, { color: theme.text }]}>
                          Your Rating:{' '}
                          <Text style={{ fontWeight: '900', color: rankProgress.tier.color }}>
                            {profileElo} ({rankProgress.tier.name})
                          </Text>
                          {rankProgress.nextTierName
                            ? ` — ${rankProgress.pointsToNext} pts to ${rankProgress.nextTierName}`
                            : ' — Top Rank Reached!'}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.rankTable,
                          { backgroundColor: theme.bg, borderColor: theme.border },
                        ]}
                      >
                        <View
                          style={[
                            styles.rankTableHeader,
                            { borderBottomColor: theme.border },
                          ]}
                        >
                          <Text style={[styles.rankColTitle, { color: theme.textMuted }]}>
                            RANK TIER
                          </Text>
                          <Text style={[styles.rankColTitle, { color: theme.textMuted }]}>
                            RATING NEEDED
                          </Text>
                        </View>
                        {RANK_TIER_ROWS.map((row) => {
                          const isCurrent = row.name === rankProgress.tier.name;
                          return (
                            <View
                              key={row.name}
                              style={[
                                styles.rankTableRow,
                                isCurrent && { backgroundColor: theme.surfaceElevated },
                              ]}
                            >
                              <View style={styles.rankNameWrap}>
                                <View
                                  style={[styles.rankDot, { backgroundColor: row.color }]}
                                />
                                <Text
                                  style={[
                                    styles.rankName,
                                    { color: isCurrent ? row.color : theme.text },
                                  ]}
                                >
                                  {row.name}
                                  {isCurrent ? ' (You)' : ''}
                                </Text>
                              </View>
                              <Text
                                style={[
                                  styles.rankRange,
                                  { color: isCurrent ? theme.text : theme.textMuted },
                                ]}
                              >
                                {row.range}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  )}
                </View>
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
  answerWrap: {
    gap: 10,
  },
  answer: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 20,
    paddingLeft: 28,
  },
  winGuideWrap: {
    gap: 10,
    marginTop: 2,
  },
  winGuideHeading: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  patternGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  patternCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 5,
  },
  miniGrid: {
    gap: 3,
    marginBottom: 2,
  },
  miniGridRow: {
    flexDirection: 'row',
    gap: 3,
  },
  miniGridCell: {
    width: 12,
    height: 12,
    borderRadius: 3,
  },
  patternTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  patternSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  ruleNote: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 18,
  },
  tiebreakBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
    gap: 7,
  },
  tiebreakRow: {
    fontSize: 12.5,
    fontWeight: '500',
    lineHeight: 18,
  },
  modeGuideCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
    gap: 5,
  },
  modeGuideTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  modeGuideName: {
    fontSize: 13,
    fontWeight: '900',
  },
  modeGuidePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  modeGuidePillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  modeGuideDesc: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
  },
  liveRankBanner: {
    borderRadius: 10,
    borderWidth: 1.5,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  liveRankText: {
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 18,
  },
  rankTable: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  rankTableHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  rankColTitle: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  rankTableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  rankNameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rankDot: {
    width: 9,
    height: 9,
    borderRadius: 999,
  },
  rankName: {
    fontSize: 13,
    fontWeight: '800',
  },
  rankRange: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
