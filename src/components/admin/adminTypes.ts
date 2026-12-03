export type AdminTab =
  | 'overview'
  | 'institutions'
  | 'users'
  | 'support'
  | 'audit'
  | 'system';

export interface DatabaseDiagnostics {
  mode: string;
  dialect: string;
  hostConfigured: boolean;
  isEphemeralFallback: boolean;
  schemaReady: boolean;
  lastError: string | null;
}

export interface AdminOverviewPayload {
  generatedAt: string;
  kpis: {
    usersTotal: number;
    realUsersCount: number;
    vendorsCount: number;
    lendersCount: number;
    adminsCount: number;
    suspendedUsersCount: number;
    institutionsActive: number;
    institutionsTotal: number;
    loansDisbursed: number;
    outstandingPortfolioPaise: number;
    applicationsOpen: number;
    ticketsOpen: number;
    ticketsHighPriority: number;
    outboxPending: number;
    outboxFailed: number;
    privilegedEventsCount: number;
  };
  recentAuditLogs: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string;
    isPrivilegedAccess: boolean;
    privilegedReason?: string | null;
    createdAt: string;
  }>;
  databaseDiagnostics: DatabaseDiagnostics;
  securityConfig: {
    keyAuthEnabled: boolean;
    envAllowedEmails: string[];
    dbAllowedCount: number;
  };
}

export interface LoanProductAdminRow {
  id: string;
  institutionId: string;
  name: string;
  loanStructure: string;
  minAmountPaise: number;
  maxAmountPaise: number;
  annualInterestRatePct: string;
  processingFeePct: string;
  minTenureMonths: number;
  maxTenureMonths: number;
  isActive: boolean;
}

export interface InstitutionMemberAdminRow {
  id: string;
  institutionId: string;
  userId: string;
  designation: string;
  memberRole: string;
  badgeCode: string;
  user: {
    id: string;
    fullName: string;
    email?: string | null;
    mobile: string;
    role: string;
  } | null;
}

export interface InstitutionAdminRow {
  id: string;
  name: string;
  registrationCode: string;
  location: string;
  status: string;
  isDemo?: boolean;
  productsCount: number;
  staffCount: number;
  products?: LoanProductAdminRow[];
  members?: InstitutionMemberAdminRow[];
}

export interface AdminUserRow {
  id: string;
  fullName: string;
  mobile: string;
  email?: string | null;
  role: string;
  status: string;
  isDemo: boolean;
  createdAt?: string;
}

export interface AuthorizedAdminRow {
  id: string;
  email: string;
  fullName?: string | null;
  note?: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface SupportTicketRow {
  id: string;
  reporterUserId: string;
  reporterName: string;
  subject: string;
  description?: string | null;
  category: string;
  status: string;
  priority: string;
  resolutionNote?: string | null;
  createdAt: string;
}

export interface AuditPayload {
  auditLogs: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string;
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
    lastError?: string | null;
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

export interface PrivilegedDiagnosticRow {
  id: string;
  businessId: string;
  businessName: string;
  businessLocation?: string;
  periodLabel: string;
  totalIncomePaise: number;
  totalOperatingExpensePaise: number;
  totalHouseholdDrawPaise: number;
  netBusinessCashFlowPaise: number;
  availableCashPaise: number;
  calculatedAt: string;
}
