# Security Specification — Universal Sticker Extractor

## 1. Data Invariants

1. **Catch-all Default Deny**: Every undefined path in Firestore denies all reads and writes.
2. **Verified Identity**: All writes (`create`, `update`, `delete`) require an authenticated user (`request.auth != null`) with a verified email (`request.auth.token.email_verified == true`).
3. **PII Isolation (`/users/{userId}`)**:
   - User profiles store `email` (PII). Only the matching owner (`request.auth.uid == userId`) can `get`, `create`, `update`, or `delete` their own profile.
   - `list` on `/users` is strictly denied (`allow list: if false`).
   - `sharedStickers` never stores `email`.
4. **Ownership & Immutability (`/sharedStickers/{stickerId}`)**:
   - A `SharedSticker` can only be created when `ownerId == request.auth.uid`, `id == stickerId`, and `createdAt == request.time`.
   - On `update`, only the owner can edit metadata (`title`, `caption`, `visibility`, `tags`, `updatedAt`) and `ownerId`, `id`, `previewDataUrl`, `mimeType`, `width`, `height`, `originalFormat`, `createdAt` remain strictly immutable.
   - `allow list` enforces `resource.data.visibility == 'public' || (isSignedIn() && resource.data.ownerId == request.auth.uid)` so `unlisted` stickers of other users cannot be enumerated or scraped.
5. **Master Gate (`/sharedStickers/{stickerId}/likes/{userId}`)**:
   - Likes require the parent `SharedSticker` to exist and be accessible (`visibility == 'public' || visibility == 'unlisted' || ownerId == request.auth.uid`).
   - A user can only create or delete their own like (`userId == request.auth.uid` and `stickerId == stickerId`).
6. **Payload & Path Bounds**:
   - All document IDs (`userId`, `stickerId`) match `^[a-zA-Z0-9_\-]+$` and `<= 128` characters.
   - Every string and array field has explicit `.size()` bounds; `previewDataUrl` is bounded to `<= 160000` chars and validated with a strict `data:image/(webp|png);base64,...` regex.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Identity Spoofing on Sticker Create**: Authenticated user `alice` tries to create `/sharedStickers/s1` with `ownerId: "bob"`. Expected: `PERMISSION_DENIED`.
2. **Ghost / Shadow Field Injection**: `alice` creates `/sharedStickers/s1` with all valid fields plus `isFeatured: true`. Expected: `PERMISSION_DENIED`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` tries to create `/users/u1` or `/sharedStickers/s1`. Expected: `PERMISSION_DENIED`.
4. **PII Leak via Cross-User Get**: Authenticated user `alice` tries `get(/users/bob)`. Expected: `PERMISSION_DENIED`.
5. **PII Leak via Collection List**: Authenticated user `alice` tries `list(/users)`. Expected: `PERMISSION_DENIED`.
6. **Unlisted Sticker Enumeration**: Authenticated user `alice` tries `list(/sharedStickers)` without `where('visibility', '==', 'public')` or `where('ownerId', '==', 'alice')`. Expected: `PERMISSION_DENIED`.
7. **Timestamp Forgery**: `alice` creates `/sharedStickers/s1` with a client-supplied past/future `createdAt` instead of `request.time`. Expected: `PERMISSION_DENIED`.
8. **Immutable Field Tampering on Update**: `alice` updates `/sharedStickers/s1` changing `ownerId`, `createdAt`, or `previewDataUrl`. Expected: `PERMISSION_DENIED`.
9. **Value Poisoning (Oversized String / Invalid MIME)**: `alice` creates `/sharedStickers/s1` with `title` of 500 chars or `previewDataUrl: "javascript:alert(1)"` or `> 160000` chars. Expected: `PERMISSION_DENIED`.
10. **ID Poisoning (Oversized / Invalid Path ID)**: `alice` creates `/sharedStickers/bad$id` or a 300-character document ID. Expected: `PERMISSION_DENIED`.
11. **Array Overflow**: `alice` creates `/sharedStickers/s1` with `tags` containing 6 elements or a non-string first element `[123]`. Expected: `PERMISSION_DENIED`.
12. **Orphaned / Cross-User Like**: `alice` tries to write `/sharedStickers/nonexistent/likes/alice` or `/sharedStickers/s1/likes/bob`. Expected: `PERMISSION_DENIED`.
