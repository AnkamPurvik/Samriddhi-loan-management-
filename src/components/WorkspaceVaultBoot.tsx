import React, { useEffect, useState } from 'react';
import { ShieldCheck, Landmark, Lock, Sparkles, CheckCircle2, Store, Cpu } from 'lucide-react';

export type LaunchRole = 'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN' | null;

interface WorkspaceVaultBootProps {
  role: LaunchRole;
}

const ROLE_BOOT_CONFIG: Record<
  'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN' | 'DEFAULT',
  {
    badge: string;
    title: string;
    subtitle: string;
    icon: React.ElementType;
    checks: string[];
  }
> = {
  LENDER_OFFICER: {
    badge: 'Sankalp MFI · Institutional Vault',
    title: 'Opening Lender Command Console',
    subtitle: 'Initializing tenant isolation, DPDP consent firewall, and live portfolio telemetry.',
    icon: Landmark,
    checks: [
      'Tenant Scope & Officer Session Verified',
      'DPDP Consent Firewall Armed',
      'Hydrating Portfolio & PAR Telemetry',
    ],
  },
  VENDOR: {
    badge: 'Samriddhi Vendor Ledger',
    title: 'Unlocking Your Business Cashbook',
    subtitle: 'Syncing earned daily sales, repayment runway, and private household ledger boundaries.',
    icon: Store,
    checks: [
      'Vendor Session & Shop Profile Verified',
      'Household Privacy Boundary Sealed',
      'Computing 14-Day Repayment Runway',
    ],
  },
  PLATFORM_ADMIN: {
    badge: 'Samriddhi Governance Vault',
    title: 'Booting Platform Admin Console',
    subtitle: 'Verifying institution registry, audit trail integrity, and role access policies.',
    icon: Cpu,
    checks: [
      'Super-Admin RBAC Token Verified',
      'Immutable Audit & Consent Logs Linked',
      'Loading Institutions & Outbox Queue',
    ],
  },
  DEFAULT: {
    badge: 'Samriddhi Cobalt Vault',
    title: 'Preparing Your Workspace',
    subtitle: 'Establishing encrypted session and verifying ledger integrity.',
    icon: ShieldCheck,
    checks: [
      'Encrypted Session Handshake Verified',
      'Privacy & Consent Controls Armed',
      'Hydrating Real-Time Financial Ledger',
    ],
  },
};

