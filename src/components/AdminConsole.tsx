import React, { useEffect, useState, useCallback } from 'react';
import {
  Building2,
  Users,
  LifeBuoy,
  ShieldCheck,
  DatabaseBackup,
  LogOut,
  RefreshCw,
  Lock,
  X,
  Fingerprint,
  Activity,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/apiClient';
import { OfflineIndicator } from './PWAControls';

type AdminTab = 'institutions' | 'users' | 'support' | 'audit' | 'demo';

interface InstitutionAdminRow {
  id: string;
  name: string;
  registrationCode: string;
  location: string;
  status: string;
  productsCount: number;
  staffCount: number;
}

interface AdminUserRow {
  id: string;
  fullName: string;
  mobile: string;
  email?: string | null;
  role: string;
  status: string;
  isDemo: boolean;
}

interface SupportTicketRow {
  id: string;
  ticketCode: string;
  subject: string;
  description: string;
  status: string;
  resolutionNote?: string | null;
  createdAt: string;
}

interface AuditPayload {
  auditLogs: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    action: string;
    entityType: string;
    isPrivilegedAccess: boolean;
    privilegedReason?: string | null;
    createdAt: string;
  }>;
  outboxEvents: Array<{
    id: string;
    eventType: string;
    aggregateType: string;
    state: string;
    attempts: number;
    createdAt: string;
  }>;
  consentAccessEvents: Array<{
    id: string;
    actorName: string;
    purpose: string;
    outcome: string;
    denyReason?: string | null;
    createdAt: string;
  }>;
}

