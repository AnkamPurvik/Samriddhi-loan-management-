import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { apiRequest, setApiAccessToken, setUnauthorizedHandler } from '../lib/apiClient';

export type PlatformRole = 'VENDOR' | 'LENDER_OFFICER' | 'LENDER_ADMIN' | 'PLATFORM_ADMIN';

export interface SessionUser {
  id: string;
  username?: string | null;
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
  isBootstrappingSession: boolean;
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
  lang: 'en' | 'hi';
  setLang: (nextLang: 'en' | 'hi') => void;
  refreshSession: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  loginWithDemoRole: (role: 'VENDOR' | 'LENDER_OFFICER') => Promise<void>;
  loginWithGoogle: (preferredRole?: 'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN') => Promise<void>;
  loginWithAdminKey: (email: string, accessKey: string) => Promise<void>;
  loginWithCredentials: (identifier: string, password: string) => Promise<void>;
  signupWithCredentials: (input: {
    fullName: string;
    username: string;
    email: string;
    password: string;
    mobile?: string;
    role: 'VENDOR' | 'LENDER_OFFICER';
  }) => Promise<SessionPayload>;
  applyAuthSession: (payload: SessionPayload, redirectRoute?: string) => void;
  logout: () => Promise<void>;
  dataRevision: number;
  bumpDataRevision: () => void;
  isEphemeralDb: boolean;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<string>(() => `${window.location.pathname || '/'}${window.location.search || ''}`);
  const [isLoadingSession, setIsLoadingSession] = useState<boolean>(false);
  const [isBootstrappingSession, setIsBootstrappingSession] = useState<boolean>(() => {
    const p = window.location.pathname || '/';
    return p !== '/' && p !== '/login' && p !== '/signup' && p !== '/admin/login';
  });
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
  const [lang, setLangState] = useState<'en' | 'hi'>('en');
  const [dataRevision, setDataRevision] = useState<number>(0);
  const [isEphemeralDb, setIsEphemeralDb] = useState<boolean>(false);
  const usedFirebaseAuthRef = useRef<boolean>(false);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/health', { cache: 'no-store', credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { database?: { isEphemeralFallback?: boolean } } | null) => {
        if (active && data?.database?.isEphemeralFallback) {
          setIsEphemeralDb(true);
        }
      })
      .catch(() => {
        // ignore probe failure when offline
      });
    return () => {
      active = false;
    };
  }, []);

  const navigate = useCallback((path: string) => {
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(`${window.location.pathname || '/'}${window.location.search || ''}`);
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
      if (payload.user.language === 'hi' || payload.user.language === 'en') {
        setLangState(payload.user.language);
      }

      setActiveBusinessIdState((prev) => {
        if (prev && payload.businesses.some((b) => b.id === prev)) return prev;
        return payload.businesses[0]?.id || null;
      });

      void refreshNotifications();

      if (redirectRoute) {
        navigate(redirectRoute);
      } else if (payload.user.role === 'PLATFORM_ADMIN') {
        navigate('/admin/overview');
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
      if (payload.user.language === 'hi' || payload.user.language === 'en') {
        setLangState(payload.user.language);
      }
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
    async (role: 'VENDOR' | 'LENDER_OFFICER') => {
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

  const loginWithAdminKey = useCallback(
    async (email: string, accessKey: string) => {
      const payload = await apiRequest<SessionPayload>('/auth/admin-login', {
        method: 'POST',
        body: { email, accessKey },
      });
      applyAuthSession(payload);
    },
    [applyAuthSession]
  );

  const loginWithCredentials = useCallback(
    async (identifier: string, password: string) => {
      const payload = await apiRequest<SessionPayload>('/auth/login', {
        method: 'POST',
        body: { identifier, password },
      });
      applyAuthSession(payload);
    },
    [applyAuthSession]
  );

  const signupWithCredentials = useCallback(
    async (input: {
      fullName: string;
      username: string;
      email: string;
      password: string;
      mobile?: string;
      role: 'VENDOR' | 'LENDER_OFFICER';
    }) => {
      const payload = await apiRequest<SessionPayload>('/auth/signup', {
        method: 'POST',
        body: input,
      });
      applyAuthSession(
        payload,
        input.role === 'VENDOR' ? '/onboarding' : '/lender/overview'
      );
      return payload;
    },
    [applyAuthSession]
  );

  const loginWithGoogle = useCallback(
    async (preferredRole: 'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN' = 'VENDOR') => {
      const { signInWithGoogleAndGetIdToken } = await import('../lib/firebaseAuthClient');
      const idToken = await signInWithGoogleAndGetIdToken();
      usedFirebaseAuthRef.current = true;
      const payload = await apiRequest<SessionPayload>('/auth/firebase-session', {
        method: 'POST',
        body: { idToken, preferredRole },
      });
      applyAuthSession(payload);
    },
    [applyAuthSession]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore cookie clear failure if offline
    }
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

  const setLang = useCallback(
    (nextLang: 'en' | 'hi') => {
      setLangState(nextLang);
      if (user) {
        void apiRequest('/profile', { method: 'PATCH', body: { language: nextLang } }).catch(() => {});
      }
    },
    [user]
  );

  const markNotificationRead = useCallback(async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n))
    );
  }, []);

  // Restore HttpOnly cookie session on initial load or handle ?autostart / ?demo=vendor|lender
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart');
    const demoRoleParam = params.get('demo');
    if (demoRoleParam === 'admin') {
      setIsBootstrappingSession(false);
      navigate('/admin/login');
      return;
    }
    if (autostart === '1' || demoRoleParam === 'vendor' || demoRoleParam === 'lender') {
      setIsBootstrappingSession(false);
      const targetRole = demoRoleParam === 'lender' ? 'LENDER_OFFICER' : 'VENDOR';
      void loginWithDemoRole(targetRole);
      return;
    }

    let cancelled = false;
    apiRequest<{ authenticated: boolean } & Partial<SessionPayload>>('/auth/session')
      .then((payload) => {
        if (cancelled || !payload?.authenticated || !payload.user) return;
        setUser(payload.user);
        setVendor(payload.vendor ?? null);
        setBusinesses(payload.businesses || []);
        setInstitution(payload.institution ?? null);
        setInstitutionMember(payload.institutionMember ?? null);
        if (payload.user.language === 'hi' || payload.user.language === 'en') {
          setLangState(payload.user.language);
        }
        setActiveBusinessIdState(payload.businesses?.[0]?.id || null);
        void refreshNotifications();
      })
      .catch(() => {
        // No active session cookie — stay on current public/auth view
      })
      .finally(() => {
        if (!cancelled) setIsBootstrappingSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loginWithDemoRole, navigate, refreshNotifications]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (!user) return;
      setApiAccessToken(null);
      setUser(null);
      setVendor(null);
      setBusinesses([]);
      setActiveBusinessIdState(null);
      setInstitution(null);
      setInstitutionMember(null);
      setNotifications([]);
      navigate('/login');
    });
    return () => setUnauthorizedHandler(null);
  }, [navigate, user]);

  const activeBusiness = useMemo(
    () => businesses.find((b) => b.id === activeBusinessId) || businesses[0] || null,
    [businesses, activeBusinessId]
  );

  const setActiveBusinessId = useCallback(
    (id: string) => {
      setActiveBusinessIdState(id);
      bumpDataRevision();
    },
    [bumpDataRevision]
  );

  const contextValue = useMemo<PlatformContextValue>(
    () => ({
      route,
      navigate,
      isLoadingSession,
      isBootstrappingSession,
      pendingLaunchRole,
      isAuthenticated: Boolean(user),
      user,
      vendor,
      businesses,
      activeBusinessId: activeBusiness?.id || null,
      activeBusiness,
      setActiveBusinessId,
      institution,
      institutionMember,
      notifications,
      lang,
      setLang,
      refreshSession,
      refreshNotifications,
      markNotificationRead,
      loginWithDemoRole,
      loginWithGoogle,
      loginWithAdminKey,
      loginWithCredentials,
      signupWithCredentials,
      applyAuthSession,
      logout,
      dataRevision,
      bumpDataRevision,
      isEphemeralDb,
    }),
    [
      route,
      navigate,
      isLoadingSession,
      isBootstrappingSession,
      pendingLaunchRole,
      user,
      vendor,
      businesses,
      activeBusiness,
      setActiveBusinessId,
      institution,
      institutionMember,
      notifications,
      lang,
      setLang,
      refreshSession,
      refreshNotifications,
      markNotificationRead,
      loginWithDemoRole,
      loginWithGoogle,
      loginWithAdminKey,
      loginWithCredentials,
      signupWithCredentials,
      applyAuthSession,
      logout,
      dataRevision,
      bumpDataRevision,
      isEphemeralDb,
    ]
  );

  return (
    <PlatformContext.Provider value={contextValue}>
      {children}
    </PlatformContext.Provider>
  );
};

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider');
  return ctx;
}
