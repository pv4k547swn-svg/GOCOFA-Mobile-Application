import { fetch } from 'expo/fetch';

import { AuthApiError } from './auth-api';
import { getApiBaseUrl } from './api-url';

export type LoanIdType = 'national_id' | 'voter_id';
export type LoanApplicationType = 'individual' | 'group';
export type LoanStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'completed';
export type LoanDocumentType =
  | 'farmer_id'
  | 'farmer_signature'
  | 'guarantor_id'
  | 'guarantor_signature';

export type LoanFarmer = {
  id: string;
  fullName: string;
  phoneNumber: string;
};

export type LoanMember = LoanFarmer & {
  farmerId: string;
  idType: LoanIdType;
  principalAmount: number | null;
};

export type LoanDocument = {
  id: string;
  farmerId: string | null;
  documentType: LoanDocumentType;
  fileName: string;
  contentType: string;
  fileSize: number;
  uploadedAt: string;
};

export type LoanInstallment = {
  id: string;
  farmerId: string;
  installmentNumber: number;
  dueDate: string;
  principalDue: number;
  interestDue: number;
  totalDue: number;
  paidAt: string | null;
  paidBy: string | null;
  paymentReference: string | null;
};

export type LoanApplication = {
  id: string;
  applicationType: LoanApplicationType;
  requestedAmount: number;
  monthlyInterestRate: number;
  durationMonths: number;
  status: LoanStatus;
  guarantorName: string;
  guarantorIdType: LoanIdType;
  rejectionReason: string | null;
  createdAt: string;
  createdBy: string | null;
  approvedAt: string | null;
  memberCount: number;
  memberNames: string[];
  unpaidInstallments: number;
  members: LoanMember[];
  documents: LoanDocument[];
  schedule: LoanInstallment[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIdType(value: unknown): value is LoanIdType {
  return value === 'national_id' || value === 'voter_id';
}

function isApplicationType(value: unknown): value is LoanApplicationType {
  return value === 'individual' || value === 'group';
}

function isLoanStatus(value: unknown): value is LoanStatus {
  return (
    value === 'draft' ||
    value === 'pending_approval' ||
    value === 'approved' ||
    value === 'rejected' ||
    value === 'completed'
  );
}

function isDocumentType(value: unknown): value is LoanDocumentType {
  return (
    value === 'farmer_id' ||
    value === 'farmer_signature' ||
    value === 'guarantor_id' ||
    value === 'guarantor_signature'
  );
}

function isNullableString(value: unknown): value is string | null {
  return typeof value === 'string' || value === null;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function parseLoanMember(value: unknown): LoanMember {
  if (
    !isRecord(value) ||
    typeof value.farmerId !== 'string' ||
    typeof value.fullName !== 'string' ||
    typeof value.phoneNumber !== 'string' ||
    !isIdType(value.idType) ||
    !(value.principalAmount === null || isNumber(value.principalAmount))
  ) {
    throw new Error('The server returned an invalid loan farmer.');
  }
  return {
    farmerId: value.farmerId,
    id: value.farmerId,
    fullName: value.fullName,
    phoneNumber: value.phoneNumber,
    idType: value.idType,
    principalAmount: value.principalAmount,
  };
}

function parseLoanDocument(value: unknown): LoanDocument {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !isNullableString(value.farmerId) ||
    !isDocumentType(value.documentType) ||
    typeof value.fileName !== 'string' ||
    typeof value.contentType !== 'string' ||
    !isSafeInteger(value.fileSize) ||
    typeof value.uploadedAt !== 'string'
  ) {
    throw new Error('The server returned an invalid loan document.');
  }
  return {
    id: value.id,
    farmerId: value.farmerId,
    documentType: value.documentType,
    fileName: value.fileName,
    contentType: value.contentType,
    fileSize: value.fileSize,
    uploadedAt: value.uploadedAt,
  };
}

function parseLoanInstallment(value: unknown): LoanInstallment {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.farmerId !== 'string' ||
    !isSafeInteger(value.installmentNumber) ||
    typeof value.dueDate !== 'string' ||
    !isNumber(value.principalDue) ||
    !isNumber(value.interestDue) ||
    !isNumber(value.totalDue) ||
    !isNullableString(value.paidAt) ||
    !isNullableString(value.paidBy) ||
    !isNullableString(value.paymentReference)
  ) {
    throw new Error('The server returned an invalid repayment installment.');
  }
  return {
    id: value.id,
    farmerId: value.farmerId,
    installmentNumber: value.installmentNumber as number,
    dueDate: value.dueDate,
    principalDue: value.principalDue,
    interestDue: value.interestDue,
    totalDue: value.totalDue,
    paidAt: value.paidAt,
    paidBy: value.paidBy,
    paymentReference: value.paymentReference,
  };
}

function parseLoanApplication(value: unknown): LoanApplication {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !isApplicationType(value.applicationType) ||
    !isNumber(value.requestedAmount) ||
    !isNumber(value.monthlyInterestRate) ||
    !isSafeInteger(value.durationMonths) ||
    !isLoanStatus(value.status) ||
    typeof value.guarantorName !== 'string' ||
    !isIdType(value.guarantorIdType) ||
    !isNullableString(value.rejectionReason) ||
    typeof value.createdAt !== 'string' ||
    !isNullableString(value.createdBy) ||
    !isNullableString(value.approvedAt) ||
    !Array.isArray(value.members) ||
    !Array.isArray(value.documents) ||
    !Array.isArray(value.schedule)
  ) {
    throw new Error('The server returned an invalid loan application.');
  }
  const memberCount = value.memberCount ?? value.members.length;
  const memberNames = value.memberNames ?? value.members.map((member) => {
    if (!isRecord(member) || typeof member.fullName !== 'string') {
      throw new Error('The server returned an invalid loan farmer.');
    }
    return member.fullName;
  });
  const unpaidInstallments = value.unpaidInstallments ?? value.schedule.filter(
    (installment) => isRecord(installment) && installment.paidAt === null,
  ).length;
  if (
    !isSafeInteger(memberCount) ||
    !Array.isArray(memberNames) ||
    memberNames.some((name) => typeof name !== 'string') ||
    !isSafeInteger(unpaidInstallments)
  ) {
    throw new Error('The server returned invalid loan application summaries.');
  }
  return {
    id: value.id,
    applicationType: value.applicationType,
    requestedAmount: value.requestedAmount,
    monthlyInterestRate: value.monthlyInterestRate,
    durationMonths: value.durationMonths,
    status: value.status,
    guarantorName: value.guarantorName,
    guarantorIdType: value.guarantorIdType,
    rejectionReason: value.rejectionReason,
    createdAt: value.createdAt,
    createdBy: value.createdBy,
    approvedAt: value.approvedAt,
    memberCount,
    memberNames: memberNames as string[],
    unpaidInstallments,
    members: value.members.map(parseLoanMember),
    documents: value.documents.map(parseLoanDocument),
    schedule: value.schedule.map(parseLoanInstallment),
  };
}

