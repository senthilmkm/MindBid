import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
import { PlayerSlot, RoundResult } from '../engine';
import { AppTheme } from '../theme/themes';
import { useResponsiveLayout } from './useResponsiveLayout';

interface RevealOverlayProps {
  result: RoundResult | null;
  mySlot: PlayerSlot;
  opponentName: string;
  isShadow?: boolean;
  onDismiss: () => void;
  theme: AppTheme;
}

export function RevealOverlay({
  result,
  mySlot,
  opponentName,
  isShadow = false,
  onDismiss,
  theme,
}: RevealOverlayProps) {
  const flipAnim = useRef(new Animated.Value(0)).current;
  const dismissedRef = useRef(false);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const layout = useResponsiveLayout();

  const dismissOnce = () => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    onDismissRef.current();
  };

  const isBigMoment = Boolean(
    result &&
      (result.centerBountyWon ||
        (result.clashPenaltyApplied ?? 0) > 0 ||
        (isShadow
          ? result.winner === 3 ||
            result.surgeWon ||
            Math.abs(result.p1Bid - result.p2Bid) <= 3
          : result.tag === 'BAITED' ||
            result.tag === 'BY_ONE' ||
            result.tag === 'CLASH' ||
            result.tag === 'SURGE'))
  );

  useEffect(() => {
    if (!result) return;
    dismissedRef.current = false;
    flipAnim.setValue(0);
    const anim = Animated.spring(flipAnim, {
      toValue: 1,
      friction: isBigMoment ? 4 : 6,
      tension: isBigMoment ? 165 : 120,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();

    const timer = setTimeout(() => {
      if (!dismissedRef.current) {
        dismissedRef.current = true;
        onDismissRef.current();
      }
    }, isBigMoment ? 1650 : 1450);
    return () => {
      clearTimeout(timer);
      anim.stop();
    };
  }, [result, isBigMoment, flipAnim]);

  if (!result) return null;

  const myBid = mySlot === 1 ? result.p1Bid : result.p2Bid;
  const oppBid = mySlot === 1 ? result.p2Bid : result.p1Bid;
  const iWon = result.winner === mySlot;
  const isTie = result.winner === 3;
  const hideRivalBid = isShadow && !isTie;

  let badgeLabel = iWon ? 'SQUARE WON!' : isTie ? 'EXACT TIE ✕' : 'OUTBID';
  let badgeColor = iWon ? theme.success : isTie ? theme.textMuted : theme.p2;

  if (isShadow) {
    if (isTie) {
      badgeLabel =
        myBid > 0
          ? (result.clashPenaltyApplied ?? 0) > 0
            ? `💣 CLASH TAX! BOTH -${result.clashPenaltyApplied}⚡`
            : `✕ CLASH! BOTH BID ${myBid}⚡`
          : 'EXACT TIE ✕';
      badgeColor = myBid > 0 ? theme.warning : theme.textMuted;
    } else if (result.surgeWon) {
      if (iWon) {
        if (result.mysteryReward === 'bid_refund') {
          badgeLabel = '💸 MYSTERY: BID REFUNDED!';
        } else if (result.mysteryReward === 'double_claim') {
          badgeLabel = '⚡⚡ MYSTERY: DOUBLE CLAIM!';
        } else if (result.mysteryReward === 'energy_siphon') {
          badgeLabel = `🧛 MYSTERY: STOLE ${result.siphonAmount ?? 15}⚡!`;
        } else if (result.mysteryReward === 'rival_shatter') {
          badgeLabel = `💥 MYSTERY: SHATTERED ${result.bonusTileCoord ?? ''}!`;
        } else {
          badgeLabel = '❓ MYSTERY: +25⚡ JACKPOT!';
        }
      } else if (result.mysteryReward === 'energy_siphon') {
        badgeLabel = `🧛 RIVAL SIPHONED ${result.siphonAmount ?? 15}⚡!`;
      } else if (result.mysteryReward === 'rival_shatter') {
        badgeLabel = `💥 RIVAL SHATTERED ${result.bonusTileCoord ?? ''}!`;
      } else {
        badgeLabel = '❓ RIVAL WON MYSTERY!';
      }
      badgeColor = theme.surge;
    } else if (Math.abs(myBid - oppBid) <= 3) {
      badgeLabel = iWon ? '⚡ CLOSE CALL! YOU WON!' : '💔 CLOSE CALL! OUTBID!';
      badgeColor = iWon ? theme.success : theme.warning;
    } else {
      badgeLabel = iWon ? '🕶️ SQUARE WON!' : '🕶️ OUTBID!';
      badgeColor = iWon ? theme.success : theme.p2;
    }
  } else if (result.tag === 'BAITED') {
    const iBaitedThem = myBid === 0 && oppBid > 0;
    badgeLabel = iBaitedThem
      ? `🔥 BAITED! ${opponentName} burned ${oppBid}⚡`
      : `💀 OUCH! BAITED FOR ${myBid}⚡`;
    badgeColor = iBaitedThem ? theme.activeBid : theme.danger;
  } else if (result.tag === 'SURGE') {
    if (result.mysteryReward === 'bid_refund') {
      badgeLabel = iWon ? '💸 MYSTERY: BID REFUNDED!' : '💸 RIVAL GOT BID REFUND!';
    } else if (result.mysteryReward === 'double_claim') {
      badgeLabel = iWon ? '⚡⚡ MYSTERY: DOUBLE CLAIM!' : '⚡⚡ RIVAL GOT DOUBLE CLAIM!';
    } else if (result.mysteryReward === 'energy_siphon') {
      badgeLabel = iWon
        ? `🧛 MYSTERY: STOLE ${result.siphonAmount ?? 15}⚡!`
        : `🧛 RIVAL SIPHONED ${result.siphonAmount ?? 15}⚡!`;
    } else if (result.mysteryReward === 'rival_shatter') {
      badgeLabel = iWon
        ? `💥 MYSTERY: SHATTERED ${result.bonusTileCoord ?? ''}!`
        : `💥 RIVAL SHATTERED ${result.bonusTileCoord ?? ''}!`;
    } else {
      badgeLabel = iWon ? '❓ MYSTERY: +25⚡ JACKPOT!' : '❓ RIVAL WON +25⚡ JACKPOT!';
    }
    badgeColor = theme.surge;
  } else if (result.centerBountyWon) {
    badgeLabel = iWon ? '🔥 CENTER BOUNTY +15⚡!' : '🔥 RIVAL TOOK CENTER +15⚡!';
    badgeColor = theme.activeBid;
  } else if (result.tag === 'BY_ONE') {
    badgeLabel = iWon ? '⚡ CLUTCH! WON BY 1!' : '💔 HEARTBREAKER — LOST BY 1!';
    badgeColor = iWon ? theme.success : theme.warning;
  } else if (result.tag === 'SNIPE') {
    badgeLabel = iWon ? '🎯 CHEAP SNIPE!' : '🎯 RIVAL SNIPED IT!';
    badgeColor = iWon ? theme.p1 : theme.p2;
  } else if (result.tag === 'CLASH') {
    badgeLabel =
      (result.clashPenaltyApplied ?? 0) > 0
        ? `💣 CLASH TAX! BOTH BID ${myBid}⚡ (-${result.clashPenaltyApplied}⚡)`
        : `✕ CLASH! BOTH BID ${myBid}⚡`;
    badgeColor = (result.clashPenaltyApplied ?? 0) > 0 ? theme.danger : theme.warning;
  }

  const scale = flipAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: isBigMoment ? [0.74, 1.09, 1] : [0.82, 1.04, 1],
  });

  const subNote = isTie
    ? (result.clashPenaltyApplied ?? 0) > 0
      ? `Square locked forever & both lost ${result.clashPenaltyApplied}⚡ extra!`
      : 'Exact tie — square locked forever'
    : result.surgeWon
      ? result.mysteryReward === 'energy_siphon'
        ? `Drained ${result.siphonAmount ?? 15}⚡ straight from rival’s tank!`
        : result.mysteryReward === 'rival_shatter' && result.bonusTileCoord
          ? `Square ${result.bonusTileCoord} was locked into ✕!`
          : isShadow && !iWon
            ? result.mysteryReward === 'double_claim' && result.bonusTileCoord
              ? `Bonus adjacent square ${result.bonusTileCoord} claimed!`
              : 'Hidden Mystery reward went to rival!'
            : result.mysteryReward === 'bid_refund'
              ? 'Winner kept the square & got their full bid back!'
              : result.mysteryReward === 'double_claim' && result.bonusTileCoord
                ? `Bonus adjacent square ${result.bonusTileCoord} claimed!`
                : '+25⚡ Energy added to winner!'
      : result.centerBountyWon
        ? 'Center square C3 awarded +15⚡ bonus Energy!'
        : isShadow
          ? `Round ${result.round} · Square ${result.coord} · Rival bid hidden`
          : `Round ${result.round} · Square ${result.coord}`;

  return (
    <Pressable onPress={dismissOnce} style={styles.backdrop}>
      <Animated.View
        style={[
          styles.card,
          {
            maxWidth: Math.min(330, layout.modalMaxWidth),
            backgroundColor: theme.surfaceElevated,
            borderColor: badgeColor,
            borderWidth: isBigMoment ? 2.5 : 2,
            transform: [{ scale }],
            opacity: flipAnim,
          },
        ]}
      >
        <Text
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          style={[styles.badge, { color: badgeColor }]}
        >
          {badgeLabel}
        </Text>
        <Text style={[styles.coord, { color: theme.textMuted }]}>{subNote}</Text>

        <View style={styles.cardsRow}>
          <View
            style={[
              styles.bidCard,
              {
                backgroundColor: theme.bg,
                borderColor: iWon ? theme.p1 : theme.border,
                borderWidth: iWon ? 2 : 1,
              },
            ]}
          >
            <Text style={[styles.cardLabel, { color: theme.p1 }]}>YOU</Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={[styles.cardValue, { color: theme.text }]}
            >
              {myBid}⚡
            </Text>
          </View>

          <Text style={[styles.vs, { color: theme.textMuted }]}>VS</Text>

          <View
            style={[
              styles.bidCard,
              {
                backgroundColor: theme.bg,
                borderColor: !iWon && !isTie ? theme.p2 : theme.border,
                borderWidth: !iWon && !isTie ? 2 : 1,
              },
            ]}
          >
            <Text style={[styles.cardLabel, { color: theme.p2 }]} numberOfLines={1}>
              {opponentName.toUpperCase()}
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={[
                styles.cardValue,
                { color: hideRivalBid ? theme.surge : theme.text },
              ]}
            >
              {hideRivalBid ? '?⚡' : `${oppBid}⚡`}
            </Text>
          </View>
        </View>
        <Text style={[styles.tapHint, { color: theme.textMuted }]}>
          Tap anywhere to continue
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.48)',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 310,
    borderRadius: 18,
    borderWidth: 2,
    padding: 18,
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 0.4,
  },
  coord: {
    fontSize: 12,
    fontWeight: '600',
  },
  cardsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 6,
    width: '100%',
  },
  bidCard: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 4,
  },
  cardLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  cardValue: {
    fontSize: 26,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  vs: {
    fontSize: 13,
    fontWeight: '800',
  },
  tapHint: {
    fontSize: 11,
    fontWeight: '600',
    opacity: 0.7,
    marginTop: 2,
  },
});
