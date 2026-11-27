import React, { useState } from 'react';
import {
  Home,
  BookOpen,
  Landmark,
  TrendingUp,
  FileBarChart2,
  User,
  Bell,
  HelpCircle,
  LogOut,
  X,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { OfflineIndicator, PWAInstallButton } from './PWAControls';
import { VendorHomeV0 } from './vendor/VendorHomeV0';
import { VendorBusinessV1 } from './vendor/VendorBusinessV1';
import { VendorLoansV2 } from './vendor/VendorLoansV2';
import { VendorCashPlanV3 } from './vendor/VendorCashPlanV3';
import { VendorReportsV4 } from './vendor/VendorReportsV4';
import { VendorProfileV5 } from './vendor/VendorProfileV5';

const VENDOR_TABS = [
  { id: 'home', path: '/app/home', label: 'Home', icon: Home },
  { id: 'business', path: '/app/business', label: 'Business', icon: BookOpen },
  { id: 'loans', path: '/app/loans', label: 'Loans', icon: Landmark },
  { id: 'cash-plan', path: '/app/cash-plan', label: 'Cash Plan', icon: TrendingUp },
  { id: 'reports', path: '/app/reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'profile', path: '/app/profile', label: 'Profile', icon: User },
] as const;

export const VendorWorkspace: React.FC = () => {
  const {
    route,
    navigate,
    user,
    businesses,
    activeBusinessId,
    setActiveBusinessId,
    notifications,
    markNotificationRead,
    logout,
  } = usePlatform();

  const [showNotif, setShowNotif] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const cleanRoute = route.split('?')[0];
  const activeTab =
    VENDOR_TABS.find((t) => cleanRoute === t.path || cleanRoute.startsWith(`${t.path}/`)) ||
    VENDOR_TABS[0];

  const unreadCount = notifications.filter((n) => !n.readAt).length;

  return (
    <div className="min-h-screen bg-[#FBFBF9] text-[#17211C] flex flex-col">
      <OfflineIndicator />

      {/* Desktop + Mobile Top Header (single compact bar, ≤ 64px) */}
      <header className="sticky top-0 z-30 bg-[#FBFBF9]/95 backdrop-blur-sm border-b border-[#E5E3DC]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Zone 1: Brand + Multi-Business Switcher */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 lg:flex-initial">
            <button
              type="button"
              onClick={() => navigate('/app/home')}
              className="text-base sm:text-xl font-bold tracking-tight text-[#0F4C3A] font-editorial whitespace-nowrap shrink-0"
            >
              Samriddhi
            </button>
            {businesses.length > 0 && (
              <select
                aria-label="Switch active business"
                value={activeBusinessId || ''}
                onChange={(e) => setActiveBusinessId(e.target.value)}
                className="min-w-0 w-full max-w-[135px] sm:max-w-[220px] min-h-[36px] px-2 py-1 text-xs font-medium bg-white border border-[#E5E3DC] rounded-lg text-[#17211C] truncate focus:outline-none focus:border-[#0F4C3A]"
              >
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.businessName}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Zone 2: Desktop Navigation Switcher (V0–V5) */}
          <nav
            aria-label="Vendor Workspace Navigation"
            className="hidden lg:flex items-center gap-1 shrink-0"
          >
            {VENDOR_TABS.map((t) => {
              const isActive = activeTab.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigate(t.path)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#0F4C3A] text-white'
                      : 'text-[#4A5550] hover:text-[#17211C] hover:bg-[#F4F3EE]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Compact Utility Actions */}
          <div className="flex items-center gap-1 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setShowNotif(true)}
              className="relative min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-lg text-[#4A5550] hover:bg-[#F4F3EE]"
              aria-label="Open notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D9822B]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowHelp(true)}
              className="hidden sm:flex min-w-[40px] min-h-[40px] items-center justify-center rounded-lg text-[#4A5550] hover:bg-[#F4F3EE]"
              aria-label="Help & Accounting Guide"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/app/profile')}
              className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#4A5550] hover:bg-[#F4F3EE]"
              aria-label="Profile & Settings"
            >
              <User className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              className="min-h-[38px] px-2.5 py-1.5 text-xs font-medium text-[#4A5550] hover:text-[#A63A1F] hover:bg-[#F4F3EE] rounded-lg inline-flex items-center gap-1"
              title={`Sign out (${user?.fullName || 'Vendor'})`}
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area (padded bottom on mobile for fixed nav bar) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
        {activeTab.id === 'home' && <VendorHomeV0 />}
        {activeTab.id === 'business' && <VendorBusinessV1 />}
        {activeTab.id === 'loans' && <VendorLoansV2 />}
        {activeTab.id === 'cash-plan' && <VendorCashPlanV3 />}
        {activeTab.id === 'reports' && <VendorReportsV4 />}
        {activeTab.id === 'profile' && <VendorProfileV5 />}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (5 core tabs, ≥44px touch targets, ≤64px height) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5E3DC] h-16 px-1"
      >
        <div className="grid grid-cols-5 h-full max-w-lg mx-auto">
          {VENDOR_TABS.slice(0, 5).map((t) => {
            const Icon = t.icon;
            const isActive = activeTab.id === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => navigate(t.path)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-medium transition-colors ${
                  isActive ? 'text-[#0F4C3A] font-semibold' : 'text-[#5A655E]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Notifications Drawer */}
      {showNotif && (
        <div className="fixed inset-0 z-50 bg-black/40 flex justify-end">
          <div className="bg-white w-full max-w-md h-full flex flex-col border-l border-[#E5E3DC]">
            <div className="p-5 border-b border-[#E5E3DC] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#17211C]">
                Alerts &amp; Notifications ({unreadCount} unread)
              </h2>
              <button
                type="button"
                onClick={() => setShowNotif(false)}
                className="p-2 text-[#5A655E] hover:text-[#17211C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#E5E3DC] p-4">
              {notifications.length === 0 ? (
                <p className="text-xs text-[#5A655E] py-6 text-center">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`py-3.5 space-y-1 text-xs ${n.readAt ? 'opacity-65' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#17211C]">{n.title}</span>
                      <span className="text-[11px] text-[#5A655E]">
                        {new Date(n.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-[#4A5550] leading-relaxed">{n.message}</p>
                    <div className="flex items-center gap-3 pt-1">
                      {n.actionRoute && (
                        <button
                          type="button"
                          onClick={() => {
                            void markNotificationRead(n.id);
                            setShowNotif(false);
                            navigate(n.actionRoute!);
                          }}
                          className="text-xs font-semibold text-[#0F4C3A] hover:underline"
                        >
                          Open
                        </button>
                      )}
                      {!n.readAt && (
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(n.id)}
                          className="text-xs text-[#5A655E] hover:text-[#17211C]"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Help Modal */}
      {showHelp && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E3DC] rounded-xl max-w-md w-full p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[#E5E3DC]">
              <h3 className="text-base font-semibold text-[#17211C]">
                Samriddhi Accounting Guardrails
              </h3>
              <button type="button" onClick={() => setShowHelp(false)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[#4A5550] leading-relaxed">
              <strong>1. Loans Are Liabilities:</strong> Disbursed loan capital is tracked as
              reserved funds—never added to your earned shop sales.
            </p>
            <p className="text-[#4A5550] leading-relaxed">
              <strong>2. Household Firewall:</strong> Family spending reduces your personal buffer
              without inflating business operating expenses and stays private from lenders by
              default.
            </p>
            <p className="text-[#4A5550] leading-relaxed">
              <strong>3. Reversal-Safe Ledger:</strong> Mistakes are corrected via offsetting
              reversals so your financial audit trail stays trustworthy.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
