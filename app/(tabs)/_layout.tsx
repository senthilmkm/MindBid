import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDailyDateKey } from '../../src/engine';
import { useAppStore } from '../../src/store/useAppStore';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const theme = useAppStore((s) => s.getTheme());
  const activeCount = useAppStore((s) => s.activeOnlineMatches.length);
  const dailyCompletedKey = useAppStore((s) => s.dailyCompletedKey);
  const dailyReady = dailyCompletedKey !== getDailyDateKey();

  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.p1,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          borderTopWidth: 1,
          height: 58 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '800',
          marginTop: 2,
        },
        tabBarAllowFontScaling: false,
        tabBarItemStyle: {
          minHeight: 48,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Play',
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? 'flash' : 'flash-outline'}
              size={22}
              color={focused ? theme.p1 : theme.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="daily"
        options={{
          title: 'Daily',
          tabBarBadge: dailyReady ? '•' : undefined,
          tabBarBadgeStyle: {
            backgroundColor: theme.surge,
            color: '#04121D',
            fontSize: 10,
            minWidth: 14,
            height: 14,
            lineHeight: 13,
          },
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? 'trophy' : 'trophy-outline'}
              size={22}
              color={focused ? theme.p1 : theme.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="friends"
        options={{
          title: 'Friends',
          tabBarBadge: activeCount > 0 ? activeCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: theme.p2,
            color: '#FFFFFF',
            fontSize: 11,
            fontWeight: '800',
          },
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? 'people' : 'people-outline'}
              size={22}
              color={focused ? theme.p1 : theme.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? 'shield-checkmark' : 'shield-outline'}
              size={22}
              color={focused ? theme.p1 : theme.textMuted}
            />
          ),
        }}
      />
    </Tabs>
  );
}
