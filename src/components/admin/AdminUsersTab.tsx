import React, { useState } from 'react';
import { Lock, ShieldAlert, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
import type { AdminUserRow, AuthorizedAdminRow } from './adminTypes';

interface AdminUsersTabProps {
  currentUserId: string;
  usersList: AdminUserRow[];
  authorizedAdmins: AuthorizedAdminRow[];
  envAllowedEmails: string[];
  keyAuthEnabled: boolean;
  searchQuery: string;
  onUpdateUser: (userId: string, role?: string, status?: string) => Promise<void>;
  onAddAuthorizedAdmin: (data: { email: string; fullName?: string; note?: string }) => Promise<void>;
  onRevokeAuthorizedAdmin: (id: string) => Promise<void>;
}

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  currentUserId,
  usersList,
  authorizedAdmins,
  envAllowedEmails,
  keyAuthEnabled,
  searchQuery,
  onUpdateUser,
  onAddAuthorizedAdmin,
  onRevokeAuthorizedAdmin,
}) => {
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'REAL' | 'VENDOR' | 'LENDER' | 'PLATFORM_ADMIN'>('ALL');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [addingAdmin, setAddingAdmin] = useState(false);

  const filteredUsers = usersList.filter((u) => {
    if (roleFilter === 'REAL' && u.isDemo) return false;
    if (roleFilter === 'VENDOR' && u.role !== 'VENDOR') return false;
    if (roleFilter === 'LENDER' && u.role !== 'LENDER_OFFICER' && u.role !== 'LENDER_ADMIN') return false;
    if (roleFilter === 'PLATFORM_ADMIN' && u.role !== 'PLATFORM_ADMIN') return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.mobile || '').toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  const activeDbAdmins = authorizedAdmins.filter((a) => a.isActive);

  return (
    <div className="space-y-6">
      {/* Authorized Platform Admin Allowlist Governance Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-midnight-surface text-midnight-text-primary rounded-[24px] p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-midnight-container text-tertiary-soft text-xs font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Authorized Admin Gate</span>
            </span>
            <span className="text-[11px] font-semibold text-midnight-text-variant">
              {keyAuthEnabled ? 'Passkey Active' : 'Google Allowlist Only'}
            </span>
          </div>

          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Strict Admin Access Control
            </h2>
            <p className="text-xs text-midnight-text-variant mt-1 leading-relaxed">
              Only emails explicitly listed below (or configured in{' '}
              <code className="text-primary-fixed">ADMIN_ALLOWED_EMAILS</code>) may authenticate
              into the Platform Admin Console. Public signup &amp; demo switches are blocked.
            </p>
          </div>

          {envAllowedEmails.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-midnight-text-variant">
                Environment Allowlist (ADMIN_ALLOWED_EMAILS)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {envAllowedEmails.map((em) => (
                  <span
                    key={em}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-midnight-container border border-midnight-border text-[11px] font-mono text-primary-fixed"
                  >
                    <Lock className="w-3 h-3" />
                    {em}
                  </span>
                ))}
              </div>
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setAddingAdmin(true);
              try {
                await onAddAuthorizedAdmin({
                  email: adminEmail.trim(),
                  fullName: adminName.trim() || undefined,
                  note: adminNote.trim() || undefined,
                });
                setAdminEmail('');
                setAdminName('');
                setAdminNote('');
              } finally {
                setAddingAdmin(false);
              }
            }}
            className="space-y-2.5 pt-2 border-t border-midnight-border/70"
          >
            <p className="text-xs font-bold text-white flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-tertiary-soft" />
              <span>Authorize Admin Email</span>
            </p>
            <input
              type="email"
              required
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="admin@company.com"
              className="w-full h-9 px-3 rounded-xl bg-midnight-container border border-midnight-border text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Full Name (optional)"
                className="h-9 px-3 rounded-xl bg-midnight-container border border-midnight-border text-xs text-white"
              />
              <input
                type="text"
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder="Department / Note"
                className="h-9 px-3 rounded-xl bg-midnight-container border border-midnight-border text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={addingAdmin}
              className="w-full h-9 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold"
            >
              {addingAdmin ? 'Authorizing...' : 'Grant Admin Allowlist Access'}
            </button>
          </form>
        </div>

        {/* Active Allowlist Table */}
        <div className="lg:col-span-7 bg-surface-container-lowest border border-outline-border rounded-[24px] p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-outline-border">
            <h3 className="font-display text-base font-bold text-on-surface">
              Database Authorized Admin Allowlist ({activeDbAdmins.length})
            </h3>
            <span className="text-xs text-on-surface-variant">Synced on user role promotion</span>
          </div>
          {activeDbAdmins.length === 0 ? (
            <div className="py-10 text-center text-xs text-on-surface-variant space-y-1">
              <ShieldAlert className="w-5 h-5 mx-auto text-tertiary" />
              <p>No database-level admin emails added yet (using environment allowlist/passkey).</p>
            </div>
          ) : (
            <div className="divide-y divide-outline-border/60 max-h-72 overflow-y-auto">
              {activeDbAdmins.map((entry) => (
                <div key={entry.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-on-surface font-mono truncate">{entry.email}</p>
                    <p className="text-[11px] text-on-surface-variant truncate">
                      {entry.fullName || 'Administrator'} · {entry.note || 'Authorized'} · Added{' '}
                      {new Date(entry.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onRevokeAuthorizedAdmin(entry.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-error-crimson/30 text-error-crimson hover:bg-status-shortfall-bg text-xs font-semibold shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Revoke</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Platform Users & RBAC Table */}
      <div className="bg-surface-container-lowest border border-outline-border rounded-[20px] p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-outline-border">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-primary-container" />
            <h2 className="font-display text-base font-bold text-on-surface">
              Platform Users &amp; Role Governance ({filteredUsers.length})
            </h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL', label: 'All Accounts' },
                { id: 'REAL', label: 'Live Users Only' },
                { id: 'VENDOR', label: 'Vendors' },
                { id: 'LENDER', label: 'Lenders' },
                { id: 'PLATFORM_ADMIN', label: 'Admins' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setRoleFilter(chip.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  roleFilter === chip.id
                    ? 'bg-primary-container text-on-primary'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-outline-border text-on-surface-variant uppercase tracking-wider">
                <th className="py-2.5 pr-3">Name &amp; Contact</th>
                <th className="py-2.5 px-2">Role</th>
                <th className="py-2.5 px-2">Account Status</th>
                <th className="py-2.5 px-2">Type</th>
                <th className="py-2.5 pl-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-border/60">
              {filteredUsers.map((u) => {
                const isSelf = u.id === currentUserId;
                return (
                  <tr key={u.id} className="hover:bg-surface-container-low/60">
                    <td className="py-3 pr-3">
                      <p className="font-bold text-on-surface">
                        {u.fullName} {isSelf && <span className="text-[10px] text-primary-container">(You)</span>}
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
                        {u.email || u.mobile || 'Mobile pending'}
                      </p>
                    </td>
                    <td className="py-3 px-2">
                      <select
                        aria-label={`Role for ${u.fullName}`}
                        disabled={isSelf}
                        value={u.role}
                        onChange={(e) => void onUpdateUser(u.id, e.target.value, undefined)}
                        className="px-2.5 py-1.5 border border-outline-border rounded-xl bg-surface-container-low text-xs font-semibold disabled:opacity-60"
                      >
                        <option value="VENDOR">VENDOR</option>
                        <option value="LENDER_OFFICER">LENDER_OFFICER</option>
                        <option value="LENDER_ADMIN">LENDER_ADMIN</option>
                        <option value="PLATFORM_ADMIN">PLATFORM_ADMIN</option>
                      </select>
                    </td>
                    <td className="py-3 px-2">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          u.status === 'ACTIVE'
                            ? 'bg-status-confirmed-bg text-status-confirmed-text'
                            : 'bg-status-shortfall-bg text-status-shortfall-text'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="py-3 px-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          u.isDemo
                            ? 'bg-status-draft-bg text-status-draft-text'
                            : 'bg-status-reported-bg text-status-reported-text'
                        }`}
                      >
                        {u.isDemo ? 'SAMPLE SEED' : 'LIVE USER'}
                      </span>
                    </td>
                    <td className="py-3 pl-2 text-right">
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() =>
                          void onUpdateUser(
                            u.id,
                            undefined,
                            u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
                          )
                        }
                        className="px-3 py-1.5 border border-outline-border rounded-full text-xs font-semibold hover:bg-surface-container-low disabled:opacity-40"
                      >
                        {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
