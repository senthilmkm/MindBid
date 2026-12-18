import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getShadowEnergyGauge } from '../engine';
import { AppTheme } from '../theme/themes';

interface PlayerHudProps {
  myName: string;
  myEnergy: number;
  myTiles: number;
  myLocked: boolean;
  opponentName: string;
  opponentEnergy: number;
  opponentTiles: number;
  opponentLocked: boolean;
  hideOpponentEnergy?: boolean;
  compact?: boolean;
  theme: AppTheme;
}

export function PlayerHud({
  myName,
  myEnergy,
  myTiles,
  myLocked,
  opponentName,
  opponentEnergy,
  opponentTiles,
  opponentLocked,
  hideOpponentEnergy = false,
  compact = false,
  theme,
}: PlayerHudProps) {
  const shadowGauge = hideOpponentEnergy
    ? getShadowEnergyGauge(opponentEnergy)
    : null;
  const shadowGaugeColor =
    shadowGauge?.level === 'high'
      ? theme.surge
      : shadowGauge?.level === 'mid'
        ? theme.activeBid
        : shadowGauge?.level === 'low'
          ? theme.danger
          : theme.textMuted;
  return (
    <View style={styles.row}>
      {/* You */}
      <View
        style={[
          styles.card,
          compact && styles.cardCompact,
          {
            backgroundColor: theme.surface,
            borderColor: myLocked ? theme.p1 : theme.border,
          },
        ]}
      >
        <View style={styles.topLine}>
          <View style={styles.nameWrap}>
            <Text style={[styles.dot, { color: theme.p1 }]}>●</Text>
            <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
              {myName}
            </Text>
          </View>
          {myLocked && (
            <View style={[styles.pill, { backgroundColor: theme.p1 }]}>
              <Text
                maxFontSizeMultiplier={1.1}
                style={[styles.pillText, { color: theme.p1Text }]}
              >
                LOCKED
              </Text>
            </View>
          )}
        </View>
        <View style={styles.bottomLine}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            style={[styles.energy, compact && styles.energyCompact, { color: theme.text }]}
          >
            {myEnergy}⚡
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
            style={[styles.tiles, { color: theme.textMuted, flexShrink: 1 }]}
          >
            {myTiles} {myTiles === 1 ? 'square' : 'squares'}
          </Text>
        </View>
      </View>

      {/* Opponent */}
      <View
        style={[
          styles.card,
          compact && styles.cardCompact,
          {
            backgroundColor: theme.surface,
            borderColor: opponentLocked ? theme.p2 : theme.border,
          },
        ]}
      >
        <View style={styles.topLine}>
          <View style={styles.nameWrap}>
            <Text style={[styles.dot, { color: theme.p2 }]}>▲</Text>
            <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
              {opponentName}
            </Text>
          </View>
          {opponentLocked && (
            <View style={[styles.pill, { backgroundColor: theme.p2 }]}>
              <Text
                maxFontSizeMultiplier={1.1}
                style={[styles.pillText, { color: theme.p2Text }]}
              >
                LOCKED!
              </Text>
            </View>
          )}
        </View>
        <View style={styles.bottomLine}>
          {shadowGauge ? (
            <View
              accessibilityLabel={`Rival Energy ${shadowGauge.label}`}
              style={styles.shadowGaugeWrap}
            >
              <View style={styles.shadowBars}>
                {[0, 1, 2].map((barIdx) => (
                  <View
                    key={barIdx}
                    style={[
                      styles.shadowBar,
                      {
                        height: barIdx === 0 ? 7 : barIdx === 1 ? 12 : 17,
                        backgroundColor:
                          barIdx < shadowGauge.bars ? shadowGaugeColor : theme.border,
                      },
                    ]}
                  />
                ))}
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={[
                  styles.shadowLabel,
                  compact && styles.shadowLabelCompact,
                  { color: shadowGaugeColor },
                ]}
              >
                {shadowGauge.label}
              </Text>
            </View>
          ) : (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={[styles.energy, compact && styles.energyCompact, { color: theme.text }]}
            >
              {opponentEnergy}⚡
            </Text>
          )}
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
            style={[styles.tiles, { color: theme.textMuted, flexShrink: 1 }]}
          >
            {opponentTiles} {opponentTiles === 1 ? 'square' : 'squares'}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  card: {
    flex: 1,
    minWidth: 0,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 10,
    gap: 6,
  },
  cardCompact: {
    borderRadius: 12,
    paddingVertical: 7,
    paddingHorizontal: 9,
    gap: 3,
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  nameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  dot: {
    fontSize: 13,
    fontWeight: '900',
  },
  name: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  pill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    flexShrink: 0,
  },
  pillText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  bottomLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 4,
  },
  energy: {
    fontSize: 22,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  energyCompact: {
    fontSize: 19,
  },
  shadowGaugeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 24,
  },
  shadowBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2.5,
    height: 18,
  },
  shadowBar: {
    width: 5,
    borderRadius: 2,
  },
  shadowLabel: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  shadowLabelCompact: {
    fontSize: 14,
  },
  tiles: {
    fontSize: 12,
    fontWeight: '600',
  },
});
