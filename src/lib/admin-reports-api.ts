import { getApiBaseUrl } from './api-url';
import { AuthApiError } from './auth-api';
import { adminModules } from './admin-modules';

export const reportModuleIds = [
  'user-management-roles',
  'farmer-management',
  'farm-gps-mapping',
  'field-officer-management',
  'buying-agent-management',
  'cocoa-purchasing',
  'inventory-management',
  'product-management',
  'market-place',
  'customer-management',
  'order-management',
  'notifications-audit-logs',
] as const;

export type AdminReportModuleId = (typeof reportModuleIds)[number];
export type AdminReportFormat = 'pdf' | 'xlsx';

export const adminReportModules = reportModuleIds.map((id) => {
  const module = adminModules.find((candidate) => candidate.id === id);
  if (!module) throw new Error(`Missing admin module definition for ${id}.`);
  return { id, title: module.title };
});

export type AdminReportSummary = {
  startDate: string;
  endDate: string;
  generatedAt: string;
  reports: {
    moduleId: AdminReportModuleId;
    title: string;
    recordCount: number;
  }[];
};

export type AdminReportFile = {
  bytes: Uint8Array;
  contentType: string;
  fileName: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAdminReportModuleId(value: unknown): value is AdminReportModuleId {
  return typeof value === 'string' && reportModuleIds.some((moduleId) => moduleId === value);
}

async function postReportRequest(
  token: string,
  body: {
    startDate: string;
    endDate: string;
    moduleIds: readonly AdminReportModuleId[];
    format: 'summary' | AdminReportFormat;
  },
) {
  const apiUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${apiUrl}/api/admin/reports`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(`Cannot reach the Gocofa API at ${apiUrl}. Check that the server is running.`);
  }

  if (!response.ok) {
    let message = 'The report request could not be completed.';
    try {
      const payload: unknown = await response.json();
      if (isRecord(payload) && typeof payload.error === 'string') {
        message = payload.error;
      }
    } catch {
      message = `The report request failed with status ${response.status}.`;
    }
    throw new AuthApiError(message, response.status);
  }

  return response;
}

export async function getAdminReportSummary(
  token: string,
  startDate: string,
  endDate: string,
): Promise<AdminReportSummary> {
  const response = await postReportRequest(token, {
    startDate,
    endDate,
    moduleIds: reportModuleIds,
    format: 'summary',
  });
  const payload: unknown = await response.json();
  if (
    !isRecord(payload) ||
    payload.startDate !== startDate ||
    payload.endDate !== endDate ||
    typeof payload.generatedAt !== 'string' ||
    !Array.isArray(payload.reports)
  ) {
    throw new Error('The server returned an invalid report summary.');
  }

  const reports = payload.reports.map((report) => {
    if (
      !isRecord(report) ||
      !isAdminReportModuleId(report.moduleId) ||
      typeof report.title !== 'string' ||
      typeof report.recordCount !== 'number' ||
      !Number.isInteger(report.recordCount) ||
      report.recordCount < 0
    ) {
      throw new Error('The server returned an invalid report summary.');
    }
    return {
      moduleId: report.moduleId,
      title: report.title,
      recordCount: report.recordCount,
    };
  });

  return {
    startDate,
    endDate,
    generatedAt: payload.generatedAt,
    reports,
  };
}

export async function exportAdminReport(
  token: string,
  startDate: string,
  endDate: string,
  moduleIds: readonly AdminReportModuleId[],
  format: AdminReportFormat,
): Promise<AdminReportFile> {
  const response = await postReportRequest(token, {
    startDate,
    endDate,
    moduleIds,
    format,
  });
  const disposition = response.headers.get('Content-Disposition');
  const fileName = disposition?.match(/filename="?([^";]+)"?/i)?.[1];
  if (!fileName) {
    throw new Error('The server did not provide a report filename.');
  }
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get('Content-Type') ?? 'application/octet-stream',
    fileName,
  };
}
