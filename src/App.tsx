/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { PlatformProvider, usePlatform } from './context/PlatformContext';
import { LandingPage } from './components/LandingPage';
import { PlatformAuthOnboarding } from './components/PlatformAuthOnboarding';
import { VendorWorkspace } from './components/VendorWorkspace';
import { LenderWorkspace } from './components/LenderWorkspace';
import { AdminConsole } from './components/AdminConsole';

const PlatformRouter: React.FC = () => {
  const { route, isAuthenticated, user, vendor, businesses, isLoadingSession } = usePlatform();
  const cleanRoute = route.split('?')[0];

  if (isLoadingSession && !user) {
    return (
      <div className="min-h-screen bg-[#FBFBF9] text-[#17211C] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-xl font-bold text-[#0F4C3A] font-editorial">Samriddhi</p>
          <p className="text-xs text-[#5A655E]">Loading your workspace...</p>
        </div>
      </div>
    );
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

  if (cleanRoute === '/login' || cleanRoute === '/auth/login') {
    return <PlatformAuthOnboarding initialMode="login" />;
  }

  if (cleanRoute === '/signup' || cleanRoute === '/auth/signup') {
    return <PlatformAuthOnboarding initialMode="signup" />;
  }

  const needsOnboarding =
    isAuthenticated &&
    user?.role === 'VENDOR' &&
    (!vendor || vendor.onboardingStatus !== 'COMPLETED' || businesses.length === 0);

  if (cleanRoute === '/onboarding' || needsOnboarding) {
    return <PlatformAuthOnboarding initialMode="onboarding" />;
  }

  if (!isAuthenticated || !user) {
    return <PlatformAuthOnboarding initialMode="login" />;
  }

  if (user.role === 'PLATFORM_ADMIN' || cleanRoute.startsWith('/admin')) {
    return (
      <div className={accessibilityClasses}>
        {user.role === 'PLATFORM_ADMIN' ? <AdminConsole /> : <VendorWorkspace />}
      </div>
    );
  }

  if (
    user.role === 'LENDER_OFFICER' ||
    user.role === 'LENDER_ADMIN' ||
    cleanRoute.startsWith('/lender')
  ) {
    return (
      <div className={accessibilityClasses}>
        {user.role === 'LENDER_OFFICER' || user.role === 'LENDER_ADMIN' ? (
          <LenderWorkspace />
        ) : (
          <VendorWorkspace />
        )}
      </div>
    );
  }

  return (
    <div className={accessibilityClasses}>
      <VendorWorkspace />
    </div>
  );
};

export default function App() {
  return (
    <PlatformProvider>
      <PlatformRouter />
    </PlatformProvider>
  );
}
