import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useResponsiveLayout } from '../src/components/useResponsiveLayout';
import {
  buildMonthCalendarGrid,
  formatDateHeader,
  formatModeLabel,
  formatMonthYearLabel,
  getLocalDateKey,
  groupHistoryByDate,
  summarizeHistory,
} from '../src/engine';
import { useAppStore } from '../src/store/useAppStore';

function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function MatchHistoryScreen() {
  const router = useRouter();
  const { day } = useLocalSearchParams<{ day?: string }>();
  const theme = useAppStore((s) => s.getTheme());
  const matchHistory = useAppStore((s) => s.matchHistory);
  const refreshMatchHistory = useAppStore((s) => s.refreshMatchHistory);

  const todayNow = useMemo(() => new Date(), []);
  const todayKey = getLocalDateKey(todayNow);
  const [selectedDay, setSelectedDay] = useState<string>(
    day === 'today' ? todayKey : 'ALL'
  );
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calYear, setCalYear] = useState(todayNow.getFullYear());
  const [calMonth, setCalMonth] = useState(todayNow.getMonth());
  const navLockRef = useRef(false);
  const layout = useResponsiveLayout();

  useFocusEffect(
    useCallback(() => {
      void refreshMatchHistory();
    }, [refreshMatchHistory])
  );

  const groups = useMemo(() => groupHistoryByDate(matchHistory), [matchHistory]);
  const playedDateSet = useMemo(
    () => new Set(groups.map((g) => g.dateKey)),
    [groups]
  );

  const dayOptions = useMemo(() => {
    const keys = groups.map((g) => g.dateKey);
    const list = ['ALL'];
    if (!keys.includes(todayKey)) list.push(todayKey);
    for (const k of keys) list.push(k);
    if (selectedDay !== 'ALL' && !list.includes(selectedDay)) {
      list.splice(1, 0, selectedDay);
    }
    return list;
  }, [groups, todayKey, selectedDay]);

  const calendarCells = useMemo(
    () => buildMonthCalendarGrid(calYear, calMonth),
    [calYear, calMonth]
  );

  const isCurrentMonth =
    calYear === todayNow.getFullYear() && calMonth === todayNow.getMonth();

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (isCurrentMonth) return;
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const handleOpenCalendar = () => {
    if (selectedDay !== 'ALL') {
      const [y, m] = selectedDay.split('-').map(Number);
      if (Number.isFinite(y) && Number.isFinite(m) && m >= 1 && m <= 12) {
        setCalYear(y);
        setCalMonth(m - 1);
      }
    } else {
      setCalYear(todayNow.getFullYear());
      setCalMonth(todayNow.getMonth());
    }
    setCalendarOpen(true);
  };

  const filteredItems = useMemo(() => {
    if (selectedDay === 'ALL') return matchHistory;
    return matchHistory.filter((m) => m.dateKey === selectedDay);
  }, [matchHistory, selectedDay]);

  const visibleGroups = useMemo(
    () => groupHistoryByDate(filteredItems),
    [filteredItems]
  );

  const summary = useMemo(() => summarizeHistory(filteredItems), [filteredItems]);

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
          onPress={() => {
            if (navLockRef.current) return;
            navLockRef.current = true;
            if (router.canGoBack()) router.back();
            else router.replace('/');
          }}
          style={({ pressed }) => [styles.backBtn, { opacity: pressed ? 0.65 : 1 }]}
        >
          <Text style={[styles.back, { color: theme.p1 }]}>← Back</Text>
        </Pressable>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: theme.text, flexShrink: 1 }]}
        >
          Match History
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Pick a specific date"
          hitSlop={8}
          onPress={handleOpenCalendar}
          style={({ pressed }) => [
            styles.calBtn,
            {
              backgroundColor: selectedDay !== 'ALL' ? theme.surfaceElevated : theme.surface,
              borderColor: selectedDay !== 'ALL' ? theme.p1 : theme.border,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <Ionicons
            name="calendar-outline"
            size={19}
            color={selectedDay !== 'ALL' ? theme.p1 : theme.text}
          />
        </Pressable>
      </View>

      {/* Date Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[
          styles.chipsScroll,
          { maxWidth: layout.contentMaxWidth, width: '100%', alignSelf: 'center' },
        ]}
        contentContainerStyle={[styles.chipsRow, { paddingHorizontal: layout.screenPadding }]}
      >
        {dayOptions.map((key) => {
          const active = selectedDay === key;
          const label =
            key === 'ALL' ? 'All Days' : formatDateHeader(key, todayKey);
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => setSelectedDay(key)}
              style={({ pressed }) => [
                styles.dayChip,
                {
                  backgroundColor: active ? theme.p1 : theme.surface,
                  borderColor: active ? theme.p1 : theme.border,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.dayChipText,
                  { color: active ? theme.p1Text : theme.text },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Day Summary Bar */}
      <View
        style={{
          paddingHorizontal: layout.screenPadding,
          maxWidth: layout.contentMaxWidth,
          width: '100%',
          alignSelf: 'center',
        }}
      >
        <View
          style={[
            styles.summaryBar,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[styles.summaryLabel, { color: theme.textMuted, flexShrink: 1 }]}
          >
            {selectedDay === 'ALL'
              ? 'ALL GAMES'
              : formatDateHeader(selectedDay, todayKey).toUpperCase()}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.summaryNums, { color: theme.text, flexShrink: 0 }]}
          >
            {summary.total} {summary.total === 1 ? 'Game' : 'Games'} ·{' '}
            <Text style={{ color: theme.success }}>{summary.wins}W</Text> –{' '}
            <Text style={{ color: theme.danger }}>{summary.losses}L</Text>
            {summary.draws > 0 ? ` – ${summary.draws}D` : ''}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.list,
          {
            padding: layout.screenPadding,
            maxWidth: layout.contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {visibleGroups.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={[styles.emptyIcon, { backgroundColor: theme.bg, borderColor: theme.border }]}>
              <Ionicons name="flash" size={26} color={theme.activeBid} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              No Games Played {selectedDay === todayKey ? 'Today Yet' : 'on This Day'}
            </Text>
            <Text style={[styles.emptySub, { color: theme.textMuted }]}>
              Finish any Online, Friend, Daily, or Practice match and it will appear here automatically.
            </Text>
          </View>
        ) : (
          visibleGroups.map((group) => (
            <View key={group.dateKey} style={styles.groupBlock}>
              {selectedDay === 'ALL' && (
                <Text style={[styles.groupHeader, { color: theme.textMuted }]}>
                  {formatDateHeader(group.dateKey, todayKey).toUpperCase()}
                </Text>
              )}
              {group.items.map((item) => {
                const badgeColor =
                  item.outcome === 'win'
                    ? theme.success
                    : item.outcome === 'loss'
                      ? theme.danger
                      : theme.warning;
                const badgeText =
                  item.outcome === 'win'
                    ? 'WON'
                    : item.outcome === 'loss'
                      ? 'LOST'
                      : 'DRAW';

                return (
                  <View
                    key={item.id}
                    style={[
                      styles.matchCard,
                      { backgroundColor: theme.surface, borderColor: theme.border },
                    ]}
                  >
                    <View style={styles.cardTop}>
                      <View style={styles.cardLeft}>
                        <View
                          style={[
                            styles.outcomePill,
                            { borderColor: badgeColor },
                          ]}
                        >
                          <Text style={[styles.outcomeText, { color: badgeColor }]}>
                            {badgeText}
                          </Text>
                        </View>
                        <Text
                          style={[styles.opponentName, { color: theme.text }]}
                          numberOfLines={1}
                        >
                          vs {item.opponentName}
                        </Text>
                      </View>
                      <Text style={[styles.timeText, { color: theme.textMuted }]}>
                        {formatTimeShort(item.playedAt)}
                      </Text>
                    </View>

                    <View style={styles.cardMetaRow}>
                      <Text
                        numberOfLines={1}
                        style={[styles.metaText, { color: theme.textMuted, flexShrink: 1 }]}
                      >
                        {formatModeLabel(item.mode, item.isShadow)} · {item.myTiles}–{item.oppTiles}{' '}
                        squares · {item.myEnergyLeft}⚡ left
                      </Text>
                      {item.winReason === '4_in_a_row' ? (
                        <Text style={[styles.reasonTag, { color: theme.p1 }]}>
                          4-in-a-Row
                        </Text>
                      ) : item.winReason === 'forfeit' ? (
                        <Text style={[styles.reasonTag, { color: theme.textMuted }]}>
                          Forfeit
                        </Text>
                      ) : null}
                    </View>

                    {item.biggestBaitEnergy >= 8 && (
                      <Text style={[styles.baitLine, { color: theme.activeBid }]}>
                        🔥 Best 0⚡ Bait: Rival burned {item.biggestBaitEnergy}⚡
                      </Text>
                    )}
                  </View>
                );
              })}
            </View>
          ))
        )}
      </ScrollView>

      {/* Month Calendar Picker Overlay (Dots mark every date with played games) */}
      {calendarOpen && (
        <View style={styles.calBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close calendar"
            onPress={() => setCalendarOpen(false)}
            style={styles.calDismissArea}
          />
          <View
            style={[
              styles.calCard,
              {
                maxWidth: layout.modalMaxWidth,
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View style={styles.calHeader}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                hitSlop={8}
                onPress={handlePrevMonth}
                style={({ pressed }) => [
                  styles.calNavBtn,
                  { backgroundColor: theme.bg, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Ionicons name="chevron-back" size={18} color={theme.text} />
              </Pressable>
              <Text style={[styles.calMonthTitle, { color: theme.text }]}>
                {formatMonthYearLabel(calYear, calMonth)}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next month"
                disabled={isCurrentMonth}
                hitSlop={8}
                onPress={handleNextMonth}
                style={({ pressed }) => [
                  styles.calNavBtn,
                  {
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                    opacity: isCurrentMonth ? 0.3 : pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Ionicons name="chevron-forward" size={18} color={theme.text} />
              </Pressable>
            </View>

            <View style={styles.weekHeaderRow}>
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                <Text key={i} style={[styles.weekHeaderText, { color: theme.textMuted }]}>
                  {d}
                </Text>
              ))}
            </View>

            <View style={styles.calGrid}>
              {calendarCells.map((cell, idx) => {
                if (!cell.day || !cell.dateKey) {
                  return <View key={`e-${idx}`} style={styles.calCell} />;
                }
                const key = cell.dateKey;
                const isFuture = key > todayKey;
                const isSelected = selectedDay === key;
                const isToday = key === todayKey;
                const hasGames = playedDateSet.has(key);

                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    disabled={isFuture}
                    onPress={() => {
                      setSelectedDay(key);
                      setCalendarOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.calCell,
                      {
                        backgroundColor: isSelected ? theme.p1 : 'transparent',
                        borderColor: isToday && !isSelected ? theme.p1 : 'transparent',
                        borderWidth: isToday && !isSelected ? 1.5 : 0,
                        opacity: isFuture ? 0.25 : pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text
                      maxFontSizeMultiplier={1.15}
                      style={[
                        styles.calDayNum,
                        {
                          color: isSelected
                            ? theme.p1Text
                            : hasGames
                              ? theme.text
                              : theme.textMuted,
                        },
                      ]}
                    >
                      {cell.day}
                    </Text>
                    <View
                      style={[
                        styles.calDot,
                        {
                          backgroundColor: hasGames
                            ? isSelected
                              ? theme.p1Text
                              : theme.p1
                            : 'transparent',
                        },
                      ]}
                    />
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.calLegendRow}>
              <View style={[styles.calDot, { backgroundColor: theme.p1 }]} />
              <Text style={[styles.calLegendText, { color: theme.textMuted }]}>
                Dot = games played on this day
              </Text>
            </View>

            <View style={styles.calFooter}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSelectedDay('ALL');
                  setCalendarOpen(false);
                }}
                style={({ pressed }) => [
                  styles.calFooterBtn,
                  { backgroundColor: theme.bg, borderColor: theme.border, opacity: pressed ? 0.75 : 1 },
                ]}
              >
                <Text style={[styles.calFooterText, { color: theme.text }]}>
                  Show All Days
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setCalendarOpen(false)}
                style={({ pressed }) => [
                  styles.calFooterBtn,
                  { backgroundColor: theme.surfaceElevated, borderColor: theme.p1, opacity: pressed ? 0.75 : 1 },
                ]}
              >
                <Text style={[styles.calFooterText, { color: theme.p1 }]}>
                  Close
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    minHeight: 48,
  },
  backBtn: { minHeight: 44, width: 64, justifyContent: 'center' },
  back: { fontSize: 15, fontWeight: '700' },
  title: { fontSize: 18, fontWeight: '900' },
  calBtn: {
    width: 42,
    height: 42,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 22,
  },
  calBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 50,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  calDismissArea: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  calCard: {
    width: '100%',
    borderRadius: 20,
    borderWidth: 1.2,
    padding: 16,
    gap: 12,
  },
  calHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calNavBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calMonthTitle: { fontSize: 16, fontWeight: '900' },
  weekHeaderRow: {
    flexDirection: 'row',
  },
  weekHeaderText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '800',
  },
  calGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  calCell: {
    width: '14.285%',
    aspectRatio: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  calDayNum: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  calDot: { width: 5, height: 5, borderRadius: 99 },
  calLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  calLegendText: { fontSize: 11, fontWeight: '600' },
  calFooter: { flexDirection: 'row', gap: 10 },
  calFooterBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calFooterText: { fontSize: 13, fontWeight: '800' },
  chipsScroll: { flexGrow: 0, marginTop: 4 },
  chipsRow: { paddingHorizontal: 18, gap: 8, paddingVertical: 6 },
  dayChip: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayChipText: { fontSize: 12, fontWeight: '800' },
  summaryBar: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  summaryLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  summaryNums: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  list: { padding: 18, paddingBottom: 36, gap: 16 },
  emptyCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 16, fontWeight: '900', textAlign: 'center' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  groupBlock: { gap: 8 },
  groupHeader: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  matchCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    gap: 6,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  outcomePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1.5,
  },
  outcomeText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  opponentName: { fontSize: 15, fontWeight: '800', flexShrink: 1 },
  timeText: { fontSize: 12, fontWeight: '600' },
  cardMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  metaText: { fontSize: 12, fontWeight: '600' },
  reasonTag: { fontSize: 11, fontWeight: '800' },
  baitLine: { fontSize: 12, fontWeight: '700', marginTop: 2 },
});
