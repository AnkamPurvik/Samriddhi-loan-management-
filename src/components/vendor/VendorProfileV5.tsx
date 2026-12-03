import React, { useState, useEffect } from 'react';
import {
  Building2,
  CheckCircle2,
  Lock,
  Plus,
  ShieldCheck,
  Store,
  UserCog,
  Wallet,
  X,
} from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { apiRequest, paiseToInputRupees } from '../../lib/apiClient';

const DAYS_LIST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export const VendorProfileV5: React.FC = () => {
  const {
    user,
    vendor,
    businesses,
    activeBusinessId,
    activeBusiness,
    setActiveBusinessId,
    refreshSession,
    bumpDataRevision,
  } = usePlatform();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [language, setLanguage] = useState(user?.language || 'en');
  const [highContrast, setHighContrast] = useState(
    Boolean(user?.accessibilityPrefs?.highContrast)
  );
  const [largeText, setLargeText] = useState(Boolean(user?.accessibilityPrefs?.largeText));
  const [simplifiedMode, setSimplifiedMode] = useState(
    Boolean(user?.accessibilityPrefs?.simplifiedMode)
  );
  const [householdOptIn, setHouseholdOptIn] = useState(Boolean(vendor?.householdTrackingOptIn));
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || '');
      setLanguage(user.language || 'en');
      setHighContrast(Boolean(user.accessibilityPrefs?.highContrast));
      setLargeText(Boolean(user.accessibilityPrefs?.largeText));
      setSimplifiedMode(Boolean(user.accessibilityPrefs?.simplifiedMode));
    }
    if (vendor) {
      setHouseholdOptIn(Boolean(vendor.householdTrackingOptIn));
    }
  }, [user, vendor]);

  // Add second/additional business form
  const [bizName, setBizName] = useState('');
  const [bizType, setBizType] = useState('Retail Kirana');
  const [bizLocation, setBizLocation] = useState('');
  const [creatingBiz, setCreatingBiz] = useState(false);

  // Active Business Settings & Opening Balances
  const [editBizName, setEditBizName] = useState(activeBusiness?.businessName || '');
  const [editBizType, setEditBizType] = useState(activeBusiness?.businessType || '');
  const [editBizLocation, setEditBizLocation] = useState(activeBusiness?.location || '');
  const [editOperatingDays, setEditOperatingDays] = useState<string[]>(
    activeBusiness?.operatingDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  );
  const [editOpeningCash, setEditOpeningCash] = useState(
    activeBusiness ? String(paiseToInputRupees(activeBusiness.openingCashPaise)) : '0'
  );
  const [editOpeningBank, setEditOpeningBank] = useState(
    activeBusiness ? String(paiseToInputRupees(activeBusiness.openingBankPaise)) : '0'
  );
  const [savingBizSettings, setSavingBizSettings] = useState(false);

  useEffect(() => {
    if (activeBusiness) {
      setEditBizName(activeBusiness.businessName);
      setEditBizType(activeBusiness.businessType);
      setEditBizLocation(activeBusiness.location);
      setEditOperatingDays(
        Array.isArray(activeBusiness.operatingDays) && activeBusiness.operatingDays.length > 0
          ? activeBusiness.operatingDays
          : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      );
      setEditOpeningCash(String(paiseToInputRupees(activeBusiness.openingCashPaise)));
      setEditOpeningBank(String(paiseToInputRupees(activeBusiness.openingBankPaise)));
    }
  }, [activeBusiness]);

  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setBanner(null);
    try {
      await apiRequest('/profile', {
        method: 'PATCH',
        body: {
          fullName: fullName.trim() || user?.fullName,
          language,
          accessibilityPrefs: {
            highContrast,
            largeText,
            simplifiedMode,
          },
          householdTrackingOptIn: householdOptIn,
        },
      });
      await refreshSession();
      setBanner({ tone: 'ok', text: 'Profile, language, and accessibility preferences saved.' });
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not update profile.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveActiveBusinessSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId || !activeBusiness) return;
    if (editOperatingDays.length === 0) {
      setBanner({ tone: 'err', text: 'Select at least one operating day.' });
      return;
    }
    setSavingBizSettings(true);
    setBanner(null);
    try {
      await apiRequest(`/businesses/${activeBusinessId}`, {
        method: 'PATCH',
        body: {
          businessName: editBizName.trim(),
          businessType: editBizType.trim(),
          location: editBizLocation.trim() || 'India',
          operatingDays: editOperatingDays,
        },
      });
      await apiRequest('/cashbook/opening', {
        method: 'POST',
        body: {
          businessId: activeBusinessId,
          openingCashRupees: Math.max(0, Number(editOpeningCash) || 0),
          openingBankRupees: Math.max(0, Number(editOpeningBank) || 0),
          startDate: activeBusiness.openingDate || new Date().toISOString().slice(0, 10),
          sourceLabel: 'Updated in Business Settings',
        },
      });
      await refreshSession();
      bumpDataRevision();
      setBanner({
        tone: 'ok',
        text: 'Active shop details, operating days, and opening balances updated.',
      });
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to update business settings.',
      });
    } finally {
      setSavingBizSettings(false);
    }
  };

  const handleCreateBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bizName.trim()) return;
    setCreatingBiz(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ business: { id: string; businessName: string } }>(
        '/businesses',
        {
          method: 'POST',
          body: {
            businessName: bizName.trim(),
            businessType: bizType.trim(),
            location: bizLocation.trim() || 'India',
            operatingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
            operatingYears: 1,
          },
        }
      );
      setBizName('');
      setBizLocation('');
      await refreshSession();
      setActiveBusinessId(res.business.id);
      setBanner({
        tone: 'ok',
        text: `Added "${res.business.businessName}" and switched your active workspace to it.`,
      });
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to create business.',
      });
    } finally {
      setCreatingBiz(false);
    }
  };

  return (
    <div className="space-y-6 pb-6">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-on-surface tracking-tight leading-tight">
            Account Settings &amp; Businesses
          </h1>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-xs font-semibold whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5" />
            Accessibility &amp; Multi-Business
          </span>
        </div>
        <p className="text-sm text-on-surface-variant">
          Manage your shopkeeper profile, language, readability preferences, private household
          firewall, and linked enterprises.
        </p>
      </div>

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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: User & Accessibility Settings */}
        <div className="lg:col-span-6 bg-surface-container-lowest border border-outline-border rounded-[20px] p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)]">
          <div className="flex items-center gap-2.5 pb-4 mb-5 border-b border-outline-border">
            <div className="w-9 h-9 rounded-xl bg-status-confirmed-bg text-primary-container flex items-center justify-center">
              <UserCog className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-on-surface">
                Vendor Profile &amp; Accessibility
              </h2>
              <p className="text-xs text-on-surface-variant">
                Synced across desktop and mobile PWA sessions
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-surface-container-low border border-outline-border rounded-xl text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Registered Mobile
                </label>
                <input
                  type="text"
                  disabled
                  value={user?.mobile || ''}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-semibold tabular-nums bg-surface-container border border-outline-border rounded-xl text-on-surface-variant"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Preferred Language
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-surface-container-low border border-outline-border rounded-xl text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container"
                >
                  <option value="en">English</option>
                  <option value="hi">हिन्दी (Hindi)</option>
                  <option value="mr">मराठी (Marathi)</option>
                  <option value="ta">தமிழ் (Tamil)</option>
                  <option value="te">తెలుగు (Telugu)</option>
                </select>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <p className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                Accessibility &amp; Privacy Toggles
              </p>
              <label className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-low border border-outline-border/70 cursor-pointer hover:bg-surface-container transition-colors">
                <span className="text-xs font-medium text-on-surface">Large Readable Text Mode</span>
                <input
                  type="checkbox"
                  checked={largeText}
                  onChange={(e) => setLargeText(e.target.checked)}
                  className="accent-primary-container w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-low border border-outline-border/70 cursor-pointer hover:bg-surface-container transition-colors">
                <span className="text-xs font-medium text-on-surface">
                  High-Contrast Borders &amp; Labels
                </span>
                <input
                  type="checkbox"
                  checked={highContrast}
                  onChange={(e) => setHighContrast(e.target.checked)}
                  className="accent-primary-container w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-low border border-outline-border/70 cursor-pointer hover:bg-surface-container transition-colors">
                <span className="text-xs font-medium text-on-surface">
                  Simplified Mode (Focus on Essentials)
                </span>
                <input
                  type="checkbox"
                  checked={simplifiedMode}
                  onChange={(e) => setSimplifiedMode(e.target.checked)}
                  className="accent-primary-container w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between p-3.5 rounded-xl bg-status-reported-bg border border-tertiary-soft/40 cursor-pointer">
                <div className="pr-3">
                  <p className="text-xs font-bold text-on-surface inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-tertiary" />
                    <span>Private Household Cash Tracking (Opt-In)</span>
                  </p>
                  <p className="text-[11px] text-on-surface-variant mt-0.5 leading-relaxed">
                    Tracks family draws in your own buffer math while keeping them redacted from
                    lenders.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={householdOptIn}
                  onChange={(e) => setHouseholdOptIn(e.target.checked)}
                  className="accent-primary-container w-4 h-4 shrink-0"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="w-full min-h-[46px] py-2.5 text-sm font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full shadow-md shadow-primary-container/25 transition-all disabled:opacity-60"
            >
              {savingProfile ? 'Saving Preferences...' : 'Save Profile Settings'}
            </button>
          </form>
        </div>

        {/* Right: Multi-Business Manager */}
        <div className="lg:col-span-6 space-y-5">
          <div className="bg-surface-container-lowest border border-outline-border rounded-[20px] p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-outline-border">
              <div className="w-9 h-9 rounded-xl bg-status-confirmed-bg text-primary-container flex items-center justify-center">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-on-surface">
                  Your Businesses ({businesses.length})
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Switch ledgers instantly without losing session context
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {businesses.map((biz) => {
                const isSelected = biz.id === activeBusinessId;
                return (
                  <div
                    key={biz.id}
                    className={`p-4 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'bg-status-confirmed-bg/70 border-primary-container'
                        : 'bg-surface-container-low border-outline-border'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-on-surface truncate">
                        {biz.businessName}
                      </p>
                      <p className="text-xs text-on-surface-variant truncate">
                        {biz.businessType} · {biz.location} · {biz.operatingDaysPerWeek} days/wk
                      </p>
                    </div>
                    {isSelected ? (
                      <span className="text-xs font-bold text-primary-container inline-flex items-center gap-1 shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Active</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveBusinessId(biz.id)}
                        className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-primary-container bg-surface-container-lowest border border-outline-border hover:border-primary-container rounded-full transition-colors shrink-0"
                      >
                        Switch
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {activeBusiness && (
            <form
              onSubmit={handleSaveActiveBusinessSettings}
              className="bg-surface-container-lowest border border-outline-border rounded-[20px] p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-4"
            >
              <div className="flex items-center gap-2.5 pb-3 border-b border-outline-border">
                <div className="w-9 h-9 rounded-xl bg-secondary-fixed text-secondary flex items-center justify-center">
                  <Store className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-bold text-on-surface">
                    Active Shop &amp; Opening Liquidity Settings
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    Adjust physical cash drawer, bank opening float, and operating schedule
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Shop Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editBizName}
                    onChange={(e) => setEditBizName(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm bg-surface-container-low border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Location / Market
                  </label>
                  <input
                    type="text"
                    required
                    value={editBizLocation}
                    onChange={(e) => setEditBizLocation(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm bg-surface-container-low border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1 inline-flex items-center gap-1">
                    <Wallet className="w-3.5 h-3.5 text-primary-container" /> Opening Cash Drawer (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editOpeningCash}
                    onChange={(e) => setEditOpeningCash(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm tabular-nums bg-surface-container-low border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Opening Bank / UPI Float (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editOpeningBank}
                    onChange={(e) => setEditOpeningBank(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm tabular-nums bg-surface-container-low border border-outline-border rounded-xl"
                  />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-on-surface-variant mb-2">Operating Days</p>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS_LIST.map((day) => {
                    const selected = editOperatingDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() =>
                          setEditOperatingDays((prev) =>
                            prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
                          )
                        }
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                          selected
                            ? 'bg-primary-container text-on-primary'
                            : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="submit"
                disabled={savingBizSettings}
                className="w-full min-h-[42px] py-2 text-xs font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full transition-colors disabled:opacity-60"
              >
                {savingBizSettings ? 'Updating Shop Settings...' : 'Save Shop & Opening Liquidity'}
              </button>
            </form>
          )}

          <div className="bg-surface-container-lowest border border-outline-border rounded-[20px] p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)]">
            <h3 className="font-display text-sm font-bold text-on-surface mb-4 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-primary-container" />
              <span>Add Another Business Stall or Enterprise</span>
            </h3>
            <form onSubmit={handleCreateBusiness} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Business Name
                </label>
                <input
                  type="text"
                  required
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                  placeholder="e.g., Laxmi Vegetable Cart"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-surface-container-low border border-outline-border rounded-xl text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                    Category
                  </label>
                  <input
                    type="text"
                    required
                    value={bizType}
                    onChange={(e) => setBizType(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-surface-container-low border border-outline-border rounded-xl text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                    City / Market
                  </label>
                  <input
                    type="text"
                    required
                    value={bizLocation}
                    onChange={(e) => setBizLocation(e.target.value)}
                    placeholder="e.g., Jaipur"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-surface-container-low border border-outline-border rounded-xl text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={creatingBiz}
                className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-primary-container bg-status-confirmed-bg hover:bg-primary-fixed/40 rounded-full transition-colors disabled:opacity-60"
              >
                {creatingBiz ? 'Creating...' : 'Create & Switch to Business'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
