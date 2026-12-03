import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { apiRequest, setApiAccessToken } from '../lib/apiClient';

export type PlatformRole = 'VENDOR' | 'LENDER_OFFICER' | 'LENDER_ADMIN' | 'PLATFORM_ADMIN';

export interface SessionUser {
  id: string;
  email?: string | null;
  mobile: string;
  fullName: string;
  role: PlatformRole;
  status: string;
  language: string;
  accessibilityPrefs: {
    highContrast: boolean;
    largeText: boolean;
    simplifiedMode: boolean;
  };
  isDemo: boolean;
}

export interface VendorRecord {
  id: string;
  userId: string;
  onboardingStatus: 'PENDING' | 'COMPLETED';
  householdTrackingOptIn: boolean;
  badgeCode: string;
}

export interface BusinessRecord {
  id: string;
  vendorId: string;
  businessName: string;
  businessType: string;
  location: string;
  operatingDaysPerWeek: number;
  operatingDays: string[];
  operatingYears: number;
  openingCashPaise: number;
  openingBankPaise: number;
  openingDate: string;
  cashReservedPaise: number;
}

export interface InstitutionRecord {
  id: string;
  name: string;
  registrationCode: string;
  location: string;
  status: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  businessId?: string | null;
  channel: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  message: string;
  status: string;
  actionRoute?: string | null;
  readAt?: string | null;
  createdAt: string;
}

export interface SessionPayload {
  token?: string;
  user: SessionUser;
  vendor: VendorRecord | null;
  businesses: BusinessRecord[];
  institutionMember: {
    id: string;
    institutionId: string;
    designation: string;
    memberRole: string;
    badgeCode: string;
  } | null;
  institution: InstitutionRecord | null;
}

interface PlatformContextValue {
  route: string;
  navigate: (path: string) => void;
  isLoadingSession: boolean;
  pendingLaunchRole: 'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN' | null;
  isAuthenticated: boolean;
  user: SessionUser | null;
  vendor: VendorRecord | null;
  businesses: BusinessRecord[];
  activeBusinessId: string | null;
  activeBusiness: BusinessRecord | null;
  setActiveBusinessId: (id: string) => void;
  institution: InstitutionRecord | null;
  institutionMember: SessionPayload['institutionMember'];
  notifications: NotificationRecord[];
  refreshSession: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  loginWithDemoRole: (role: 'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN') => Promise<void>;
  loginWithGoogle: (preferredRole?: 'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN') => Promise<void>;
  applyAuthSession: (payload: SessionPayload, redirectRoute?: string) => void;
  logout: () => Promise<void>;
  dataRevision: number;
  bumpDataRevision: () => void;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<string>(() => window.location.pathname || '/');
  const [isLoadingSession, setIsLoadingSession] = useState<boolean>(false);
  const [pendingLaunchRole, setPendingLaunchRole] = useState<
    'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN' | null
  >(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [vendor, setVendor] = useState<VendorRecord | null>(null);
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([]);
  const [activeBusinessId, setActiveBusinessIdState] = useState<string | null>(null);
  const [institution, setInstitution] = useState<InstitutionRecord | null>(null);
  const [institutionMember, setInstitutionMember] =
    useState<SessionPayload['institutionMember']>(null);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [dataRevision, setDataRevision] = useState<number>(0);
  const usedFirebaseAuthRef = useRef<boolean>(false);

  const navigate = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const bumpDataRevision = useCallback(() => {
    setDataRevision((n) => n + 1);
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await apiRequest<{ notifications: NotificationRecord[] }>('/notifications');
      setNotifications(res.notifications);
    } catch {
      // Ignore if unauthenticated
    }
  }, []);

  const applyAuthSession = useCallback(
    (payload: SessionPayload, redirectRoute?: string) => {
      if (payload.token) {
        setApiAccessToken(payload.token);
      }
      setUser(payload.user);
      setVendor(payload.vendor);
      setBusinesses(payload.businesses || []);
      setInstitution(payload.institution);
      setInstitutionMember(payload.institutionMember);

      setActiveBusinessIdState((prev) => {
        if (prev && payload.businesses.some((b) => b.id === prev)) return prev;
        return payload.businesses[0]?.id || null;
      });

      void refreshNotifications();

      if (redirectRoute) {
        navigate(redirectRoute);
      } else if (payload.user.role === 'PLATFORM_ADMIN') {
        navigate('/admin/institutions');
      } else if (
        payload.user.role === 'LENDER_OFFICER' ||
        payload.user.role === 'LENDER_ADMIN'
      ) {
        navigate('/lender/overview');
      } else if (
        !payload.vendor ||
        payload.vendor.onboardingStatus !== 'COMPLETED' ||
        payload.businesses.length === 0
      ) {
        navigate('/onboarding');
      } else {
        navigate('/app/home');
      }
    },
    [navigate, refreshNotifications]
  );

