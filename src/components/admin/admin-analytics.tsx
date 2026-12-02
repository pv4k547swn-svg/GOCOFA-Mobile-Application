import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { Text } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import type { AdminAnalytics } from '@/lib/admin-api';

const colors = {
  blue: '#123C91',
  blueLight: '#4F79D8',
  bluePale: '#8EACEF',
  dark: '#17243A',
  muted: '#68758A',
  border: '#E4EAF2',
  track: '#EEF2F8',
  white: '#FFFFFF',
};

const roleLabels = {
  user: 'Users',
  agent: 'Buying agents',
  field_officer: 'Field officers',
} as const;
const roleOrder = ['user', 'agent', 'field_officer'] as const;
const roleColors = [colors.blue, colors.blueLight, colors.bluePale] as const;

export function AdminAnalyticsPanel({ analytics }: { analytics: AdminAnalytics }) {
  const entrance = useRef(new Animated.Value(0)).current;
  const totalAccounts = Object.values(analytics.roleCounts).reduce(
    (total, count) => total + count,
    0,
  );
  const maximumMonthlyRegistrations = Math.max(
    1,
    ...analytics.monthlyRegistrations.map((month) => month.count),
  );
  const maximumRoleCount = Math.max(1, ...Object.values(analytics.roleCounts));
  const statCards = [
    { label: 'Managed accounts', value: totalAccounts, icon: 'account-group', color: colors.blue },
    { label: 'Users', value: analytics.roleCounts.user, icon: 'account', color: colors.blueLight },
    {
      label: 'Buying agents',
      value: analytics.roleCounts.agent,
      icon: 'account-tie',
      color: '#B36A17',
    },
    {
      label: 'Field officers',
      value: analytics.roleCounts.field_officer,
      icon: 'badge-account',
      color: '#16806B',
    },
  ] as const;

  useEffect(() => {
    entrance.setValue(0);
    const animation = Animated.timing(entrance, {
      toValue: 1,
      duration: 460,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [analytics, entrance]);

  const entranceStyle = {
    opacity: entrance,
    transform: [
      {
        translateY: entrance.interpolate({
          inputRange: [0, 1],
          outputRange: [16, 0],
        }),
      },
    ],
  };

  return (
    <Animated.View style={[styles.container, entranceStyle]}>
      <View style={styles.sectionHeading}>
        <View>
          <Text style={styles.sectionTitle}>Analytics overview</Text>
          <Text style={styles.sectionSubtitle}>Live account directory metrics</Text>
        </View>
        <View style={styles.liveBadge}>
          <View style={styles.liveDot} />
          <Text style={styles.liveLabel}>LIVE</Text>
        </View>
      </View>

      <View style={styles.statsGrid}>
        {statCards.map((card) => (
          <View key={card.label} style={styles.statCard}>
            <View style={[styles.statIcon, { backgroundColor: `${card.color}14` }]}>
              <MaterialDesignIcons color={card.color} name={card.icon} size={20} />
            </View>
            <Text style={styles.statValue}>{card.value.toLocaleString()}</Text>
            <Text numberOfLines={1} style={styles.statLabel}>
              {card.label}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.chartCard}>
        <View style={styles.chartHeading}>
          <View>
            <Text style={styles.chartTitle}>Registration activity</Text>
            <Text style={styles.chartSubtitle}>New accounts · last 6 months</Text>
          </View>
          <MaterialDesignIcons color={colors.blue} name="chart-box-outline" size={22} />
        </View>
        <View accessibilityLabel="Monthly new account registrations" style={styles.monthChart}>
          {analytics.monthlyRegistrations.map((item) => {
            const height =
              item.count === 0
                ? 2
                : Math.max(8, (item.count / maximumMonthlyRegistrations) * 92);

            return (
              <View key={item.month} style={styles.monthColumn}>
                <Text style={styles.barValue}>{item.count}</Text>
                <View style={styles.monthTrack}>
                  <AnimatedBar height={height} />
                </View>
                <Text style={styles.monthLabel}>{formatMonth(item.month)}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.chartCard}>
        <View style={styles.chartHeading}>
          <View>
            <Text style={styles.chartTitle}>Accounts by role</Text>
            <Text style={styles.chartSubtitle}>Current registered accounts</Text>
          </View>
          <MaterialDesignIcons color={colors.blue} name="account-multiple-outline" size={22} />
        </View>
        <View accessibilityLabel="Current accounts by role" style={styles.roleChart}>
          {roleOrder.map((role, index) => {
            const count = analytics.roleCounts[role];
            const width = count === 0 ? 0 : (count / maximumRoleCount) * 100;
            const color = roleColors[index];

            return (
              <View key={role} style={styles.roleRow}>
                <View style={styles.roleTextRow}>
                  <Text style={styles.roleLabel}>{roleLabels[role]}</Text>
                  <Text style={styles.roleCount}>{count.toLocaleString()}</Text>
                </View>
                <View style={styles.roleTrack}>
                  <AnimatedBar color={color} horizontal width={width} />
                </View>
              </View>
            );
          })}
        </View>
      </View>
    </Animated.View>
  );
}

function AnimatedBar({
  color = colors.blue,
  height = 0,
  horizontal = false,
  width = 0,
}: {
  color?: string;
  height?: number;
  horizontal?: boolean;
  width?: number;
}) {
  const size = useRef(new Animated.Value(0)).current;
  const animatedWidth = size.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  useEffect(() => {
    const animation = Animated.timing(size, {
      toValue: horizontal ? width : height,
      duration: 600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [height, horizontal, size, width]);

  return (
    <Animated.View
      style={[
        styles.bar,
        { backgroundColor: color },
        horizontal ? { width: animatedWidth } : { height: size },
      ]}
    />
  );
}

function formatMonth(month: string) {
  const [year, value] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en', { month: 'short' }).format(
    new Date(year, value - 1, 1),
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    marginBottom: 22,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: colors.dark,
    fontSize: 20,
    fontWeight: '700',
  },
  sectionSubtitle: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#EAF7F1',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#1A9A66',
  },
  liveLabel: {
    color: '#18794E',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statCard: {
    width: '48%',
    minHeight: 126,
    flexGrow: 1,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  statIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
  },
  statValue: {
    marginTop: 9,
    color: colors.dark,
    fontSize: 24,
    fontWeight: '800',
  },
  statLabel: {
    marginTop: 2,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  chartCard: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chartHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  chartTitle: {
    color: colors.dark,
    fontSize: 16,
    fontWeight: '700',
  },
  chartSubtitle: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
  },
  monthChart: {
    height: 142,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 8,
  },
  monthColumn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  barValue: {
    marginBottom: 5,
    color: colors.muted,
    fontSize: 10,
    fontWeight: '600',
  },
  monthTrack: {
    width: 24,
    height: 94,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    borderRadius: 8,
    backgroundColor: colors.track,
  },
  bar: {
    borderRadius: 8,
  },
  monthLabel: {
    marginTop: 7,
    color: colors.muted,
    fontSize: 10,
    fontWeight: '600',
  },
  roleChart: {
    gap: 16,
  },
  roleRow: {
    gap: 7,
  },
  roleTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  roleLabel: {
    color: colors.dark,
    fontSize: 13,
    fontWeight: '600',
  },
  roleCount: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  roleTrack: {
    height: 9,
    overflow: 'hidden',
    borderRadius: 5,
    backgroundColor: colors.track,
  },
});