export const AdminConsole: React.FC = () => {
  const { route, navigate, user, logout } = usePlatform();
  const cleanRoute = route.split('?')[0];
  const activeTab: AdminTab = cleanRoute.includes('/users')
    ? 'users'
    : cleanRoute.includes('/support')
      ? 'support'
      : cleanRoute.includes('/audit')
        ? 'audit'
        : cleanRoute.includes('/demo')
          ? 'demo'
          : 'institutions';

  const [institutions, setInstitutions] = useState<InstitutionAdminRow[]>([]);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [auditData, setAuditData] = useState<AuditPayload | null>(null);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [tick, setTick] = useState(0);

  // New institution form
  const [instName, setInstName] = useState('');
  const [instCode, setInstCode] = useState('');
  const [instLoc, setInstLoc] = useState('');

  // Controlled Privileged Access form
  const [privTicketRef, setPrivTicketRef] = useState('SUP-2026-014');
  const [privJustification, setPrivJustification] = useState('');
  const [privGrantResult, setPrivGrantResult] = useState<{
    grantExpiresAt: string;
    count: number;
  } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [instRes, usersRes, tickRes, auditRes] = await Promise.all([
        apiRequest<{ institutions: InstitutionAdminRow[] }>('/admin/institutions'),
        apiRequest<{ users: AdminUserRow[] }>('/admin/users'),
        apiRequest<{ tickets: SupportTicketRow[] }>('/admin/support-tickets'),
        apiRequest<AuditPayload>('/admin/audit-logs'),
      ]);
      setInstitutions(instRes.institutions);
      setUsersList(usersRes.users);
      setTickets(tickRes.tickets);
      setAuditData(auditRes);
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load Admin Console.',
      });
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll, tick]);

  const handleOnboardInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      await apiRequest('/admin/institutions', {
        method: 'POST',
        body: {
          name: instName.trim(),
          registrationCode: instCode.trim(),
          location: instLoc.trim(),
        },
      });
      setInstName('');
      setInstCode('');
      setInstLoc('');
      setBanner({ tone: 'ok', text: 'Partner institution onboarded and logged in audit_logs.' });
      setTick((t) => t + 1);
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not onboard institution.',
      });
    }
  };

  const handleToggleInstStatus = async (inst: InstitutionAdminRow) => {
    const next = inst.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await apiRequest(`/admin/institutions/${inst.id}/status`, {
        method: 'PATCH',
        body: { status: next },
      });
      setBanner({ tone: 'ok', text: `${inst.name} marked ${next}.` });
      setTick((t) => t + 1);
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Status update failed.',
      });
    }
  };

  const handleUpdateUserStatus = async (u: AdminUserRow) => {
    const next = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await apiRequest(`/admin/users/${u.id}`, {
        method: 'PATCH',
        body: { status: next },
      });
      setBanner({ tone: 'ok', text: `User ${u.fullName} updated to ${next}.` });
      setTick((t) => t + 1);
    } catch (err) {
      setBanner({ tone: 'err', text: err instanceof Error ? err.message : 'User update failed.' });
    }
  };

  const handleResolveTicket = async (ticketId: string) => {
    try {
      await apiRequest(`/admin/support-tickets/${ticketId}`, {
        method: 'PATCH',
        body: {
          status: 'RESOLVED',
          resolutionNote: `Resolved by ${user?.fullName || 'Platform Admin'} via Support Queue.`,
        },
      });
      setBanner({ tone: 'ok', text: 'Support ticket resolved and logged.' });
      setTick((t) => t + 1);
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to resolve ticket.',
      });
    }
  };

  const handlePrivilegedAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await apiRequest<{
        grantExpiresAt: string;
        diagnosticSnapshot: unknown[];
      }>('/admin/privileged-access', {
        method: 'POST',
        body: {
          supportTicketId: privTicketRef.trim(),
          justificationReason: privJustification.trim(),
        },
      });
      setPrivGrantResult({
        grantExpiresAt: res.grantExpiresAt,
        count: res.diagnosticSnapshot.length,
      });
      setPrivJustification('');
      setBanner({
        tone: 'ok',
        text: 'Time-bound Controlled Privileged Access granted and recorded in immutable audit_logs.',
      });
      setTick((t) => t + 1);
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Privileged access request denied.',
      });
    }
  };

  const handleProcessOutbox = async () => {
    try {
      const res = await apiRequest<{ processed: number; failed: number }>('/admin/outbox/process', {
        method: 'POST',
      });
      setBanner({
        tone: 'ok',
        text: `Outbox worker batch completed: ${res.processed} processed, ${res.failed} failed.`,
      });
      setTick((t) => t + 1);
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Outbox trigger failed.',
      });
    }
  };

  const handleResetDemoData = async () => {
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>('/admin/demo-data/reset', {
        method: 'POST',
      });
      setBanner({ tone: 'ok', text: res.message });
      setTick((t) => t + 1);
    } catch (err) {
      setBanner({ tone: 'err', text: err instanceof Error ? err.message : 'Demo reset failed.' });
    }
  };

  const NAV: Array<{
    id: AdminTab;
    path: string;
    label: string;
    icon: React.ElementType;
    count?: number;
  }> = [
    {
      id: 'institutions',
      path: '/admin/institutions',
      label: 'Institutions',
      icon: Building2,
      count: institutions.length,
    },
    { id: 'users', path: '/admin/users', label: 'Users & Roles', icon: Users, count: usersList.length },
    {
      id: 'support',
      path: '/admin/support',
      label: 'Support Queue',
      icon: LifeBuoy,
      count: tickets.filter((t) => t.status !== 'RESOLVED').length,
    },
    {
      id: 'audit',
      path: '/admin/audit',
      label: 'Audit & Security',
      icon: ShieldCheck,
      count: auditData?.auditLogs.length,
    },
    { id: 'demo', path: '/admin/demo', label: 'Demo Data Controls', icon: DatabaseBackup },
  ];

  return (
    <div className="min-h-screen bg-surface text-on-surface flex">
      <OfflineIndicator />

      {/* Persistent Midnight Sapphire Desktop Left Rail (S7) */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 bg-midnight-surface text-midnight-text-primary flex-col justify-between p-5 border-r border-midnight-border z-40">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-1">
            <div className="w-10 h-10 rounded-xl bg-primary-container text-on-primary flex items-center justify-center shadow-md shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-base font-extrabold text-midnight-text-primary tracking-tight leading-none">
                Samriddhi
              </p>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary-fixed-dim">
                  Admin Console
                </span>
                <span className="px-1.5 py-0.5 rounded bg-midnight-container border border-midnight-border text-[9px] font-bold text-tertiary-soft">
                  GOV
                </span>
              </div>
            </div>
          </div>

          <nav className="space-y-1">
            {NAV.map((n) => {
              const Icon = n.icon;
              const active = activeTab === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => navigate(n.path)}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-primary-container text-on-primary shadow-md'
                      : 'text-midnight-text-variant hover:bg-midnight-container hover:text-midnight-text-primary'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{n.label}</span>
                  </span>
                  {typeof n.count === 'number' && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-midnight-container text-midnight-text-variant'
                      }`}
                    >
                      {n.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-midnight-container border border-midnight-border space-y-1">
            <p className="text-xs font-bold text-midnight-text-primary truncate">
              {user?.fullName || 'Platform Admin'}
            </p>
            <p className="text-[11px] text-midnight-text-variant">Platform Governance</p>
            <p className="text-[10px] text-tertiary-soft font-semibold">
              Break-Glass Audited Mode
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full min-h-[40px] px-3.5 py-2 rounded-xl bg-midnight-container hover:bg-error-crimson/20 text-midnight-text-variant hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors border border-midnight-border"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-surface/90 backdrop-blur-xl border-b border-outline-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="lg:hidden w-8 h-8 rounded-lg bg-midnight-surface text-on-primary flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm sm:text-base font-extrabold text-on-surface truncate">
                  Platform Admin &amp; Audit Console
                </p>
                <p className="text-[11px] text-outline hidden sm:block">
                  Institutional Onboarding · RBAC · Transactional Outbox · Tamper-Evident Logs
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-xs font-semibold whitespace-nowrap">
                <Activity className="w-3.5 h-3.5" />
                Audit Ledger Verified
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="lg:hidden min-h-[36px] px-3 py-1.5 text-xs font-semibold text-on-surface-variant hover:text-error-crimson bg-surface-container-lowest border border-outline-border rounded-full inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {/* Mobile Horizontal Tab Strip */}
          <div className="lg:hidden flex overflow-x-auto border-t border-outline-border px-3 py-2 gap-1.5 bg-surface-container-lowest">
            {NAV.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => navigate(n.path)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-colors ${
                  activeTab === n.id
                    ? 'bg-primary-container text-on-primary'
                    : 'bg-surface text-on-surface-variant'
                }`}
              >
                {n.label}
              </button>
            ))}
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {banner && (
            <div
              className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                banner.tone === 'ok'
                  ? 'bg-status-confirmed-bg border-primary-fixed text-status-confirmed-text'
                  : 'bg-status-shortfall-bg border-error-crimson/25 text-status-shortfall-text'
              }`}
            >
              <span>{banner.text}</span>
              <button type="button" onClick={() => setBanner(null)} className="p-1">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* INSTITUTIONS */}
          {activeTab === 'institutions' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 sm:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-3">
                <h1 className="font-display text-lg font-extrabold text-on-surface pb-3 border-b border-outline-border">
                  Onboarded Lending Institutions ({institutions.length})
                </h1>
                <div className="divide-y divide-outline-border">
                  {institutions.map((inst) => (
                    <div
                      key={inst.id}
                      className="py-3.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-display text-sm font-bold text-on-surface">
                            {inst.name}
                          </p>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              inst.status === 'ACTIVE'
                                ? 'bg-status-confirmed-bg text-status-confirmed-text'
                                : 'bg-status-shortfall-bg text-status-shortfall-text'
                            }`}
                          >
                            {inst.status}
                          </span>
                        </div>
                        <p className="text-outline mt-1">
                          {inst.registrationCode} · {inst.location} · {inst.productsCount} products
                          · {inst.staffCount} staff
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleInstStatus(inst)}
                        className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold bg-surface border border-outline-border hover:border-primary-container rounded-full transition-colors whitespace-nowrap"
                      >
                        {inst.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 sm:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)]">
                <h2 className="font-display text-base font-bold text-on-surface mb-4">
                  Onboard New Partner Institution
                </h2>
                <form onSubmit={handleOnboardInstitution} className="space-y-3.5 text-xs">
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Institution Name
                    </label>
                    <input
                      type="text"
                      required
                      value={instName}
                      onChange={(e) => setInstName(e.target.value)}
                      placeholder="e.g., Gramin Vikas Credit Cooperative"
                      className="w-full min-h-[42px] px-3 py-2 bg-surface border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      RBI / Registration Code
                    </label>
                    <input
                      type="text"
                      required
                      value={instCode}
                      onChange={(e) => setInstCode(e.target.value)}
                      placeholder="NBFC-MFI-2026-019"
                      className="w-full min-h-[42px] px-3 py-2 tabular-nums bg-surface border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Location
                    </label>
                    <input
                      type="text"
                      required
                      value={instLoc}
                      onChange={(e) => setInstLoc(e.target.value)}
                      placeholder="Pune, Maharashtra"
                      className="w-full min-h-[42px] px-3 py-2 bg-surface border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full transition-colors"
                  >
                    Onboard Institution
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* USERS & ROLES */}
          {activeTab === 'users' && (
            <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] overflow-hidden">
              <div className="p-5 border-b border-outline-border">
                <h1 className="font-display text-lg font-extrabold text-on-surface">
                  Users &amp; Role Access Control ({usersList.length})
                </h1>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[540px]">
                  <thead>
                    <tr className="bg-surface border-b border-outline-border text-outline text-[11px] font-semibold uppercase tracking-wider">
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-border/70">
                    {usersList.map((u) => (
                      <tr key={u.id} className="hover:bg-surface/70">
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-on-surface">{u.fullName}</p>
                          <p className="text-[11px] text-outline">
                            {u.mobile} {u.email ? `· ${u.email}` : ''}{' '}
                            {u.isDemo ? '· Demo Seed' : '· Live Account'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2.5 py-0.5 rounded-full bg-surface border border-outline-border text-[11px] font-semibold text-on-surface">
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              u.status === 'ACTIVE'
                                ? 'bg-status-confirmed-bg text-status-confirmed-text'
                                : 'bg-status-shortfall-bg text-status-shortfall-text'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {u.id !== user?.id && (
                            <button
                              type="button"
                              onClick={() => handleUpdateUserStatus(u)}
                              className="px-3 py-1 text-xs font-semibold bg-surface border border-outline-border hover:border-primary-container rounded-full"
                            >
                              {u.status === 'ACTIVE' ? 'Suspend' : 'Restore'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUPPORT QUEUE */}
          {activeTab === 'support' && (
            <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 sm:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-3">
              <h1 className="font-display text-lg font-extrabold text-on-surface pb-3 border-b border-outline-border">
                Support &amp; Exception Escalations ({tickets.length})
              </h1>
              <div className="divide-y divide-outline-border">
                {tickets.map((t) => (
                  <div
                    key={t.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-sm font-bold text-on-surface">
                          {t.ticketCode} — {t.subject}
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            t.status === 'RESOLVED'
                              ? 'bg-status-confirmed-bg text-status-confirmed-text'
                              : 'bg-status-reported-bg text-status-reported-text'
                          }`}
                        >
                          {t.status}
                        </span>
                      </div>
                      <p className="text-on-surface-variant mt-1">{t.description}</p>
                      {t.resolutionNote && (
                        <p className="text-outline mt-1">Resolution: {t.resolutionNote}</p>
                      )}
                    </div>
                    {t.status !== 'RESOLVED' && (
                      <button
                        type="button"
                        onClick={() => handleResolveTicket(t.id)}
                        className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full whitespace-nowrap"
                      >
                        Mark Resolved
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* AUDIT & SECURITY + CONTROLLED PRIVILEGED ACCESS + OUTBOX MONITOR */}
          {activeTab === 'audit' && auditData && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Controlled Privileged Access Box */}
                <div className="lg:col-span-6 bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 sm:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-4">
                  <div className="flex items-center gap-2 pb-3 border-b border-outline-border">
                    <Lock className="w-4 h-4 text-status-reported-text" />
                    <h2 className="font-display text-base font-bold text-on-surface">
                      Controlled Privileged Access (Break-Glass Audit)
                    </h2>
                  </div>
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    Time-bound 15-minute read-only diagnostic grant. Every invocation mandates
                    writing a permanent, flagged <code className="font-semibold">audit_logs</code>{' '}
                    record with support ticket and reason.
                  </p>
                  <form onSubmit={handlePrivilegedAccess} className="space-y-3 text-xs">
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">
                        Support Ticket Reference
                      </label>
                      <input
                        type="text"
                        required
                        value={privTicketRef}
                        onChange={(e) => setPrivTicketRef(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 tabular-nums bg-surface border border-outline-border rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">
                        Mandatory Justification (min 10 chars)
                      </label>
                      <input
                        type="text"
                        required
                        minLength={10}
                        value={privJustification}
                        onChange={(e) => setPrivJustification(e.target.value)}
                        placeholder="Investigating UPI mismatch on installment #2 per ticket SUP-2026-014"
                        className="w-full min-h-[42px] px-3 py-2 bg-surface border border-outline-border rounded-xl"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[42px] py-2 text-xs font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full transition-colors"
                    >
                      Open Audited 15-Min Diagnostic Session
                    </button>
                  </form>
                  {privGrantResult && (
                    <p className="text-xs text-status-confirmed-text bg-status-confirmed-bg border border-primary-fixed rounded-xl p-3">
                      Active read-only grant expires at{' '}
                      {new Date(privGrantResult.grantExpiresAt).toLocaleTimeString()} · Loaded{' '}
                      {privGrantResult.count} financial summary snapshots.
                    </p>
                  )}
                </div>

                {/* Outbox Worker Monitor */}
                <div className="lg:col-span-6 bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 sm:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline-border">
                    <h2 className="font-display text-base font-bold text-on-surface">
                      Transactional Outbox Worker ({auditData.outboxEvents.length})
                    </h2>
                    <button
                      type="button"
                      onClick={handleProcessOutbox}
                      className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-status-confirmed-text bg-status-confirmed-bg hover:bg-primary-fixed rounded-full inline-flex items-center gap-1.5 transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Poll Batch Now</span>
                    </button>
                  </div>
                  <div className="divide-y divide-outline-border max-h-64 overflow-y-auto text-xs pr-1">
                    {auditData.outboxEvents.map((ev) => (
                      <div key={ev.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-on-surface">{ev.eventType}</p>
                          <p className="text-[11px] text-outline">
                            {ev.aggregateType} · attempts: {ev.attempts}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            ev.state === 'PROCESSED'
                              ? 'bg-status-confirmed-bg text-status-confirmed-text'
                              : 'bg-status-reported-bg text-status-reported-text'
                          }`}
                        >
                          {ev.state}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* S7 Immutable System Audit Trail Feed */}
              <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl overflow-hidden shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)]">
                <div className="bg-midnight-surface text-midnight-text-primary px-5 py-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Fingerprint className="w-4 h-4 text-primary-fixed-dim" />
                    <h2 className="font-display text-sm sm:text-base font-bold">
                      Immutable System Audit Trail ({auditData.auditLogs.length})
                    </h2>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-midnight-container border border-midnight-border text-[10px] font-bold text-tertiary-soft">
                    SHA-256 Tamper-Evident Stream
                  </span>
                </div>
                <div className="divide-y divide-outline-border max-h-96 overflow-y-auto text-xs">
                  {auditData.auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-surface/70"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-on-surface">{log.action}</span>
                          <span className="px-2 py-0.5 rounded-full bg-surface border border-outline-border text-[10px] font-semibold text-on-surface-variant">
                            {log.actorRole}
                          </span>
                          {log.isPrivilegedAccess && (
                            <span className="px-2 py-0.5 rounded-full bg-status-shortfall-bg text-status-shortfall-text text-[10px] font-bold">
                              PRIVILEGED ACCESS
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-outline">
                          {log.actorName} · {log.entityType}
                          {log.privilegedReason ? ` · Reason: ${log.privilegedReason}` : ''}
                        </p>
                      </div>
                      <span className="tabular-nums text-[11px] font-medium text-outline whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* DEMO DATA CONTROLS */}
          {activeTab === 'demo' && (
            <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-6 max-w-2xl shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-4">
              <h1 className="font-display text-lg font-extrabold text-on-surface">
                Quarantined Demo Seed Reset Controls
              </h1>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                Reset the seeded Vendor (<em>Ananya Devi</em>), Lender Officer (
                <em>Vikram Rathore</em>), and demo transactions/loans/consents cleanly back to
                baseline state. Real user accounts registered via Google Auth or OTP are never
                deleted.
              </p>
              <button
                type="button"
                onClick={handleResetDemoData}
                className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full inline-flex items-center gap-2 transition-colors"
              >
                <DatabaseBackup className="w-4 h-4" />
                <span>Reset Demo Workspace Seed</span>
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
