/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy } from 'react';
import { PlatformProvider, usePlatform } from './context/PlatformContext';
import { LandingPage } from './components/LandingPage';
import { WorkspaceVaultBoot } from './components/WorkspaceVaultBoot';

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

const PlatformRouter: React.FC = () => {
  const {
    route,
    isAuthenticated,
    user,
    vendor,
    businesses,
    isLoadingSession,
    isBootstrappingSession,
    pendingLaunchRole,
  } = usePlatform();
  const cleanRoute = route.split('?')[0];

  if ((isLoadingSession || isBootstrappingSession) && !user) {
    return <WorkspaceVaultBoot role={pendingLaunchRole} />;
  }

  const accessibilityClasses = [
    user?.accessibilityPrefs?.largeText ? 'text-[17px]' : '',
    user?.accessibilityPrefs?.highContrast ? 'contrast-125' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (cleanRoute === '/') {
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

  if (cleanRoute === '/admin/login') {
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

  if (cleanRoute === '/login' || cleanRoute === '/auth/login') {
    return (
      <Suspense fallback={fallback}>
        <PlatformAuthOnboarding initialMode="login" />
      </Suspense>
    );
  }

  if (cleanRoute === '/signup' || cleanRoute === '/auth/signup') {
    return (
      <Suspense fallback={fallback}>
        <PlatformAuthOnboarding initialMode="signup" />
      </Suspense>
    );
  }

  const needsOnboarding =
    isAuthenticated &&
    user?.role === 'VENDOR' &&
    (!vendor || vendor.onboardingStatus !== 'COMPLETED' || businesses.length === 0);

  if (cleanRoute === '/onboarding' || needsOnboarding) {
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

export default function App() {
  return (
    <PlatformProvider>
      <PlatformRouter />
    </PlatformProvider>
  );
}
