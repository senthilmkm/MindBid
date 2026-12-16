import { useRouter } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BidControls } from '../src/components/BidControls';
import { BoardGrid } from '../src/components/BoardGrid';
import { PlayerHud } from '../src/components/PlayerHud';
import { RevealOverlay } from '../src/components/RevealOverlay';
import { useResponsiveLayout } from '../src/components/useResponsiveLayout';
import { countTiles, getNextOpenTileIndex } from '../src/engine';
import { useAppStore } from '../src/store/useAppStore';
import { useMatchStore } from '../src/store/useMatchStore';

const TUTORIAL_TIPS = [
  {
    step: 'STEP 1 OF 3 · BID TO CLAIM',
    body: 'You both start with 100⚡ Energy. Slide or tap a secret bid for the glowing BID square—higher bid wins it!',
  },
  {
    step: 'STEP 2 OF 3 · TRY A 0⚡ BAIT',
    body: 'Both players spend what they bid! Try tapping "0 Pass" to bait Coach Bot into wasting Energy on one square.',
  },
  {
    step: 'STEP 3 OF 3 · PLAN FOR NEXT & WIN 4 IN A ROW',
    body: 'Watch the dashed NEXT square and the glowing ? Mystery square. First to connect 4 in a row wins immediately!',
  },
];

export default function TutorialScreen() {
  const router = useRouter();
  const theme = useAppStore((s) => s.getTheme());
  const completeTutorial = useAppStore((s) => s.completeTutorial);
  const username = useAppStore((s) => s.profile.username);

  const engine = useMatchStore((s) => s.engine);
  const currentBid = useMatchStore((s) => s.currentBid);
  const myLocked = useMatchStore((s) => s.myLocked);
  const opponentLocked = useMatchStore((s) => s.opponentLocked);
  const revealQueue = useMatchStore((s) => s.revealQueue);
  const startLocalMatch = useMatchStore((s) => s.startLocalMatch);
  const setBid = useMatchStore((s) => s.setBid);
  const lockMyBid = useMatchStore((s) => s.lockMyBid);
  const dismissReveal = useMatchStore((s) => s.dismissReveal);
  const cleanup = useMatchStore((s) => s.cleanup);
  const finishingRef = useRef(false);
  const layout = useResponsiveLayout();

  useEffect(() => {
    startLocalMatch({
      mode: 'tutorial',
      myName: username,
      opponentName: 'Coach Bot',
      personality: 'bluffer',
      seed: 202601,
    });
    return () => cleanup();
  }, [startLocalMatch, username, cleanup]);

  const finishedTutorial = engine.history.length >= 3 && !revealQueue;

  const handleFinish = async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    await completeTutorial();
    cleanup();
    router.replace('/');
  };

  const tipIdx = Math.min(engine.history.length, TUTORIAL_TIPS.length - 1);
  const tip = TUTORIAL_TIPS[tipIdx];

  const activeTileIndex =
    engine.status === 'active' ? engine.auctionOrder[engine.currentRound - 1] : null;
  const nextTileIndex =
    engine.status === 'active'
      ? getNextOpenTileIndex(engine.board, engine.auctionOrder, engine.currentRound)
      : null;

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.container,
          {
            paddingHorizontal: layout.arenaPadding,
            paddingTop: layout.isCompact ? 2 : 6,
            paddingBottom: layout.isCompact ? 8 : 14,
            gap: layout.isCompact ? 5 : 8,
            maxWidth: layout.contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
      >
        <View style={styles.topRow}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            style={[styles.title, { color: theme.text, flexShrink: 1 }]}
          >
            Quick 30-Sec Intro ⚡
          </Text>
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => void handleFinish()}
            style={({ pressed }) => [styles.skipBtn, { opacity: pressed ? 0.65 : 1 }]}
          >
            <Text style={[styles.skip, { color: theme.textMuted }]}>Skip</Text>
          </Pressable>
        </View>

        {!finishedTutorial && (
          <View
            style={[
              styles.tipBox,
              layout.isCompact && styles.tipBoxCompact,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.p1 },
            ]}
          >
            <Text style={[styles.tipStep, { color: theme.p1 }]}>{tip.step}</Text>
            <Text style={[styles.tipBody, { color: theme.text }]}>{tip.body}</Text>
          </View>
        )}

        <PlayerHud
          myName="You"
          myEnergy={engine.p1Energy}
          myTiles={countTiles(engine.board, 1)}
          myLocked={myLocked}
          opponentName="Coach Bot"
          opponentEnergy={engine.p2Energy}
          opponentTiles={countTiles(engine.board, 2)}
          opponentLocked={opponentLocked}
          compact={layout.isCompact}
          theme={theme}
        />

        <BoardGrid
          board={engine.board}
          mySlot={1}
          activeTileIndex={activeTileIndex}
          nextTileIndex={nextTileIndex}
          surgeTileIndex={engine.surgeTileIndex}
          surgeConsumed={engine.currentRound > engine.surgeRound}
          winLine={engine.winLine}
          lastClaimedIndex={engine.lastRoundResult?.tileIndex ?? null}
          hasTipBox={!finishedTutorial}
          theme={theme}
        />

        {finishedTutorial ? (
          <View
            style={[
              styles.doneBox,
              { backgroundColor: theme.surface, borderColor: theme.success },
            ]}
          >
            <Text style={[styles.doneTitle, { color: theme.success }]}>
              You’ve Got It! 🎉
            </Text>
            <Text style={[styles.doneSub, { color: theme.textMuted }]}>
              Ready to outsmart real players and friends?
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleFinish()}
              style={({ pressed }) => [
                styles.startBtn,
                { backgroundColor: theme.p1, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Text style={[styles.startBtnText, { color: theme.p1Text }]}>
                Enter MindBid Arena →
              </Text>
            </Pressable>
          </View>
        ) : (
          <BidControls
            currentBid={currentBid}
            myEnergy={engine.p1Energy}
            locked={myLocked}
            disabled={false}
            compact={layout.isCompact}
            onChangeBid={setBid}
            onLockBid={() => void lockMyBid()}
            theme={theme}
          />
        )}
      </ScrollView>

      <RevealOverlay
        result={revealQueue}
        mySlot={1}
        opponentName="Coach Bot"
        onDismiss={dismissReveal}
        theme={theme}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: {
    flexGrow: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 14,
    justifyContent: 'space-between',
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
  },
  title: { fontSize: 17, fontWeight: '900' },
  skipBtn: {
    minHeight: 44,
    minWidth: 56,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  skip: { fontSize: 15, fontWeight: '700' },
  tipBox: { borderRadius: 12, borderWidth: 1.5, padding: 10, gap: 3 },
  tipBoxCompact: { padding: 8, gap: 2 },
  tipStep: { fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  tipBody: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  doneBox: {
    borderRadius: 16,
    borderWidth: 2,
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  doneTitle: { fontSize: 19, fontWeight: '900' },
  doneSub: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  startBtn: {
    width: '100%',
    minHeight: 50,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  startBtnText: { fontSize: 15, fontWeight: '900' },
});
