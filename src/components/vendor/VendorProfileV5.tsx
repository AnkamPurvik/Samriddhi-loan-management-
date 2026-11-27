import React, { useState } from 'react';
import { Building2, CheckCircle2, Plus, UserCog, X } from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { apiRequest } from '../../lib/apiClient';

export const VendorProfileV5: React.FC = () => {
  const { user, vendor, businesses, activeBusinessId, setActiveBusinessId, refreshSession } =
    usePlatform();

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

  // Add second/additional business form
  const [bizName, setBizName] = useState('');
  const [bizType, setBizType] = useState('Retail Kirana');
  const [bizLocation, setBizLocation] = useState('');
  const [creatingBiz, setCreatingBiz] = useState(false);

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
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[#5A655E]">
          V5 Profile &amp; Preferences · Accessibility &amp; Multi-Business Manager
        </p>
        <h1 className="text-2xl font-semibold text-[#17211C] font-editorial tracking-tight mt-0.5">
          Account Settings &amp; Businesses
        </h1>
      </div>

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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: User & Accessibility Settings */}
        <div className="lg:col-span-6 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <div className="flex items-center gap-2 pb-4 mb-4 border-b border-[#E5E3DC]">
            <UserCog className="w-5 h-5 text-[#0F4C3A]" />
            <h2 className="text-base font-semibold text-[#17211C]">
              Vendor Profile &amp; Accessibility
            </h2>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#4A5550] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#4A5550] mb-1">
                  Registered Mobile
                </label>
                <input
                  type="text"
                  disabled
                  value={user?.mobile || ''}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num bg-[#F4F3EE] border border-[#E5E3DC] rounded-lg text-[#5A655E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4A5550] mb-1">
                  Preferred Language
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg bg-white"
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
              <p className="text-xs font-semibold text-[#17211C]">
                Accessibility &amp; Privacy Toggles
              </p>
              <label className="flex items-center justify-between p-3 rounded-lg border border-[#E5E3DC] cursor-pointer">
                <span className="text-xs text-[#17211C]">Large Readable Text Mode</span>
                <input
                  type="checkbox"
                  checked={largeText}
                  onChange={(e) => setLargeText(e.target.checked)}
                  className="accent-[#0F4C3A]"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-lg border border-[#E5E3DC] cursor-pointer">
                <span className="text-xs text-[#17211C]">High-Contrast Borders &amp; Labels</span>
                <input
                  type="checkbox"
                  checked={highContrast}
                  onChange={(e) => setHighContrast(e.target.checked)}
                  className="accent-[#0F4C3A]"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-lg border border-[#E5E3DC] cursor-pointer">
                <span className="text-xs text-[#17211C]">Simplified Mode (Focus on Essentials)</span>
                <input
                  type="checkbox"
                  checked={simplifiedMode}
                  onChange={(e) => setSimplifiedMode(e.target.checked)}
                  className="accent-[#0F4C3A]"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-lg bg-[#FDF8EE] border border-[#EED8B5] cursor-pointer">
                <div className="pr-3">
                  <p className="text-xs font-semibold text-[#17211C]">
                    Private Household Cash Tracking (Opt-In)
                  </p>
                  <p className="text-[11px] text-[#5A655E]">
                    Tracks family draws in your own buffer math while keeping them redacted from
                    lenders.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={householdOptIn}
                  onChange={(e) => setHouseholdOptIn(e.target.checked)}
                  className="accent-[#D9822B]"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg disabled:opacity-60"
            >
              {savingProfile ? 'Saving Preferences...' : 'Save Profile Settings'}
            </button>
          </form>
        </div>

        {/* Right: Multi-Business Manager */}
        <div className="lg:col-span-6 space-y-5">
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 pb-3 border-b border-[#E5E3DC]">
              <Building2 className="w-5 h-5 text-[#0F4C3A]" />
              <h2 className="text-base font-semibold text-[#17211C]">
                Your Businesses ({businesses.length})
              </h2>
            </div>

            <div className="space-y-2.5">
              {businesses.map((biz) => {
                const isSelected = biz.id === activeBusinessId;
                return (
                  <div
                    key={biz.id}
                    className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-[#F0F7F4] border-[#0F4C3A]'
                        : 'bg-[#FBFBF9] border-[#E5E3DC]'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#17211C]">{biz.businessName}</p>
                      <p className="text-xs text-[#5A655E]">
                        {biz.businessType} · {biz.location} · {biz.operatingDaysPerWeek} days/wk
                      </p>
                    </div>
                    {isSelected ? (
                      <span className="text-xs font-semibold text-[#0F4C3A] inline-flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Active</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveBusinessId(biz.id)}
                        className="min-h-[36px] px-3 py-1 text-xs font-semibold text-[#0F4C3A] bg-white border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-md"
                      >
                        Switch
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-[#E5E3DC] rounded-xl p-6">
            <h3 className="text-sm font-semibold text-[#17211C] mb-3 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#0F4C3A]" />
              <span>Add Another Business Stall or Enterprise</span>
            </h3>
            <form onSubmit={handleCreateBusiness} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#4A5550] mb-1">
                  Business Name
                </label>
                <input
                  type="text"
                  required
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                  placeholder="e.g., Laxmi Vegetable Cart"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">Category</label>
                  <input
                    type="text"
                    required
                    value={bizType}
                    onChange={(e) => setBizType(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    City / Market
                  </label>
                  <input
                    type="text"
                    required
                    value={bizLocation}
                    onChange={(e) => setBizLocation(e.target.value)}
                    placeholder="e.g., Jaipur"
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={creatingBiz}
                className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-[#0F4C3A] bg-[#F4F3EE] hover:bg-[#E5E3DC] rounded-lg disabled:opacity-60"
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
