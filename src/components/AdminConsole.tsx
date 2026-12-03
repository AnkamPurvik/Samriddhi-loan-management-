import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  DatabaseBackup,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/apiClient';
import { OfflineIndicator } from './PWAControls';
import { AdminAuditTab } from './admin/AdminAuditTab';
import { AdminInstitutionsTab } from './admin/AdminInstitutionsTab';
import { AdminOverviewTab } from './admin/AdminOverviewTab';
import { AdminSupportTab } from './admin/AdminSupportTab';
import { AdminSystemTab } from './admin/AdminSystemTab';
import { AdminUsersTab } from './admin/AdminUsersTab';
import type {
  AdminOverviewPayload,
  AdminTab,
  AdminUserRow,
  AuditPayload,
  AuthorizedAdminRow,
  InstitutionAdminRow,
  PrivilegedDiagnosticRow,
  SupportTicketRow,
} from './admin/adminTypes';

export const AdminConsole: React.FC = () => {
  const { route, navigate, user, logout } = usePlatform();
  const cleanRoute = route.split('?')[0];
  const activeTab: AdminTab = cleanRoute.includes('/institutions')
    ? 'institutions'
    : cleanRoute.includes('/users')
      ? 'users'
      : cleanRoute.includes('/support')
        ? 'support'
        : cleanRoute.includes('/audit')
          ? 'audit'
          : cleanRoute.includes('/system') || cleanRoute.includes('/demo')
            ? 'system'
            : 'overview';

  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [institutions, setInstitutions] = useState<InstitutionAdminRow[]>([]);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [authorizedAdmins, setAuthorizedAdmins] = useState<AuthorizedAdminRow[]>([]);
  const [envAllowedEmails, setEnvAllowedEmails] = useState<string[]>([]);
  const [keyAuthEnabled, setKeyAuthEnabled] = useState(false);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [auditData, setAuditData] = useState<AuditPayload | null>(null);
  const [privGrant, setPrivGrant] = useState<{
    expiresAt: string;
    auditId: string;
    diagnosticSnapshot: PrivilegedDiagnosticRow[];
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const loadedTabsRef = useRef<Set<AdminTab>>(new Set());
  const [refreshTick, setRefreshTick] = useState(0);

  const refreshAll = useCallback(() => {
    loadedTabsRef.current.clear();
    setRefreshTick((t) => t + 1);
  }, []);

  const fetchTabData = useCallback(async (tab: AdminTab) => {
    if (tab === 'overview' || tab === 'system') {
      const ov = await apiRequest<AdminOverviewPayload>('/admin/overview');
      setOverview(ov);
    }
    if (tab === 'institutions') {
      const [instRes, usersRes] = await Promise.all([
        apiRequest<{ institutions: InstitutionAdminRow[] }>('/admin/institutions'),
        apiRequest<{ users: AdminUserRow[] }>('/admin/users'),
      ]);
      setInstitutions(instRes.institutions);
      setUsersList(usersRes.users);
    }
    if (tab === 'users') {
      const [usersRes, authRes] = await Promise.all([
        apiRequest<{ users: AdminUserRow[] }>('/admin/users'),
        apiRequest<{
          envAllowedEmails: string[];
          authorizedAdmins: AuthorizedAdminRow[];
          keyAuthEnabled: boolean;
        }>('/admin/authorized-admins'),
      ]);
      setUsersList(usersRes.users);
      setAuthorizedAdmins(authRes.authorizedAdmins);
      setEnvAllowedEmails(authRes.envAllowedEmails);
      setKeyAuthEnabled(authRes.keyAuthEnabled);
    }
    if (tab === 'support') {
      const tktRes = await apiRequest<{ tickets: SupportTicketRow[] }>('/admin/support-tickets');
      setTickets(tktRes.tickets);
    }
    if (tab === 'audit') {
      const audRes = await apiRequest<AuditPayload>('/admin/audit-logs');
      setAuditData(audRes);
    }
    loadedTabsRef.current.add(tab);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const toLoad: AdminTab[] = [];
    if (!loadedTabsRef.current.has('overview')) toLoad.push('overview');
    if (activeTab !== 'overview' && !loadedTabsRef.current.has(activeTab)) toLoad.push(activeTab);
    if (toLoad.length === 0) return;

    setLoading(true);
    void Promise.all(toLoad.map((t) => fetchTabData(t)))
      .catch((err) => {
        if (!cancelled) {
          setBanner({
            tone: 'err',
            text: err instanceof Error ? err.message : 'Failed to load admin console telemetry.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, fetchTabData, refreshTick]);

  const navigateTab = (tab: AdminTab) => {
    navigate(tab === 'system' ? '/admin/system' : `/admin/${tab}`);
  };

  const NAV_ITEMS: Array<{
    id: AdminTab;
    path: string;
    label: string;
    icon: React.ElementType;
    badge?: number;
  }> = [
    { id: 'overview', path: '/admin/overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'institutions',
      path: '/admin/institutions',
      label: 'Institutions & Products',
      icon: Building2,
      badge: overview?.kpis.institutionsTotal,
    },
    {
      id: 'users',
      path: '/admin/users',
      label: 'Users & Admin Allowlist',
      icon: Users,
      badge: overview?.kpis.usersTotal,
    },
    {
      id: 'support',
      path: '/admin/support',
      label: 'Support Desk',
      icon: LifeBuoy,
      badge: overview?.kpis.ticketsOpen,
    },
    {
      id: 'audit',
      path: '/admin/audit',
      label: 'Audit & Break-Glass',
      icon: ShieldCheck,
    },
    {
      id: 'system',
      path: '/admin/system',
      label: 'System & Sandbox',
      icon: DatabaseBackup,
    },
  ];

  return (
    <div className="min-h-screen bg-surface text-on-surface flex">
      <OfflineIndicator />

      {/* Midnight Sapphire Desktop Left Rail */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 bg-midnight-surface text-midnight-text-primary flex-col justify-between p-5 border-r border-midnight-border z-40">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-1">
            <div className="w-10 h-10 rounded-xl bg-primary-container text-on-primary flex items-center justify-center shadow-md shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-base font-extrabold text-midnight-text-primary tracking-tight leading-none">
                Samriddhi
              </p>
              <p className="text-[11px] font-semibold text-tertiary-soft mt-1 truncate">
                Platform Governance Desk
              </p>
            </div>
          </div>

          <nav aria-label="Admin Navigation" className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-primary-container text-on-primary shadow-sm'
                      : 'text-midnight-text-variant hover:bg-midnight-container hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-midnight-container text-primary-fixed'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-midnight-border space-y-3">
          <div className="px-2">
            <p className="text-xs font-bold text-white truncate">{user?.fullName}</p>
            <p className="text-[11px] text-midnight-text-variant truncate">
              {user?.email || 'Verified Administrator'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full h-10 rounded-full bg-midnight-container hover:bg-error-crimson/20 text-xs font-semibold text-midnight-text-primary hover:text-rose-200 flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="lg:pl-64 flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-surface-container-lowest/95 backdrop-blur-xl border-b border-outline-border/70 px-4 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden w-8 h-8 rounded-lg bg-midnight-surface text-tertiary-soft flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </span>
            <div>
              <h1 className="font-display text-base sm:text-lg font-extrabold text-on-surface truncate">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Platform Overview'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="relative hidden sm:block w-56 lg:w-72">
              <Search className="w-3.5 h-3.5 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter tables, emails, actions..."
                className="w-full h-9 pl-8 pr-3 rounded-full bg-surface-container-low border border-outline-border text-xs focus:outline-none focus:border-primary-container"
              />
            </div>

            <button
              type="button"
              onClick={refreshAll}
              className="h-9 px-3 rounded-full border border-outline-border bg-surface-container-low hover:bg-surface-container text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-primary-container ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">Sync</span>
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              className="lg:hidden h-9 px-3 rounded-full border border-outline-border text-xs font-semibold text-on-surface-variant hover:text-error-crimson"
            >
              Sign out
            </button>
          </div>
        </header>

        {/* Mobile Tab Strip */}
        <div className="lg:hidden overflow-x-auto border-b border-outline-border bg-surface-container-lowest px-4 py-2 flex items-center gap-1.5">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.path)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                  active
                    ? 'bg-primary-container text-on-primary'
                    : 'bg-surface-container-low text-on-surface-variant'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 lg:px-8 py-6 space-y-5">
          {banner && (
            <div
              role="status"
              className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center justify-between gap-2 ${
                banner.tone === 'ok'
                  ? 'bg-status-confirmed-bg border-primary-fixed text-status-confirmed-text'
                  : 'bg-status-shortfall-bg border-error-crimson/25 text-status-shortfall-text'
              }`}
            >
              <span>{banner.text}</span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                aria-label="Dismiss banner"
                className="p-1 opacity-70 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <AdminOverviewTab
              overview={overview}
              loading={loading}
              onNavigateTab={navigateTab}
            />
          )}

          {activeTab === 'institutions' && (
            <AdminInstitutionsTab
              institutions={institutions}
              usersList={usersList}
              searchQuery={searchQuery}
              onCreateInstitution={async (data) => {
                await apiRequest('/admin/institutions', { method: 'POST', body: data });
                setBanner({ tone: 'ok', text: `Onboarded institution "${data.name}".` });
                refreshAll();
              }}
              onToggleInstitutionStatus={async (inst) => {
                const nextStatus = inst.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
                await apiRequest(`/admin/institutions/${inst.id}/status`, {
                  method: 'PATCH',
                  body: { status: nextStatus },
                });
                setBanner({ tone: 'ok', text: `${inst.name} marked ${nextStatus}.` });
                refreshAll();
              }}
              onAddProduct={async (instId, product) => {
                await apiRequest(`/admin/institutions/${instId}/products`, {
                  method: 'POST',
                  body: product,
                });
                setBanner({ tone: 'ok', text: `Published credit product "${product.name}".` });
                refreshAll();
              }}
              onToggleProductActive={async (productId, isActive) => {
                await apiRequest(`/admin/products/${productId}`, {
                  method: 'PATCH',
                  body: { isActive },
                });
                setBanner({ tone: 'ok', text: `Product ${isActive ? 'activated' : 'paused'}.` });
                refreshAll();
              }}
              onAssignStaff={async (instId, staff) => {
                await apiRequest(`/admin/institutions/${instId}/members`, {
                  method: 'POST',
                  body: staff,
                });
                setBanner({ tone: 'ok', text: 'Staff member assigned to lending institution.' });
                refreshAll();
              }}
              onRemoveStaff={async (instId, memberId) => {
                await apiRequest(`/admin/institutions/${instId}/members/${memberId}`, {
                  method: 'DELETE',
                });
                setBanner({ tone: 'ok', text: 'Removed institution staff membership.' });
                refreshAll();
              }}
            />
          )}

          {activeTab === 'users' && (
            <AdminUsersTab
              currentUserId={user?.id || ''}
              usersList={usersList}
              authorizedAdmins={authorizedAdmins}
              envAllowedEmails={envAllowedEmails}
              keyAuthEnabled={keyAuthEnabled}
              searchQuery={searchQuery}
              onUpdateUser={async (userId, role, status) => {
                try {
                  await apiRequest(`/admin/users/${userId}`, {
                    method: 'PATCH',
                    body: { role, status },
                  });
                  setBanner({ tone: 'ok', text: 'User role/status updated and audited.' });
                  refreshAll();
                } catch (err) {
                  setBanner({
                    tone: 'err',
                    text: err instanceof Error ? err.message : 'Failed to update user.',
                  });
                }
              }}
              onAddAuthorizedAdmin={async (data) => {
                try {
                  await apiRequest('/admin/authorized-admins', { method: 'POST', body: data });
                  setBanner({ tone: 'ok', text: `Authorized ${data.email} for Admin Console.` });
                  refreshAll();
                } catch (err) {
                  setBanner({
                    tone: 'err',
                    text: err instanceof Error ? err.message : 'Failed to authorize admin.',
                  });
                }
              }}
              onRevokeAuthorizedAdmin={async (id) => {
                try {
                  await apiRequest(`/admin/authorized-admins/${id}`, { method: 'DELETE' });
                  setBanner({ tone: 'ok', text: 'Revoked administrator allowlist entry.' });
                  refreshAll();
                } catch (err) {
                  setBanner({
                    tone: 'err',
                    text: err instanceof Error ? err.message : 'Failed to revoke admin entry.',
                  });
                }
              }}
            />
          )}

          {activeTab === 'support' && (
            <AdminSupportTab
              tickets={tickets}
              searchQuery={searchQuery}
              onUpdateTicket={async (ticketId, status, resolutionNote) => {
                await apiRequest(`/admin/support-tickets/${ticketId}`, {
                  method: 'PATCH',
                  body: { status, resolutionNote },
                });
                setBanner({ tone: 'ok', text: `Ticket marked ${status.replace('_', ' ')}.` });
                refreshAll();
              }}
            />
          )}

          {activeTab === 'audit' && (
            <AdminAuditTab
              auditData={auditData}
              searchQuery={searchQuery}
              privGrant={privGrant}
              onGrantPrivilegedAccess={async (supportTicketId, justificationReason) => {
                try {
                  const res = await apiRequest<{
                    auditEntry: { id: string };
                    grantExpiresAt: string;
                    diagnosticSnapshot: PrivilegedDiagnosticRow[];
                  }>('/admin/privileged-access', {
                    method: 'POST',
                    body: { supportTicketId, justificationReason },
                  });
                  setPrivGrant({
                    expiresAt: res.grantExpiresAt,
                    auditId: res.auditEntry.id,
                    diagnosticSnapshot: res.diagnosticSnapshot,
                  });
                  setBanner({
                    tone: 'ok',
                    text: 'Time-bound 15-minute privileged diagnostic session opened and audited.',
                  });
                  refreshAll();
                } catch (err) {
                  setBanner({
                    tone: 'err',
                    text: err instanceof Error ? err.message : 'Privileged access denied.',
                  });
                }
              }}
              onProcessOutbox={async () => {
                const res = await apiRequest<{ processed: number; failed: number }>(
                  '/admin/outbox/process',
                  { method: 'POST' }
                );
                setBanner({
                  tone: 'ok',
                  text: `Processed ${res.processed} outbox events (${res.failed} failed).`,
                });
                refreshAll();
              }}
            />
          )}

          {activeTab === 'system' && (
            <AdminSystemTab
              overview={overview}
              onProcessOutbox={async () => {
                const res = await apiRequest<{ processed: number; failed: number }>(
                  '/admin/outbox/process',
                  { method: 'POST' }
                );
                setBanner({
                  tone: 'ok',
                  text: `Processed ${res.processed} outbox events (${res.failed} failed).`,
                });
                refreshAll();
              }}
              onResetDemoData={async () => {
                const res = await apiRequest<{ message: string }>('/admin/demo-data/reset', {
                  method: 'POST',
                });
                setBanner({ tone: 'ok', text: res.message });
                refreshAll();
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
};