  const refreshSession = useCallback(async () => {
    try {
      const payload = await apiRequest<SessionPayload>('/auth/me');
      setUser(payload.user);
      setVendor(payload.vendor);
      setBusinesses(payload.businesses || []);
      setInstitution(payload.institution);
      setInstitutionMember(payload.institutionMember);
      setActiveBusinessIdState((prev) => {
        if (prev && payload.businesses.some((b) => b.id === prev)) return prev;
        return payload.businesses[0]?.id || null;
      });
      void refreshNotifications();
    } catch {
      // ignore
    }
  }, [refreshNotifications]);

  const loginWithDemoRole = useCallback(
    async (role: 'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN') => {
      setPendingLaunchRole(role);
      setIsLoadingSession(true);
      const startedAt = Date.now();
      try {
        const payload = await apiRequest<SessionPayload>('/auth/demo-session', {
          method: 'POST',
          body: { role },
        });
        const elapsed = Date.now() - startedAt;
        const minVisualMs = 360;
        if (elapsed < minVisualMs) {
          await new Promise((r) => window.setTimeout(r, minVisualMs - elapsed));
        }
        applyAuthSession(payload);
      } finally {
        setIsLoadingSession(false);
        setPendingLaunchRole(null);
      }
    },
    [applyAuthSession]
  );

  const loginWithGoogle = useCallback(
    async (preferredRole: 'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN' = 'VENDOR') => {
      setPendingLaunchRole(preferredRole);
      setIsLoadingSession(true);
      try {
        const { signInWithGoogleAndGetIdToken } = await import('../lib/firebaseAuthClient');
        const idToken = await signInWithGoogleAndGetIdToken();
        usedFirebaseAuthRef.current = true;
        const startedAt = Date.now();
        const payload = await apiRequest<SessionPayload>('/auth/firebase-session', {
          method: 'POST',
          body: { idToken, preferredRole },
        });
        const elapsed = Date.now() - startedAt;
        if (elapsed < 360) {
          await new Promise((r) => window.setTimeout(r, 360 - elapsed));
        }
        applyAuthSession(payload);
      } finally {
        setIsLoadingSession(false);
        setPendingLaunchRole(null);
      }
    },
    [applyAuthSession]
  );

  const logout = useCallback(async () => {
    setApiAccessToken(null);
    setUser(null);
    setVendor(null);
    setBusinesses([]);
    setActiveBusinessIdState(null);
    setInstitution(null);
    setInstitutionMember(null);
    setNotifications([]);
    if (usedFirebaseAuthRef.current) {
      usedFirebaseAuthRef.current = false;
      try {
        const { signOutFirebaseIfLoaded } = await import('../lib/firebaseAuthClient');
        await signOutFirebaseIfLoaded();
      } catch {
        // ignore if signed in via OTP/demo
      }
    }
    navigate('/');
  }, [navigate]);

  const markNotificationRead = useCallback(async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n))
    );
  }, []);

  // Support ?autostart=1 or ?demo=vendor|lender|admin for instant verification & onboarding bypass
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart');
    const demoRoleParam = params.get('demo');
    if (autostart === '1' || demoRoleParam) {
      const targetRole =
        demoRoleParam === 'lender'
          ? 'LENDER_OFFICER'
          : demoRoleParam === 'admin'
            ? 'PLATFORM_ADMIN'
            : 'VENDOR';
      void loginWithDemoRole(targetRole);
    }
  }, [loginWithDemoRole]);

  const activeBusiness = businesses.find((b) => b.id === activeBusinessId) || businesses[0] || null;

  return (
    <PlatformContext.Provider
      value={{
        route,
        navigate,
        isLoadingSession,
        pendingLaunchRole,
        isAuthenticated: Boolean(user),
        user,
        vendor,
        businesses,
        activeBusinessId: activeBusiness?.id || null,
        activeBusiness,
        setActiveBusinessId: (id) => {
          setActiveBusinessIdState(id);
          bumpDataRevision();
        },
        institution,
        institutionMember,
        notifications,
        refreshSession,
        refreshNotifications,
        markNotificationRead,
        loginWithDemoRole,
        loginWithGoogle,
        applyAuthSession,
        logout,
        dataRevision,
        bumpDataRevision,
      }}
    >
      {children}
    </PlatformContext.Provider>
  );
};

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider');
  return ctx;
}
