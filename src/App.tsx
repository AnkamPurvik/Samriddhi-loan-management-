/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy } from 'react';
import { ShieldAlert, FileQuestion, Home, LogIn, ArrowLeft } from 'lucide-react';
import { PlatformProvider, usePlatform, type PlatformRole } from './context/PlatformContext';
import { LandingPage } from './components/LandingPage';
import { WorkspaceVaultBoot } from './components/WorkspaceVaultBoot';
import {
  getDefaultHomeRoute,
  isAdminRoute,
  isValidAdminRoute,
  isValidPlatformRoute,
} from './lib/routes';

// Route-level code splitting: Landing Page loads zero workspace or Firebase JS!
const PlatformAuthOnboarding = lazy(() =>
  import('./components/PlatformAuthOnboarding').then((m) => ({
    default: m.PlatformAuthOnboarding,
  }))
);
const VendorWorkspace = lazy(() =>
  import('./components/VendorWorkspace').then((m) => ({
    default: m.VendorWorkspace,
  }))
);
const LenderWorkspace = lazy(() =>
  import('./components/LenderWorkspace').then((m) => ({
    default: m.LenderWorkspace,
  }))
);
const AdminConsole = lazy(() =>
  import('./components/AdminConsole').then((m) => ({
    default: m.AdminConsole,
  }))
);

const AdminRestrictedPage: React.FC<{
  requestedPath: string;
  isAuthenticated: boolean;
  role?: PlatformRole | null;
  onNavigate: (path: string) => void;
}> = ({ requestedPath, isAuthenticated, role, onNavigate }) => {
  const homeRoute = isAuthenticated && role ? getDefaultHomeRoute(role) : '/';

  return (
    <main className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg rounded-3xl bg-surface-container-lowest border border-outline-border p-6 sm:p-8 shadow-sm space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-status-shortfall-bg text-status-shortfall-text flex items-center justify-center">
          <ShieldAlert className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-status-shortfall-text">
            403 — Restricted Admin Access
          </p>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-on-surface">
            Administrator access required
          </h1>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            The route{' '}
            <code className="px-1.5 py-0.5 rounded bg-surface-container-low text-on-surface font-mono text-xs break-all">
              {requestedPath}
            </code>{' '}
            is restricted to <span className="font-semibold text-on-surface">PLATFORM_ADMIN</span>{' '}
            privileges and cannot be opened with your current session.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <button
            type="button"
            onClick={() => onNavigate('/admin/login')}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 transition cursor-pointer"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>Go to Admin Sign-In</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate(homeRoute)}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-outline-border bg-surface-container-low text-on-surface text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-surface-container transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>{isAuthenticated && role ? 'Return to My Workspace' : 'Return to Home'}</span>
          </button>
        </div>
      </div>
    </main>
  );
};

const NotFoundPage: React.FC<{
  requestedPath: string;
  isAuthenticated: boolean;
  role?: PlatformRole | null;
  onNavigate: (path: string) => void;
}> = ({ requestedPath, isAuthenticated, role, onNavigate }) => {
  const defaultRoute = isAuthenticated && role ? getDefaultHomeRoute(role) : '/';

  return (
    <main className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg rounded-3xl bg-surface-container-lowest border border-outline-border p-6 sm:p-8 shadow-sm space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center">
          <FileQuestion className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-on-surface">
            404 — Page not found
          </h1>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            No Samriddhi route matches{' '}
            <code className="px-1.5 py-0.5 rounded bg-surface-container-low text-on-surface font-mono text-xs break-all">
              {requestedPath}
            </code>
            . Check the web address or return to your workspace.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <button
            type="button"
            onClick={() => onNavigate(defaultRoute)}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 transition cursor-pointer"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            <span>{isAuthenticated && role ? 'Return to Workspace' : 'Back to Home'}</span>
          </button>
          {!isAuthenticated && (
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-outline-border bg-surface-container-low text-on-surface text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-surface-container transition cursor-pointer"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>Go to Sign In</span>
            </button>
          )}
        </div>
      </div>
    </main>
  );
};

