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
      setBanner({ tone: 'err', text: err instanceof Error ? err.message : 'Status update failed.' });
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
      setBanner({ tone: 'err', text: err instanceof Error ? err.message : 'Failed to resolve ticket.' });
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
      setBanner({ tone: 'err', text: err instanceof Error ? err.message : 'Outbox trigger failed.' });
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

  const NAV: Array<{ id: AdminTab; path: string; label: string; icon: React.ElementType }> = [
    { id: 'institutions', path: '/admin/institutions', label: 'Institutions', icon: Building2 },
    { id: 'users', path: '/admin/users', label: 'Users & Roles', icon: Users },
    { id: 'support', path: '/admin/support', label: 'Support Queue', icon: LifeBuoy },
    { id: 'audit', path: '/admin/audit', label: 'Audit & Security', icon: ShieldCheck },
    { id: 'demo', path: '/admin/demo', label: 'Demo Data Controls', icon: DatabaseBackup },
  ];

  return (
    <div className="min-h-screen bg-[#FBFBF9] text-[#17211C] flex flex-col">
      <OfflineIndicator />

      <header className="sticky top-0 z-30 bg-[#FBFBF9]/95 backdrop-blur-sm border-b border-[#E5E3DC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-xl font-bold text-[#0F4C3A] font-editorial">Samriddhi</span>
            <span className="text-xs text-[#5A655E]">Platform Admin Console</span>
          </div>

          <nav className="hidden md:flex items-center gap-1">
            {NAV.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => navigate(n.path)}
                className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  activeTab === n.id
                    ? 'bg-[#0F4C3A] text-white'
                    : 'text-[#4A5550] hover:bg-[#F4F3EE]'
                }`}
              >
                {n.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => void logout()}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-[#4A5550] hover:text-[#A63A1F] hover:bg-[#F4F3EE] rounded-lg inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>

        <div className="md:hidden flex overflow-x-auto border-t border-[#E5E3DC] px-2 py-1.5 gap-1">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => navigate(n.path)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                activeTab === n.id ? 'bg-[#0F4C3A] text-white' : 'text-[#5A655E]'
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
            className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
              banner.tone === 'ok'
                ? 'bg-[#F0F7F4] border-[#C8E0D6] text-[#0F4C3A]'
                : 'bg-[#FDF2EF] border-[#F0C8BE] text-[#A63A1F]'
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
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-3">
              <h1 className="text-lg font-semibold text-[#17211C] pb-3 border-b border-[#E5E3DC]">
                Onboarded Lending Institutions ({institutions.length})
              </h1>
              <div className="divide-y divide-[#E5E3DC]">
                {institutions.map((inst) => (
                  <div
                    key={inst.id}
                    className="py-3.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#17211C]">{inst.name}</p>
                      <p className="text-[#5A655E] mt-0.5">
                        {inst.registrationCode} · {inst.location} · {inst.productsCount} products ·{' '}
                        {inst.staffCount} staff · <strong>{inst.status}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleInstStatus(inst)}
                      className="min-h-[36px] px-3 py-1 text-xs font-semibold border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-lg"
                    >
                      {inst.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-5">
              <h2 className="text-base font-semibold text-[#17211C] mb-3">
                Onboard New Partner Institution
              </h2>
              <form onSubmit={handleOnboardInstitution} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-[#4A5550] mb-1">Institution Name</label>
                  <input
                    type="text"
                    required
                    value={instName}
                    onChange={(e) => setInstName(e.target.value)}
                    placeholder="e.g., Gramin Vikas Credit Cooperative"
                    className="w-full min-h-[42px] px-3 py-2 border border-[#E5E3DC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#4A5550] mb-1">
                    RBI / Registration Code
                  </label>
                  <input
                    type="text"
                    required
                    value={instCode}
                    onChange={(e) => setInstCode(e.target.value)}
                    placeholder="NBFC-MFI-2026-019"
                    className="w-full min-h-[42px] px-3 py-2 font-mono-num border border-[#E5E3DC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#4A5550] mb-1">Location</label>
                  <input
                    type="text"
                    required
                    value={instLoc}
                    onChange={(e) => setInstLoc(e.target.value)}
                    placeholder="Pune, Maharashtra"
                    className="w-full min-h-[42px] px-3 py-2 border border-[#E5E3DC] rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg"
                >
                  Onboard Institution
                </button>
              </form>
            </div>
          </div>
        )}

        {/* USERS & ROLES */}
        {activeTab === 'users' && (
          <div className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-[#E5E3DC]">
              <h1 className="text-lg font-semibold text-[#17211C]">
                Users &amp; Role Access Control ({usersList.length})
              </h1>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FBFBF9] border-b border-[#E5E3DC] text-[#5A655E]">
                    <th className="py-3 px-4 font-semibold">User</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E3DC]">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#17211C]">{u.fullName}</p>
                        <p className="text-[11px] text-[#5A655E]">
                          {u.mobile} {u.email ? `· ${u.email}` : ''}{' '}
                          {u.isDemo ? '· Demo Seed' : '· Live Account'}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono-num">{u.role}</td>
                      <td className="py-3 px-4 font-semibold">{u.status}</td>
                      <td className="py-3 px-4 text-right">
                        {u.id !== user?.id && (
                          <button
                            type="button"
                            onClick={() => handleUpdateUserStatus(u)}
                            className="px-2.5 py-1 text-xs font-semibold border border-[#E5E3DC] hover:border-[#0F4C3A] rounded"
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
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-3">
            <h1 className="text-lg font-semibold text-[#17211C] pb-3 border-b border-[#E5E3DC]">
              Support &amp; Exception Escalations ({tickets.length})
            </h1>
            <div className="divide-y divide-[#E5E3DC]">
              {tickets.map((t) => (
                <div
                  key={t.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#17211C]">
                      {t.ticketCode} — {t.subject}
                    </p>
                    <p className="text-[#4A5550] mt-1">{t.description}</p>
                    <p className="text-[#5A655E] mt-1">
                      Status: <strong>{t.status}</strong>
                      {t.resolutionNote ? ` · ${t.resolutionNote}` : ''}
                    </p>
                  </div>
                  {t.status !== 'RESOLVED' && (
                    <button
                      type="button"
                      onClick={() => handleResolveTicket(t.id)}
                      className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg whitespace-nowrap"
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
              <div className="lg:col-span-6 bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-4">
                <div className="flex items-center gap-2 pb-3 border-b border-[#E5E3DC]">
                  <Lock className="w-4 h-4 text-[#D9822B]" />
                  <h2 className="text-base font-semibold text-[#17211C]">
                    Controlled Privileged Access (Break-Glass Audit)
                  </h2>
                </div>
                <p className="text-xs text-[#4A5550]">
                  Time-bound 15-minute read-only diagnostic grant. Every invocation mandates writing
                  a permanent, flagged <code>audit_logs</code> record with support ticket and
                  reason.
                </p>
                <form onSubmit={handlePrivilegedAccess} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-medium text-[#4A5550] mb-1">
                      Support Ticket Reference
                    </label>
                    <input
                      type="text"
                      required
                      value={privTicketRef}
                      onChange={(e) => setPrivTicketRef(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 font-mono-num border border-[#E5E3DC] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#4A5550] mb-1">
                      Mandatory Justification (min 10 chars)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={10}
                      value={privJustification}
                      onChange={(e) => setPrivJustification(e.target.value)}
                      placeholder="Investigating UPI mismatch on installment #2 per ticket SUP-2026-014"
                      className="w-full min-h-[42px] px-3 py-2 border border-[#E5E3DC] rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[42px] py-2 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg"
                  >
                    Open Audited 15-Min Diagnostic Session
                  </button>
                </form>
                {privGrantResult && (
                  <p className="text-xs text-[#0F4C3A] bg-[#F0F7F4] border border-[#C8E0D6] rounded-lg p-3">
                    Active read-only grant expires at{' '}
                    {new Date(privGrantResult.grantExpiresAt).toLocaleTimeString()} · Loaded{' '}
                    {privGrantResult.count} financial summary snapshots.
                  </p>
                )}
              </div>

              {/* Outbox Worker Monitor */}
              <div className="lg:col-span-6 bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between pb-3 border-b border-[#E5E3DC]">
                  <h2 className="text-base font-semibold text-[#17211C]">
                    Transactional Outbox Worker ({auditData.outboxEvents.length})
                  </h2>
                  <button
                    type="button"
                    onClick={handleProcessOutbox}
                    className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#0F4C3A] bg-[#F0F7F4] rounded-lg inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Poll Batch Now</span>
                  </button>
                </div>
                <div className="divide-y divide-[#E5E3DC] max-h-64 overflow-y-auto text-xs">
                  {auditData.outboxEvents.map((ev) => (
                    <div key={ev.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#17211C]">{ev.eventType}</p>
                        <p className="text-[11px] text-[#5A655E]">
                          {ev.aggregateType} · attempts: {ev.attempts}
                        </p>
                      </div>
                      <span
                        className={`font-semibold ${
                          ev.state === 'PROCESSED' ? 'text-[#0F4C3A]' : 'text-[#9A5B13]'
                        }`}
                      >
                        {ev.state}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Immutable Audit Log Stream */}
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-[#17211C] pb-3 border-b border-[#E5E3DC]">
                Immutable System Audit Trail ({auditData.auditLogs.length})
              </h2>
              <div className="divide-y divide-[#E5E3DC] max-h-80 overflow-y-auto text-xs">
                {auditData.auditLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div>
                      <p className="font-semibold text-[#17211C]">
                        {log.action}
                        {log.isPrivilegedAccess ? ' · PRIVILEGED ACCESS' : ''}
                      </p>
                      <p className="text-[11px] text-[#5A655E]">
                        {log.actorName} ({log.actorRole}) · {log.entityType}
                        {log.privilegedReason ? ` · Reason: ${log.privilegedReason}` : ''}
                      </p>
                    </div>
                    <span className="font-mono-num text-[#5A655E]">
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
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 max-w-2xl space-y-4">
            <h1 className="text-lg font-semibold text-[#17211C]">
              Quarantined Demo Seed Reset Controls
            </h1>
            <p className="text-xs text-[#4A5550] leading-relaxed">
              Reset the seeded Vendor (<em>Ananya Devi</em>), Lender Officer (<em>Vikram Rathore</em>
              ), and demo transactions/loans/consents cleanly back to baseline state. Real user
              accounts registered via Google Auth or OTP are never deleted.
            </p>
            <button
              type="button"
              onClick={handleResetDemoData}
              className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg inline-flex items-center gap-2"
            >
              <DatabaseBackup className="w-4 h-4" />
              <span>Reset Demo Workspace Seed</span>
            </button>
          </div>
        )}
      </main>
    </div>
  );
};
