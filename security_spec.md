# LegalEase AI Security Specification

## Data Invariants
1. Every document, analysis payload, chat message, activity log, and contract comparison belongs strictly to a single authenticated `ownerId`.
2. Users cannot read, list, modify, or delete any record belonging to another user.
3. User profile documents (`/users/{userId}`) contain PII (`email`) and are strictly readable and writable only by `userId == request.auth.uid` or a verified admin.
4. Subcollection records (`/documents/{docId}/analysis/{analysisId}` and `/documents/{docId}/chats/{messageId}`) require parent document existence and ownership verification.
5. Admin access requires `request.auth.token.email == 'thopireddybhavya@gmail.com' && request.auth.token.email_verified == true` or existence of `/admins/{request.auth.uid}`. Client SDKs can never write to `/admins/{uid}`.
6. All document IDs match `^[a-zA-Z0-9_\-]+$` and are bounded to 128 characters. All timestamps use server `request.time`. All arrays and strings enforce strict size limits.
7. Immutable identity fields (`ownerId`, `uid`, `id`, `documentId`, `createdAt`) cannot be modified on update.

## Dirty Dozen Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read on `/documents/doc1`.
2. Authenticated user A reading user B's `/documents/docB`.
3. Authenticated user A listing `/documents` without `where('ownerId', '==', uid)`.
4. Authenticated user A creating `/documents/docX` with `ownerId: userB`.
5. Creating `/users/userA` with an unexpected shadow field `isAdmin: true`.
6. Updating `/documents/docA` to change `ownerId` from `userA` to `userB`.
7. Creating `/documents/docA/chats/msg1` with `content` exceeding 10,000 chars.
8. Reading `/users/userB` PII as non-owner `userA`.
9. Writing to `/admins/userA` from client SDK to self-assign admin.
10. Unverified email claiming `thopireddybhavya@gmail.com` attempting admin read.
11. Creating `/documents/<150-char-invalid-id>` with special characters.
12. Updating `/documents/docA` with forged `createdAt` or non-numeric `overallRiskScore`.
