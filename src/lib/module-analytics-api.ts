import { AuthApiError } from './auth-api';
import { getApiBaseUrl } from './api-url';
import { fetchWithOfflineSupport } from './offline-client';

export type OperationalAnalyticsModule =
  | 'farmer-management'
  | 'farm-gps-mapping'
  | 'cocoa-purchasing'
  | 'inventory-management'
  | 'product-management';

export type ModuleAnalytics = {
  moduleId: OperationalAnalyticsModule;
  stats: { label: string; value: number; unit: string }[];
  charts: { title: string; items: { label: string; value: number }[] }[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function getModuleAnalytics(
  token: string,
  moduleId: OperationalAnalyticsModule,
): Promise<ModuleAnalytics> {
  const apiUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetchWithOfflineSupport(`${apiUrl}/api/analytics/modules/${moduleId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    throw error instanceof Error
      ? error
      : new Error(`Cannot reach the Gocofa API at ${apiUrl}. Check that the server is running.`);
  }
  const payload: unknown = await response.json();
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : 'Module analytics could not be loaded.';
    throw new AuthApiError(message, response.status);
  }
  if (
    !isRecord(payload) ||
    payload.moduleId !== moduleId ||
    !Array.isArray(payload.stats) ||
    !Array.isArray(payload.charts)
  ) {
    throw new Error('The server returned an invalid module analytics response.');
  }

  const stats = payload.stats.map((stat): ModuleAnalytics['stats'][number] => {
    if (
      !isRecord(stat) ||
      typeof stat.label !== 'string' ||
      typeof stat.value !== 'number' ||
      !Number.isFinite(stat.value) ||
      typeof stat.unit !== 'string'
    ) {
      throw new Error('The server returned invalid module analytics statistics.');
    }
    return { label: stat.label, value: stat.value, unit: stat.unit };
  });
  const charts = payload.charts.map((chart): ModuleAnalytics['charts'][number] => {
    if (!isRecord(chart) || typeof chart.title !== 'string' || !Array.isArray(chart.items)) {
      throw new Error('The server returned an invalid module analytics chart.');
    }
    const items = chart.items.map((item): ModuleAnalytics['charts'][number]['items'][number] => {
      if (
        !isRecord(item) ||
        typeof item.label !== 'string' ||
        typeof item.value !== 'number' ||
        !Number.isFinite(item.value)
      ) {
        throw new Error('The server returned invalid module analytics chart data.');
      }
      return { label: item.label, value: item.value };
    });
    return { title: chart.title, items };
  });

  return { moduleId, stats, charts };
}
