import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  ChevronDown,
  LogOut,
  Store,
  UserCheck,
  UserCog,
} from 'lucide-react';
import { AppRoute, useSamriddhi } from '../context/SamriddhiContext';
import { UserRole } from '../types/domain';

export const AppShellHeader: React.FC = () => {
  const {
    users,
    currentUser,
    isDemoMode,
    route,
    navigate,
    switchPersona,
    signOut,
    userNotifications,
    markAllNotificationsRead,
  } = useSamriddhi();

  const [personaOpen, setPersonaOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  if (!currentUser) return null;

  const isLender = currentUser.role === UserRole.LENDER_OFFICER;

  const vendorTabs: Array<{ label: string; path: AppRoute }> = [
    { label: 'Overview', path: '/app/overview' },
    { label: 'Cash Ledger', path: '/app/ledger' },
    { label: 'Microloans', path: '/app/loans' },
    { label: 'Financial Health', path: '/app/health' },
    { label: 'Privacy Vault', path: '/app/privacy' },
    { label: 'Profile & Settings', path: '/app/profile' },
  ];

  const lenderTabs: Array<{ label: string; path: AppRoute }> = [
    { label: 'Portfolio Summary', path: '/lender/portfolio' },
    { label: 'Borrower Risk Pipeline', path: '/lender/borrowers' },
    { label: 'Application Review', path: '/lender/applications' },
    { label: 'Profile & Settings', path: '/lender/profile' },
  ];

  const activeTabs = isLender ? lenderTabs : vendorTabs;
  const profileRoute: AppRoute = isLender ? '/lender/profile' : '/app/profile';
  const unreadCount = userNotifications.filter((n) => !n.read).length;

  const initials = currentUser.name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-[#E5E3DC]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-4">
          {/* Left: Brand Wordmark + Navigation Tabs */}
          <div className="flex items-center gap-6 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="text-xl font-bold tracking-tight text-[#0F4C3A] font-editorial whitespace-nowrap shrink-0"
            >
              Samriddhi
            </button>

            <nav aria-label="Workspace Views" className="hidden md:flex items-center gap-1">
              {activeTabs.map((tab) => {
                const isActive = route === tab.path;
                return (
                  <button
                    key={tab.path}
                    type="button"
                    onClick={() => navigate(tab.path)}
                    className={`relative px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isActive ? 'text-[#0F4C3A]' : 'text-[#5A655E] hover:text-[#17211C]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {isActive && (
                      <motion.div
                        layoutId="activePill"
                        transition={{ type: 'spring', stiffness: 300, damping: 28 }}
                        className="absolute bottom-0 left-2 right-2 h-0.5 bg-[#0F4C3A] rounded-full"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right: Notification Bell, Active Profile Menu & Sign Out */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="relative">
              <button
                type="button"
                aria-label={`Notifications (${unreadCount} unread)`}
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setPersonaOpen(false);
                }}
                className="relative p-2 rounded-lg border border-[#E5E3DC] bg-[#FBFBF9] hover:border-[#0F4C3A] text-[#17211C] transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 px-1.5 py-0.2 bg-[#D9822B] text-white text-[10px] font-bold rounded-full font-mono-num">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#E5E3DC] rounded-xl shadow-lg p-4 z-50">
                  <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#E5E3DC]">
                    <span className="text-xs font-semibold text-[#17211C]">
                      Account Alerts ({userNotifications.length})
                    </span>
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="text-xs font-medium text-[#0F4C3A] hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto space-y-2.5">
                    {userNotifications.length === 0 ? (
                      <p className="text-xs text-[#5A655E] py-4 text-center">
                        No alerts for this account.
                      </p>
                    ) : (
                      userNotifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-3 rounded-lg border text-xs ${
                            n.read
                              ? 'bg-[#FBFBF9] border-[#E5E3DC]'
                              : 'bg-[#FFF8F1] border-[#F5D0A9]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-semibold text-[#17211C]">
                            <span>{n.title}</span>
                            <span className="text-[11px] font-normal text-[#5A655E]">
                              {n.timestamp}
                            </span>
                          </div>
                          <p className="text-[#4A5550] mt-1 leading-relaxed">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Active Session Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setPersonaOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-[#E5E3DC] bg-[#FBFBF9] hover:border-[#0F4C3A] transition-colors flex items-center gap-2.5 text-left"
              >
                <div className="w-7 h-7 rounded-md bg-[#0F4C3A] text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {initials}
                </div>
                <div className="hidden sm:block max-w-[160px]">
                  <p className="text-xs font-semibold text-[#17211C] truncate">
                    {currentUser.name}
                  </p>
                  <p className="text-[11px] text-[#5A655E] truncate">
                    {currentUser.businessName}
                  </p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#5A655E] shrink-0" />
              </button>

              {personaOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E5E3DC] rounded-xl shadow-lg p-3 z-50">
                  <div className="px-2 py-1.5 border-b border-[#E5E3DC] mb-2">
                    <p className="text-[11px] font-semibold text-[#5A655E]">
                      {isDemoMode ? 'Test Demo Sandbox' : 'Authenticated Session'} ·{' '}
                      {currentUser.role === UserRole.LENDER_OFFICER
                        ? 'Lender Officer'
                        : 'Vendor'}
                    </p>
                    <p className="text-xs font-semibold text-[#17211C] mt-0.5">
                      {currentUser.businessName}
                    </p>
                    <p className="text-[11px] text-[#5A655E]">
                      {currentUser.location} · {currentUser.badgeCode}
                    </p>
                  </div>

                  {/* Profile & Shop Settings Quick Link */}
                  <button
                    type="button"
                    onClick={() => {
                      navigate(profileRoute);
                      setPersonaOpen(false);
                    }}
                    className="w-full px-2.5 py-2 mb-2 rounded-lg text-left text-xs font-semibold text-[#0F4C3A] bg-[#0F4C3A]/5 hover:bg-[#0F4C3A]/10 flex items-center gap-2 transition-colors"
                  >
                    <UserCog className="w-4 h-4 shrink-0" />
                    <span>Edit Profile &amp; Shop Settings</span>
                  </button>

                  {/* Demo Persona Switcher: Strictly rendered ONLY in Demo Mode (`isDemoMode === true`).
                      Completely hidden for real authenticated users (`auth.currentUser != null` or `isDemo === false`). */}
                  {isDemoMode && users.length > 1 && (
                    <div className="pt-2 border-t border-[#E5E3DC]">
                      <p className="px-2 text-[11px] font-semibold text-[#5A655E] mb-1.5">
                        Switch Test Demo Account:
                      </p>
                      <div className="space-y-1 max-h-52 overflow-y-auto mb-2">
                        {users.map((u) => {
                          const isCurrent = u.id === currentUser.id;
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => {
                                switchPersona(u.id);
                                setPersonaOpen(false);
                              }}
                              className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between transition-colors ${
                                isCurrent
                                  ? 'bg-[#0F4C3A]/10 text-[#0F4C3A] font-semibold'
                                  : 'hover:bg-[#F4F3EE] text-[#17211C]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {u.role === UserRole.LENDER_OFFICER ? (
                                  <UserCheck className="w-3.5 h-3.5 text-[#D9822B] shrink-0" />
                                ) : (
                                  <Store className="w-3.5 h-3.5 text-[#0F4C3A] shrink-0" />
                                )}
                                <div className="truncate">
                                  <p className="truncate">{u.name}</p>
                                  <p className="text-[11px] text-[#5A655E] truncate">
                                    {u.businessName}
                                  </p>
                                </div>
                              </div>
                              <span className="text-[10px] text-[#5A655E] shrink-0 ml-2">
                                {u.role === UserRole.LENDER_OFFICER ? 'Lender' : 'Vendor'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-[#E5E3DC] flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setPersonaOpen(false);
                        signOut();
                      }}
                      className="w-full px-3 py-2 text-xs font-semibold text-[#C62828] hover:bg-[#C62828]/5 rounded-md inline-flex items-center justify-center gap-1.5"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => signOut()}
              className="px-3 py-1.5 text-xs font-semibold text-[#C62828] border border-[#E5E3DC] hover:border-[#C62828] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Mobile Horizontal Tab Navigation (< 768px) */}
        <nav
          aria-label="Mobile Workspace Views"
          className="flex md:hidden items-center gap-1 overflow-x-auto py-2 border-t border-[#E5E3DC]"
        >
          {activeTabs.map((tab) => {
            const isActive = route === tab.path;
            return (
              <button
                key={tab.path}
                type="button"
                onClick={() => navigate(tab.path)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'bg-[#0F4C3A] text-white'
                    : 'text-[#5A655E] hover:bg-[#F4F3EE] hover:text-[#17211C]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
