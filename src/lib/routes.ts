/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { PlatformRole } from '../context/PlatformContext';

export const PUBLIC_ROUTES = [
  '/',
  '/login',
  '/auth/login',
  '/signup',
  '/auth/signup',
  '/onboarding',
  '/admin/login',
] as const;

export const VENDOR_ROUTES = [
  '/app/home',
  '/app/business',
  '/app/loans',
  '/app/cash-plan',
  '/app/reports',
  '/app/profile',
] as const;

export const LENDER_ROUTES = [
  '/lender/overview',
  '/lender/borrowers',
  '/lender/applications',
  '/lender/reconciliation',
  '/lender/reports',
] as const;

export const ADMIN_ROUTES = [
  '/admin',
  '/admin/overview',
  '/admin/institutions',
  '/admin/users',
  '/admin/support',
  '/admin/audit',
  '/admin/system',
  '/admin/demo',
] as const;

const PUBLIC_ROUTE_SET = new Set<string>(PUBLIC_ROUTES);
const VENDOR_ROUTE_SET = new Set<string>(VENDOR_ROUTES);
const LENDER_ROUTE_SET = new Set<string>(LENDER_ROUTES);
const ADMIN_ROUTE_SET = new Set<string>(ADMIN_ROUTES);

export function normalizeRoutePath(route: string): string {
  const cleanRoute = (route || '/').split('?')[0].split('#')[0];
  return cleanRoute.replace(/\/+$/, '') || '/';
}

export function isAdminRoute(path: string): boolean {
  const normalized = normalizeRoutePath(path);
  return normalized === '/admin' || normalized.startsWith('/admin/');
}

export function isValidAdminRoute(path: string): boolean {
  const normalized = normalizeRoutePath(path);
  return ADMIN_ROUTE_SET.has(normalized);
}

export function isValidPlatformRoute(path: string): boolean {
  const normalized = normalizeRoutePath(path);
  return (
    PUBLIC_ROUTE_SET.has(normalized) ||
    VENDOR_ROUTE_SET.has(normalized) ||
    LENDER_ROUTE_SET.has(normalized) ||
    ADMIN_ROUTE_SET.has(normalized)
  );
}

export function getDefaultHomeRoute(role?: PlatformRole | null): string {
  if (role === 'PLATFORM_ADMIN') {
    return '/admin/overview';
  }
  if (role === 'LENDER_OFFICER' || role === 'LENDER_ADMIN') {
    return '/lender/overview';
  }
  if (role === 'VENDOR') {
    return '/app/home';
  }
  return '/';
}
