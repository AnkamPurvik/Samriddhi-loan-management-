import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { formatPaise } from '../../lib/apiClient';
import type { AdminUserRow, InstitutionAdminRow } from './adminTypes';

interface AdminInstitutionsTabProps {
  institutions: InstitutionAdminRow[];
  usersList: AdminUserRow[];
  searchQuery: string;
  onCreateInstitution: (data: { name: string; registrationCode: string; location: string }) => Promise<void>;
  onToggleInstitutionStatus: (inst: InstitutionAdminRow) => Promise<void>;
  onAddProduct: (
    institutionId: string,
    product: {
      name: string;
      loanStructure: 'MICROLOAN' | 'WORKING_CAPITAL_LINE' | 'EQUIPMENT';
      minAmountRupees: number;
      maxAmountRupees: number;
      annualInterestRatePct: number;
      processingFeePct: number;
      minTenureMonths: number;
      maxTenureMonths: number;
    }
  ) => Promise<void>;
  onToggleProductActive: (productId: string, isActive: boolean) => Promise<void>;
  onAssignStaff: (
    institutionId: string,
    staff: { userId: string; designation: string; memberRole: 'LENDER_OFFICER' | 'LENDER_ADMIN' }
  ) => Promise<void>;
  onRemoveStaff: (institutionId: string, memberId: string) => Promise<void>;
}

