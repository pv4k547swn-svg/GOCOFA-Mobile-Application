import type { AdminDirectoryRole } from './admin-api';

export type AdminModuleIcon =
  | 'account-group'
  | 'account-cowboy-hat'
  | 'map-marker-radius'
  | 'badge-account'
  | 'account-tie'
  | 'bank'
  | 'cart'
  | 'warehouse'
  | 'package-variant'
  | 'store'
  | 'account-multiple'
  | 'clipboard-list'
  | 'chart-box'
  | 'clipboard-text-clock';

export type AdminModuleTarget =
  | {
      kind: 'directory';
      role: AdminDirectoryRole;
      route: '/admin/users' | '/admin/agents' | '/admin/field-officers';
    }
  | { kind: 'screen' }
  | { kind: 'placeholder' };

export type AdminModuleDefinition = {
  id: string;
  title: string;
  description: string;
  icon: AdminModuleIcon;
  target: AdminModuleTarget;
};

export function getAdminModulePermissionResource(moduleId: string) {
  return `module_${moduleId.replaceAll('-', '_')}`;
}

export function getAdminModuleReadPermissionKey(moduleId: string) {
  return `${getAdminModulePermissionResource(moduleId)}:read`;
}

export const adminModules = [
  {
    id: 'user-management-roles',
    title: 'User Management and Roles',
    description: 'Manage user accounts and role permissions.',
    icon: 'account-group',
    target: { kind: 'directory', role: 'user', route: '/admin/users' },
  },
  {
    id: 'farmer-management',
    title: 'Farmer Management',
    description: 'Manage farmer profiles and registration.',
    icon: 'account-cowboy-hat',
    target: { kind: 'screen' },
  },
  {
    id: 'farm-gps-mapping',
    title: 'Farm and GPS Mapping',
    description: 'Map farms and their registered locations.',
    icon: 'map-marker-radius',
    target: { kind: 'screen' },
  },
  {
    id: 'field-officer-management',
    title: 'Field Officer Management',
    description: 'Browse registered field officers.',
    icon: 'badge-account',
    target: { kind: 'directory', role: 'field_officer', route: '/admin/field-officers' },
  },
  {
    id: 'buying-agent-management',
    title: 'Buying Agent Management',
    description: 'Browse registered buying agents.',
    icon: 'account-tie',
    target: { kind: 'directory', role: 'agent', route: '/admin/agents' },
  },
  {
    id: 'loan-management',
    title: 'Loan Management',
    description: 'Review farmer loan applications, repayment schedules, and payments.',
    icon: 'bank',
    target: { kind: 'screen' },
  },
  {
    id: 'cocoa-purchasing',
    title: 'Cocoa Purchasing',
    description: 'Record and track cocoa purchases.',
    icon: 'cart',
    target: { kind: 'screen' },
  },
  {
    id: 'inventory-management',
    title: 'Inventory Management',
    description: 'Monitor stock and warehouse movements.',
    icon: 'warehouse',
    target: { kind: 'screen' },
  },
  {
    id: 'product-management',
    title: 'Product Management',
    description: 'Manage cocoa products and catalog details.',
    icon: 'package-variant',
    target: { kind: 'screen' },
  },
  {
    id: 'market-place',
    title: 'Market Place',
    description: 'Connect buyers and sellers in the cocoa market.',
    icon: 'store',
    target: { kind: 'screen' },
  },
  {
    id: 'customer-management',
    title: 'Customer Management',
    description: 'View Marketplace customers and their order history.',
    icon: 'account-multiple',
    target: { kind: 'screen' },
  },
  {
    id: 'order-management',
    title: 'Order Management',
    description: 'Review customer requests and confirm available stock.',
    icon: 'clipboard-list',
    target: { kind: 'screen' },
  },
  {
    id: 'report-analytics',
    title: 'Report and Analytics',
    description: 'Explore operational reports and analytics.',
    icon: 'chart-box',
    target: { kind: 'screen' },
  },
  {
    id: 'notifications-audit-logs',
    title: 'Notifications & Audit Logs',
    description: 'Send alerts, view in-app notifications, and review audit activity.',
    icon: 'clipboard-text-clock',
    target: { kind: 'screen' },
  },
] as const satisfies readonly AdminModuleDefinition[];

export type AdminModuleId = (typeof adminModules)[number]['id'];

export const operationalAnalyticsModuleIds = [
  'farmer-management',
  'farm-gps-mapping',
  'cocoa-purchasing',
  'inventory-management',
  'product-management',
] as const;

export type OperationalAnalyticsModuleId = (typeof operationalAnalyticsModuleIds)[number];

export function isOperationalAnalyticsModuleId(
  value: unknown,
): value is OperationalAnalyticsModuleId {
  return typeof value === 'string' &&
    operationalAnalyticsModuleIds.some((moduleId) => moduleId === value);
}

export function getAdminModule(moduleId: unknown) {
  return typeof moduleId === 'string'
    ? adminModules.find((module) => module.id === moduleId)
    : undefined;
}
