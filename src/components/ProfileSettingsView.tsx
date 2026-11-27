import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  LogOut,
  Save,
  ShieldCheck,
  Store,
  UserCheck,
  UserCog,
  Wallet,
} from 'lucide-react';
import { useSamriddhi } from '../context/SamriddhiContext';
import { BusinessCategoryType, UserRole } from '../types/domain';
import { formatINR } from '../utils/calculations';
import { HELP_TOOLTIPS, HelpTooltip } from './HelpTooltip';

export const ProfileSettingsView: React.FC = () => {
  const {
    currentUser,
    isDemoMode,
    firebaseUser,
    vendorFinancials,
    vendorTransactions,
    vendorLoans,
    currentVendorConsent,
    updateUserProfile,
    toggleConsentPermission,
    signOut,
  } = useSamriddhi();

  const [name, setName] = useState(currentUser?.name || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [businessName, setBusinessName] = useState(currentUser?.businessName || '');
  const [businessCategory, setBusinessCategory] = useState<BusinessCategoryType>(
    currentUser?.businessCategory || 'Tailor & Apparel'
  );
  const [location, setLocation] = useState(currentUser?.location || '');
  const [operatingYears, setOperatingYears] = useState(
    String(currentUser?.operatingYears ?? 3)
  );
  const [initialWorkingCapital, setInitialWorkingCapital] = useState(
    String(currentUser?.initialWorkingCapital ?? 0)
  );
  const [designation, setDesignation] = useState(
    currentUser?.designation || 'Credit & Risk Officer'
  );

  const [saveMessage, setSaveMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!currentUser) return;
    setName(currentUser.name);
    setPhone(currentUser.phone);
    setEmail(currentUser.email || '');
    setBusinessName(currentUser.businessName);
    setBusinessCategory(currentUser.businessCategory);
    setLocation(currentUser.location);
    setOperatingYears(String(currentUser.operatingYears));
    setInitialWorkingCapital(String(currentUser.initialWorkingCapital));
    setDesignation(currentUser.designation || 'Credit & Risk Officer');
  }, [currentUser]);

  if (!currentUser) return null;

  const isLender = currentUser.role === UserRole.LENDER_OFFICER;
  const previewFloat = Number(initialWorkingCapital) || 0;
  const previewAvailableCash =
    previewFloat +
    vendorFinancials.netBusinessCashFlow -
    vendorFinancials.totalHouseholdDraws;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSaveMessage('');

    if (!name.trim()) {
      setErrorMessage('Please enter your full name.');
      return;
    }
    if (!phone.trim() || phone.trim().length < 10) {
      setErrorMessage('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!businessName.trim()) {
      setErrorMessage(
        isLender
          ? 'Please enter your lending institution name.'
          : 'Please enter your shop or enterprise name.'
      );
      return;
    }
    if (!location.trim()) {
      setErrorMessage('Please enter your city or operating location.');
      return;
    }

    setIsSaving(true);
    try {
      await updateUserProfile({
        name,
        phone,
        email,
        businessName,
        businessCategory: isLender ? 'MFI Operations' : businessCategory,
        location,
        operatingYears: Math.max(1, Number(operatingYears) || 1),
        initialWorkingCapital: previewFloat,
        designation,
      });
      setSaveMessage(
        'Profile & shop settings saved. All cash-flow and readiness metrics updated immediately.'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not update profile settings.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportSummary = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      accountMode: isDemoMode ? 'DEMO_SANDBOX' : 'AUTHENTICATED_USER',
      profile: currentUser,
      financialSummary: vendorFinancials,
      transactionsCount: vendorTransactions.length,
      transactions: vendorTransactions,
      loansCount: vendorLoans.length,
      loans: vendorLoans,
      consentSettings: currentVendorConsent,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `samriddhi-profile-${currentUser.badgeCode.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#0F4C3A]/10 text-[#0F4C3A] flex items-center justify-center shrink-0">
            <UserCog className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0F4C3A]">
              <span>
                {isLender ? 'Institutional Officer Settings' : 'Vendor Profile & Shop Settings'}
              </span>
              <span>·</span>
              <span className="font-mono-num">{currentUser.badgeCode}</span>
              {!isDemoMode && (
                <>
                  <span>·</span>
                  <span className="text-[#2E7D32]">Verified Account</span>
                </>
              )}
            </div>
            <h2 className="text-xl font-semibold text-[#17211C] font-sans mt-0.5">
              Manage Personal Identity, {isLender ? 'Institution' : 'Shop'} Details &amp; Starting
              Float
            </h2>
            <p className="text-xs text-[#5A6550] mt-1">
              Updates made here immediately recalculate your ledger balances, loan readiness, and
              header identity.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportSummary}
            className="px-3.5 py-2 text-xs font-semibold text-[#0F4C3A] bg-[#FBFBF9] border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-lg transition-colors inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Data (JSON)</span>
          </button>
          <button
            type="button"
            onClick={() => signOut()}
            className="px-3.5 py-2 text-xs font-semibold text-[#C62828] bg-white border border-[#E5E3DC] hover:border-[#C62828] rounded-lg transition-colors inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 8 Columns: Editable Profile & Enterprise Form */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-8 bg-white border border-[#E5E3DC] rounded-xl p-6 sm:p-8 space-y-6"
        >
          <div className="pb-4 border-b border-[#E5E3DC] flex items-center justify-between">
            <div className="flex items-center gap-2">
              {isLender ? (
                <UserCheck className="w-4 h-4 text-[#D9822B]" />
              ) : (
                <Store className="w-4 h-4 text-[#0F4C3A]" />
              )}
              <h3 className="text-base font-semibold text-[#17211C] font-sans">
                1. Personal &amp; Contact Information
              </h3>
            </div>
            <span className="text-xs text-[#5A655E]">
              Role: {isLender ? 'Lender Officer' : 'MSME Vendor'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-full-name"
                className="block text-xs font-medium text-[#17211C] mb-1"
              >
                Full Name
              </label>
              <input
                id="profile-full-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-phone"
                className="block text-xs font-medium text-[#17211C] mb-1"
              >
                Registered Mobile Number (+91)
              </label>
              <input
                id="profile-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A] font-mono-num"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-email"
              className="block text-xs font-medium text-[#17211C] mb-1"
            >
              Email Address {firebaseUser ? '(Linked to Google Sign-In)' : '(Optional)'}
            </label>
            <input
              id="profile-email"
              type="email"
              readOnly={Boolean(firebaseUser?.email)}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className={`w-full px-3.5 py-2.5 text-sm border border-[#E5E3DC] rounded-lg focus:outline-none ${
                firebaseUser?.email
                  ? 'bg-[#F4F3EE] text-[#5A655E] cursor-not-allowed'
                  : 'bg-[#FBFBF9] focus:border-[#0F4C3A]'
              }`}
            />
          </div>

          <div className="pt-4 pb-3 border-b border-[#E5E3DC]">
            <h3 className="text-base font-semibold text-[#17211C] font-sans">
              2. {isLender ? 'Institution & Regional Cluster Details' : 'Shop, Category & Working Capital'}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-biz-name"
                className="block text-xs font-medium text-[#17211C] mb-1"
              >
                {isLender ? 'Lending Institution Name' : 'Business / Shop Name'}
              </label>
              <input
                id="profile-biz-name"
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder={
                  isLender ? 'Enter MFI or Bank Name' : 'Enter your shop or enterprise name'
                }
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
              />
            </div>

            {isLender ? (
              <div>
                <label
                  htmlFor="profile-designation"
                  className="block text-xs font-medium text-[#17211C] mb-1"
                >
                  Official Officer Designation
                </label>
                <input
                  id="profile-designation"
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="e.g. Senior Credit & Risk Officer"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="profile-category"
                  className="block text-xs font-medium text-[#17211C] mb-1"
                >
                  Business Category
                </label>
                <select
                  id="profile-category"
                  value={businessCategory}
                  onChange={(e) => setBusinessCategory(e.target.value as BusinessCategoryType)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                >
                  <option value="Tailor & Apparel">Tailor & Apparel</option>
                  <option value="Kirana & Provision">Kirana & Provision</option>
                  <option value="Street Food & Tea">Street Food & Tea</option>
                  <option value="Handloom Artisan">Handloom Artisan</option>
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-location"
                className="block text-xs font-medium text-[#17211C] mb-1"
              >
                {isLender ? 'Regional Cluster / Branch City' : 'Shop Location / Market Cluster'}
              </label>
              <input
                id="profile-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Johari Bazaar, Jaipur"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
              />
            </div>

            {!isLender && (
              <div>
                <label
                  htmlFor="profile-years"
                  className="block text-xs font-medium text-[#17211C] mb-1"
                >
                  Years in Operation
                </label>
                <input
                  id="profile-years"
                  type="number"
                  min={1}
                  max={60}
                  value={operatingYears}
                  onChange={(e) => setOperatingYears(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A] font-mono-num"
                />
              </div>
            )}
          </div>

          {!isLender && (
            <div className="p-4 rounded-xl bg-[#FBFBF9] border border-[#E5E3DC] space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="profile-starting-float"
                  className="text-xs font-semibold text-[#0F4C3A] flex items-center"
                >
                  <Wallet className="w-4 h-4 mr-1.5" />
                  <span>Starting Cash Float / Initial Working Capital (₹)</span>
                  <HelpTooltip
                    label="Starting Cash Float"
                    content={HELP_TOOLTIPS.startingCashFloat}
                  />
                </label>
                <span className="text-xs font-mono-num text-[#5A655E]">
                  Current Saved: {formatINR(currentUser.initialWorkingCapital)}
                </span>
              </div>

              <input
                id="profile-starting-float"
                type="number"
                min={0}
                step={100}
                value={initialWorkingCapital}
                onChange={(e) => setInitialWorkingCapital(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A] font-mono-num"
              />

              <p className="text-xs text-[#4A5550]">
                Live Preview of <strong>Money in Hand (Available Cash)</strong> with this starting
                float:{' '}
                <strong className="font-mono-num text-[#0F4C3A]">
                  {formatINR(previewAvailableCash)}
                </strong>{' '}
                (Starting Float {formatINR(previewFloat)} + Net Business Flow{' '}
                {formatINR(vendorFinancials.netBusinessCashFlow)} &minus; Household Draws{' '}
                {formatINR(vendorFinancials.totalHouseholdDraws)}).
              </p>
            </div>
          )}

          {errorMessage && (
            <p role="alert" className="text-xs font-medium text-[#C62828]">
              {errorMessage}
            </p>
          )}

          {saveMessage && (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-[#2E7D32]/10 border border-[#2E7D32]/30 text-xs font-medium text-[#2E7D32] flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{saveMessage}</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors inline-flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'Saving Changes...' : 'Save Profile & Shop Settings'}</span>
            </button>
          </div>
        </form>

        {/* Right 4 Columns: Account Summary & Quick Consent Controls */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-4">
            <div className="pb-3 border-b border-[#E5E3DC] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#17211C] flex items-center">
                <span>Live Account Snapshot</span>
                <HelpTooltip
                  label="Available Cash"
                  content={HELP_TOOLTIPS.availableCash}
                />
              </span>
              <span className="text-[11px] font-mono-num text-[#0F4C3A] font-semibold">
                {currentUser.badgeCode}
              </span>
            </div>

            {!isLender ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#5A655E]">Starting Cash Float:</span>
                  <span className="font-mono-num font-semibold text-[#17211C]">
                    {formatINR(currentUser.initialWorkingCapital)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A655E]">Net Business Cash Flow:</span>
                  <span className="font-mono-num font-semibold text-[#2E7D32]">
                    {formatINR(vendorFinancials.netBusinessCashFlow)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A655E]">Isolated Household Draws:</span>
                  <span className="font-mono-num font-semibold text-[#D9822B]">
                    -{formatINR(vendorFinancials.totalHouseholdDraws)}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#E5E3DC] flex justify-between text-sm">
                  <span className="font-semibold text-[#17211C]">Money in Hand:</span>
                  <span className="font-mono-num font-bold text-[#0F4C3A]">
                    {formatINR(vendorFinancials.availableCash)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                <p className="text-[#4A5550]">
                  Institution: <strong>{currentUser.businessName}</strong>
                </p>
                <p className="text-[#4A5550]">
                  Designation: <strong>{currentUser.designation || 'Credit & Risk Officer'}</strong>
                </p>
                <p className="text-[#4A5550]">
                  Cluster: <strong>{currentUser.location}</strong>
                </p>
              </div>
            )}
          </div>

          {!isLender && currentVendorConsent && (
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-[#E5E3DC]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F4C3A]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Consented Data Sharing</span>
                  <HelpTooltip
                    label="Consented Data Sharing"
                    content={HELP_TOOLTIPS.consentedDataSharing}
                  />
                </div>
                <p className="text-[11px] text-[#5A655E] mt-1">
                  Quick toggles for what loan officers can see on your profile.
                </p>
              </div>

              <div className="space-y-3">
                {(
                  [
                    {
                      key: 'share30DayAggregatedRevenue',
                      label: '30-Day Shop Sales Summary',
                    },
                    {
                      key: 'shareBusinessExpenseBreakdown',
                      label: 'Shop Expense Ratio',
                    },
                    {
                      key: 'shareHouseholdWithdrawalDetails',
                      label: 'Private Family Expenses (Kept OFF)',
                    },
                  ] as const
                ).map((item) => {
                  const active = currentVendorConsent[item.key];
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="text-[#17211C] font-medium">{item.label}</span>
                      <button
                        type="button"
                        onClick={() => toggleConsentPermission(item.key)}
                        className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                          active
                            ? 'bg-[#0F4C3A] text-white'
                            : 'bg-[#F4F3EE] text-[#5A655E] border border-[#E5E3DC]'
                        }`}
                      >
                        {active ? 'Shared' : 'Private'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
