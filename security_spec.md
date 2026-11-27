# Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Identity Ownership Invariant**: Every document in `/users/{userId}`, `/vendors/{vendorId}`, `/businesses/{businessId}`, `/institutions/{institutionId}`, `/institution_members/{memberId}`, `/transactions/{transactionId}`, `/loans/{loanId}`, `/repayment_schedules/{scheduleId}`, `/consents/{consentId}`, and `/audit_logs/{logId}` must have `userId == request.auth.uid` on creation, and `userId` is strictly immutable on updates.
2. **PII Isolation Invariant**: `/users/{userId}` contains PII (`mobileNumber`, `email`) and may only be read (`get`/`list`) or written by its owner (`userId == request.auth.uid`). Blanket `isSignedIn()` reads are forbidden.
3. **Strict Key & Size Boundary Invariant**: All writes validate `keys().hasAll(...)` and `keys().hasOnly(...)` on `create`, and `affectedKeys().hasOnly(...)` + full `isValid[Entity](incoming())` on `update`. Every string checks `.size() <= maxLength`.
4. **Temporal Integrity Invariant**: `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on both creation and update.
5. **Terminal State Lock Invariant**: Loans in terminal states (`CLOSED`, `REJECTED`) cannot be updated further.

## 2. The "Dirty Dozen" Payloads
1. **Shadow Field Injection**: Creating `/users/u1` with an extra `{ "isAdmin": true }` field -> `PERMISSION_DENIED` (blocked by `hasOnly`).
2. **Identity Spoofing on Create**: Creating `/transactions/tx1` with `userId: "victim-uid"` when `request.auth.uid == "attacker-uid"` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Writing to `/businesses/b1` when `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
4. **PII Blanket Read Attempt**: Authenticated user `u2` attempting `get(/users/u1)` -> `PERMISSION_DENIED`.
5. **Query Scraping (`allow list`)**: Listing `/transactions` without `where('userId', '==', request.auth.uid)` -> `PERMISSION_DENIED` (enforced by `resource.data.userId == request.auth.uid`).
6. **Denial of Wallet String Overflow**: Updating `/businesses/b1` with a 5,000-character `businessName` -> `PERMISSION_DENIED` (`businessName.size() <= 160`).
7. **ID Poisoning**: Creating `/loans/{150-char-junk-id}` -> `PERMISSION_DENIED` (`isValidId` regex + max 128 chars).
8. **Immutable Field Mutation**: Updating `createdAt` or `userId` on `/vendors/v1` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Creating `/transactions/tx1` with a past/future `createdAt != request.time` -> `PERMISSION_DENIED`.
10. **Terminal Loan State Re-opening**: Updating `/loans/l1` when `existing().status == 'REJECTED'` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Partial Update**: Updating `share30DayAggregatedRevenue` on `/consents/c1` with a string `"yes"` instead of a boolean -> `PERMISSION_DENIED`.
12. **Orphaned Relational Write**: Creating `/businesses/b1` referencing a non-existent `/vendors/$(incoming().vendorId)` -> `PERMISSION_DENIED` (`exists()` check).
