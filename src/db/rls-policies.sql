-- Defense-in-depth PostgreSQL Row-Level Security (RLS) policy blueprint.
-- Applied alongside Express server-side RBAC, business membership, institution tenant,
-- and consent-guard enforcement on all /api/v1 routes.

ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE consent_access_events ENABLE ROW LEVEL SECURITY;

-- Example tenant-scoped policies using strictly transaction-local session settings:
-- SELECT set_config('app.current_user_id', '<uuid>', true);
-- SELECT set_config('app.current_user_role', 'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN', true);
-- (Uses transaction-local set_config(..., true) / SET LOCAL via withRlsTransaction();
--  NEVER session-scoped SET on shared pg.Pool connections.)

CREATE POLICY vendor_business_isolation ON businesses
  USING (
    current_setting('app.current_user_role', true) = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM business_memberships bm
      WHERE bm.business_id = businesses.id
        AND bm.user_id::text = current_setting('app.current_user_id', true)
    )
  );

CREATE POLICY vendor_transaction_isolation ON transactions
  USING (
    current_setting('app.current_user_role', true) = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM business_memberships bm
      WHERE bm.business_id = transactions.business_id
        AND bm.user_id::text = current_setting('app.current_user_id', true)
    )
  );

CREATE POLICY consent_party_isolation ON consents
  USING (
    current_setting('app.current_user_role', true) = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM vendors v
      WHERE v.id = consents.vendor_id
        AND v.user_id::text = current_setting('app.current_user_id', true)
    )
    OR EXISTS (
      SELECT 1 FROM institution_members im
      WHERE im.institution_id = consents.institution_id
        AND im.user_id::text = current_setting('app.current_user_id', true)
    )
  );
