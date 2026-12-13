# BirrGate Security Specification (Phase 0)

## 1. Data Invariants

1. **Project Ownership**: Every `MerchantProject` document belongs to a single verified `ownerId` matching `request.auth.uid` with `email_verified == true`.
2. **Referential Integrity**: Every `Transaction`, `CheckoutSession`, `SmsConfirmation`, and `WebhookLog` must reference an existing `MerchantProject` whose `ownerId` matches `request.auth.uid`.
3. **Key & Immutable Field Integrity**: `id`, `txRef`, `ownerId`, `projectId`, and `createdAt` are immutable after document creation. `createdAt` and `updatedAt` must equal `request.time`.
4. **Terminal State Locking**: Once a `Transaction` or `CheckoutSession` reaches `paid`, `failed`, or `expired`, no further state transitions are permitted.
5. **PII Isolation**: Customer email (`customerEmail`) and phone (`payerPhone`) reside only in `/transactions/{txRef}` (strictly owner-readable) and are excluded from `/checkoutSessions/{txRef}`.
6. **Audit Immutability**: `/smsConfirmations` and `/webhookLogs` are append-only; updates and deletes are unconditionally denied.

## 2. Dirty Dozen Attack Payloads

1. **Identity Spoofing on Project Create**: Creating a project with `ownerId: "victim-uid"` while authenticated as `"attacker-uid"`.
2. **Unverified Email Write**: Creating a project or transaction when `request.auth.token.email_verified == false`.
3. **Shadow Field Injection**: Creating or updating a project/transaction with an extra ghost key (`isAdmin: true` or `bypassVerification: true`).
4. **ID Poisoning (1.5KB Document ID)**: Creating a document with a >128 character or invalid-character (`../admin`) ID.
5. **Orphaned Transaction Write**: Creating a transaction referencing a nonexistent `projectId` or another user's `projectId`.
6. **Timestamp Forgery**: Submitting a backdated or future `createdAt` / `updatedAt` instead of `request.time`.
7. **Terminal State Reversal**: Attempting to update a `paid` transaction back to `awaiting_payment` or changing its `amount`.
8. **Checkout Amount Tampering**: Customer updating `amount` or `merchantTelebirrNumber` during `checkoutSessions` reference submission.
9. **Blanket List Scraping**: Calling `list` on `/projects`, `/transactions`, `/checkoutSessions`, `/smsConfirmations`, or `/webhookLogs` without `ownerId == request.auth.uid`.
10. **PII Cross-Tenant Read**: Attempting `get` on another merchant's `/transactions/{txRef}` containing `customerEmail`.
11. **Negative / Zero Amount Injection**: Creating a transaction with `amount: -500` or `amount: 0`.
12. **Audit Log Tampering**: Attempting to update or delete a record in `/smsConfirmations` or `/webhookLogs`.
