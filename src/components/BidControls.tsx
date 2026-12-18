import React, { useRef } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppTheme } from '../theme/themes';

interface BidControlsProps {
  currentBid: number;
  myEnergy: number;
  locked: boolean;
  disabled: boolean;
  compact?: boolean;
  autoPass?: boolean;
  showClock?: boolean;
  secondsLeft?: number;
  maxSeconds?: number;
  onToggleAutoPass?: () => void;
  onChangeBid: (value: number) => void;
  onLockBid: () => void;
  theme: AppTheme;
}

export function BidControls({
  currentBid,
  myEnergy,
  locked,
  disabled,
  compact = false,
  autoPass = false,
  showClock = false,
  secondsLeft = 10,
  maxSeconds = 10,
  onToggleAutoPass,
  onChangeBid,
  onLockBid,
  theme,
}: BidControlsProps) {
  const trackWidthRef = useRef(200);
  const remainingAfter = Math.max(0, myEnergy - currentBid);
  const displaySeconds = Math.max(0, Math.min(maxSeconds, secondsLeft));
  const clockPct =
    maxSeconds > 0 ? Math.min(100, Math.max(0, (displaySeconds / maxSeconds) * 100)) : 0;
  const isUrgent = showClock && displaySeconds <= 3;
  const isWarning = showClock && displaySeconds > 3 && displaySeconds <= 5;
  const clockColor = isUrgent
    ? theme.danger
    : isWarning
      ? theme.activeBid
      : theme.p1;
  const presets = [
    { label: '0 Pass', value: 0 },
    { label: '5', value: 5 },
    { label: '12', value: 12 },
    { label: '25', value: 25 },
    { label: 'ALL IN', value: myEnergy },
  ];

  const isDisabled = locked || disabled;
  const pct =
    myEnergy > 0 ? Math.min(100, Math.max(0, (currentBid / myEnergy) * 100)) : 0;

  const updateFromTouch = (evt: GestureResponderEvent) => {
    if (isDisabled || myEnergy <= 0) return;
    const x = evt.nativeEvent.locationX;
    const ratio = Math.max(0, Math.min(1, x / Math.max(1, trackWidthRef.current)));
    onChangeBid(Math.round(ratio * myEnergy));
  };

  const handleLayout = (e: LayoutChangeEvent) => {
    trackWidthRef.current = Math.max(1, e.nativeEvent.layout.width);
  };

  // Clean zero-Energy mode: replaces dead slider/chips with Pass + 1-tap Auto-Pass
  if (myEnergy === 0 && !disabled && onToggleAutoPass) {
    return (
      <View
        style={[
          styles.card,
          compact && styles.cardCompact,
          {
            backgroundColor: theme.surface,
            borderColor: isUrgent && !locked ? theme.danger : theme.border,
          },
        ]}
      >
        {showClock && (
          <View style={[styles.clockBarTrack, { backgroundColor: theme.bg }]}>
            <View
              style={[
                styles.clockBarFill,
                { width: `${clockPct}%`, backgroundColor: clockColor },
              ]}
            />
          </View>
        )}
        <View style={styles.headerRow}>
          <Text
            numberOfLines={1}
            style={[styles.title, { color: theme.warning, flexShrink: 1 }]}
          >
            OUT OF ENERGY (0⚡)
          </Text>
          {showClock ? (
            <View
              style={[
                styles.inlineClockBadge,
                {
                  borderColor: clockColor,
                  backgroundColor: isUrgent
                    ? 'rgba(239,68,68,0.18)'
                    : isWarning
                      ? 'rgba(245,158,11,0.16)'
                      : theme.bg,
                },
              ]}
            >
              <Text style={[styles.inlineClockText, { color: clockColor }]}>
                ⏱ {displaySeconds}s
              </Text>
            </View>
          ) : (
            <Text numberOfLines={1} style={[styles.subText, { color: theme.textMuted }]}>
              Only 0⚡ pass available
            </Text>
          )}
        </View>

        <View style={styles.zeroActionsRow}>
          <Pressable
            accessibilityRole="button"
            onPress={onToggleAutoPass}
            style={({ pressed }) => [
              styles.autoPassBtn,
              compact && styles.autoPassBtnCompact,
              {
                backgroundColor: autoPass ? theme.surfaceElevated : theme.bg,
                borderColor: autoPass ? theme.surge : theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
              style={[
                styles.autoPassText,
                { color: autoPass ? theme.surge : theme.text },
              ]}
            >
              {autoPass ? '⚡ Auto-Pass: ON' : '⚡ Auto-Pass Rest'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={locked}
            onPress={onLockBid}
            style={({ pressed }) => [
              styles.zeroPassBtn,
              compact && styles.autoPassBtnCompact,
              {
                backgroundColor: locked ? theme.surfaceElevated : theme.p1,
                borderColor: locked ? theme.p1 : 'transparent',
                borderWidth: locked ? 1.5 : 0,
                opacity: pressed && !locked ? 0.82 : 1,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
              style={[
                styles.lockBtnText,
                { color: locked ? theme.p1 : theme.p1Text },
              ]}
            >
              {locked ? 'LOCKED ✓' : 'PASS (0⚡)'}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        compact && styles.cardCompact,
        {
          backgroundColor: theme.surface,
          borderColor: isUrgent && !locked ? theme.danger : theme.border,
        },
      ]}
    >
      {showClock && (
        <View style={[styles.clockBarTrack, { backgroundColor: theme.bg }]}>
          <View
            style={[
              styles.clockBarFill,
              { width: `${clockPct}%`, backgroundColor: clockColor },
            ]}
          />
        </View>
      )}
      <View style={styles.headerRow}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          style={[
            styles.title,
            { color: isUrgent && !locked ? theme.danger : theme.text, flexShrink: 1 },
          ]}
        >
          {isUrgent && !locked
            ? `⏱ HURRY! ${displaySeconds}s OR AUTO-PASS`
            : 'SECRET BID · BOTH SPEND'}
        </Text>
        <View style={styles.headerRight}>
          {showClock && (
            <View
              style={[
                styles.inlineClockBadge,
                {
                  borderColor: clockColor,
                  backgroundColor: isUrgent
                    ? 'rgba(239,68,68,0.18)'
                    : isWarning
                      ? 'rgba(245,158,11,0.16)'
                      : theme.bg,
                },
              ]}
            >
              <Text maxFontSizeMultiplier={1.15} style={[styles.inlineClockText, { color: clockColor }]}>
                ⏱ {displaySeconds}s
              </Text>
            </View>
          )}
          <Text
            numberOfLines={1}
            style={[styles.subText, { color: theme.textMuted }]}
          >
            {remainingAfter}⚡ left
          </Text>
        </View>
      </View>

      {/* Pure RN Interactive Energy Scrubber + 44pt Apple HIG -1/+1 Steppers */}
      <View style={styles.barRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Decrease bid by 1"
          hitSlop={6}
          disabled={isDisabled || currentBid <= 0}
          onPress={() => onChangeBid(Math.max(0, currentBid - 1))}
          style={({ pressed }) => [
            styles.stepBtn,
            compact && styles.stepBtnCompact,
            {
              backgroundColor: theme.bg,
              borderColor: theme.border,
              opacity: isDisabled || currentBid <= 0 ? 0.35 : pressed ? 0.7 : 1,
            },
          ]}
        >
          <Text maxFontSizeMultiplier={1.15} style={[styles.stepText, { color: theme.text }]}>
            −1
          </Text>
        </Pressable>

        <View
          onLayout={handleLayout}
          onStartShouldSetResponder={() => !isDisabled && myEnergy > 0}
          onMoveShouldSetResponder={() => !isDisabled && myEnergy > 0}
          onResponderTerminationRequest={() => false}
          onResponderGrant={updateFromTouch}
          onResponderMove={updateFromTouch}
          style={[
            styles.trackHitArea,
            compact && styles.trackHitAreaCompact,
            { opacity: isDisabled || myEnergy === 0 ? 0.45 : 1 },
          ]}
        >
          <View
            pointerEvents="none"
            style={[
              styles.track,
              { backgroundColor: theme.bg, borderColor: theme.border },
            ]}
          >
            <View
              pointerEvents="none"
              style={[
                styles.trackFill,
                { width: `${pct}%`, backgroundColor: theme.p1 },
              ]}
            />
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Increase bid by 1"
          hitSlop={6}
          disabled={isDisabled || currentBid >= myEnergy}
          onPress={() => onChangeBid(Math.min(myEnergy, currentBid + 1))}
          style={({ pressed }) => [
            styles.stepBtn,
            compact && styles.stepBtnCompact,
            {
              backgroundColor: theme.bg,
              borderColor: theme.border,
              opacity: isDisabled || currentBid >= myEnergy ? 0.35 : pressed ? 0.7 : 1,
            },
          ]}
        >
          <Text maxFontSizeMultiplier={1.15} style={[styles.stepText, { color: theme.text }]}>
            +1
          </Text>
        </Pressable>

        <View
          style={[
            styles.valueBox,
            compact && styles.valueBoxCompact,
            { backgroundColor: theme.bg, borderColor: theme.p1 },
          ]}
        >
          <Text
            maxFontSizeMultiplier={1.15}
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[styles.valueText, { color: theme.text }]}
          >
            {currentBid}
          </Text>
        </View>
      </View>

      {/* Quick Preset Chips (comfortable thumb taps across all iPhone sizes) */}
      <View style={styles.chipsRow}>
        {presets.map((p) => {
          const chipDisabled = isDisabled || p.value > myEnergy;
          const selected = currentBid === p.value && !chipDisabled;
          return (
            <Pressable
              key={p.label}
              accessibilityRole="button"
              hitSlop={4}
              disabled={chipDisabled}
              onPress={() => onChangeBid(p.value)}
              style={({ pressed }) => [
                styles.chip,
                compact && styles.chipCompact,
                {
                  backgroundColor: selected ? theme.surfaceElevated : theme.bg,
                  borderColor: selected ? theme.p1 : theme.border,
                  opacity: chipDisabled ? 0.35 : pressed ? 0.72 : 1,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
                maxFontSizeMultiplier={1.15}
                style={[
                  styles.chipText,
                  { color: selected ? theme.p1 : theme.text },
                ]}
              >
                {p.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Primary Lock CTA with Tactile 3D Game Depth */}
      <Pressable
        accessibilityRole="button"
        disabled={isDisabled}
        onPress={onLockBid}
        style={({ pressed }) => [
          styles.lockBtn,
          compact && styles.lockBtnCompact,
          {
            backgroundColor: locked ? theme.surfaceElevated : theme.p1,
            borderColor: locked ? theme.p1 : 'transparent',
            borderWidth: locked ? 1.5 : 0,
            borderBottomColor: locked
              ? theme.p1
              : theme.isDark
                ? '#0284C7'
                : '#0369A1',
            borderBottomWidth: locked ? 1.5 : pressed && !isDisabled ? 2 : 4,
            transform: [{ translateY: !locked && pressed && !isDisabled ? 2 : 0 }],
            opacity: disabled && !locked ? 0.45 : 1,
          },
        ]}
      >
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
          style={[
            styles.lockBtnText,
            { color: locked ? theme.p1 : theme.p1Text },
          ]}
        >
          {locked
            ? showClock
              ? `LOCKED ✓  WAITING FOR RIVAL (${displaySeconds}s)`
              : 'LOCKED ✓  WAITING FOR RIVAL...'
            : currentBid === 0
              ? showClock && displaySeconds <= 5
                ? `PASS ROUND (0 ⚡) · ${displaySeconds}s`
                : 'PASS ROUND (BID 0 ⚡)'
              : showClock && displaySeconds <= 5
                ? `LOCK BID (${currentBid} ⚡) · ${displaySeconds}s`
                : `LOCK SECRET BID (${currentBid} ⚡)`}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 12,
    gap: 10,
    overflow: 'hidden',
  },
  cardCompact: {
    borderRadius: 14,
    padding: 10,
    gap: 7,
  },
  clockBarTrack: {
    height: 5,
    borderRadius: 999,
    overflow: 'hidden',
    width: '100%',
  },
  clockBarFill: {
    height: '100%',
    borderRadius: 999,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  inlineClockBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 7,
    borderWidth: 1.2,
  },
  inlineClockText: {
    fontSize: 12,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  title: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  subText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnCompact: {
    width: 40,
    height: 40,
    borderRadius: 10,
  },
  stepText: {
    fontSize: 14,
    fontWeight: '800',
  },
  trackHitArea: {
    flex: 1,
    height: 44,
    justifyContent: 'center',
  },
  trackHitAreaCompact: {
    height: 40,
  },
  track: {
    height: 16,
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: 999,
  },
  valueBox: {
    width: 52,
    height: 44,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  valueBoxCompact: {
    width: 48,
    height: 40,
    borderRadius: 10,
  },
  valueText: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  chip: {
    flex: 1,
    minHeight: 42,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipCompact: {
    minHeight: 38,
    borderRadius: 9,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '800',
  },
  lockBtn: {
    minHeight: 52,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockBtnCompact: {
    minHeight: 46,
    paddingVertical: 11,
    borderRadius: 12,
  },
  lockBtnText: {
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  zeroActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  autoPassBtn: {
    flex: 1.2,
    minHeight: 50,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zeroPassBtn: {
    flex: 1,
    minHeight: 50,
    paddingHorizontal: 10,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  autoPassBtnCompact: {
    minHeight: 44,
  },
  autoPassText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