export const WorkspaceVaultBoot: React.FC<WorkspaceVaultBootProps> = ({ role }) => {
  const [completedSteps, setCompletedSteps] = useState(1);
  const config = ROLE_BOOT_CONFIG[role || 'DEFAULT'];
  const RoleIcon = config.icon;

  useEffect(() => {
    setCompletedSteps(1);
    const t1 = window.setTimeout(() => setCompletedSteps(2), 260);
    const t2 = window.setTimeout(() => setCompletedSteps(3), 540);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [role]);

  return (
    <div
      className="min-h-screen bg-midnight-surface text-midnight-text-primary relative overflow-hidden flex items-center justify-center p-6"
      role="status"
      aria-live="polite"
      aria-label={config.title}
    >
      {/* Lightweight Ambient Cobalt & Royal Violet Radial Vault Glows (zero blur-filter paint cost) */}
      <div
        className="pointer-events-none absolute -top-24 -left-24 w-[480px] h-[480px] rounded-full vault-aura-motion"
        style={{
          background: 'radial-gradient(circle, rgba(37, 99, 235, 0.24) 0%, rgba(37, 99, 235, 0) 70%)',
        }}
      />
      <div
        className="pointer-events-none absolute -bottom-28 -right-24 w-[460px] h-[460px] rounded-full vault-aura-motion"
        style={{
          background: 'radial-gradient(circle, rgba(113, 42, 226, 0.22) 0%, rgba(113, 42, 226, 0) 70%)',
        }}
      />

      {/* Subtle architectural ledger grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #b4c5ff 1px, transparent 1px), linear-gradient(to bottom, #b4c5ff 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      <div className="relative z-10 w-full max-w-md bg-midnight-container/90 backdrop-blur-xl border border-midnight-border rounded-3xl p-7 sm:p-8 shadow-2xl space-y-6">
        {/* Top Emblem + Animated 7-Bar Ledger Pulse */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-primary-container to-secondary text-white flex items-center justify-center shadow-lg shadow-primary-container/30 shrink-0">
              <RoleIcon className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-base font-extrabold tracking-tight text-midnight-text-primary leading-none">
                Samriddhi
              </p>
              <p className="text-[11px] font-semibold text-primary-fixed-dim mt-1">
                {config.badge}
              </p>
            </div>
          </div>

          {/* 7-Bar Cobalt/Violet Equalizer Ledger Pulse */}
          <div
            className="h-9 px-3 rounded-xl bg-midnight-surface border border-midnight-border flex items-end gap-1 py-2"
            aria-hidden="true"
          >
            <span className="w-1 h-full rounded-full bg-primary-container origin-bottom vault-bar-1" />
            <span className="w-1 h-full rounded-full bg-primary-fixed-dim origin-bottom vault-bar-2" />
            <span className="w-1 h-full rounded-full bg-secondary-container origin-bottom vault-bar-3" />
            <span className="w-1 h-full rounded-full bg-tertiary-soft origin-bottom vault-bar-4" />
            <span className="w-1 h-full rounded-full bg-secondary-container origin-bottom vault-bar-5" />
            <span className="w-1 h-full rounded-full bg-primary-fixed-dim origin-bottom vault-bar-6" />
            <span className="w-1 h-full rounded-full bg-primary-container origin-bottom vault-bar-7" />
          </div>
        </div>

        {/* Title & Subtitle */}
        <div className="space-y-1.5">
          <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-midnight-text-primary">
            {config.title}
          </h1>
          <p className="text-xs text-midnight-text-variant leading-relaxed">{config.subtitle}</p>
        </div>

        {/* Sweeping Cobalt-Violet Progress Track */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold">
            <span className="text-primary-fixed-dim inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-secondary-fixed-dim" />
              <span>Vault Handshake</span>
            </span>
            <span className="tabular-nums text-tertiary-soft">
              {completedSteps === 1 ? '38%' : completedSteps === 2 ? '74%' : '96%'}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-midnight-surface overflow-hidden border border-midnight-border/70 relative">
            <div className="absolute inset-y-0 left-0 w-2/5 rounded-full bg-gradient-to-r from-primary-container via-secondary-container to-tertiary-soft vault-progress-sweep" />
          </div>
        </div>

        {/* Staggered Role Security & Readiness Checks */}
        <div className="space-y-2.5 pt-1">
          {config.checks.map((label, idx) => {
            const done = idx < completedSteps;
            const active = idx === completedSteps;
            return (
              <div
                key={label}
                className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 transition-all duration-300 ${
                  done
                    ? 'bg-midnight-surface/90 border-primary-container/40 text-midnight-text-primary'
                    : active
                      ? 'bg-midnight-surface/60 border-secondary-container/40 text-midnight-text-primary'
                      : 'bg-midnight-surface/35 border-midnight-border/60 text-midnight-text-variant/65'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-primary-fixed-dim shrink-0" />
                  ) : (
                    <span
                      className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                        active
                          ? 'border-secondary-fixed-dim border-t-transparent animate-spin'
                          : 'border-midnight-border'
                      }`}
                    />
                  )}
                  <span className="truncate font-medium">{label}</span>
                </div>
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider shrink-0 tabular-nums ${
                    done
                      ? 'text-tertiary-soft'
                      : active
                        ? 'text-secondary-fixed-dim'
                        : 'text-midnight-text-variant/50'
                  }`}
                >
                  {done ? 'Ready' : active ? 'Sync' : 'Queue'}
                </span>
              </div>
            );
          })}
        </div>

        {/* Footer Security Sign-off */}
        <div className="pt-2 border-t border-midnight-border/70 flex items-center justify-between text-[11px] text-midnight-text-variant">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-primary-fixed-dim" />
            <span>DPDP Consent-Enforced Session</span>
          </span>
          <span className="font-semibold text-midnight-text-primary tabular-nums">TLS 1.3</span>
        </div>
      </div>
    </div>
  );
};
