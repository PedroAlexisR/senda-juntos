# Security Specification — Senda Juntos

## 1. Data Invariants
1. **PII Isolation**: `users/{userId}` (which stores `email`) is readable and writable strictly by `request.auth.uid == userId`. Shared space collections (`members`, `annotations`, `messages`, `debates`, `alerts`) contain zero PII (`email`, `phone`, `address`).
2. **Master Gate & Couple Bound**: Every subcollection under `spaces/{spaceId}` checks membership on the parent `spaces/{spaceId}` document (`ownerId == uid || partnerId == uid`). A space can have at most 2 members (`ownerId` and `partnerId`), and a partner can only join if `partnerId == ''` and they supply the matching `inviteCode` atomically via `writeBatch`.
3. **Identity Integrity**: Every created `Annotation`, `ChatMessage`, `Debate`, `DebateReply`, and `VerseAlert` must set its `authorId` / `senderId` / `creatorId` strictly to `request.auth.uid`.
4. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`.
5. **Terminal State Locking**: Once a `VerseAlert` is `acknowledged == true` or a `Debate` is `status == 'resolved'`, updates to resolved replies/acknowledgements are locked (a debate may only transition between `open` and `resolved` explicitly via the status action, and replies are rejected when `status == 'resolved'`).
6. **No Blanket List / No Client Delegation**: `spaceInvites` prohibits `list` entirely. `spaces` `list` is restricted to `resource.data.ownerId == request.auth.uid || resource.data.partnerId == request.auth.uid`.

## 2. Dirty Dozen Adversarial Payloads
1. **PII Blanket Read**: Non-owner reads `/users/victimUid` -> `PERMISSION_DENIED`.
2. **Shadow Field on User**: `users/uid` create with `{ ..., isAdmin: true }` -> `PERMISSION_DENIED`.
3. **Space Scraping**: `list` on `/spaceInvites` or `/spaces` without owner/partner filter -> `PERMISSION_DENIED`.
4. **Unauthorized Join**: Stranger updates `spaces/{spaceId}` to set `partnerId: strangerUid` without matching `inviteCode` in `members/{strangerUid}` -> `PERMISSION_DENIED`.
5. **Space Hijack**: Third user attempts to overwrite `partnerId` when `partnerId != ''` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Document ID > 128 chars or containing invalid chars like `../` -> `PERMISSION_DENIED`.
7. **Author Spoofing**: Creating an `Annotation` with `authorId: partnerUid` -> `PERMISSION_DENIED`.
8. **Timestamp Forgery**: Creating a `ChatMessage` with `createdAt: Timestamp(2020-01-01)` -> `PERMISSION_DENIED`.
9. **String Exhaustion**: Creating an `Annotation` with a 50KB `note` -> `PERMISSION_DENIED`.
10. **Array Exhaustion**: Updating `BookProgress` with `chapters` array > 150 items or invalid element type -> `PERMISSION_DENIED`.
11. **Terminal State Bypass**: Posting a `DebateReply` or incrementing `replyCount` on a `'resolved'` debate -> `PERMISSION_DENIED`.
12. **Unverified Email Write**: Creating or updating any document when `request.auth.token.email_verified != true` -> `PERMISSION_DENIED`.