async function requestJson(
  token: string,
  path: string,
  options: RequestInit = {},
): Promise<unknown> {
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof options.body === 'string') headers.set('Content-Type', 'application/json');

  const response = await fetch(`${getApiBaseUrl()}/api/loans${path}`, {
    ...options,
    headers,
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : 'The loan request could not be completed.';
    throw new AuthApiError(message, response.status);
  }
  return payload;
}

async function requestFile(
  token: string,
  path: string,
): Promise<{ bytes: Uint8Array; fileName: string; contentType: string }> {
  const response = await fetch(`${getApiBaseUrl()}/api/loans${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    let message = 'The loan file could not be downloaded.';
    try {
      const payload: unknown = await response.json();
      if (isRecord(payload) && typeof payload.error === 'string') message = payload.error;
    } catch {
      // Keep the explicit download failure when the server does not return JSON.
    }
    throw new AuthApiError(message, response.status);
  }
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const encodedName = /filename="([^"]+)"/i.exec(disposition)?.[1];
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    fileName: encodedName ?? 'gocofa-loan-file',
    contentType: response.headers.get('Content-Type') ?? 'application/octet-stream',
  };
}

export async function getLoanFarmers(token: string, search: string): Promise<LoanFarmer[]> {
  const payload = await requestJson(token, `/farmers?search=${encodeURIComponent(search)}`);
  if (!isRecord(payload) || !Array.isArray(payload.farmers)) {
    throw new Error('The server returned an invalid farmer search response.');
  }
  return payload.farmers.map((value): LoanFarmer => {
    if (
      !isRecord(value) ||
      typeof value.id !== 'string' ||
      typeof value.fullName !== 'string' ||
      typeof value.phoneNumber !== 'string'
    ) {
      throw new Error('The server returned an invalid loan farmer.');
    }
    return { id: value.id, fullName: value.fullName, phoneNumber: value.phoneNumber };
  });
}

export async function getLoanApplications(token: string): Promise<LoanApplication[]> {
  const payload = await requestJson(token, '/applications');
  if (!isRecord(payload) || !Array.isArray(payload.applications)) {
    throw new Error('The server returned an invalid loan application list.');
  }
  return payload.applications.map(parseLoanApplication);
}

export async function getLoanApplication(
  token: string,
  applicationId: string,
): Promise<LoanApplication> {
  const payload = await requestJson(
    token,
    `/applications/${encodeURIComponent(applicationId)}`,
  );
  if (!isRecord(payload) || !isRecord(payload.application)) {
    throw new Error('The server returned an invalid loan application.');
  }
  return parseLoanApplication(payload.application);
}

export async function createLoanApplication(
  token: string,
  input: {
    applicationType: LoanApplicationType;
    members: { farmerId: string; idType: LoanIdType }[];
    requestedAmount: string;
    monthlyInterestRate: string;
    durationMonths: number;
    guarantorName: string;
    guarantorIdType: LoanIdType;
  },
): Promise<LoanApplication> {
  const payload = await requestJson(token, '/applications', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!isRecord(payload) || !isRecord(payload.application)) {
    throw new Error('The server returned an invalid loan draft response.');
  }
  return parseLoanApplication(payload.application);
}

export async function uploadLoanDocument(
  token: string,
  applicationId: string,
  documentType: LoanDocumentType,
  file: Blob,
  fileName: string,
  farmerId?: string,
): Promise<LoanDocument> {
  const formData = new FormData();
  formData.append('file', file, fileName);
  formData.append('documentType', documentType);
  if (farmerId) formData.append('farmerId', farmerId);

  const headers = new Headers({ Authorization: `Bearer ${token}` });
  const response = await fetch(
    `${getApiBaseUrl()}/api/loans/applications/${encodeURIComponent(applicationId)}/documents`,
    { method: 'POST', headers, body: formData },
  );
  const payload: unknown = await response.json();
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : 'The loan document could not be uploaded.';
    throw new AuthApiError(message, response.status);
  }
  if (!isRecord(payload) || !isRecord(payload.document)) {
    throw new Error('The server returned an invalid loan document response.');
  }
  return parseLoanDocument(payload.document);
}

async function applicationAction(
  token: string,
  path: string,
  options: RequestInit,
): Promise<LoanApplication> {
  const payload = await requestJson(token, path, options);
  if (!isRecord(payload) || !isRecord(payload.application)) {
    throw new Error('The server returned an invalid loan application response.');
  }
  return parseLoanApplication(payload.application);
}

export function submitLoanApplication(
  token: string,
  applicationId: string,
): Promise<LoanApplication> {
  return applicationAction(
    token,
    `/applications/${encodeURIComponent(applicationId)}/submit`,
    { method: 'POST', body: JSON.stringify({}) },
  );
}

export function approveLoanApplication(
  token: string,
  applicationId: string,
): Promise<LoanApplication> {
  return applicationAction(
    token,
    `/applications/${encodeURIComponent(applicationId)}/approve`,
    { method: 'POST', body: JSON.stringify({}) },
  );
}

export function rejectLoanApplication(
  token: string,
  applicationId: string,
  reason: string,
): Promise<LoanApplication> {
  return applicationAction(
    token,
    `/applications/${encodeURIComponent(applicationId)}/reject`,
    { method: 'POST', body: JSON.stringify({ reason }) },
  );
}

export function markLoanInstallmentPaid(
  token: string,
  applicationId: string,
  installmentId: string,
  paymentReference: string,
): Promise<LoanApplication> {
  return applicationAction(
    token,
    `/applications/${encodeURIComponent(applicationId)}/installments/${encodeURIComponent(installmentId)}/pay`,
    { method: 'POST', body: JSON.stringify({ paymentReference }) },
  );
}

export async function deleteLoanDraft(token: string, applicationId: string): Promise<void> {
  await requestJson(token, `/applications/${encodeURIComponent(applicationId)}`, {
    method: 'DELETE',
  });
}

export function downloadLoanDocument(token: string, documentId: string) {
  return requestFile(token, `/documents/${encodeURIComponent(documentId)}`);
}

export function downloadLoanSchedule(token: string, applicationId: string) {
  return requestFile(
    token,
    `/applications/${encodeURIComponent(applicationId)}/schedule.pdf`,
  );
}
