import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import { getModuleAnalytics } from '@/lib/module-analytics-api';
import type {
  ModuleAnalytics,
  OperationalAnalyticsModule,
} from '@/lib/module-analytics-api';

const colors = {
  blue: '#123C91',
  blueLight: '#4F79D8',
  dark: '#17243A',
  muted: '#68758A',
  border: '#D9E1ED',
  white: '#FFFFFF',
  paleBlue: '#EEF3FB',
  red: '#B42318',
};

export function ModuleAnalyticsPanel({
  token,
  moduleId,
}: {
  token: string;
  moduleId: OperationalAnalyticsModule;
}) {
  const [analytics, setAnalytics] = useState<ModuleAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    try {
      setAnalytics(await getModuleAnalytics(token, moduleId));
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'Unable to load module analytics.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [moduleId, token]);

  useEffect(() => {
    void Promise.resolve().then(loadAnalytics);
  }, [loadAnalytics]);

  if (isLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.blue} />
        <Text style={styles.mutedText}>Loading live module statistics…</Text>
      </View>
    );
  }

  if (error || !analytics) {
    return (
      <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
        <Text style={styles.errorText}>{error ?? 'Module analytics are unavailable.'}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setIsLoading(true);
            setError(null);
            void loadAnalytics();
          }}>
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <View>
          <Text style={styles.title}>Module analytics</Text>
          <Text style={styles.subtitle}>Live statistics from GOCOFA records</Text>
        </View>
        <MaterialDesignIcons color={colors.blue} name="chart-box-outline" size={23} />
      </View>

      <View style={styles.statsGrid}>
        {analytics.stats.map((stat) => (
          <View key={stat.label} style={styles.statCard}>
            <Text style={styles.statValue}>
              {stat.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
              {stat.unit ? ` ${stat.unit}` : ''}
            </Text>
            <Text numberOfLines={2} style={styles.statLabel}>{stat.label}</Text>
          </View>
        ))}
      </View>

      {analytics.charts.map((chart) => {
        const maximum = Math.max(1, ...chart.items.map((item) => item.value));
        return (
          <View key={chart.title} style={styles.chartCard}>
            <Text style={styles.chartTitle}>{chart.title}</Text>
            {chart.items.map((item) => (
              <View key={item.label} style={styles.chartRow}>
                <View style={styles.chartLabels}>
                  <Text numberOfLines={1} style={styles.chartLabel}>{formatLabel(item.label)}</Text>
                  <Text style={styles.chartValue}>
                    {item.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </Text>
                </View>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.bar,
                      { width: `${Math.min(100, (item.value / maximum) * 100)}%` },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

function formatLabel(label: string) {
  if (!/^\d{4}-\d{2}$/.test(label)) return label;
  const [year, month] = label.split('-').map(Number);
  return new Intl.DateTimeFormat('en', { month: 'short' }).format(
    new Date(year, month - 1, 1),
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, marginBottom: 16 },
  loading: {
    minHeight: 120,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 16,
  },
  mutedText: { color: colors.muted, fontSize: 13 },
  errorPanel: {
    gap: 7,
    marginBottom: 16,
    padding: 13,
    borderRadius: 12,
    backgroundColor: '#FDEDEC',
  },
  errorText: { color: colors.red, fontSize: 13, lineHeight: 19 },
  retryText: { color: colors.blue, fontSize: 13, fontWeight: '700' },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { color: colors.dark, fontSize: 17, fontWeight: '800' },
  subtitle: { marginTop: 3, color: colors.muted, fontSize: 12 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  statCard: {
    width: '48%',
    minHeight: 77,
    flexGrow: 1,
    justifyContent: 'center',
    gap: 4,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.white,
  },
  statValue: { color: colors.blue, fontSize: 18, fontWeight: '800' },
  statLabel: { color: colors.muted, fontSize: 11 },
  chartCard: {
    gap: 10,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.white,
  },
  chartTitle: { color: colors.dark, fontSize: 13, fontWeight: '700' },
  chartRow: { gap: 5 },
  chartLabels: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  chartLabel: { flex: 1, color: colors.muted, fontSize: 11 },
  chartValue: { color: colors.dark, fontSize: 11, fontWeight: '700' },
  track: { height: 7, overflow: 'hidden', borderRadius: 5, backgroundColor: colors.paleBlue },
  bar: { height: '100%', borderRadius: 5, backgroundColor: colors.blueLight },
});