export const AdminInstitutionsTab: React.FC<AdminInstitutionsTabProps> = ({
  institutions,
  usersList,
  searchQuery,
  onCreateInstitution,
  onToggleInstitutionStatus,
  onAddProduct,
  onToggleProductActive,
  onAssignStaff,
  onRemoveStaff,
}) => {
  const [selectedInstId, setSelectedInstId] = useState<string | null>(institutions[0]?.id || null);
  const [instName, setInstName] = useState('');
  const [instCode, setInstCode] = useState('');
  const [instLoc, setInstLoc] = useState('');
  const [creatingInst, setCreatingInst] = useState(false);

  // Add Product form
  const [prodName, setProdName] = useState('');
  const [prodStructure, setProdStructure] = useState<
    'MICROLOAN' | 'WORKING_CAPITAL_LINE' | 'EQUIPMENT'
  >('MICROLOAN');
  const [prodMinRupees, setProdMinRupees] = useState('10000');
  const [prodMaxRupees, setProdMaxRupees] = useState('150000');
  const [prodApr, setProdApr] = useState('16');
  const [prodFee, setProdFee] = useState('2');
  const [addingProd, setAddingProd] = useState(false);

  // Assign Staff form
  const [staffUserId, setStaffUserId] = useState('');
  const [staffDesignation, setStaffDesignation] = useState('Credit Officer');
  const [staffRole, setStaffRole] = useState<'LENDER_OFFICER' | 'LENDER_ADMIN'>('LENDER_OFFICER');
  const [assigningStaff, setAssigningStaff] = useState(false);

  const filtered = institutions.filter((i) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      i.name.toLowerCase().includes(q) ||
      i.registrationCode.toLowerCase().includes(q) ||
      i.location.toLowerCase().includes(q)
    );
  });

  const activeInst =
    filtered.find((i) => i.id === selectedInstId) ||
    institutions.find((i) => i.id === selectedInstId) ||
    filtered[0] ||
    null;

  const eligibleStaffUsers = usersList.filter((u) => u.status === 'ACTIVE' && u.role !== 'PLATFORM_ADMIN');

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left 7 Cols: Institutions Directory & Add Institution */}
      <div className="xl:col-span-7 space-y-5">
        <div className="bg-surface-container-lowest border border-outline-border rounded-[20px] p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline-border">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary-container" />
              <h2 className="font-display text-base font-bold text-on-surface">
                Partner NBFCs &amp; MFIs ({filtered.length})
              </h2>
            </div>
            <span className="text-xs text-on-surface-variant">Click row to manage products &amp; staff</span>
          </div>

          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-on-surface-variant flex flex-col items-center gap-2">
              <Search className="w-5 h-5 opacity-60" />
              <span>No lending institutions match your search.</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-outline-border text-on-surface-variant uppercase tracking-wider">
                    <th className="py-2.5 pr-3">Institution</th>
                    <th className="py-2.5 px-2">Code</th>
                    <th className="py-2.5 px-2">Products</th>
                    <th className="py-2.5 px-2">Staff</th>
                    <th className="py-2.5 px-2">Status</th>
                    <th className="py-2.5 pl-2 text-right">Control</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-border/60">
                  {filtered.map((inst) => {
                    const isSelected = activeInst?.id === inst.id;
                    return (
                      <tr
                        key={inst.id}
                        onClick={() => setSelectedInstId(inst.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-status-confirmed-bg/50' : 'hover:bg-surface-container-low/70'
                        }`}
                      >
                        <td className="py-3 pr-3">
                          <p className="font-bold text-on-surface">{inst.name}</p>
                          <p className="text-[11px] text-on-surface-variant">{inst.location}</p>
                        </td>
                        <td className="py-3 px-2 font-mono text-[11px] text-on-surface-variant">
                          {inst.registrationCode}
                        </td>
                        <td className="py-3 px-2 tabular-nums font-semibold">{inst.productsCount}</td>
                        <td className="py-3 px-2 tabular-nums font-semibold">{inst.staffCount}</td>
                        <td className="py-3 px-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              inst.status === 'ACTIVE'
                                ? 'bg-status-confirmed-bg text-status-confirmed-text'
                                : 'bg-status-shortfall-bg text-status-shortfall-text'
                            }`}
                          >
                            {inst.status}
                          </span>
                        </td>
                        <td className="py-3 pl-2 text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => void onToggleInstitutionStatus(inst)}
                            className="px-3 py-1 rounded-full text-xs font-semibold border border-outline-border bg-surface-container-lowest hover:bg-surface-container-low"
                          >
                            {inst.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Onboard New Lending Institution */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setCreatingInst(true);
            try {
              await onCreateInstitution({
                name: instName.trim(),
                registrationCode: instCode.trim(),
                location: instLoc.trim(),
              });
              setInstName('');
              setInstCode('');
              setInstLoc('');
            } finally {
              setCreatingInst(false);
            }
          }}
          className="bg-surface-container-lowest border border-outline-border rounded-[20px] p-5 shadow-xs space-y-3"
        >
          <h3 className="font-display text-sm font-bold text-on-surface flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-primary-container" />
            <span>Onboard Partner NBFC / MFI</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={instName}
              onChange={(e) => setInstName(e.target.value)}
              placeholder="Institution Name"
              className="h-10 px-3 text-xs border border-outline-border rounded-xl bg-surface-container-low"
            />
            <input
              type="text"
              required
              value={instCode}
              onChange={(e) => setInstCode(e.target.value)}
              placeholder="Reg. Code (e.g., NBFC-2026-09)"
              className="h-10 px-3 text-xs border border-outline-border rounded-xl bg-surface-container-low font-mono"
            />
            <input
              type="text"
              required
              value={instLoc}
              onChange={(e) => setInstLoc(e.target.value)}
              placeholder="City, State"
              className="h-10 px-3 text-xs border border-outline-border rounded-xl bg-surface-container-low"
            />
          </div>
          <button
            type="submit"
            disabled={creatingInst}
            className="h-10 px-5 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold transition-colors"
          >
            {creatingInst ? 'Onboarding...' : 'Create Regulated Institution'}
          </button>
        </form>
      </div>

      {/* Right 5 Cols: Selected Institution Products & Staff Roster */}
      <div className="xl:col-span-5 space-y-5">
        {activeInst ? (
          <>
            {/* Loan Products Catalog */}
            <div className="bg-surface-container-lowest border border-outline-border rounded-[20px] p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-outline-border">
                <div>
                  <h3 className="font-display text-sm font-bold text-on-surface">
                    Loan Products — {activeInst.name}
                  </h3>
                  <p className="text-[11px] text-on-surface-variant">
                    Published products appear in Vendor credit application pickers
                  </p>
                </div>
                <PackagePlus className="w-4 h-4 text-secondary shrink-0" />
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {(activeInst.products || []).length === 0 ? (
                  <p className="text-xs text-on-surface-variant py-3">
                    No credit products configured yet.
                  </p>
                ) : (
                  (activeInst.products || []).map((prod) => (
                    <div
                      key={prod.id}
                      className="p-3 rounded-xl bg-surface-container-low border border-outline-border/70 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-on-surface truncate">{prod.name}</p>
                        <p className="text-[11px] text-on-surface-variant tabular-nums">
                          {formatPaise(prod.minAmountPaise)}–{formatPaise(prod.maxAmountPaise)} ·{' '}
                          {prod.annualInterestRatePct}% p.a. · {prod.processingFeePct}% fee
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onToggleProductActive(prod.id, !prod.isActive)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                          prod.isActive
                            ? 'bg-status-confirmed-bg text-status-confirmed-text'
                            : 'bg-status-draft-bg text-status-draft-text'
                        }`}
                      >
                        {prod.isActive ? 'Active' : 'Paused'}
                      </button>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setAddingProd(true);
                  try {
                    await onAddProduct(activeInst.id, {
                      name: prodName.trim(),
                      loanStructure: prodStructure,
                      minAmountRupees: Number(prodMinRupees) || 10000,
                      maxAmountRupees: Number(prodMaxRupees) || 150000,
                      annualInterestRatePct: Number(prodApr) || 16,
                      processingFeePct: Number(prodFee) || 2,
                      minTenureMonths: 3,
                      maxTenureMonths: 24,
                    });
                    setProdName('');
                  } finally {
                    setAddingProd(false);
                  }
                }}
                className="space-y-2.5 pt-2 border-t border-outline-border/70"
              >
                <p className="text-xs font-bold text-on-surface">Add Loan Product</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="Product Name"
                    className="h-9 px-3 text-xs border border-outline-border rounded-xl bg-surface-container-low"
                  />
                  <select
                    value={prodStructure}
                    onChange={(e) => setProdStructure(e.target.value as any)}
                    className="h-9 px-2.5 text-xs border border-outline-border rounded-xl bg-surface-container-low"
                  >
                    <option value="MICROLOAN">Microloan</option>
                    <option value="WORKING_CAPITAL_LINE">Working Capital</option>
                    <option value="EQUIPMENT">Equipment Loan</option>
                  </select>
                </div>
                <div className="grid grid-cols-4 gap-2 text-xs">
                  <input
                    type="number"
                    min={1000}
                    value={prodMinRupees}
                    onChange={(e) => setProdMinRupees(e.target.value)}
                    placeholder="Min ₹"
                    title="Minimum ₹"
                    className="h-9 px-2 text-xs border border-outline-border rounded-lg tabular-nums"
                  />
                  <input
                    type="number"
                    min={1000}
                    value={prodMaxRupees}
                    onChange={(e) => setProdMaxRupees(e.target.value)}
                    placeholder="Max ₹"
                    title="Maximum ₹"
                    className="h-9 px-2 text-xs border border-outline-border rounded-lg tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    value={prodApr}
                    onChange={(e) => setProdApr(e.target.value)}
                    placeholder="APR %"
                    title="Annual APR %"
                    className="h-9 px-2 text-xs border border-outline-border rounded-lg tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.25"
                    min={0}
                    value={prodFee}
                    onChange={(e) => setProdFee(e.target.value)}
                    placeholder="Fee %"
                    title="Processing Fee %"
                    className="h-9 px-2 text-xs border border-outline-border rounded-lg tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  disabled={addingProd}
                  className="w-full h-9 rounded-full bg-secondary hover:bg-secondary-container text-on-secondary text-xs font-semibold"
                >
                  {addingProd ? 'Publishing Product...' : 'Publish Loan Product'}
                </button>
              </form>
            </div>

            {/* Staff Roster Assignment */}
            <div className="bg-surface-container-lowest border border-outline-border rounded-[20px] p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-outline-border">
                <h3 className="font-display text-sm font-bold text-on-surface flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-primary-container" />
                  <span>Assigned Credit Officers ({(activeInst.members || []).length})</span>
                </h3>
                <CheckCircle2 className="w-4 h-4 text-primary-container" />
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {(activeInst.members || []).length === 0 ? (
                  <p className="text-xs text-on-surface-variant">No staff assigned yet.</p>
                ) : (
                  (activeInst.members || []).map((m) => (
                    <div
                      key={m.id}
                      className="p-2.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-on-surface truncate">
                          {m.user?.fullName || m.userId}
                        </p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          {m.designation} · {m.memberRole}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onRemoveStaff(activeInst.id, m.id)}
                        className="p-1.5 text-on-surface-variant hover:text-error-crimson rounded-full"
                        title="Remove staff membership"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!staffUserId) return;
                  setAssigningStaff(true);
                  try {
                    await onAssignStaff(activeInst.id, {
                      userId: staffUserId,
                      designation: staffDesignation.trim() || 'Credit Officer',
                      memberRole: staffRole,
                    });
                    setStaffUserId('');
                  } finally {
                    setAssigningStaff(false);
                  }
                }}
                className="space-y-2 pt-2 border-t border-outline-border/70"
              >
                <select
                  required
                  value={staffUserId}
                  onChange={(e) => setStaffUserId(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-outline-border rounded-xl bg-surface-container-low"
                >
                  <option value="">Select user to assign...</option>
                  {eligibleStaffUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.email || u.mobile || u.role})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={staffDesignation}
                    onChange={(e) => setStaffDesignation(e.target.value)}
                    placeholder="Designation"
                    className="h-9 px-3 text-xs border border-outline-border rounded-xl"
                  />
                  <select
                    value={staffRole}
                    onChange={(e) => setStaffRole(e.target.value as any)}
                    className="h-9 px-2.5 text-xs border border-outline-border rounded-xl bg-surface-container-low"
                  >
                    <option value="LENDER_OFFICER">Lender Officer</option>
                    <option value="LENDER_ADMIN">Lender Admin</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={assigningStaff || !staffUserId}
                  className="w-full h-9 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold disabled:opacity-50"
                >
                  {assigningStaff ? 'Assigning...' : 'Assign User to Institution'}
                </button>
              </form>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};
