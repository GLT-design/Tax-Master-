# TaxMaster Pro Firestore Security Specification (8 Pillars)

## Scope
Covers Payroll & Centralized Client Master Cloud Sync paths, Enterprise Cloud Sync (`cloudSyncWorkspaces/{workspaceId}`), Centralized Access Governance (`governanceWorkspaces/{workspaceId}`), and CA360 Autonomous AI Workforce (`aiWorkforceWorkspaces/{workspaceId}` with subcollections `assignments`, `workingPapers`, `exceptions`, `calcTraces`, `auditLogs`, `policies`).

## 8 Pillars Verification
1. **Default Deny**: Top-level `match /{document=**} { allow read, write: if false; }`.
2. **Verified Email Identity**: All writes and private reads require `request.auth != null && request.auth.token.email_verified == true`.
3. **Strict Path & Document Ownership**: Every document in `cloudSyncWorkspaces/{workspaceId}`, `governanceWorkspaces/{workspaceId}`, and `aiWorkforceWorkspaces/{workspaceId}` checks `ownerId == request.auth.uid` on create/update/get/list (or explicit server-provisioned admin `admins/{uid}` / bootstrapped admin `ramucg1977@gmail.com`). Subcollections verify parent workspace ownership via `get()` / `getAfter()`.
4. **Query Isolation**: `list` rules enforce `resource.data.ownerId == request.auth.uid || isBootstrappedAdmin()` (never `isAdmin()` inside `list`).
5. **Immutable Relational & Audit Fields**: `ownerId`, `workspaceId`, entity IDs (`assignmentId`/`workingPaperId`/`exceptionId`/`traceId`/`logId`/`policyId`), and `createdAt` cannot change on update; `createdAt == request.time` on create; `updatedAt == request.time` on update. Audit log entries (`governanceAuditLogs`, `auditLogs`) are append-only (`allow update, delete: if false`).
6. **Zero Plaintext Secrets in Firestore**: Passwords, scrypt hashes, session tokens, OAuth tokens, raw Aadhaar/bank account numbers, and private keys reside strictly server-side / AES-encrypted envelopes.
7. **Schema & Bounds Validation**: Every new collection validates `hasAll` + `hasOnly` against `firebase-blueprint.json`, string lengths, enum allowlists, and non-negative integer counters.
8. **ESLint Rules Verification**: All rules pass `npx eslint` with `@firebase/eslint-plugin-security-rules` before finalizing `/firestore.rules` and deploying.

