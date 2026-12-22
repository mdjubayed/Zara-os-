# Maya OS Firestore Security Specification (Phase 0)

## 1. Core Data Invariants
1. Every document lives under `/users/{userId}` and is strictly accessible only when `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.uid == userId`.
2. Subcollection documents (`conversations`, `messages`, `memories`, `tasks`, `files`, `sites`, `businessRecords`, `plugins`) must assert `ownerId == request.auth.uid` and `exists(/databases/$(database)/documents/users/$(userId))` on creation.
3. Terminal task states (`completed`, `failed`) lock status updates once finalized.
4. `createdAt` and `ownerId`/`uid` fields are immutable once written; `createdAt`/`updatedAt` must equal `request.time`.
5. No blanket `isSignedIn()` reads or unbounded arrays exist anywhere in the schema.

## 2. Adversarial Test Vectors ("Dirty Dozen")
1. Unauthenticated read of `/users/userA/memories/m1` -> `PERMISSION_DENIED`.
2. Authenticated `userB` attempting `get` or `list` on `/users/userA/tasks` -> `PERMISSION_DENIED`.
3. Unverified email user (`email_verified == false`) attempting to create `/users/userA` -> `PERMISSION_DENIED`.
4. Identity spoofing: `userA` creating memory under `/users/userA/memories/m1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
5. Shadow field injection: `userA` adding `isAdmin: true` to `/users/userA` update -> `PERMISSION_DENIED`.
6. Timestamp tampering: `userA` passing past/future client timestamp for `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
7. Immutable owner mutation: `userA` attempting to change `ownerId` on an existing `businessRecords` doc -> `PERMISSION_DENIED`.
8. Oversized ID poisoning: 500-character document ID or invalid symbols `../foo` -> `PERMISSION_DENIED`.
9. Terminal state bypass: updating a `completed` task back to `queued` -> `PERMISSION_DENIED`.
10. Invalid enum value: writing `activePersona: "hacker"` or `category: "unknown_cat"` -> `PERMISSION_DENIED`.
11. Orphaned subcollection write: creating a `messages` doc under a nonexistent `conversationId` -> `PERMISSION_DENIED`.
12. Payload size / type poisoning: writing `amountTotal: "one hundred"` (string instead of number) or `htmlCode` exceeding max length -> `PERMISSION_DENIED`.
