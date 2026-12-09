import { serverResponseCache } from './responseCache.ts';

// In-memory cache for consented borrower summaries (immediately invalidated on consent revoke)
export const consentedSummaryCache = new Map<string, { data: unknown; expiresAt: number }>();

export function invalidateInstitutionLenderCache(institutionId?: string | null) {
  if (institutionId) {
    serverResponseCache.invalidateTag(`inst:${institutionId}`);
  } else {
    serverResponseCache.invalidateTag('lender:all');
  }
}

export function invalidateConsentCache(businessId: string, institutionId?: string) {
  for (const key of consentedSummaryCache.keys()) {
    if (key.startsWith(`${businessId}:`) && (!institutionId || key.endsWith(`:${institutionId}`))) {
      consentedSummaryCache.delete(key);
    }
  }
  invalidateInstitutionLenderCache(institutionId);
}