const PlatformRouter: React.FC = () => {
  const {
    route,
    navigate,
    isAuthenticated,
    user,
    vendor,
    businesses,
    isLoadingSession,
    isBootstrappingSession,
    pendingLaunchRole,
  } = usePlatform();
  const cleanRoute = route.split('?')[0];
  const normalizedRoute = cleanRoute.replace(/\/+$/, '') || '/';

  if ((isLoadingSession || isBootstrappingSession) && !user) {
    return <WorkspaceVaultBoot role={pendingLaunchRole} />;
  }

  const accessibilityClasses = [
    user?.accessibilityPrefs?.largeText ? 'text-[17px]' : '',
    user?.accessibilityPrefs?.highContrast ? 'contrast-125' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (normalizedRoute === '/') {
    return <LandingPage />;
  }

  const fallback = (
    <WorkspaceVaultBoot
      role={
        pendingLaunchRole ||
        (user?.role === 'LENDER_OFFICER' || user?.role === 'LENDER_ADMIN'
          ? 'LENDER_OFFICER'
          : user?.role === 'PLATFORM_ADMIN'
            ? 'PLATFORM_ADMIN'
            : user?.role === 'VENDOR'
              ? 'VENDOR'
              : null)
      }
    />
  );

  if (normalizedRoute === '/admin/login') {
    if (isAuthenticated && user?.role === 'PLATFORM_ADMIN') {
      return (
        <Suspense fallback={fallback}>
          <div className={accessibilityClasses}>
            <AdminConsole />
          </div>
        </Suspense>
      );
    }
    return (
      <Suspense fallback={fallback}>
        <PlatformAuthOnboarding initialMode="admin-login" />
      </Suspense>
    );
  }

  if (isAdminRoute(normalizedRoute)) {
    if (!isValidAdminRoute(normalizedRoute)) {
      if (isAuthenticated && user?.role === 'PLATFORM_ADMIN') {
        return (
          <NotFoundPage
            requestedPath={normalizedRoute}
            isAuthenticated={isAuthenticated}
            role={user.role}
            onNavigate={navigate}
          />
        );
      }
      return (
        <AdminRestrictedPage
          requestedPath={normalizedRoute}
          isAuthenticated={isAuthenticated}
          role={user?.role}
          onNavigate={navigate}
        />
      );
    }

    if (isAuthenticated && user?.role === 'PLATFORM_ADMIN') {
      return (
        <Suspense fallback={fallback}>
          <div className={accessibilityClasses}>
            <AdminConsole />
          </div>
        </Suspense>
      );
    }

    if (!isAuthenticated || !user) {
      return (
        <Suspense fallback={fallback}>
          <PlatformAuthOnboarding initialMode="admin-login" />
        </Suspense>
      );
    }

    return (
      <AdminRestrictedPage
        requestedPath={normalizedRoute}
        isAuthenticated={isAuthenticated}
        role={user.role}
        onNavigate={navigate}
      />
    );
  }

  if (normalizedRoute === '/login' || normalizedRoute === '/auth/login') {
    return (
      <Suspense fallback={fallback}>
        <PlatformAuthOnboarding initialMode="login" />
      </Suspense>
    );
  }

  if (normalizedRoute === '/signup' || normalizedRoute === '/auth/signup') {
    return (
      <Suspense fallback={fallback}>
        <PlatformAuthOnboarding initialMode="signup" />
      </Suspense>
    );
  }

  if (!isValidPlatformRoute(normalizedRoute)) {
    return (
      <NotFoundPage
        requestedPath={normalizedRoute}
        isAuthenticated={isAuthenticated}
        role={user?.role}
        onNavigate={navigate}
      />
    );
  }

  const needsOnboarding =
    isAuthenticated &&
    user?.role === 'VENDOR' &&
    (!vendor || vendor.onboardingStatus !== 'COMPLETED' || businesses.length === 0);

  if (normalizedRoute === '/onboarding' || needsOnboarding) {
    return (
      <Suspense fallback={fallback}>
        <PlatformAuthOnboarding initialMode="onboarding" />
      </Suspense>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <Suspense fallback={fallback}>
        <PlatformAuthOnboarding initialMode="login" />
      </Suspense>
    );
  }

  if (user.role === 'PLATFORM_ADMIN') {
    return (
      <Suspense fallback={fallback}>
        <div className={accessibilityClasses}>
          <AdminConsole />
        </div>
      </Suspense>
    );
  }

  if (
    user.role === 'LENDER_OFFICER' ||
    user.role === 'LENDER_ADMIN'
  ) {
    return (
      <Suspense fallback={fallback}>
        <div className={accessibilityClasses}>
          <LenderWorkspace />
        </div>
      </Suspense>
    );
  }

  return (
    <Suspense fallback={fallback}>
      <div className={accessibilityClasses}>
        <VendorWorkspace />
      </div>
    </Suspense>
  );
};

const EphemeralDbBanner: React.FC = () => {
  const { isEphemeralDb } = usePlatform();
  const [dismissed, setDismissed] = React.useState(false);

  if (!isEphemeralDb || dismissed) return null;

  return (
    <div
      role="status"
      className="bg-status-reported-bg border-b border-outline-border text-status-reported-text px-4 py-2 text-xs font-semibold flex items-center justify-between gap-3 z-50 relative"
    >
      <span>
        Ephemeral demo DB: data resets — configure <code>DATABASE_URL</code> in Vercel for persistent PostgreSQL storage.
      </span>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="px-2 py-0.5 rounded border border-current/25 text-[11px] font-bold hover:opacity-80 shrink-0"
      >
        Dismiss
      </button>
    </div>
  );
};

export default function App() {
  return (
    <PlatformProvider>
      <EphemeralDbBanner />
      <PlatformRouter />
    </PlatformProvider>
  );
}
