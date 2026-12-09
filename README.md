# Samriddhi Loan Management

MSME cashbook, 3-scenario repayment readiness forecasting, and consent-gated microloan platform built with React 19, Vite, Express, Drizzle ORM, and PostgreSQL (with local PGlite fallback).

## Database & Environment Variables

### Production (Vercel / Hosted Node)
Set `DATABASE_URL` (or `POSTGRES_URL`) in Vercel Project Environment Variables to a hosted PostgreSQL database (Neon, Supabase, etc.). Without `DATABASE_URL`, serverless deployments fall back to `pglite_vercel_ephemeral`, which resets on cold starts and is not shared across instances.

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes (Production) | PostgreSQL connection string (`postgresql://...`). |
| `SESSION_SIGNING_SECRET` | Recommended | >=16 char HMAC secret for session cookies/tokens. |
| `VAULT_SIGNING_SECRET` | Recommended | >=16 char HMAC secret for signed vault download URLs. |
| `ADMIN_ACCESS_KEY` | Optional | Passkey for `/admin/login`. |
| `ADMIN_ALLOWED_EMAILS` | Optional | Comma-separated allowlisted admin emails for Google SSO. |
| `FIREBASE_PROJECT_ID` | Optional | Overrides `firebase-applet-config.json` project ID. |

### Schema Push & Idempotent Seed

```bash
npm run db:push && npm run db:seed
```

Both commands are idempotent and safe to re-run against an existing PostgreSQL database.
