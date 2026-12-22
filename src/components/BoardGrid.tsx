import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
import {
  BOARD_SIZE,
  CENTER_TILE_INDEX,
  CellOwner,
  indexToCoord,
  MatchPointThreat,
  PlayerSlot,
} from '../engine';
import { AppTheme } from '../theme/themes';
import { useBoardLayout } from './useResponsiveLayout';

interface BoardGridProps {
  board: readonly CellOwner[];
  mySlot: PlayerSlot;
  activeTileIndex: number | null;
  nextTileIndex: number | null;
  surgeTileIndex: number;
  surgeConsumed: boolean;
  secondSurgeTileIndex?: number | null;
  secondSurgeConsumed?: boolean;
  centerBountyActive?: boolean;
  winLine: number[] | null;
  lastClaimedIndex: number | null;
  inspectedTileIndex?: number | null;
  matchPointThreat?: MatchPointThreat;
  hasReactionBar?: boolean;
  hasTipBox?: boolean;
  onBoardTap?: () => void;
  onCellPress?: (tileIndex: number) => void;
  theme: AppTheme;
}

export function BoardGrid({
  board,
  mySlot,
  activeTileIndex,
  nextTileIndex,
  surgeTileIndex,
  surgeConsumed,
  secondSurgeTileIndex = null,
  secondSurgeConsumed = true,
  centerBountyActive = false,
  winLine,
  lastClaimedIndex,
  inspectedTileIndex = null,
  matchPointThreat = null,
  hasReactionBar = false,
  hasTipBox = false,
  onBoardTap,
  onCellPress,
  theme,
}: BoardGridProps) {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const popAnim = useRef(new Animated.Value(1)).current;

  // Exact safe-area-aware board sizing from iPhone SE (375x667) through Pro Max (440x956) & iPad
  const {
    boardSize,
    cellGap,
    tokenFontSize,
    activeLabelSize,
    subLabelSize,
  } = useBoardLayout({ hasReactionBar, hasTipBox });

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.05,
          duration: 700,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1.0,
          duration: 700,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  useEffect(() => {
    if (lastClaimedIndex === null) return;
    popAnim.setValue(0.78);
    Animated.spring(popAnim, {
      toValue: 1,
      friction: 5,
      tension: 180,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [lastClaimedIndex, popAnim]);

  const rows = [0, 1, 2, 3, 4];
  const cols = [0, 1, 2, 3, 4];

  const boardStyle = [
    styles.container,
    {
      width: boardSize,
      backgroundColor: theme.surface,
      borderColor: theme.border,
      padding: cellGap + 2,
      gap: cellGap,
    },
  ];

  const gridRows = rows.map((r) => (
        <View key={r} style={[styles.row, { gap: cellGap }]}>
          {cols.map((c) => {
            const idx = r * BOARD_SIZE + c;
            const owner = board[idx];
            const isMine = owner === mySlot;
            const isOpp = owner !== 0 && owner !== 3 && owner !== mySlot;
            const isTie = owner === 3;
            const isActive = owner === 0 && activeTileIndex === idx;
            const isNext = owner === 0 && nextTileIndex === idx;
            const isPrimarySurge = !surgeConsumed && owner === 0 && surgeTileIndex === idx;
            const isSecondSurge =
              !secondSurgeConsumed &&
              secondSurgeTileIndex !== null &&
              owner === 0 &&
              secondSurgeTileIndex === idx;
            const isSurge = isPrimarySurge || isSecondSurge;
            const isCenterBounty =
              centerBountyActive && owner === 0 && idx === CENTER_TILE_INDEX;
            const isWinCell = winLine?.includes(idx) ?? false;
            const isJustClaimed = lastClaimedIndex === idx;
            const isInspected = inspectedTileIndex === idx;

            let bg = theme.bg;
            let borderColor = theme.border;
            let borderStyle: 'solid' | 'dashed' = 'solid';
            let borderWidth = 1.5;

            if (isMine) {
              bg = theme.p1;
              borderColor = isWinCell ? theme.activeBid : theme.p1;
              borderWidth = isWinCell ? 3.5 : 1.5;
            } else if (isOpp) {
              bg = theme.p2;
              borderColor = isWinCell ? theme.activeBid : theme.p2;
              borderWidth = isWinCell ? 3.5 : 1.5;
            } else if (isTie) {
              bg = theme.tieBg;
              borderColor = theme.border;
            } else if (isActive) {
              borderColor =
                matchPointThreat === 'opponent' || matchPointThreat === 'both'
                  ? theme.danger
                  : matchPointThreat === 'mine'
                    ? theme.success
                    : isSurge
                      ? theme.surge
                      : theme.activeBid;
              borderWidth = matchPointThreat ? 3 : 2.5;
            } else if (isNext) {
              borderColor = theme.textMuted;
              borderStyle = 'dashed';
              borderWidth = 2;
            } else if (isSurge) {
              borderColor = theme.surge;
              borderWidth = 1.5;
            }

            if (isInspected) {
              borderColor = theme.activeBid;
              borderStyle = 'solid';
              borderWidth = 3;
            }

            const transform =
              isActive || isInspected || isWinCell
                ? [{ scale: pulseAnim }]
                : isJustClaimed
                  ? [{ scale: popAnim }]
                  : undefined;

            const cellView = (
              <Animated.View
                key={idx}
                style={[
                  styles.cell,
                  {
                    backgroundColor: bg,
                    borderColor,
                    borderStyle,
                    borderWidth,
                    ...(transform ? { transform } : {}),
                  },
                ]}
              >
                {isMine && (
                  <Text
                    maxFontSizeMultiplier={1.1}
                    style={[styles.token, { fontSize: tokenFontSize, color: theme.p1Text }]}
                  >
                    ●
                  </Text>
                )}
                {isOpp && (
                  <Text
                    maxFontSizeMultiplier={1.1}
                    style={[styles.token, { fontSize: tokenFontSize, color: theme.p2Text }]}
                  >
                    ▲
                  </Text>
                )}
                {isTie && (
                  <Text
                    maxFontSizeMultiplier={1.1}
                    style={[
                      styles.tieToken,
                      { fontSize: Math.max(13, tokenFontSize - 4), color: theme.tieText },
                    ]}
                  >
                    ✕
                  </Text>
                )}
                {owner === 0 && isActive && (
                  <View style={styles.activeLabelWrap}>
                    <Text
                      maxFontSizeMultiplier={1.1}
                      style={[
                        styles.activeLabel,
                        {
                          fontSize: activeLabelSize,
                          color:
                            matchPointThreat === 'opponent' || matchPointThreat === 'both'
                              ? theme.danger
                              : matchPointThreat === 'mine'
                                ? theme.success
                                : isSurge
                                  ? theme.surge
                                  : theme.activeBid,
                        },
                      ]}
                    >
                      BID
                    </Text>
                    {isSurge && (
                      <Text
                        maxFontSizeMultiplier={1.05}
                        style={[styles.surgeSub, { fontSize: subLabelSize, color: theme.surge }]}
                      >
                        ?
                      </Text>
                    )}
                  </View>
                )}
                {owner === 0 && !isActive && isNext && (
                  <View style={styles.activeLabelWrap}>
                    <Text
                      maxFontSizeMultiplier={1.05}
                      style={[styles.nextLabel, { fontSize: subLabelSize, color: theme.textMuted }]}
                    >
                      NEXT
                    </Text>
                    {isSurge && (
                      <Text
                        maxFontSizeMultiplier={1.05}
                        style={[styles.surgeSub, { fontSize: subLabelSize, color: theme.surge }]}
                      >
                        ?
                      </Text>
                    )}
                  </View>
                )}
                {owner === 0 && !isActive && !isNext && isSurge && (
                  <Text
                    maxFontSizeMultiplier={1.1}
                    style={[
                      styles.surgeOnly,
                      { fontSize: Math.max(15, tokenFontSize - 3), color: theme.surge },
                    ]}
                  >
                    ?
                  </Text>
                )}
                {owner === 0 && !isActive && !isNext && !isSurge && isCenterBounty && (
                  <Text
                    maxFontSizeMultiplier={1.05}
                    style={[styles.surgeSub, { fontSize: subLabelSize, color: theme.activeBid }]}
                  >
                    +15⚡
                  </Text>
                )}
                {owner === 0 && !isActive && !isNext && !isSurge && !isCenterBounty && (
                  <Text
                    maxFontSizeMultiplier={1.05}
                    style={[styles.coordLabel, { fontSize: subLabelSize, color: theme.textMuted }]}
                  >
                    {indexToCoord(idx)}
                  </Text>
                )}
              </Animated.View>
            );

            if (onCellPress) {
              return (
                <Pressable
                  key={idx}
                  accessibilityRole="button"
                  onPress={() => onCellPress(idx)}
                  style={styles.cellPressWrap}
                >
                  {cellView}
                </Pressable>
              );
            }

            return cellView;
          })}
        </View>
      ));

  if (onBoardTap) {
    return (
      <Pressable onPress={onBoardTap} style={boardStyle}>
        {gridRows}
      </Pressable>
    );
  }

  return <View style={boardStyle}>{gridRows}</View>;
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'center',
    borderRadius: 16,
    borderWidth: 1,
  },
  row: {
    flexDirection: 'row',
  },
  cellPressWrap: {
    flex: 1,
  },
  cell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  token: {
    fontWeight: '800',
  },
  tieToken: {
    fontSize: 16,
    fontWeight: '700',
  },
  activeLabelWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeLabel: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  nextLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  surgeSub: {
    fontSize: 9,
    fontWeight: '800',
    marginTop: 1,
  },
  surgeOnly: {
    fontSize: 10,
    fontWeight: '800',
  },
  coordLabel: {
    fontSize: 10,
    fontWeight: '600',
    opacity: 0.38,
  },
});
