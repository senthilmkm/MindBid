import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { RankTier } from '../engine';
import { AppTheme } from '../theme/themes';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

/**
 * Miniature animated 5x5 tactical board emblem that immediately communicates
 * MindBid's "blind-bid 4-in-a-row" game identity on the Home lobby & Paywall.
 */
const MINI_PATTERN: readonly ('p1' | 'p2' | 'bid' | 'bonus' | 'tie' | 'empty')[] = [
  'empty', 'p2',    'empty', 'empty', 'empty',
  'empty', 'p1',    'p2',    'bonus', 'empty',
  'p2',    'empty', 'p1',    'bid',   'empty',
  'empty', 'tie',   'empty', 'p1',    'p2',
  'empty', 'empty', 'empty', 'empty', 'p1',
];

export function MiniBoardEmblem({
  theme,
  size = 86,
}: {
  theme: AppTheme;
  size?: number;
}) {
  const pulse = useRef(new Animated.Value(0.65)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 800,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(pulse, {
          toValue: 0.55,
          duration: 800,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  const gap = 3;
  const pad = 5;
  const cellSize = Math.floor((size - pad * 2 - gap * 4) / 5);

  return (
    <View
      pointerEvents="none"
      style={[
        styles.miniFrame,
        {
          width: size,
          height: size,
          padding: pad,
          gap,
          backgroundColor: theme.bg,
          borderColor: theme.border,
        },
      ]}
    >
      {[0, 1, 2, 3, 4].map((r) => (
        <View key={r} style={[styles.miniRow, { gap }]}>
          {[0, 1, 2, 3, 4].map((c) => {
            const cell = MINI_PATTERN[r * 5 + c];
            const isBid = cell === 'bid';
            const bg =
              cell === 'p1'
                ? theme.p1
                : cell === 'p2'
                  ? theme.p2
                  : cell === 'bid'
                    ? theme.activeBid
                    : cell === 'bonus'
                      ? theme.surge
                      : cell === 'tie'
                        ? theme.tieBg
                        : theme.surfaceElevated;

            if (isBid) {
              return (
                <Animated.View
                  key={c}
                  style={[
                    styles.miniCell,
                    {
                      width: cellSize,
                      height: cellSize,
                      backgroundColor: bg,
                      opacity: pulse,
                    },
                  ]}
                />
              );
            }

            return (
              <View
                key={c}
                style={[
                  styles.miniCell,
                  {
                    width: cellSize,
                    height: cellSize,
                    backgroundColor: bg,
                    opacity: cell === 'empty' ? 0.5 : 0.95,
                  },
                ]}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

/**
 * Tactile 3D game CTA button with bottom bevel depth that physically depresses on press.
 */
export function TactileButton({
  label,
  icon,
  bgColor,
  lipColor,
  textColor,
  disabled = false,
  compact = false,
  onPress,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  bgColor: string;
  lipColor: string;
  textColor: string;
  disabled?: boolean;
  compact?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tactileBtn,
        compact && styles.tactileBtnCompact,
        {
          backgroundColor: bgColor,
          borderBottomColor: lipColor,
          borderBottomWidth: pressed && !disabled ? 2 : 4,
          transform: [{ translateY: pressed && !disabled ? 2 : 0 }],
          opacity: disabled ? 0.55 : 1,
        },
      ]}
    >
      {icon && (
        <Ionicons
          name={icon}
          size={compact ? 17 : 19}
          color={textColor}
          style={{ marginRight: 7 }}
        />
      )}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.82}
        style={[
          styles.tactileLabel,
          compact && styles.tactileLabelCompact,
          { color: textColor },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Metallic Rank Shield emblem for Bronze -> Master tiers.
 */
export function RankCrest({
  tier,
  size = 48,
  bgColor,
}: {
  tier: RankTier;
  size?: number;
  bgColor: string;
}) {
  const iconName: keyof typeof Ionicons.glyphMap =
    tier.name === 'Master'
      ? 'trophy'
      : tier.name === 'Platinum'
        ? 'diamond'
        : tier.name === 'Gold'
          ? 'star'
          : tier.name === 'Silver'
            ? 'shield-checkmark'
            : 'shield';

  return (
    <View
      style={[
        styles.crest,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.3),
          borderColor: tier.color,
          backgroundColor: bgColor,
        },
      ]}
    >
      <Ionicons name={iconName} size={Math.round(size * 0.52)} color={tier.color} />
    </View>
  );
}

/**
 * Animated dual-ring pulsing radar for online matchmaking.
 */
export function ArenaRadar({ theme }: { theme: AppTheme }) {
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop1 = Animated.loop(
      Animated.timing(ring1, {
        toValue: 1,
        duration: 1800,
        useNativeDriver: USE_NATIVE_DRIVER,
      })
    );
    const loop2 = Animated.loop(
      Animated.sequence([
        Animated.delay(900),
        Animated.timing(ring2, {
          toValue: 1,
          duration: 1800,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    loop1.start();
    loop2.start();
    return () => {
      loop1.stop();
      loop2.stop();
    };
  }, [ring1, ring2]);

  const makeRingStyle = (val: Animated.Value) => ({
    transform: [
      {
        scale: val.interpolate({
          inputRange: [0, 1],
          outputRange: [0.6, 1.55],
        }),
      },
    ],
    opacity: val.interpolate({
      inputRange: [0, 0.25, 1],
      outputRange: [0.7, 0.45, 0],
    }),
  });

  return (
    <View style={styles.radarWrap}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.radarRing,
          { borderColor: theme.p1 },
          makeRingStyle(ring1),
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.radarRing,
          { borderColor: theme.activeBid },
          makeRingStyle(ring2),
        ]}
      />
      <View
        style={[
          styles.radarCore,
          { backgroundColor: theme.surfaceElevated, borderColor: theme.p1 },
        ]}
      >
        <Ionicons name="flash" size={34} color={theme.activeBid} />
      </View>
    </View>
  );
}

interface ConfettiPiece {
  xPercent: number;
  drift: number;
  delay: number;
  duration: number;
  sizeW: number;
  sizeH: number;
  spin: string;
  colorIndex: number;
}

const CONFETTI_PIECES: readonly ConfettiPiece[] = [
  { xPercent: 8,  drift: -18, delay: 0,   duration: 1900, sizeW: 8,  sizeH: 14, spin: '260deg',  colorIndex: 0 },
  { xPercent: 14, drift: 22,  delay: 110, duration: 2100, sizeW: 10, sizeH: 7,  spin: '-310deg', colorIndex: 1 },
  { xPercent: 20, drift: -12, delay: 50,  duration: 1850, sizeW: 7,  sizeH: 12, spin: '220deg',  colorIndex: 2 },
  { xPercent: 26, drift: 16,  delay: 190, duration: 2200, sizeW: 9,  sizeH: 9,  spin: '-240deg', colorIndex: 3 },
  { xPercent: 32, drift: -24, delay: 30,  duration: 1950, sizeW: 11, sizeH: 6,  spin: '340deg',  colorIndex: 4 },
  { xPercent: 38, drift: 14,  delay: 150, duration: 2050, sizeW: 8,  sizeH: 13, spin: '-290deg', colorIndex: 5 },
  { xPercent: 44, drift: -16, delay: 70,  duration: 1800, sizeW: 10, sizeH: 8,  spin: '280deg',  colorIndex: 0 },
  { xPercent: 49, drift: 20,  delay: 0,   duration: 2150, sizeW: 7,  sizeH: 14, spin: '-330deg', colorIndex: 1 },
  { xPercent: 54, drift: -20, delay: 130, duration: 1900, sizeW: 9,  sizeH: 7,  spin: '300deg',  colorIndex: 2 },
  { xPercent: 60, drift: 18,  delay: 40,  duration: 2000, sizeW: 8,  sizeH: 12, spin: '-260deg', colorIndex: 3 },
  { xPercent: 66, drift: -14, delay: 170, duration: 2250, sizeW: 11, sizeH: 7,  spin: '250deg',  colorIndex: 4 },
  { xPercent: 72, drift: 24,  delay: 80,  duration: 1850, sizeW: 7,  sizeH: 13, spin: '-300deg', colorIndex: 5 },
  { xPercent: 78, drift: -18, delay: 20,  duration: 2100, sizeW: 9,  sizeH: 9,  spin: '320deg',  colorIndex: 0 },
  { xPercent: 84, drift: 15,  delay: 140, duration: 1950, sizeW: 10, sizeH: 6,  spin: '-270deg', colorIndex: 1 },
  { xPercent: 90, drift: -22, delay: 60,  duration: 2050, sizeW: 8,  sizeH: 13, spin: '290deg',  colorIndex: 2 },
  { xPercent: 24, drift: -26, delay: 260, duration: 2200, sizeW: 8,  sizeH: 11, spin: '350deg',  colorIndex: 1 },
  { xPercent: 42, drift: 26,  delay: 220, duration: 2150, sizeW: 9,  sizeH: 7,  spin: '-340deg', colorIndex: 3 },
  { xPercent: 58, drift: -24, delay: 290, duration: 2300, sizeW: 7,  sizeH: 12, spin: '280deg',  colorIndex: 0 },
  { xPercent: 76, drift: 20,  delay: 240, duration: 2100, sizeW: 10, sizeH: 7,  spin: '-250deg', colorIndex: 4 },
  { xPercent: 16, drift: 12,  delay: 320, duration: 2250, sizeW: 8,  sizeH: 10, spin: '310deg',  colorIndex: 2 },
];

/**
 * Celebratory confetti burst shown over the Victory modal.
 * Pure RN Animated with pointerEvents="none" so it never blocks taps.
 */
export function VictoryConfetti({ theme }: { theme: AppTheme }) {
  const anims = useRef(CONFETTI_PIECES.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const animations = anims.map((val, idx) => {
      val.setValue(0);
      const piece = CONFETTI_PIECES[idx];
      return Animated.sequence([
        Animated.delay(piece.delay),
        Animated.timing(val, {
          toValue: 1,
          duration: piece.duration,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]);
    });
    const parallel = Animated.parallel(animations);
    parallel.start();
    return () => parallel.stop();
  }, [anims]);

  const palette = [
    theme.p1,
    theme.activeBid,
    theme.success,
    theme.surge,
    theme.p2,
    '#FFFFFF',
  ];

  return (
    <View pointerEvents="none" style={styles.confettiLayer}>
      {CONFETTI_PIECES.map((piece, idx) => {
        const progress = anims[idx];
        const translateY = progress.interpolate({
          inputRange: [0, 1],
          outputRange: [-24, 520],
        });
        const translateX = progress.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [0, piece.drift, piece.drift * 1.4],
        });
        const rotate = progress.interpolate({
          inputRange: [0, 1],
          outputRange: ['0deg', piece.spin],
        });
        const opacity = progress.interpolate({
          inputRange: [0, 0.08, 0.78, 1],
          outputRange: [0, 1, 0.95, 0],
        });

        return (
          <Animated.View
            key={idx}
            style={[
              styles.confettiPiece,
              {
                left: `${piece.xPercent}%`,
                width: piece.sizeW,
                height: piece.sizeH,
                backgroundColor: palette[piece.colorIndex % palette.length],
                opacity,
                transform: [{ translateY }, { translateX }, { rotate }],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

/**
 * Spring-pop + subtle pulsing halo for the Victory trophy crest.
 */
export function VictoryCrest({
  icon,
  color,
  bgColor,
  celebrate,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  bgColor: string;
  celebrate: boolean;
}) {
  const scaleAnim = useRef(new Animated.Value(celebrate ? 0.55 : 1)).current;
  const haloAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!celebrate) {
      scaleAnim.setValue(1);
      return;
    }
    scaleAnim.setValue(0.55);
    const spring = Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 4,
      tension: 150,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    const haloLoop = Animated.loop(
      Animated.timing(haloAnim, {
        toValue: 1,
        duration: 1600,
        useNativeDriver: USE_NATIVE_DRIVER,
      })
    );
    spring.start();
    haloLoop.start();
    return () => {
      spring.stop();
      haloLoop.stop();
    };
  }, [celebrate, scaleAnim, haloAnim]);

  return (
    <View style={styles.victoryCrestWrap}>
      {celebrate && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.victoryHalo,
            {
              borderColor: color,
              transform: [
                {
                  scale: haloAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.92, 1.55],
                  }),
                },
              ],
              opacity: haloAnim.interpolate({
                inputRange: [0, 0.3, 1],
                outputRange: [0.7, 0.4, 0],
              }),
            },
          ]}
        />
      )}
      <Animated.View
        style={[
          styles.victoryCrestCircle,
          {
            backgroundColor: bgColor,
            borderColor: color,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        <Ionicons name={icon} size={30} color={color} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  miniFrame: {
    borderRadius: 12,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  miniRow: {
    flexDirection: 'row',
  },
  miniCell: {
    borderRadius: 3,
  },
  tactileBtn: {
    minHeight: 52,
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tactileBtnCompact: {
    minHeight: 46,
    paddingVertical: 10,
    borderRadius: 12,
  },
  tactileLabel: {
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  tactileLabelCompact: {
    fontSize: 14,
  },
  crest: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarWrap: {
    width: 136,
    height: 136,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarRing: {
    position: 'absolute',
    width: 86,
    height: 86,
    borderRadius: 999,
    borderWidth: 2.5,
  },
  radarCore: {
    width: 76,
    height: 76,
    borderRadius: 999,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confettiLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    zIndex: 50,
  },
  confettiPiece: {
    position: 'absolute',
    top: 0,
    borderRadius: 2.5,
  },
  victoryCrestWrap: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  victoryHalo: {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: 999,
    borderWidth: 2.5,
  },
  victoryCrestCircle: {
    width: 60,
    height: 60,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
