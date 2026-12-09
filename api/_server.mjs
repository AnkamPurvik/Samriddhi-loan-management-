var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/db/bootstrap.ts
import { sql } from "drizzle-orm";
async function runSchemaBootstrap(executor) {
  for (const stmt of SCHEMA_STATEMENTS) {
    await executor.execute(sql.raw(stmt));
  }
  for (const [, constraintName, ddl] of FK_STATEMENTS) {
    const safeBlock = `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '${constraintName}') THEN
        ${ddl};
      END IF;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;`;
    await executor.execute(sql.raw(safeBlock));
  }
}
var SCHEMA_STATEMENTS, FK_STATEMENTS;
var init_bootstrap = __esm({
  "src/db/bootstrap.ts"() {
    SCHEMA_STATEMENTS = [
      `CREATE TABLE IF NOT EXISTS "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"actor_name" text NOT NULL,
	"actor_role" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"is_privileged_access" boolean DEFAULT false NOT NULL,
	"privileged_reason" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "authorized_admins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"full_name" text,
	"note" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"added_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "authorized_admins_email_unique" UNIQUE("email")
)`,
      `CREATE TABLE IF NOT EXISTS "business_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"member_role" text DEFAULT 'OWNER' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "businesses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vendor_id" uuid NOT NULL,
	"business_name" text NOT NULL,
	"business_type" text NOT NULL,
	"location" text DEFAULT 'India' NOT NULL,
	"operating_days_per_week" integer DEFAULT 6 NOT NULL,
	"operating_days" jsonb DEFAULT '["Mon","Tue","Wed","Thu","Fri","Sat"]'::jsonb,
	"operating_years" integer DEFAULT 1 NOT NULL,
	"opening_cash_paise" bigint DEFAULT 0 NOT NULL,
	"opening_bank_paise" bigint DEFAULT 0 NOT NULL,
	"opening_date" text DEFAULT '2026-11-01' NOT NULL,
	"cash_reserved_paise" bigint DEFAULT 0 NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "cash_plan_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"line_date" text NOT NULL,
	"line_type" text NOT NULL,
	"label" text NOT NULL,
	"estimate_amount_paise" bigint NOT NULL,
	"confidence_label" text DEFAULT 'ESTIMATE' NOT NULL,
	"source_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "cash_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"title" text DEFAULT '30-Day Cash Plan' NOT NULL,
	"start_date" text NOT NULL,
	"end_date" text NOT NULL,
	"reserve_floor_paise" bigint DEFAULT 0 NOT NULL,
	"assumptions" jsonb DEFAULT '{"conservativeHaircutPct":25,"optimisticLiftPct":15}'::jsonb,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "consent_access_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"consent_id" uuid,
	"vendor_id" uuid NOT NULL,
	"business_id" uuid,
	"institution_id" uuid,
	"actor_user_id" uuid NOT NULL,
	"actor_name" text NOT NULL,
	"purpose" text NOT NULL,
	"requested_fields" jsonb NOT NULL,
	"returned_fields" jsonb NOT NULL,
	"blocked_fields" jsonb NOT NULL,
	"outcome" text NOT NULL,
	"deny_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vendor_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"allowed_scopes" jsonb NOT NULL,
	"include_household_withdrawals" boolean DEFAULT false NOT NULL,
	"period_days" integer DEFAULT 90 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "daily_closes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"close_date" text NOT NULL,
	"expected_cash_paise" bigint NOT NULL,
	"counted_cash_paise" bigint NOT NULL,
	"variance_paise" bigint NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "data_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid,
	"source_type" text NOT NULL,
	"label" text NOT NULL,
	"verified_status" text DEFAULT 'UNVERIFIED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "expense_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"is_essential" boolean DEFAULT true NOT NULL,
	"is_system_default" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "financial_summaries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"period_label" text NOT NULL,
	"total_income_paise" bigint NOT NULL,
	"total_operating_expense_paise" bigint NOT NULL,
	"total_household_draw_paise" bigint NOT NULL,
	"net_business_cash_flow_paise" bigint NOT NULL,
	"available_cash_paise" bigint NOT NULL,
	"metrics_json" jsonb NOT NULL,
	"calculated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "forecast_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"plan_id" uuid,
	"as_of_date" text NOT NULL,
	"window_start" text NOT NULL,
	"window_end" text NOT NULL,
	"scenario" text NOT NULL,
	"opening_liquid_cash_paise" bigint NOT NULL,
	"expected_receipts_paise" bigint NOT NULL,
	"essential_outflows_paise" bigint NOT NULL,
	"committed_outflows_paise" bigint NOT NULL,
	"planned_household_paise" bigint NOT NULL,
	"reserve_floor_paise" bigint NOT NULL,
	"forecast_cash_for_debt_paise" bigint NOT NULL,
	"contractual_repayments_due_paise" bigint NOT NULL,
	"repayment_gap_paise" bigint NOT NULL,
	"inputs_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "institution_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"designation" text DEFAULT 'Credit Officer' NOT NULL,
	"member_role" text DEFAULT 'LENDER_OFFICER' NOT NULL,
	"badge_code" text DEFAULT 'LND' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "institutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"registration_code" text NOT NULL,
	"location" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "institutions_registration_code_unique" UNIQUE("registration_code")
)`,
      `CREATE TABLE IF NOT EXISTS "loan_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_code" text NOT NULL,
	"vendor_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"product_id" uuid,
	"requested_amount_paise" bigint NOT NULL,
	"tenure_months" integer NOT NULL,
	"purpose" text NOT NULL,
	"use_of_funds" jsonb,
	"status" text DEFAULT 'SUBMITTED' NOT NULL,
	"reviewed_by_user_id" uuid,
	"decision_reason" text,
	"denial_reason_code" text,
	"disbursed_loan_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "loan_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"uploaded_by_user_id" uuid NOT NULL,
	"document_type" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"private_object_key" text NOT NULL,
	"review_status" text DEFAULT 'PENDING' NOT NULL,
	"review_note" text,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "loan_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"name" text NOT NULL,
	"loan_structure" text DEFAULT 'MICROLOAN' NOT NULL,
	"min_amount_paise" bigint NOT NULL,
	"max_amount_paise" bigint NOT NULL,
	"annual_interest_rate_pct" numeric(5, 2) NOT NULL,
	"processing_fee_pct" numeric(5, 2) DEFAULT '2.00' NOT NULL,
	"min_tenure_months" integer DEFAULT 3 NOT NULL,
	"max_tenure_months" integer DEFAULT 24 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "loan_state_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid,
	"loan_id" uuid,
	"from_status" text,
	"to_status" text NOT NULL,
	"actor_user_id" uuid,
	"actor_role" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "loan_terms_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"loan_id" uuid NOT NULL,
	"version_number" integer DEFAULT 1 NOT NULL,
	"terms_snapshot" jsonb NOT NULL,
	"effective_from" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "loans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"loan_code" text NOT NULL,
	"vendor_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"institution_id" uuid,
	"product_id" uuid,
	"lender_name" text NOT NULL,
	"loan_purpose" text NOT NULL,
	"loan_structure" text DEFAULT 'MICROLOAN' NOT NULL,
	"interest_method" text DEFAULT 'REDUCING_BALANCE' NOT NULL,
	"sanctioned_principal_paise" bigint NOT NULL,
	"processing_fee_paise" bigint DEFAULT 0 NOT NULL,
	"disbursed_amount_paise" bigint DEFAULT 0 NOT NULL,
	"outstanding_principal_paise" bigint NOT NULL,
	"annual_interest_rate_pct" numeric(5, 2) NOT NULL,
	"tenure_months" integer NOT NULL,
	"frequency" text DEFAULT 'MONTHLY' NOT NULL,
	"status" text DEFAULT 'DISBURSED' NOT NULL,
	"source_type" text DEFAULT 'EXTERNAL_SELF_REPORTED' NOT NULL,
	"disbursed_date" text,
	"closed_date" text,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"business_id" uuid,
	"channel" text DEFAULT 'IN_APP' NOT NULL,
	"severity" text DEFAULT 'info' NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"status" text DEFAULT 'DELIVERED' NOT NULL,
	"action_route" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "otp_verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mobile" text NOT NULL,
	"code_hash" text NOT NULL,
	"demo_code_preview" text,
	"verified_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "outbox_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_type" text NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"state" text DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"next_retry_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "payment_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"schedule_id" uuid NOT NULL,
	"allocated_principal_paise" bigint DEFAULT 0 NOT NULL,
	"allocated_interest_paise" bigint DEFAULT 0 NOT NULL,
	"allocated_fees_paise" bigint DEFAULT 0 NOT NULL,
	"allocated_total_paise" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"loan_id" uuid NOT NULL,
	"schedule_id" uuid,
	"vendor_id" uuid NOT NULL,
	"amount_paise" bigint NOT NULL,
	"confirmed_amount_paise" bigint,
	"payment_date" text NOT NULL,
	"payment_mode" text DEFAULT 'UPI' NOT NULL,
	"reference_number" text NOT NULL,
	"status" text DEFAULT 'VENDOR_REPORTED' NOT NULL,
	"provider_callback_id" text,
	"idempotency_key" text,
	"reconciliation_note" text,
	"reconciled_by_user_id" uuid,
	"reconciled_at" timestamp with time zone,
	"reversed_payment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_provider_callback_id_unique" UNIQUE("provider_callback_id"),
	CONSTRAINT "payments_idempotency_key_unique" UNIQUE("idempotency_key")
)`,
      `CREATE TABLE IF NOT EXISTS "receivables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"customer_name" text NOT NULL,
	"invoice_ref" text,
	"amount_paise" bigint NOT NULL,
	"expected_date" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"received_transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "recommendations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"risk_assessment_id" uuid,
	"reason_code" text NOT NULL,
	"title" text NOT NULL,
	"action_text" text NOT NULL,
	"due_date" text,
	"priority" text DEFAULT 'MEDIUM' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "repayment_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"loan_id" uuid NOT NULL,
	"terms_version_id" uuid,
	"installment_number" integer NOT NULL,
	"due_date" text NOT NULL,
	"frequency" text DEFAULT 'MONTHLY' NOT NULL,
	"principal_due_paise" bigint NOT NULL,
	"interest_due_paise" bigint NOT NULL,
	"fees_due_paise" bigint DEFAULT 0 NOT NULL,
	"total_due_paise" bigint NOT NULL,
	"paid_principal_paise" bigint DEFAULT 0 NOT NULL,
	"paid_interest_paise" bigint DEFAULT 0 NOT NULL,
	"paid_fees_paise" bigint DEFAULT 0 NOT NULL,
	"paid_total_paise" bigint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'SCHEDULED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "risk_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"readiness_level" text NOT NULL,
	"reason_codes" jsonb NOT NULL,
	"data_confidence_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "source_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"loan_id" uuid NOT NULL,
	"evidence_type" text NOT NULL,
	"verification_source" text NOT NULL,
	"private_object_key" text,
	"verified_status" text DEFAULT 'SELF_DECLARED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "supplier_payables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"supplier_name" text NOT NULL,
	"category_name" text DEFAULT 'Stock/Raw Materials' NOT NULL,
	"amount_paise" bigint NOT NULL,
	"due_date" text NOT NULL,
	"is_essential" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"paid_transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "support_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_user_id" uuid NOT NULL,
	"business_id" uuid,
	"reporter_name" text NOT NULL,
	"subject" text NOT NULL,
	"description" text,
	"category" text DEFAULT 'RECONCILIATION' NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"priority" text DEFAULT 'MEDIUM' NOT NULL,
	"resolution_note" text,
	"assigned_admin_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `ALTER TABLE "support_tickets" ADD COLUMN IF NOT EXISTS "business_id" uuid`,
      `ALTER TABLE "support_tickets" ADD COLUMN IF NOT EXISTS "description" text`,
      `CREATE TABLE IF NOT EXISTS "system_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"category_id" uuid,
	"data_source_id" uuid,
	"entry_date" text NOT NULL,
	"type" text NOT NULL,
	"payment_mode" text DEFAULT 'CASH' NOT NULL,
	"category_name" text NOT NULL,
	"description" text NOT NULL,
	"amount_paise" bigint NOT NULL,
	"is_household_draw" boolean DEFAULT false NOT NULL,
	"provenance" text DEFAULT 'MANUAL' NOT NULL,
	"anomaly_note" text,
	"idempotency_key" text,
	"reversed_transaction_id" uuid,
	"is_reversal" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'POSTED' NOT NULL,
	"reference_id" text,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
      `CREATE TABLE IF NOT EXISTS "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"firebase_uid" text,
	"username" text,
	"email" text,
	"password_hash" text,
	"mobile" text NOT NULL,
	"full_name" text NOT NULL,
	"role" text DEFAULT 'VENDOR' NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"accessibility_prefs" jsonb DEFAULT '{"highContrast":false,"largeText":false,"simplifiedMode":false}'::jsonb,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_firebase_uid_unique" UNIQUE("firebase_uid"),
	CONSTRAINT "users_username_unique" UNIQUE("username")
)`,
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "username" text`,
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" text`,
      `CREATE TABLE IF NOT EXISTS "vault_objects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"object_path" text NOT NULL,
	"content_type" text DEFAULT 'application/octet-stream' NOT NULL,
	"file_name" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"data_base_64" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vault_objects_object_path_unique" UNIQUE("object_path")
)`,
      `CREATE TABLE IF NOT EXISTS "vendors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"onboarding_status" text DEFAULT 'PENDING' NOT NULL,
	"household_tracking_opt_in" boolean DEFAULT false NOT NULL,
	"badge_code" text DEFAULT 'VND' NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendors_user_id_unique" UNIQUE("user_id")
)`,
      `CREATE INDEX IF NOT EXISTS "idx_audit_logs_entity" ON "audit_logs" USING btree ("entity_type","entity_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_audit_logs_created" ON "audit_logs" USING btree ("created_at")`,
      `CREATE INDEX IF NOT EXISTS "idx_authorized_admins_email" ON "authorized_admins" USING btree ("email")`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_business_membership_user" ON "business_memberships" USING btree ("business_id","user_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_business_memberships_user" ON "business_memberships" USING btree ("user_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_businesses_vendor_id" ON "businesses" USING btree ("vendor_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_cash_plan_lines_plan" ON "cash_plan_lines" USING btree ("plan_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_cash_plans_business" ON "cash_plans" USING btree ("business_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_consent_events_vendor" ON "consent_access_events" USING btree ("vendor_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_consent_events_inst" ON "consent_access_events" USING btree ("institution_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_consents_vendor_inst" ON "consents" USING btree ("vendor_id","institution_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_consents_business" ON "consents" USING btree ("business_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_daily_closes_business_date" ON "daily_closes" USING btree ("business_id","close_date")`,
      `CREATE INDEX IF NOT EXISTS "idx_financial_summaries_business" ON "financial_summaries" USING btree ("business_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_forecast_snapshots_business" ON "forecast_snapshots" USING btree ("business_id","as_of_date")`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_institution_member_user" ON "institution_members" USING btree ("institution_id","user_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_institution_members_user" ON "institution_members" USING btree ("user_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_loan_apps_vendor" ON "loan_applications" USING btree ("vendor_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_loan_apps_inst" ON "loan_applications" USING btree ("institution_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_loan_apps_status" ON "loan_applications" USING btree ("status")`,
      `CREATE INDEX IF NOT EXISTS "idx_loan_docs_app" ON "loan_documents" USING btree ("application_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_loan_products_inst" ON "loan_products" USING btree ("institution_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_loan_state_history_app" ON "loan_state_history" USING btree ("application_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_loan_state_history_loan" ON "loan_state_history" USING btree ("loan_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_loan_terms_loan" ON "loan_terms_versions" USING btree ("loan_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_loans_vendor" ON "loans" USING btree ("vendor_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_loans_business" ON "loans" USING btree ("business_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_loans_institution" ON "loans" USING btree ("institution_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_notifications_user" ON "notifications" USING btree ("user_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_otp_mobile" ON "otp_verifications" USING btree ("mobile")`,
      `CREATE INDEX IF NOT EXISTS "idx_outbox_state_retry" ON "outbox_events" USING btree ("state","next_retry_at")`,
      `CREATE INDEX IF NOT EXISTS "idx_payment_allocations_payment" ON "payment_allocations" USING btree ("payment_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_payment_allocations_schedule" ON "payment_allocations" USING btree ("schedule_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_payments_loan" ON "payments" USING btree ("loan_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_payments_status" ON "payments" USING btree ("status")`,
      `CREATE INDEX IF NOT EXISTS "idx_payments_reference" ON "payments" USING btree ("reference_number")`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_payments_provider_callback_partial" ON "payments" USING btree ("provider_callback_id") WHERE "provider_callback_id" IS NOT NULL`,
      `CREATE INDEX IF NOT EXISTS "idx_receivables_business" ON "receivables" USING btree ("business_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_recommendations_business" ON "recommendations" USING btree ("business_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_repayment_schedules_loan" ON "repayment_schedules" USING btree ("loan_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_repayment_schedules_due" ON "repayment_schedules" USING btree ("due_date")`,
      `CREATE INDEX IF NOT EXISTS "idx_risk_assessments_business" ON "risk_assessments" USING btree ("business_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_source_evidence_loan" ON "source_evidence" USING btree ("loan_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_payables_business" ON "supplier_payables" USING btree ("business_id")`,
      `CREATE INDEX IF NOT EXISTS "idx_support_tickets_status" ON "support_tickets" USING btree ("status")`,
      `CREATE INDEX IF NOT EXISTS "idx_transactions_business_date" ON "transactions" USING btree ("business_id","entry_date")`,
      `CREATE INDEX IF NOT EXISTS "idx_transactions_vendor" ON "transactions" USING btree ("vendor_id")`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_transactions_idempotency" ON "transactions" USING btree ("business_id","idempotency_key")`,
      `CREATE INDEX IF NOT EXISTS "idx_users_mobile" ON "users" USING btree ("mobile")`,
      `CREATE INDEX IF NOT EXISTS "idx_users_email" ON "users" USING btree ("email")`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_users_username" ON "users" USING btree ("username")`,
      `CREATE INDEX IF NOT EXISTS "idx_users_role" ON "users" USING btree ("role")`,
      `CREATE INDEX IF NOT EXISTS "idx_vault_objects_path" ON "vault_objects" USING btree ("object_path")`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_vendors_user_id" ON "vendors" USING btree ("user_id")`
    ];
    FK_STATEMENTS = [
      ["audit_logs", "audit_logs_actor_user_id_users_id_fk", 'ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action'],
      ["authorized_admins", "authorized_admins_added_by_user_id_users_id_fk", 'ALTER TABLE "authorized_admins" ADD CONSTRAINT "authorized_admins_added_by_user_id_users_id_fk" FOREIGN KEY ("added_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action'],
      ["business_memberships", "business_memberships_business_id_businesses_id_fk", 'ALTER TABLE "business_memberships" ADD CONSTRAINT "business_memberships_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["business_memberships", "business_memberships_user_id_users_id_fk", 'ALTER TABLE "business_memberships" ADD CONSTRAINT "business_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action'],
      ["businesses", "businesses_vendor_id_vendors_id_fk", 'ALTER TABLE "businesses" ADD CONSTRAINT "businesses_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action'],
      ["cash_plan_lines", "cash_plan_lines_plan_id_cash_plans_id_fk", 'ALTER TABLE "cash_plan_lines" ADD CONSTRAINT "cash_plan_lines_plan_id_cash_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."cash_plans"("id") ON DELETE cascade ON UPDATE no action'],
      ["cash_plans", "cash_plans_business_id_businesses_id_fk", 'ALTER TABLE "cash_plans" ADD CONSTRAINT "cash_plans_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["consent_access_events", "consent_access_events_consent_id_consents_id_fk", 'ALTER TABLE "consent_access_events" ADD CONSTRAINT "consent_access_events_consent_id_consents_id_fk" FOREIGN KEY ("consent_id") REFERENCES "public"."consents"("id") ON DELETE set null ON UPDATE no action'],
      ["consent_access_events", "consent_access_events_vendor_id_vendors_id_fk", 'ALTER TABLE "consent_access_events" ADD CONSTRAINT "consent_access_events_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action'],
      ["consent_access_events", "consent_access_events_business_id_businesses_id_fk", 'ALTER TABLE "consent_access_events" ADD CONSTRAINT "consent_access_events_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE set null ON UPDATE no action'],
      ["consent_access_events", "consent_access_events_institution_id_institutions_id_fk", 'ALTER TABLE "consent_access_events" ADD CONSTRAINT "consent_access_events_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE set null ON UPDATE no action'],
      ["consent_access_events", "consent_access_events_actor_user_id_users_id_fk", 'ALTER TABLE "consent_access_events" ADD CONSTRAINT "consent_access_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action'],
      ["consents", "consents_vendor_id_vendors_id_fk", 'ALTER TABLE "consents" ADD CONSTRAINT "consents_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action'],
      ["consents", "consents_business_id_businesses_id_fk", 'ALTER TABLE "consents" ADD CONSTRAINT "consents_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["consents", "consents_institution_id_institutions_id_fk", 'ALTER TABLE "consents" ADD CONSTRAINT "consents_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action'],
      ["daily_closes", "daily_closes_business_id_businesses_id_fk", 'ALTER TABLE "daily_closes" ADD CONSTRAINT "daily_closes_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["data_sources", "data_sources_business_id_businesses_id_fk", 'ALTER TABLE "data_sources" ADD CONSTRAINT "data_sources_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["financial_summaries", "financial_summaries_business_id_businesses_id_fk", 'ALTER TABLE "financial_summaries" ADD CONSTRAINT "financial_summaries_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["forecast_snapshots", "forecast_snapshots_business_id_businesses_id_fk", 'ALTER TABLE "forecast_snapshots" ADD CONSTRAINT "forecast_snapshots_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["forecast_snapshots", "forecast_snapshots_plan_id_cash_plans_id_fk", 'ALTER TABLE "forecast_snapshots" ADD CONSTRAINT "forecast_snapshots_plan_id_cash_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."cash_plans"("id") ON DELETE set null ON UPDATE no action'],
      ["institution_members", "institution_members_institution_id_institutions_id_fk", 'ALTER TABLE "institution_members" ADD CONSTRAINT "institution_members_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action'],
      ["institution_members", "institution_members_user_id_users_id_fk", 'ALTER TABLE "institution_members" ADD CONSTRAINT "institution_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action'],
      ["loan_applications", "loan_applications_vendor_id_vendors_id_fk", 'ALTER TABLE "loan_applications" ADD CONSTRAINT "loan_applications_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action'],
      ["loan_applications", "loan_applications_business_id_businesses_id_fk", 'ALTER TABLE "loan_applications" ADD CONSTRAINT "loan_applications_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["loan_applications", "loan_applications_institution_id_institutions_id_fk", 'ALTER TABLE "loan_applications" ADD CONSTRAINT "loan_applications_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action'],
      ["loan_applications", "loan_applications_product_id_loan_products_id_fk", 'ALTER TABLE "loan_applications" ADD CONSTRAINT "loan_applications_product_id_loan_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."loan_products"("id") ON DELETE set null ON UPDATE no action'],
      ["loan_applications", "loan_applications_reviewed_by_user_id_users_id_fk", 'ALTER TABLE "loan_applications" ADD CONSTRAINT "loan_applications_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action'],
      ["loan_applications", "loan_applications_disbursed_loan_id_loans_id_fk", 'ALTER TABLE "loan_applications" ADD CONSTRAINT "loan_applications_disbursed_loan_id_loans_id_fk" FOREIGN KEY ("disbursed_loan_id") REFERENCES "public"."loans"("id") ON DELETE set null ON UPDATE no action'],
      ["loan_documents", "loan_documents_application_id_loan_applications_id_fk", 'ALTER TABLE "loan_documents" ADD CONSTRAINT "loan_documents_application_id_loan_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."loan_applications"("id") ON DELETE cascade ON UPDATE no action'],
      ["loan_documents", "loan_documents_uploaded_by_user_id_users_id_fk", 'ALTER TABLE "loan_documents" ADD CONSTRAINT "loan_documents_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action'],
      ["loan_products", "loan_products_institution_id_institutions_id_fk", 'ALTER TABLE "loan_products" ADD CONSTRAINT "loan_products_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE cascade ON UPDATE no action'],
      ["loan_state_history", "loan_state_history_application_id_loan_applications_id_fk", 'ALTER TABLE "loan_state_history" ADD CONSTRAINT "loan_state_history_application_id_loan_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."loan_applications"("id") ON DELETE cascade ON UPDATE no action'],
      ["loan_state_history", "loan_state_history_loan_id_loans_id_fk", 'ALTER TABLE "loan_state_history" ADD CONSTRAINT "loan_state_history_loan_id_loans_id_fk" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE cascade ON UPDATE no action'],
      ["loan_state_history", "loan_state_history_actor_user_id_users_id_fk", 'ALTER TABLE "loan_state_history" ADD CONSTRAINT "loan_state_history_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action'],
      ["loan_terms_versions", "loan_terms_versions_loan_id_loans_id_fk", 'ALTER TABLE "loan_terms_versions" ADD CONSTRAINT "loan_terms_versions_loan_id_loans_id_fk" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE cascade ON UPDATE no action'],
      ["loans", "loans_vendor_id_vendors_id_fk", 'ALTER TABLE "loans" ADD CONSTRAINT "loans_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action'],
      ["loans", "loans_business_id_businesses_id_fk", 'ALTER TABLE "loans" ADD CONSTRAINT "loans_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["loans", "loans_institution_id_institutions_id_fk", 'ALTER TABLE "loans" ADD CONSTRAINT "loans_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE set null ON UPDATE no action'],
      ["loans", "loans_product_id_loan_products_id_fk", 'ALTER TABLE "loans" ADD CONSTRAINT "loans_product_id_loan_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."loan_products"("id") ON DELETE set null ON UPDATE no action'],
      ["notifications", "notifications_user_id_users_id_fk", 'ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action'],
      ["notifications", "notifications_business_id_businesses_id_fk", 'ALTER TABLE "notifications" ADD CONSTRAINT "notifications_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["payment_allocations", "payment_allocations_payment_id_payments_id_fk", 'ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE cascade ON UPDATE no action'],
      ["payment_allocations", "payment_allocations_schedule_id_repayment_schedules_id_fk", 'ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_schedule_id_repayment_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."repayment_schedules"("id") ON DELETE cascade ON UPDATE no action'],
      ["payments", "payments_loan_id_loans_id_fk", 'ALTER TABLE "payments" ADD CONSTRAINT "payments_loan_id_loans_id_fk" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE cascade ON UPDATE no action'],
      ["payments", "payments_schedule_id_repayment_schedules_id_fk", 'ALTER TABLE "payments" ADD CONSTRAINT "payments_schedule_id_repayment_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."repayment_schedules"("id") ON DELETE set null ON UPDATE no action'],
      ["payments", "payments_vendor_id_vendors_id_fk", 'ALTER TABLE "payments" ADD CONSTRAINT "payments_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action'],
      ["payments", "payments_reconciled_by_user_id_users_id_fk", 'ALTER TABLE "payments" ADD CONSTRAINT "payments_reconciled_by_user_id_users_id_fk" FOREIGN KEY ("reconciled_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action'],
      ["receivables", "receivables_business_id_businesses_id_fk", 'ALTER TABLE "receivables" ADD CONSTRAINT "receivables_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["recommendations", "recommendations_business_id_businesses_id_fk", 'ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["recommendations", "recommendations_risk_assessment_id_risk_assessments_id_fk", 'ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_risk_assessment_id_risk_assessments_id_fk" FOREIGN KEY ("risk_assessment_id") REFERENCES "public"."risk_assessments"("id") ON DELETE cascade ON UPDATE no action'],
      ["repayment_schedules", "repayment_schedules_loan_id_loans_id_fk", 'ALTER TABLE "repayment_schedules" ADD CONSTRAINT "repayment_schedules_loan_id_loans_id_fk" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE cascade ON UPDATE no action'],
      ["repayment_schedules", "repayment_schedules_terms_version_id_loan_terms_versions_id_fk", 'ALTER TABLE "repayment_schedules" ADD CONSTRAINT "repayment_schedules_terms_version_id_loan_terms_versions_id_fk" FOREIGN KEY ("terms_version_id") REFERENCES "public"."loan_terms_versions"("id") ON DELETE set null ON UPDATE no action'],
      ["risk_assessments", "risk_assessments_business_id_businesses_id_fk", 'ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["source_evidence", "source_evidence_loan_id_loans_id_fk", 'ALTER TABLE "source_evidence" ADD CONSTRAINT "source_evidence_loan_id_loans_id_fk" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE cascade ON UPDATE no action'],
      ["supplier_payables", "supplier_payables_business_id_businesses_id_fk", 'ALTER TABLE "supplier_payables" ADD CONSTRAINT "supplier_payables_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["support_tickets", "support_tickets_reporter_user_id_users_id_fk", 'ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_reporter_user_id_users_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action'],
      ["support_tickets", "support_tickets_business_id_businesses_id_fk", 'ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE set null ON UPDATE no action'],
      ["support_tickets", "support_tickets_assigned_admin_id_users_id_fk", 'ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_assigned_admin_id_users_id_fk" FOREIGN KEY ("assigned_admin_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action'],
      ["transactions", "transactions_business_id_businesses_id_fk", 'ALTER TABLE "transactions" ADD CONSTRAINT "transactions_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action'],
      ["transactions", "transactions_vendor_id_vendors_id_fk", 'ALTER TABLE "transactions" ADD CONSTRAINT "transactions_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE cascade ON UPDATE no action'],
      ["transactions", "transactions_category_id_expense_categories_id_fk", 'ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_expense_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_categories"("id") ON DELETE set null ON UPDATE no action'],
      ["transactions", "transactions_data_source_id_data_sources_id_fk", 'ALTER TABLE "transactions" ADD CONSTRAINT "transactions_data_source_id_data_sources_id_fk" FOREIGN KEY ("data_source_id") REFERENCES "public"."data_sources"("id") ON DELETE set null ON UPDATE no action'],
      ["vendors", "vendors_user_id_users_id_fk", 'ALTER TABLE "vendors" ADD CONSTRAINT "vendors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action']
    ];
  }
});

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  auditLogs: () => auditLogs,
  authorizedAdmins: () => authorizedAdmins,
  businessMemberships: () => businessMemberships,
  businesses: () => businesses,
  cashPlanLines: () => cashPlanLines,
  cashPlans: () => cashPlans,
  consentAccessEvents: () => consentAccessEvents,
  consents: () => consents,
  dailyCloses: () => dailyCloses,
  dataSources: () => dataSources,
  expenseCategories: () => expenseCategories,
  financialSummaries: () => financialSummaries,
  forecastSnapshots: () => forecastSnapshots,
  institutionMembers: () => institutionMembers,
  institutions: () => institutions,
  loanApplications: () => loanApplications,
  loanDocuments: () => loanDocuments,
  loanProducts: () => loanProducts,
  loanStateHistory: () => loanStateHistory,
  loanTermsVersions: () => loanTermsVersions,
  loans: () => loans,
  notifications: () => notifications,
  otpVerifications: () => otpVerifications,
  outboxEvents: () => outboxEvents,
  paymentAllocations: () => paymentAllocations,
  payments: () => payments,
  receivables: () => receivables,
  recommendations: () => recommendations,
  repaymentSchedules: () => repaymentSchedules,
  riskAssessments: () => riskAssessments,
  sourceEvidence: () => sourceEvidence,
  supplierPayables: () => supplierPayables,
  supportTickets: () => supportTickets,
  systemSettings: () => systemSettings,
  transactions: () => transactions,
  users: () => users,
  vaultObjects: () => vaultObjects,
  vendors: () => vendors
});
import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  boolean,
  timestamp,
  jsonb,
  numeric,
  index,
  uniqueIndex
} from "drizzle-orm/pg-core";
var users, otpVerifications, vendors, businesses, businessMemberships, expenseCategories, dataSources, transactions, receivables, supplierPayables, dailyCloses, cashPlans, cashPlanLines, institutions, institutionMembers, loanProducts, loans, loanTermsVersions, repaymentSchedules, payments, paymentAllocations, loanApplications, loanDocuments, loanStateHistory, sourceEvidence, forecastSnapshots, financialSummaries, riskAssessments, recommendations, consents, consentAccessEvents, auditLogs, outboxEvents, notifications, supportTickets, vaultObjects, authorizedAdmins, systemSettings;
var init_schema = __esm({
  "src/db/schema.ts"() {
    users = pgTable(
      "users",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        firebaseUid: text("firebase_uid").unique(),
        username: text("username").unique(),
        email: text("email"),
        passwordHash: text("password_hash"),
        mobile: text("mobile").notNull(),
        fullName: text("full_name").notNull(),
        role: text("role").notNull().default("VENDOR"),
        // VENDOR | LENDER_OFFICER | LENDER_ADMIN | PLATFORM_ADMIN
        status: text("status").notNull().default("ACTIVE"),
        // PENDING_VERIFICATION | ACTIVE | SUSPENDED
        language: text("language").notNull().default("en"),
        // en | hi | mr | ta | te
        accessibilityPrefs: jsonb("accessibility_prefs").$type().default({ highContrast: false, largeText: false, simplifiedMode: false }),
        isDemo: boolean("is_demo").notNull().default(false),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        index("idx_users_mobile").on(table.mobile),
        index("idx_users_email").on(table.email),
        index("idx_users_role").on(table.role)
      ]
    );
    otpVerifications = pgTable(
      "otp_verifications",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        mobile: text("mobile").notNull(),
        codeHash: text("code_hash").notNull(),
        demoCodePreview: text("demo_code_preview"),
        // MVP simulated OTP preview
        verifiedAt: timestamp("verified_at", { withTimezone: true }),
        expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_otp_mobile").on(table.mobile)]
    );
    vendors = pgTable(
      "vendors",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        userId: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
        onboardingStatus: text("onboarding_status").notNull().default("PENDING"),
        // PENDING | COMPLETED
        householdTrackingOptIn: boolean("household_tracking_opt_in").notNull().default(false),
        badgeCode: text("badge_code").notNull().default("VND"),
        isDemo: boolean("is_demo").notNull().default(false),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [uniqueIndex("uq_vendors_user_id").on(table.userId)]
    );
    businesses = pgTable(
      "businesses",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
        businessName: text("business_name").notNull(),
        businessType: text("business_type").notNull(),
        location: text("location").notNull().default("India"),
        operatingDaysPerWeek: integer("operating_days_per_week").notNull().default(6),
        operatingDays: jsonb("operating_days").$type().default(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]),
        operatingYears: integer("operating_years").notNull().default(1),
        openingCashPaise: bigint("opening_cash_paise", { mode: "number" }).notNull().default(0),
        openingBankPaise: bigint("opening_bank_paise", { mode: "number" }).notNull().default(0),
        openingDate: text("opening_date").notNull().default("2026-11-01"),
        cashReservedPaise: bigint("cash_reserved_paise", { mode: "number" }).notNull().default(0),
        isDemo: boolean("is_demo").notNull().default(false),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_businesses_vendor_id").on(table.vendorId)]
    );
    businessMemberships = pgTable(
      "business_memberships",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
        memberRole: text("member_role").notNull().default("OWNER"),
        // OWNER | MANAGER | STAFF
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        uniqueIndex("uq_business_membership_user").on(table.businessId, table.userId),
        index("idx_business_memberships_user").on(table.userId)
      ]
    );
    expenseCategories = pgTable("expense_categories", {
      id: uuid("id").defaultRandom().primaryKey(),
      name: text("name").notNull(),
      type: text("type").notNull(),
      // INCOME | BUSINESS_EXPENSE | HOUSEHOLD_DRAW | COMMITMENT | LOAN_DISBURSAL | LOAN_REPAYMENT
      isEssential: boolean("is_essential").notNull().default(true),
      isSystemDefault: boolean("is_system_default").notNull().default(true),
      createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
      updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
    });
    dataSources = pgTable("data_sources", {
      id: uuid("id").defaultRandom().primaryKey(),
      businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
      sourceType: text("source_type").notNull(),
      // MANUAL_ENTRY | DAILY_CLOSE | PROVIDER_CONFIRMED | OPENING_BALANCE | IMPORTED
      label: text("label").notNull(),
      verifiedStatus: text("verified_status").notNull().default("UNVERIFIED"),
      // UNVERIFIED | SELF_DECLARED | VERIFIED
      createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
      updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
    });
    transactions = pgTable(
      "transactions",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
        categoryId: uuid("category_id").references(() => expenseCategories.id, { onDelete: "set null" }),
        dataSourceId: uuid("data_source_id").references(() => dataSources.id, { onDelete: "set null" }),
        entryDate: text("entry_date").notNull(),
        // YYYY-MM-DD
        type: text("type").notNull(),
        // INCOME | BUSINESS_EXPENSE | HOUSEHOLD_DRAW | COMMITMENT | LOAN_DISBURSAL | LOAN_REPAYMENT | TRANSFER
        paymentMode: text("payment_mode").notNull().default("CASH"),
        // CASH | UPI | BANK_TRANSFER | CREDIT
        categoryName: text("category_name").notNull(),
        description: text("description").notNull(),
        amountPaise: bigint("amount_paise", { mode: "number" }).notNull(),
        isHouseholdDraw: boolean("is_household_draw").notNull().default(false),
        provenance: text("provenance").notNull().default("MANUAL"),
        // MANUAL | CONFIRMED | DAILY_CLOSE | SYSTEM
        anomalyNote: text("anomaly_note"),
        idempotencyKey: text("idempotency_key"),
        // Reversal semantics (never silent deletion for financial entries)
        reversedTransactionId: uuid("reversed_transaction_id"),
        isReversal: boolean("is_reversal").notNull().default(false),
        status: text("status").notNull().default("POSTED"),
        // POSTED | REVERSED
        referenceId: text("reference_id"),
        isDemo: boolean("is_demo").notNull().default(false),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        index("idx_transactions_business_date").on(table.businessId, table.entryDate),
        index("idx_transactions_vendor").on(table.vendorId),
        uniqueIndex("uq_transactions_idempotency").on(table.businessId, table.idempotencyKey)
      ]
    );
    receivables = pgTable(
      "receivables",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        customerName: text("customer_name").notNull(),
        invoiceRef: text("invoice_ref"),
        amountPaise: bigint("amount_paise", { mode: "number" }).notNull(),
        expectedDate: text("expected_date").notNull(),
        // YYYY-MM-DD
        status: text("status").notNull().default("PENDING"),
        // PENDING | RECEIVED | OVERDUE
        receivedTransactionId: uuid("received_transaction_id"),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_receivables_business").on(table.businessId)]
    );
    supplierPayables = pgTable(
      "supplier_payables",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        supplierName: text("supplier_name").notNull(),
        categoryName: text("category_name").notNull().default("Stock/Raw Materials"),
        amountPaise: bigint("amount_paise", { mode: "number" }).notNull(),
        dueDate: text("due_date").notNull(),
        // YYYY-MM-DD
        isEssential: boolean("is_essential").notNull().default(true),
        status: text("status").notNull().default("OPEN"),
        // OPEN | PAID
        paidTransactionId: uuid("paid_transaction_id"),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_payables_business").on(table.businessId)]
    );
    dailyCloses = pgTable(
      "daily_closes",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        closeDate: text("close_date").notNull(),
        // YYYY-MM-DD
        expectedCashPaise: bigint("expected_cash_paise", { mode: "number" }).notNull(),
        countedCashPaise: bigint("counted_cash_paise", { mode: "number" }).notNull(),
        variancePaise: bigint("variance_paise", { mode: "number" }).notNull(),
        notes: text("notes"),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_daily_closes_business_date").on(table.businessId, table.closeDate)]
    );
    cashPlans = pgTable(
      "cash_plans",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        title: text("title").notNull().default("30-Day Cash Plan"),
        startDate: text("start_date").notNull(),
        // YYYY-MM-DD
        endDate: text("end_date").notNull(),
        // YYYY-MM-DD
        reserveFloorPaise: bigint("reserve_floor_paise", { mode: "number" }).notNull().default(0),
        assumptions: jsonb("assumptions").$type().default({ conservativeHaircutPct: 25, optimisticLiftPct: 15 }),
        status: text("status").notNull().default("ACTIVE"),
        // ACTIVE | ARCHIVED
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_cash_plans_business").on(table.businessId)]
    );
    cashPlanLines = pgTable(
      "cash_plan_lines",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        planId: uuid("plan_id").notNull().references(() => cashPlans.id, { onDelete: "cascade" }),
        lineDate: text("line_date").notNull(),
        // YYYY-MM-DD
        lineType: text("line_type").notNull(),
        // EXPECTED_RECEIPT | ESSENTIAL_OUTFLOW | COMMITTED_OUTFLOW | PLANNED_HOUSEHOLD
        label: text("label").notNull(),
        estimateAmountPaise: bigint("estimate_amount_paise", { mode: "number" }).notNull(),
        confidenceLabel: text("confidence_label").notNull().default("ESTIMATE"),
        // CONFIRMED_EVENT | HISTORICAL_BENCHMARK | ESTIMATE
        sourceNote: text("source_note"),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_cash_plan_lines_plan").on(table.planId)]
    );
    institutions = pgTable("institutions", {
      id: uuid("id").defaultRandom().primaryKey(),
      name: text("name").notNull(),
      registrationCode: text("registration_code").notNull().unique(),
      location: text("location").notNull(),
      status: text("status").notNull().default("ACTIVE"),
      // ACTIVE | SUSPENDED
      isDemo: boolean("is_demo").notNull().default(false),
      createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
      updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
    });
    institutionMembers = pgTable(
      "institution_members",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        institutionId: uuid("institution_id").notNull().references(() => institutions.id, { onDelete: "cascade" }),
        userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
        designation: text("designation").notNull().default("Credit Officer"),
        memberRole: text("member_role").notNull().default("LENDER_OFFICER"),
        // LENDER_OFFICER | LENDER_ADMIN
        badgeCode: text("badge_code").notNull().default("LND"),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        uniqueIndex("uq_institution_member_user").on(table.institutionId, table.userId),
        index("idx_institution_members_user").on(table.userId)
      ]
    );
    loanProducts = pgTable(
      "loan_products",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        institutionId: uuid("institution_id").notNull().references(() => institutions.id, { onDelete: "cascade" }),
        name: text("name").notNull(),
        loanStructure: text("loan_structure").notNull().default("MICROLOAN"),
        // MICROLOAN | TERM_LOAN | REVOLVING_CREDIT
        minAmountPaise: bigint("min_amount_paise", { mode: "number" }).notNull(),
        maxAmountPaise: bigint("max_amount_paise", { mode: "number" }).notNull(),
        annualInterestRatePct: numeric("annual_interest_rate_pct", { precision: 5, scale: 2 }).notNull(),
        processingFeePct: numeric("processing_fee_pct", { precision: 5, scale: 2 }).notNull().default("2.00"),
        minTenureMonths: integer("min_tenure_months").notNull().default(3),
        maxTenureMonths: integer("max_tenure_months").notNull().default(24),
        isActive: boolean("is_active").notNull().default(true),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_loan_products_inst").on(table.institutionId)]
    );
    loans = pgTable(
      "loans",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        loanCode: text("loan_code").notNull(),
        vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        institutionId: uuid("institution_id").references(() => institutions.id, { onDelete: "set null" }),
        productId: uuid("product_id").references(() => loanProducts.id, { onDelete: "set null" }),
        lenderName: text("lender_name").notNull(),
        loanPurpose: text("loan_purpose").notNull(),
        loanStructure: text("loan_structure").notNull().default("MICROLOAN"),
        interestMethod: text("interest_method").notNull().default("REDUCING_BALANCE"),
        // REDUCING_BALANCE | FLAT
        sanctionedPrincipalPaise: bigint("sanctioned_principal_paise", { mode: "number" }).notNull(),
        processingFeePaise: bigint("processing_fee_paise", { mode: "number" }).notNull().default(0),
        disbursedAmountPaise: bigint("disbursed_amount_paise", { mode: "number" }).notNull().default(0),
        outstandingPrincipalPaise: bigint("outstanding_principal_paise", { mode: "number" }).notNull(),
        annualInterestRatePct: numeric("annual_interest_rate_pct", { precision: 5, scale: 2 }).notNull(),
        tenureMonths: integer("tenure_months").notNull(),
        frequency: text("frequency").notNull().default("MONTHLY"),
        // WEEKLY | BIWEEKLY | MONTHLY
        status: text("status").notNull().default("DISBURSED"),
        // DRAFT | SUBMITTED | DOCUMENTS_REQUIRED | UNDER_REVIEW | APPROVED | SANCTIONED | DISBURSED | CLOSED | REJECTED
        sourceType: text("source_type").notNull().default("EXTERNAL_SELF_REPORTED"),
        // EXTERNAL_SELF_REPORTED | PLATFORM_ORIGINATED | LENDER_VERIFIED
        disbursedDate: text("disbursed_date"),
        closedDate: text("closed_date"),
        isDemo: boolean("is_demo").notNull().default(false),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        index("idx_loans_vendor").on(table.vendorId),
        index("idx_loans_business").on(table.businessId),
        index("idx_loans_institution").on(table.institutionId)
      ]
    );
    loanTermsVersions = pgTable(
      "loan_terms_versions",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        loanId: uuid("loan_id").notNull().references(() => loans.id, { onDelete: "cascade" }),
        versionNumber: integer("version_number").notNull().default(1),
        termsSnapshot: jsonb("terms_snapshot").$type().notNull(),
        effectiveFrom: text("effective_from").notNull(),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_loan_terms_loan").on(table.loanId)]
    );
    repaymentSchedules = pgTable(
      "repayment_schedules",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        loanId: uuid("loan_id").notNull().references(() => loans.id, { onDelete: "cascade" }),
        termsVersionId: uuid("terms_version_id").references(() => loanTermsVersions.id, { onDelete: "set null" }),
        installmentNumber: integer("installment_number").notNull(),
        dueDate: text("due_date").notNull(),
        // YYYY-MM-DD
        frequency: text("frequency").notNull().default("MONTHLY"),
        principalDuePaise: bigint("principal_due_paise", { mode: "number" }).notNull(),
        interestDuePaise: bigint("interest_due_paise", { mode: "number" }).notNull(),
        feesDuePaise: bigint("fees_due_paise", { mode: "number" }).notNull().default(0),
        totalDuePaise: bigint("total_due_paise", { mode: "number" }).notNull(),
        paidPrincipalPaise: bigint("paid_principal_paise", { mode: "number" }).notNull().default(0),
        paidInterestPaise: bigint("paid_interest_paise", { mode: "number" }).notNull().default(0),
        paidFeesPaise: bigint("paid_fees_paise", { mode: "number" }).notNull().default(0),
        paidTotalPaise: bigint("paid_total_paise", { mode: "number" }).notNull().default(0),
        status: text("status").notNull().default("SCHEDULED"),
        // SCHEDULED | VENDOR_REPORTED | PARTIAL | CONFIRMED | OVERDUE | NEEDS_REVIEW
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        index("idx_repayment_schedules_loan").on(table.loanId),
        index("idx_repayment_schedules_due").on(table.dueDate)
      ]
    );
    payments = pgTable(
      "payments",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        loanId: uuid("loan_id").notNull().references(() => loans.id, { onDelete: "cascade" }),
        scheduleId: uuid("schedule_id").references(() => repaymentSchedules.id, { onDelete: "set null" }),
        vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
        amountPaise: bigint("amount_paise", { mode: "number" }).notNull(),
        confirmedAmountPaise: bigint("confirmed_amount_paise", { mode: "number" }),
        paymentDate: text("payment_date").notNull(),
        // YYYY-MM-DD
        paymentMode: text("payment_mode").notNull().default("UPI"),
        referenceNumber: text("reference_number").notNull(),
        status: text("status").notNull().default("VENDOR_REPORTED"),
        // VENDOR_REPORTED | CONFIRMED | PARTIAL | NEEDS_REVIEW | REVERSED
        providerCallbackId: text("provider_callback_id").unique(),
        idempotencyKey: text("idempotency_key").unique(),
        reconciliationNote: text("reconciliation_note"),
        reconciledByUserId: uuid("reconciled_by_user_id").references(() => users.id, { onDelete: "set null" }),
        reconciledAt: timestamp("reconciled_at", { withTimezone: true }),
        reversedPaymentId: uuid("reversed_payment_id"),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        index("idx_payments_loan").on(table.loanId),
        index("idx_payments_status").on(table.status),
        index("idx_payments_reference").on(table.referenceNumber)
      ]
    );
    paymentAllocations = pgTable(
      "payment_allocations",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        paymentId: uuid("payment_id").notNull().references(() => payments.id, { onDelete: "cascade" }),
        scheduleId: uuid("schedule_id").notNull().references(() => repaymentSchedules.id, { onDelete: "cascade" }),
        allocatedPrincipalPaise: bigint("allocated_principal_paise", { mode: "number" }).notNull().default(0),
        allocatedInterestPaise: bigint("allocated_interest_paise", { mode: "number" }).notNull().default(0),
        allocatedFeesPaise: bigint("allocated_fees_paise", { mode: "number" }).notNull().default(0),
        allocatedTotalPaise: bigint("allocated_total_paise", { mode: "number" }).notNull(),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        index("idx_payment_allocations_payment").on(table.paymentId),
        index("idx_payment_allocations_schedule").on(table.scheduleId)
      ]
    );
    loanApplications = pgTable(
      "loan_applications",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        applicationCode: text("application_code").notNull(),
        vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        institutionId: uuid("institution_id").notNull().references(() => institutions.id, { onDelete: "cascade" }),
        productId: uuid("product_id").references(() => loanProducts.id, { onDelete: "set null" }),
        requestedAmountPaise: bigint("requested_amount_paise", { mode: "number" }).notNull(),
        tenureMonths: integer("tenure_months").notNull(),
        purpose: text("purpose").notNull(),
        useOfFunds: jsonb("use_of_funds").$type(),
        status: text("status").notNull().default("SUBMITTED"),
        // DRAFT | SUBMITTED | DOCUMENTS_REQUIRED | UNDER_REVIEW | APPROVED | REJECTED | SANCTIONED | DISBURSED
        reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, { onDelete: "set null" }),
        decisionReason: text("decision_reason"),
        denialReasonCode: text("denial_reason_code"),
        disbursedLoanId: uuid("disbursed_loan_id").references(() => loans.id, { onDelete: "set null" }),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        index("idx_loan_apps_vendor").on(table.vendorId),
        index("idx_loan_apps_inst").on(table.institutionId),
        index("idx_loan_apps_status").on(table.status)
      ]
    );
    loanDocuments = pgTable(
      "loan_documents",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        applicationId: uuid("application_id").notNull().references(() => loanApplications.id, { onDelete: "cascade" }),
        uploadedByUserId: uuid("uploaded_by_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
        documentType: text("document_type").notNull(),
        // KYC_ID | SHOP_LICENSE | BANK_STATEMENT | RECEIPT | CONTRACT
        fileName: text("file_name").notNull(),
        mimeType: text("mime_type").notNull(),
        sizeBytes: integer("size_bytes").notNull(),
        privateObjectKey: text("private_object_key").notNull(),
        reviewStatus: text("review_status").notNull().default("PENDING"),
        // PENDING | VERIFIED | REJECTED
        reviewNote: text("review_note"),
        uploadedAt: timestamp("uploaded_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_loan_docs_app").on(table.applicationId)]
    );
    loanStateHistory = pgTable(
      "loan_state_history",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        applicationId: uuid("application_id").references(() => loanApplications.id, { onDelete: "cascade" }),
        loanId: uuid("loan_id").references(() => loans.id, { onDelete: "cascade" }),
        fromStatus: text("from_status"),
        toStatus: text("to_status").notNull(),
        actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
        actorRole: text("actor_role").notNull(),
        note: text("note"),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        index("idx_loan_state_history_app").on(table.applicationId),
        index("idx_loan_state_history_loan").on(table.loanId)
      ]
    );
    sourceEvidence = pgTable(
      "source_evidence",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        loanId: uuid("loan_id").notNull().references(() => loans.id, { onDelete: "cascade" }),
        evidenceType: text("evidence_type").notNull(),
        // SANCTION_LETTER | REPAYMENT_SCHEDULE | PROVIDER_CALLBACK | MANUAL_UPLOAD
        verificationSource: text("verification_source").notNull(),
        // SELF_REPORTED | LENDER_CONFIRMED | SANDBOX_PROVIDER
        privateObjectKey: text("private_object_key"),
        verifiedStatus: text("verified_status").notNull().default("SELF_DECLARED"),
        // SELF_DECLARED | VERIFIED | DISPUTED
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_source_evidence_loan").on(table.loanId)]
    );
    forecastSnapshots = pgTable(
      "forecast_snapshots",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        planId: uuid("plan_id").references(() => cashPlans.id, { onDelete: "set null" }),
        asOfDate: text("as_of_date").notNull(),
        windowStart: text("window_start").notNull(),
        windowEnd: text("window_end").notNull(),
        scenario: text("scenario").notNull(),
        // EXPECTED | CONSERVATIVE | OPTIMISTIC
        openingLiquidCashPaise: bigint("opening_liquid_cash_paise", { mode: "number" }).notNull(),
        expectedReceiptsPaise: bigint("expected_receipts_paise", { mode: "number" }).notNull(),
        essentialOutflowsPaise: bigint("essential_outflows_paise", { mode: "number" }).notNull(),
        committedOutflowsPaise: bigint("committed_outflows_paise", { mode: "number" }).notNull(),
        plannedHouseholdPaise: bigint("planned_household_paise", { mode: "number" }).notNull(),
        reserveFloorPaise: bigint("reserve_floor_paise", { mode: "number" }).notNull(),
        forecastCashForDebtPaise: bigint("forecast_cash_for_debt_paise", { mode: "number" }).notNull(),
        contractualRepaymentsDuePaise: bigint("contractual_repayments_due_paise", { mode: "number" }).notNull(),
        repaymentGapPaise: bigint("repayment_gap_paise", { mode: "number" }).notNull(),
        inputsJson: jsonb("inputs_json").notNull(),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_forecast_snapshots_business").on(table.businessId, table.asOfDate)]
    );
    financialSummaries = pgTable(
      "financial_summaries",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        periodLabel: text("period_label").notNull(),
        // e.g., 2026-11
        totalIncomePaise: bigint("total_income_paise", { mode: "number" }).notNull(),
        totalOperatingExpensePaise: bigint("total_operating_expense_paise", { mode: "number" }).notNull(),
        totalHouseholdDrawPaise: bigint("total_household_draw_paise", { mode: "number" }).notNull(),
        netBusinessCashFlowPaise: bigint("net_business_cash_flow_paise", { mode: "number" }).notNull(),
        availableCashPaise: bigint("available_cash_paise", { mode: "number" }).notNull(),
        metricsJson: jsonb("metrics_json").notNull(),
        calculatedAt: timestamp("calculated_at", { withTimezone: true }).defaultNow().notNull(),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_financial_summaries_business").on(table.businessId)]
    );
    riskAssessments = pgTable(
      "risk_assessments",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        readinessLevel: text("readiness_level").notNull(),
        // ON_TRACK | ATTENTION | POTENTIAL_SHORTFALL | INSUFFICIENT_DATA
        reasonCodes: jsonb("reason_codes").$type().notNull(),
        dataConfidenceJson: jsonb("data_confidence_json").$type().notNull(),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_risk_assessments_business").on(table.businessId)]
    );
    recommendations = pgTable(
      "recommendations",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        riskAssessmentId: uuid("risk_assessment_id").references(() => riskAssessments.id, { onDelete: "cascade" }),
        reasonCode: text("reason_code").notNull(),
        title: text("title").notNull(),
        actionText: text("action_text").notNull(),
        dueDate: text("due_date"),
        priority: text("priority").notNull().default("MEDIUM"),
        // LOW | MEDIUM | HIGH
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_recommendations_business").on(table.businessId)]
    );
    consents = pgTable(
      "consents",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
        businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
        institutionId: uuid("institution_id").notNull().references(() => institutions.id, { onDelete: "cascade" }),
        purpose: text("purpose").notNull(),
        // LOAN_UNDERWRITING | REPAYMENT_MONITORING | RENEWAL_REVIEW
        allowedScopes: jsonb("allowed_scopes").$type().notNull(),
        // ['AGGREGATED_REVENUE', 'OPERATING_EXPENSES', 'REPAYMENT_HISTORY', 'READINESS_STATUS', 'HOUSEHOLD_DRAWS']
        includeHouseholdWithdrawals: boolean("include_household_withdrawals").notNull().default(false),
        periodDays: integer("period_days").notNull().default(90),
        expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
        revokedAt: timestamp("revoked_at", { withTimezone: true }),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        index("idx_consents_vendor_inst").on(table.vendorId, table.institutionId),
        index("idx_consents_business").on(table.businessId)
      ]
    );
    consentAccessEvents = pgTable(
      "consent_access_events",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        consentId: uuid("consent_id").references(() => consents.id, { onDelete: "set null" }),
        vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
        businessId: uuid("business_id").references(() => businesses.id, { onDelete: "set null" }),
        institutionId: uuid("institution_id").references(() => institutions.id, { onDelete: "set null" }),
        actorUserId: uuid("actor_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
        actorName: text("actor_name").notNull(),
        purpose: text("purpose").notNull(),
        requestedFields: jsonb("requested_fields").$type().notNull(),
        returnedFields: jsonb("returned_fields").$type().notNull(),
        blockedFields: jsonb("blocked_fields").$type().notNull(),
        outcome: text("outcome").notNull(),
        // ALLOW | DENY
        denyReason: text("deny_reason"),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        index("idx_consent_events_vendor").on(table.vendorId),
        index("idx_consent_events_inst").on(table.institutionId)
      ]
    );
    auditLogs = pgTable(
      "audit_logs",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
        actorName: text("actor_name").notNull(),
        actorRole: text("actor_role").notNull(),
        action: text("action").notNull(),
        entityType: text("entity_type").notNull(),
        entityId: text("entity_id").notNull(),
        isPrivilegedAccess: boolean("is_privileged_access").notNull().default(false),
        privilegedReason: text("privileged_reason"),
        metadata: jsonb("metadata").$type(),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [
        index("idx_audit_logs_entity").on(table.entityType, table.entityId),
        index("idx_audit_logs_created").on(table.createdAt)
      ]
    );
    outboxEvents = pgTable(
      "outbox_events",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        eventType: text("event_type").notNull(),
        // TRANSACTION_RECORDED | PAYMENT_RECONCILED | CASH_PLAN_UPDATED | DUE_REMINDER_CHECK | CONSENT_REVOKED
        aggregateType: text("aggregate_type").notNull(),
        aggregateId: text("aggregate_id").notNull(),
        payload: jsonb("payload").$type().notNull(),
        state: text("state").notNull().default("PENDING"),
        // PENDING | PROCESSING | PROCESSED | FAILED
        attempts: integer("attempts").notNull().default(0),
        lastError: text("last_error"),
        nextRetryAt: timestamp("next_retry_at", { withTimezone: true }).defaultNow().notNull(),
        processedAt: timestamp("processed_at", { withTimezone: true }),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_outbox_state_retry").on(table.state, table.nextRetryAt)]
    );
    notifications = pgTable(
      "notifications",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
        businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
        channel: text("channel").notNull().default("IN_APP"),
        // IN_APP | SMS | EMAIL
        severity: text("severity").notNull().default("info"),
        // info | success | warning | critical
        title: text("title").notNull(),
        message: text("message").notNull(),
        status: text("status").notNull().default("DELIVERED"),
        // PENDING | DELIVERED | FAILED
        actionRoute: text("action_route"),
        readAt: timestamp("read_at", { withTimezone: true }),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_notifications_user").on(table.userId)]
    );
    supportTickets = pgTable(
      "support_tickets",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        reporterUserId: uuid("reporter_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
        businessId: uuid("business_id").references(() => businesses.id, { onDelete: "set null" }),
        reporterName: text("reporter_name").notNull(),
        subject: text("subject").notNull(),
        description: text("description"),
        category: text("category").notNull().default("RECONCILIATION"),
        // RECONCILIATION | CONSENT | ACCOUNT | TECHNICAL
        status: text("status").notNull().default("OPEN"),
        // OPEN | IN_PROGRESS | RESOLVED
        priority: text("priority").notNull().default("MEDIUM"),
        resolutionNote: text("resolution_note"),
        assignedAdminId: uuid("assigned_admin_id").references(() => users.id, { onDelete: "set null" }),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_support_tickets_status").on(table.status)]
    );
    vaultObjects = pgTable(
      "vault_objects",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        objectPath: text("object_path").notNull().unique(),
        contentType: text("content_type").notNull().default("application/octet-stream"),
        fileName: text("file_name").notNull(),
        sizeBytes: integer("size_bytes").notNull(),
        dataBase64: text("data_base_64").notNull(),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_vault_objects_path").on(table.objectPath)]
    );
    authorizedAdmins = pgTable(
      "authorized_admins",
      {
        id: uuid("id").defaultRandom().primaryKey(),
        email: text("email").notNull().unique(),
        fullName: text("full_name"),
        note: text("note"),
        isActive: boolean("is_active").notNull().default(true),
        addedByUserId: uuid("added_by_user_id").references(() => users.id, { onDelete: "set null" }),
        createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
      },
      (table) => [index("idx_authorized_admins_email").on(table.email)]
    );
    systemSettings = pgTable("system_settings", {
      key: text("key").primaryKey(),
      value: text("value").notNull(),
      updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
    });
  }
});

// src/db/index.ts
import os from "node:os";
import path from "node:path";
import { sql as sql2 } from "drizzle-orm";
import { drizzle as drizzleNodePg } from "drizzle-orm/node-postgres";
import pg from "pg";
async function initDbInstanceAsync() {
  if (global._samriddhiDbInstance) {
    return global._samriddhiDbInstance;
  }
  const mode = detectMode();
  global._samriddhiDbMode = mode;
  if (mode === "pglite_vercel_ephemeral") {
    console.error(
      "[SAMRIDDHI CONFIG ERROR] DATABASE_URL is required on Vercel! Running in pglite_vercel_ephemeral fallback: each serverless container uses isolated ephemeral storage and cold starts wipe data."
    );
  }
  if (mode === "external_url" || mode === "cloud_sql") {
    const pool = getPool();
    global._samriddhiDbInstance = drizzleNodePg(pool, { schema: schema_exports });
    return global._samriddhiDbInstance;
  }
  const [{ PGlite }, { drizzle: drizzlePglite }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite")
  ]);
  let client = global._pgliteClient;
  if (!client) {
    const dataDir = resolvePgliteDir();
    try {
      client = new PGlite(dataDir);
      await client.waitReady;
    } catch (dirErr) {
      console.warn("PGlite filesystem init failed, falling back to in-memory Postgres:", dirErr);
      client = new PGlite();
      await client.waitReady;
    }
    global._pgliteClient = client;
  } else {
    await client.waitReady;
  }
  global._samriddhiDbInstance = drizzlePglite(client, { schema: schema_exports });
  return global._samriddhiDbInstance;
}
function getSyncDbInstance() {
  if (global._samriddhiDbInstance) {
    return global._samriddhiDbInstance;
  }
  const mode = detectMode();
  if (mode === "external_url" || mode === "cloud_sql") {
    const pool = getPool();
    global._samriddhiDbInstance = drizzleNodePg(pool, { schema: schema_exports });
    return global._samriddhiDbInstance;
  }
  throw new Error("Database not yet initialized. Ensure ensureDatabaseReady() is awaited.");
}
var Pool, getExternalConnectionString, isServerlessEnvironment, detectMode, resolvePgliteDir, createPool, getPool, db, ensureDatabaseReady, getDatabaseDiagnostics, checkDbHealth;
var init_db = __esm({
  "src/db/index.ts"() {
    init_bootstrap();
    init_schema();
    ({ Pool } = pg);
    getExternalConnectionString = () => {
      const candidates = [
        process.env.DATABASE_URL,
        process.env.POSTGRES_URL,
        process.env.POSTGRES_PRISMA_URL,
        process.env.POSTGRES_URL_NON_POOLING
      ];
      for (const candidate of candidates) {
        if (candidate && candidate.trim().length > 0) {
          return candidate.trim();
        }
      }
      return void 0;
    };
    isServerlessEnvironment = () => Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL_ENV);
    detectMode = () => {
      if (getExternalConnectionString()) return "external_url";
      if (process.env.SQL_HOST && process.env.SQL_HOST.trim().length > 0) return "cloud_sql";
      return isServerlessEnvironment() ? "pglite_vercel_ephemeral" : "pglite_local";
    };
    resolvePgliteDir = () => {
      if (process.env.PGLITE_DATA_DIR && process.env.PGLITE_DATA_DIR.trim().length > 0) {
        return process.env.PGLITE_DATA_DIR.trim();
      }
      if (isServerlessEnvironment()) {
        return path.join(os.tmpdir(), "samriddhi-pgdata");
      }
      return path.join(process.cwd(), ".local-pgdata");
    };
    createPool = () => {
      const mode = detectMode();
      global._samriddhiDbMode = mode;
      if (mode === "pglite_local" || mode === "pglite_vercel_ephemeral") {
        return null;
      }
      if (!global._postgresPool) {
        const connectionString = getExternalConnectionString();
        const isVercel = isServerlessEnvironment();
        if (connectionString) {
          const disableSsl = connectionString.includes("sslmode=disable") || connectionString.includes("localhost") || connectionString.includes("127.0.0.1");
          global._postgresPool = new Pool({
            connectionString,
            ssl: disableSsl ? false : { rejectUnauthorized: false },
            max: isVercel ? 5 : 10,
            idleTimeoutMillis: isVercel ? 1e4 : 15e3,
            connectionTimeoutMillis: 15e3,
            keepAlive: true,
            keepAliveInitialDelayMillis: 1e4,
            allowExitOnIdle: true
          });
        } else {
          global._postgresPool = new Pool({
            host: process.env.SQL_HOST,
            port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
            user: process.env.SQL_USER,
            password: process.env.SQL_PASSWORD,
            database: process.env.SQL_DB_NAME,
            ssl: process.env.SQL_SSL === "true" ? { rejectUnauthorized: false } : void 0,
            max: isVercel ? 5 : 10,
            idleTimeoutMillis: isVercel ? 1e4 : 15e3,
            connectionTimeoutMillis: 15e3,
            keepAlive: true,
            keepAliveInitialDelayMillis: 1e4,
            allowExitOnIdle: true
          });
        }
      }
      return global._postgresPool;
    };
    getPool = () => {
      const pool = createPool();
      if (!pool) {
        throw new Error("No external pg.Pool is active; using embedded PGlite mode.");
      }
      return pool;
    };
    db = new Proxy({}, {
      get(_target, prop, receiver) {
        const instance = getSyncDbInstance();
        const value = Reflect.get(instance, prop, receiver);
        return typeof value === "function" ? value.bind(instance) : value;
      }
    });
    ensureDatabaseReady = async () => {
      if (global._samriddhiSchemaReady && global._samriddhiDbInstance) {
        return;
      }
      if (!global._samriddhiDbReadyPromise) {
        global._samriddhiDbReadyPromise = (async () => {
          try {
            const instance = await initDbInstanceAsync();
            await runSchemaBootstrap(instance);
            global._samriddhiSchemaReady = true;
            global._samriddhiDbError = void 0;
          } catch (err) {
            global._samriddhiSchemaReady = false;
            global._samriddhiDbReadyPromise = void 0;
            global._samriddhiDbError = err instanceof Error ? err.message : String(err);
            throw err;
          }
        })();
      }
      return global._samriddhiDbReadyPromise;
    };
    getDatabaseDiagnostics = () => {
      const mode = global._samriddhiDbMode || detectMode();
      return {
        mode,
        dialect: "postgresql",
        hostConfigured: mode === "external_url" || mode === "cloud_sql",
        isEphemeralFallback: mode === "pglite_vercel_ephemeral",
        schemaReady: Boolean(global._samriddhiSchemaReady),
        lastError: global._samriddhiDbError || null
      };
    };
    checkDbHealth = async () => {
      try {
        await ensureDatabaseReady();
        await db.execute(sql2`SELECT 1`);
        return {
          ok: true,
          diagnostics: getDatabaseDiagnostics()
        };
      } catch (err) {
        global._samriddhiDbError = err instanceof Error ? err.message : String(err);
        console.error("Database healthcheck failed:", err);
        return {
          ok: false,
          diagnostics: getDatabaseDiagnostics()
        };
      }
    };
  }
});

// firebase-applet-config.json
var firebase_applet_config_default;
var init_firebase_applet_config = __esm({
  "firebase-applet-config.json"() {
    firebase_applet_config_default = {
      projectId: "effective-transmitter-zbcxw",
      appId: "1:167599060892:web:b7d702393fb9a57b677a59",
      apiKey: "AIzaSyCoDbnaOJ_nIKZo_t0NCqxamlk4RaaKQfA",
      authDomain: "effective-transmitter-zbcxw.firebaseapp.com",
      firestoreDatabaseId: "ai-studio-samriddhimicrolo-8f7cdaaa-1b1f-4520-899a-e1706c4ba339",
      storageBucket: "effective-transmitter-zbcxw.firebasestorage.app",
      messagingSenderId: "167599060892",
      measurementId: "",
      oAuthClientId: "167599060892-9sh2b8if2k3hfspb2qfaqa897q3bsuk9.apps.googleusercontent.com",
      recaptchaSiteKey: ""
    };
  }
});

// src/lib/firebase-admin.ts
async function verifyFirebaseIdToken(idToken) {
  const [{ initializeApp, getApps }, { getAuth }] = await Promise.all([
    import("firebase-admin/app"),
    import("firebase-admin/auth")
  ]);
  if (!getApps().length) {
    initializeApp({
      projectId: process.env.FIREBASE_PROJECT_ID || firebase_applet_config_default.projectId
    });
  }
  return getAuth().verifyIdToken(idToken);
}
var init_firebase_admin = __esm({
  "src/lib/firebase-admin.ts"() {
    init_firebase_applet_config();
  }
});

// src/server/services/responseCache.ts
var ResponseCache, serverResponseCache;
var init_responseCache = __esm({
  "src/server/services/responseCache.ts"() {
    ResponseCache = class {
      constructor(maxEntries = 250) {
        this.store = /* @__PURE__ */ new Map();
        this.maxEntries = maxEntries;
      }
      get(key, now = Date.now()) {
        const entry = this.store.get(key);
        if (!entry) return void 0;
        if (entry.expiresAt <= now) {
          this.store.delete(key);
          return void 0;
        }
        return entry.value;
      }
      set(key, value, ttlMs, tags = [], now = Date.now()) {
        if (this.store.size >= this.maxEntries && !this.store.has(key)) {
          const oldestKey = this.store.keys().next().value;
          if (oldestKey !== void 0) this.store.delete(oldestKey);
        }
        this.store.set(key, {
          value,
          expiresAt: now + Math.max(0, ttlMs),
          tags
        });
      }
      invalidateKey(key) {
        this.store.delete(key);
      }
      invalidateTag(tag) {
        let removed = 0;
        for (const [key, entry] of this.store.entries()) {
          if (entry.tags.includes(tag)) {
            this.store.delete(key);
            removed += 1;
          }
        }
        return removed;
      }
      clear() {
        this.store.clear();
      }
      size() {
        return this.store.size;
      }
    };
    serverResponseCache = new ResponseCache(300);
  }
});

// src/server/services/runtimeSecrets.ts
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
async function getSigningSecret(kind) {
  const envValue = kind === "session" ? process.env.SESSION_SIGNING_SECRET : process.env.VAULT_SIGNING_SECRET;
  if (envValue && envValue.trim().length >= 16) {
    return envValue.trim();
  }
  const settingKey = `${kind}_signing_secret`;
  if (cachedSecrets[settingKey]) {
    return cachedSecrets[settingKey];
  }
  if (getDatabaseDiagnostics().isEphemeralFallback) {
    const ephemeralSecret = deriveFallbackSeed(kind);
    cachedSecrets[settingKey] = ephemeralSecret;
    return ephemeralSecret;
  }
  try {
    await ensureDatabaseReady();
    const existing = await db.select().from(systemSettings).where(eq(systemSettings.key, settingKey)).limit(1);
    if (existing[0]?.value) {
      cachedSecrets[settingKey] = existing[0].value;
      return existing[0].value;
    }
    const generated = crypto.randomBytes(32).toString("hex");
    await db.insert(systemSettings).values({ key: settingKey, value: generated }).onConflictDoNothing();
    const confirmed = await db.select().from(systemSettings).where(eq(systemSettings.key, settingKey)).limit(1);
    const resolved = confirmed[0]?.value || generated;
    cachedSecrets[settingKey] = resolved;
    return resolved;
  } catch {
    return deriveFallbackSeed(kind);
  }
}
var cachedSecrets, deriveFallbackSeed;
var init_runtimeSecrets = __esm({
  "src/server/services/runtimeSecrets.ts"() {
    init_db();
    init_schema();
    init_firebase_applet_config();
    cachedSecrets = {};
    deriveFallbackSeed = (kind) => {
      const material = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.SQL_PASSWORD || process.env.FIREBASE_PROJECT_ID || firebase_applet_config_default.projectId || process.env.VERCEL_PROJECT_ID || "samriddhi-default-ephemeral-seed-v1";
      return crypto.createHash("sha256").update(`${kind}:${material}`).digest("hex");
    };
  }
});

// src/server/services/passwordAuth.ts
import crypto2 from "node:crypto";
function parseCookieHeader(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}
function shouldUseSecureCookie(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  if (proto === "https" || req.secure) return true;
  if (process.env.VERCEL === "1") return true;
  return false;
}
function appendSetCookie(res, cookieStr) {
  const existing = res.getHeader("Set-Cookie");
  if (!existing) {
    res.setHeader("Set-Cookie", cookieStr);
    return;
  }
  const list = Array.isArray(existing) ? existing.map(String) : [String(existing)];
  res.setHeader("Set-Cookie", [...list, cookieStr]);
}
function normalizeUsername(raw) {
  return raw.trim().toLowerCase();
}
function normalizeEmail(raw) {
  return raw.trim().toLowerCase();
}
function normalizeMobileNumber(raw) {
  const cleaned = raw.replace(/[\s()-]+/g, "");
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^0[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned.slice(1)}`;
  }
  return cleaned;
}
function buildMobileLookupCandidates(raw) {
  const canonical = normalizeMobileNumber(raw);
  const candidates = /* @__PURE__ */ new Set([raw.trim(), canonical]);
  if (canonical.startsWith("+91") && canonical.length === 13) {
    const ten = canonical.slice(3);
    candidates.add(ten);
    candidates.add(`+91 ${ten}`);
    candidates.add(`+91 ${ten.slice(0, 5)} ${ten.slice(5)}`);
  }
  return Array.from(candidates).filter(Boolean);
}
async function hashPassword(password) {
  const saltHex = crypto2.randomBytes(16).toString("hex");
  const derived = await new Promise((resolve, reject) => {
    crypto2.scrypt(password, saltHex, 64, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$${saltHex}$${derived.toString("hex")}`;
}
async function verifyPassword(password, storedHash) {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;
  try {
    const derived = await new Promise((resolve, reject) => {
      crypto2.scrypt(password, saltHex, 64, { N: 16384, r: 8, p: 1 }, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    const expectedBuf = Buffer.from(hashHex, "hex");
    if (derived.length !== expectedBuf.length) {
      return false;
    }
    return crypto2.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}
async function issueOtpChallengeToken(mobile, codeHash) {
  const signingKey = await getSigningSecret("session");
  const exp = Math.floor(Date.now() / 1e3) + 10 * 60;
  const payloadB64 = Buffer.from(JSON.stringify({ mobile, codeHash, exp })).toString("base64url");
  const sig = crypto2.createHmac("sha256", signingKey).update(payloadB64).digest("base64url");
  return `samriddhi_otp.${payloadB64}.${sig}`;
}
async function verifyOtpChallengeToken(token, expectedMobile, expectedCodeHash) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "samriddhi_otp") return false;
  const [, payloadB64, sig] = parts;
  const signingKey = await getSigningSecret("session");
  const expectedSig = crypto2.createHmac("sha256", signingKey).update(payloadB64).digest("base64url");
  try {
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto2.timingSafeEqual(sigBuf, expBuf)) {
      return false;
    }
    const decoded = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1e3)) {
      return false;
    }
    return normalizeMobileNumber(decoded.mobile) === normalizeMobileNumber(expectedMobile) && decoded.codeHash === expectedCodeHash;
  } catch {
    return false;
  }
}
function setOtpChallengeCookie(req, res, token) {
  const cookieStr = [
    `${OTP_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=600",
    ...shouldUseSecureCookie(req) ? ["Secure"] : []
  ].join("; ");
  appendSetCookie(res, cookieStr);
}
function extractOtpChallengeToken(req, bodyToken) {
  if (bodyToken && bodyToken.startsWith("samriddhi_otp.")) {
    return bodyToken;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[OTP_COOKIE_NAME] || null;
}
var OTP_COOKIE_NAME, USERNAME_REGEX;
var init_passwordAuth = __esm({
  "src/server/services/passwordAuth.ts"() {
    init_runtimeSecrets();
    OTP_COOKIE_NAME = "samriddhi_otp";
    USERNAME_REGEX = /^[a-z0-9_.-]{3,32}$/;
  }
});

// src/server/engine/financialEngine.ts
function rupeesToPaise(rupees) {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round(rupees * 100);
}
function paiseToRupees(paise) {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}
function formatPaiseINR(paise) {
  const rupees = paiseToRupees(paise);
  const abs = Math.abs(rupees);
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  }).format(abs);
  return `${rupees < 0 ? "-" : ""}\u20B9${formatted}`;
}
function computeThreeScenarioForecast(input) {
  const windowDays = input.windowDaysForConfidence ?? 14;
  const uniqueDates = new Set(input.recordedDatesInLast30Days);
  const recordedDays = uniqueDates.size;
  const missingDatesCount = Math.max(0, windowDays - recordedDays);
  let totalTxCount = 0;
  let manualCount = 0;
  let confirmedCount = 0;
  for (const [source, count] of Object.entries(input.transactionsProvenanceCounts)) {
    totalTxCount += count;
    if (source === "MANUAL") manualCount += count;
    if (source === "CONFIRMED" || source === "DAILY_CLOSE") confirmedCount += count;
  }
  const manualRatioPct = totalTxCount > 0 ? Math.round(manualCount / totalTxCount * 100) : 0;
  const confirmedRatioPct = totalTxCount > 0 ? Math.round(confirmedCount / totalTxCount * 100) : 0;
  let qualityGrade = "LOW";
  if (recordedDays >= Math.ceil(windowDays * 0.7) && totalTxCount >= 6) {
    qualityGrade = "HIGH";
  } else if (recordedDays >= 3 && totalTxCount >= 2) {
    qualityGrade = "MEDIUM";
  }
  const dataConfidence = {
    recordedDays,
    windowDays,
    missingDatesCount,
    manualRatioPct,
    confirmedRatioPct,
    sourceMix: input.transactionsProvenanceCounts,
    qualityGrade,
    calculatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  let baseExpectedReceiptsPaise = 0;
  let essentialOutflowsPaise = 0;
  let committedOutflowsPaise = 0;
  let plannedHouseholdPaise = 0;
  for (const line of input.planLines) {
    const amt = Math.max(0, Math.round(line.estimateAmountPaise));
    if (line.lineType === "EXPECTED_RECEIPT") {
      baseExpectedReceiptsPaise += amt;
    } else if (line.lineType === "ESSENTIAL_OUTFLOW") {
      essentialOutflowsPaise += amt;
    } else if (line.lineType === "COMMITTED_OUTFLOW") {
      committedOutflowsPaise += amt;
    } else if (line.lineType === "PLANNED_HOUSEHOLD") {
      plannedHouseholdPaise += amt;
    }
  }
  const haircutPct = input.conservativeHaircutPct ?? 25;
  const liftPct = input.optimisticLiftPct ?? 15;
  const enumerateWindowDates = (startIso, endIso) => {
    const startMs = Date.parse(`${startIso}T00:00:00Z`);
    const endMs = Date.parse(`${endIso}T00:00:00Z`);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      return [startIso];
    }
    const totalDays = Math.min(365, Math.floor((endMs - startMs) / 864e5));
    const list = [];
    for (let i = 0; i <= totalDays; i += 1) {
      list.push(new Date(startMs + i * 864e5).toISOString().slice(0, 10));
    }
    return list;
  };
  const windowDates = enumerateWindowDates(input.windowStart, input.windowEnd);
  const firstDate = windowDates[0];
  const lastDate = windowDates[windowDates.length - 1];
  const clampDateToWindow = (iso) => {
    if (!iso || iso < firstDate) return firstDate;
    if (iso > lastDate) return lastDate;
    return iso;
  };
  const rawReceiptsByDate = /* @__PURE__ */ new Map();
  const outflowsByDate = /* @__PURE__ */ new Map();
  for (const line of input.planLines) {
    const amt = Math.max(0, Math.round(line.estimateAmountPaise));
    const bucket = clampDateToWindow(line.lineDate);
    if (line.lineType === "EXPECTED_RECEIPT") {
      rawReceiptsByDate.set(bucket, (rawReceiptsByDate.get(bucket) || 0) + amt);
    } else if (line.lineType === "ESSENTIAL_OUTFLOW" || line.lineType === "COMMITTED_OUTFLOW" || line.lineType === "PLANNED_HOUSEHOLD") {
      outflowsByDate.set(bucket, (outflowsByDate.get(bucket) || 0) + amt);
    }
  }
  const repaymentsByDate = /* @__PURE__ */ new Map();
  const contractualDue = Math.max(0, Math.round(input.contractualRepaymentsDuePaise));
  if (input.scheduledRepayments && input.scheduledRepayments.length > 0) {
    let scheduledTotal = 0;
    for (const rep of input.scheduledRepayments) {
      const amt = Math.max(0, Math.round(rep.amountDuePaise));
      if (amt <= 0) continue;
      scheduledTotal += amt;
      const bucket = clampDateToWindow(rep.dueDate);
      repaymentsByDate.set(bucket, (repaymentsByDate.get(bucket) || 0) + amt);
    }
    const diff = contractualDue - scheduledTotal;
    if (diff !== 0) {
      const fallbackBucket = clampDateToWindow(input.nextDueDate || lastDate);
      repaymentsByDate.set(fallbackBucket, (repaymentsByDate.get(fallbackBucket) || 0) + diff);
    }
  } else if (contractualDue > 0) {
    const fallbackBucket = clampDateToWindow(input.nextDueDate || lastDate);
    repaymentsByDate.set(fallbackBucket, contractualDue);
  }
  const buildScenario = (scenario, receiptMultiplier, multiplierLabel) => {
    const openingPaise = Math.round(input.openingLiquidCashPaise);
    const scenarioReceipts = Math.round(baseExpectedReceiptsPaise * receiptMultiplier);
    const endingLiquidityAfterDebtPaise = openingPaise + scenarioReceipts - essentialOutflowsPaise - committedOutflowsPaise - plannedHouseholdPaise - contractualDue;
    const forecastCashForDebt = openingPaise + scenarioReceipts - essentialOutflowsPaise - committedOutflowsPaise - plannedHouseholdPaise - Math.round(input.reserveFloorPaise);
    const repaymentGap = Math.max(0, contractualDue - forecastCashForDebt);
    const headroom = forecastCashForDebt - contractualDue;
    let cumRawReceipts = 0;
    let cumOutflows = 0;
    let cumRepayments = 0;
    const trajectory = windowDates.map((date) => {
      cumRawReceipts += rawReceiptsByDate.get(date) || 0;
      cumOutflows += outflowsByDate.get(date) || 0;
      cumRepayments += repaymentsByDate.get(date) || 0;
      const cumScaledReceipts = Math.round(cumRawReceipts * receiptMultiplier);
      return {
        date,
        balancePaise: openingPaise + cumScaledReceipts - cumOutflows - cumRepayments
      };
    });
    if (trajectory.length > 0) {
      trajectory[trajectory.length - 1] = {
        date: trajectory[trajectory.length - 1].date,
        balancePaise: endingLiquidityAfterDebtPaise
      };
    }
    return {
      scenario,
      multiplierLabel,
      openingLiquidCashPaise: openingPaise,
      expectedReceiptsPaise: scenarioReceipts,
      essentialOutflowsPaise,
      committedOutflowsPaise,
      plannedHouseholdPaise,
      reserveFloorPaise: Math.round(input.reserveFloorPaise),
      endingLiquidityAfterDebtPaise,
      forecastCashForDebtPaise: forecastCashForDebt,
      contractualRepaymentsDuePaise: contractualDue,
      repaymentGapPaise: repaymentGap,
      headroomAboveReservePaise: headroom,
      trajectory
    };
  };
  const expected = buildScenario("EXPECTED", 1, "Baseline (100% planned receipts)");
  const conservative = buildScenario(
    "CONSERVATIVE",
    Math.max(0, 1 - haircutPct / 100),
    `Downside stress (-${haircutPct}% receipts)`
  );
  const optimistic = buildScenario(
    "OPTIMISTIC",
    1 + liftPct / 100,
    `Scenario-only upside (+${liftPct}% receipts)`
  );
  const reasonCodes = [];
  const recommendations2 = [];
  let readinessLevel = "ON_TRACK";
  let readinessLabel = "On track";
  if (totalTxCount === 0 && input.planLines.length === 0) {
    readinessLevel = "INSUFFICIENT_DATA";
    readinessLabel = "Insufficient data";
    reasonCodes.push("INSUFFICIENT_CASHBOOK_HISTORY");
    recommendations2.push({
      reasonCode: "INSUFFICIENT_CASHBOOK_HISTORY",
      title: "Record daily cashbook entries",
      actionText: "Missing dates are treated as unknown rather than zero. Log at least 3 days of sales and expenses to unlock reliable repayment forecasts.",
      priority: "HIGH"
    });
  } else if (expected.repaymentGapPaise > 0) {
    readinessLevel = "POTENTIAL_SHORTFALL";
    readinessLabel = "Potential shortfall";
    reasonCodes.push("EXPECTED_REPAYMENT_GAP");
    recommendations2.push({
      reasonCode: "EXPECTED_REPAYMENT_GAP",
      title: "Close projected instalment shortfall",
      actionText: `Projected ${formatPaiseINR(expected.repaymentGapPaise)} gap in the expected case. Follow up on pending credit receivables or trim non-essential draws before ${input.nextDueDate || input.windowEnd}.`,
      dueDate: input.nextDueDate || input.windowEnd,
      priority: "HIGH"
    });
  } else if (conservative.repaymentGapPaise > 0) {
    readinessLevel = "ATTENTION";
    readinessLabel = "Attention";
    reasonCodes.push("CONSERVATIVE_REPAYMENT_GAP");
    recommendations2.push({
      reasonCode: "CONSERVATIVE_REPAYMENT_GAP",
      title: "Build early instalment reserve buffer",
      actionText: `Expected case covers dues, but a ${haircutPct}% dip in sales opens a ${formatPaiseINR(conservative.repaymentGapPaise)} gap. Set aside cash early from daily UPI/cash receipts.`,
      dueDate: input.nextDueDate || input.windowEnd,
      priority: "MEDIUM"
    });
  } else {
    readinessLevel = "ON_TRACK";
    readinessLabel = "On track";
    reasonCodes.push("RESERVE_AND_DUES_COVERED");
    recommendations2.push({
      reasonCode: "RESERVE_AND_DUES_COVERED",
      title: "Maintain operating reserve discipline",
      actionText: `Both expected and conservative scenarios cover contractual dues while protecting your ${formatPaiseINR(input.reserveFloorPaise)} minimum reserve floor.`,
      priority: "LOW"
    });
  }
  if (missingDatesCount > Math.floor(windowDays * 0.5) && totalTxCount > 0) {
    reasonCodes.push("MISSING_DAYS_UNKNOWN");
    recommendations2.push({
      reasonCode: "MISSING_DAYS_UNKNOWN",
      title: "Close unrecorded days via Daily Close",
      actionText: `${missingDatesCount} of the last ${windowDays} days have no entries (treated as unknown, not zero). Complete Daily Close to raise data confidence.`,
      priority: "MEDIUM"
    });
  }
  if (manualRatioPct >= 80 && totalTxCount >= 3) {
    reasonCodes.push("HIGH_SELF_REPORTED_RATIO");
  }
  return {
    asOfDate: input.asOfDate,
    windowStart: input.windowStart,
    windowEnd: input.windowEnd,
    scenarios: {
      EXPECTED: expected,
      CONSERVATIVE: conservative,
      OPTIMISTIC: optimistic
    },
    readinessLevel,
    readinessLabel,
    reasonCodes,
    recommendations: recommendations2,
    dataConfidence
  };
}
function evaluatePaymentMatch(input) {
  if (input.existingCallbackIds.includes(input.providerCallbackId)) {
    return {
      outcome: "DUPLICATE_IGNORED",
      reason: `Duplicate provider callback ${input.providerCallbackId} ignored idempotently.`,
      allocations: [],
      totalAllocatedPrincipalPaise: 0,
      totalAllocatedInterestPaise: 0,
      totalAllocatedFeesPaise: 0,
      unallocatedRemainderPaise: 0
    };
  }
  const normalizedReported = input.reportedReference.trim().toUpperCase();
  const normalizedProvider = input.providerReference.trim().toUpperCase();
  if (!normalizedProvider || normalizedReported !== normalizedProvider) {
    return {
      outcome: "NEEDS_REVIEW",
      reason: `Reference mismatch (reported: "${input.reportedReference}", provider: "${input.providerReference}"). Routed to Lender Reconciliation Queue.`,
      allocations: [],
      totalAllocatedPrincipalPaise: 0,
      totalAllocatedInterestPaise: 0,
      totalAllocatedFeesPaise: 0,
      unallocatedRemainderPaise: input.confirmedAmountPaise
    };
  }
  if (input.confirmedAmountPaise <= 0 || input.openSchedules.length === 0) {
    return {
      outcome: "NEEDS_REVIEW",
      reason: "Invalid confirmed amount or no open repayment schedules found.",
      allocations: [],
      totalAllocatedPrincipalPaise: 0,
      totalAllocatedInterestPaise: 0,
      totalAllocatedFeesPaise: 0,
      unallocatedRemainderPaise: Math.max(0, input.confirmedAmountPaise)
    };
  }
  const totalOpenDue = input.openSchedules.reduce(
    (sum, s) => sum + s.feesRemainingPaise + s.interestRemainingPaise + s.principalRemainingPaise,
    0
  );
  if (input.confirmedAmountPaise > totalOpenDue) {
    return {
      outcome: "NEEDS_REVIEW",
      reason: `Confirmed amount (${formatPaiseINR(input.confirmedAmountPaise)}) exceeds total open loan balance (${formatPaiseINR(totalOpenDue)}). Requires officer review.`,
      allocations: [],
      totalAllocatedPrincipalPaise: 0,
      totalAllocatedInterestPaise: 0,
      totalAllocatedFeesPaise: 0,
      unallocatedRemainderPaise: input.confirmedAmountPaise
    };
  }
  let remainingToAllocate = input.confirmedAmountPaise;
  const allocations = [];
  let totalAllocatedPrincipalPaise = 0;
  let totalAllocatedInterestPaise = 0;
  let totalAllocatedFeesPaise = 0;
  const targetSchedules = input.allowMultiInstallmentAllocation === false ? input.openSchedules.slice(0, 1) : input.openSchedules;
  for (const sched of targetSchedules) {
    if (remainingToAllocate <= 0) break;
    const allocFees = Math.min(remainingToAllocate, Math.max(0, sched.feesRemainingPaise));
    remainingToAllocate -= allocFees;
    const allocInterest = Math.min(remainingToAllocate, Math.max(0, sched.interestRemainingPaise));
    remainingToAllocate -= allocInterest;
    const allocPrincipal = Math.min(remainingToAllocate, Math.max(0, sched.principalRemainingPaise));
    remainingToAllocate -= allocPrincipal;
    const allocTotal = allocFees + allocInterest + allocPrincipal;
    if (allocTotal > 0) {
      const schedTotalOpen = sched.feesRemainingPaise + sched.interestRemainingPaise + sched.principalRemainingPaise;
      allocations.push({
        scheduleId: sched.id,
        allocatedFeesPaise: allocFees,
        allocatedInterestPaise: allocInterest,
        allocatedPrincipalPaise: allocPrincipal,
        allocatedTotalPaise: allocTotal,
        resultingScheduleStatus: allocTotal >= schedTotalOpen ? "CONFIRMED" : "PARTIAL"
      });
      totalAllocatedFeesPaise += allocFees;
      totalAllocatedInterestPaise += allocInterest;
      totalAllocatedPrincipalPaise += allocPrincipal;
    }
  }
  const firstSched = input.openSchedules[0];
  const firstSchedDue = firstSched.feesRemainingPaise + firstSched.interestRemainingPaise + firstSched.principalRemainingPaise;
  const outcome = input.confirmedAmountPaise < firstSchedDue || allocations.some((a) => a.resultingScheduleStatus === "PARTIAL") ? "PARTIAL" : "CONFIRMED";
  return {
    outcome,
    reason: outcome === "CONFIRMED" ? `Exact confirmation matched (${formatPaiseINR(input.confirmedAmountPaise)} allocated across ${allocations.length} instalment${allocations.length > 1 ? "s" : ""}).` : `Partial confirmation matched (${formatPaiseINR(input.confirmedAmountPaise)} allocated; instalment remains partly due).`,
    allocations,
    totalAllocatedPrincipalPaise,
    totalAllocatedInterestPaise,
    totalAllocatedFeesPaise,
    unallocatedRemainderPaise: remainingToAllocate
  };
}
function generateAmortizationSchedulePaise(params) {
  const principal = Math.max(0, Math.round(params.sanctionedPrincipalPaise));
  const ratePct = Math.max(0, params.annualInterestRatePct);
  const months = Math.max(1, Math.round(params.tenureMonths));
  const feePct = params.processingFeePct ?? 2;
  const method = params.interestMethod ?? "REDUCING_BALANCE";
  const frequency = params.frequency ?? "MONTHLY";
  const processingFeePaise = Math.round(principal * feePct / 100);
  const disbursedAmountPaise = Math.max(0, principal - processingFeePaise);
  const periodsPerYear = frequency === "WEEKLY" ? 52 : frequency === "BIWEEKLY" ? 26 : 12;
  const totalInstallments = frequency === "WEEKLY" ? Math.max(1, Math.round(months / 12 * 52)) : frequency === "BIWEEKLY" ? Math.max(1, Math.round(months / 12 * 26)) : months;
  const periodRate = ratePct / 100 / periodsPerYear;
  const stepDays = frequency === "WEEKLY" ? 7 : frequency === "BIWEEKLY" ? 14 : 30;
  const schedule = [];
  let remainingPrincipal = principal;
  let totalInterestPayablePaise = 0;
  const baseDate = /* @__PURE__ */ new Date(params.startDate + "T00:00:00Z");
  const formatDate = (d) => d.toISOString().slice(0, 10);
  if (method === "FLAT" || periodRate === 0) {
    const totalFlatInterest = Math.round(principal * (ratePct / 100) * months / 12);
    const basePrincipal = Math.floor(principal / totalInstallments);
    const baseInterest = Math.floor(totalFlatInterest / totalInstallments);
    for (let i = 1; i <= totalInstallments; i++) {
      const due = new Date(baseDate.getTime() + i * stepDays * 24 * 60 * 60 * 1e3);
      const isLast = i === totalInstallments;
      const pDue = isLast ? remainingPrincipal : basePrincipal;
      const iDue = isLast ? totalFlatInterest - baseInterest * (totalInstallments - 1) : baseInterest;
      remainingPrincipal -= pDue;
      totalInterestPayablePaise += iDue;
      schedule.push({
        installmentNumber: i,
        dueDate: formatDate(due),
        principalDuePaise: pDue,
        interestDuePaise: iDue,
        feesDuePaise: 0,
        totalDuePaise: pDue + iDue
      });
    }
  } else {
    const emiExact = principal * periodRate * Math.pow(1 + periodRate, totalInstallments) / (Math.pow(1 + periodRate, totalInstallments) - 1);
    const emiPaise = Math.round(emiExact);
    for (let i = 1; i <= totalInstallments; i++) {
      const due = new Date(baseDate.getTime() + i * stepDays * 24 * 60 * 60 * 1e3);
      const isLast = i === totalInstallments;
      const iDue = Math.round(remainingPrincipal * periodRate);
      const pDue = isLast ? remainingPrincipal : Math.min(remainingPrincipal, Math.max(0, emiPaise - iDue));
      remainingPrincipal -= pDue;
      totalInterestPayablePaise += iDue;
      schedule.push({
        installmentNumber: i,
        dueDate: formatDate(due),
        principalDuePaise: pDue,
        interestDuePaise: iDue,
        feesDuePaise: 0,
        totalDuePaise: pDue + iDue
      });
    }
  }
  const totalPaybackPaise = principal + totalInterestPayablePaise;
  const totalFinanceChargePaise = totalInterestPayablePaise + processingFeePaise;
  const effectiveAprPct = disbursedAmountPaise > 0 ? Math.round(totalFinanceChargePaise / disbursedAmountPaise * (12 / months) * 1e4) / 100 : ratePct;
  return {
    termsSnapshot: {
      sanctionedPrincipalPaise: principal,
      disbursedAmountPaise,
      processingFeePaise,
      annualInterestRatePct: ratePct,
      interestMethod: method,
      tenureMonths: months,
      frequency,
      effectiveAprPct,
      totalInterestPayablePaise,
      totalPaybackPaise
    },
    schedule
  };
}
var init_financialEngine = __esm({
  "src/server/engine/financialEngine.ts"() {
  }
});

// src/server/services/privateVault.ts
import crypto3 from "node:crypto";
import fs from "node:fs";
import os2 from "node:os";
import path2 from "node:path";
import { eq as eq2 } from "drizzle-orm";
function resolveLegacyVaultPath(objectKey) {
  const sanitizedKey = objectKey.replace(/^\/+/, "").replace(/\.\./g, "");
  const roots = [
    path2.resolve(process.cwd(), ".private-vault"),
    path2.join(os2.tmpdir(), "samriddhi-private-vault")
  ];
  for (const root of roots) {
    const resolved = path2.resolve(root, sanitizedKey);
    if (resolved.startsWith(root + path2.sep) && fs.existsSync(resolved)) {
      return resolved;
    }
  }
  return null;
}
async function savePrivateObject(params) {
  await ensureDatabaseReady();
  const safeBaseName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "file.bin";
  const uniquePrefix = `${Date.now()}-${crypto3.randomBytes(6).toString("hex")}`;
  const privateObjectKey = `${params.folder}/${uniquePrefix}-${safeBaseName}`;
  const sizeBytes = params.contentBuffer.length;
  await db.insert(vaultObjects).values({
    objectPath: privateObjectKey,
    contentType: params.contentType || "application/octet-stream",
    fileName: safeBaseName,
    sizeBytes,
    dataBase64: params.contentBuffer.toString("base64")
  }).onConflictDoNothing();
  return { privateObjectKey, sizeBytes };
}
async function readPrivateObject(privateObjectKey) {
  await ensureDatabaseReady();
  const rows = await db.select({ dataBase64: vaultObjects.dataBase64 }).from(vaultObjects).where(eq2(vaultObjects.objectPath, privateObjectKey)).limit(1);
  if (rows[0]?.dataBase64 !== void 0) {
    return Buffer.from(rows[0].dataBase64, "base64");
  }
  const legacyPath = resolveLegacyVaultPath(privateObjectKey);
  if (legacyPath) {
    return fs.readFileSync(legacyPath);
  }
  throw new Error("Requested private object was not found.");
}
async function generateSignedDownloadUrl(params) {
  const signingSecret = await getSigningSecret("vault");
  const ttl = Math.min(900, Math.max(30, params.ttlSeconds ?? 300));
  const exp = Math.floor(Date.now() / 1e3) + ttl;
  const payload = `${params.privateObjectKey}|${params.actorUserId}|${exp}|${params.mimeType}|${params.downloadName}`;
  const sig = crypto3.createHmac("sha256", signingSecret).update(payload).digest("hex");
  const query = new URLSearchParams({
    key: params.privateObjectKey,
    uid: params.actorUserId,
    exp: String(exp),
    mime: params.mimeType,
    name: params.downloadName,
    sig
  });
  return {
    signedUrl: `/api/v1/vault/download?${query.toString()}`,
    expiresAt: new Date(exp * 1e3).toISOString()
  };
}
async function verifySignedDownloadParams(params) {
  const expNum = Number(params.exp);
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1e3)) {
    return false;
  }
  const signingSecret = await getSigningSecret("vault");
  const payload = `${params.key}|${params.uid}|${expNum}|${params.mime}|${params.name}`;
  const expectedSig = crypto3.createHmac("sha256", signingSecret).update(payload).digest("hex");
  try {
    const expectedBuf = Buffer.from(expectedSig);
    const actualBuf = Buffer.from(params.sig);
    return expectedBuf.length === actualBuf.length && crypto3.timingSafeEqual(expectedBuf, actualBuf);
  } catch {
    return false;
  }
}
var init_privateVault = __esm({
  "src/server/services/privateVault.ts"() {
    init_db();
    init_schema();
    init_runtimeSecrets();
  }
});

// src/server/worker/outboxWorker.ts
import { eq as eq3, and, lte, asc, desc, inArray } from "drizzle-orm";
async function recomputeBusinessIntelligence(businessId, options) {
  const [biz] = await db.select().from(businesses).where(eq3(businesses.id, businessId)).limit(1);
  if (!biz) {
    throw new Error("Business not found for intelligence refresh");
  }
  const [vendor] = await db.select().from(vendors).where(eq3(vendors.id, biz.vendorId)).limit(1);
  const txRows = await db.select().from(transactions).where(eq3(transactions.businessId, businessId)).orderBy(desc(transactions.entryDate), desc(transactions.createdAt));
  const activeTxs = txRows.filter((t) => t.status === "POSTED");
  const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const weekAgoDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1e3).toISOString().slice(0, 10);
  let totalIncomePaise = 0;
  let cashIncomePaise = 0;
  let upiIncomePaise = 0;
  let totalOperatingExpensePaise = 0;
  let totalHouseholdDrawPaise = 0;
  let totalDisbursedLoanCapitalPaise = 0;
  let totalLoanRepaymentsPaise = 0;
  let todayIncomePaise = 0;
  let todayExpensePaise = 0;
  let weekIncomePaise = 0;
  let weekExpensePaise = 0;
  const provenanceCounts = {};
  const recordedDates = [];
  for (const tx of activeTxs) {
    const sign = tx.isReversal ? -1 : 1;
    const signedAmt = sign * tx.amountPaise;
    if (tx.type === "LOAN_DISBURSAL") {
      totalDisbursedLoanCapitalPaise += signedAmt;
      continue;
    }
    if (tx.type === "LOAN_REPAYMENT") {
      totalLoanRepaymentsPaise += signedAmt;
      continue;
    }
    provenanceCounts[tx.provenance] = (provenanceCounts[tx.provenance] || 0) + 1;
    recordedDates.push(tx.entryDate);
    if (tx.type === "INCOME") {
      totalIncomePaise += signedAmt;
      if (tx.paymentMode === "CASH") cashIncomePaise += signedAmt;
      else upiIncomePaise += signedAmt;
      if (tx.entryDate === todayStr) todayIncomePaise += signedAmt;
      if (tx.entryDate >= weekAgoDate) weekIncomePaise += signedAmt;
    } else if (tx.type === "HOUSEHOLD_DRAW" || tx.isHouseholdDraw) {
      totalHouseholdDrawPaise += signedAmt;
    } else if (tx.type === "BUSINESS_EXPENSE" || tx.type === "COMMITMENT") {
      totalOperatingExpensePaise += signedAmt;
      if (tx.entryDate === todayStr) todayExpensePaise += signedAmt;
      if (tx.entryDate >= weekAgoDate) weekExpensePaise += signedAmt;
    }
  }
  const netBusinessCashFlowPaise = totalIncomePaise - totalOperatingExpensePaise;
  const openingLiquidPaise = biz.openingCashPaise + biz.openingBankPaise;
  const availableCashPaise = openingLiquidPaise + netBusinessCashFlowPaise - totalHouseholdDrawPaise;
  const [activePlan] = await db.select().from(cashPlans).where(and(eq3(cashPlans.businessId, businessId), eq3(cashPlans.status, "ACTIVE"))).orderBy(desc(cashPlans.updatedAt)).limit(1);
  const bizLoans = await db.select().from(loans).where(and(eq3(loans.businessId, businessId), eq3(loans.status, "DISBURSED")));
  const windowStart = activePlan?.startDate || todayStr;
  const defaultWindowEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3).toISOString().slice(0, 10);
  const windowEnd = activePlan?.endDate || defaultWindowEnd;
  const reserveFloorPaise = activePlan ? activePlan.reserveFloorPaise : bizLoans.length > 0 ? 3e5 : 0;
  const planLinesRows = activePlan ? await db.select().from(cashPlanLines).where(eq3(cashPlanLines.planId, activePlan.id)).orderBy(asc(cashPlanLines.lineDate)) : [];
  let contractualRepaymentsDuePaise = 0;
  let nextDueDate;
  const scheduledRepayments = [];
  if (bizLoans.length > 0) {
    const loanIds = bizLoans.map((l) => l.id);
    const schedRows = await db.select().from(repaymentSchedules).where(inArray(repaymentSchedules.loanId, loanIds)).orderBy(asc(repaymentSchedules.dueDate));
    for (const s of schedRows) {
      if (s.status === "CONFIRMED") continue;
      const openDue = Math.max(0, s.totalDuePaise - s.paidTotalPaise);
      if (openDue <= 0) continue;
      if (!nextDueDate) nextDueDate = s.dueDate;
      if (s.dueDate <= windowEnd) {
        contractualRepaymentsDuePaise += openDue;
        scheduledRepayments.push({ dueDate: s.dueDate, amountDuePaise: openDue });
      }
    }
  }
  const intelligence = computeThreeScenarioForecast({
    asOfDate: todayStr,
    windowStart,
    windowEnd,
    openingLiquidCashPaise: Math.max(0, availableCashPaise),
    reserveFloorPaise,
    planLines: planLinesRows.map((l) => ({
      lineDate: l.lineDate,
      lineType: l.lineType,
      label: l.label,
      estimateAmountPaise: l.estimateAmountPaise,
      confidenceLabel: l.confidenceLabel
    })),
    contractualRepaymentsDuePaise,
    scheduledRepayments,
    nextDueDate,
    recordedDatesInLast30Days: recordedDates,
    windowDaysForConfidence: 14,
    transactionsProvenanceCounts: provenanceCounts,
    conservativeHaircutPct: activePlan?.assumptions?.conservativeHaircutPct ?? 25,
    optimisticLiftPct: activePlan?.assumptions?.optimisticLiftPct ?? 15
  });
  const periodLabel = todayStr.slice(0, 7);
  await db.insert(financialSummaries).values({
    businessId,
    periodLabel,
    totalIncomePaise,
    totalOperatingExpensePaise,
    totalHouseholdDrawPaise,
    netBusinessCashFlowPaise,
    availableCashPaise,
    metricsJson: {
      cashIncomePaise,
      upiIncomePaise,
      totalDisbursedLoanCapitalPaise,
      totalLoanRepaymentsPaise,
      todayIncomePaise,
      todayExpensePaise,
      weekIncomePaise,
      weekExpensePaise
    }
  });
  const scenarioList = [
    intelligence.scenarios.EXPECTED,
    intelligence.scenarios.CONSERVATIVE,
    intelligence.scenarios.OPTIMISTIC
  ];
  for (const sc of scenarioList) {
    await db.insert(forecastSnapshots).values({
      businessId,
      planId: activePlan?.id ?? null,
      asOfDate: intelligence.asOfDate,
      windowStart: intelligence.windowStart,
      windowEnd: intelligence.windowEnd,
      scenario: sc.scenario,
      openingLiquidCashPaise: sc.openingLiquidCashPaise,
      expectedReceiptsPaise: sc.expectedReceiptsPaise,
      essentialOutflowsPaise: sc.essentialOutflowsPaise,
      committedOutflowsPaise: sc.committedOutflowsPaise,
      plannedHouseholdPaise: sc.plannedHouseholdPaise,
      reserveFloorPaise: sc.reserveFloorPaise,
      forecastCashForDebtPaise: sc.forecastCashForDebtPaise,
      contractualRepaymentsDuePaise: sc.contractualRepaymentsDuePaise,
      repaymentGapPaise: sc.repaymentGapPaise,
      inputsJson: {
        multiplierLabel: sc.multiplierLabel,
        headroomAboveReservePaise: sc.headroomAboveReservePaise,
        planLinesCount: planLinesRows.length
      }
    });
  }
  const [assessmentRow] = await db.insert(riskAssessments).values({
    businessId,
    readinessLevel: intelligence.readinessLevel,
    reasonCodes: intelligence.reasonCodes,
    dataConfidenceJson: intelligence.dataConfidence
  }).returning();
  if (assessmentRow && intelligence.recommendations.length > 0) {
    await db.insert(recommendations).values(
      intelligence.recommendations.map((rec) => ({
        businessId,
        riskAssessmentId: assessmentRow.id,
        reasonCode: rec.reasonCode,
        title: rec.title,
        actionText: rec.actionText,
        dueDate: rec.dueDate ?? null,
        priority: rec.priority
      }))
    );
  }
  if (options?.emitAlerts && vendor && (intelligence.readinessLevel === "POTENTIAL_SHORTFALL" || intelligence.readinessLevel === "ATTENTION")) {
    const gapAmt = intelligence.readinessLevel === "POTENTIAL_SHORTFALL" ? intelligence.scenarios.EXPECTED.repaymentGapPaise : intelligence.scenarios.CONSERVATIVE.repaymentGapPaise;
    await db.insert(notifications).values({
      userId: vendor.userId,
      businessId,
      channel: "IN_APP",
      severity: intelligence.readinessLevel === "POTENTIAL_SHORTFALL" ? "critical" : "warning",
      title: intelligence.readinessLevel === "POTENTIAL_SHORTFALL" ? "Repayment Shortfall Risk Detected" : "Conservative Cashflow Buffer Watch",
      message: `Updated forecast shows a ${formatPaiseINR(gapAmt)} potential gap before ${nextDueDate || windowEnd}. Review your V3 Cash Plan.`,
      status: "DELIVERED",
      actionRoute: "/app/cash-plan"
    });
  }
  return {
    summary: {
      openingCashPaise: biz.openingCashPaise,
      openingBankPaise: biz.openingBankPaise,
      cashReservedPaise: biz.cashReservedPaise,
      totalIncomePaise,
      cashIncomePaise,
      upiIncomePaise,
      totalOperatingExpensePaise,
      totalHouseholdDrawPaise,
      totalDisbursedLoanCapitalPaise,
      totalLoanRepaymentsPaise,
      netBusinessCashFlowPaise,
      availableCashPaise,
      todayIncomePaise,
      todayExpensePaise,
      weekIncomePaise,
      weekExpensePaise
    },
    intelligence
  };
}
async function processOutboxBatchOnce() {
  if (isProcessing) return { processed: 0, failed: 0 };
  isProcessing = true;
  let processed = 0;
  let failed = 0;
  try {
    const now = /* @__PURE__ */ new Date();
    const pendingEvents = await db.select().from(outboxEvents).where(and(eq3(outboxEvents.state, "PENDING"), lte(outboxEvents.nextRetryAt, now))).orderBy(asc(outboxEvents.createdAt)).limit(10);
    for (const evt of pendingEvents) {
      try {
        await db.update(outboxEvents).set({ state: "PROCESSING", attempts: evt.attempts + 1, updatedAt: /* @__PURE__ */ new Date() }).where(eq3(outboxEvents.id, evt.id));
        const payload = evt.payload;
        const businessId = typeof payload.businessId === "string" ? payload.businessId : null;
        if (businessId && (evt.eventType === "TRANSACTION_RECORDED" || evt.eventType === "CASH_PLAN_UPDATED" || evt.eventType === "PAYMENT_RECONCILED")) {
          await recomputeBusinessIntelligence(businessId, { emitAlerts: true });
        }
        await db.update(outboxEvents).set({
          state: "PROCESSED",
          processedAt: /* @__PURE__ */ new Date(),
          lastError: null,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq3(outboxEvents.id, evt.id));
        processed += 1;
      } catch (err) {
        failed += 1;
        const nextAttempts = evt.attempts + 1;
        const shouldFailPermanently = nextAttempts >= 3;
        const backoffMs = Math.min(6e4, 3e3 * Math.pow(2, nextAttempts));
        await db.update(outboxEvents).set({
          state: shouldFailPermanently ? "FAILED" : "PENDING",
          lastError: err instanceof Error ? err.message : "Outbox dispatch failed",
          nextRetryAt: new Date(Date.now() + backoffMs),
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq3(outboxEvents.id, evt.id));
      }
    }
  } catch (err) {
    console.error("Outbox poller tick encountered a database error:", err);
  } finally {
    isProcessing = false;
  }
  return { processed, failed };
}
async function triggerOutboxProcessing() {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    try {
      await processOutboxBatchOnce();
    } catch (err) {
      console.error("Serverless outbox flush error:", err);
    }
    return;
  }
  setImmediate(() => {
    void processOutboxBatchOnce();
  });
}
var isProcessing;
var init_outboxWorker = __esm({
  "src/server/worker/outboxWorker.ts"() {
    init_db();
    init_schema();
    init_financialEngine();
    isProcessing = false;
  }
});

// src/server/services/seedService.ts
import crypto4 from "node:crypto";
import { eq as eq4 } from "drizzle-orm";
function demoUuid(key) {
  const hex = crypto4.createHash("sha256").update(`samriddhi-demo:${key}`).digest("hex").slice(0, 12);
  return `${DEMO_UUID_PREFIX}${hex}`;
}
function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1e3).toISOString().slice(0, 10);
}
function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1e3).toISOString().slice(0, 10);
}
async function ensureDefaultExpenseCategoriesSeeded() {
  const existingCats = await db.select().from(expenseCategories).limit(1);
  if (existingCats.length === 0) {
    await db.insert(expenseCategories).values(
      DEFAULT_CATEGORIES.map((c) => ({
        name: c.name,
        type: c.type,
        isEssential: c.isEssential,
        isSystemDefault: true
      }))
    );
  }
}
async function ensureDemoDataSeeded() {
  if (activeDemoSeedPromise) {
    return activeDemoSeedPromise;
  }
  activeDemoSeedPromise = (async () => {
    try {
      await ensureDatabaseReady();
      const existingDemoUser = await db.select().from(users).where(eq4(users.mobile, DEMO_MOBILES.VENDOR)).limit(1);
      if (existingDemoUser.length > 0) {
        await ensureExpandedLenderCohortSeeded();
        return { seeded: false };
      }
      await seedDemoDataInternal();
      return { seeded: true };
    } finally {
      activeDemoSeedPromise = null;
    }
  })();
  return activeDemoSeedPromise;
}
async function resetDemoData() {
  activeDemoSeedPromise = null;
  await ensureDatabaseReady();
  await db.delete(users).where(eq4(users.isDemo, true));
  await db.delete(institutions).where(eq4(institutions.isDemo, true));
  await seedDemoDataInternal();
}
async function seedDemoDataInternal() {
  await ensureDefaultExpenseCategoriesSeeded();
  const [vendorUser] = await db.insert(users).values({
    id: DEMO_ENTITY_IDS.VENDOR_USER,
    mobile: DEMO_MOBILES.VENDOR,
    email: "ananya.textiles@samriddhi.demo",
    fullName: "Ananya Devi",
    role: "VENDOR",
    status: "ACTIVE",
    language: "en",
    accessibilityPrefs: { highContrast: false, largeText: false, simplifiedMode: false },
    isDemo: true
  }).returning();
  const [lenderUser] = await db.insert(users).values({
    id: DEMO_ENTITY_IDS.LENDER_USER,
    mobile: DEMO_MOBILES.LENDER,
    email: "vikram.rathore@sankalpmfi.demo",
    fullName: "Vikram Rathore",
    role: "LENDER_OFFICER",
    status: "ACTIVE",
    language: "en",
    accessibilityPrefs: { highContrast: false, largeText: false, simplifiedMode: false },
    isDemo: true
  }).returning();
  const [adminUser] = await db.insert(users).values({
    id: DEMO_ENTITY_IDS.ADMIN_USER,
    mobile: DEMO_MOBILES.ADMIN,
    email: "meera.admin@samriddhi.demo",
    fullName: "Meera Iyer",
    role: "PLATFORM_ADMIN",
    status: "ACTIVE",
    language: "en",
    accessibilityPrefs: { highContrast: false, largeText: false, simplifiedMode: false },
    isDemo: true
  }).returning();
  const [inst] = await db.insert(institutions).values({
    id: DEMO_ENTITY_IDS.INSTITUTION,
    name: "Sankalp Microfinance Collective",
    registrationCode: "NBFC-MFI-2026-SK01",
    location: "Jaipur, Rajasthan",
    status: "ACTIVE",
    isDemo: true
  }).returning();
  await db.insert(institutionMembers).values({
    institutionId: inst.id,
    userId: lenderUser.id,
    designation: "Senior Credit & Reconciliation Officer",
    memberRole: "LENDER_OFFICER",
    badgeCode: "MFI-04"
  });
  const [prodMicro, prodEquip] = await db.insert(loanProducts).values([
    {
      id: demoUuid("prod-micro"),
      institutionId: inst.id,
      name: "Pragati Working Capital Microloan",
      loanStructure: "MICROLOAN",
      minAmountPaise: rupeesToPaise(5e3),
      maxAmountPaise: rupeesToPaise(5e4),
      annualInterestRatePct: "18.00",
      processingFeePct: "2.00",
      minTenureMonths: 3,
      maxTenureMonths: 12,
      isActive: true
    },
    {
      id: demoUuid("prod-equip"),
      institutionId: inst.id,
      name: "Kaushal Equipment & Loom Term Loan",
      loanStructure: "TERM_LOAN",
      minAmountPaise: rupeesToPaise(15e3),
      maxAmountPaise: rupeesToPaise(15e4),
      annualInterestRatePct: "16.50",
      processingFeePct: "2.00",
      minTenureMonths: 6,
      maxTenureMonths: 24,
      isActive: true
    }
  ]).returning();
  const [vendor] = await db.insert(vendors).values({
    id: DEMO_ENTITY_IDS.VENDOR,
    userId: vendorUser.id,
    onboardingStatus: "COMPLETED",
    householdTrackingOptIn: true,
    badgeCode: "VND-101",
    isDemo: true
  }).returning();
  const [bizMain, bizWholesale] = await db.insert(businesses).values([
    {
      id: DEMO_ENTITY_IDS.BIZ_MAIN,
      vendorId: vendor.id,
      businessName: "Ananya Textiles & Tailoring",
      businessType: "Tailor & Apparel",
      location: "Johari Bazaar, Jaipur",
      operatingDaysPerWeek: 6,
      operatingDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      operatingYears: 4,
      openingCashPaise: rupeesToPaise(4500),
      openingBankPaise: rupeesToPaise(3200),
      openingDate: daysAgo(14),
      cashReservedPaise: rupeesToPaise(3500),
      isDemo: true
    },
    {
      id: DEMO_ENTITY_IDS.BIZ_SECOND,
      vendorId: vendor.id,
      businessName: "Ananya Wholesale Threads & Lace",
      businessType: "Handloom Artisan",
      location: "Bapu Bazaar, Jaipur",
      operatingDaysPerWeek: 5,
      operatingDays: ["Mon", "Tue", "Wed", "Fri", "Sat"],
      operatingYears: 2,
      openingCashPaise: rupeesToPaise(2200),
      openingBankPaise: rupeesToPaise(1800),
      openingDate: daysAgo(14),
      cashReservedPaise: rupeesToPaise(1200),
      isDemo: true
    }
  ]).returning();
  await db.insert(businessMemberships).values([
    { businessId: bizMain.id, userId: vendorUser.id, memberRole: "OWNER" },
    { businessId: bizWholesale.id, userId: vendorUser.id, memberRole: "OWNER" }
  ]);
  const [dsManual, dsClose] = await db.insert(dataSources).values([
    {
      id: demoUuid("ds-manual"),
      businessId: bizMain.id,
      sourceType: "MANUAL_ENTRY",
      label: "Vendor Cashbook Entry",
      verifiedStatus: "SELF_DECLARED"
    },
    {
      id: demoUuid("ds-close"),
      businessId: bizMain.id,
      sourceType: "DAILY_CLOSE",
      label: "End-of-Day Physical Cash Count",
      verifiedStatus: "VERIFIED"
    }
  ]).returning();
  const seededTxs = [
    { d: 12, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Festive blouse & suit stitching orders", amt: 2400, prov: "CONFIRMED", hh: false },
    { d: 12, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Stock/Raw Materials", desc: "Cotton lining & thread spools", amt: 950, prov: "MANUAL", hh: false },
    { d: 10, type: "INCOME", mode: "CASH", cat: "Daily Sales", desc: "Walk-in alteration & retail sales", amt: 1850, prov: "DAILY_CLOSE", hh: false },
    { d: 10, type: "HOUSEHOLD_DRAW", mode: "CASH", cat: "Household Groceries", desc: "Weekly family rations (private)", amt: 650, prov: "MANUAL", hh: true },
    { d: 8, type: "INCOME", mode: "UPI", cat: "Bulk Order", desc: "Boutique uniform batch advance", amt: 4200, prov: "CONFIRMED", hh: false },
    { d: 8, type: "BUSINESS_EXPENSE", mode: "UPI", cat: "Shop Rent", desc: "Monthly stall rent transfer", amt: 2500, prov: "CONFIRMED", hh: false },
    { d: 6, type: "INCOME", mode: "CASH", cat: "Custom Stitching", desc: "Wedding lehenga finishing", amt: 2900, prov: "DAILY_CLOSE", hh: false },
    { d: 6, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Electricity & Utilities", desc: "Shop electricity meter recharge", amt: 480, prov: "MANUAL", hh: false },
    { d: 4, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "QR counter sales", amt: 2150, prov: "CONFIRMED", hh: false },
    { d: 4, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Transport & Delivery", desc: "Wholesale market auto fare", amt: 220, prov: "MANUAL", hh: false },
    { d: 2, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Tailoring pickups & retail", amt: 2600, prov: "CONFIRMED", hh: false },
    { d: 2, type: "HOUSEHOLD_DRAW", mode: "UPI", cat: "School Fees", desc: "Quarterly school tuition (private)", amt: 900, prov: "MANUAL", hh: true },
    { d: 1, type: "INCOME", mode: "CASH", cat: "Daily Sales", desc: "Counter cash receipts", amt: 1950, prov: "DAILY_CLOSE", hh: false },
    { d: 1, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Stock/Raw Materials", desc: "Zari border & buttons", amt: 700, prov: "MANUAL", hh: false },
    { d: 0, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Morning UPI sales batch", amt: 1650, prov: "CONFIRMED", hh: false },
    { d: 0, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Equipment Maintenance", desc: "Sewing machine needle & oil service", amt: 280, prov: "MANUAL", hh: false }
  ];
  await db.insert(transactions).values(
    seededTxs.map((t, idx) => ({
      id: demoUuid(`tx-main-${idx}`),
      businessId: bizMain.id,
      vendorId: vendor.id,
      dataSourceId: t.prov === "DAILY_CLOSE" ? dsClose.id : dsManual.id,
      entryDate: daysAgo(t.d),
      type: t.type,
      paymentMode: t.mode,
      categoryName: t.cat,
      description: t.desc,
      amountPaise: rupeesToPaise(t.amt),
      isHouseholdDraw: t.hh,
      provenance: t.prov,
      status: "POSTED",
      isDemo: true
    }))
  );
  await db.insert(transactions).values([
    {
      id: demoUuid("tx-wholesale-0"),
      businessId: bizWholesale.id,
      vendorId: vendor.id,
      entryDate: daysAgo(3),
      type: "INCOME",
      paymentMode: "UPI",
      categoryName: "Bulk Order",
      description: "Wholesale lace rolls to Sanganer unit",
      amountPaise: rupeesToPaise(3800),
      isHouseholdDraw: false,
      provenance: "CONFIRMED",
      status: "POSTED",
      isDemo: true
    },
    {
      id: demoUuid("tx-wholesale-1"),
      businessId: bizWholesale.id,
      vendorId: vendor.id,
      entryDate: daysAgo(1),
      type: "BUSINESS_EXPENSE",
      paymentMode: "CASH",
      categoryName: "Stock/Raw Materials",
      description: "Dyeing yarn cones restock",
      amountPaise: rupeesToPaise(1450),
      isHouseholdDraw: false,
      provenance: "MANUAL",
      status: "POSTED",
      isDemo: true
    }
  ]);
  await db.insert(receivables).values([
    {
      id: demoUuid("rec-0"),
      businessId: bizMain.id,
      customerName: "Meenakshi Boutique",
      invoiceRef: "INV-2026-104",
      amountPaise: rupeesToPaise(3400),
      expectedDate: daysFromNow(4),
      status: "PENDING"
    },
    {
      id: demoUuid("rec-1"),
      businessId: bizMain.id,
      customerName: "Jaipur Craft Collective",
      invoiceRef: "INV-2026-098",
      amountPaise: rupeesToPaise(2100),
      expectedDate: daysFromNow(9),
      status: "PENDING"
    }
  ]);
  await db.insert(supplierPayables).values([
    {
      id: demoUuid("pay-0"),
      businessId: bizMain.id,
      supplierName: "Shree Ganesh Textile Mills",
      categoryName: "Stock/Raw Materials",
      amountPaise: rupeesToPaise(2800),
      dueDate: daysFromNow(6),
      isEssential: true,
      status: "OPEN"
    },
    {
      id: demoUuid("pay-1"),
      businessId: bizMain.id,
      supplierName: "Assistant Tailor Weekly Wages",
      categoryName: "Recurring Wages",
      amountPaise: rupeesToPaise(1800),
      dueDate: daysFromNow(3),
      isEssential: true,
      status: "OPEN"
    }
  ]);
  await db.insert(dailyCloses).values({
    id: demoUuid("close-0"),
    businessId: bizMain.id,
    closeDate: daysAgo(1),
    expectedCashPaise: rupeesToPaise(8150),
    countedCashPaise: rupeesToPaise(8100),
    variancePaise: rupeesToPaise(-50),
    notes: "Minor \u20B950 petty tea & change rounding variance."
  });
  const [plan] = await db.insert(cashPlans).values({
    id: demoUuid("plan-0"),
    businessId: bizMain.id,
    title: "30-Day Festive Season Cash Plan",
    startDate: daysAgo(0),
    endDate: daysFromNow(30),
    reserveFloorPaise: rupeesToPaise(3e3),
    assumptions: {
      conservativeHaircutPct: 25,
      optimisticLiftPct: 15,
      notes: "Conservative case models 25% softer walk-in demand after festive week."
    },
    status: "ACTIVE"
  }).returning();
  await db.insert(cashPlanLines).values([
    {
      planId: plan.id,
      lineDate: daysFromNow(4),
      lineType: "EXPECTED_RECEIPT",
      label: "Meenakshi Boutique Receivable",
      estimateAmountPaise: rupeesToPaise(3400),
      confidenceLabel: "CONFIRMED_EVENT",
      sourceNote: "Invoice INV-2026-104 confirmed over WhatsApp"
    },
    {
      planId: plan.id,
      lineDate: daysFromNow(12),
      lineType: "EXPECTED_RECEIPT",
      label: "Projected 3-Week Counter & UPI Sales",
      estimateAmountPaise: rupeesToPaise(22e3),
      confidenceLabel: "HISTORICAL_BENCHMARK",
      sourceNote: "Based on \u20B91,900/day 14-day average"
    },
    {
      planId: plan.id,
      lineDate: daysFromNow(6),
      lineType: "ESSENTIAL_OUTFLOW",
      label: "Fabric Stock & Shop Rent",
      estimateAmountPaise: rupeesToPaise(11500),
      confidenceLabel: "HISTORICAL_BENCHMARK",
      sourceNote: "Core shop operations"
    },
    {
      planId: plan.id,
      lineDate: daysFromNow(3),
      lineType: "COMMITTED_OUTFLOW",
      label: "Supplier Payables & Assistant Wages",
      estimateAmountPaise: rupeesToPaise(4600),
      confidenceLabel: "CONFIRMED_EVENT",
      sourceNote: "Committed dues from V1 Commitments"
    },
    {
      planId: plan.id,
      lineDate: daysFromNow(15),
      lineType: "PLANNED_HOUSEHOLD",
      label: "Planned Family Groceries & Utilities",
      estimateAmountPaise: rupeesToPaise(3500),
      confidenceLabel: "ESTIMATE",
      sourceNote: "Private household allocation"
    }
  ]);
  const { termsSnapshot, schedule } = generateAmortizationSchedulePaise({
    sanctionedPrincipalPaise: rupeesToPaise(24e3),
    annualInterestRatePct: 18,
    tenureMonths: 6,
    processingFeePct: 2,
    interestMethod: "REDUCING_BALANCE",
    frequency: "MONTHLY",
    startDate: daysAgo(65)
  });
  const [loan1] = await db.insert(loans).values({
    id: demoUuid("loan-1"),
    loanCode: "LN-SK-2026-01",
    vendorId: vendor.id,
    businessId: bizMain.id,
    institutionId: inst.id,
    productId: prodMicro.id,
    lenderName: inst.name,
    loanPurpose: "Festive fabric inventory expansion",
    loanStructure: "MICROLOAN",
    interestMethod: "REDUCING_BALANCE",
    sanctionedPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
    processingFeePaise: termsSnapshot.processingFeePaise,
    disbursedAmountPaise: termsSnapshot.disbursedAmountPaise,
    outstandingPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise - schedule[0].principalDuePaise,
    annualInterestRatePct: "18.00",
    tenureMonths: 6,
    frequency: "MONTHLY",
    status: "DISBURSED",
    sourceType: "LENDER_VERIFIED",
    disbursedDate: daysAgo(65),
    isDemo: true
  }).returning();
  const [termsV1] = await db.insert(loanTermsVersions).values({
    id: demoUuid("loan-1-terms-v1"),
    loanId: loan1.id,
    versionNumber: 1,
    termsSnapshot,
    effectiveFrom: daysAgo(65)
  }).returning();
  await db.insert(sourceEvidence).values({
    loanId: loan1.id,
    evidenceType: "SANCTION_LETTER",
    verificationSource: "LENDER_CONFIRMED",
    verifiedStatus: "VERIFIED"
  });
  await db.insert(transactions).values({
    id: demoUuid("tx-disbursal-1"),
    businessId: bizMain.id,
    vendorId: vendor.id,
    entryDate: daysAgo(65),
    type: "LOAN_DISBURSAL",
    paymentMode: "BANK_TRANSFER",
    categoryName: "Loan Disbursal Reserve",
    description: `Net loan disbursal ${loan1.loanCode} (after \u20B9480 processing fee)`,
    amountPaise: termsSnapshot.disbursedAmountPaise,
    isHouseholdDraw: false,
    provenance: "CONFIRMED",
    status: "POSTED",
    referenceId: loan1.loanCode,
    isDemo: true
  });
  const insertedSchedules = await db.insert(repaymentSchedules).values(
    schedule.map((s, idx) => {
      const dueDate = idx === 0 ? daysAgo(35) : idx === 1 ? daysAgo(5) : idx === 2 ? daysFromNow(6) : daysFromNow(6 + (idx - 2) * 30);
      return {
        id: demoUuid(`loan-1-sched-${s.installmentNumber}`),
        loanId: loan1.id,
        termsVersionId: termsV1.id,
        installmentNumber: s.installmentNumber,
        dueDate,
        frequency: "MONTHLY",
        principalDuePaise: s.principalDuePaise,
        interestDuePaise: s.interestDuePaise,
        feesDuePaise: 0,
        totalDuePaise: s.totalDuePaise,
        paidPrincipalPaise: idx === 0 ? s.principalDuePaise : 0,
        paidInterestPaise: idx === 0 ? s.interestDuePaise : 0,
        paidFeesPaise: 0,
        paidTotalPaise: idx === 0 ? s.totalDuePaise : 0,
        status: idx === 0 ? "CONFIRMED" : idx === 1 ? "NEEDS_REVIEW" : idx === 2 ? "VENDOR_REPORTED" : "SCHEDULED"
      };
    })
  ).returning();
  const [p1] = await db.insert(payments).values({
    id: demoUuid("loan-1-pmt-1"),
    loanId: loan1.id,
    scheduleId: insertedSchedules[0].id,
    vendorId: vendor.id,
    amountPaise: insertedSchedules[0].totalDuePaise,
    confirmedAmountPaise: insertedSchedules[0].totalDuePaise,
    paymentDate: daysAgo(35),
    paymentMode: "UPI",
    referenceNumber: "UTR-SK-880101",
    status: "CONFIRMED",
    providerCallbackId: "CB-SEED-001",
    reconciliationNote: "Auto-matched exact UPI settlement.",
    reconciledByUserId: lenderUser.id,
    reconciledAt: new Date(Date.now() - 35 * 24 * 60 * 60 * 1e3)
  }).returning();
  await db.insert(paymentAllocations).values({
    paymentId: p1.id,
    scheduleId: insertedSchedules[0].id,
    allocatedPrincipalPaise: insertedSchedules[0].principalDuePaise,
    allocatedInterestPaise: insertedSchedules[0].interestDuePaise,
    allocatedFeesPaise: 0,
    allocatedTotalPaise: insertedSchedules[0].totalDuePaise
  });
  await db.insert(payments).values({
    id: demoUuid("loan-1-pmt-2"),
    loanId: loan1.id,
    scheduleId: insertedSchedules[1].id,
    vendorId: vendor.id,
    amountPaise: insertedSchedules[1].totalDuePaise,
    confirmedAmountPaise: insertedSchedules[1].totalDuePaise - rupeesToPaise(250),
    paymentDate: daysAgo(4),
    paymentMode: "UPI",
    referenceNumber: "UTR-SK-880219",
    status: "NEEDS_REVIEW",
    reconciliationNote: "Provider callback reported \u20B9250 less than vendor entry with mismatched UTR suffix. Requires Officer reconciliation."
  });
  await db.insert(payments).values({
    id: demoUuid("loan-1-pmt-3"),
    loanId: loan1.id,
    scheduleId: insertedSchedules[2].id,
    vendorId: vendor.id,
    amountPaise: insertedSchedules[2].totalDuePaise,
    paymentDate: daysAgo(0),
    paymentMode: "UPI",
    referenceNumber: "UTR-SK-880355",
    status: "VENDOR_REPORTED",
    reconciliationNote: "Vendor self-entry awaiting signed provider confirmation."
  });
  const [app1] = await db.insert(loanApplications).values({
    id: demoUuid("app-1"),
    applicationCode: "APP-2026-409",
    vendorId: vendor.id,
    businessId: bizMain.id,
    institutionId: inst.id,
    productId: prodEquip.id,
    requestedAmountPaise: rupeesToPaise(35e3),
    tenureMonths: 12,
    purpose: "Industrial overlock sewing machine & winter wool stock",
    useOfFunds: {
      equipmentPaise: rupeesToPaise(22e3),
      inventoryPaise: rupeesToPaise(9e3),
      workingCapitalPaise: rupeesToPaise(4e3)
    },
    status: "UNDER_REVIEW"
  }).returning();
  const savedDoc = await savePrivateObject({
    folder: "loan-documents",
    fileName: "ananya-shop-license-2026.txt",
    contentBuffer: Buffer.from(
      "SAMRIDDHI VERIFIED SHOP LICENSE SUMMARY\nBusiness: Ananya Textiles & Tailoring\nLocation: Johari Bazaar, Jaipur\nRegistration: RJ-JPR-SHP-2022-88412\nStatus: Active & Renewed\n",
      "utf8"
    )
  });
  await db.insert(loanDocuments).values({
    applicationId: app1.id,
    uploadedByUserId: vendorUser.id,
    documentType: "SHOP_LICENSE",
    fileName: "ananya-shop-license-2026.txt",
    mimeType: "text/plain",
    sizeBytes: savedDoc.sizeBytes,
    privateObjectKey: savedDoc.privateObjectKey,
    reviewStatus: "VERIFIED",
    reviewNote: "Verified against Jaipur municipal registry."
  });
  await db.insert(loanStateHistory).values([
    {
      applicationId: app1.id,
      fromStatus: "DRAFT",
      toStatus: "SUBMITTED",
      actorUserId: vendorUser.id,
      actorRole: "VENDOR",
      note: "Vendor submitted application with itemized use of funds."
    },
    {
      applicationId: app1.id,
      fromStatus: "SUBMITTED",
      toStatus: "UNDER_REVIEW",
      actorUserId: lenderUser.id,
      actorRole: "LENDER_OFFICER",
      note: "Assigned to Vikram Rathore for cashflow readiness underwriting."
    }
  ]);
  const [consent] = await db.insert(consents).values({
    vendorId: vendor.id,
    businessId: bizMain.id,
    institutionId: inst.id,
    purpose: "LOAN_UNDERWRITING",
    allowedScopes: [
      "AGGREGATED_REVENUE",
      "OPERATING_EXPENSES",
      "REPAYMENT_HISTORY",
      "READINESS_STATUS"
    ],
    includeHouseholdWithdrawals: false,
    periodDays: 90,
    expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1e3)
  }).returning();
  await db.insert(consentAccessEvents).values({
    consentId: consent.id,
    vendorId: vendor.id,
    businessId: bizMain.id,
    institutionId: inst.id,
    actorUserId: lenderUser.id,
    actorName: lenderUser.fullName,
    purpose: "LOAN_UNDERWRITING",
    requestedFields: [
      "AGGREGATED_REVENUE",
      "OPERATING_EXPENSES",
      "REPAYMENT_HISTORY",
      "READINESS_STATUS",
      "HOUSEHOLD_DRAWS"
    ],
    returnedFields: [
      "AGGREGATED_REVENUE",
      "OPERATING_EXPENSES",
      "REPAYMENT_HISTORY",
      "READINESS_STATUS"
    ],
    blockedFields: ["HOUSEHOLD_DRAWS"],
    outcome: "ALLOW"
  });
  await db.insert(supportTickets).values({
    reporterUserId: vendorUser.id,
    reporterName: vendorUser.fullName,
    subject: "Clarification on UTR-SK-880219 partial provider confirmation",
    category: "RECONCILIATION",
    status: "OPEN",
    priority: "HIGH"
  });
  await db.insert(notifications).values([
    {
      userId: vendorUser.id,
      businessId: bizMain.id,
      channel: "IN_APP",
      severity: "warning",
      title: "Payment UTR-SK-880219 Under Officer Review",
      message: "Your lender received \u20B9250 less than reported. Officer Vikram Rathore is reconciling the discrepancy.",
      status: "DELIVERED",
      actionRoute: "/app/loans"
    },
    {
      userId: lenderUser.id,
      channel: "IN_APP",
      severity: "info",
      title: "1 Payment Exception in Reconciliation Queue",
      message: "Installment #2 for LN-SK-2026-01 (Ananya Textiles) is marked NEEDS_REVIEW.",
      status: "DELIVERED",
      actionRoute: "/lender/reconciliation"
    }
  ]);
  await db.insert(auditLogs).values({
    actorUserId: adminUser.id,
    actorName: adminUser.fullName,
    actorRole: "PLATFORM_ADMIN",
    action: "DEMO_ENVIRONMENT_SEEDED",
    entityType: "SYSTEM",
    entityId: inst.id,
    isPrivilegedAccess: false,
    metadata: { businessesSeeded: 2, institution: inst.name }
  });
  await recomputeBusinessIntelligence(bizMain.id, { emitAlerts: false });
  await recomputeBusinessIntelligence(bizWholesale.id, { emitAlerts: false });
  await ensureExpandedLenderCohortSeeded();
}
async function ensureExpandedLenderCohortSeeded() {
  const COHORT_SENTINEL_MOBILE = "+91 98201 55101";
  const alreadySeeded = await db.select({ id: users.id }).from(users).where(eq4(users.mobile, COHORT_SENTINEL_MOBILE)).limit(1);
  if (alreadySeeded.length > 0) return;
  const [inst] = await db.select().from(institutions).where(eq4(institutions.registrationCode, "NBFC-MFI-2026-SK01")).limit(1);
  const [lenderUser] = await db.select().from(users).where(eq4(users.mobile, DEMO_MOBILES.LENDER)).limit(1);
  if (!inst || !lenderUser) return;
  const instProds = await db.select().from(loanProducts).where(eq4(loanProducts.institutionId, inst.id));
  const prodMicro = instProds.find((p) => p.loanStructure === "MICROLOAN") || instProds[0];
  const prodEquip = instProds.find((p) => p.loanStructure === "TERM_LOAN") || instProds[0];
  if (!prodMicro || !prodEquip) return;
  const specs = [
    {
      mobile: "+91 98201 55101",
      email: "ramesh.dairy@samriddhi.demo",
      fullName: "Ramesh Choudhary",
      badgeCode: "VND-102",
      businessName: "Ramesh Dairy & Sweets",
      businessType: "Dairy & Sweets",
      location: "Sanganer, Jaipur",
      operatingYears: 6,
      operatingDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
      openingCash: 6800,
      openingBank: 11200,
      cashReserved: 7500,
      txs: [
        { d: 11, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Morning milk & paneer counter", amt: 5200, prov: "CONFIRMED" },
        { d: 11, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Stock/Raw Materials", desc: "Farm milk supply delivery", amt: 2800, prov: "MANUAL" },
        { d: 9, type: "INCOME", mode: "UPI", cat: "Bulk Order", desc: "Wedding mithai box order", amt: 7400, prov: "CONFIRMED" },
        { d: 9, type: "BUSINESS_EXPENSE", mode: "UPI", cat: "Stock/Raw Materials", desc: "Ghee, khoya & packaging trays", amt: 3900, prov: "CONFIRMED" },
        { d: 7, type: "INCOME", mode: "CASH", cat: "Daily Sales", desc: "Walk-in sweets counter", amt: 4800, prov: "DAILY_CLOSE" },
        { d: 6, type: "HOUSEHOLD_DRAW", mode: "CASH", cat: "Household Groceries", desc: "Family groceries (private)", amt: 1400, prov: "MANUAL" },
        { d: 5, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "UPI QR dairy & curd sales", amt: 5600, prov: "CONFIRMED" },
        { d: 4, type: "BUSINESS_EXPENSE", mode: "UPI", cat: "Electricity & Utilities", desc: "Cold-storage chiller power bill", amt: 3200, prov: "CONFIRMED" },
        { d: 3, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Weekend festive counter", amt: 6900, prov: "CONFIRMED" },
        { d: 2, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Stock/Raw Materials", desc: "Daily fresh milk procurement", amt: 3100, prov: "MANUAL" },
        { d: 1, type: "INCOME", mode: "CASH", cat: "Daily Sales", desc: "Counter cash receipts", amt: 4400, prov: "DAILY_CLOSE" },
        { d: 0, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Morning QR batch", amt: 4100, prov: "CONFIRMED" }
      ],
      planFloor: 5e3,
      planReceipts: 42e3,
      planEssential: 21e3,
      planCommitted: 4500,
      planHousehold: 3500,
      loan: {
        code: "LN-SK-2026-02",
        purpose: "Stainless steel milk chiller & display counter",
        principal: 4e4,
        rate: 18,
        tenure: 6,
        structure: "MICROLOAN",
        disbursedDaysAgo: 70,
        confirmedCount: 2,
        nextDueInDays: 4
      }
    },
    {
      mobile: "+91 98201 55102",
      email: "kavita.kirana@samriddhi.demo",
      fullName: "Kavita Sharma",
      badgeCode: "VND-103",
      businessName: "Kavita General & Kirana",
      businessType: "Kirana & Grocery",
      location: "Mansarovar, Jaipur",
      operatingYears: 3,
      operatingDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      openingCash: 2800,
      openingBank: 2400,
      cashReserved: 2200,
      txs: [
        { d: 10, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Grocery QR receipts", amt: 2300, prov: "CONFIRMED" },
        { d: 10, type: "BUSINESS_EXPENSE", mode: "UPI", cat: "Stock/Raw Materials", desc: "Atta, pulses & oil wholesale", amt: 3400, prov: "CONFIRMED" },
        { d: 8, type: "INCOME", mode: "CASH", cat: "Daily Sales", desc: "Neighborhood counter cash", amt: 2100, prov: "DAILY_CLOSE" },
        { d: 7, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Shop Rent", desc: "Monthly kirana shop rent", amt: 3200, prov: "MANUAL" },
        { d: 5, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Evening UPI sales", amt: 2650, prov: "CONFIRMED" },
        { d: 4, type: "HOUSEHOLD_DRAW", mode: "CASH", cat: "School Fees", desc: "Children tuition fee (private)", amt: 1500, prov: "MANUAL" },
        { d: 3, type: "INCOME", mode: "CASH", cat: "Daily Sales", desc: "Daily counter cash", amt: 2450, prov: "DAILY_CLOSE" },
        { d: 2, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Stock/Raw Materials", desc: "FMCG & snacks replenishment", amt: 2900, prov: "MANUAL" },
        { d: 1, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Morning & evening QR batch", amt: 2700, prov: "CONFIRMED" },
        { d: 0, type: "INCOME", mode: "CASH", cat: "Daily Sales", desc: "Walk-in counter sales", amt: 1950, prov: "DAILY_CLOSE" }
      ],
      planFloor: 3500,
      planReceipts: 21e3,
      planEssential: 13500,
      planCommitted: 4200,
      planHousehold: 2800,
      loan: {
        code: "LN-SK-2026-03",
        purpose: "Festive staples & cooking oil bulk inventory",
        principal: 3e4,
        rate: 18,
        tenure: 6,
        structure: "MICROLOAN",
        disbursedDaysAgo: 62,
        confirmedCount: 1,
        nextDueInDays: 2,
        exception: {
          type: "VENDOR_REPORTED",
          daysAgoDue: -2,
          utr: "UTR-KV-441022",
          note: "Vendor logged UPI repayment ahead of due date; awaiting bank settlement webhook."
        }
      },
      application: {
        code: "APP-2026-415",
        amount: 2e4,
        tenure: 6,
        purpose: "Winter dry fruits & packaged grain inventory expansion",
        status: "SUBMITTED",
        useOfFunds: {
          equipmentPaise: rupeesToPaise(2e3),
          inventoryPaise: rupeesToPaise(15e3),
          workingCapitalPaise: rupeesToPaise(3e3)
        },
        docName: "kavita-udyam-certificate.txt",
        docType: "UDYAM_REGISTRATION",
        docStatus: "VERIFIED"
      }
    },
    {
      mobile: "+91 98201 55103",
      email: "imran.handloom@samriddhi.demo",
      fullName: "Imran Qureshi",
      badgeCode: "VND-104",
      businessName: "Imran Brass & Handloom Craft",
      businessType: "Handloom Artisan",
      location: "Bapu Bazaar, Jaipur",
      operatingYears: 5,
      operatingDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      openingCash: 1600,
      openingBank: 1200,
      cashReserved: 900,
      txs: [
        { d: 11, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Hand-engraved brass lamps", amt: 2100, prov: "CONFIRMED" },
        { d: 10, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Stock/Raw Materials", desc: "Raw brass sheets & polish", amt: 3100, prov: "MANUAL" },
        { d: 8, type: "INCOME", mode: "CASH", cat: "Daily Sales", desc: "Export trader sample lot", amt: 2600, prov: "DAILY_CLOSE" },
        { d: 7, type: "BUSINESS_EXPENSE", mode: "UPI", cat: "Shop Rent", desc: "Workshop & loom shed rent", amt: 3500, prov: "CONFIRMED" },
        { d: 5, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Bazaar tourist counter", amt: 1800, prov: "CONFIRMED" },
        { d: 4, type: "HOUSEHOLD_DRAW", mode: "CASH", cat: "Medical & Health", desc: "Clinic & pharmacy visit (private)", amt: 1250, prov: "MANUAL" },
        { d: 3, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Electricity & Utilities", desc: "Buffing motor power bill", amt: 1650, prov: "MANUAL" },
        { d: 2, type: "INCOME", mode: "CASH", cat: "Daily Sales", desc: "Local craft stall sales", amt: 1950, prov: "DAILY_CLOSE" },
        { d: 1, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Transport & Delivery", desc: "Metal foundry cartage", amt: 850, prov: "MANUAL" },
        { d: 0, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Online artisan order", amt: 1400, prov: "CONFIRMED" }
      ],
      planFloor: 3e3,
      planReceipts: 11e3,
      planEssential: 8800,
      planCommitted: 3200,
      planHousehold: 2400,
      loan: {
        code: "LN-SK-2026-04",
        purpose: "Motorized brass lathe & handloom yarn stock",
        principal: 45e3,
        rate: 16.5,
        tenure: 12,
        structure: "TERM_LOAN",
        disbursedDaysAgo: 72,
        confirmedCount: 1,
        nextDueInDays: 18,
        exception: {
          type: "NEEDS_REVIEW",
          daysAgoDue: 12,
          shortfallRupees: 600,
          utr: "UTR-IM-772190",
          note: "Overdue installment #2 settled \u20B9600 short due to seasonal wholesale delay. Candidate for proactive restructuring."
        }
      }
    },
    {
      mobile: "+91 98201 55104",
      email: "suresh.hardware@samriddhi.demo",
      fullName: "Suresh Agarwal",
      badgeCode: "VND-105",
      businessName: "Suresh Electricals & Hardware",
      businessType: "Hardware & Electrical",
      location: "Vaishali Nagar, Jaipur",
      operatingYears: 7,
      operatingDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      openingCash: 8400,
      openingBank: 16500,
      cashReserved: 11e3,
      txs: [
        { d: 12, type: "INCOME", mode: "UPI", cat: "Bulk Order", desc: "Contractor wiring & MCB bundle", amt: 11500, prov: "CONFIRMED" },
        { d: 11, type: "BUSINESS_EXPENSE", mode: "UPI", cat: "Stock/Raw Materials", desc: "Havells & Polycab cable coils", amt: 7800, prov: "CONFIRMED" },
        { d: 9, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "LED fixtures & switchboards", amt: 8400, prov: "CONFIRMED" },
        { d: 8, type: "BUSINESS_EXPENSE", mode: "UPI", cat: "Shop Rent", desc: "Showroom & godown rent", amt: 6200, prov: "CONFIRMED" },
        { d: 6, type: "INCOME", mode: "CASH", cat: "Daily Sales", desc: "Electrician walk-in counter", amt: 6200, prov: "DAILY_CLOSE" },
        { d: 5, type: "HOUSEHOLD_DRAW", mode: "UPI", cat: "Household Groceries", desc: "Home monthly expenses (private)", amt: 2500, prov: "MANUAL" },
        { d: 4, type: "INCOME", mode: "UPI", cat: "Bulk Order", desc: "Apartment inverter supply", amt: 12800, prov: "CONFIRMED" },
        { d: 3, type: "BUSINESS_EXPENSE", mode: "UPI", cat: "Stock/Raw Materials", desc: "Inverter batteries wholesale", amt: 8900, prov: "CONFIRMED" },
        { d: 2, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Retail QR receipts", amt: 7600, prov: "CONFIRMED" },
        { d: 1, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Transport & Delivery", desc: "Tempo delivery charges", amt: 1400, prov: "MANUAL" },
        { d: 0, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Morning contractor pickup", amt: 6900, prov: "CONFIRMED" }
      ],
      planFloor: 8e3,
      planReceipts: 58e3,
      planEssential: 29e3,
      planCommitted: 6500,
      planHousehold: 4e3,
      loan: {
        code: "LN-SK-2026-05",
        purpose: "Inverter & solar battery showroom stock line",
        principal: 6e4,
        rate: 16.5,
        tenure: 12,
        structure: "TERM_LOAN",
        disbursedDaysAgo: 98,
        confirmedCount: 3,
        nextDueInDays: 9
      },
      application: {
        code: "APP-2026-421",
        amount: 5e4,
        tenure: 12,
        purpose: "Copper wiring & smart meter wholesale inventory expansion",
        status: "APPROVED",
        useOfFunds: {
          equipmentPaise: rupeesToPaise(8e3),
          inventoryPaise: rupeesToPaise(36e3),
          workingCapitalPaise: rupeesToPaise(6e3)
        },
        docName: "suresh-gst-filing-q3.txt",
        docType: "GST_RETURN",
        docStatus: "VERIFIED"
      }
    },
    {
      mobile: "+91 98201 55105",
      email: "deepa.kitchen@samriddhi.demo",
      fullName: "Deepa Verma",
      badgeCode: "VND-106",
      businessName: "Deepa Street Kitchen & Tiffin",
      businessType: "Food & Catering",
      location: "Malviya Nagar, Jaipur",
      operatingYears: 2,
      operatingDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      openingCash: 2400,
      openingBank: 1900,
      cashReserved: 1800,
      txs: [
        { d: 9, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "Student & office tiffin subscriptions", amt: 3100, prov: "CONFIRMED" },
        { d: 8, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Stock/Raw Materials", desc: "Fresh vegetables & LPG refill", amt: 1750, prov: "MANUAL" },
        { d: 5, type: "INCOME", mode: "CASH", cat: "Daily Sales", desc: "Evening snacks stall counter", amt: 2400, prov: "DAILY_CLOSE" },
        { d: 3, type: "BUSINESS_EXPENSE", mode: "CASH", cat: "Stock/Raw Materials", desc: "Spices, flour & tiffin boxes", amt: 1350, prov: "MANUAL" },
        { d: 1, type: "INCOME", mode: "UPI", cat: "Daily Sales", desc: "UPI lunch box renewals", amt: 2900, prov: "CONFIRMED" }
      ],
      planFloor: 2500,
      planReceipts: 18500,
      planEssential: 9800,
      planCommitted: 2200,
      planHousehold: 2e3,
      loan: {
        code: "LN-SK-2026-06",
        purpose: "Commercial twin-burner gas range & insulated carriers",
        principal: 18e3,
        rate: 18,
        tenure: 6,
        structure: "MICROLOAN",
        disbursedDaysAgo: 45,
        confirmedCount: 1,
        nextDueInDays: 11
      },
      application: {
        code: "APP-2026-428",
        amount: 15e3,
        tenure: 6,
        purpose: "FSSAI kitchen upgrade & stainless tiffin fleet",
        status: "DOCUMENTS_REQUIRED",
        useOfFunds: {
          equipmentPaise: rupeesToPaise(1e4),
          inventoryPaise: rupeesToPaise(3500),
          workingCapitalPaise: rupeesToPaise(1500)
        },
        docName: "deepa-fssai-renewal-draft.txt",
        docType: "FSSAI_LICENSE",
        docStatus: "PENDING"
      },
      consentRevoked: true
    }
  ];
  for (const spec of specs) {
    const [u] = await db.insert(users).values({
      mobile: spec.mobile,
      email: spec.email,
      fullName: spec.fullName,
      role: "VENDOR",
      status: "ACTIVE",
      language: "en",
      accessibilityPrefs: { highContrast: false, largeText: false, simplifiedMode: false },
      isDemo: true
    }).returning();
    const [v] = await db.insert(vendors).values({
      userId: u.id,
      onboardingStatus: "COMPLETED",
      householdTrackingOptIn: true,
      badgeCode: spec.badgeCode,
      isDemo: true
    }).returning();
    const [biz] = await db.insert(businesses).values({
      vendorId: v.id,
      businessName: spec.businessName,
      businessType: spec.businessType,
      location: spec.location,
      operatingDaysPerWeek: spec.operatingDays.length,
      operatingDays: spec.operatingDays,
      operatingYears: spec.operatingYears,
      openingCashPaise: rupeesToPaise(spec.openingCash),
      openingBankPaise: rupeesToPaise(spec.openingBank),
      openingDate: daysAgo(14),
      cashReservedPaise: rupeesToPaise(spec.cashReserved),
      isDemo: true
    }).returning();
    await db.insert(businessMemberships).values({
      businessId: biz.id,
      userId: u.id,
      memberRole: "OWNER"
    });
    await db.insert(transactions).values(
      spec.txs.map((t) => ({
        businessId: biz.id,
        vendorId: v.id,
        entryDate: daysAgo(t.d),
        type: t.type,
        paymentMode: t.mode,
        categoryName: t.cat,
        description: t.desc,
        amountPaise: rupeesToPaise(t.amt),
        isHouseholdDraw: t.type === "HOUSEHOLD_DRAW",
        provenance: t.prov,
        status: "POSTED",
        isDemo: true
      }))
    );
    const [plan] = await db.insert(cashPlans).values({
      businessId: biz.id,
      title: `30-Day Operating Cash Plan \u2014 ${spec.businessName}`,
      startDate: daysAgo(0),
      endDate: daysFromNow(30),
      reserveFloorPaise: rupeesToPaise(spec.planFloor),
      assumptions: {
        conservativeHaircutPct: 25,
        optimisticLiftPct: 15,
        notes: "Standard 3-scenario micro-enterprise liquidity plan."
      },
      status: "ACTIVE"
    }).returning();
    await db.insert(cashPlanLines).values([
      {
        planId: plan.id,
        lineDate: daysFromNow(10),
        lineType: "EXPECTED_RECEIPT",
        label: "Projected 30-Day Shop & UPI Sales",
        estimateAmountPaise: rupeesToPaise(spec.planReceipts),
        confidenceLabel: "HISTORICAL_BENCHMARK"
      },
      {
        planId: plan.id,
        lineDate: daysFromNow(6),
        lineType: "ESSENTIAL_OUTFLOW",
        label: "Core Stock & Shop Rent",
        estimateAmountPaise: rupeesToPaise(spec.planEssential),
        confidenceLabel: "CONFIRMED_EVENT"
      },
      {
        planId: plan.id,
        lineDate: daysFromNow(8),
        lineType: "COMMITTED_OUTFLOW",
        label: "Supplier & Helper Commitments",
        estimateAmountPaise: rupeesToPaise(spec.planCommitted),
        confidenceLabel: "CONFIRMED_EVENT"
      },
      {
        planId: plan.id,
        lineDate: daysFromNow(15),
        lineType: "PLANNED_HOUSEHOLD",
        label: "Private Household Draw Allocation",
        estimateAmountPaise: rupeesToPaise(spec.planHousehold),
        confidenceLabel: "ESTIMATE"
      }
    ]);
    const { termsSnapshot, schedule } = generateAmortizationSchedulePaise({
      sanctionedPrincipalPaise: rupeesToPaise(spec.loan.principal),
      annualInterestRatePct: spec.loan.rate,
      tenureMonths: spec.loan.tenure,
      processingFeePct: 2,
      interestMethod: "REDUCING_BALANCE",
      frequency: "MONTHLY",
      startDate: daysAgo(spec.loan.disbursedDaysAgo)
    });
    const repaidPrincipal = schedule.slice(0, spec.loan.confirmedCount).reduce((sum, s) => sum + s.principalDuePaise, 0);
    const [loanRow] = await db.insert(loans).values({
      loanCode: spec.loan.code,
      vendorId: v.id,
      businessId: biz.id,
      institutionId: inst.id,
      productId: spec.loan.structure === "TERM_LOAN" ? prodEquip.id : prodMicro.id,
      lenderName: inst.name,
      loanPurpose: spec.loan.purpose,
      loanStructure: spec.loan.structure,
      interestMethod: "REDUCING_BALANCE",
      sanctionedPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
      processingFeePaise: termsSnapshot.processingFeePaise,
      disbursedAmountPaise: termsSnapshot.disbursedAmountPaise,
      outstandingPrincipalPaise: Math.max(
        0,
        termsSnapshot.sanctionedPrincipalPaise - repaidPrincipal
      ),
      annualInterestRatePct: spec.loan.rate.toFixed(2),
      tenureMonths: spec.loan.tenure,
      frequency: "MONTHLY",
      status: "DISBURSED",
      sourceType: "LENDER_VERIFIED",
      disbursedDate: daysAgo(spec.loan.disbursedDaysAgo),
      isDemo: true
    }).returning();
    const [termsRow] = await db.insert(loanTermsVersions).values({
      loanId: loanRow.id,
      versionNumber: 1,
      termsSnapshot,
      effectiveFrom: daysAgo(spec.loan.disbursedDaysAgo)
    }).returning();
    await db.insert(transactions).values({
      businessId: biz.id,
      vendorId: v.id,
      entryDate: daysAgo(spec.loan.disbursedDaysAgo),
      type: "LOAN_DISBURSAL",
      paymentMode: "BANK_TRANSFER",
      categoryName: "Loan Disbursal Reserve",
      description: `Net loan disbursal ${spec.loan.code} (upfront fee deducted)`,
      amountPaise: termsSnapshot.disbursedAmountPaise,
      isHouseholdDraw: false,
      provenance: "CONFIRMED",
      status: "POSTED",
      referenceId: spec.loan.code,
      isDemo: true
    });
    const insertedScheds = await db.insert(repaymentSchedules).values(
      schedule.map((s, idx) => {
        const isConfirmed = idx < spec.loan.confirmedCount;
        const isExceptionSlot = Boolean(spec.loan.exception) && idx === spec.loan.confirmedCount;
        let dueDate;
        if (isConfirmed) {
          dueDate = daysAgo((spec.loan.confirmedCount - idx) * 30 + 4);
        } else if (isExceptionSlot && spec.loan.exception) {
          dueDate = spec.loan.exception.daysAgoDue >= 0 ? daysAgo(spec.loan.exception.daysAgoDue) : daysFromNow(Math.abs(spec.loan.exception.daysAgoDue));
        } else {
          const offset = idx - spec.loan.confirmedCount - (spec.loan.exception ? 1 : 0);
          dueDate = daysFromNow(spec.loan.nextDueInDays + Math.max(0, offset) * 30);
        }
        return {
          loanId: loanRow.id,
          termsVersionId: termsRow.id,
          installmentNumber: s.installmentNumber,
          dueDate,
          frequency: "MONTHLY",
          principalDuePaise: s.principalDuePaise,
          interestDuePaise: s.interestDuePaise,
          feesDuePaise: 0,
          totalDuePaise: s.totalDuePaise,
          paidPrincipalPaise: isConfirmed ? s.principalDuePaise : 0,
          paidInterestPaise: isConfirmed ? s.interestDuePaise : 0,
          paidFeesPaise: 0,
          paidTotalPaise: isConfirmed ? s.totalDuePaise : 0,
          status: isConfirmed ? "CONFIRMED" : isExceptionSlot && spec.loan.exception ? spec.loan.exception.type : "SCHEDULED"
        };
      })
    ).returning();
    for (let i = 0; i < spec.loan.confirmedCount; i += 1) {
      const sch = insertedScheds[i];
      if (!sch) continue;
      const [pmt] = await db.insert(payments).values({
        loanId: loanRow.id,
        scheduleId: sch.id,
        vendorId: v.id,
        amountPaise: sch.totalDuePaise,
        confirmedAmountPaise: sch.totalDuePaise,
        paymentDate: sch.dueDate,
        paymentMode: "UPI",
        referenceNumber: `UTR-${spec.loan.code.slice(-2)}-00${i + 1}`,
        status: "CONFIRMED",
        providerCallbackId: `CB-${spec.loan.code}-00${i + 1}`,
        reconciliationNote: "Auto-matched exact UPI settlement.",
        reconciledByUserId: lenderUser.id,
        reconciledAt: new Date(Date.now() - (spec.loan.confirmedCount - i) * 28 * 864e5)
      }).returning();
      await db.insert(paymentAllocations).values({
        paymentId: pmt.id,
        scheduleId: sch.id,
        allocatedPrincipalPaise: sch.principalDuePaise,
        allocatedInterestPaise: sch.interestDuePaise,
        allocatedFeesPaise: 0,
        allocatedTotalPaise: sch.totalDuePaise
      });
    }
    if (spec.loan.exception) {
      const exSch = insertedScheds[spec.loan.confirmedCount];
      if (exSch) {
        await db.insert(payments).values({
          loanId: loanRow.id,
          scheduleId: exSch.id,
          vendorId: v.id,
          amountPaise: exSch.totalDuePaise,
          confirmedAmountPaise: spec.loan.exception.type === "NEEDS_REVIEW" && spec.loan.exception.shortfallRupees ? Math.max(1e4, exSch.totalDuePaise - rupeesToPaise(spec.loan.exception.shortfallRupees)) : null,
          paymentDate: daysAgo(Math.max(0, spec.loan.exception.daysAgoDue - 1)),
          paymentMode: "UPI",
          referenceNumber: spec.loan.exception.utr,
          status: spec.loan.exception.type,
          reconciliationNote: spec.loan.exception.note
        });
      }
    }
    if (spec.application) {
      const [appRow] = await db.insert(loanApplications).values({
        applicationCode: spec.application.code,
        vendorId: v.id,
        businessId: biz.id,
        institutionId: inst.id,
        productId: spec.application.amount >= 4e4 ? prodEquip.id : prodMicro.id,
        requestedAmountPaise: rupeesToPaise(spec.application.amount),
        tenureMonths: spec.application.tenure,
        purpose: spec.application.purpose,
        useOfFunds: spec.application.useOfFunds,
        status: spec.application.status,
        decisionReason: spec.application.status === "APPROVED" ? "Strong 14-day UPI cashflow coverage (>3.5x EMI) and 100% confirmed repayment record." : spec.application.status === "DOCUMENTS_REQUIRED" ? "Awaiting renewed FSSAI certificate and renewed consent grant." : null
      }).returning();
      const vaultFile = await savePrivateObject({
        folder: "loan-documents",
        fileName: spec.application.docName,
        contentBuffer: Buffer.from(
          `SAMRIDDHI VERIFIED DOCUMENT
Business: ${spec.businessName}
Location: ${spec.location}
Document: ${spec.application.docType}
Application: ${spec.application.code}
`,
          "utf8"
        )
      });
      await db.insert(loanDocuments).values({
        applicationId: appRow.id,
        uploadedByUserId: u.id,
        documentType: spec.application.docType,
        fileName: spec.application.docName,
        mimeType: "text/plain",
        sizeBytes: vaultFile.sizeBytes,
        privateObjectKey: vaultFile.privateObjectKey,
        reviewStatus: spec.application.docStatus
      });
      await db.insert(loanStateHistory).values({
        applicationId: appRow.id,
        fromStatus: "DRAFT",
        toStatus: spec.application.status,
        actorUserId: lenderUser.id,
        actorRole: "LENDER_OFFICER",
        note: `Application ${spec.application.code} currently in ${spec.application.status}.`
      });
    }
    const [consentRow] = await db.insert(consents).values({
      vendorId: v.id,
      businessId: biz.id,
      institutionId: inst.id,
      purpose: "LOAN_UNDERWRITING",
      allowedScopes: [
        "AGGREGATED_REVENUE",
        "OPERATING_EXPENSES",
        "REPAYMENT_HISTORY",
        "READINESS_STATUS"
      ],
      includeHouseholdWithdrawals: false,
      periodDays: 90,
      expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1e3),
      revokedAt: spec.consentRevoked ? new Date(Date.now() - 2 * 864e5) : null
    }).returning();
    await db.insert(consentAccessEvents).values({
      consentId: consentRow.id,
      vendorId: v.id,
      businessId: biz.id,
      institutionId: inst.id,
      actorUserId: lenderUser.id,
      actorName: lenderUser.fullName,
      purpose: "LOAN_UNDERWRITING",
      requestedFields: [
        "AGGREGATED_REVENUE",
        "OPERATING_EXPENSES",
        "REPAYMENT_HISTORY",
        "READINESS_STATUS",
        "HOUSEHOLD_DRAWS"
      ],
      returnedFields: spec.consentRevoked ? [] : ["AGGREGATED_REVENUE", "OPERATING_EXPENSES", "REPAYMENT_HISTORY", "READINESS_STATUS"],
      blockedFields: spec.consentRevoked ? [
        "AGGREGATED_REVENUE",
        "OPERATING_EXPENSES",
        "REPAYMENT_HISTORY",
        "READINESS_STATUS",
        "HOUSEHOLD_DRAWS"
      ] : ["HOUSEHOLD_DRAWS"],
      outcome: spec.consentRevoked ? "DENY" : "ALLOW",
      denyReason: spec.consentRevoked ? "CONSENT_REVOKED_OR_NOT_GRANTED" : null
    });
    await recomputeBusinessIntelligence(biz.id, { emitAlerts: false });
  }
}
var DEMO_ENTITY_IDS, DEMO_UUID_PREFIX, DEMO_MOBILES, DEFAULT_CATEGORIES, activeDemoSeedPromise;
var init_seedService = __esm({
  "src/server/services/seedService.ts"() {
    init_db();
    init_schema();
    init_financialEngine();
    init_privateVault();
    init_outboxWorker();
    DEMO_ENTITY_IDS = {
      VENDOR_USER: "11111111-1111-4111-8111-111111111101",
      LENDER_USER: "11111111-1111-4111-8111-111111111102",
      ADMIN_USER: "11111111-1111-4111-8111-111111111103",
      INSTITUTION: "22222222-2222-4222-8222-222222222201",
      VENDOR: "33333333-3333-4333-8333-333333333301",
      BIZ_MAIN: "44444444-4444-4444-8444-444444444401",
      BIZ_SECOND: "44444444-4444-4444-8444-444444444402"
    };
    DEMO_UUID_PREFIX = "dddddddd-dddd-4ddd-8ddd-";
    DEMO_MOBILES = {
      VENDOR: "+91 98201 44510",
      LENDER: "+91 98201 77820",
      ADMIN: "+91 98201 99900"
    };
    DEFAULT_CATEGORIES = [
      { name: "Daily Sales", type: "INCOME", isEssential: true },
      { name: "Bulk Order", type: "INCOME", isEssential: true },
      { name: "Custom Stitching", type: "INCOME", isEssential: true },
      { name: "Credit Receivable Collection", type: "INCOME", isEssential: true },
      { name: "Stock/Raw Materials", type: "BUSINESS_EXPENSE", isEssential: true },
      { name: "Shop Rent", type: "BUSINESS_EXPENSE", isEssential: true },
      { name: "Electricity & Utilities", type: "BUSINESS_EXPENSE", isEssential: true },
      { name: "Transport & Delivery", type: "BUSINESS_EXPENSE", isEssential: true },
      { name: "Equipment Maintenance", type: "BUSINESS_EXPENSE", isEssential: true },
      { name: "Recurring Wages", type: "COMMITMENT", isEssential: true },
      { name: "Supplier Payable", type: "COMMITMENT", isEssential: true },
      { name: "Household Groceries", type: "HOUSEHOLD_DRAW", isEssential: false },
      { name: "School Fees", type: "HOUSEHOLD_DRAW", isEssential: false },
      { name: "Medical & Health", type: "HOUSEHOLD_DRAW", isEssential: false },
      { name: "Loan Disbursal Reserve", type: "LOAN_DISBURSAL", isEssential: false },
      { name: "Loan Installment", type: "LOAN_REPAYMENT", isEssential: true }
    ];
    activeDemoSeedPromise = null;
  }
});

// src/server/services/ephemeralBridge.ts
import crypto5 from "node:crypto";
import { eq as eq5, inArray as inArray2 } from "drizzle-orm";
async function signPayload(payloadB64) {
  const secret = await getSigningSecret("session");
  return crypto5.createHmac("sha256", secret).update(`ephemeral:${payloadB64}`).digest("base64url");
}
async function readSnapshotsFromCookie(req) {
  if (!getDatabaseDiagnostics().isEphemeralFallback) {
    return [];
  }
  const rawCookie = parseCookieHeader(req.headers.cookie)[EPHEMERAL_ACCOUNT_COOKIE];
  if (!rawCookie) return [];
  const parts = rawCookie.split(".");
  if (parts.length !== 3 || parts[0] !== "ephem") return [];
  const [, payloadB64, sig] = parts;
  const expectedSig = await signPayload(payloadB64);
  try {
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto5.timingSafeEqual(sigBuf, expBuf)) {
      return [];
    }
    const decoded = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!Array.isArray(decoded.accounts)) return [];
    return decoded.accounts.filter(
      (acct) => acct && typeof acct.id === "string" && (acct.role === "VENDOR" || acct.role === "LENDER_OFFICER" || acct.role === "LENDER_ADMIN")
    );
  } catch {
    return [];
  }
}
async function syncEphemeralAccountCookie(req, res, userId) {
  if (!getDatabaseDiagnostics().isEphemeralFallback) {
    return;
  }
  const [userRow] = await db.select().from(users).where(eq5(users.id, userId)).limit(1);
  if (!userRow || userRow.isDemo || userRow.role === "PLATFORM_ADMIN") {
    return;
  }
  const role = userRow.role === "LENDER_OFFICER" || userRow.role === "LENDER_ADMIN" ? userRow.role : "VENDOR";
  const [vendorRow] = await db.select().from(vendors).where(eq5(vendors.userId, userId)).limit(1);
  const memberships = await db.select({ businessId: businessMemberships.businessId }).from(businessMemberships).where(eq5(businessMemberships.userId, userId));
  const businessRows = memberships.length > 0 ? await db.select().from(businesses).where(inArray2(businesses.id, memberships.map((m) => m.businessId))) : [];
  const snapshot = {
    id: userRow.id,
    username: userRow.username ?? null,
    email: userRow.email ?? null,
    mobile: userRow.mobile,
    fullName: userRow.fullName,
    passwordHash: userRow.passwordHash ?? null,
    role,
    language: userRow.language || "en",
    vendor: vendorRow ? {
      id: vendorRow.id,
      onboardingStatus: vendorRow.onboardingStatus,
      householdTrackingOptIn: vendorRow.householdTrackingOptIn,
      badgeCode: vendorRow.badgeCode ?? null
    } : null,
    businesses: businessRows.map((b) => ({
      id: b.id,
      vendorId: b.vendorId,
      businessName: b.businessName,
      businessType: b.businessType,
      location: b.location,
      operatingDaysPerWeek: b.operatingDaysPerWeek,
      operatingDays: b.operatingDays || ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      operatingYears: b.operatingYears,
      openingCashPaise: b.openingCashPaise,
      openingBankPaise: b.openingBankPaise,
      openingDate: b.openingDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
      cashReservedPaise: b.cashReservedPaise
    })),
    updatedAt: Date.now()
  };
  const existing = await readSnapshotsFromCookie(req);
  const nextList = [snapshot, ...existing.filter((a) => a.id !== snapshot.id)].slice(
    0,
    MAX_EPHEMERAL_ACCOUNTS
  );
  const payloadB64 = Buffer.from(JSON.stringify({ accounts: nextList })).toString("base64url");
  const sig = await signPayload(payloadB64);
  const token = `ephem.${payloadB64}.${sig}`;
  const cookieParts = [
    `${EPHEMERAL_ACCOUNT_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${60 * 60 * 24 * 7}`,
    ...shouldUseSecureCookie(req) ? ["Secure"] : []
  ];
  appendSetCookie(res, cookieParts.join("; "));
}
async function rehydrateEphemeralAccountFromCookie(req, criteria) {
  if (!getDatabaseDiagnostics().isEphemeralFallback) {
    return null;
  }
  const snapshots = await readSnapshotsFromCookie(req);
  if (snapshots.length === 0) return null;
  const normIdentifier = criteria.identifier ? normalizeEmail(criteria.identifier) : null;
  const normUsername = criteria.identifier ? normalizeUsername(criteria.identifier) : null;
  const mobileSet = new Set(
    (criteria.mobileCandidates || []).map((m) => normalizeMobileNumber(m))
  );
  const matched = snapshots.find((snap) => {
    if (criteria.userId && snap.id === criteria.userId) return true;
    if (normIdentifier && snap.email && normalizeEmail(snap.email) === normIdentifier) return true;
    if (normUsername && snap.username && normalizeUsername(snap.username) === normUsername) {
      return true;
    }
    if (mobileSet.size > 0 && snap.mobile) {
      const candidates = buildMobileLookupCandidates(snap.mobile);
      if (candidates.some((c) => mobileSet.has(normalizeMobileNumber(c)))) return true;
    }
    return false;
  });
  if (!matched) return null;
  await ensureDefaultExpenseCategoriesSeeded();
  await db.insert(users).values({
    id: matched.id,
    username: matched.username,
    email: matched.email,
    passwordHash: matched.passwordHash,
    mobile: matched.mobile || "",
    fullName: matched.fullName,
    role: matched.role,
    status: "ACTIVE",
    language: matched.language || "en",
    isDemo: false
  }).onConflictDoNothing();
  if (matched.vendor) {
    await db.insert(vendors).values({
      id: matched.vendor.id,
      userId: matched.id,
      onboardingStatus: matched.vendor.onboardingStatus || "PENDING",
      householdTrackingOptIn: Boolean(matched.vendor.householdTrackingOptIn),
      badgeCode: matched.vendor.badgeCode || "VND",
      isDemo: false
    }).onConflictDoNothing();
  }
  for (const biz of matched.businesses || []) {
    await db.insert(businesses).values({
      id: biz.id,
      vendorId: biz.vendorId,
      businessName: biz.businessName,
      businessType: biz.businessType,
      location: biz.location,
      operatingDaysPerWeek: biz.operatingDaysPerWeek,
      operatingDays: biz.operatingDays,
      operatingYears: biz.operatingYears,
      openingCashPaise: biz.openingCashPaise,
      openingBankPaise: biz.openingBankPaise,
      openingDate: biz.openingDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
      cashReservedPaise: biz.cashReservedPaise,
      isDemo: false
    }).onConflictDoNothing();
    await db.insert(businessMemberships).values({
      businessId: biz.id,
      userId: matched.id,
      memberRole: "OWNER"
    }).onConflictDoNothing();
  }
  const [row] = await db.select().from(users).where(eq5(users.id, matched.id)).limit(1);
  return row ?? null;
}
var EPHEMERAL_ACCOUNT_COOKIE, MAX_EPHEMERAL_ACCOUNTS;
var init_ephemeralBridge = __esm({
  "src/server/services/ephemeralBridge.ts"() {
    init_db();
    init_schema();
    init_passwordAuth();
    init_runtimeSecrets();
    init_seedService();
    EPHEMERAL_ACCOUNT_COOKIE = "samriddhi_ephemeral_acct";
    MAX_EPHEMERAL_ACCOUNTS = 3;
  }
});

// src/server/services/sessionAuth.ts
import crypto6 from "node:crypto";
import { eq as eq6, and as and2 } from "drizzle-orm";
function extractRequestToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice("Bearer ".length).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  return null;
}
function setSessionCookie(req, res, token) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${60 * 60 * 12}`
  ];
  if (shouldUseSecureCookie(req)) {
    parts.push("Secure");
  }
  appendSetCookie(res, parts.join("; "));
}
function clearSessionCookie(req, res) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0"
  ];
  if (shouldUseSecureCookie(req)) {
    parts.push("Secure");
  }
  appendSetCookie(res, parts.join("; "));
}
async function issueSessionToken(userId, role) {
  const signingKey = await getSigningSecret("session");
  const exp = Math.floor(Date.now() / 1e3) + 60 * 60 * 12;
  const payloadB64 = Buffer.from(JSON.stringify({ sub: userId, role, exp })).toString("base64url");
  const sig = crypto6.createHmac("sha256", signingKey).update(payloadB64).digest("base64url");
  return `samriddhi.${payloadB64}.${sig}`;
}
async function verifySessionToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "samriddhi") return null;
  const [, payloadB64, sig] = parts;
  const signingKey = await getSigningSecret("session");
  const expectedSig = crypto6.createHmac("sha256", signingKey).update(payloadB64).digest("base64url");
  try {
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto6.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!decoded.sub || decoded.exp < Math.floor(Date.now() / 1e3)) {
      return null;
    }
    return { sub: decoded.sub, role: decoded.role };
  } catch {
    return null;
  }
}
async function hashOtpCode(mobile, code) {
  const signingKey = await getSigningSecret("session");
  return crypto6.createHmac("sha256", signingKey).update(`${mobile}:${code}`).digest("hex");
}
async function resolveUserWithEphemeralFallback(req, lookup) {
  const rows = lookup.userId ? await db.select().from(users).where(eq6(users.id, lookup.userId)).limit(1) : lookup.firebaseUid ? await db.select().from(users).where(eq6(users.firebaseUid, lookup.firebaseUid)).limit(1) : [];
  if (rows.length > 0) {
    return rows[0];
  }
  if (!getDatabaseDiagnostics().isEphemeralFallback) {
    return null;
  }
  if (lookup.userId === DEMO_ENTITY_IDS.VENDOR_USER || lookup.userId === DEMO_ENTITY_IDS.LENDER_USER) {
    await ensureDemoDataSeeded();
    const seededRows = await db.select().from(users).where(eq6(users.id, lookup.userId)).limit(1);
    return seededRows[0] ?? null;
  }
  if (lookup.userId) {
    return await rehydrateEphemeralAccountFromCookie(req, { userId: lookup.userId });
  }
  return null;
}
async function assertBusinessAccess(userId, businessId) {
  const cacheKey = `biz-access:${userId}:${businessId}`;
  const cached = serverResponseCache.get(cacheKey);
  if (cached !== void 0) return cached;
  const membership = await db.select({ id: businessMemberships.id }).from(businessMemberships).where(and2(eq6(businessMemberships.businessId, businessId), eq6(businessMemberships.userId, userId))).limit(1);
  const allowed = membership.length > 0;
  if (allowed) {
    serverResponseCache.set(cacheKey, true, 6e4, [`user:${userId}`, `biz:${businessId}`]);
  }
  return allowed;
}
async function resolveInstitutionForUser(userId) {
  const cacheKey = `inst-member:${userId}`;
  const cached = serverResponseCache.get(cacheKey);
  if (cached !== void 0) return cached;
  const rows = await db.select({ institutionId: institutionMembers.institutionId }).from(institutionMembers).where(eq6(institutionMembers.userId, userId)).limit(1);
  const instId = rows[0]?.institutionId ?? null;
  serverResponseCache.set(cacheKey, instId, 6e4, [`user:${userId}`]);
  return instId;
}
var SESSION_COOKIE_NAME, requireAuth, requireRole;
var init_sessionAuth = __esm({
  "src/server/services/sessionAuth.ts"() {
    init_db();
    init_schema();
    init_firebase_admin();
    init_responseCache();
    init_runtimeSecrets();
    init_passwordAuth();
    init_seedService();
    init_ephemeralBridge();
    SESSION_COOKIE_NAME = "samriddhi_session";
    requireAuth = async (req, res, next) => {
      try {
        const token = extractRequestToken(req);
        if (!token) {
          return res.status(401).json({ error: "Unauthorized: Missing Bearer token or session cookie." });
        }
        let userId = null;
        let firebaseUid = null;
        if (token.startsWith("samriddhi.")) {
          const verified = await verifySessionToken(token);
          if (!verified) {
            return res.status(401).json({ error: "Unauthorized: Invalid or expired session token." });
          }
          userId = verified.sub;
        } else {
          const decoded = await verifyFirebaseIdToken(token);
          firebaseUid = decoded.uid;
        }
        const cacheKey = userId ? `auth:uid:${userId}` : `auth:fb:${firebaseUid}`;
        let authUser = serverResponseCache.get(cacheKey);
        if (!authUser) {
          const row = await resolveUserWithEphemeralFallback(req, { userId, firebaseUid });
          if (!row) {
            return res.status(401).json({ error: "Unauthorized: User account not registered." });
          }
          authUser = {
            id: row.id,
            firebaseUid: row.firebaseUid,
            email: row.email,
            mobile: row.mobile,
            fullName: row.fullName,
            role: row.role,
            status: row.status,
            language: row.language,
            accessibilityPrefs: row.accessibilityPrefs || {
              highContrast: false,
              largeText: false,
              simplifiedMode: false
            },
            isDemo: row.isDemo
          };
          serverResponseCache.set(cacheKey, authUser, 3e4, [`user:${row.id}`]);
        }
        if (authUser.status === "SUSPENDED") {
          return res.status(403).json({ error: "Forbidden: Account is suspended." });
        }
        req.authUser = authUser;
        return next();
      } catch (err) {
        console.error("Auth verification failed:", err);
        return res.status(401).json({ error: "Unauthorized: Token verification failed." });
      }
    };
    requireRole = (...allowedRoles) => {
      return (req, res, next) => {
        if (!req.authUser) {
          return res.status(401).json({ error: "Unauthorized" });
        }
        if (!allowedRoles.includes(req.authUser.role)) {
          return res.status(403).json({
            error: `Forbidden: Role ${req.authUser.role} is not permitted for this endpoint.`
          });
        }
        return next();
      };
    };
  }
});

// src/server/services/adminAccess.ts
import crypto7 from "node:crypto";
import { and as and3, eq as eq7 } from "drizzle-orm";
function normalizeAdminEmail(email) {
  return String(email || "").trim().toLowerCase();
}
function getEnvAuthorizedAdminEmails() {
  const raw = process.env.ADMIN_ALLOWED_EMAILS || "";
  return raw.split(",").map((entry) => entry.trim().toLowerCase()).filter((entry) => entry.includes("@"));
}
async function isAuthorizedAdminEmail(email) {
  const normalized = normalizeAdminEmail(email);
  if (!normalized || !normalized.includes("@")) {
    return false;
  }
  if (getEnvAuthorizedAdminEmails().includes(normalized)) {
    return true;
  }
  await ensureDatabaseReady();
  const rows = await db.select({ id: authorizedAdmins.id }).from(authorizedAdmins).where(and3(eq7(authorizedAdmins.email, normalized), eq7(authorizedAdmins.isActive, true))).limit(1);
  return rows.length > 0;
}
async function hasAnyAuthorizedAdminAllowlist() {
  if (getEnvAuthorizedAdminEmails().length > 0) {
    return true;
  }
  await ensureDatabaseReady();
  const rows = await db.select({ id: authorizedAdmins.id }).from(authorizedAdmins).where(eq7(authorizedAdmins.isActive, true)).limit(1);
  return rows.length > 0;
}
function isAdminAccessKeyConfigured() {
  return Boolean(process.env.ADMIN_ACCESS_KEY && process.env.ADMIN_ACCESS_KEY.trim().length >= 8);
}
function verifyAdminAccessKey(providedKey) {
  const configured = process.env.ADMIN_ACCESS_KEY;
  if (!configured || configured.trim().length < 8) {
    return false;
  }
  const providedBuf = Buffer.from(providedKey.trim(), "utf8");
  const configuredBuf = Buffer.from(configured.trim(), "utf8");
  if (providedBuf.length !== configuredBuf.length) {
    return false;
  }
  return crypto7.timingSafeEqual(providedBuf, configuredBuf);
}
var init_adminAccess = __esm({
  "src/server/services/adminAccess.ts"() {
    init_db();
    init_schema();
  }
});

// src/server/routes/authAndBusiness.ts
import express from "express";
import { z } from "zod";
import { eq as eq8, desc as desc2, and as and4, inArray as inArray3, or } from "drizzle-orm";
import crypto8 from "crypto";
async function issueAuthenticatedSessionResponse(req, res, userId, role, statusCode = 200) {
  const token = await issueSessionToken(userId, role);
  setSessionCookie(req, res, token);
  await syncEphemeralAccountCookie(req, res, userId);
  const session = await buildSessionPayload(userId);
  return res.status(statusCode).json({ token, ...session });
}
async function buildSessionPayload(userId) {
  const [user] = await db.select().from(users).where(eq8(users.id, userId)).limit(1);
  if (!user) return null;
  const [vendor] = await db.select().from(vendors).where(eq8(vendors.userId, userId)).limit(1);
  const memberships = await db.select().from(businessMemberships).where(eq8(businessMemberships.userId, userId));
  const businessIds = memberships.map((m) => m.businessId);
  const userBusinesses = businessIds.length > 0 ? await db.select().from(businesses).where(inArray3(businesses.id, businessIds)).orderBy(businesses.createdAt) : [];
  const [instMember] = await db.select().from(institutionMembers).where(eq8(institutionMembers.userId, userId)).limit(1);
  let institution = null;
  if (instMember) {
    const [instRow] = await db.select().from(institutions).where(eq8(institutions.id, instMember.institutionId)).limit(1);
    institution = instRow || null;
  }
  return {
    user: {
      id: user.id,
      username: user.username || null,
      email: user.email,
      mobile: user.mobile,
      fullName: user.fullName,
      role: user.role,
      status: user.status,
      language: user.language,
      accessibilityPrefs: user.accessibilityPrefs || {
        highContrast: false,
        largeText: false,
        simplifiedMode: false
      },
      isDemo: user.isDemo
    },
    vendor: vendor || null,
    businesses: userBusinesses,
    institutionMember: instMember || null,
    institution
  };
}
var Router, authAndBusinessRouter, registerSchema, verifyOtpSchema, credentialSignupSchema, credentialLoginSchema, firebaseSessionSchema, adminLoginSchema, demoSessionSchema, profilePatchSchema, createBusinessSchema, patchBusinessSchema, createLenderInstitutionSchema, createSupportTicketSchema, openingCashSchema, reserveSchema;
var init_authAndBusiness = __esm({
  "src/server/routes/authAndBusiness.ts"() {
    init_db();
    init_schema();
    init_firebase_admin();
    init_sessionAuth();
    init_adminAccess();
    init_passwordAuth();
    init_responseCache();
    init_ephemeralBridge();
    init_seedService();
    init_financialEngine();
    init_outboxWorker();
    ({ Router } = express);
    authAndBusinessRouter = Router();
    registerSchema = z.object({
      mobile: z.string().trim().min(8).max(20)
    });
    authAndBusinessRouter.post("/auth/register", async (req, res) => {
      try {
        const parsed = registerSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Valid mobile number is required." });
        }
        const digitsOnly = parsed.data.mobile.replace(/\D/g, "");
        if (digitsOnly.length < 10) {
          return res.status(400).json({ error: "Please enter a valid 10-digit mobile number." });
        }
        const canonicalMobile = normalizeMobileNumber(parsed.data.mobile);
        const lookupList = buildMobileLookupCandidates(parsed.data.mobile);
        const otpCode = String(crypto8.randomInt(1e5, 999999));
        const codeHash = await hashOtpCode(canonicalMobile, otpCode);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1e3);
        await db.insert(otpVerifications).values({
          mobile: canonicalMobile,
          codeHash,
          demoCodePreview: otpCode,
          expiresAt
        });
        const existing = await db.select().from(users).where(inArray3(users.mobile, lookupList)).limit(1);
        if (existing.length === 0) {
          await db.insert(users).values({
            mobile: canonicalMobile,
            fullName: "New Vendor",
            role: "VENDOR",
            status: "PENDING_VERIFICATION",
            language: "en"
          });
        }
        const otpChallengeToken = await issueOtpChallengeToken(canonicalMobile, codeHash);
        setOtpChallengeCookie(req, res, otpChallengeToken);
        return res.status(201).json({
          status: "OTP_SENT",
          mobile: canonicalMobile,
          // MVP simulated OTP provider adapter returns preview code so user can verify seamlessly
          simulatedOtpCode: otpCode,
          otpChallengeToken,
          expiresInSeconds: 600
        });
      } catch (err) {
        console.error("auth/register error:", err);
        return res.status(500).json({ error: "Could not start mobile registration." });
      }
    });
    verifyOtpSchema = z.object({
      mobile: z.string().trim().min(8).max(20),
      code: z.string().trim().length(6),
      otpChallengeToken: z.string().optional()
    });
    authAndBusinessRouter.post("/auth/verify-otp", async (req, res) => {
      try {
        const parsed = verifyOtpSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Mobile number and 6-digit OTP code are required." });
        }
        const { mobile, code, otpChallengeToken } = parsed.data;
        const canonicalMobile = normalizeMobileNumber(mobile);
        const lookupList = buildMobileLookupCandidates(mobile);
        const expectedHash = await hashOtpCode(canonicalMobile, code);
        const otpRows = await db.select().from(otpVerifications).where(inArray3(otpVerifications.mobile, lookupList)).orderBy(desc2(otpVerifications.createdAt)).limit(1);
        const latestOtp = otpRows[0];
        let verifiedViaDb = false;
        if (latestOtp && latestOtp.expiresAt.getTime() >= Date.now()) {
          const legacyHash = latestOtp.mobile !== canonicalMobile ? await hashOtpCode(latestOtp.mobile, code) : null;
          if (latestOtp.codeHash === expectedHash || legacyHash && latestOtp.codeHash === legacyHash) {
            verifiedViaDb = true;
          } else {
            return res.status(401).json({ error: "Invalid verification code." });
          }
        } else {
          const challengeToken = extractOtpChallengeToken(req, otpChallengeToken);
          const challengeOk = challengeToken && await verifyOtpChallengeToken(challengeToken, canonicalMobile, expectedHash);
          if (!challengeOk) {
            return res.status(latestOtp ? 400 : 401).json({
              error: latestOtp ? "OTP expired. Please request a new code." : "Invalid or expired OTP session. Please request a new code."
            });
          }
        }
        if (verifiedViaDb && latestOtp) {
          await db.update(otpVerifications).set({ verifiedAt: /* @__PURE__ */ new Date() }).where(eq8(otpVerifications.id, latestOtp.id));
        }
        let [user] = await db.select().from(users).where(inArray3(users.mobile, lookupList)).limit(1);
        if (!user) {
          user = await rehydrateEphemeralAccountFromCookie(req, { mobileCandidates: lookupList }) ?? void 0;
        }
        if (!user) {
          [user] = await db.insert(users).values({
            mobile: canonicalMobile,
            fullName: "New Vendor",
            role: "VENDOR",
            status: "ACTIVE",
            language: "en"
          }).returning();
        } else if (user.status === "PENDING_VERIFICATION") {
          [user] = await db.update(users).set({ status: "ACTIVE", mobile: canonicalMobile, updatedAt: /* @__PURE__ */ new Date() }).where(eq8(users.id, user.id)).returning();
        }
        return await issueAuthenticatedSessionResponse(req, res, user.id, user.role, 200);
      } catch (err) {
        console.error("auth/verify-otp error:", err);
        return res.status(500).json({ error: "Failed to verify OTP." });
      }
    });
    credentialSignupSchema = z.object({
      fullName: z.string().trim().min(2, "Full name is required (min 2 chars).").max(120),
      username: z.string().trim().transform((v) => v.toLowerCase()).refine(
        (v) => USERNAME_REGEX.test(v),
        'Username must be 3\u201332 characters using lowercase letters, numbers, "_", ".", or "-".'
      ),
      email: z.string().trim().email("Valid email address is required."),
      password: z.string().min(8, "Password must be at least 8 characters.").max(128).refine(
        (p) => /[A-Za-z]/.test(p) && /\d/.test(p),
        "Password must include at least one letter and one number."
      ),
      mobile: z.string().trim().max(20).optional().or(z.literal("")),
      role: z.enum(["VENDOR", "LENDER_OFFICER"]).default("VENDOR")
    });
    authAndBusinessRouter.post("/auth/signup", async (req, res) => {
      try {
        const parsed = credentialSignupSchema.safeParse(req.body);
        if (!parsed.success) {
          const firstMsg = parsed.error.issues[0]?.message || "Invalid signup fields.";
          return res.status(400).json({ error: firstMsg });
        }
        const username = normalizeUsername(parsed.data.username);
        const email = normalizeEmail(parsed.data.email);
        const fullName = parsed.data.fullName.trim();
        const mobileRaw = (parsed.data.mobile || "").trim();
        const mobile = mobileRaw.length >= 8 ? normalizeMobileNumber(mobileRaw) : "";
        const existing = await db.select({ id: users.id, username: users.username, email: users.email }).from(users).where(or(eq8(users.username, username), eq8(users.email, email)));
        if (existing.some((u) => (u.username || "").toLowerCase() === username)) {
          return res.status(409).json({ error: `Username "${username}" is already taken.` });
        }
        if (existing.some((u) => (u.email || "").toLowerCase() === email)) {
          return res.status(409).json({ error: "An account with this email already exists." });
        }
        const passwordHash = await hashPassword(parsed.data.password);
        const [createdUser] = await db.insert(users).values({
          username,
          email,
          passwordHash,
          mobile,
          fullName,
          role: parsed.data.role,
          status: "ACTIVE",
          language: "en",
          isDemo: false
        }).returning();
        await db.insert(auditLogs).values({
          actorUserId: createdUser.id,
          actorName: createdUser.fullName,
          actorRole: createdUser.role,
          action: "USER_CREDENTIAL_SIGNUP",
          entityType: "USER",
          entityId: createdUser.id,
          metadata: { username, email, role: createdUser.role }
        });
        return await issueAuthenticatedSessionResponse(req, res, createdUser.id, createdUser.role, 201);
      } catch (err) {
        console.error("auth/signup error:", err);
        return res.status(500).json({ error: "Failed to create account." });
      }
    });
    credentialLoginSchema = z.object({
      identifier: z.string().trim().min(2, "Email or username is required.").max(120),
      password: z.string().min(1, "Password is required.").max(128)
    });
    authAndBusinessRouter.post("/auth/login", async (req, res) => {
      try {
        const parsed = credentialLoginSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Email or username and password are required." });
        }
        const identifier = parsed.data.identifier.trim().toLowerCase();
        let matches = await db.select().from(users).where(or(eq8(users.email, identifier), eq8(users.username, identifier))).limit(2);
        if (matches.length === 0) {
          const hydrated = await rehydrateEphemeralAccountFromCookie(req, { identifier });
          if (hydrated) {
            matches = [hydrated];
          }
        }
        const user = matches.find((u) => Boolean(u.passwordHash)) || matches[0];
        if (!user) {
          return res.status(401).json({ error: "Invalid username/email or password." });
        }
        if (user.status === "SUSPENDED") {
          return res.status(403).json({ error: "This account is suspended. Contact platform support." });
        }
        if (!user.passwordHash) {
          return res.status(401).json({
            error: "This account has no password set yet. Sign in using Google Sign-In or Mobile OTP instead."
          });
        }
        const passwordOk = await verifyPassword(parsed.data.password, user.passwordHash);
        if (!passwordOk) {
          return res.status(401).json({ error: "Invalid username/email or password." });
        }
        if (user.role === "PLATFORM_ADMIN") {
          return res.status(403).json({
            error: "Administrator accounts must sign in through the Authorized Admin Portal (/admin/login)."
          });
        }
        await db.insert(auditLogs).values({
          actorUserId: user.id,
          actorName: user.fullName,
          actorRole: user.role,
          action: "USER_CREDENTIAL_LOGIN",
          entityType: "USER",
          entityId: user.id
        });
        return await issueAuthenticatedSessionResponse(req, res, user.id, user.role, 200);
      } catch (err) {
        console.error("auth/login error:", err);
        return res.status(500).json({ error: "Login failed." });
      }
    });
    firebaseSessionSchema = z.object({
      idToken: z.string().min(20),
      preferredRole: z.enum(["VENDOR", "LENDER_OFFICER", "PLATFORM_ADMIN"]).optional()
    });
    authAndBusinessRouter.post("/auth/firebase-session", async (req, res) => {
      try {
        const parsed = firebaseSessionSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Valid Firebase ID token is required." });
        }
        const decoded = await verifyFirebaseIdToken(parsed.data.idToken);
        const uid = decoded.uid;
        const rawEmail = decoded.email || "";
        const email = rawEmail ? normalizeAdminEmail(rawEmail) : `${uid}@samriddhi.local`;
        const fullName = decoded.name || email.split("@")[0] || "Samriddhi User";
        const requestedRole = parsed.data.preferredRole || "VENDOR";
        if (requestedRole === "PLATFORM_ADMIN") {
          const emailVerified = Boolean(decoded.email_verified);
          const isAllowed = emailVerified && await isAuthorizedAdminEmail(rawEmail);
          if (!isAllowed) {
            await db.insert(auditLogs).values({
              actorUserId: null,
              actorName: fullName,
              actorRole: "ANONYMOUS",
              action: "ADMIN_LOGIN_DENIED",
              entityType: "SECURITY",
              entityId: rawEmail || uid,
              isPrivilegedAccess: true,
              privilegedReason: "Unauthorized Google Admin sign-in attempt",
              metadata: { email: rawEmail || null, emailVerified, uid }
            });
            return res.status(403).json({
              error: "Access denied: Your Google account is not on the authorized Platform Admin allowlist."
            });
          }
        }
        const existing = await db.select().from(users).where(eq8(users.firebaseUid, uid)).limit(1);
        let user = existing[0];
        if (!user) {
          const [inserted] = await db.insert(users).values({
            firebaseUid: uid,
            email,
            mobile: "",
            fullName,
            role: requestedRole,
            status: "ACTIVE",
            language: "en",
            isDemo: false
          }).onConflictDoUpdate({
            target: users.firebaseUid,
            set: { email, updatedAt: /* @__PURE__ */ new Date() }
          }).returning();
          user = inserted;
          if (requestedRole === "PLATFORM_ADMIN") {
            await db.insert(auditLogs).values({
              actorUserId: user.id,
              actorName: user.fullName,
              actorRole: "PLATFORM_ADMIN",
              action: "ADMIN_LOGIN_GRANTED",
              entityType: "SECURITY",
              entityId: email,
              isPrivilegedAccess: true,
              privilegedReason: "Authorized Google Admin sign-in"
            });
          }
        } else if (parsed.data.preferredRole && parsed.data.preferredRole !== user.role) {
          if (parsed.data.preferredRole === "PLATFORM_ADMIN") {
            const [updated] = await db.update(users).set({ role: "PLATFORM_ADMIN", email, updatedAt: /* @__PURE__ */ new Date() }).where(eq8(users.id, user.id)).returning();
            user = updated;
          } else {
            const [updated] = await db.update(users).set({ role: parsed.data.preferredRole, updatedAt: /* @__PURE__ */ new Date() }).where(eq8(users.id, user.id)).returning();
            user = updated;
          }
          serverResponseCache.invalidateTag(`user:${user.id}`);
        } else if (user.role === "PLATFORM_ADMIN") {
          const stillAllowed = Boolean(decoded.email_verified) && await isAuthorizedAdminEmail(rawEmail || user.email);
          if (!stillAllowed) {
            return res.status(403).json({
              error: "Access denied: Platform Admin privileges for this email have been revoked or are not allowlisted."
            });
          }
        }
        return await issueAuthenticatedSessionResponse(req, res, user.id, user.role, 200);
      } catch (err) {
        console.error("auth/firebase-session error:", err);
        return res.status(401).json({ error: "Firebase authentication verification failed." });
      }
    });
    authAndBusinessRouter.get("/auth/admin-status", async (_req, res) => {
      try {
        const allowlistConfigured = await hasAnyAuthorizedAdminAllowlist();
        return res.json({
          keyAuthEnabled: isAdminAccessKeyConfigured(),
          allowlistConfigured
        });
      } catch {
        return res.json({ keyAuthEnabled: false, allowlistConfigured: false });
      }
    });
    adminLoginSchema = z.object({
      email: z.string().trim().email(),
      accessKey: z.string().min(6).max(200)
    });
    authAndBusinessRouter.post("/auth/admin-login", async (req, res) => {
      try {
        const parsed = adminLoginSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Valid administrator email and access key are required." });
        }
        const email = normalizeAdminEmail(parsed.data.email);
        const accessKey = parsed.data.accessKey;
        if (!isAdminAccessKeyConfigured()) {
          await db.insert(auditLogs).values({
            actorUserId: null,
            actorName: email,
            actorRole: "ANONYMOUS",
            action: "ADMIN_LOGIN_DENIED",
            entityType: "SECURITY",
            entityId: email,
            isPrivilegedAccess: true,
            privilegedReason: "Admin key login attempted while ADMIN_ACCESS_KEY is unset"
          });
          return res.status(403).json({
            error: "Server admin passkey login is not configured. Sign in with an allowlisted Google account or configure ADMIN_ACCESS_KEY and ADMIN_ALLOWED_EMAILS."
          });
        }
        if (!verifyAdminAccessKey(accessKey)) {
          await db.insert(auditLogs).values({
            actorUserId: null,
            actorName: email,
            actorRole: "ANONYMOUS",
            action: "ADMIN_LOGIN_DENIED",
            entityType: "SECURITY",
            entityId: email,
            isPrivilegedAccess: true,
            privilegedReason: "Invalid administrator access key provided"
          });
          return res.status(403).json({ error: "Invalid administrator access key." });
        }
        const hasAllowlist = await hasAnyAuthorizedAdminAllowlist();
        if (hasAllowlist && !await isAuthorizedAdminEmail(email)) {
          await db.insert(auditLogs).values({
            actorUserId: null,
            actorName: email,
            actorRole: "ANONYMOUS",
            action: "ADMIN_LOGIN_DENIED",
            entityType: "SECURITY",
            entityId: email,
            isPrivilegedAccess: true,
            privilegedReason: "Admin passkey valid but email missing from allowlist"
          });
          return res.status(403).json({
            error: "Access denied: Email is not listed in authorized administrators."
          });
        }
        if (!hasAllowlist) {
          await db.insert(authorizedAdmins).values({
            email,
            fullName: email.split("@")[0],
            note: "Bootstrapped via server ADMIN_ACCESS_KEY",
            isActive: true
          }).onConflictDoNothing();
        }
        let [adminUser] = await db.select().from(users).where(and4(eq8(users.email, email), eq8(users.isDemo, false))).limit(1);
        if (!adminUser) {
          [adminUser] = await db.insert(users).values({
            email,
            mobile: "",
            fullName: email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
            role: "PLATFORM_ADMIN",
            status: "ACTIVE",
            language: "en",
            isDemo: false
          }).returning();
        } else if (adminUser.role !== "PLATFORM_ADMIN") {
          [adminUser] = await db.update(users).set({ role: "PLATFORM_ADMIN", status: "ACTIVE", updatedAt: /* @__PURE__ */ new Date() }).where(eq8(users.id, adminUser.id)).returning();
          serverResponseCache.invalidateTag(`user:${adminUser.id}`);
        }
        await db.insert(auditLogs).values({
          actorUserId: adminUser.id,
          actorName: adminUser.fullName,
          actorRole: "PLATFORM_ADMIN",
          action: "ADMIN_LOGIN_GRANTED",
          entityType: "SECURITY",
          entityId: email,
          isPrivilegedAccess: true,
          privilegedReason: "Authenticated via verified administrator passkey"
        });
        const token = await issueSessionToken(adminUser.id, adminUser.role);
        setSessionCookie(req, res, token);
        const session = await buildSessionPayload(adminUser.id);
        return res.json({ token, ...session });
      } catch (err) {
        console.error("auth/admin-login error:", err);
        return res.status(500).json({ error: "Administrator verification failed." });
      }
    });
    demoSessionSchema = z.object({
      role: z.enum(["VENDOR", "LENDER_OFFICER"])
    });
    authAndBusinessRouter.post("/auth/demo-session", async (req, res) => {
      try {
        await ensureDemoDataSeeded();
        const parsed = demoSessionSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Demo mode supports only Vendor and Lender showcases." });
        }
        const mobileTarget = parsed.data.role === "VENDOR" ? DEMO_MOBILES.VENDOR : DEMO_MOBILES.LENDER;
        const [user] = await db.select().from(users).where(eq8(users.mobile, mobileTarget)).limit(1);
        if (!user) {
          return res.status(404).json({ error: "Demo user not initialized." });
        }
        const token = await issueSessionToken(user.id, user.role);
        setSessionCookie(req, res, token);
        const session = await buildSessionPayload(user.id);
        return res.json({ token, ...session });
      } catch (err) {
        console.error("auth/demo-session error:", err);
        return res.status(500).json({ error: "Could not initialize demo session." });
      }
    });
    authAndBusinessRouter.post("/auth/logout", (req, res) => {
      clearSessionCookie(req, res);
      return res.json({ ok: true });
    });
    authAndBusinessRouter.get("/auth/session", async (req, res) => {
      try {
        const token = extractRequestToken(req);
        if (!token) {
          return res.json({ authenticated: false, user: null });
        }
        let resolvedUserId = null;
        if (token.startsWith("samriddhi.")) {
          const verified = await verifySessionToken(token);
          if (verified?.sub) {
            const userRow = await resolveUserWithEphemeralFallback(req, { userId: verified.sub });
            resolvedUserId = userRow?.id || null;
          }
        } else {
          const decoded = await verifyFirebaseIdToken(token);
          const userRow = await resolveUserWithEphemeralFallback(req, { firebaseUid: decoded.uid });
          resolvedUserId = userRow?.id || null;
        }
        if (!resolvedUserId) {
          return res.json({ authenticated: false, user: null });
        }
        const session = await buildSessionPayload(resolvedUserId);
        if (!session || session.user.status === "SUSPENDED") {
          return res.json({ authenticated: false, user: null });
        }
        return res.json({ authenticated: true, ...session });
      } catch {
        return res.json({ authenticated: false, user: null });
      }
    });
    authAndBusinessRouter.get("/auth/me", requireAuth, async (req, res) => {
      try {
        const session = await buildSessionPayload(req.authUser.id);
        return res.json(session);
      } catch (err) {
        console.error("auth/me error:", err);
        return res.status(500).json({ error: "Failed to load profile." });
      }
    });
    profilePatchSchema = z.object({
      fullName: z.string().trim().min(2).max(120).optional(),
      email: z.string().trim().email().optional().or(z.literal("")),
      mobile: z.string().trim().min(8).max(20).optional().or(z.literal("")),
      language: z.enum(["en", "hi", "mr", "ta", "te"]).optional(),
      accessibilityPrefs: z.object({
        highContrast: z.boolean(),
        largeText: z.boolean(),
        simplifiedMode: z.boolean()
      }).optional(),
      householdTrackingOptIn: z.boolean().optional(),
      onboardingStatus: z.enum(["PENDING", "COMPLETED"]).optional()
    });
    authAndBusinessRouter.patch("/profile", requireAuth, async (req, res) => {
      try {
        const parsed = profilePatchSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Invalid profile fields." });
        }
        const uid = req.authUser.id;
        const data = parsed.data;
        await db.update(users).set({
          ...data.fullName ? { fullName: data.fullName } : {},
          ...data.email !== void 0 ? { email: data.email || null } : {},
          ...data.mobile !== void 0 ? { mobile: data.mobile } : {},
          ...data.language ? { language: data.language } : {},
          ...data.accessibilityPrefs ? { accessibilityPrefs: data.accessibilityPrefs } : {},
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq8(users.id, uid));
        if (data.householdTrackingOptIn !== void 0 || data.onboardingStatus !== void 0) {
          const [existingVendor] = await db.select().from(vendors).where(eq8(vendors.userId, uid)).limit(1);
          if (existingVendor) {
            await db.update(vendors).set({
              ...data.householdTrackingOptIn !== void 0 ? { householdTrackingOptIn: data.householdTrackingOptIn } : {},
              ...data.onboardingStatus ? { onboardingStatus: data.onboardingStatus } : {},
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq8(vendors.id, existingVendor.id));
          } else {
            await db.insert(vendors).values({
              userId: uid,
              householdTrackingOptIn: data.householdTrackingOptIn ?? false,
              onboardingStatus: data.onboardingStatus ?? "PENDING",
              badgeCode: "VND"
            });
          }
        }
        serverResponseCache.invalidateTag(`user:${uid}`);
        await syncEphemeralAccountCookie(req, res, uid);
        const session = await buildSessionPayload(uid);
        return res.json(session);
      } catch (err) {
        console.error("PATCH /profile error:", err);
        return res.status(500).json({ error: "Failed to update profile." });
      }
    });
    createBusinessSchema = z.object({
      businessName: z.string().trim().min(2).max(120),
      businessType: z.string().trim().min(2).max(80),
      location: z.string().trim().min(2).max(120).default("India"),
      operatingDays: z.array(z.string()).min(1).max(7).default(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]),
      operatingYears: z.number().int().min(0).max(60).default(1)
    });
    authAndBusinessRouter.post("/vendor", requireAuth, async (req, res) => {
      try {
        const uid = req.authUser.id;
        const [existing] = await db.select().from(vendors).where(eq8(vendors.userId, uid)).limit(1);
        if (existing) {
          return res.json({ vendor: existing });
        }
        const [created] = await db.insert(vendors).values({
          userId: uid,
          onboardingStatus: "PENDING",
          householdTrackingOptIn: false,
          badgeCode: `VND-${crypto8.randomInt(100, 999)}`
        }).returning();
        await syncEphemeralAccountCookie(req, res, uid);
        return res.status(201).json({ vendor: created });
      } catch (err) {
        console.error("POST /vendor error:", err);
        return res.status(500).json({ error: "Failed to create vendor profile." });
      }
    });
    authAndBusinessRouter.post("/businesses", requireAuth, async (req, res) => {
      try {
        const parsed = createBusinessSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Please provide valid business details." });
        }
        const uid = req.authUser.id;
        let [vendor] = await db.select().from(vendors).where(eq8(vendors.userId, uid)).limit(1);
        if (!vendor) {
          [vendor] = await db.insert(vendors).values({
            userId: uid,
            onboardingStatus: "PENDING",
            householdTrackingOptIn: false,
            badgeCode: `VND-${crypto8.randomInt(100, 999)}`
          }).returning();
        }
        const createdBiz = await db.transaction(async (tx) => {
          const [biz] = await tx.insert(businesses).values({
            vendorId: vendor.id,
            businessName: parsed.data.businessName,
            businessType: parsed.data.businessType,
            location: parsed.data.location,
            operatingDays: parsed.data.operatingDays,
            operatingDaysPerWeek: parsed.data.operatingDays.length,
            operatingYears: parsed.data.operatingYears,
            openingDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
          }).returning();
          await tx.insert(businessMemberships).values({
            businessId: biz.id,
            userId: uid,
            memberRole: "OWNER"
          });
          await tx.insert(auditLogs).values({
            actorUserId: uid,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "BUSINESS_CREATED",
            entityType: "BUSINESS",
            entityId: biz.id,
            metadata: { businessName: biz.businessName, businessType: biz.businessType }
          });
          return biz;
        });
        await recomputeBusinessIntelligence(createdBiz.id, { emitAlerts: false });
        await syncEphemeralAccountCookie(req, res, uid);
        const session = await buildSessionPayload(uid);
        return res.status(201).json({ business: createdBiz, ...session });
      } catch (err) {
        console.error("POST /businesses error:", err);
        return res.status(500).json({ error: "Failed to create business." });
      }
    });
    authAndBusinessRouter.get("/businesses", requireAuth, async (req, res) => {
      try {
        const memberships = await db.select().from(businessMemberships).where(eq8(businessMemberships.userId, req.authUser.id));
        if (memberships.length === 0) return res.json({ businesses: [] });
        const rows = await db.select().from(businesses).where(inArray3(businesses.id, memberships.map((m) => m.businessId))).orderBy(businesses.createdAt);
        return res.json({ businesses: rows });
      } catch (err) {
        console.error("GET /businesses error:", err);
        return res.status(500).json({ error: "Failed to load businesses." });
      }
    });
    patchBusinessSchema = z.object({
      businessName: z.string().trim().min(2).max(120).optional(),
      businessType: z.string().trim().min(2).max(80).optional(),
      location: z.string().trim().min(2).max(120).optional(),
      operatingDays: z.array(z.string()).min(1).max(7).optional(),
      operatingYears: z.number().int().min(0).max(60).optional()
    });
    authAndBusinessRouter.patch("/businesses/:businessId", requireAuth, async (req, res) => {
      try {
        const { businessId } = req.params;
        const hasAccess = await assertBusinessAccess(req.authUser.id, businessId);
        if (!hasAccess) {
          return res.status(403).json({ error: "Forbidden: No membership on this business." });
        }
        const parsed = patchBusinessSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Invalid business profile fields." });
        }
        const data = parsed.data;
        const [updated] = await db.update(businesses).set({
          ...data.businessName ? { businessName: data.businessName } : {},
          ...data.businessType ? { businessType: data.businessType } : {},
          ...data.location ? { location: data.location } : {},
          ...data.operatingDays ? { operatingDays: data.operatingDays, operatingDaysPerWeek: data.operatingDays.length } : {},
          ...data.operatingYears !== void 0 ? { operatingYears: data.operatingYears } : {},
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq8(businesses.id, businessId)).returning();
        const session = await buildSessionPayload(req.authUser.id);
        return res.json({ business: updated, ...session });
      } catch (err) {
        console.error("PATCH /businesses/:businessId error:", err);
        return res.status(500).json({ error: "Failed to update business profile." });
      }
    });
    createLenderInstitutionSchema = z.object({
      name: z.string().trim().min(2).max(120),
      registrationCode: z.string().trim().min(3).max(60),
      location: z.string().trim().min(2).max(120),
      designation: z.string().trim().min(2).max(80).default("Credit Officer")
    });
    authAndBusinessRouter.post("/lender/institution", requireAuth, async (req, res) => {
      try {
        if (req.authUser.role !== "LENDER_OFFICER" && req.authUser.role !== "LENDER_ADMIN") {
          return res.status(403).json({ error: "Forbidden: Lender role required." });
        }
        const parsed = createLenderInstitutionSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Valid institution name, registration code, and location are required." });
        }
        const existingMember = await db.select().from(institutionMembers).where(eq8(institutionMembers.userId, req.authUser.id)).limit(1);
        if (existingMember.length > 0) {
          return res.status(409).json({ error: "Account is already assigned to an institution." });
        }
        const [createdInst] = await db.insert(institutions).values({
          name: parsed.data.name,
          registrationCode: parsed.data.registrationCode.toUpperCase(),
          location: parsed.data.location,
          status: "ACTIVE",
          isDemo: false
        }).returning();
        await db.insert(institutionMembers).values({
          institutionId: createdInst.id,
          userId: req.authUser.id,
          designation: parsed.data.designation,
          memberRole: "LENDER_ADMIN",
          badgeCode: "LND"
        });
        serverResponseCache.invalidateTag(`user:${req.authUser.id}`);
        serverResponseCache.invalidateTag("institutions:public");
        const session = await buildSessionPayload(req.authUser.id);
        return res.status(201).json({ institution: createdInst, ...session });
      } catch (err) {
        console.error("POST /lender/institution error:", err);
        return res.status(500).json({ error: "Could not register lending institution (check registration code uniqueness)." });
      }
    });
    createSupportTicketSchema = z.object({
      businessId: z.string().uuid().optional(),
      subject: z.string().trim().min(4).max(160),
      description: z.string().trim().min(6).max(2e3),
      category: z.enum(["RECONCILIATION", "CONSENT", "ACCOUNT", "TECHNICAL"]).default("ACCOUNT"),
      priority: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM")
    });
    authAndBusinessRouter.post("/support-tickets", requireAuth, async (req, res) => {
      try {
        const parsed = createSupportTicketSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Subject (4+ chars) and details (6+ chars) are required." });
        }
        const [ticket] = await db.insert(supportTickets).values({
          reporterUserId: req.authUser.id,
          businessId: parsed.data.businessId || null,
          reporterName: req.authUser.fullName,
          subject: parsed.data.subject,
          description: parsed.data.description,
          category: parsed.data.category,
          priority: parsed.data.priority,
          status: "OPEN"
        }).returning();
        return res.status(201).json({ ticket });
      } catch (err) {
        console.error("POST /support-tickets error:", err);
        return res.status(500).json({ error: "Failed to submit support ticket." });
      }
    });
    openingCashSchema = z.object({
      businessId: z.string().uuid(),
      openingCashRupees: z.number().min(0).max(5e7),
      openingBankRupees: z.number().min(0).max(5e7).default(0),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      sourceLabel: z.string().trim().min(2).max(80).default("Physical Cash Count + Bank Check")
    });
    authAndBusinessRouter.post("/cashbook/opening", requireAuth, async (req, res) => {
      try {
        const parsed = openingCashSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Valid opening cash, bank balance, and start date are required." });
        }
        const { businessId, openingCashRupees, openingBankRupees, startDate, sourceLabel } = parsed.data;
        const hasAccess = await assertBusinessAccess(req.authUser.id, businessId);
        if (!hasAccess) {
          return res.status(403).json({ error: "Forbidden: No membership on this business." });
        }
        const updatedBiz = await db.transaction(async (tx) => {
          const [biz] = await tx.update(businesses).set({
            openingCashPaise: rupeesToPaise(openingCashRupees),
            openingBankPaise: rupeesToPaise(openingBankRupees),
            openingDate: startDate,
            updatedAt: /* @__PURE__ */ new Date()
          }).where(eq8(businesses.id, businessId)).returning();
          await tx.insert(dataSources).values({
            businessId,
            sourceType: "OPENING_BALANCE",
            label: sourceLabel,
            verifiedStatus: "SELF_DECLARED"
          });
          await tx.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "OPENING_CASH_SET",
            entityType: "BUSINESS",
            entityId: businessId,
            metadata: { openingCashRupees, openingBankRupees, startDate }
          });
          return biz;
        });
        await recomputeBusinessIntelligence(businessId, { emitAlerts: false });
        await syncEphemeralAccountCookie(req, res, req.authUser.id);
        return res.json({ business: updatedBiz });
      } catch (err) {
        console.error("POST /cashbook/opening error:", err);
        return res.status(500).json({ error: "Failed to save opening balance." });
      }
    });
    reserveSchema = z.object({
      amountRupees: z.number().min(0).max(5e7)
    });
    authAndBusinessRouter.post(
      "/businesses/:businessId/reserve",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          const parsed = reserveSchema.safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({ error: "Valid reserve amount is required." });
          }
          const hasAccess = await assertBusinessAccess(req.authUser.id, businessId);
          if (!hasAccess) {
            return res.status(403).json({ error: "Forbidden: No access to this business." });
          }
          const [updated] = await db.update(businesses).set({
            cashReservedPaise: rupeesToPaise(parsed.data.amountRupees),
            updatedAt: /* @__PURE__ */ new Date()
          }).where(eq8(businesses.id, businessId)).returning();
          return res.json({ business: updated });
        } catch (err) {
          console.error("POST /reserve error:", err);
          return res.status(500).json({ error: "Failed to update reserved cash." });
        }
      }
    );
    authAndBusinessRouter.get("/notifications", requireAuth, async (req, res) => {
      try {
        const rows = await db.select().from(notifications).where(eq8(notifications.userId, req.authUser.id)).orderBy(desc2(notifications.createdAt)).limit(30);
        return res.json({ notifications: rows });
      } catch (err) {
        console.error("GET /notifications error:", err);
        return res.status(500).json({ error: "Failed to load notifications." });
      }
    });
    authAndBusinessRouter.patch(
      "/notifications/:id/read",
      requireAuth,
      async (req, res) => {
        try {
          const [updated] = await db.update(notifications).set({ readAt: /* @__PURE__ */ new Date(), updatedAt: /* @__PURE__ */ new Date() }).where(and4(eq8(notifications.id, req.params.id), eq8(notifications.userId, req.authUser.id))).returning();
          return res.json({ notification: updated || null });
        } catch (err) {
          console.error("PATCH /notifications/:id/read error:", err);
          return res.status(500).json({ error: "Failed to mark notification read." });
        }
      }
    );
  }
});

// src/server/routes/cashbookAndPlans.ts
import express2 from "express";
import { z as z2 } from "zod";
import { eq as eq9, desc as desc3, asc as asc2, and as and5, inArray as inArray4 } from "drizzle-orm";
async function insertSingleTransactionInTx(tx, bizVendorId, authUser, input) {
  const amountPaise = rupeesToPaise(input.amountRupees);
  const isHouseholdDraw = input.type === "HOUSEHOLD_DRAW";
  const values = {
    businessId: input.businessId,
    vendorId: bizVendorId,
    entryDate: input.entryDate,
    type: input.type,
    paymentMode: input.paymentMode,
    categoryName: input.categoryName,
    description: input.description,
    amountPaise,
    isHouseholdDraw,
    provenance: input.paymentMode === "UPI" ? "CONFIRMED" : "MANUAL",
    anomalyNote: input.anomalyNote || null,
    idempotencyKey: input.idempotencyKey || null,
    status: "POSTED"
  };
  const insertedRows = input.idempotencyKey ? await tx.insert(transactions).values(values).onConflictDoNothing({
    target: [transactions.businessId, transactions.idempotencyKey]
  }).returning() : await tx.insert(transactions).values(values).returning();
  if (insertedRows.length === 0) {
    if (input.idempotencyKey) {
      const existing = await tx.select().from(transactions).where(
        and5(
          eq9(transactions.businessId, input.businessId),
          eq9(transactions.idempotencyKey, input.idempotencyKey)
        )
      ).limit(1);
      if (existing.length > 0) {
        return { transaction: existing[0], deduplicated: true };
      }
    }
    throw new Error("Failed to insert transaction.");
  }
  const inserted = insertedRows[0];
  if (input.type === "INCOME" && input.paymentMode === "CREDIT" && input.creditCustomerName) {
    await tx.insert(receivables).values({
      businessId: input.businessId,
      customerName: input.creditCustomerName,
      invoiceRef: `CR-${inserted.id.slice(0, 6).toUpperCase()}`,
      amountPaise,
      expectedDate: input.creditExpectedDate || input.entryDate,
      status: "PENDING"
    });
  }
  await tx.insert(auditLogs).values({
    actorUserId: authUser.id,
    actorName: authUser.fullName,
    actorRole: authUser.role,
    action: "TRANSACTION_POSTED",
    entityType: "TRANSACTION",
    entityId: inserted.id,
    metadata: {
      businessId: input.businessId,
      type: input.type,
      amountPaise,
      paymentMode: input.paymentMode
    }
  });
  await tx.insert(outboxEvents).values({
    eventType: "TRANSACTION_RECORDED",
    aggregateType: "TRANSACTION",
    aggregateId: inserted.id,
    payload: {
      businessId: input.businessId,
      transactionId: inserted.id,
      type: input.type,
      amountPaise
    },
    state: "PENDING"
  });
  return { transaction: inserted, deduplicated: false };
}
var Router2, cashbookAndPlansRouter, createTxSchema, batchTxEntrySchema, createBatchTxSchema, reverseTxSchema, createReceivableSchema, createPayableSchema, dailyCloseSchema, saveCashPlanSchema;
var init_cashbookAndPlans = __esm({
  "src/server/routes/cashbookAndPlans.ts"() {
    init_db();
    init_schema();
    init_sessionAuth();
    init_financialEngine();
    init_outboxWorker();
    init_privateVault();
    ({ Router: Router2 } = express2);
    cashbookAndPlansRouter = Router2();
    cashbookAndPlansRouter.get(
      "/businesses/:businessId/dashboard",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          const hasAccess = await assertBusinessAccess(req.authUser.id, businessId);
          if (!hasAccess) {
            return res.status(403).json({ error: "Forbidden: Business access denied." });
          }
          const [biz] = await db.select().from(businesses).where(eq9(businesses.id, businessId)).limit(1);
          if (!biz) return res.status(404).json({ error: "Business not found." });
          const { summary, intelligence } = await recomputeBusinessIntelligence(businessId, {
            emitAlerts: false
          });
          const activeLoans = await db.select().from(loans).where(and5(eq9(loans.businessId, businessId), eq9(loans.status, "DISBURSED")));
          let nextRepayment = null;
          let totalOutstandingPrincipalPaise = 0;
          if (activeLoans.length > 0) {
            totalOutstandingPrincipalPaise = activeLoans.reduce(
              (sum, l) => sum + Math.max(0, l.outstandingPrincipalPaise),
              0
            );
            const scheds = await db.select().from(repaymentSchedules).where(inArray4(repaymentSchedules.loanId, activeLoans.map((l) => l.id))).orderBy(asc2(repaymentSchedules.dueDate));
            const nextSched = scheds.find((s) => s.status !== "CONFIRMED");
            if (nextSched) {
              const parentLoan = activeLoans.find((l) => l.id === nextSched.loanId);
              nextRepayment = {
                loanId: parentLoan.id,
                loanCode: parentLoan.loanCode,
                lenderName: parentLoan.lenderName,
                scheduleId: nextSched.id,
                installmentNumber: nextSched.installmentNumber,
                dueDate: nextSched.dueDate,
                amountDuePaise: Math.max(0, nextSched.totalDuePaise - nextSched.paidTotalPaise),
                status: nextSched.status
              };
            }
          }
          const recentDailyCloses = await db.select().from(dailyCloses).where(eq9(dailyCloses.businessId, businessId)).orderBy(desc3(dailyCloses.closeDate)).limit(3);
          const pendingReceivables = await db.select().from(receivables).where(and5(eq9(receivables.businessId, businessId), eq9(receivables.status, "PENDING")));
          const openPayables = await db.select().from(supplierPayables).where(and5(eq9(supplierPayables.businessId, businessId), eq9(supplierPayables.status, "OPEN")));
          return res.json({
            business: biz,
            summary,
            intelligence,
            nextRepayment,
            totalOutstandingPrincipalPaise,
            activeLoansCount: activeLoans.length,
            pendingReceivablesTotalPaise: pendingReceivables.reduce((s, r) => s + r.amountPaise, 0),
            openPayablesTotalPaise: openPayables.reduce((s, p) => s + p.amountPaise, 0),
            recentDailyCloses
          });
        } catch (err) {
          console.error("GET /dashboard error:", err);
          return res.status(500).json({ error: "Failed to load dashboard." });
        }
      }
    );
    cashbookAndPlansRouter.get(
      "/businesses/:businessId/transactions",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          const hasAccess = await assertBusinessAccess(req.authUser.id, businessId);
          if (!hasAccess) {
            return res.status(403).json({ error: "Forbidden: Business access denied." });
          }
          const rows = await db.select().from(transactions).where(eq9(transactions.businessId, businessId)).orderBy(desc3(transactions.entryDate), desc3(transactions.createdAt)).limit(200);
          return res.json({ transactions: rows });
        } catch (err) {
          console.error("GET /transactions error:", err);
          return res.status(500).json({ error: "Failed to load transactions." });
        }
      }
    );
    createTxSchema = z2.object({
      businessId: z2.string().uuid(),
      entryDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      type: z2.enum(["INCOME", "BUSINESS_EXPENSE", "HOUSEHOLD_DRAW", "COMMITMENT", "TRANSFER"]),
      paymentMode: z2.enum(["CASH", "UPI", "BANK_TRANSFER", "CREDIT"]),
      categoryName: z2.string().trim().min(2).max(80),
      description: z2.string().trim().min(2).max(200),
      amountRupees: z2.number().positive().max(1e7),
      anomalyNote: z2.string().trim().max(300).optional(),
      idempotencyKey: z2.string().trim().min(4).max(120).optional(),
      // Optional credit sale creates a tracked receivable automatically
      creditCustomerName: z2.string().trim().max(100).optional(),
      creditExpectedDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
    });
    batchTxEntrySchema = createTxSchema.omit({ businessId: true });
    createBatchTxSchema = z2.object({
      businessId: z2.string().uuid(),
      entries: z2.array(batchTxEntrySchema).min(1).max(10)
    });
    cashbookAndPlansRouter.post("/transactions", requireAuth, async (req, res) => {
      try {
        const parsed = createTxSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            error: "Validation failed: Please enter a valid positive amount, date, category, and description.",
            issues: parsed.error.issues
          });
        }
        const input = parsed.data;
        const hasAccess = await assertBusinessAccess(req.authUser.id, input.businessId);
        if (!hasAccess) {
          return res.status(403).json({ error: "Forbidden: Business ownership check failed." });
        }
        const [biz] = await db.select().from(businesses).where(eq9(businesses.id, input.businessId)).limit(1);
        if (!biz) return res.status(404).json({ error: "Business not found." });
        if (input.idempotencyKey) {
          const existing = await db.select().from(transactions).where(
            and5(
              eq9(transactions.businessId, input.businessId),
              eq9(transactions.idempotencyKey, input.idempotencyKey)
            )
          ).limit(1);
          if (existing.length > 0) {
            return res.status(200).json({ transaction: existing[0], deduplicated: true });
          }
        }
        let result;
        try {
          result = await db.transaction(
            (tx) => insertSingleTransactionInTx(tx, biz.vendorId, req.authUser, input)
          );
        } catch (txErr) {
          const errObj = txErr;
          const pgCode = errObj?.code ?? errObj?.cause?.code;
          if (pgCode === "23505" && input.idempotencyKey) {
            const existing = await db.select().from(transactions).where(
              and5(
                eq9(transactions.businessId, input.businessId),
                eq9(transactions.idempotencyKey, input.idempotencyKey)
              )
            ).limit(1);
            if (existing.length > 0) {
              return res.status(200).json({ transaction: existing[0], deduplicated: true });
            }
          }
          throw txErr;
        }
        if (result.deduplicated) {
          return res.status(200).json({ transaction: result.transaction, deduplicated: true });
        }
        await triggerOutboxProcessing();
        return res.status(201).json({ transaction: result.transaction });
      } catch (err) {
        console.error("POST /transactions error:", err);
        return res.status(500).json({ error: "Failed to save transaction." });
      }
    });
    cashbookAndPlansRouter.post("/transactions/batch", requireAuth, async (req, res) => {
      try {
        const parsed = createBatchTxSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            error: "Validation failed: Provide a valid businessId and 1 to 10 valid counter entries.",
            issues: parsed.error.issues
          });
        }
        const { businessId, entries } = parsed.data;
        const hasAccess = await assertBusinessAccess(req.authUser.id, businessId);
        if (!hasAccess) {
          return res.status(403).json({ error: "Forbidden: Business ownership check failed." });
        }
        const [biz] = await db.select().from(businesses).where(eq9(businesses.id, businessId)).limit(1);
        if (!biz) return res.status(404).json({ error: "Business not found." });
        const results = await db.transaction(async (tx) => {
          const items = [];
          for (const entry of entries) {
            items.push(
              await insertSingleTransactionInTx(tx, biz.vendorId, req.authUser, {
                ...entry,
                businessId
              })
            );
          }
          return items;
        });
        const createdAny = results.some((r) => !r.deduplicated);
        if (createdAny) {
          await triggerOutboxProcessing();
        }
        return res.status(createdAny ? 201 : 200).json({
          transactions: results.map((r) => r.transaction),
          count: results.length,
          deduplicated: !createdAny
        });
      } catch (err) {
        console.error("POST /transactions/batch error:", err);
        return res.status(500).json({ error: "Failed to save batch transactions." });
      }
    });
    reverseTxSchema = z2.object({
      reason: z2.string().trim().min(3).max(200).default("Vendor entry correction")
    });
    cashbookAndPlansRouter.post(
      "/transactions/:id/reverse",
      requireAuth,
      async (req, res) => {
        try {
          const parsed = reverseTxSchema.safeParse(req.body || {});
          const reason = parsed.success ? parsed.data.reason : "Vendor entry correction";
          const [orig] = await db.select().from(transactions).where(eq9(transactions.id, req.params.id)).limit(1);
          if (!orig) return res.status(404).json({ error: "Transaction not found." });
          if (orig.isReversal || orig.status === "REVERSED") {
            return res.status(400).json({ error: "Transaction has already been reversed." });
          }
          const hasAccess = await assertBusinessAccess(req.authUser.id, orig.businessId);
          if (!hasAccess) {
            return res.status(403).json({ error: "Forbidden: Business access denied." });
          }
          const reversalTx = await db.transaction(async (tx) => {
            await tx.update(transactions).set({ status: "REVERSED", updatedAt: /* @__PURE__ */ new Date() }).where(eq9(transactions.id, orig.id));
            const [rev] = await tx.insert(transactions).values({
              businessId: orig.businessId,
              vendorId: orig.vendorId,
              entryDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
              type: orig.type,
              paymentMode: orig.paymentMode,
              categoryName: orig.categoryName,
              description: `REVERSAL of "${orig.description}" \u2014 ${reason}`,
              amountPaise: orig.amountPaise,
              isHouseholdDraw: orig.isHouseholdDraw,
              provenance: "SYSTEM",
              reversedTransactionId: orig.id,
              isReversal: true,
              status: "POSTED"
            }).returning();
            await tx.insert(auditLogs).values({
              actorUserId: req.authUser.id,
              actorName: req.authUser.fullName,
              actorRole: req.authUser.role,
              action: "TRANSACTION_REVERSED",
              entityType: "TRANSACTION",
              entityId: orig.id,
              metadata: { reversalId: rev.id, reason }
            });
            await tx.insert(outboxEvents).values({
              eventType: "TRANSACTION_RECORDED",
              aggregateType: "TRANSACTION",
              aggregateId: rev.id,
              payload: { businessId: orig.businessId, reversalOf: orig.id },
              state: "PENDING"
            });
            return rev;
          });
          await triggerOutboxProcessing();
          return res.status(201).json({ reversal: reversalTx });
        } catch (err) {
          console.error("POST /transactions/:id/reverse error:", err);
          return res.status(500).json({ error: "Failed to reverse transaction." });
        }
      }
    );
    cashbookAndPlansRouter.get(
      "/businesses/:businessId/receivables",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          if (!await assertBusinessAccess(req.authUser.id, businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          const rows = await db.select().from(receivables).where(eq9(receivables.businessId, businessId)).orderBy(asc2(receivables.expectedDate));
          return res.json({ receivables: rows });
        } catch (err) {
          console.error("GET /receivables error:", err);
          return res.status(500).json({ error: "Failed to load receivables." });
        }
      }
    );
    createReceivableSchema = z2.object({
      customerName: z2.string().trim().min(2).max(120),
      invoiceRef: z2.string().trim().max(60).optional(),
      amountRupees: z2.number().positive().max(1e7),
      expectedDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/)
    });
    cashbookAndPlansRouter.post(
      "/businesses/:businessId/receivables",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          if (!await assertBusinessAccess(req.authUser.id, businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          const parsed = createReceivableSchema.safeParse(req.body);
          if (!parsed.success) return res.status(400).json({ error: "Invalid receivable details." });
          const [created] = await db.insert(receivables).values({
            businessId,
            customerName: parsed.data.customerName,
            invoiceRef: parsed.data.invoiceRef || `INV-${Date.now().toString().slice(-5)}`,
            amountPaise: rupeesToPaise(parsed.data.amountRupees),
            expectedDate: parsed.data.expectedDate,
            status: "PENDING"
          }).returning();
          return res.status(201).json({ receivable: created });
        } catch (err) {
          console.error("POST /receivables error:", err);
          return res.status(500).json({ error: "Failed to create receivable." });
        }
      }
    );
    cashbookAndPlansRouter.patch(
      "/receivables/:id/mark-received",
      requireAuth,
      async (req, res) => {
        try {
          const [rec] = await db.select().from(receivables).where(eq9(receivables.id, req.params.id)).limit(1);
          if (!rec) return res.status(404).json({ error: "Receivable not found." });
          if (!await assertBusinessAccess(req.authUser.id, rec.businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          if (rec.status === "RECEIVED") {
            return res.json({ receivable: rec });
          }
          const [biz] = await db.select().from(businesses).where(eq9(businesses.id, rec.businessId)).limit(1);
          const paymentMode = req.body?.paymentMode === "CASH" ? "CASH" : "UPI";
          const result = await db.transaction(async (tx) => {
            const [incomeTx] = await tx.insert(transactions).values({
              businessId: rec.businessId,
              vendorId: biz.vendorId,
              entryDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
              type: "INCOME",
              paymentMode,
              categoryName: "Credit Receivable Collection",
              description: `Received from ${rec.customerName} (${rec.invoiceRef || "Credit"})`,
              amountPaise: rec.amountPaise,
              isHouseholdDraw: false,
              provenance: paymentMode === "UPI" ? "CONFIRMED" : "MANUAL",
              status: "POSTED"
            }).returning();
            const [updated] = await tx.update(receivables).set({ status: "RECEIVED", receivedTransactionId: incomeTx.id, updatedAt: /* @__PURE__ */ new Date() }).where(eq9(receivables.id, rec.id)).returning();
            await tx.insert(outboxEvents).values({
              eventType: "TRANSACTION_RECORDED",
              aggregateType: "TRANSACTION",
              aggregateId: incomeTx.id,
              payload: { businessId: rec.businessId },
              state: "PENDING"
            });
            return updated;
          });
          await triggerOutboxProcessing();
          return res.json({ receivable: result });
        } catch (err) {
          console.error("PATCH /receivables/:id/mark-received error:", err);
          return res.status(500).json({ error: "Failed to collect receivable." });
        }
      }
    );
    cashbookAndPlansRouter.get(
      "/businesses/:businessId/payables",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          if (!await assertBusinessAccess(req.authUser.id, businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          const rows = await db.select().from(supplierPayables).where(eq9(supplierPayables.businessId, businessId)).orderBy(asc2(supplierPayables.dueDate));
          return res.json({ payables: rows });
        } catch (err) {
          console.error("GET /payables error:", err);
          return res.status(500).json({ error: "Failed to load supplier payables." });
        }
      }
    );
    createPayableSchema = z2.object({
      supplierName: z2.string().trim().min(2).max(120),
      categoryName: z2.string().trim().min(2).max(80).default("Stock/Raw Materials"),
      amountRupees: z2.number().positive().max(1e7),
      dueDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      isEssential: z2.boolean().default(true)
    });
    cashbookAndPlansRouter.post(
      "/businesses/:businessId/payables",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          if (!await assertBusinessAccess(req.authUser.id, businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          const parsed = createPayableSchema.safeParse(req.body);
          if (!parsed.success) return res.status(400).json({ error: "Invalid payable fields." });
          const [created] = await db.insert(supplierPayables).values({
            businessId,
            supplierName: parsed.data.supplierName,
            categoryName: parsed.data.categoryName,
            amountPaise: rupeesToPaise(parsed.data.amountRupees),
            dueDate: parsed.data.dueDate,
            isEssential: parsed.data.isEssential,
            status: "OPEN"
          }).returning();
          return res.status(201).json({ payable: created });
        } catch (err) {
          console.error("POST /payables error:", err);
          return res.status(500).json({ error: "Failed to create payable." });
        }
      }
    );
    cashbookAndPlansRouter.patch(
      "/payables/:id/mark-paid",
      requireAuth,
      async (req, res) => {
        try {
          const [pay] = await db.select().from(supplierPayables).where(eq9(supplierPayables.id, req.params.id)).limit(1);
          if (!pay) return res.status(404).json({ error: "Payable not found." });
          if (!await assertBusinessAccess(req.authUser.id, pay.businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          if (pay.status === "PAID") return res.json({ payable: pay });
          const [biz] = await db.select().from(businesses).where(eq9(businesses.id, pay.businessId)).limit(1);
          const paymentMode = req.body?.paymentMode === "UPI" ? "UPI" : "CASH";
          const result = await db.transaction(async (tx) => {
            const [expTx] = await tx.insert(transactions).values({
              businessId: pay.businessId,
              vendorId: biz.vendorId,
              entryDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
              type: "COMMITMENT",
              paymentMode,
              categoryName: pay.categoryName,
              description: `Settled payable: ${pay.supplierName}`,
              amountPaise: pay.amountPaise,
              isHouseholdDraw: false,
              provenance: paymentMode === "UPI" ? "CONFIRMED" : "MANUAL",
              status: "POSTED"
            }).returning();
            const [updated] = await tx.update(supplierPayables).set({ status: "PAID", paidTransactionId: expTx.id, updatedAt: /* @__PURE__ */ new Date() }).where(eq9(supplierPayables.id, pay.id)).returning();
            await tx.insert(outboxEvents).values({
              eventType: "TRANSACTION_RECORDED",
              aggregateType: "TRANSACTION",
              aggregateId: expTx.id,
              payload: { businessId: pay.businessId },
              state: "PENDING"
            });
            return updated;
          });
          await triggerOutboxProcessing();
          return res.json({ payable: result });
        } catch (err) {
          console.error("PATCH /payables/:id/mark-paid error:", err);
          return res.status(500).json({ error: "Failed to settle payable." });
        }
      }
    );
    dailyCloseSchema = z2.object({
      closeDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      countedCashRupees: z2.number().min(0).max(5e7),
      notes: z2.string().trim().max(240).optional()
    });
    cashbookAndPlansRouter.get(
      "/businesses/:businessId/daily-close",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          if (!await assertBusinessAccess(req.authUser.id, businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          const rows = await db.select().from(dailyCloses).where(eq9(dailyCloses.businessId, businessId)).orderBy(desc3(dailyCloses.closeDate)).limit(30);
          return res.json({ dailyCloses: rows });
        } catch (err) {
          console.error("GET /daily-close error:", err);
          return res.status(500).json({ error: "Failed to load daily closes." });
        }
      }
    );
    cashbookAndPlansRouter.post(
      "/businesses/:businessId/daily-close",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          if (!await assertBusinessAccess(req.authUser.id, businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          const parsed = dailyCloseSchema.safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({ error: "Counted physical cash cannot be negative." });
          }
          const [biz] = await db.select().from(businesses).where(eq9(businesses.id, businessId)).limit(1);
          if (!biz) return res.status(404).json({ error: "Business not found." });
          const txRows = await db.select().from(transactions).where(eq9(transactions.businessId, businessId));
          let expectedCashPaise = biz.openingCashPaise;
          for (const tx of txRows) {
            if (tx.status !== "POSTED" || tx.paymentMode !== "CASH") continue;
            const sign = tx.isReversal ? -1 : 1;
            if (tx.type === "INCOME") {
              expectedCashPaise += sign * tx.amountPaise;
            } else if (tx.type === "BUSINESS_EXPENSE" || tx.type === "COMMITMENT" || tx.type === "HOUSEHOLD_DRAW" || tx.type === "LOAN_REPAYMENT") {
              expectedCashPaise -= sign * tx.amountPaise;
            }
          }
          const countedCashPaise = rupeesToPaise(parsed.data.countedCashRupees);
          const variancePaise = countedCashPaise - expectedCashPaise;
          const created = await db.transaction(async (tx) => {
            const [dc] = await tx.insert(dailyCloses).values({
              businessId,
              closeDate: parsed.data.closeDate,
              expectedCashPaise,
              countedCashPaise,
              variancePaise,
              notes: parsed.data.notes || null
            }).returning();
            await tx.insert(auditLogs).values({
              actorUserId: req.authUser.id,
              actorName: req.authUser.fullName,
              actorRole: req.authUser.role,
              action: "DAILY_CLOSE_RECORDED",
              entityType: "DAILY_CLOSE",
              entityId: dc.id,
              metadata: { expectedCashPaise, countedCashPaise, variancePaise }
            });
            await tx.insert(outboxEvents).values({
              eventType: "TRANSACTION_RECORDED",
              aggregateType: "DAILY_CLOSE",
              aggregateId: dc.id,
              payload: { businessId },
              state: "PENDING"
            });
            return dc;
          });
          await triggerOutboxProcessing();
          return res.status(201).json({ dailyClose: created });
        } catch (err) {
          console.error("POST /daily-close error:", err);
          return res.status(500).json({ error: "Failed to save daily close." });
        }
      }
    );
    cashbookAndPlansRouter.get(
      "/businesses/:businessId/cash-plans",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          if (!await assertBusinessAccess(req.authUser.id, businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          const [activePlan] = await db.select().from(cashPlans).where(and5(eq9(cashPlans.businessId, businessId), eq9(cashPlans.status, "ACTIVE"))).orderBy(desc3(cashPlans.updatedAt)).limit(1);
          const lines = activePlan ? await db.select().from(cashPlanLines).where(eq9(cashPlanLines.planId, activePlan.id)).orderBy(asc2(cashPlanLines.lineDate)) : [];
          const { summary, intelligence } = await recomputeBusinessIntelligence(businessId, {
            emitAlerts: false
          });
          return res.json({ plan: activePlan || null, lines, summary, intelligence });
        } catch (err) {
          console.error("GET /cash-plans error:", err);
          return res.status(500).json({ error: "Failed to load cash plan." });
        }
      }
    );
    saveCashPlanSchema = z2.object({
      businessId: z2.string().uuid(),
      title: z2.string().trim().min(2).max(120).default("30-Day Cash Plan"),
      startDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      reserveFloorRupees: z2.number().min(0).max(5e7),
      conservativeHaircutPct: z2.number().min(5).max(60).default(25),
      optimisticLiftPct: z2.number().min(5).max(50).default(15),
      notes: z2.string().trim().max(240).optional(),
      lines: z2.array(
        z2.object({
          lineDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          lineType: z2.enum([
            "EXPECTED_RECEIPT",
            "ESSENTIAL_OUTFLOW",
            "COMMITTED_OUTFLOW",
            "PLANNED_HOUSEHOLD"
          ]),
          label: z2.string().trim().min(2).max(120),
          estimateAmountRupees: z2.number().positive().max(5e7),
          confidenceLabel: z2.enum(["CONFIRMED_EVENT", "HISTORICAL_BENCHMARK", "ESTIMATE"]).default("ESTIMATE"),
          sourceNote: z2.string().trim().max(180).optional()
        })
      )
    });
    cashbookAndPlansRouter.post("/cash-plans", requireAuth, async (req, res) => {
      try {
        const parsed = saveCashPlanSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Invalid cash plan payload.", issues: parsed.error.issues });
        }
        const input = parsed.data;
        if (!await assertBusinessAccess(req.authUser.id, input.businessId)) {
          return res.status(403).json({ error: "Forbidden" });
        }
        const savedPlan = await db.transaction(async (tx) => {
          await tx.update(cashPlans).set({ status: "ARCHIVED", updatedAt: /* @__PURE__ */ new Date() }).where(and5(eq9(cashPlans.businessId, input.businessId), eq9(cashPlans.status, "ACTIVE")));
          const [newPlan] = await tx.insert(cashPlans).values({
            businessId: input.businessId,
            title: input.title,
            startDate: input.startDate,
            endDate: input.endDate,
            reserveFloorPaise: rupeesToPaise(input.reserveFloorRupees),
            assumptions: {
              conservativeHaircutPct: input.conservativeHaircutPct,
              optimisticLiftPct: input.optimisticLiftPct,
              notes: input.notes
            },
            status: "ACTIVE"
          }).returning();
          if (input.lines.length > 0) {
            await tx.insert(cashPlanLines).values(
              input.lines.map((l) => ({
                planId: newPlan.id,
                lineDate: l.lineDate,
                lineType: l.lineType,
                label: l.label,
                estimateAmountPaise: rupeesToPaise(l.estimateAmountRupees),
                confidenceLabel: l.confidenceLabel,
                sourceNote: l.sourceNote || null
              }))
            );
          }
          await tx.insert(outboxEvents).values({
            eventType: "CASH_PLAN_UPDATED",
            aggregateType: "CASH_PLAN",
            aggregateId: newPlan.id,
            payload: { businessId: input.businessId, planId: newPlan.id },
            state: "PENDING"
          });
          return newPlan;
        });
        const { summary, intelligence } = await recomputeBusinessIntelligence(input.businessId, {
          emitAlerts: false
        });
        const savedLines = await db.select().from(cashPlanLines).where(eq9(cashPlanLines.planId, savedPlan.id)).orderBy(asc2(cashPlanLines.lineDate));
        await triggerOutboxProcessing();
        return res.status(201).json({ plan: savedPlan, lines: savedLines, summary, intelligence });
      } catch (err) {
        console.error("POST /cash-plans error:", err);
        return res.status(500).json({ error: "Failed to save cash plan." });
      }
    });
    cashbookAndPlansRouter.get(
      "/businesses/:businessId/reports/export",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          if (!await assertBusinessAccess(req.authUser.id, businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          const [biz] = await db.select().from(businesses).where(eq9(businesses.id, businessId)).limit(1);
          if (!biz) return res.status(404).json({ error: "Business not found." });
          const txRows = await db.select().from(transactions).where(eq9(transactions.businessId, businessId)).orderBy(desc3(transactions.entryDate));
          const csvLines = [
            "Date,Type,Category,PaymentMode,AmountINR,Status,Provenance,Description",
            ...txRows.map((t) => {
              const safeDesc = `"${t.description.replace(/"/g, '""')}"`;
              const amt = paiseToRupees(t.isReversal ? -t.amountPaise : t.amountPaise).toFixed(2);
              return `${t.entryDate},${t.type},${t.categoryName},${t.paymentMode},${amt},${t.status},${t.provenance},${safeDesc}`;
            })
          ];
          const fileName = `samriddhi-cashflow-${biz.businessName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.csv`;
          const saved = await savePrivateObject({
            folder: "exports",
            fileName,
            contentBuffer: Buffer.from(csvLines.join("\n"), "utf8"),
            contentType: "text/csv"
          });
          const signed = await generateSignedDownloadUrl({
            privateObjectKey: saved.privateObjectKey,
            actorUserId: req.authUser.id,
            mimeType: "text/csv",
            downloadName: fileName,
            ttlSeconds: 300
          });
          await db.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "REPORT_EXPORTED",
            entityType: "BUSINESS",
            entityId: businessId,
            metadata: { fileName, rowsCount: txRows.length, summaryNote: formatPaiseINR(biz.openingCashPaise) }
          });
          return res.json({
            fileName,
            signedUrl: signed.signedUrl,
            expiresAt: signed.expiresAt,
            rowsCount: txRows.length
          });
        } catch (err) {
          console.error("GET /reports/export error:", err);
          return res.status(500).json({ error: "Failed to generate export." });
        }
      }
    );
  }
});

// src/server/routes/loansAndPayments.ts
import express3 from "express";
import { z as z3 } from "zod";
import { eq as eq10, desc as desc4, asc as asc3, and as and6, inArray as inArray5, ne } from "drizzle-orm";
import crypto9 from "crypto";
var Router3, loansAndPaymentsRouter, addExistingLoanSchema, createApplicationSchema, uploadDocSchema, reportPaymentSchema, providerCallbackSchema;
var init_loansAndPayments = __esm({
  "src/server/routes/loansAndPayments.ts"() {
    init_db();
    init_schema();
    init_sessionAuth();
    init_financialEngine();
    init_privateVault();
    init_outboxWorker();
    init_responseCache();
    init_seedService();
    ({ Router: Router3 } = express3);
    loansAndPaymentsRouter = Router3();
    loansAndPaymentsRouter.get("/institutions/public", requireAuth, async (_req, res) => {
      try {
        const cacheKey = "institutions:public";
        const cached = serverResponseCache.get(cacheKey);
        if (cached) {
          res.setHeader("Cache-Control", "private, max-age=30, stale-while-revalidate=60");
          res.setHeader("X-Cache", "HIT");
          return res.json(cached);
        }
        let [instRows, productRows] = await Promise.all([
          db.select().from(institutions).where(eq10(institutions.status, "ACTIVE")),
          db.select().from(loanProducts).where(eq10(loanProducts.isActive, true))
        ]);
        if (instRows.length === 0) {
          await ensureDemoDataSeeded();
          [instRows, productRows] = await Promise.all([
            db.select().from(institutions).where(eq10(institutions.status, "ACTIVE")),
            db.select().from(loanProducts).where(eq10(loanProducts.isActive, true))
          ]);
        }
        const payload = {
          institutions: instRows.map((inst) => ({
            ...inst,
            products: productRows.filter((p) => p.institutionId === inst.id)
          }))
        };
        serverResponseCache.set(cacheKey, payload, 6e4, ["institutions:public"]);
        res.setHeader("Cache-Control", "private, max-age=30, stale-while-revalidate=60");
        res.setHeader("X-Cache", "MISS");
        return res.json(payload);
      } catch (err) {
        console.error("GET /institutions/public error:", err);
        return res.status(500).json({ error: "Failed to load institutions." });
      }
    });
    loansAndPaymentsRouter.get(
      "/businesses/:businessId/loans",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          if (!await assertBusinessAccess(req.authUser.id, businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          const loanRows = await db.select().from(loans).where(eq10(loans.businessId, businessId)).orderBy(desc4(loans.createdAt));
          if (loanRows.length === 0) {
            return res.json({ loans: [] });
          }
          const loanIds = loanRows.map((l) => l.id);
          const [termsRows, schedRows, paymentRows, evidenceRows] = await Promise.all([
            db.select().from(loanTermsVersions).where(inArray5(loanTermsVersions.loanId, loanIds)).orderBy(desc4(loanTermsVersions.versionNumber)),
            db.select().from(repaymentSchedules).where(inArray5(repaymentSchedules.loanId, loanIds)).orderBy(asc3(repaymentSchedules.installmentNumber)),
            db.select().from(payments).where(inArray5(payments.loanId, loanIds)).orderBy(desc4(payments.createdAt)),
            db.select().from(sourceEvidence).where(inArray5(sourceEvidence.loanId, loanIds))
          ]);
          const paymentIds = paymentRows.map((p) => p.id);
          const allocationRows = paymentIds.length > 0 ? await db.select().from(paymentAllocations).where(inArray5(paymentAllocations.paymentId, paymentIds)) : [];
          const enriched = loanRows.map((loan) => ({
            ...loan,
            termsVersions: termsRows.filter((t) => t.loanId === loan.id),
            schedule: schedRows.filter((s) => s.loanId === loan.id),
            payments: paymentRows.filter((p) => p.loanId === loan.id).map((p) => ({
              ...p,
              allocations: allocationRows.filter((a) => a.paymentId === p.id)
            })),
            sourceEvidence: evidenceRows.filter((e) => e.loanId === loan.id)
          }));
          return res.json({ loans: enriched });
        } catch (err) {
          console.error("GET /loans error:", err);
          return res.status(500).json({ error: "Failed to load loans." });
        }
      }
    );
    addExistingLoanSchema = z3.object({
      businessId: z3.string().uuid(),
      lenderName: z3.string().trim().min(2).max(120),
      loanPurpose: z3.string().trim().min(2).max(160).default("Working Capital"),
      loanStructure: z3.enum(["MICROLOAN", "TERM_LOAN", "REVOLVING_CREDIT"]).default("MICROLOAN"),
      interestMethod: z3.enum(["REDUCING_BALANCE", "FLAT"]).default("REDUCING_BALANCE"),
      sanctionedPrincipalRupees: z3.number().positive().max(5e7),
      processingFeePct: z3.number().min(0).max(15).default(2),
      annualInterestRatePct: z3.number().min(0).max(60),
      tenureMonths: z3.number().int().min(1).max(120),
      frequency: z3.enum(["WEEKLY", "BIWEEKLY", "MONTHLY"]).default("MONTHLY"),
      disbursedDate: z3.string().regex(/^\d{4}-\d{2}-\d{2}$/)
    });
    loansAndPaymentsRouter.post("/loans", requireAuth, async (req, res) => {
      try {
        const parsed = addExistingLoanSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Invalid loan fields.", issues: parsed.error.issues });
        }
        const input = parsed.data;
        if (!await assertBusinessAccess(req.authUser.id, input.businessId)) {
          return res.status(403).json({ error: "Forbidden" });
        }
        const [biz] = await db.select().from(businesses).where(eq10(businesses.id, input.businessId)).limit(1);
        if (!biz) return res.status(404).json({ error: "Business not found." });
        const { termsSnapshot, schedule } = generateAmortizationSchedulePaise({
          sanctionedPrincipalPaise: rupeesToPaise(input.sanctionedPrincipalRupees),
          annualInterestRatePct: input.annualInterestRatePct,
          tenureMonths: input.tenureMonths,
          processingFeePct: input.processingFeePct,
          interestMethod: input.interestMethod,
          frequency: input.frequency,
          startDate: input.disbursedDate
        });
        const loanCode = `LN-EXT-${crypto9.randomInt(1e3, 9999)}`;
        const createdLoan = await db.transaction(async (tx) => {
          const [loan] = await tx.insert(loans).values({
            loanCode,
            vendorId: biz.vendorId,
            businessId: biz.id,
            lenderName: input.lenderName,
            loanPurpose: input.loanPurpose,
            loanStructure: input.loanStructure,
            interestMethod: input.interestMethod,
            sanctionedPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
            processingFeePaise: termsSnapshot.processingFeePaise,
            disbursedAmountPaise: termsSnapshot.disbursedAmountPaise,
            outstandingPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
            annualInterestRatePct: input.annualInterestRatePct.toFixed(2),
            tenureMonths: input.tenureMonths,
            frequency: input.frequency,
            status: "DISBURSED",
            sourceType: "EXTERNAL_SELF_REPORTED",
            disbursedDate: input.disbursedDate
          }).returning();
          const [terms] = await tx.insert(loanTermsVersions).values({
            loanId: loan.id,
            versionNumber: 1,
            termsSnapshot,
            effectiveFrom: input.disbursedDate
          }).returning();
          await tx.insert(repaymentSchedules).values(
            schedule.map((s) => ({
              loanId: loan.id,
              termsVersionId: terms.id,
              installmentNumber: s.installmentNumber,
              dueDate: s.dueDate,
              frequency: input.frequency,
              principalDuePaise: s.principalDuePaise,
              interestDuePaise: s.interestDuePaise,
              feesDuePaise: s.feesDuePaise,
              totalDuePaise: s.totalDuePaise,
              status: "SCHEDULED"
            }))
          );
          await tx.insert(sourceEvidence).values({
            loanId: loan.id,
            evidenceType: "REPAYMENT_SCHEDULE",
            verificationSource: "SELF_REPORTED",
            verifiedStatus: "SELF_DECLARED"
          });
          await tx.insert(loanStateHistory).values({
            loanId: loan.id,
            fromStatus: null,
            toStatus: "DISBURSED",
            actorUserId: req.authUser.id,
            actorRole: req.authUser.role,
            note: "Existing external loan added by vendor."
          });
          await tx.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "EXISTING_LOAN_CAPTURED",
            entityType: "LOAN",
            entityId: loan.id,
            metadata: { loanCode, lenderName: input.lenderName, principalPaise: termsSnapshot.sanctionedPrincipalPaise }
          });
          await tx.insert(outboxEvents).values({
            eventType: "PAYMENT_RECONCILED",
            aggregateType: "LOAN",
            aggregateId: loan.id,
            payload: { businessId: biz.id, loanId: loan.id },
            state: "PENDING"
          });
          return loan;
        });
        await triggerOutboxProcessing();
        return res.status(201).json({ loan: createdLoan, termsSnapshot, schedule });
      } catch (err) {
        console.error("POST /loans error:", err);
        return res.status(500).json({ error: "Failed to save existing loan." });
      }
    });
    loansAndPaymentsRouter.get(
      "/businesses/:businessId/loan-applications",
      requireAuth,
      async (req, res) => {
        try {
          const { businessId } = req.params;
          if (!await assertBusinessAccess(req.authUser.id, businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          const apps = await db.select().from(loanApplications).where(eq10(loanApplications.businessId, businessId)).orderBy(desc4(loanApplications.createdAt));
          if (apps.length === 0) return res.json({ applications: [] });
          const appIds = apps.map((a) => a.id);
          const [docs, history, instRows] = await Promise.all([
            db.select().from(loanDocuments).where(inArray5(loanDocuments.applicationId, appIds)),
            db.select().from(loanStateHistory).where(inArray5(loanStateHistory.applicationId, appIds)).orderBy(asc3(loanStateHistory.createdAt)),
            db.select().from(institutions)
          ]);
          const enriched = apps.map((a) => ({
            ...a,
            institutionName: instRows.find((i) => i.id === a.institutionId)?.name || "Partner Lender",
            documents: docs.filter((d) => d.applicationId === a.id),
            stateHistory: history.filter((h) => h.applicationId === a.id)
          }));
          return res.json({ applications: enriched });
        } catch (err) {
          console.error("GET /loan-applications error:", err);
          return res.status(500).json({ error: "Failed to load loan applications." });
        }
      }
    );
    createApplicationSchema = z3.object({
      businessId: z3.string().uuid(),
      institutionId: z3.string().uuid(),
      productId: z3.string().uuid().optional(),
      requestedAmountRupees: z3.number().positive().max(5e7),
      tenureMonths: z3.number().int().min(1).max(60),
      purpose: z3.string().trim().min(3).max(200),
      equipmentRupees: z3.number().min(0).default(0),
      inventoryRupees: z3.number().min(0).default(0),
      workingCapitalRupees: z3.number().min(0).default(0),
      submitImmediately: z3.boolean().default(true)
    });
    loansAndPaymentsRouter.post("/loan-applications", requireAuth, async (req, res) => {
      try {
        const parsed = createApplicationSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Invalid application fields.", issues: parsed.error.issues });
        }
        const input = parsed.data;
        if (!await assertBusinessAccess(req.authUser.id, input.businessId)) {
          return res.status(403).json({ error: "Forbidden" });
        }
        const [biz] = await db.select().from(businesses).where(eq10(businesses.id, input.businessId)).limit(1);
        if (!biz) return res.status(404).json({ error: "Business not found." });
        const initialStatus = input.submitImmediately ? "SUBMITTED" : "DRAFT";
        const appCode = `APP-2026-${crypto9.randomInt(100, 999)}`;
        const created = await db.transaction(async (tx) => {
          const [app] = await tx.insert(loanApplications).values({
            applicationCode: appCode,
            vendorId: biz.vendorId,
            businessId: biz.id,
            institutionId: input.institutionId,
            productId: input.productId || null,
            requestedAmountPaise: rupeesToPaise(input.requestedAmountRupees),
            tenureMonths: input.tenureMonths,
            purpose: input.purpose,
            useOfFunds: {
              equipmentPaise: rupeesToPaise(input.equipmentRupees),
              inventoryPaise: rupeesToPaise(input.inventoryRupees),
              workingCapitalPaise: rupeesToPaise(input.workingCapitalRupees)
            },
            status: initialStatus
          }).returning();
          await tx.insert(loanStateHistory).values({
            applicationId: app.id,
            fromStatus: null,
            toStatus: initialStatus,
            actorUserId: req.authUser.id,
            actorRole: req.authUser.role,
            note: initialStatus === "SUBMITTED" ? "Application submitted by vendor." : "Draft application saved."
          });
          await tx.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "LOAN_APPLICATION_CREATED",
            entityType: "LOAN_APPLICATION",
            entityId: app.id,
            metadata: { applicationCode: appCode, status: initialStatus }
          });
          return app;
        });
        serverResponseCache.invalidateTag(`inst:${input.institutionId}`);
        return res.status(201).json({ application: created });
      } catch (err) {
        console.error("POST /loan-applications error:", err);
        return res.status(500).json({ error: "Failed to submit loan application." });
      }
    });
    uploadDocSchema = z3.object({
      documentType: z3.enum(["KYC_ID", "SHOP_LICENSE", "BANK_STATEMENT", "RECEIPT", "CONTRACT"]),
      fileName: z3.string().trim().min(3).max(120),
      mimeType: z3.enum(["application/pdf", "image/png", "image/jpeg", "text/plain", "text/csv"]).default("text/plain"),
      contentBase64: z3.string().min(4).max(3e6)
    });
    loansAndPaymentsRouter.post(
      "/loan-applications/:id/documents",
      requireAuth,
      async (req, res) => {
        try {
          const parsed = uploadDocSchema.safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({ error: "Invalid document upload payload." });
          }
          const [app] = await db.select().from(loanApplications).where(eq10(loanApplications.id, req.params.id)).limit(1);
          if (!app) return res.status(404).json({ error: "Application not found." });
          if (!await assertBusinessAccess(req.authUser.id, app.businessId)) {
            return res.status(403).json({ error: "Forbidden" });
          }
          const buf = Buffer.from(parsed.data.contentBase64, "base64");
          if (buf.length > 2 * 1024 * 1024) {
            return res.status(413).json({ error: "Document exceeds 2MB size limit." });
          }
          const saved = await savePrivateObject({
            folder: "loan-documents",
            fileName: parsed.data.fileName,
            contentBuffer: buf,
            contentType: parsed.data.mimeType
          });
          const [docRow] = await db.insert(loanDocuments).values({
            applicationId: app.id,
            uploadedByUserId: req.authUser.id,
            documentType: parsed.data.documentType,
            fileName: parsed.data.fileName,
            mimeType: parsed.data.mimeType,
            sizeBytes: saved.sizeBytes,
            privateObjectKey: saved.privateObjectKey,
            reviewStatus: "PENDING"
          }).returning();
          serverResponseCache.invalidateTag(`inst:${app.institutionId}`);
          return res.status(201).json({ document: docRow });
        } catch (err) {
          console.error("POST /documents error:", err);
          return res.status(500).json({ error: "Failed to store private document." });
        }
      }
    );
    loansAndPaymentsRouter.get("/vault/signed-url", requireAuth, async (req, res) => {
      try {
        const documentId = String(req.query.documentId || "");
        if (!documentId) {
          return res.status(400).json({ error: "documentId query parameter is required." });
        }
        const [docRow] = await db.select().from(loanDocuments).where(eq10(loanDocuments.id, documentId)).limit(1);
        if (!docRow) return res.status(404).json({ error: "Document not found." });
        const [app] = await db.select().from(loanApplications).where(eq10(loanApplications.id, docRow.applicationId)).limit(1);
        if (!app) return res.status(404).json({ error: "Parent application not found." });
        const isVendorOwner = await assertBusinessAccess(req.authUser.id, app.businessId);
        const lenderInstId = await resolveInstitutionForUser(req.authUser.id);
        const isAssignedLender = lenderInstId !== null && lenderInstId === app.institutionId;
        const isAdmin = req.authUser.role === "PLATFORM_ADMIN";
        if (!isVendorOwner && !isAssignedLender && !isAdmin) {
          return res.status(403).json({ error: "Forbidden: No access to this private document." });
        }
        const signed = await generateSignedDownloadUrl({
          privateObjectKey: docRow.privateObjectKey,
          actorUserId: req.authUser.id,
          mimeType: docRow.mimeType,
          downloadName: docRow.fileName,
          ttlSeconds: 180
        });
        return res.json(signed);
      } catch (err) {
        console.error("GET /vault/signed-url error:", err);
        return res.status(500).json({ error: "Failed to generate signed URL." });
      }
    });
    loansAndPaymentsRouter.get("/vault/download", async (req, res) => {
      try {
        const key = String(req.query.key || "");
        const uid = String(req.query.uid || "");
        const exp = String(req.query.exp || "");
        const mime = String(req.query.mime || "application/octet-stream");
        const name = String(req.query.name || "download");
        const sig = String(req.query.sig || "");
        if (!await verifySignedDownloadParams({ key, uid, exp, mime, name, sig })) {
          return res.status(403).json({ error: "Signed download URL is invalid or has expired." });
        }
        const fileBuf = await readPrivateObject(key);
        res.setHeader("Content-Type", mime);
        res.setHeader("Content-Disposition", `attachment; filename="${name.replace(/[^a-zA-Z0-9._-]/g, "_")}"`);
        res.setHeader("Cache-Control", "no-store");
        return res.send(fileBuf);
      } catch (err) {
        console.error("GET /vault/download error:", err);
        return res.status(404).json({ error: "Private object unavailable." });
      }
    });
    reportPaymentSchema = z3.object({
      loanId: z3.string().uuid(),
      scheduleId: z3.string().uuid().optional(),
      amountRupees: z3.number().positive().max(5e7),
      paymentDate: z3.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      paymentMode: z3.enum(["UPI", "CASH", "BANK_TRANSFER"]).default("UPI"),
      referenceNumber: z3.string().trim().min(3).max(80),
      idempotencyKey: z3.string().trim().min(4).max(120).optional()
    });
    loansAndPaymentsRouter.post("/payments", requireAuth, async (req, res) => {
      try {
        const parsed = reportPaymentSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Valid payment amount, reference, and date are required." });
        }
        const input = parsed.data;
        const [loan] = await db.select().from(loans).where(eq10(loans.id, input.loanId)).limit(1);
        if (!loan) return res.status(404).json({ error: "Loan not found." });
        if (loan.status !== "DISBURSED") {
          return res.status(400).json({
            error: `Repayments can only be recorded for DISBURSED loans (current status: ${loan.status}).`
          });
        }
        if (!await assertBusinessAccess(req.authUser.id, loan.businessId)) {
          return res.status(403).json({ error: "Forbidden" });
        }
        if (input.idempotencyKey) {
          const existing = await db.select().from(payments).where(
            and6(
              eq10(payments.idempotencyKey, input.idempotencyKey),
              eq10(payments.loanId, loan.id),
              eq10(payments.vendorId, loan.vendorId)
            )
          ).limit(1);
          if (existing.length > 0) {
            return res.status(200).json({ payment: existing[0], deduplicated: true });
          }
        }
        if (input.scheduleId) {
          const [targetSched] = await db.select({ id: repaymentSchedules.id }).from(repaymentSchedules).where(
            and6(
              eq10(repaymentSchedules.id, input.scheduleId),
              eq10(repaymentSchedules.loanId, loan.id)
            )
          ).limit(1);
          if (!targetSched) {
            return res.status(400).json({ error: "Selected schedule installment does not belong to this loan." });
          }
        }
        const dupRef = await db.select({ id: payments.id }).from(payments).where(
          and6(
            eq10(payments.loanId, loan.id),
            eq10(payments.referenceNumber, input.referenceNumber),
            ne(payments.status, "REVERSED")
          )
        ).limit(1);
        if (dupRef.length > 0) {
          return res.status(409).json({
            error: `Reference "${input.referenceNumber}" is already reported on this loan.`
          });
        }
        const amountPaise = rupeesToPaise(input.amountRupees);
        const loanScheds = await db.select({
          totalDuePaise: repaymentSchedules.totalDuePaise,
          paidTotalPaise: repaymentSchedules.paidTotalPaise,
          status: repaymentSchedules.status
        }).from(repaymentSchedules).where(eq10(repaymentSchedules.loanId, loan.id));
        const schedRemainingPaise = loanScheds.filter((s) => s.status !== "CONFIRMED").reduce((sum, s) => sum + Math.max(0, s.totalDuePaise - s.paidTotalPaise), 0);
        const maxPayablePaise = loanScheds.length > 0 ? schedRemainingPaise : loan.outstandingPrincipalPaise;
        if (amountPaise > maxPayablePaise) {
          return res.status(400).json({
            error: `Payment amount (${formatPaiseINR(amountPaise)}) exceeds remaining loan balance (${formatPaiseINR(maxPayablePaise)}).`
          });
        }
        const createdPayment = await db.transaction(async (tx) => {
          const [pmt] = await tx.insert(payments).values({
            loanId: loan.id,
            scheduleId: input.scheduleId || null,
            vendorId: loan.vendorId,
            amountPaise,
            paymentDate: input.paymentDate,
            paymentMode: input.paymentMode,
            referenceNumber: input.referenceNumber,
            status: "VENDOR_REPORTED",
            idempotencyKey: input.idempotencyKey || null,
            reconciliationNote: "Vendor self-entry awaiting lender or provider confirmation."
          }).returning();
          if (input.scheduleId) {
            await tx.update(repaymentSchedules).set({ status: "VENDOR_REPORTED", updatedAt: /* @__PURE__ */ new Date() }).where(
              and6(
                eq10(repaymentSchedules.id, input.scheduleId),
                eq10(repaymentSchedules.loanId, loan.id)
              )
            );
          }
          await tx.insert(transactions).values({
            businessId: loan.businessId,
            vendorId: loan.vendorId,
            entryDate: input.paymentDate,
            type: "LOAN_REPAYMENT",
            paymentMode: input.paymentMode,
            categoryName: "Loan Installment",
            description: `Reported repayment ${loan.loanCode} (Ref: ${input.referenceNumber})`,
            amountPaise,
            isHouseholdDraw: false,
            provenance: "MANUAL",
            referenceId: pmt.id,
            status: "POSTED"
          });
          await tx.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "PAYMENT_VENDOR_REPORTED",
            entityType: "PAYMENT",
            entityId: pmt.id,
            metadata: { loanCode: loan.loanCode, amountPaise, referenceNumber: input.referenceNumber }
          });
          return pmt;
        });
        if (loan.institutionId) {
          serverResponseCache.invalidateTag(`inst:${loan.institutionId}`);
        } else {
          serverResponseCache.invalidateTag("lender:all");
        }
        return res.status(201).json({
          payment: createdPayment,
          notice: "Recorded as VENDOR_REPORTED. Outstanding principal updates only after lender/provider confirmation."
        });
      } catch (err) {
        console.error("POST /payments error:", err);
        return res.status(500).json({ error: "Failed to record vendor payment." });
      }
    });
    providerCallbackSchema = z3.object({
      paymentId: z3.string().uuid(),
      providerCallbackId: z3.string().trim().min(3).max(100),
      providerReference: z3.string().trim().min(2).max(80),
      confirmedAmountRupees: z3.number().positive().max(5e7)
    });
    loansAndPaymentsRouter.post(
      "/payments/provider-callback",
      requireAuth,
      async (req, res) => {
        try {
          if (req.authUser.role !== "LENDER_OFFICER" && req.authUser.role !== "LENDER_ADMIN" && req.authUser.role !== "PLATFORM_ADMIN") {
            return res.status(403).json({ error: "Only Lender Officers or Admins can dispatch provider callbacks." });
          }
          const parsed = providerCallbackSchema.safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({ error: "Invalid provider callback payload." });
          }
          const input = parsed.data;
          const instId = req.authUser.role === "PLATFORM_ADMIN" ? null : await resolveInstitutionForUser(req.authUser.id);
          const CALLBACK_ELIGIBLE = /* @__PURE__ */ new Set(["VENDOR_REPORTED", "NEEDS_REVIEW"]);
          const txResult = await db.transaction(async (tx) => {
            const existingCallback = await tx.select().from(payments).where(eq10(payments.providerCallbackId, input.providerCallbackId)).limit(1);
            const [payment] = await tx.select().from(payments).where(eq10(payments.id, input.paymentId)).for("update").limit(1);
            if (!payment) return { errorStatus: 404, errorMsg: "Payment not found." };
            const [loan] = await tx.select().from(loans).where(eq10(loans.id, payment.loanId)).for("update").limit(1);
            if (!loan) return { errorStatus: 404, errorMsg: "Loan not found." };
            if (req.authUser.role !== "PLATFORM_ADMIN" && loan.institutionId !== instId) {
              return {
                errorStatus: 403,
                errorMsg: "Forbidden: Loan belongs to another institution."
              };
            }
            if (existingCallback.length > 0) {
              return {
                earlyStatus: 200,
                body: {
                  outcome: "DUPLICATE_IGNORED",
                  reason: `Provider callback ${input.providerCallbackId} was already processed (idempotent).`,
                  payment
                }
              };
            }
            if (!CALLBACK_ELIGIBLE.has(payment.status)) {
              return {
                errorStatus: 409,
                errorMsg: `Conflict: Payment in status ${payment.status} cannot accept provider callback.`
              };
            }
            const schedules = await tx.select().from(repaymentSchedules).where(eq10(repaymentSchedules.loanId, loan.id)).orderBy(asc3(repaymentSchedules.installmentNumber)).for("update");
            const openSchedules = schedules.filter((s) => s.status !== "CONFIRMED").map((s) => ({
              id: s.id,
              installmentNumber: s.installmentNumber,
              dueDate: s.dueDate,
              feesRemainingPaise: Math.max(0, s.feesDuePaise - s.paidFeesPaise),
              interestRemainingPaise: Math.max(0, s.interestDuePaise - s.paidInterestPaise),
              principalRemainingPaise: Math.max(0, s.principalDuePaise - s.paidPrincipalPaise)
            }));
            const match = evaluatePaymentMatch({
              existingCallbackIds: existingCallback.map((c) => c.providerCallbackId || ""),
              providerCallbackId: input.providerCallbackId,
              reportedReference: payment.referenceNumber,
              providerReference: input.providerReference,
              reportedAmountPaise: payment.amountPaise,
              confirmedAmountPaise: rupeesToPaise(input.confirmedAmountRupees),
              openSchedules,
              allowMultiInstallmentAllocation: true
            });
            if (match.outcome === "DUPLICATE_IGNORED") {
              return {
                earlyStatus: 200,
                body: { outcome: "DUPLICATE_IGNORED", reason: match.reason, payment }
              };
            }
            const [vendor] = await tx.select().from(vendors).where(eq10(vendors.id, loan.vendorId)).limit(1);
            const [updatedPayment] = await tx.update(payments).set({
              status: match.outcome,
              confirmedAmountPaise: rupeesToPaise(input.confirmedAmountRupees),
              providerCallbackId: input.providerCallbackId,
              reconciliationNote: match.reason,
              reconciledByUserId: req.authUser.id,
              reconciledAt: /* @__PURE__ */ new Date(),
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq10(payments.id, payment.id)).returning();
            if (match.outcome === "NEEDS_REVIEW") {
              if (payment.scheduleId) {
                await tx.update(repaymentSchedules).set({ status: "NEEDS_REVIEW", updatedAt: /* @__PURE__ */ new Date() }).where(eq10(repaymentSchedules.id, payment.scheduleId));
              }
            } else {
              for (const alloc of match.allocations) {
                await tx.insert(paymentAllocations).values({
                  paymentId: payment.id,
                  scheduleId: alloc.scheduleId,
                  allocatedFeesPaise: alloc.allocatedFeesPaise,
                  allocatedInterestPaise: alloc.allocatedInterestPaise,
                  allocatedPrincipalPaise: alloc.allocatedPrincipalPaise,
                  allocatedTotalPaise: alloc.allocatedTotalPaise
                });
                const origSched = schedules.find((s) => s.id === alloc.scheduleId);
                await tx.update(repaymentSchedules).set({
                  paidFeesPaise: origSched.paidFeesPaise + alloc.allocatedFeesPaise,
                  paidInterestPaise: origSched.paidInterestPaise + alloc.allocatedInterestPaise,
                  paidPrincipalPaise: origSched.paidPrincipalPaise + alloc.allocatedPrincipalPaise,
                  paidTotalPaise: origSched.paidTotalPaise + alloc.allocatedTotalPaise,
                  status: alloc.resultingScheduleStatus,
                  updatedAt: /* @__PURE__ */ new Date()
                }).where(eq10(repaymentSchedules.id, alloc.scheduleId));
              }
              const nextOutstanding = Math.max(
                0,
                loan.outstandingPrincipalPaise - match.totalAllocatedPrincipalPaise
              );
              const refreshedSchedules = await tx.select().from(repaymentSchedules).where(eq10(repaymentSchedules.loanId, loan.id));
              const allConfirmed = refreshedSchedules.length > 0 && refreshedSchedules.every((s) => s.status === "CONFIRMED");
              const shouldClose = nextOutstanding === 0 && allConfirmed;
              await tx.update(loans).set({
                outstandingPrincipalPaise: nextOutstanding,
                status: shouldClose ? "CLOSED" : loan.status,
                closedDate: shouldClose ? (/* @__PURE__ */ new Date()).toISOString().slice(0, 10) : loan.closedDate,
                updatedAt: /* @__PURE__ */ new Date()
              }).where(eq10(loans.id, loan.id));
            }
            if (vendor) {
              await tx.insert(notifications).values({
                userId: vendor.userId,
                businessId: loan.businessId,
                channel: "IN_APP",
                severity: match.outcome === "NEEDS_REVIEW" ? "warning" : "success",
                title: match.outcome === "CONFIRMED" ? `Payment Confirmed (${loan.loanCode})` : match.outcome === "PARTIAL" ? `Partial Payment Allocated (${loan.loanCode})` : `Payment Exception Flagged (${loan.loanCode})`,
                message: match.reason,
                status: "DELIVERED",
                actionRoute: "/app/loans"
              });
            }
            await tx.insert(auditLogs).values({
              actorUserId: req.authUser.id,
              actorName: req.authUser.fullName,
              actorRole: req.authUser.role,
              action: `PAYMENT_CALLBACK_${match.outcome}`,
              entityType: "PAYMENT",
              entityId: payment.id,
              metadata: {
                providerCallbackId: input.providerCallbackId,
                confirmedAmount: formatPaiseINR(rupeesToPaise(input.confirmedAmountRupees)),
                allocationsCount: match.allocations.length
              }
            });
            await tx.insert(outboxEvents).values({
              eventType: "PAYMENT_RECONCILED",
              aggregateType: "PAYMENT",
              aggregateId: payment.id,
              payload: { businessId: loan.businessId, loanId: loan.id, outcome: match.outcome },
              state: "PENDING"
            });
            return {
              institutionId: loan.institutionId,
              body: { outcome: match.outcome, reason: match.reason, payment: updatedPayment, match }
            };
          });
          if ("errorStatus" in txResult && txResult.errorStatus) {
            return res.status(txResult.errorStatus).json({ error: txResult.errorMsg });
          }
          if ("earlyStatus" in txResult && txResult.earlyStatus) {
            return res.status(txResult.earlyStatus).json(txResult.body);
          }
          if (txResult.institutionId) {
            serverResponseCache.invalidateTag(`inst:${txResult.institutionId}`);
          } else {
            serverResponseCache.invalidateTag("lender:all");
          }
          await triggerOutboxProcessing();
          return res.json(txResult.body);
        } catch (err) {
          console.error("POST /payments/provider-callback error:", err);
          return res.status(500).json({ error: "Provider callback reconciliation failed." });
        }
      }
    );
  }
});

// src/server/routes/consentLenderAdmin.ts
import express4 from "express";
import { z as z4 } from "zod";
import { eq as eq11, desc as desc5, asc as asc4, and as and7, isNull, inArray as inArray6 } from "drizzle-orm";
import crypto10 from "crypto";
function invalidateInstitutionLenderCache(institutionId) {
  if (institutionId) {
    serverResponseCache.invalidateTag(`inst:${institutionId}`);
  } else {
    serverResponseCache.invalidateTag("lender:all");
  }
}
function invalidateConsentCache(businessId, institutionId) {
  for (const key of consentedSummaryCache.keys()) {
    if (key.startsWith(`${businessId}:`) && (!institutionId || key.endsWith(`:${institutionId}`))) {
      consentedSummaryCache.delete(key);
    }
  }
  invalidateInstitutionLenderCache(institutionId);
}
async function loadVendorUsersByVendorId(vendorIds) {
  const map = /* @__PURE__ */ new Map();
  if (vendorIds.length === 0) return map;
  const rows = await db.select({
    vendorId: vendors.id,
    userId: users.id,
    fullName: users.fullName,
    mobile: users.mobile
  }).from(vendors).innerJoin(users, eq11(vendors.userId, users.id)).where(inArray6(vendors.id, vendorIds));
  for (const r of rows) {
    map.set(r.vendorId, r);
  }
  return map;
}
function daysDiffFromToday(dateStr) {
  const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const a = (/* @__PURE__ */ new Date(`${todayStr}T00:00:00Z`)).getTime();
  const b = (/* @__PURE__ */ new Date(`${dateStr}T00:00:00Z`)).getTime();
  return Math.round((b - a) / (24 * 60 * 60 * 1e3));
}
function readinessLabelFor(level) {
  switch (level) {
    case "ON_TRACK":
      return "On Track";
    case "ATTENTION":
      return "Attention Needed";
    case "POTENTIAL_SHORTFALL":
      return "Potential Shortfall";
    case "CONSENT_LOCKED":
      return "Consent Locked";
    default:
      return "Insufficient Data";
  }
}
var Router4, consentLenderAdminRouter, LENDER_CACHE_TTL_MS, LENDER_CACHE_HEADER, consentedSummaryCache, createConsentSchema, appStatusSchema, officerResolveSchema, RESOLVABLE_PAYMENT_STATUSES, HttpStatusError, createInstProductSchema, assignStaffSchema, createInstSchema, addAuthorizedAdminSchema, privilegedAccessSchema;
var init_consentLenderAdmin = __esm({
  "src/server/routes/consentLenderAdmin.ts"() {
    init_db();
    init_schema();
    init_adminAccess();
    init_sessionAuth();
    init_financialEngine();
    init_outboxWorker();
    init_seedService();
    init_responseCache();
    ({ Router: Router4 } = express4);
    consentLenderAdminRouter = Router4();
    LENDER_CACHE_TTL_MS = 2e4;
    LENDER_CACHE_HEADER = "private, max-age=10, stale-while-revalidate=30";
    consentedSummaryCache = /* @__PURE__ */ new Map();
    consentLenderAdminRouter.get("/consents", requireAuth, async (req, res) => {
      try {
        const [vendor] = await db.select().from(vendors).where(eq11(vendors.userId, req.authUser.id)).limit(1);
        if (!vendor) return res.json({ consents: [], accessEvents: [] });
        const [consentRows, eventRows, instRows, bizRows] = await Promise.all([
          db.select().from(consents).where(eq11(consents.vendorId, vendor.id)).orderBy(desc5(consents.createdAt)),
          db.select().from(consentAccessEvents).where(eq11(consentAccessEvents.vendorId, vendor.id)).orderBy(desc5(consentAccessEvents.createdAt)).limit(50),
          db.select().from(institutions),
          db.select().from(businesses).where(eq11(businesses.vendorId, vendor.id))
        ]);
        return res.json({
          consents: consentRows.map((c) => ({
            ...c,
            institutionName: instRows.find((i) => i.id === c.institutionId)?.name || "Institution",
            businessName: bizRows.find((b) => b.id === c.businessId)?.businessName || "Business"
          })),
          accessEvents: eventRows.map((e) => ({
            ...e,
            institutionName: instRows.find((i) => i.id === e.institutionId)?.name || "Institution"
          }))
        });
      } catch (err) {
        console.error("GET /consents error:", err);
        return res.status(500).json({ error: "Failed to load consents." });
      }
    });
    createConsentSchema = z4.object({
      businessId: z4.string().uuid(),
      institutionId: z4.string().uuid(),
      purpose: z4.enum(["LOAN_UNDERWRITING", "REPAYMENT_MONITORING", "RENEWAL_REVIEW"]),
      allowedScopes: z4.array(
        z4.enum([
          "AGGREGATED_REVENUE",
          "OPERATING_EXPENSES",
          "REPAYMENT_HISTORY",
          "READINESS_STATUS",
          "HOUSEHOLD_DRAWS"
        ])
      ).min(1),
      includeHouseholdWithdrawals: z4.boolean().default(false),
      periodDays: z4.number().int().min(7).max(365).default(90)
    });
    consentLenderAdminRouter.post("/consents", requireAuth, async (req, res) => {
      try {
        const parsed = createConsentSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: "Invalid consent configuration." });
        }
        const input = parsed.data;
        if (!await assertBusinessAccess(req.authUser.id, input.businessId)) {
          return res.status(403).json({ error: "Forbidden" });
        }
        const [biz] = await db.select().from(businesses).where(eq11(businesses.id, input.businessId)).limit(1);
        if (!biz) return res.status(404).json({ error: "Business not found." });
        const finalScopes = input.includeHouseholdWithdrawals ? Array.from(/* @__PURE__ */ new Set([...input.allowedScopes, "HOUSEHOLD_DRAWS"])) : input.allowedScopes.filter((s) => s !== "HOUSEHOLD_DRAWS");
        const expiresAt = new Date(Date.now() + input.periodDays * 24 * 60 * 60 * 1e3);
        const created = await db.transaction(async (tx) => {
          await tx.update(consents).set({ revokedAt: /* @__PURE__ */ new Date(), updatedAt: /* @__PURE__ */ new Date() }).where(
            and7(
              eq11(consents.businessId, input.businessId),
              eq11(consents.institutionId, input.institutionId),
              isNull(consents.revokedAt)
            )
          );
          const [row] = await tx.insert(consents).values({
            vendorId: biz.vendorId,
            businessId: input.businessId,
            institutionId: input.institutionId,
            purpose: input.purpose,
            allowedScopes: finalScopes,
            includeHouseholdWithdrawals: input.includeHouseholdWithdrawals,
            periodDays: input.periodDays,
            expiresAt
          }).returning();
          await tx.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "CONSENT_GRANTED",
            entityType: "CONSENT",
            entityId: row.id,
            metadata: {
              institutionId: input.institutionId,
              purpose: input.purpose,
              allowedScopes: finalScopes,
              includeHouseholdWithdrawals: input.includeHouseholdWithdrawals
            }
          });
          return row;
        });
        invalidateConsentCache(input.businessId, input.institutionId);
        return res.status(201).json({ consent: created });
      } catch (err) {
        console.error("POST /consents error:", err);
        return res.status(500).json({ error: "Failed to grant consent." });
      }
    });
    consentLenderAdminRouter.delete("/consents/:id", requireAuth, async (req, res) => {
      try {
        const [consent] = await db.select().from(consents).where(eq11(consents.id, req.params.id)).limit(1);
        if (!consent) return res.status(404).json({ error: "Consent not found." });
        if (!await assertBusinessAccess(req.authUser.id, consent.businessId)) {
          return res.status(403).json({ error: "Forbidden" });
        }
        const revokedAt = /* @__PURE__ */ new Date();
        const [updated] = await db.transaction(async (tx) => {
          const [row] = await tx.update(consents).set({ revokedAt, updatedAt: revokedAt }).where(eq11(consents.id, consent.id)).returning();
          await tx.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "CONSENT_REVOKED",
            entityType: "CONSENT",
            entityId: consent.id,
            metadata: { institutionId: consent.institutionId, revokedAt: revokedAt.toISOString() }
          });
          await tx.insert(outboxEvents).values({
            eventType: "CONSENT_REVOKED",
            aggregateType: "CONSENT",
            aggregateId: consent.id,
            payload: { businessId: consent.businessId, institutionId: consent.institutionId },
            state: "PENDING"
          });
          return [row];
        });
        invalidateConsentCache(consent.businessId, consent.institutionId);
        return res.json({
          consent: updated,
          message: "Consent revoked immediately. Cached lender summaries invalidated."
        });
      } catch (err) {
        console.error("DELETE /consents/:id error:", err);
        return res.status(500).json({ error: "Failed to revoke consent." });
      }
    });
    consentLenderAdminRouter.get(
      "/lender/overview",
      requireAuth,
      requireRole("LENDER_OFFICER", "LENDER_ADMIN", "PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const instId = await resolveInstitutionForUser(req.authUser.id);
          if (!instId) return res.status(403).json({ error: "No institution membership found." });
          const cacheKey = `lender:overview:${instId}`;
          const cached = serverResponseCache.get(cacheKey);
          if (cached) {
            res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
            res.setHeader("X-Cache", "HIT");
            return res.json(cached);
          }
          const [instRows, instLoans, instApps, instConsents, recentEvents] = await Promise.all([
            db.select().from(institutions).where(eq11(institutions.id, instId)).limit(1),
            db.select().from(loans).where(eq11(loans.institutionId, instId)),
            db.select().from(loanApplications).where(eq11(loanApplications.institutionId, instId)),
            db.select().from(consents).where(eq11(consents.institutionId, instId)).orderBy(desc5(consents.createdAt)),
            db.select().from(consentAccessEvents).where(eq11(consentAccessEvents.institutionId, instId)).orderBy(desc5(consentAccessEvents.createdAt)).limit(8)
          ]);
          const inst = instRows[0];
          const loanIds = instLoans.map((l) => l.id);
          const bizIds = Array.from(
            /* @__PURE__ */ new Set([
              ...instLoans.map((l) => l.businessId),
              ...instApps.map((a) => a.businessId),
              ...instConsents.map((c) => c.businessId),
              ...recentEvents.map((e) => e.businessId).filter((id) => Boolean(id))
            ])
          );
          const [instPayments, instSchedules, bizRows, riskRows] = await Promise.all([
            loanIds.length > 0 ? db.select().from(payments).where(inArray6(payments.loanId, loanIds)) : Promise.resolve([]),
            loanIds.length > 0 ? db.select().from(repaymentSchedules).where(inArray6(repaymentSchedules.loanId, loanIds)).orderBy(asc4(repaymentSchedules.dueDate)) : Promise.resolve([]),
            bizIds.length > 0 ? db.select().from(businesses).where(inArray6(businesses.id, bizIds)) : Promise.resolve([]),
            bizIds.length > 0 ? db.select().from(riskAssessments).where(inArray6(riskAssessments.businessId, bizIds)).orderBy(desc5(riskAssessments.createdAt)) : Promise.resolve([])
          ]);
          const vendorIds = Array.from(new Set(bizRows.map((b) => b.vendorId)));
          const vendorUsersMap = await loadVendorUsersByVendorId(vendorIds);
          const activeLoans = instLoans.filter((l) => l.status === "DISBURSED");
          const totalSanctionedPaise = instLoans.reduce((s, l) => s + l.sanctionedPrincipalPaise, 0);
          const totalOutstandingPaise = activeLoans.reduce(
            (s, l) => s + Math.max(0, l.outstandingPrincipalPaise),
            0
          );
          const totalCollectedPaise = instPayments.filter((p) => p.status === "CONFIRMED" || p.status === "PARTIAL").reduce((s, p) => s + (p.confirmedAmountPaise || p.amountPaise), 0);
          const maturedSchedules = instSchedules.filter((s) => daysDiffFromToday(s.dueDate) <= 0);
          const totalMaturedDuePaise = maturedSchedules.reduce((s, sc) => s + sc.totalDuePaise, 0);
          const totalMaturedPaidPaise = maturedSchedules.reduce((s, sc) => s + sc.paidTotalPaise, 0);
          const collectionEfficiencyPct = totalMaturedDuePaise > 0 ? Math.min(100, Math.round(totalMaturedPaidPaise / totalMaturedDuePaise * 100)) : 100;
          const parLoanIds = /* @__PURE__ */ new Set();
          for (const sc of instSchedules) {
            if (sc.status !== "CONFIRMED" && sc.paidTotalPaise < sc.totalDuePaise && daysDiffFromToday(sc.dueDate) < 0) {
              parLoanIds.add(sc.loanId);
            }
          }
          const parExposurePaise = activeLoans.filter((l) => parLoanIds.has(l.id)).reduce((s, l) => s + Math.max(0, l.outstandingPrincipalPaise), 0);
          const parRatePct = totalOutstandingPaise > 0 ? Number((parExposurePaise / totalOutstandingPaise * 100).toFixed(1)) : 0;
          const needsReviewCount = instPayments.filter((p) => p.status === "NEEDS_REVIEW").length;
          const vendorReportedCount = instPayments.filter((p) => p.status === "VENDOR_REPORTED").length;
          const pendingApps = instApps.filter(
            (a) => a.status === "SUBMITTED" || a.status === "UNDER_REVIEW" || a.status === "DOCUMENTS_REQUIRED"
          );
          const pendingPipelineAmountPaise = pendingApps.reduce(
            (s, a) => s + a.requestedAmountPaise,
            0
          );
          const activeConsentByBiz = /* @__PURE__ */ new Map();
          for (const c of instConsents) {
            if (!c.revokedAt && c.expiresAt.getTime() > Date.now() && !activeConsentByBiz.has(c.businessId)) {
              activeConsentByBiz.set(c.businessId, c);
            }
          }
          const latestRiskByBiz = /* @__PURE__ */ new Map();
          for (const r of riskRows) {
            if (!latestRiskByBiz.has(r.businessId)) {
              latestRiskByBiz.set(r.businessId, r);
            }
          }
          const readinessBreakdown = {
            onTrack: 0,
            attention: 0,
            shortfall: 0,
            insufficientData: 0,
            consentLocked: 0
          };
          const earlyDistressQueue = [];
          for (const biz of bizRows) {
            const hasConsent = activeConsentByBiz.has(biz.id);
            const latestRisk = latestRiskByBiz.get(biz.id);
            const bizLoans = activeLoans.filter((l) => l.businessId === biz.id);
            const bizLoanIds = new Set(bizLoans.map((l) => l.id));
            const bizOpenExceptions = instPayments.filter(
              (p) => bizLoanIds.has(p.loanId) && p.status === "NEEDS_REVIEW"
            ).length;
            const bizOverdueDays = instSchedules.filter(
              (sc) => bizLoanIds.has(sc.loanId) && sc.status !== "CONFIRMED" && sc.paidTotalPaise < sc.totalDuePaise && daysDiffFromToday(sc.dueDate) < 0
            ).reduce((maxD, sc) => Math.max(maxD, Math.abs(daysDiffFromToday(sc.dueDate))), 0);
            const level = !hasConsent ? "CONSENT_LOCKED" : latestRisk?.readinessLevel || "INSUFFICIENT_DATA";
            if (level === "ON_TRACK") readinessBreakdown.onTrack += 1;
            else if (level === "ATTENTION") readinessBreakdown.attention += 1;
            else if (level === "POTENTIAL_SHORTFALL") readinessBreakdown.shortfall += 1;
            else if (level === "CONSENT_LOCKED") readinessBreakdown.consentLocked += 1;
            else readinessBreakdown.insufficientData += 1;
            const isPriority = level === "POTENTIAL_SHORTFALL" || level === "ATTENTION" || level === "CONSENT_LOCKED" || bizOpenExceptions > 0 || bizOverdueDays > 0;
            if (isPriority) {
              const vendorUser = vendorUsersMap.get(biz.vendorId);
              const reasonSummary = !hasConsent ? "Consent revoked \u2014 financial dossier locked by DPDP firewall" : bizOverdueDays > 0 ? `Installment overdue by ${bizOverdueDays}d with ${bizOpenExceptions} exception${bizOpenExceptions === 1 ? "" : "s"}` : bizOpenExceptions > 0 ? `${bizOpenExceptions} payment reconciliation mismatch awaiting officer review` : latestRisk?.reasonCodes?.[0]?.replace(/_/g, " ").toLowerCase() || "Thin repayment buffer detected in conservative stress test";
              earlyDistressQueue.push({
                businessId: biz.id,
                businessName: biz.businessName,
                vendorName: vendorUser?.fullName || "Vendor",
                businessType: biz.businessType,
                location: biz.location,
                readinessLevel: level,
                readinessLabel: readinessLabelFor(level),
                reasonSummary,
                outstandingPrincipalPaise: bizLoans.reduce(
                  (s, l) => s + Math.max(0, l.outstandingPrincipalPaise),
                  0
                ),
                openExceptionsCount: bizOpenExceptions,
                overdueDays: bizOverdueDays,
                hasActiveConsent: hasConsent
              });
            }
          }
          const priorityRank = {
            POTENTIAL_SHORTFALL: 0,
            ATTENTION: 1,
            CONSENT_LOCKED: 2,
            ON_TRACK: 3,
            INSUFFICIENT_DATA: 4
          };
          earlyDistressQueue.sort(
            (a, b) => (priorityRank[a.readinessLevel] ?? 9) - (priorityRank[b.readinessLevel] ?? 9) || b.overdueDays - a.overdueDays || b.openExceptionsCount - a.openExceptionsCount
          );
          const upcomingRepayments = instSchedules.filter((sc) => {
            if (sc.status === "CONFIRMED") return false;
            const diff = daysDiffFromToday(sc.dueDate);
            return diff <= 14;
          }).map((sc) => {
            const loan = instLoans.find((l) => l.id === sc.loanId);
            const biz = bizRows.find((b) => b.id === loan?.businessId);
            const diff = daysDiffFromToday(sc.dueDate);
            return {
              scheduleId: sc.id,
              loanId: sc.loanId,
              loanCode: loan?.loanCode || "",
              businessId: loan?.businessId || "",
              businessName: biz?.businessName || "Borrower",
              installmentNumber: sc.installmentNumber,
              dueDate: sc.dueDate,
              daysUntilDue: diff,
              totalDuePaise: sc.totalDuePaise,
              paidTotalPaise: sc.paidTotalPaise,
              remainingPaise: Math.max(0, sc.totalDuePaise - sc.paidTotalPaise),
              status: sc.status
            };
          }).sort((a, b) => a.daysUntilDue - b.daysUntilDue).slice(0, 8);
          const recentConsentEvents = recentEvents.map((ev) => {
            const biz = bizRows.find((b) => b.id === ev.businessId);
            return {
              id: ev.id,
              businessId: ev.businessId,
              businessName: biz?.businessName || "Borrower",
              actorName: ev.actorName,
              purpose: ev.purpose,
              outcome: ev.outcome,
              denyReason: ev.denyReason,
              returnedFieldsCount: (ev.returnedFields || []).length,
              blockedFieldsCount: (ev.blockedFields || []).length,
              createdAt: ev.createdAt
            };
          });
          const payload = {
            institution: inst,
            metrics: {
              activeLoansCount: activeLoans.length,
              totalBorrowersCount: bizRows.length,
              totalSanctionedPaise,
              totalOutstandingPaise,
              totalCollectedPaise,
              collectionEfficiencyPct,
              parExposurePaise,
              parRatePct,
              pendingApplicationsCount: pendingApps.length,
              pendingPipelineAmountPaise,
              reconciliationExceptionsCount: needsReviewCount,
              awaitingConfirmationCount: vendorReportedCount,
              activeConsentsCount: activeConsentByBiz.size
            },
            readinessBreakdown,
            earlyDistressQueue,
            upcomingRepayments,
            recentConsentEvents
          };
          serverResponseCache.set(cacheKey, payload, LENDER_CACHE_TTL_MS, ["lender:all", `inst:${instId}`]);
          res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
          res.setHeader("X-Cache", "MISS");
          return res.json(payload);
        } catch (err) {
          console.error("GET /lender/overview error:", err);
          return res.status(500).json({ error: "Failed to load lender overview." });
        }
      }
    );
    consentLenderAdminRouter.get(
      "/lender/borrowers",
      requireAuth,
      requireRole("LENDER_OFFICER", "LENDER_ADMIN", "PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const instId = await resolveInstitutionForUser(req.authUser.id);
          if (!instId) return res.status(403).json({ error: "No institution membership found." });
          const cacheKey = `lender:borrowers:${instId}`;
          const cached = serverResponseCache.get(cacheKey);
          if (cached) {
            res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
            res.setHeader("X-Cache", "HIT");
            return res.json(cached);
          }
          const [instLoans, instApps, instConsents] = await Promise.all([
            db.select().from(loans).where(eq11(loans.institutionId, instId)),
            db.select().from(loanApplications).where(eq11(loanApplications.institutionId, instId)),
            db.select().from(consents).where(eq11(consents.institutionId, instId)).orderBy(desc5(consents.createdAt))
          ]);
          const bizIdSet = /* @__PURE__ */ new Set([
            ...instLoans.map((l) => l.businessId),
            ...instApps.map((a) => a.businessId),
            ...instConsents.map((c) => c.businessId)
          ]);
          const bizIds = Array.from(bizIdSet);
          if (bizIds.length === 0) return res.json({ borrowers: [] });
          const loanIds = instLoans.map((l) => l.id);
          const [bizRows, riskRows, instPayments, instSchedules] = await Promise.all([
            db.select().from(businesses).where(inArray6(businesses.id, bizIds)),
            db.select().from(riskAssessments).where(inArray6(riskAssessments.businessId, bizIds)).orderBy(desc5(riskAssessments.createdAt)),
            loanIds.length > 0 ? db.select().from(payments).where(inArray6(payments.loanId, loanIds)) : Promise.resolve([]),
            loanIds.length > 0 ? db.select().from(repaymentSchedules).where(inArray6(repaymentSchedules.loanId, loanIds)).orderBy(asc4(repaymentSchedules.dueDate)) : Promise.resolve([])
          ]);
          const vendorIds = Array.from(new Set(bizRows.map((b) => b.vendorId)));
          const vendorUsersMap = await loadVendorUsersByVendorId(vendorIds);
          const latestRiskByBiz = /* @__PURE__ */ new Map();
          for (const r of riskRows) {
            if (!latestRiskByBiz.has(r.businessId)) latestRiskByBiz.set(r.businessId, r);
          }
          const borrowers = bizRows.map((biz) => {
            const vendorUser = vendorUsersMap.get(biz.vendorId);
            const activeConsent = instConsents.find(
              (c) => c.businessId === biz.id && !c.revokedAt && c.expiresAt.getTime() > Date.now()
            );
            const bizLoans = instLoans.filter((l) => l.businessId === biz.id);
            const bizLoanIds = new Set(bizLoans.map((l) => l.id));
            const bizApps = instApps.filter((a) => a.businessId === biz.id);
            const bizPmts = instPayments.filter((p) => bizLoanIds.has(p.loanId));
            const nextOpenSched = instSchedules.find(
              (s) => bizLoanIds.has(s.loanId) && s.status !== "CONFIRMED"
            );
            const latestRisk = latestRiskByBiz.get(biz.id);
            const canExposeReadiness = Boolean(activeConsent) && (activeConsent?.allowedScopes || []).includes("READINESS_STATUS");
            const readinessLevel = !activeConsent ? "CONSENT_LOCKED" : canExposeReadiness ? latestRisk?.readinessLevel || "INSUFFICIENT_DATA" : "INSUFFICIENT_DATA";
            return {
              businessId: biz.id,
              vendorId: biz.vendorId,
              vendorName: vendorUser?.fullName || "Vendor",
              mobile: vendorUser?.mobile || "",
              businessName: biz.businessName,
              businessType: biz.businessType,
              location: biz.location,
              operatingYears: biz.operatingYears,
              hasActiveConsent: Boolean(activeConsent),
              consentStatus: activeConsent ? "ACTIVE" : "REVOKED_OR_MISSING",
              consentPurpose: activeConsent?.purpose || null,
              consentExpiresAt: activeConsent?.expiresAt || null,
              readinessLevel,
              readinessLabel: readinessLabelFor(readinessLevel),
              dataConfidenceGrade: canExposeReadiness ? latestRisk?.dataConfidenceJson?.qualityGrade || null : null,
              nextDueDate: nextOpenSched?.dueDate || null,
              nextDuePaise: nextOpenSched ? Math.max(0, nextOpenSched.totalDuePaise - nextOpenSched.paidTotalPaise) : 0,
              openExceptionsCount: bizPmts.filter((p) => p.status === "NEEDS_REVIEW").length,
              totalCollectedPaise: bizPmts.filter((p) => p.status === "CONFIRMED" || p.status === "PARTIAL").reduce((s, p) => s + (p.confirmedAmountPaise || p.amountPaise), 0),
              activeLoansCount: bizLoans.filter((l) => l.status === "DISBURSED").length,
              outstandingPrincipalPaise: bizLoans.filter((l) => l.status === "DISBURSED").reduce((s, l) => s + Math.max(0, l.outstandingPrincipalPaise), 0),
              openApplicationsCount: bizApps.filter(
                (a) => a.status !== "REJECTED" && a.status !== "DISBURSED"
              ).length
            };
          });
          const payload = { borrowers };
          serverResponseCache.set(cacheKey, payload, LENDER_CACHE_TTL_MS, ["lender:all", `inst:${instId}`]);
          res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
          res.setHeader("X-Cache", "MISS");
          return res.json(payload);
        } catch (err) {
          console.error("GET /lender/borrowers error:", err);
          return res.status(500).json({ error: "Failed to load borrower queue." });
        }
      }
    );
    consentLenderAdminRouter.get(
      "/lender/borrowers/:businessId/summary",
      requireAuth,
      requireRole("LENDER_OFFICER", "LENDER_ADMIN", "PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const instId = await resolveInstitutionForUser(req.authUser.id);
          if (!instId) return res.status(403).json({ error: "No institution membership found." });
          const { businessId } = req.params;
          const [biz] = await db.select().from(businesses).where(eq11(businesses.id, businessId)).limit(1);
          if (!biz) return res.status(404).json({ error: "Borrower business not found." });
          const requestedFields = [
            "AGGREGATED_REVENUE",
            "OPERATING_EXPENSES",
            "REPAYMENT_HISTORY",
            "READINESS_STATUS",
            "HOUSEHOLD_DRAWS"
          ];
          const consentRows = await db.select().from(consents).where(
            and7(
              eq11(consents.businessId, businessId),
              eq11(consents.institutionId, instId),
              isNull(consents.revokedAt)
            )
          ).orderBy(desc5(consents.createdAt)).limit(1);
          const activeConsent = consentRows[0];
          const isExpired = activeConsent ? activeConsent.expiresAt.getTime() <= Date.now() : true;
          if (!activeConsent || isExpired) {
            await db.insert(consentAccessEvents).values({
              consentId: activeConsent?.id || null,
              vendorId: biz.vendorId,
              businessId,
              institutionId: instId,
              actorUserId: req.authUser.id,
              actorName: req.authUser.fullName,
              purpose: "BORROWER_SUMMARY_READ",
              requestedFields,
              returnedFields: [],
              blockedFields: requestedFields,
              outcome: "DENY",
              denyReason: activeConsent ? "CONSENT_EXPIRED" : "CONSENT_REVOKED_OR_NOT_GRANTED"
            });
            return res.status(403).json({
              error: "Consent Guard Denied: No active, unrevoked vendor consent for this institution.",
              code: "CONSENT_DENIED"
            });
          }
          const scopes = activeConsent.allowedScopes || [];
          const allowHousehold = activeConsent.includeHouseholdWithdrawals && scopes.includes("HOUSEHOLD_DRAWS");
          const returnedFields = requestedFields.filter(
            (f) => f === "HOUSEHOLD_DRAWS" ? allowHousehold : scopes.includes(f)
          );
          const blockedFields = requestedFields.filter((f) => !returnedFields.includes(f));
          const cacheKey = `${businessId}:${instId}`;
          const cached = consentedSummaryCache.get(cacheKey);
          let computed;
          if (cached && cached.expiresAt > Date.now()) {
            computed = cached.data;
          } else {
            computed = await recomputeBusinessIntelligence(businessId, { emitAlerts: false });
            consentedSummaryCache.set(cacheKey, {
              data: computed,
              expiresAt: Date.now() + 6e4
            });
          }
          const bizLoans = await db.select().from(loans).where(and7(eq11(loans.businessId, businessId), eq11(loans.institutionId, instId)));
          const loanIds = bizLoans.map((l) => l.id);
          const bizPayments = loanIds.length > 0 ? await db.select().from(payments).where(inArray6(payments.loanId, loanIds)).orderBy(desc5(payments.createdAt)) : [];
          let recentTrend = null;
          if (scopes.includes("AGGREGATED_REVENUE")) {
            const allowExp2 = scopes.includes("OPERATING_EXPENSES");
            const bizTx = await db.select().from(transactions).where(and7(eq11(transactions.businessId, businessId), eq11(transactions.status, "POSTED"))).orderBy(desc5(transactions.entryDate));
            const buckets = /* @__PURE__ */ new Map();
            const todayMs = Date.now();
            for (let i = 6; i >= 0; i--) {
              const d = new Date(todayMs - i * 864e5).toISOString().slice(0, 10);
              buckets.set(d, { salesPaise: 0, expensePaise: 0 });
            }
            for (const t of bizTx) {
              if (t.isHouseholdDraw || t.type === "HOUSEHOLD_DRAW" || t.type === "LOAN_DISBURSAL") {
                continue;
              }
              const b = buckets.get(t.entryDate);
              if (!b) continue;
              if (t.type === "INCOME") b.salesPaise += t.amountPaise;
              else if ((t.type === "BUSINESS_EXPENSE" || t.type === "EXPENSE") && allowExp2) {
                b.expensePaise += t.amountPaise;
              }
            }
            recentTrend = Array.from(buckets.entries()).map(([date, val]) => ({
              date,
              salesPaise: val.salesPaise,
              expensePaise: val.expensePaise
            }));
          }
          const allowRev = scopes.includes("AGGREGATED_REVENUE");
          const allowExp = scopes.includes("OPERATING_EXPENSES");
          const allowRepay = scopes.includes("REPAYMENT_HISTORY");
          const allowReadiness = scopes.includes("READINESS_STATUS");
          const totalIncome = computed.summary.totalIncomePaise;
          const operatingMarginPct = allowRev && allowExp && totalIncome > 0 ? Math.round(computed.summary.netBusinessCashFlowPaise / totalIncome * 100) : null;
          const expectedDebtDue = computed.intelligence.scenarios.EXPECTED.contractualRepaymentsDuePaise;
          const coverageMultiple = allowReadiness && expectedDebtDue > 0 ? Number(
            (computed.intelligence.scenarios.EXPECTED.forecastCashForDebtPaise / expectedDebtDue).toFixed(2)
          ) : null;
          const confirmedPmtsCount = bizPayments.filter((p) => p.status === "CONFIRMED").length;
          const openExceptionsCount = bizPayments.filter((p) => p.status === "NEEDS_REVIEW").length;
          const onTimeRatePct = allowRepay && bizPayments.length > 0 ? Math.round(confirmedPmtsCount / bizPayments.length * 100) : null;
          const upiSharePct = allowRev && totalIncome > 0 ? Math.round(computed.summary.upiIncomePaise / totalIncome * 100) : null;
          await db.insert(consentAccessEvents).values({
            consentId: activeConsent.id,
            vendorId: biz.vendorId,
            businessId,
            institutionId: instId,
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            purpose: activeConsent.purpose,
            requestedFields,
            returnedFields,
            blockedFields,
            outcome: "ALLOW"
          });
          return res.json({
            consent: {
              id: activeConsent.id,
              purpose: activeConsent.purpose,
              expiresAt: activeConsent.expiresAt,
              returnedFields,
              blockedFields
            },
            business: {
              id: biz.id,
              businessName: biz.businessName,
              businessType: biz.businessType,
              location: biz.location,
              operatingYears: biz.operatingYears,
              operatingDaysPerWeek: biz.operatingDaysPerWeek
            },
            filteredSummary: {
              totalIncomePaise: allowRev ? computed.summary.totalIncomePaise : null,
              upiIncomePaise: allowRev ? computed.summary.upiIncomePaise : null,
              cashIncomePaise: allowRev ? computed.summary.cashIncomePaise : null,
              totalOperatingExpensePaise: allowExp ? computed.summary.totalOperatingExpensePaise : null,
              netBusinessCashFlowPaise: allowRev && allowExp ? computed.summary.netBusinessCashFlowPaise : null,
              // Strictly redacted unless explicitly opted in!
              totalHouseholdDrawPaise: allowHousehold ? computed.summary.totalHouseholdDrawPaise : null,
              householdPrivacyRedacted: !allowHousehold,
              fiveCs: {
                capacity: {
                  netCashFlowPaise: allowRev && allowExp ? computed.summary.netBusinessCashFlowPaise : null,
                  operatingMarginPct,
                  coverageMultiple
                },
                character: {
                  confirmedPaymentsCount: allowRepay ? confirmedPmtsCount : null,
                  totalPaymentsCount: allowRepay ? bizPayments.length : null,
                  onTimeRatePct,
                  openExceptionsCount: allowRepay ? openExceptionsCount : null
                },
                capital: {
                  cashReservedPaise: allowReadiness ? biz.cashReservedPaise : null,
                  upiSharePct,
                  cashSharePct: upiSharePct !== null ? Math.max(0, 100 - upiSharePct) : null
                },
                conditions: {
                  operatingYears: biz.operatingYears,
                  operatingDaysPerWeek: biz.operatingDaysPerWeek,
                  dataConfidenceGrade: allowReadiness ? computed.intelligence.dataConfidence.qualityGrade : null,
                  recordedDays: allowReadiness ? computed.intelligence.dataConfidence.recordedDays : null,
                  windowDays: allowReadiness ? computed.intelligence.dataConfidence.windowDays : null
                }
              },
              scenarios: allowReadiness ? {
                EXPECTED: {
                  forecastCashForDebtPaise: computed.intelligence.scenarios.EXPECTED.forecastCashForDebtPaise,
                  contractualRepaymentsDuePaise: computed.intelligence.scenarios.EXPECTED.contractualRepaymentsDuePaise,
                  repaymentGapPaise: computed.intelligence.scenarios.EXPECTED.repaymentGapPaise
                },
                CONSERVATIVE: {
                  forecastCashForDebtPaise: computed.intelligence.scenarios.CONSERVATIVE.forecastCashForDebtPaise,
                  contractualRepaymentsDuePaise: computed.intelligence.scenarios.CONSERVATIVE.contractualRepaymentsDuePaise,
                  repaymentGapPaise: computed.intelligence.scenarios.CONSERVATIVE.repaymentGapPaise
                },
                OPTIMISTIC: {
                  forecastCashForDebtPaise: computed.intelligence.scenarios.OPTIMISTIC.forecastCashForDebtPaise,
                  contractualRepaymentsDuePaise: computed.intelligence.scenarios.OPTIMISTIC.contractualRepaymentsDuePaise,
                  repaymentGapPaise: computed.intelligence.scenarios.OPTIMISTIC.repaymentGapPaise
                }
              } : null,
              recentTrend,
              readiness: allowReadiness ? {
                level: computed.intelligence.readinessLevel,
                label: computed.intelligence.readinessLabel,
                reasonCodes: computed.intelligence.reasonCodes,
                dataConfidence: computed.intelligence.dataConfidence,
                conservativeRepaymentGapPaise: computed.intelligence.scenarios.CONSERVATIVE.repaymentGapPaise,
                expectedRepaymentGapPaise: computed.intelligence.scenarios.EXPECTED.repaymentGapPaise
              } : null,
              repaymentHistory: allowRepay ? { loans: bizLoans, payments: bizPayments } : null
            }
          });
        } catch (err) {
          console.error("GET /lender/borrowers/:businessId/summary error:", err);
          return res.status(500).json({ error: "Failed to load consented borrower summary." });
        }
      }
    );
    consentLenderAdminRouter.get(
      "/lender/applications",
      requireAuth,
      requireRole("LENDER_OFFICER", "LENDER_ADMIN", "PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const instId = await resolveInstitutionForUser(req.authUser.id);
          if (!instId) return res.status(403).json({ error: "No institution membership found." });
          const cacheKey = `lender:applications:${instId}`;
          const cached = serverResponseCache.get(cacheKey);
          if (cached) {
            res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
            res.setHeader("X-Cache", "HIT");
            return res.json(cached);
          }
          const apps = await db.select().from(loanApplications).where(eq11(loanApplications.institutionId, instId)).orderBy(desc5(loanApplications.createdAt));
          if (apps.length === 0) {
            const emptyPayload = { applications: [] };
            serverResponseCache.set(cacheKey, emptyPayload, LENDER_CACHE_TTL_MS, ["lender:all", `inst:${instId}`]);
            res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
            res.setHeader("X-Cache", "MISS");
            return res.json(emptyPayload);
          }
          const appIds = apps.map((a) => a.id);
          const bizIds = Array.from(new Set(apps.map((a) => a.businessId)));
          const [docs, history, bizRows, instConsents, riskRows] = await Promise.all([
            db.select().from(loanDocuments).where(inArray6(loanDocuments.applicationId, appIds)),
            db.select().from(loanStateHistory).where(inArray6(loanStateHistory.applicationId, appIds)).orderBy(asc4(loanStateHistory.createdAt)),
            db.select().from(businesses).where(inArray6(businesses.id, bizIds)),
            db.select().from(consents).where(and7(eq11(consents.institutionId, instId), inArray6(consents.businessId, bizIds))).orderBy(desc5(consents.createdAt)),
            db.select().from(riskAssessments).where(inArray6(riskAssessments.businessId, bizIds)).orderBy(desc5(riskAssessments.createdAt))
          ]);
          const vendorIds = Array.from(new Set(bizRows.map((b) => b.vendorId)));
          const vendorUsersMap = await loadVendorUsersByVendorId(vendorIds);
          const payload = {
            applications: apps.map((a) => {
              const biz = bizRows.find((b) => b.id === a.businessId);
              const vendorUser = biz ? vendorUsersMap.get(biz.vendorId) : void 0;
              const activeConsent = instConsents.find(
                (c) => c.businessId === a.businessId && !c.revokedAt && c.expiresAt.getTime() > Date.now()
              );
              const latestRisk = riskRows.find((r) => r.businessId === a.businessId);
              const readinessLevel = !activeConsent ? "CONSENT_LOCKED" : (activeConsent.allowedScopes || []).includes("READINESS_STATUS") ? latestRisk?.readinessLevel || "INSUFFICIENT_DATA" : "INSUFFICIENT_DATA";
              return {
                ...a,
                businessName: biz?.businessName || "Business",
                vendorName: vendorUser?.fullName || "Vendor",
                businessType: biz?.businessType || "Micro-Enterprise",
                location: biz?.location || "",
                hasActiveConsent: Boolean(activeConsent),
                readinessLevel,
                readinessLabel: readinessLabelFor(readinessLevel),
                documents: docs.filter((d) => d.applicationId === a.id),
                stateHistory: history.filter((h) => h.applicationId === a.id)
              };
            })
          };
          serverResponseCache.set(cacheKey, payload, LENDER_CACHE_TTL_MS, ["lender:all", `inst:${instId}`]);
          res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
          res.setHeader("X-Cache", "MISS");
          return res.json(payload);
        } catch (err) {
          console.error("GET /lender/applications error:", err);
          return res.status(500).json({ error: "Failed to load applications." });
        }
      }
    );
    appStatusSchema = z4.object({
      nextStatus: z4.enum([
        "DOCUMENTS_REQUIRED",
        "UNDER_REVIEW",
        "APPROVED",
        "REJECTED",
        "SANCTIONED",
        "DISBURSED"
      ]),
      decisionReason: z4.string().trim().max(240).optional(),
      denialReasonCode: z4.enum([
        "INSUFFICIENT_DSCR",
        "HIGH_EXISTING_DEBT",
        "SHORT_OPERATING_TRACK_RECORD",
        "UNEXPLAINED_CASH_DROP"
      ]).optional(),
      annualInterestRatePct: z4.number().min(1).max(48).default(18),
      processingFeePct: z4.number().min(0).max(10).default(2)
    });
    consentLenderAdminRouter.patch(
      "/lender/applications/:id/status",
      requireAuth,
      requireRole("LENDER_OFFICER", "LENDER_ADMIN", "PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const instId = await resolveInstitutionForUser(req.authUser.id);
          if (!instId) return res.status(403).json({ error: "Forbidden" });
          const parsed = appStatusSchema.safeParse(req.body);
          if (!parsed.success) return res.status(400).json({ error: "Invalid status transition payload." });
          const [app] = await db.select().from(loanApplications).where(and7(eq11(loanApplications.id, req.params.id), eq11(loanApplications.institutionId, instId))).limit(1);
          if (!app) return res.status(404).json({ error: "Application not found for your institution." });
          const [inst] = await db.select().from(institutions).where(eq11(institutions.id, instId)).limit(1);
          const [vendor] = await db.select().from(vendors).where(eq11(vendors.id, app.vendorId)).limit(1);
          const input = parsed.data;
          const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
          const result = await db.transaction(async (tx) => {
            let disbursedLoanId = app.disbursedLoanId;
            if (input.nextStatus === "DISBURSED" && !disbursedLoanId) {
              const { termsSnapshot, schedule } = generateAmortizationSchedulePaise({
                sanctionedPrincipalPaise: app.requestedAmountPaise,
                annualInterestRatePct: input.annualInterestRatePct,
                tenureMonths: app.tenureMonths,
                processingFeePct: input.processingFeePct,
                interestMethod: "REDUCING_BALANCE",
                frequency: "MONTHLY",
                startDate: todayStr
              });
              const loanCode = `LN-SK-${crypto10.randomInt(1e3, 9999)}`;
              const [newLoan] = await tx.insert(loans).values({
                loanCode,
                vendorId: app.vendorId,
                businessId: app.businessId,
                institutionId: app.institutionId,
                productId: app.productId,
                lenderName: inst?.name || "Partner Institution",
                loanPurpose: app.purpose,
                loanStructure: "MICROLOAN",
                interestMethod: "REDUCING_BALANCE",
                sanctionedPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
                processingFeePaise: termsSnapshot.processingFeePaise,
                disbursedAmountPaise: termsSnapshot.disbursedAmountPaise,
                outstandingPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
                annualInterestRatePct: input.annualInterestRatePct.toFixed(2),
                tenureMonths: app.tenureMonths,
                frequency: "MONTHLY",
                status: "DISBURSED",
                sourceType: "LENDER_VERIFIED",
                disbursedDate: todayStr
              }).returning();
              disbursedLoanId = newLoan.id;
              const [terms] = await tx.insert(loanTermsVersions).values({
                loanId: newLoan.id,
                versionNumber: 1,
                termsSnapshot,
                effectiveFrom: todayStr
              }).returning();
              await tx.insert(repaymentSchedules).values(
                schedule.map((s) => ({
                  loanId: newLoan.id,
                  termsVersionId: terms.id,
                  installmentNumber: s.installmentNumber,
                  dueDate: s.dueDate,
                  frequency: "MONTHLY",
                  principalDuePaise: s.principalDuePaise,
                  interestDuePaise: s.interestDuePaise,
                  feesDuePaise: s.feesDuePaise,
                  totalDuePaise: s.totalDuePaise,
                  status: "SCHEDULED"
                }))
              );
              await tx.insert(transactions).values({
                businessId: app.businessId,
                vendorId: app.vendorId,
                entryDate: todayStr,
                type: "LOAN_DISBURSAL",
                paymentMode: "BANK_TRANSFER",
                categoryName: "Loan Disbursal Reserve",
                description: `Net disbursal for ${loanCode} (upfront processing fee deducted)`,
                amountPaise: termsSnapshot.disbursedAmountPaise,
                isHouseholdDraw: false,
                provenance: "CONFIRMED",
                referenceId: loanCode,
                status: "POSTED"
              });
            }
            const [updatedApp] = await tx.update(loanApplications).set({
              status: input.nextStatus,
              reviewedByUserId: req.authUser.id,
              decisionReason: input.decisionReason || app.decisionReason,
              denialReasonCode: input.denialReasonCode || app.denialReasonCode,
              disbursedLoanId,
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq11(loanApplications.id, app.id)).returning();
            await tx.insert(loanStateHistory).values({
              applicationId: app.id,
              loanId: disbursedLoanId,
              fromStatus: app.status,
              toStatus: input.nextStatus,
              actorUserId: req.authUser.id,
              actorRole: req.authUser.role,
              note: input.decisionReason || `Transitioned to ${input.nextStatus}`
            });
            if (vendor) {
              await tx.insert(notifications).values({
                userId: vendor.userId,
                businessId: app.businessId,
                channel: "IN_APP",
                severity: input.nextStatus === "REJECTED" ? "warning" : input.nextStatus === "DISBURSED" || input.nextStatus === "APPROVED" ? "success" : "info",
                title: `Application ${app.applicationCode}: ${input.nextStatus.replace("_", " ")}`,
                message: input.decisionReason || `Status updated by ${req.authUser.fullName}.`,
                status: "DELIVERED",
                actionRoute: "/app/loans"
              });
            }
            await tx.insert(outboxEvents).values({
              eventType: "PAYMENT_RECONCILED",
              aggregateType: "LOAN_APPLICATION",
              aggregateId: app.id,
              payload: { businessId: app.businessId, status: input.nextStatus },
              state: "PENDING"
            });
            return updatedApp;
          });
          invalidateInstitutionLenderCache(instId);
          await triggerOutboxProcessing();
          return res.json({ application: result });
        } catch (err) {
          console.error("PATCH /lender/applications/:id/status error:", err);
          return res.status(500).json({ error: "Failed to update application status." });
        }
      }
    );
    consentLenderAdminRouter.patch(
      "/lender/documents/:id/review",
      requireAuth,
      requireRole("LENDER_OFFICER", "LENDER_ADMIN", "PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const reviewStatus = req.body?.reviewStatus;
          if (reviewStatus !== "VERIFIED" && reviewStatus !== "REJECTED") {
            return res.status(400).json({ error: "reviewStatus must be VERIFIED or REJECTED." });
          }
          const [updated] = await db.update(loanDocuments).set({
            reviewStatus,
            reviewNote: typeof req.body?.reviewNote === "string" ? req.body.reviewNote.slice(0, 200) : null,
            updatedAt: /* @__PURE__ */ new Date()
          }).where(eq11(loanDocuments.id, req.params.id)).returning();
          invalidateInstitutionLenderCache();
          return res.json({ document: updated });
        } catch (err) {
          console.error("PATCH /lender/documents/:id/review error:", err);
          return res.status(500).json({ error: "Failed to review document." });
        }
      }
    );
    consentLenderAdminRouter.get(
      "/lender/reconciliation-queue",
      requireAuth,
      requireRole("LENDER_OFFICER", "LENDER_ADMIN", "PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const instId = await resolveInstitutionForUser(req.authUser.id);
          if (!instId) return res.status(403).json({ error: "Forbidden" });
          const cacheKey = `lender:recon:${instId}`;
          const cached = serverResponseCache.get(cacheKey);
          if (cached) {
            res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
            res.setHeader("X-Cache", "HIT");
            return res.json(cached);
          }
          const instLoans = await db.select().from(loans).where(eq11(loans.institutionId, instId));
          if (instLoans.length === 0) {
            const emptyPayload = { payments: [] };
            serverResponseCache.set(cacheKey, emptyPayload, LENDER_CACHE_TTL_MS, ["lender:all", `inst:${instId}`]);
            res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
            res.setHeader("X-Cache", "MISS");
            return res.json(emptyPayload);
          }
          const loanIds = instLoans.map((l) => l.id);
          const bizIds = Array.from(new Set(instLoans.map((l) => l.businessId)));
          const [pmts, bizRows, schedRows] = await Promise.all([
            db.select().from(payments).where(inArray6(payments.loanId, loanIds)).orderBy(desc5(payments.createdAt)),
            db.select().from(businesses).where(inArray6(businesses.id, bizIds)),
            db.select().from(repaymentSchedules).where(inArray6(repaymentSchedules.loanId, loanIds))
          ]);
          const enriched = pmts.map((p) => {
            const loan = instLoans.find((l) => l.id === p.loanId);
            const biz = bizRows.find((b) => b.id === loan?.businessId);
            const sched = schedRows.find((s) => s.id === p.scheduleId);
            return {
              ...p,
              loanCode: loan?.loanCode || "",
              businessName: biz?.businessName || "",
              installmentNumber: sched?.installmentNumber || null,
              scheduledDuePaise: sched ? sched.totalDuePaise - sched.paidTotalPaise : null
            };
          });
          const payload = { payments: enriched };
          serverResponseCache.set(cacheKey, payload, LENDER_CACHE_TTL_MS, ["lender:all", `inst:${instId}`]);
          res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
          res.setHeader("X-Cache", "MISS");
          return res.json(payload);
        } catch (err) {
          console.error("GET /lender/reconciliation-queue error:", err);
          return res.status(500).json({ error: "Failed to load reconciliation queue." });
        }
      }
    );
    officerResolveSchema = z4.object({
      action: z4.enum(["CONFIRM_EXACT", "ALLOCATE_PARTIAL", "REVERSE_EXCEPTION"]),
      verifiedAmountPaise: z4.number().int().positive().max(5e9).optional(),
      providerReference: z4.string().trim().min(1).max(120).optional(),
      officerNote: z4.string().trim().min(3).max(240)
    });
    RESOLVABLE_PAYMENT_STATUSES = /* @__PURE__ */ new Set(["NEEDS_REVIEW", "VENDOR_REPORTED", "PARTIAL"]);
    HttpStatusError = class extends Error {
      constructor(status, message) {
        super(message);
        this.status = status;
      }
    };
    consentLenderAdminRouter.post(
      "/lender/reconciliation/:paymentId/resolve",
      requireAuth,
      requireRole("LENDER_OFFICER", "LENDER_ADMIN", "PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const parsed = officerResolveSchema.safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({ error: "Valid officer action, integer paise amount, and note are required." });
          }
          const input = parsed.data;
          const instId = await resolveInstitutionForUser(req.authUser.id);
          const outcome = await db.transaction(async (tx) => {
            const [payment] = await tx.select().from(payments).where(eq11(payments.id, req.params.paymentId)).for("update").limit(1);
            if (!payment) throw new HttpStatusError(404, "Payment not found.");
            const [loan] = await tx.select().from(loans).where(eq11(loans.id, payment.loanId)).for("update").limit(1);
            if (!loan) throw new HttpStatusError(404, "Loan not found.");
            if (req.authUser.role !== "PLATFORM_ADMIN" && loan.institutionId !== instId) {
              throw new HttpStatusError(403, "Forbidden: Loan belongs to another institution.");
            }
            if (!RESOLVABLE_PAYMENT_STATUSES.has(payment.status)) {
              throw new HttpStatusError(
                409,
                `Conflict: Payment is already in status ${payment.status} and cannot be resolved again.`
              );
            }
            if (input.action === "REVERSE_EXCEPTION") {
              const existingAllocs = await tx.select().from(paymentAllocations).where(eq11(paymentAllocations.paymentId, payment.id));
              let totalReversedPrincipalPaise = 0;
              if (existingAllocs.length > 0) {
                const allocBySched = /* @__PURE__ */ new Map();
                for (const a of existingAllocs) {
                  totalReversedPrincipalPaise += a.allocatedPrincipalPaise;
                  const cur = allocBySched.get(a.scheduleId) || {
                    fees: 0,
                    interest: 0,
                    principal: 0,
                    total: 0
                  };
                  cur.fees += a.allocatedFeesPaise;
                  cur.interest += a.allocatedInterestPaise;
                  cur.principal += a.allocatedPrincipalPaise;
                  cur.total += a.allocatedTotalPaise;
                  allocBySched.set(a.scheduleId, cur);
                }
                const schedRows = await tx.select().from(repaymentSchedules).where(inArray6(repaymentSchedules.id, [...allocBySched.keys()])).for("update");
                for (const sched of schedRows) {
                  const rev = allocBySched.get(sched.id);
                  const nextFees = Math.max(0, sched.paidFeesPaise - rev.fees);
                  const nextInt = Math.max(0, sched.paidInterestPaise - rev.interest);
                  const nextPrin = Math.max(0, sched.paidPrincipalPaise - rev.principal);
                  const nextTotal = Math.max(0, sched.paidTotalPaise - rev.total);
                  const nextStatus = nextTotal <= 0 ? "SCHEDULED" : nextTotal < sched.totalDuePaise ? "PARTIAL" : "CONFIRMED";
                  await tx.update(repaymentSchedules).set({
                    paidFeesPaise: nextFees,
                    paidInterestPaise: nextInt,
                    paidPrincipalPaise: nextPrin,
                    paidTotalPaise: nextTotal,
                    status: nextStatus,
                    updatedAt: /* @__PURE__ */ new Date()
                  }).where(eq11(repaymentSchedules.id, sched.id));
                }
                await tx.delete(paymentAllocations).where(eq11(paymentAllocations.paymentId, payment.id));
              } else if (payment.scheduleId) {
                const [sched] = await tx.select().from(repaymentSchedules).where(eq11(repaymentSchedules.id, payment.scheduleId)).for("update").limit(1);
                if (sched && sched.paidTotalPaise <= 0) {
                  await tx.update(repaymentSchedules).set({ status: "SCHEDULED", updatedAt: /* @__PURE__ */ new Date() }).where(eq11(repaymentSchedules.id, sched.id));
                }
              }
              if (totalReversedPrincipalPaise > 0 || loan.status === "CLOSED") {
                const restoredOutstanding = Math.min(
                  loan.sanctionedPrincipalPaise,
                  loan.outstandingPrincipalPaise + totalReversedPrincipalPaise
                );
                await tx.update(loans).set({
                  outstandingPrincipalPaise: restoredOutstanding,
                  status: loan.status === "CLOSED" && restoredOutstanding > 0 ? "DISBURSED" : loan.status,
                  closedDate: loan.status === "CLOSED" && restoredOutstanding > 0 ? null : loan.closedDate,
                  updatedAt: /* @__PURE__ */ new Date()
                }).where(eq11(loans.id, loan.id));
              }
              const [reversed] = await tx.update(payments).set({
                status: "REVERSED",
                reconciliationNote: `Officer Reversal: ${input.officerNote}`,
                reconciledByUserId: req.authUser.id,
                reconciledAt: /* @__PURE__ */ new Date(),
                updatedAt: /* @__PURE__ */ new Date()
              }).where(eq11(payments.id, payment.id)).returning();
              const [origCashTx] = await tx.select().from(transactions).where(
                and7(
                  eq11(transactions.referenceId, payment.id),
                  eq11(transactions.type, "LOAN_REPAYMENT"),
                  eq11(transactions.isReversal, false)
                )
              ).limit(1);
              if (origCashTx) {
                await tx.insert(transactions).values({
                  businessId: origCashTx.businessId,
                  vendorId: origCashTx.vendorId,
                  entryDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
                  type: "LOAN_REPAYMENT",
                  paymentMode: origCashTx.paymentMode,
                  categoryName: origCashTx.categoryName,
                  description: `Reversal of payment ${payment.referenceNumber}: ${input.officerNote}`,
                  amountPaise: origCashTx.amountPaise,
                  isHouseholdDraw: false,
                  provenance: "CONFIRMED",
                  isReversal: true,
                  reversedTransactionId: origCashTx.id,
                  referenceId: payment.id,
                  status: "POSTED"
                });
              }
              await tx.insert(auditLogs).values({
                actorUserId: req.authUser.id,
                actorName: req.authUser.fullName,
                actorRole: req.authUser.role,
                action: "OFFICER_PAYMENT_REVERSED",
                entityType: "PAYMENT",
                entityId: payment.id,
                metadata: {
                  officerNote: input.officerNote,
                  reversedPrincipalPaise: totalReversedPrincipalPaise
                }
              });
              return {
                institutionId: loan.institutionId,
                body: { payment: reversed },
                ranOutbox: false
              };
            }
            const verifiedPaise = input.verifiedAmountPaise ?? payment.confirmedAmountPaise ?? null;
            if (input.action === "CONFIRM_EXACT") {
              if (verifiedPaise === null || !Number.isInteger(verifiedPaise) || verifiedPaise <= 0) {
                throw new HttpStatusError(422, "no bank credit; use verifiedAmount");
              }
              if (verifiedPaise < payment.amountPaise) {
                throw new HttpStatusError(
                  422,
                  `Verified bank credit (${verifiedPaise} paise) is less than claimed (${payment.amountPaise} paise); use ALLOCATE_PARTIAL.`
                );
              }
            } else {
              if (verifiedPaise === null || !Number.isInteger(verifiedPaise) || verifiedPaise <= 0 || verifiedPaise >= payment.amountPaise) {
                throw new HttpStatusError(
                  422,
                  `ALLOCATE_PARTIAL requires 0 < verifiedAmountPaise < claimed amountPaise (${payment.amountPaise}).`
                );
              }
            }
            const providerRef = input.providerReference ?? (payment.providerCallbackId ? payment.referenceNumber : "UNVERIFIED-NO-UTR");
            const schedules = await tx.select().from(repaymentSchedules).where(eq11(repaymentSchedules.loanId, loan.id)).orderBy(asc4(repaymentSchedules.installmentNumber)).for("update");
            const openSchedules = schedules.filter((s) => s.status !== "CONFIRMED").map((s) => ({
              id: s.id,
              installmentNumber: s.installmentNumber,
              dueDate: s.dueDate,
              feesRemainingPaise: Math.max(0, s.feesDuePaise - s.paidFeesPaise),
              interestRemainingPaise: Math.max(0, s.interestDuePaise - s.paidInterestPaise),
              principalRemainingPaise: Math.max(0, s.principalDuePaise - s.paidPrincipalPaise)
            }));
            const match = evaluatePaymentMatch({
              existingCallbackIds: [],
              providerCallbackId: `OFFICER-${Date.now()}`,
              reportedReference: payment.referenceNumber,
              providerReference: providerRef,
              reportedAmountPaise: payment.amountPaise,
              confirmedAmountPaise: verifiedPaise,
              openSchedules,
              allowMultiInstallmentAllocation: true
            });
            const finalStatus = input.action === "ALLOCATE_PARTIAL" ? "PARTIAL" : "CONFIRMED";
            const [upd] = await tx.update(payments).set({
              status: finalStatus,
              confirmedAmountPaise: verifiedPaise,
              reconciliationNote: `Officer Reconciled (${finalStatus}): ${input.officerNote}`,
              reconciledByUserId: req.authUser.id,
              reconciledAt: /* @__PURE__ */ new Date(),
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq11(payments.id, payment.id)).returning();
            for (const alloc of match.allocations) {
              await tx.insert(paymentAllocations).values({
                paymentId: payment.id,
                scheduleId: alloc.scheduleId,
                allocatedFeesPaise: alloc.allocatedFeesPaise,
                allocatedInterestPaise: alloc.allocatedInterestPaise,
                allocatedPrincipalPaise: alloc.allocatedPrincipalPaise,
                allocatedTotalPaise: alloc.allocatedTotalPaise
              });
              const origSched = schedules.find((s) => s.id === alloc.scheduleId);
              await tx.update(repaymentSchedules).set({
                paidFeesPaise: origSched.paidFeesPaise + alloc.allocatedFeesPaise,
                paidInterestPaise: origSched.paidInterestPaise + alloc.allocatedInterestPaise,
                paidPrincipalPaise: origSched.paidPrincipalPaise + alloc.allocatedPrincipalPaise,
                paidTotalPaise: origSched.paidTotalPaise + alloc.allocatedTotalPaise,
                status: alloc.resultingScheduleStatus,
                updatedAt: /* @__PURE__ */ new Date()
              }).where(eq11(repaymentSchedules.id, alloc.scheduleId));
            }
            const nextOutstanding = Math.max(
              0,
              loan.outstandingPrincipalPaise - match.totalAllocatedPrincipalPaise
            );
            const refreshed = await tx.select().from(repaymentSchedules).where(eq11(repaymentSchedules.loanId, loan.id));
            const allConfirmed = refreshed.length > 0 && refreshed.every((s) => s.status === "CONFIRMED");
            const shouldClose = nextOutstanding === 0 && allConfirmed;
            await tx.update(loans).set({
              outstandingPrincipalPaise: nextOutstanding,
              status: shouldClose ? "CLOSED" : loan.status,
              closedDate: shouldClose ? (/* @__PURE__ */ new Date()).toISOString().slice(0, 10) : loan.closedDate,
              updatedAt: /* @__PURE__ */ new Date()
            }).where(eq11(loans.id, loan.id));
            await tx.insert(auditLogs).values({
              actorUserId: req.authUser.id,
              actorName: req.authUser.fullName,
              actorRole: req.authUser.role,
              action: `OFFICER_RECONCILIATION_${finalStatus}`,
              entityType: "PAYMENT",
              entityId: payment.id,
              metadata: {
                officerNote: input.officerNote,
                confirmedPaise: verifiedPaise,
                action: input.action,
                providerRef
              }
            });
            await tx.insert(outboxEvents).values({
              eventType: "PAYMENT_RECONCILED",
              aggregateType: "PAYMENT",
              aggregateId: payment.id,
              payload: { businessId: loan.businessId, loanId: loan.id },
              state: "PENDING"
            });
            return {
              institutionId: loan.institutionId,
              body: { payment: upd, match },
              ranOutbox: true
            };
          });
          invalidateInstitutionLenderCache(outcome.institutionId);
          if (outcome.ranOutbox) {
            await triggerOutboxProcessing();
          }
          return res.json(outcome.body);
        } catch (err) {
          if (err instanceof HttpStatusError) {
            return res.status(err.status).json({ error: err.message });
          }
          console.error("POST /lender/reconciliation/:paymentId/resolve error:", err);
          return res.status(500).json({ error: "Failed to resolve payment exception." });
        }
      }
    );
    consentLenderAdminRouter.get(
      "/lender/portfolio-reports",
      requireAuth,
      requireRole("LENDER_OFFICER", "LENDER_ADMIN", "PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const instId = await resolveInstitutionForUser(req.authUser.id);
          if (!instId) return res.status(403).json({ error: "Forbidden" });
          const cacheKey = `lender:portfolio:${instId}`;
          const cached = serverResponseCache.get(cacheKey);
          if (cached) {
            res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
            res.setHeader("X-Cache", "HIT");
            return res.json(cached);
          }
          const instLoans = await db.select().from(loans).where(eq11(loans.institutionId, instId));
          const loanIds = instLoans.map((l) => l.id);
          const bizIds = Array.from(new Set(instLoans.map((l) => l.businessId)));
          const [pmts, scheds, bizRows, instConsents, riskRows] = loanIds.length > 0 ? await Promise.all([
            db.select().from(payments).where(inArray6(payments.loanId, loanIds)),
            db.select().from(repaymentSchedules).where(inArray6(repaymentSchedules.loanId, loanIds)).orderBy(asc4(repaymentSchedules.dueDate)),
            bizIds.length > 0 ? db.select().from(businesses).where(inArray6(businesses.id, bizIds)) : Promise.resolve([]),
            db.select().from(consents).where(eq11(consents.institutionId, instId)).orderBy(desc5(consents.createdAt)),
            bizIds.length > 0 ? db.select().from(riskAssessments).where(inArray6(riskAssessments.businessId, bizIds)).orderBy(desc5(riskAssessments.createdAt)) : Promise.resolve([])
          ]) : [[], [], [], [], []];
          const vendorIds = Array.from(new Set(bizRows.map((b) => b.vendorId)));
          const vendorUsersMap = await loadVendorUsersByVendorId(vendorIds);
          const totalSanctionedPaise = instLoans.reduce((s, l) => s + l.sanctionedPrincipalPaise, 0);
          const totalDisbursedPaise = instLoans.reduce((s, l) => s + l.disbursedAmountPaise, 0);
          const totalOutstandingPaise = instLoans.reduce(
            (s, l) => s + Math.max(0, l.outstandingPrincipalPaise),
            0
          );
          const totalCollectedPaise = pmts.filter((p) => p.status === "CONFIRMED" || p.status === "PARTIAL").reduce((s, p) => s + (p.confirmedAmountPaise || p.amountPaise), 0);
          const confirmedInst = scheds.filter((s) => s.status === "CONFIRMED").length;
          const totalInst = scheds.length;
          const maturedScheds = scheds.filter((s) => daysDiffFromToday(s.dueDate) <= 0);
          const maturedDue = maturedScheds.reduce((s, sc) => s + sc.totalDuePaise, 0);
          const maturedPaid = maturedScheds.reduce((s, sc) => s + sc.paidTotalPaise, 0);
          const collectionEfficiencyPct = maturedDue > 0 ? Math.min(100, Math.round(maturedPaid / maturedDue * 100)) : 100;
          const weightedAprNum = instLoans.reduce(
            (s, l) => s + Number(l.annualInterestRatePct || 0) * Math.max(0, l.outstandingPrincipalPaise),
            0
          );
          const weightedAvgAprPct = totalOutstandingPaise > 0 ? Number((weightedAprNum / totalOutstandingPaise).toFixed(1)) : 0;
          const parBucketsMap = {
            CURRENT: { key: "CURRENT", label: "Current (PAR 0)", loanCount: 0, outstandingPaise: 0 },
            WATCH: { key: "WATCH", label: "Early Watch / Unreconciled", loanCount: 0, outstandingPaise: 0 },
            PAR_1_30: { key: "PAR_1_30", label: "PAR 1\u201330 Days", loanCount: 0, outstandingPaise: 0 },
            PAR_31_PLUS: { key: "PAR_31_PLUS", label: "PAR 31+ Days", loanCount: 0, outstandingPaise: 0 }
          };
          const sectorMap = /* @__PURE__ */ new Map();
          let parAtRiskPaise = 0;
          const enrichedLoans = instLoans.map((loan) => {
            const biz = bizRows.find((b) => b.id === loan.businessId);
            const vendorUser = biz ? vendorUsersMap.get(biz.vendorId) : void 0;
            const loanScheds = scheds.filter((s) => s.loanId === loan.id);
            const loanPmts = pmts.filter((p) => p.loanId === loan.id);
            const nextOpen = loanScheds.find((s) => s.status !== "CONFIRMED");
            const parDays = loanScheds.filter(
              (s) => s.status !== "CONFIRMED" && s.paidTotalPaise < s.totalDuePaise && daysDiffFromToday(s.dueDate) < 0
            ).reduce((maxD, s) => Math.max(maxD, Math.abs(daysDiffFromToday(s.dueDate))), 0);
            const hasOpenException = loanPmts.some(
              (p) => p.status === "NEEDS_REVIEW" || p.status === "VENDOR_REPORTED"
            );
            const activeConsent = instConsents.find(
              (c) => c.businessId === loan.businessId && !c.revokedAt && c.expiresAt.getTime() > Date.now()
            );
            const latestRisk = riskRows.find((r) => r.businessId === loan.businessId);
            const readinessLevel = !activeConsent ? "CONSENT_LOCKED" : (activeConsent.allowedScopes || []).includes("READINESS_STATUS") ? latestRisk?.readinessLevel || "INSUFFICIENT_DATA" : "INSUFFICIENT_DATA";
            const outPaise = Math.max(0, loan.outstandingPrincipalPaise);
            if (parDays >= 31) {
              parBucketsMap.PAR_31_PLUS.loanCount += 1;
              parBucketsMap.PAR_31_PLUS.outstandingPaise += outPaise;
              parAtRiskPaise += outPaise;
            } else if (parDays >= 1) {
              parBucketsMap.PAR_1_30.loanCount += 1;
              parBucketsMap.PAR_1_30.outstandingPaise += outPaise;
              parAtRiskPaise += outPaise;
            } else if (hasOpenException || readinessLevel === "ATTENTION" || readinessLevel === "POTENTIAL_SHORTFALL") {
              parBucketsMap.WATCH.loanCount += 1;
              parBucketsMap.WATCH.outstandingPaise += outPaise;
            } else {
              parBucketsMap.CURRENT.loanCount += 1;
              parBucketsMap.CURRENT.outstandingPaise += outPaise;
            }
            const sectorName = biz?.businessType || "Micro-Enterprise";
            const sec = sectorMap.get(sectorName) || {
              sector: sectorName,
              borrowerIds: /* @__PURE__ */ new Set(),
              loanCount: 0,
              sanctionedPaise: 0,
              outstandingPaise: 0,
              atRiskCount: 0
            };
            sec.borrowerIds.add(loan.businessId);
            sec.loanCount += 1;
            sec.sanctionedPaise += loan.sanctionedPrincipalPaise;
            sec.outstandingPaise += outPaise;
            if (parDays > 0 || readinessLevel === "POTENTIAL_SHORTFALL" || readinessLevel === "ATTENTION") {
              sec.atRiskCount += 1;
            }
            sectorMap.set(sectorName, sec);
            const repaidPaise = Math.max(0, loan.sanctionedPrincipalPaise - outPaise);
            const repaidPct = loan.sanctionedPrincipalPaise > 0 ? Math.min(100, Math.round(repaidPaise / loan.sanctionedPrincipalPaise * 100)) : 0;
            return {
              ...loan,
              businessName: biz?.businessName || "Borrower",
              vendorName: vendorUser?.fullName || "Vendor",
              businessType: sectorName,
              location: biz?.location || "",
              repaidPct,
              nextDueDate: nextOpen?.dueDate || null,
              nextDuePaise: nextOpen ? Math.max(0, nextOpen.totalDuePaise - nextOpen.paidTotalPaise) : 0,
              readinessLevel,
              readinessLabel: readinessLabelFor(readinessLevel),
              parDays
            };
          });
          const parBuckets = Object.values(parBucketsMap).map((b) => ({
            ...b,
            sharePct: totalOutstandingPaise > 0 ? Math.round(b.outstandingPaise / totalOutstandingPaise * 100) : 0
          }));
          const sectorExposure = Array.from(sectorMap.values()).map((s) => ({
            sector: s.sector,
            borrowerCount: s.borrowerIds.size,
            loanCount: s.loanCount,
            sanctionedPaise: s.sanctionedPaise,
            outstandingPaise: s.outstandingPaise,
            sharePct: totalOutstandingPaise > 0 ? Math.round(s.outstandingPaise / totalOutstandingPaise * 100) : 0,
            atRiskCount: s.atRiskCount
          })).sort((a, b) => b.outstandingPaise - a.outstandingPaise);
          const parRatePct = totalOutstandingPaise > 0 ? Number((parAtRiskPaise / totalOutstandingPaise * 100).toFixed(1)) : 0;
          const payload = {
            generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
            totals: {
              loansCount: instLoans.length,
              totalSanctionedPaise,
              totalDisbursedPaise,
              totalOutstandingPaise,
              totalCollectedPaise,
              repaymentCompletionPct: totalInst > 0 ? Math.round(confirmedInst / totalInst * 100) : 0,
              collectionEfficiencyPct,
              parAtRiskPaise,
              parRatePct,
              weightedAvgAprPct,
              exceptionsOpenCount: pmts.filter((p) => p.status === "NEEDS_REVIEW").length
            },
            parBuckets,
            sectorExposure,
            loans: enrichedLoans
          };
          serverResponseCache.set(cacheKey, payload, LENDER_CACHE_TTL_MS, ["lender:all", `inst:${instId}`]);
          res.setHeader("Cache-Control", LENDER_CACHE_HEADER);
          res.setHeader("X-Cache", "MISS");
          return res.json(payload);
        } catch (err) {
          console.error("GET /lender/portfolio-reports error:", err);
          return res.status(500).json({ error: "Failed to load portfolio reports." });
        }
      }
    );
    consentLenderAdminRouter.get(
      "/admin/overview",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (_req, res) => {
        try {
          const [
            allUsers,
            allInsts,
            allLoans,
            allApps,
            allTickets,
            allOutbox,
            recentLogs,
            dbAllowedAdmins
          ] = await Promise.all([
            db.select({ id: users.id, role: users.role, status: users.status, isDemo: users.isDemo }).from(users),
            db.select({ id: institutions.id, status: institutions.status }).from(institutions),
            db.select({ id: loans.id, status: loans.status, outstandingPrincipalPaise: loans.outstandingPrincipalPaise }).from(loans),
            db.select({ id: loanApplications.id, status: loanApplications.status }).from(loanApplications),
            db.select({ id: supportTickets.id, status: supportTickets.status, priority: supportTickets.priority }).from(supportTickets),
            db.select({ id: outboxEvents.id, state: outboxEvents.state }).from(outboxEvents),
            db.select().from(auditLogs).orderBy(desc5(auditLogs.createdAt)).limit(25),
            db.select().from(authorizedAdmins).where(eq11(authorizedAdmins.isActive, true))
          ]);
          return res.json({
            generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
            kpis: {
              usersTotal: allUsers.length,
              realUsersCount: allUsers.filter((u) => !u.isDemo).length,
              vendorsCount: allUsers.filter((u) => u.role === "VENDOR").length,
              lendersCount: allUsers.filter((u) => u.role === "LENDER_OFFICER" || u.role === "LENDER_ADMIN").length,
              adminsCount: allUsers.filter((u) => u.role === "PLATFORM_ADMIN").length,
              suspendedUsersCount: allUsers.filter((u) => u.status === "SUSPENDED").length,
              institutionsActive: allInsts.filter((i) => i.status === "ACTIVE").length,
              institutionsTotal: allInsts.length,
              loansDisbursed: allLoans.filter((l) => l.status === "DISBURSED").length,
              outstandingPortfolioPaise: allLoans.filter((l) => l.status === "DISBURSED").reduce((acc, l) => acc + l.outstandingPrincipalPaise, 0),
              applicationsOpen: allApps.filter((a) => !["APPROVED", "REJECTED", "DISBURSED"].includes(a.status)).length,
              ticketsOpen: allTickets.filter((t) => t.status !== "RESOLVED").length,
              ticketsHighPriority: allTickets.filter((t) => t.status !== "RESOLVED" && t.priority === "HIGH").length,
              outboxPending: allOutbox.filter((o) => o.state === "PENDING").length,
              outboxFailed: allOutbox.filter((o) => o.state === "FAILED").length,
              privilegedEventsCount: recentLogs.filter((l) => l.isPrivilegedAccess).length
            },
            recentAuditLogs: recentLogs,
            databaseDiagnostics: getDatabaseDiagnostics(),
            securityConfig: {
              keyAuthEnabled: isAdminAccessKeyConfigured(),
              envAllowedEmails: getEnvAuthorizedAdminEmails(),
              dbAllowedCount: dbAllowedAdmins.length
            }
          });
        } catch (err) {
          console.error("GET /admin/overview error:", err);
          return res.status(500).json({ error: "Failed to load admin overview." });
        }
      }
    );
    consentLenderAdminRouter.get(
      "/admin/institutions",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (_req, res) => {
        try {
          const [instRows, prodRows, memberRows, userRows] = await Promise.all([
            db.select().from(institutions).orderBy(desc5(institutions.createdAt)),
            db.select().from(loanProducts),
            db.select().from(institutionMembers),
            db.select({ id: users.id, fullName: users.fullName, email: users.email, mobile: users.mobile, role: users.role }).from(users)
          ]);
          const userMap = new Map(userRows.map((u) => [u.id, u]));
          return res.json({
            institutions: instRows.map((i) => {
              const products = prodRows.filter((p) => p.institutionId === i.id);
              const members = memberRows.filter((m) => m.institutionId === i.id).map((m) => ({
                ...m,
                user: userMap.get(m.userId) || null
              }));
              return {
                ...i,
                productsCount: products.length,
                staffCount: members.length,
                products,
                members
              };
            })
          });
        } catch (err) {
          console.error("GET /admin/institutions error:", err);
          return res.status(500).json({ error: "Failed to load institutions." });
        }
      }
    );
    createInstProductSchema = z4.object({
      name: z4.string().trim().min(3).max(120),
      loanStructure: z4.enum(["MICROLOAN", "WORKING_CAPITAL_LINE", "EQUIPMENT"]).default("MICROLOAN"),
      minAmountRupees: z4.number().positive().max(1e7),
      maxAmountRupees: z4.number().positive().max(5e7),
      annualInterestRatePct: z4.number().min(0).max(48),
      processingFeePct: z4.number().min(0).max(10).default(2),
      minTenureMonths: z4.number().int().min(1).max(60).default(3),
      maxTenureMonths: z4.number().int().min(1).max(60).default(24)
    });
    consentLenderAdminRouter.post(
      "/admin/institutions/:id/products",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const parsed = createInstProductSchema.safeParse(req.body);
          if (!parsed.success || parsed.data.maxAmountRupees < parsed.data.minAmountRupees) {
            return res.status(400).json({ error: "Valid product bounds and rates are required." });
          }
          const d = parsed.data;
          const [created] = await db.insert(loanProducts).values({
            institutionId: req.params.id,
            name: d.name,
            loanStructure: d.loanStructure,
            minAmountPaise: rupeesToPaise(d.minAmountRupees),
            maxAmountPaise: rupeesToPaise(d.maxAmountRupees),
            annualInterestRatePct: d.annualInterestRatePct.toFixed(2),
            processingFeePct: d.processingFeePct.toFixed(2),
            minTenureMonths: d.minTenureMonths,
            maxTenureMonths: Math.max(d.minTenureMonths, d.maxTenureMonths),
            isActive: true
          }).returning();
          await db.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "LOAN_PRODUCT_CREATED",
            entityType: "LOAN_PRODUCT",
            entityId: created.id,
            metadata: { institutionId: req.params.id, name: created.name }
          });
          serverResponseCache.invalidateTag("institutions:public");
          return res.status(201).json({ product: created });
        } catch (err) {
          console.error("POST /admin/institutions/:id/products error:", err);
          return res.status(500).json({ error: "Failed to add loan product." });
        }
      }
    );
    consentLenderAdminRouter.patch(
      "/admin/products/:productId",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const isActive = typeof req.body?.isActive === "boolean" ? req.body.isActive : void 0;
          if (isActive === void 0) {
            return res.status(400).json({ error: "isActive boolean is required." });
          }
          const [updated] = await db.update(loanProducts).set({ isActive, updatedAt: /* @__PURE__ */ new Date() }).where(eq11(loanProducts.id, req.params.productId)).returning();
          serverResponseCache.invalidateTag("institutions:public");
          return res.json({ product: updated });
        } catch (err) {
          console.error("PATCH /admin/products/:productId error:", err);
          return res.status(500).json({ error: "Failed to update loan product." });
        }
      }
    );
    assignStaffSchema = z4.object({
      userId: z4.string().uuid(),
      designation: z4.string().trim().min(2).max(80).default("Credit Officer"),
      memberRole: z4.enum(["LENDER_OFFICER", "LENDER_ADMIN"]).default("LENDER_OFFICER")
    });
    consentLenderAdminRouter.post(
      "/admin/institutions/:id/members",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const parsed = assignStaffSchema.safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({ error: "Valid userId and designation are required." });
          }
          const [targetUser] = await db.select().from(users).where(eq11(users.id, parsed.data.userId)).limit(1);
          if (!targetUser) return res.status(404).json({ error: "User not found." });
          await db.insert(institutionMembers).values({
            institutionId: req.params.id,
            userId: targetUser.id,
            designation: parsed.data.designation,
            memberRole: parsed.data.memberRole,
            badgeCode: "LND"
          }).onConflictDoUpdate({
            target: [institutionMembers.institutionId, institutionMembers.userId],
            set: {
              designation: parsed.data.designation,
              memberRole: parsed.data.memberRole,
              updatedAt: /* @__PURE__ */ new Date()
            }
          });
          if (targetUser.role === "VENDOR") {
            await db.update(users).set({ role: parsed.data.memberRole, updatedAt: /* @__PURE__ */ new Date() }).where(eq11(users.id, targetUser.id));
          }
          serverResponseCache.invalidateTag(`user:${targetUser.id}`);
          await db.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "INSTITUTION_STAFF_ASSIGNED",
            entityType: "INSTITUTION",
            entityId: req.params.id,
            metadata: { userId: targetUser.id, email: targetUser.email, memberRole: parsed.data.memberRole }
          });
          return res.status(201).json({ ok: true });
        } catch (err) {
          console.error("POST /admin/institutions/:id/members error:", err);
          return res.status(500).json({ error: "Failed to assign institution member." });
        }
      }
    );
    consentLenderAdminRouter.delete(
      "/admin/institutions/:id/members/:memberId",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const [removed] = await db.delete(institutionMembers).where(
            and7(
              eq11(institutionMembers.institutionId, req.params.id),
              eq11(institutionMembers.id, req.params.memberId)
            )
          ).returning();
          if (removed) {
            serverResponseCache.invalidateTag(`user:${removed.userId}`);
          }
          return res.json({ ok: true });
        } catch (err) {
          console.error("DELETE /admin/institutions/:id/members/:memberId error:", err);
          return res.status(500).json({ error: "Failed to remove institution member." });
        }
      }
    );
    createInstSchema = z4.object({
      name: z4.string().trim().min(3).max(120),
      registrationCode: z4.string().trim().min(3).max(60),
      location: z4.string().trim().min(2).max(120)
    });
    consentLenderAdminRouter.post(
      "/admin/institutions",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const parsed = createInstSchema.safeParse(req.body);
          if (!parsed.success) return res.status(400).json({ error: "Invalid institution details." });
          const created = await db.transaction(async (tx) => {
            const [inst] = await tx.insert(institutions).values({
              name: parsed.data.name,
              registrationCode: parsed.data.registrationCode,
              location: parsed.data.location,
              status: "ACTIVE"
            }).returning();
            await tx.insert(auditLogs).values({
              actorUserId: req.authUser.id,
              actorName: req.authUser.fullName,
              actorRole: req.authUser.role,
              action: "INSTITUTION_ONBOARDED",
              entityType: "INSTITUTION",
              entityId: inst.id,
              metadata: { name: inst.name, registrationCode: inst.registrationCode }
            });
            return inst;
          });
          serverResponseCache.invalidateTag("institutions:public");
          return res.status(201).json({ institution: created });
        } catch (err) {
          console.error("POST /admin/institutions error:", err);
          return res.status(500).json({ error: "Failed to create institution." });
        }
      }
    );
    consentLenderAdminRouter.patch(
      "/admin/institutions/:id/status",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const status = req.body?.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE";
          const [updated] = await db.update(institutions).set({ status, updatedAt: /* @__PURE__ */ new Date() }).where(eq11(institutions.id, req.params.id)).returning();
          await db.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: `INSTITUTION_${status}`,
            entityType: "INSTITUTION",
            entityId: req.params.id
          });
          serverResponseCache.invalidateTag("institutions:public");
          return res.json({ institution: updated });
        } catch (err) {
          console.error("PATCH /admin/institutions/:id/status error:", err);
          return res.status(500).json({ error: "Failed to update institution status." });
        }
      }
    );
    consentLenderAdminRouter.get(
      "/admin/users",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (_req, res) => {
        try {
          const rows = await db.select({
            id: users.id,
            firebaseUid: users.firebaseUid,
            username: users.username,
            email: users.email,
            mobile: users.mobile,
            fullName: users.fullName,
            role: users.role,
            status: users.status,
            language: users.language,
            isDemo: users.isDemo,
            createdAt: users.createdAt,
            updatedAt: users.updatedAt
          }).from(users).orderBy(desc5(users.createdAt)).limit(100);
          return res.json({ users: rows });
        } catch (err) {
          console.error("GET /admin/users error:", err);
          return res.status(500).json({ error: "Failed to load users." });
        }
      }
    );
    consentLenderAdminRouter.patch(
      "/admin/users/:id",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const role = req.body?.role;
          const status = req.body?.status;
          const allowedRoles = ["VENDOR", "LENDER_OFFICER", "LENDER_ADMIN", "PLATFORM_ADMIN"];
          const allowedStatuses = ["ACTIVE", "SUSPENDED"];
          if (req.params.id === req.authUser.id && (role && role !== "PLATFORM_ADMIN" || status === "SUSPENDED")) {
            return res.status(400).json({
              error: "Safety lock: You cannot demote or suspend your own active Platform Admin session."
            });
          }
          const [existingTarget] = await db.select().from(users).where(eq11(users.id, req.params.id)).limit(1);
          if (!existingTarget) {
            return res.status(404).json({ error: "User not found." });
          }
          const patch = { updatedAt: /* @__PURE__ */ new Date() };
          if (allowedRoles.includes(role)) patch.role = role;
          if (allowedStatuses.includes(status)) patch.status = status;
          const [updated] = await db.update(users).set(patch).where(eq11(users.id, req.params.id)).returning();
          if (existingTarget.email) {
            const normalizedEmail = normalizeAdminEmail(existingTarget.email);
            if (role === "PLATFORM_ADMIN" && normalizedEmail.includes("@")) {
              await db.insert(authorizedAdmins).values({
                email: normalizedEmail,
                fullName: existingTarget.fullName,
                note: `Granted by ${req.authUser.fullName}`,
                isActive: true,
                addedByUserId: req.authUser.id
              }).onConflictDoUpdate({
                target: authorizedAdmins.email,
                set: { isActive: true, updatedAt: /* @__PURE__ */ new Date() }
              });
            } else if (role && role !== "PLATFORM_ADMIN") {
              await db.update(authorizedAdmins).set({ isActive: false, updatedAt: /* @__PURE__ */ new Date() }).where(eq11(authorizedAdmins.email, normalizedEmail));
            }
          }
          serverResponseCache.invalidateTag(`user:${req.params.id}`);
          await db.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "USER_ROLE_OR_STATUS_UPDATED",
            entityType: "USER",
            entityId: req.params.id,
            isPrivilegedAccess: role === "PLATFORM_ADMIN" || existingTarget.role === "PLATFORM_ADMIN",
            metadata: { previousRole: existingTarget.role, role, status }
          });
          const { passwordHash: _omitPasswordHash, ...safeUser } = updated;
          return res.json({ user: safeUser });
        } catch (err) {
          console.error("PATCH /admin/users/:id error:", err);
          return res.status(500).json({ error: "Failed to update user." });
        }
      }
    );
    consentLenderAdminRouter.get(
      "/admin/authorized-admins",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (_req, res) => {
        try {
          const dbAdmins = await db.select().from(authorizedAdmins).orderBy(desc5(authorizedAdmins.createdAt));
          return res.json({
            envAllowedEmails: getEnvAuthorizedAdminEmails(),
            authorizedAdmins: dbAdmins,
            keyAuthEnabled: isAdminAccessKeyConfigured()
          });
        } catch (err) {
          console.error("GET /admin/authorized-admins error:", err);
          return res.status(500).json({ error: "Failed to load authorized admin allowlist." });
        }
      }
    );
    addAuthorizedAdminSchema = z4.object({
      email: z4.string().trim().email(),
      fullName: z4.string().trim().min(2).max(120).optional(),
      note: z4.string().trim().max(200).optional()
    });
    consentLenderAdminRouter.post(
      "/admin/authorized-admins",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const parsed = addAuthorizedAdminSchema.safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({ error: "Valid administrator email is required." });
          }
          const email = normalizeAdminEmail(parsed.data.email);
          const [row] = await db.insert(authorizedAdmins).values({
            email,
            fullName: parsed.data.fullName || email.split("@")[0],
            note: parsed.data.note || "Authorized via Admin Console",
            isActive: true,
            addedByUserId: req.authUser.id
          }).onConflictDoUpdate({
            target: authorizedAdmins.email,
            set: {
              fullName: parsed.data.fullName || email.split("@")[0],
              note: parsed.data.note || "Re-authorized via Admin Console",
              isActive: true,
              updatedAt: /* @__PURE__ */ new Date()
            }
          }).returning();
          await db.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "AUTHORIZED_ADMIN_ADDED",
            entityType: "SECURITY",
            entityId: email,
            isPrivilegedAccess: true,
            privilegedReason: "Added email to Platform Admin allowlist"
          });
          return res.status(201).json({ authorizedAdmin: row });
        } catch (err) {
          console.error("POST /admin/authorized-admins error:", err);
          return res.status(500).json({ error: "Failed to add authorized admin." });
        }
      }
    );
    consentLenderAdminRouter.delete(
      "/admin/authorized-admins/:id",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const [target] = await db.select().from(authorizedAdmins).where(eq11(authorizedAdmins.id, req.params.id)).limit(1);
          if (!target) return res.status(404).json({ error: "Allowlist entry not found." });
          if (req.authUser.email && normalizeAdminEmail(req.authUser.email) === normalizeAdminEmail(target.email)) {
            return res.status(400).json({
              error: "Safety lock: Cannot revoke your own currently signed-in admin email."
            });
          }
          await db.update(authorizedAdmins).set({ isActive: false, updatedAt: /* @__PURE__ */ new Date() }).where(eq11(authorizedAdmins.id, target.id));
          await db.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "AUTHORIZED_ADMIN_REVOKED",
            entityType: "SECURITY",
            entityId: target.email,
            isPrivilegedAccess: true,
            privilegedReason: "Revoked email from Platform Admin allowlist"
          });
          return res.json({ ok: true });
        } catch (err) {
          console.error("DELETE /admin/authorized-admins/:id error:", err);
          return res.status(500).json({ error: "Failed to revoke authorized admin." });
        }
      }
    );
    consentLenderAdminRouter.get(
      "/admin/support-tickets",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (_req, res) => {
        try {
          const rows = await db.select().from(supportTickets).orderBy(desc5(supportTickets.createdAt)).limit(50);
          return res.json({ tickets: rows });
        } catch (err) {
          console.error("GET /admin/support-tickets error:", err);
          return res.status(500).json({ error: "Failed to load support tickets." });
        }
      }
    );
    consentLenderAdminRouter.patch(
      "/admin/support-tickets/:id",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const status = ["OPEN", "IN_PROGRESS", "RESOLVED"].includes(req.body?.status) ? req.body.status : "RESOLVED";
          const resolutionNote = typeof req.body?.resolutionNote === "string" ? req.body.resolutionNote.slice(0, 240) : "";
          const [updated] = await db.update(supportTickets).set({
            status,
            resolutionNote,
            assignedAdminId: req.authUser.id,
            updatedAt: /* @__PURE__ */ new Date()
          }).where(eq11(supportTickets.id, req.params.id)).returning();
          await db.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "SUPPORT_TICKET_UPDATED",
            entityType: "SUPPORT_TICKET",
            entityId: req.params.id,
            metadata: { status, resolutionNote }
          });
          return res.json({ ticket: updated });
        } catch (err) {
          console.error("PATCH /admin/support-tickets/:id error:", err);
          return res.status(500).json({ error: "Failed to update ticket." });
        }
      }
    );
    consentLenderAdminRouter.get(
      "/admin/audit-logs",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (_req, res) => {
        try {
          const [logs, outboxRows, accessEvents] = await Promise.all([
            db.select().from(auditLogs).orderBy(desc5(auditLogs.createdAt)).limit(80),
            db.select().from(outboxEvents).orderBy(desc5(outboxEvents.createdAt)).limit(40),
            db.select().from(consentAccessEvents).orderBy(desc5(consentAccessEvents.createdAt)).limit(40)
          ]);
          return res.json({ auditLogs: logs, outboxEvents: outboxRows, consentAccessEvents: accessEvents });
        } catch (err) {
          console.error("GET /admin/audit-logs error:", err);
          return res.status(500).json({ error: "Failed to load audit logs." });
        }
      }
    );
    privilegedAccessSchema = z4.object({
      supportTicketId: z4.string().trim().min(3).max(80),
      justificationReason: z4.string().trim().min(10).max(240)
    });
    consentLenderAdminRouter.post(
      "/admin/privileged-access",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          const parsed = privilegedAccessSchema.safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({
              error: "Privileged access requires a support reference and a detailed justification (min 10 chars)."
            });
          }
          const grantExpiresAt = new Date(Date.now() + 15 * 60 * 1e3).toISOString();
          const [auditEntry] = await db.insert(auditLogs).values({
            actorUserId: req.authUser.id,
            actorName: req.authUser.fullName,
            actorRole: req.authUser.role,
            action: "CONTROLLED_PRIVILEGED_ACCESS_GRANTED",
            entityType: "PLATFORM_SUPPORT",
            entityId: parsed.data.supportTicketId,
            isPrivilegedAccess: true,
            privilegedReason: parsed.data.justificationReason,
            metadata: { grantExpiresAt, scope: "READ_ONLY_DIAGNOSTICS" }
          }).returning();
          const [recentSummaries, bizRows] = await Promise.all([
            db.select().from(financialSummaries).orderBy(desc5(financialSummaries.calculatedAt)).limit(12),
            db.select({ id: businesses.id, businessName: businesses.businessName, location: businesses.location }).from(businesses)
          ]);
          const bizMap = new Map(bizRows.map((b) => [b.id, b]));
          return res.status(201).json({
            auditEntry,
            grantExpiresAt,
            diagnosticSnapshot: recentSummaries.map((s) => ({
              ...s,
              businessName: bizMap.get(s.businessId)?.businessName || "Unmapped Business",
              businessLocation: bizMap.get(s.businessId)?.location || ""
            }))
          });
        } catch (err) {
          console.error("POST /admin/privileged-access error:", err);
          return res.status(500).json({ error: "Failed to open privileged access session." });
        }
      }
    );
    consentLenderAdminRouter.post(
      "/admin/outbox/process",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (_req, res) => {
        try {
          const result = await processOutboxBatchOnce();
          return res.json(result);
        } catch (err) {
          console.error("POST /admin/outbox/process error:", err);
          return res.status(500).json({ error: "Outbox processing failed." });
        }
      }
    );
    consentLenderAdminRouter.post(
      "/admin/demo-data/reset",
      requireAuth,
      requireRole("PLATFORM_ADMIN"),
      async (req, res) => {
        try {
          await resetDemoData();
          consentedSummaryCache.clear();
          serverResponseCache.clear();
          return res.json({
            status: "RESET_COMPLETE",
            message: "Demo workspaces cleanly reset to baseline seed state (real user accounts preserved).",
            resetBy: req.authUser.fullName
          });
        } catch (err) {
          console.error("POST /admin/demo-data/reset error:", err);
          return res.status(500).json({ error: "Failed to reset demo data." });
        }
      }
    );
  }
});

// src/server/app.ts
var app_exports = {};
__export(app_exports, {
  configureApiRoutes: () => configureApiRoutes,
  createApiApp: () => createApiApp,
  httpCompressionMiddleware: () => httpCompressionMiddleware
});
import express5 from "express";
import zlib from "node:zlib";
function httpCompressionMiddleware(req, res, next) {
  if (req.method === "HEAD") return next();
  const acceptEncoding = String(req.headers["accept-encoding"] || "");
  const useBr = /\bbr\b/i.test(acceptEncoding);
  const useGzip = !useBr && /\bgzip\b/i.test(acceptEncoding);
  if (!useBr && !useGzip) return next();
  const origSend = res.send.bind(res);
  res.send = function compressedSend(body) {
    if (res.headersSent || res.getHeader("Content-Encoding")) {
      return origSend(body);
    }
    const contentType = String(res.getHeader("Content-Type") || "");
    const buf = Buffer.isBuffer(body) ? body : typeof body === "string" ? Buffer.from(body) : body !== null && typeof body === "object" ? Buffer.from(JSON.stringify(body)) : null;
    if (!buf || buf.length < 1024) {
      return origSend(body);
    }
    const effectiveType = contentType || (typeof body === "object" && !Buffer.isBuffer(body) ? "application/json" : "");
    if (effectiveType && !COMPRESSIBLE_RE.test(effectiveType)) {
      return origSend(body);
    }
    try {
      const compressed = useBr ? zlib.brotliCompressSync(buf, {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 }
      }) : zlib.gzipSync(buf, { level: 6 });
      res.setHeader("Content-Encoding", useBr ? "br" : "gzip");
      res.setHeader("Vary", "Accept-Encoding");
      res.setHeader("Content-Length", String(compressed.length));
      if (!contentType && typeof body === "object" && !Buffer.isBuffer(body)) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
      }
      return origSend(compressed);
    } catch {
      return origSend(body);
    }
  };
  return next();
}
function configureApiRoutes(app) {
  app.disable("x-powered-by");
  app.set("etag", "strong");
  app.set("trust proxy", 1);
  app.use(httpCompressionMiddleware);
  const jsonParser = express5.json({ limit: "4mb" });
  app.use((req, res, next) => {
    const maybePreparsed = req;
    if (req.method !== "GET" && req.method !== "HEAD" && maybePreparsed.readableEnded && maybePreparsed.body !== void 0) {
      if (typeof maybePreparsed.body === "string") {
        try {
          maybePreparsed.body = JSON.parse(maybePreparsed.body);
        } catch {
        }
      }
      return next();
    }
    return jsonParser(req, res, next);
  });
  app.get("/api/v1/health", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.query.deep === "1") {
      const health = await checkDbHealth();
      return res.status(health.ok ? 200 : 503).json({
        status: health.ok ? "ok" : "degraded",
        service: "samriddhi-modular-monolith",
        version: "v1",
        runtime: process.env.VERCEL ? "vercel-serverless" : "node-server",
        database: health.diagnostics
      });
    }
    return res.json({
      status: "ok",
      service: "samriddhi-modular-monolith",
      version: "v1",
      runtime: process.env.VERCEL ? "vercel-serverless" : "node-server",
      database: getDatabaseDiagnostics()
    });
  });
  app.use("/api/v1", async (_req, res, next) => {
    try {
      await ensureDatabaseReady();
      return next();
    } catch (err) {
      console.error("Database initialization error:", err);
      return res.status(503).json({
        error: "Database service unavailable. Verify PostgreSQL connection settings.",
        details: err instanceof Error ? err.message : String(err)
      });
    }
  });
  app.use("/api/v1", authAndBusinessRouter);
  app.use("/api/v1", cashbookAndPlansRouter);
  app.use("/api/v1", loansAndPaymentsRouter);
  app.use("/api/v1", consentLenderAdminRouter);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (req.path.startsWith("/api")) {
      console.error("Unhandled API error:", err);
      return res.status(500).json({ error: "Internal server error." });
    }
    return next(err);
  });
  return app;
}
function createApiApp() {
  const app = express5();
  return configureApiRoutes(app);
}
var COMPRESSIBLE_RE;
var init_app = __esm({
  "src/server/app.ts"() {
    init_db();
    init_authAndBusiness();
    init_cashbookAndPlans();
    init_loansAndPayments();
    init_consentLenderAdmin();
    COMPRESSIBLE_RE = /^(text\/|application\/(json|javascript|xml|manifest\+json)|image\/svg\+xml)/i;
  }
});

// src/server/vercel.ts
var cachedApp = null;
async function getApp() {
  if (!cachedApp) {
    const { createApiApp: createApiApp2 } = await Promise.resolve().then(() => (init_app(), app_exports));
    cachedApp = createApiApp2();
  }
  return cachedApp;
}
async function handler(req, res) {
  try {
    const app = await getApp();
    if (res.writableFinished) return;
    await new Promise((resolve, reject) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      res.once("finish", done);
      res.once("close", done);
      app(
        req,
        res,
        (err) => {
          if (err) {
            if (!settled) {
              settled = true;
              reject(err);
            }
            return;
          }
          done();
        }
      );
    });
  } catch (err) {
    console.error("Vercel serverless handler error:", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(
        JSON.stringify({
          error: "Serverless function invocation failed.",
          details: err instanceof Error ? err.message : String(err)
        })
      );
    }
  }
}
export {
  handler as default
};
