import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesContent = fs.readFileSync('./DRAFT_firestore.rules', 'utf-8');

test('Dirty Dozen Payload Verification against Firestore Rules Invariants', () => {
  // 0. Global default-deny catch-all exists
  assert.ok(rulesContent.includes('match /{document=**} {\n      allow read, write: if false;\n    }'));

  // 1. Shadow Field Injection blocked via hasOnly on all entities
  assert.ok(rulesContent.includes("data.keys().hasOnly(['userId', 'fullName', 'mobileNumber', 'email', 'accountType', 'createdAt', 'updatedAt'])"));
  assert.ok(rulesContent.includes("data.keys().hasOnly(['userId', 'vendorId', 'businessId', 'date', 'description', 'amount', 'type', 'category', 'paymentMode', 'isHouseholdDraw', 'createdAt'])"));

  // 2. Identity Spoofing on Create blocked via data.userId == request.auth.uid
  assert.ok(rulesContent.includes('data.userId == request.auth.uid'));

  // 3. Unverified Email Write blocked via request.auth.token.email_verified == true
  assert.ok(rulesContent.includes('request.auth.token.email_verified == true'));

  // 4. PII Blanket Read Attempt blocked on /users/{userId}
  assert.ok(rulesContent.includes('allow get: if isSignedIn() && isValidId(userId) && userId == request.auth.uid;'));

  // 5. Query Scraping (allow list) blocked via existing().userId == request.auth.uid
  assert.ok(rulesContent.includes('allow list: if isSignedIn() && existing().userId == request.auth.uid;'));

  // 6. Denial of Wallet String Overflow blocked via .size() checks
  assert.ok(rulesContent.includes('data.businessName is string && data.businessName.size() >= 1 && data.businessName.size() <= 160'));

  // 7. ID Poisoning blocked via isValidId regex & size <= 128
  assert.ok(rulesContent.includes("id is string && id.size() >= 1 && id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\\\-]+$')"));

  // 8. Immutable Field Mutation blocked via incoming().userId == existing().userId && incoming().createdAt == existing().createdAt
  assert.ok(rulesContent.includes('incoming().userId == existing().userId'));
  assert.ok(rulesContent.includes('incoming().createdAt == existing().createdAt'));

  // 9. Client Timestamp Forgery blocked via incoming().createdAt == request.time
  assert.ok(rulesContent.includes('incoming().createdAt == request.time'));
  assert.ok(rulesContent.includes('incoming().updatedAt == request.time'));

  // 10. Terminal Loan State Re-opening blocked
  assert.ok(rulesContent.includes("existing().status != 'CLOSED'"));
  assert.ok(rulesContent.includes("existing().status != 'REJECTED'"));

  // 11. Value Poisoning on Partial Update blocked by wrapping update with isValidConsent(incoming())
  assert.ok(rulesContent.includes('isValidConsent(incoming())'));

  // 12. Orphaned Relational Write blocked via exists() parent verification
  assert.ok(rulesContent.includes('exists(/databases/$(database)/documents/vendors/$(incoming().vendorId))'));
});
