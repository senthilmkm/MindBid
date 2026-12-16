import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { QUICK_REACTIONS, QuickReactionId } from '../engine';
import { AppTheme } from '../theme/themes';

interface ReactionBarProps {
  onSend: (reactionId: QuickReactionId) => void;
  compact?: boolean;
  theme: AppTheme;
}

export function ReactionBar({ onSend, compact = false, theme }: ReactionBarProps) {
  const [cooldown, setCooldown] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handlePress = (id: QuickReactionId) => {
    if (cooldown) return;
    setCooldown(true);
    onSend(id);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setCooldown(false);
    }, 3000);
  };

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.scroller}
      contentContainerStyle={styles.row}
    >
      {QUICK_REACTIONS.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          hitSlop={6}
          disabled={cooldown}
          onPress={() => handlePress(item.id)}
          style={({ pressed }) => [
            styles.chip,
            compact && styles.chipCompact,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              opacity: cooldown ? 0.45 : pressed ? 0.72 : 1,
            },
          ]}
        >
          <Text maxFontSizeMultiplier={1.15} style={[styles.label, { color: theme.textMuted }]}>
            {item.label}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroller: {
    flexGrow: 0,
  },
  row: {
    gap: 8,
    paddingVertical: 2,
    alignItems: 'center',
  },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipCompact: {
    minHeight: 32,
    paddingHorizontal: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
});
