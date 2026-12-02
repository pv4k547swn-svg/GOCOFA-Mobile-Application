import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import {
  adminReportModules,
  exportAdminReport,
  getAdminReportSummary,
  reportModuleIds,
} from '@/lib/admin-reports-api';
import type {
  AdminReportFormat,
  AdminReportModuleId,
  AdminReportSummary,
} from '@/lib/admin-reports-api';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#D9E1ED',
  background: '#F6F8FC',
  white: '#FFFFFF',
  green: '#087443',
  red: '#B42318',
};

type RangePreset = 'day' | 'week' | 'month' | 'year' | 'custom';

function toDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getRange(preset: Exclude<RangePreset, 'custom'>) {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const end = new Date(start);

  if (preset === 'week') {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    end.setTime(start.getTime());
    end.setDate(start.getDate() + 6);
  } else if (preset === 'month') {
    start.setDate(1);
    end.setMonth(start.getMonth() + 1, 0);
  } else if (preset === 'year') {
    start.setMonth(0, 1);
    end.setMonth(11, 31);
  }

  return { startDate: toDateInputValue(start), endDate: toDateInputValue(end) };
}

function formatCount(count: number) {
  return count.toLocaleString();
}

export function ReportAnalyticsScreen({ token }: { token: string }) {
  const initialRange = getRange('month');
  const [preset, setPreset] = useState<RangePreset>('month');
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [endDate, setEndDate] = useState(initialRange.endDate);
  const [selectedModules, setSelectedModules] = useState<AdminReportModuleId[]>([
    ...reportModuleIds,
  ]);
  const [summary, setSummary] = useState<AdminReportSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [activeExport, setActiveExport] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const totalRecords = useMemo(
    () => summary?.reports.reduce((total, report) => total + report.recordCount, 0) ?? 0,
    [summary],
  );
  const maxRecordCount = Math.max(
    1,
    ...(summary?.reports.map((report) => report.recordCount) ?? [1]),
  );
  const hasUnappliedRange =
    summary !== null && (summary.startDate !== startDate || summary.endDate !== endDate);

  const applyPreset = (nextPreset: RangePreset) => {
    setPreset(nextPreset);
    if (nextPreset !== 'custom') {
      const range = getRange(nextPreset);
      setStartDate(range.startDate);
      setEndDate(range.endDate);
    }
  };

  const toggleModule = (moduleId: AdminReportModuleId) => {
    setSelectedModules((current) =>
      current.includes(moduleId)
        ? current.filter((id) => id !== moduleId)
        : [...current, moduleId],
    );
  };

  const generateSummary = async () => {
    setIsLoading(true);
    setError(null);
    try {
      setSummary(await getAdminReportSummary(token, startDate, endDate));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load reports.');
    } finally {
      setIsLoading(false);
    }
  };

  const exportReports = async (
    moduleIds: readonly AdminReportModuleId[],
    format: AdminReportFormat,
    exportKey: string,
  ) => {
    if (moduleIds.length === 0) {
      setError('Select at least one module to export.');
      return;
    }
    setActiveExport(exportKey);
    setError(null);
    try {
      const reportFile = await exportAdminReport(
        token,
        startDate,
        endDate,
        moduleIds,
        format,
      );
      if (Platform.OS === 'web') {
        const blob = new Blob([new Uint8Array(reportFile.bytes).buffer], {
          type: reportFile.contentType,
        });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = reportFile.fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }

      const timestampedName = reportFile.fileName.replace(
        /(\.[^.]+)$/,
        `-${Date.now()}$1`,
      );
      const file = new File(Paths.cache, timestampedName);
      file.create();
      await file.write(reportFile.bytes);
      if (format === 'pdf') {
        await Print.printAsync({ uri: file.uri });
      } else {
        if (!(await Sharing.isAvailableAsync())) {
          throw new Error('File sharing is not available on this device.');
        }
        await Sharing.shareAsync(file.uri, {
          dialogTitle: 'Share GOCOFA Excel report',
          mimeType: reportFile.contentType,
          UTI: 'org.openxmlformats.spreadsheetml.sheet',
        });
      }
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : 'Unable to export this report.');
    } finally {
      setActiveExport(null);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.panel}>
        <Text style={styles.sectionTitle}>Report period</Text>
        <View style={styles.presetList}>
          {([
            ['day', 'Today'],
            ['week', 'This week'],
            ['month', 'This month'],
            ['year', 'This year'],
            ['custom', 'Custom'],
          ] as const).map(([value, label]) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: preset === value }}
              key={value}
              onPress={() => applyPreset(value)}
              style={[styles.presetButton, preset === value && styles.presetButtonSelected]}>
              <Text style={[styles.presetLabel, preset === value && styles.presetLabelSelected]}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
        {preset === 'custom' && (
          <View style={styles.dateFields}>
            <View style={styles.dateField}>
              <Text style={styles.fieldLabel}>From</Text>
              <TextInput
                accessibilityLabel="Report start date"
                autoCapitalize="none"
                onChangeText={setStartDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.muted}
                style={styles.dateInput}
                value={startDate}
              />
            </View>
            <View style={styles.dateField}>
              <Text style={styles.fieldLabel}>To</Text>
              <TextInput
                accessibilityLabel="Report end date"
                autoCapitalize="none"
                onChangeText={setEndDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.muted}
                style={styles.dateInput}
                value={endDate}
              />
            </View>
          </View>
        )}
        {preset !== 'custom' && (
          <Text style={styles.dateRangeText}>
            {startDate} to {endDate}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          disabled={isLoading || activeExport !== null}
          onPress={() => void generateSummary()}
          style={({ pressed }) => [
            styles.generateButton,
            pressed && styles.buttonPressed,
            (isLoading || activeExport !== null) && styles.buttonDisabled,
          ]}>
          {isLoading ? (
            <ActivityIndicator color={colors.white} size="small" />
          ) : (
            <MaterialDesignIcons color={colors.white} name="chart-box-outline" size={19} />
          )}
          <Text style={styles.generateButtonLabel}>
            {isLoading ? 'Generating report…' : 'Generate report'}
          </Text>
        </Pressable>
      </View>

      {error && (
        <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {summary && (
        <>
          <View style={styles.overviewCard}>
            <View style={styles.overviewIcon}>
              <MaterialDesignIcons color={colors.blue} name="chart-box" size={24} />
            </View>
            <View style={styles.overviewCopy}>
              <Text style={styles.overviewLabel}>Records in this period</Text>
              <Text style={styles.overviewValue}>{formatCount(totalRecords)}</Text>
              <Text style={styles.overviewRange}>
                {summary.startDate} to {summary.endDate}
              </Text>
            </View>
          </View>
          {hasUnappliedRange && (
            <Text style={styles.staleSummary}>
              The date range changed. Generate the report again to update these totals.
            </Text>
          )}
        </>
      )}

      <View style={styles.moduleHeader}>
        <View>
          <Text style={styles.sectionTitle}>Modules to include</Text>
          <Text style={styles.sectionDescription}>
            Select modules for a combined PDF or Excel workbook.
          </Text>
        </View>
        <View style={styles.selectionActions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSelectedModules([...reportModuleIds])}>
            <Text style={styles.actionLabel}>All</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setSelectedModules([])}>
            <Text style={styles.actionLabel}>None</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.batchActions}>
        <Pressable
          accessibilityRole="button"
          disabled={activeExport !== null || isLoading}
          onPress={() => void exportReports(selectedModules, 'pdf', 'batch-pdf')}
          style={({ pressed }) => [
            styles.batchButton,
            pressed && styles.buttonPressed,
            (activeExport !== null || isLoading) && styles.buttonDisabled,
          ]}>
          {activeExport === 'batch-pdf' ? (
            <ActivityIndicator color={colors.white} size="small" />
          ) : (
            <MaterialDesignIcons color={colors.white} name="file-pdf-box" size={19} />
          )}
          <Text style={styles.batchButtonLabel}>Export selected PDF</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={activeExport !== null || isLoading}
          onPress={() => void exportReports(selectedModules, 'xlsx', 'batch-xlsx')}
          style={({ pressed }) => [
            styles.batchButton,
            styles.excelButton,
            pressed && styles.buttonPressed,
            (activeExport !== null || isLoading) && styles.buttonDisabled,
          ]}>
          {activeExport === 'batch-xlsx' ? (
            <ActivityIndicator color={colors.white} size="small" />
          ) : (
            <MaterialDesignIcons color={colors.white} name="file-excel" size={19} />
          )}
          <Text style={styles.batchButtonLabel}>Export selected Excel</Text>
        </Pressable>
      </View>

      {adminReportModules.map((module) => {
        const report = summary?.reports.find((item) => item.moduleId === module.id);
        const selected = selectedModules.includes(module.id);
        const pdfKey = `${module.id}-pdf`;
        const xlsxKey = `${module.id}-xlsx`;
        return (
          <View key={module.id} style={styles.moduleCard}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              onPress={() => toggleModule(module.id)}
              style={styles.moduleSelect}>
              <MaterialDesignIcons
                color={selected ? colors.blue : colors.muted}
                name={selected ? 'checkbox-marked' : 'checkbox-blank-outline'}
                size={22}
              />
              <View style={styles.moduleCopy}>
                <Text style={styles.moduleTitle}>{module.title}</Text>
                <Text style={styles.moduleCount}>
                  {report ? `${formatCount(report.recordCount)} records` : 'Generate a report to view totals'}
                </Text>
                {report && (
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${Math.max(3, (report.recordCount / maxRecordCount) * 100)}%` },
                      ]}
                    />
                  </View>
                )}
              </View>
            </Pressable>
            <View style={styles.singleActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Export ${module.title} as PDF`}
                disabled={activeExport !== null || isLoading}
                onPress={() => void exportReports([module.id], 'pdf', pdfKey)}
                style={[styles.singleButton, (activeExport !== null || isLoading) && styles.buttonDisabled]}>
                {activeExport === pdfKey ? (
                  <ActivityIndicator color={colors.blue} size="small" />
                ) : (
                  <MaterialDesignIcons color={colors.blue} name="file-pdf-box" size={19} />
                )}
                <Text style={styles.singleButtonLabel}>PDF</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Export ${module.title} as Excel`}
                disabled={activeExport !== null || isLoading}
                onPress={() => void exportReports([module.id], 'xlsx', xlsxKey)}
                style={[styles.singleButton, (activeExport !== null || isLoading) && styles.buttonDisabled]}>
                {activeExport === xlsxKey ? (
                  <ActivityIndicator color={colors.green} size="small" />
                ) : (
                  <MaterialDesignIcons color={colors.green} name="file-excel" size={19} />
                )}
                <Text style={[styles.singleButtonLabel, styles.excelLabel]}>Excel</Text>
              </Pressable>
            </View>
          </View>
        );
      })}

      <Text style={styles.note}>
        Notification reports cover Marketplace order-status updates. General audit events are not
        stored by the current system.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    paddingBottom: 24,
  },
  panel: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
    padding: 16,
  },
  sectionTitle: {
    color: colors.dark,
    fontSize: 16,
    fontWeight: '700',
  },
  presetList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetButton: {
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  presetButtonSelected: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  presetLabel: {
    color: colors.dark,
    fontSize: 12,
    fontWeight: '600',
  },
  presetLabelSelected: {
    color: colors.white,
  },
  dateFields: {
    flexDirection: 'row',
    gap: 12,
  },
  dateField: {
    flex: 1,
    gap: 5,
  },
  fieldLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  dateInput: {
    borderColor: colors.border,
    borderRadius: 10,
    borderWidth: 1,
    color: colors.dark,
    fontSize: 14,
    minHeight: 44,
    paddingHorizontal: 10,
  },
  dateRangeText: {
    color: colors.muted,
    fontSize: 12,
  },
  generateButton: {
    alignItems: 'center',
    backgroundColor: colors.blue,
    borderRadius: 11,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 14,
  },
  generateButtonLabel: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  errorPanel: {
    backgroundColor: '#FFF1F0',
    borderColor: '#F3B5AF',
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
  },
  errorText: {
    color: colors.red,
    fontSize: 13,
  },
  overviewCard: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 15,
  },
  overviewIcon: {
    alignItems: 'center',
    backgroundColor: '#E8EEFA',
    borderRadius: 12,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  overviewCopy: {
    flex: 1,
    gap: 2,
  },
  overviewLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  overviewValue: {
    color: colors.dark,
    fontSize: 23,
    fontWeight: '800',
  },
  overviewRange: {
    color: colors.muted,
    fontSize: 11,
  },
  staleSummary: {
    color: colors.red,
    fontSize: 12,
    marginHorizontal: 2,
  },
  moduleHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  sectionDescription: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 3,
  },
  selectionActions: {
    flexDirection: 'row',
    gap: 12,
  },
  actionLabel: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '700',
  },
  batchActions: {
    flexDirection: 'row',
    gap: 9,
  },
  batchButton: {
    alignItems: 'center',
    backgroundColor: colors.blue,
    borderRadius: 10,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 8,
  },
  excelButton: {
    backgroundColor: colors.green,
  },
  batchButtonLabel: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  moduleCard: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    padding: 12,
  },
  moduleSelect: {
    alignItems: 'flex-start',
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    minWidth: 0,
  },
  moduleCopy: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  moduleTitle: {
    color: colors.dark,
    fontSize: 13,
    fontWeight: '700',
  },
  moduleCount: {
    color: colors.muted,
    fontSize: 11,
  },
  barTrack: {
    backgroundColor: '#E9EEF6',
    borderRadius: 4,
    height: 5,
    marginTop: 2,
    overflow: 'hidden',
    width: '100%',
  },
  barFill: {
    backgroundColor: colors.blue,
    borderRadius: 4,
    height: '100%',
  },
  singleActions: {
    flexDirection: 'row',
    gap: 4,
  },
  singleButton: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 3,
    justifyContent: 'center',
    minHeight: 38,
    minWidth: 60,
    paddingHorizontal: 6,
  },
  singleButtonLabel: {
    color: colors.blue,
    fontSize: 11,
    fontWeight: '700',
  },
  excelLabel: {
    color: colors.green,
  },
  note: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
});
