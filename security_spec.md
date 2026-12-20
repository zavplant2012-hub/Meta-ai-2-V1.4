# Meta 2 Firestore Security Specification

## 1. Data Invariants
1. **Strict Private Ownership**: Every document under `/users/{userId}` (profile/settings, conversation threads, and chat messages) is readable and writable exclusively by the authenticated Firebase user whose `request.auth.uid == userId`.
2. **Verified Identity on Writes**: All document mutations (`create`, `update`, `delete`) require `request.auth.token.email_verified == true`.
3. **Referential Integrity & Parent Sync**:
   - A `ChatThread` at `/users/{userId}/threads/{threadId}` requires an existing (or atomically batch-created) `/users/{userId}` document and `ownerId == request.auth.uid`.
   - A `ChatMessage` at `/users/{userId}/threads/{threadId}/messages/{messageId}` requires an existing (or atomically batch-created) parent `ChatThread` and `ownerId == request.auth.uid` and `threadId == threadId`.
4. **Immutability & Server Timestamps**:
   - `uid`, `ownerId`, `id`, `threadId`, and `createdAt` cannot be modified after creation.
   - `createdAt` and `updatedAt` must equal `request.time`.
5. **Strict Key Allowlists & Bounded Sizes**:
   - No unvalidated shadow/ghost fields are accepted on `create` (`keys().hasAll(...) && keys().hasOnly(...)`) or `update` (`diff(existing()).affectedKeys().hasOnly(...)`).
   - All document IDs match `^[a-zA-Z0-9_\-]+$` (`1..128` chars), strings enforce blueprint `maxLength` bounds, and `savedLocations` is bounded to `<= 20` entries.

## 2. The "Dirty Dozen" Rejection Payloads
1. Unauthenticated `get` on `/users/userA` -> `PERMISSION_DENIED`.
2. Authenticated `userB` attempting `get` or `list` on `/users/userA/threads` -> `PERMISSION_DENIED`.
3. Unverified email (`email_verified: false`) attempting `create` on `/users/userA` -> `PERMISSION_DENIED`.
4. Shadow field injection (`{ ..., isAdmin: true }`) on `create` `/users/userA` -> `PERMISSION_DENIED`.
5. Ghost field update (`affectedKeys` includes `uid` or `createdAt`) on `update` `/users/userA` -> `PERMISSION_DENIED`.
6. Identity spoofing (`ownerId: 'userB'`) on `create` `/users/userA/threads/t1` -> `PERMISSION_DENIED`.
7. Client-forged timestamp (`createdAt: '2020-01-01T00:00:00Z'`) on `create` -> `PERMISSION_DENIED`.
8. Poisoned document ID (`../../etc/passwd` or 200-char ID) on single-doc `get`/`create` -> `PERMISSION_DENIED`.
9. Oversized message (`content` > 20,000 chars) on `create` message -> `PERMISSION_DENIED`.
10. Invalid enum (`appearance: 'neon'` or `accentColour: 'gold'`) on `UserAccount` -> `PERMISSION_DENIED`.
11. Unbounded `savedLocations` list (> 20 entries) or non-string entry (`savedLocations: [123]`) -> `PERMISSION_DENIED`.
12. Orphaned message `create` under non-existent `threadId` -> `PERMISSION_DENIED`.
