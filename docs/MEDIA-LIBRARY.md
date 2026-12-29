# Community feed

## Start locally

Use Node 22.14 or later. In the extracted project run `npm ci`, then `npm start` to use the included production build. Open [Community](http://localhost:3000/shared). The media endpoints and byte ranges require the Node server or the bundled serverless handlers. Opening an HTML file directly will skip those endpoints.

To edit, run `npm run dev`. To regenerate the included build, run `npm run build`. The build creates `dist`, prerenders the routes and builds the offline shell. The shell does not cache API responses. Media playback needs an available server.

The default feed has 52 captioned images, 52 short clips with posters and 48 generated sound effects. Images and clips include Bengali and English captions. The nonverbal effects have no spoken language. Clear a language filter if sounds are missing. Try the Bengali Clips filter or search for cricket.

## What changes on refresh

- A fresh request uses a new ranking seed. With device personalization enabled, the last displayed opening for the same filters is excluded for a day. Qualified views are remembered for seven days. Searches keep their relevance order.
- Scroll pages stay in the same chain. The feed avoids duplicate canonical IDs and offers earlier picks at the end when available. Tight filters can exhaust the collection. There is no unlimited source of unseen items.
- Open a card's **Why this?** menu to see the selection reason, hide an item, report it or block its creator. History settings let you restore locally hidden items, opt in or reset your recommendations. Reports need a valid server-issued exposure. A failed report still hides the item on the device.
- Browsing works without signing in. Preference storage and the adult personalization choice must both be on for durable device history. Guest history is separate from account history. Clearing the device profile does not delete a separately synced profile. Use **Reset account recommendations** or turn off account sync for that.
- The ranking rules combine selected topics, language, region, recency, quality and interaction weights. Replays, seeks and muted sounds do not count as new completed listens. Avoid assuming that every swipe signals dislike. The ranker applies format and creator diversity and has an exploration slot every seventh position.

## Optional shared backend

Use an isolated Supabase staging project first. The existing editor and publishing integration retains its own configuration. Keep the browser and server on the same Supabase project. The shared feed is for the Supabase account path. Firebase continues to use local recommendations.

1. Apply the three SQL files under `supabase/migrations` in timestamp order. On a project with the first two migrations already applied, apply only `20261229000100_feed_private.sql`. It creates a private schema, role grants, row policies, report storage, review triggers, cleanup and account deletion relationships. Keep `feed_private` outside the exposed API schemas.
2. Provision a dedicated login with the `feed_runtime` role and ordinary inherited privileges. Use the restricted login in a TLS-verified Postgres connection string. Avoid database-owner, service-role and RLS-bypass credentials. Assign `feed_reviewer` only to moderation staff. The two roles in the migration cannot log in by themselves.
3. Install dependencies with `npm ci` and `npm run setup:feed`. The second command installs the optional driver under `server/feed/postgres`. In a Vercel project using this backend, use `npm ci && npm run setup:feed` as the install command. Supply secrets to the Node process or deployment environment. Vite reads client build settings separately.
4. Set the following values and rebuild the browser app. Keep personal sync disabled during initial testing.

| Variable | Scope | Value |
|---|---|---|
| VITE_COMMUNITY_BACKEND | Build | supabase |
| VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY | Build | Staging project URL and public key |
| VITE_FEED_MODE | Build | server |
| FEED_BACKEND | Server | postgres |
| FEED_DATABASE_URL | Server | Restricted runtime connection string |
| FEED_ORIGIN | Server | Exact browser origin including scheme and optional port, without a trailing slash |
| SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY | Server | Same project as the browser |
| FEED_PROFILE_SYNC | Server | false initially |
| CRON_SECRET | Server | An independent random secret of at least 24 characters |

5. Check a signed-in reader, a guest and two different accounts. Gallery and Following in shared mode contain only public posts with a valid approval. Following checks the follow edge before the page limit. New and existing posts begin pending. After a documented review, set the review row's `proof_ref`, optional `expires_at` and `state='approved'`. Editing post content reopens review. A revoked decision stays revoked. These decisions govern shared feed placement. The original direct share links and creator pages still use the original publishing rules.
6. Schedule an hourly authenticated GET to `/api/feed-jobs` with `Authorization: Bearer <CRON_SECRET>`. This runs retention cleanup only. Expired page chains are also checked on access. Monitor the queue in `feed_private.reports` and apply takedowns to the applicable approval record.
7. Enable sync only after eligibility and privacy review. Set `FEED_PROFILE_SYNC=true`. The verified Supabase user must have `app_metadata.feed_personalization_eligible=true` set by a trusted administrator. The user must opt into device personalization and then account sync. Event batches are held in memory and can be lost on a sudden close. Successful account resets invalidate old event generations.

### API behavior

All personalized routes return private, uncacheable responses. POST JSON to `/api/feed` with version 3. A guest bootstraps a same-site HTTP-only cookie. Accounts present a bearer token verified through Supabase Auth. A start supplies the surface, filters, visit ID, request ID and page limit. A next request supplies the previous chain ID, opaque cursor and a new request ID. Repeat the same request ID and payload after a transient error. Refresh on HTTP 410. Reusing a request ID for another payload returns HTTP 409.

Each transaction sets a local reader scope, locks one reader record, resolves a page, stores its exposure receipts and commits. The server stores a search's ordered IDs and drops the raw query. A chain expires after two idle hours or 24 hours total. The most recent 12 chains per reader are kept. Replays recheck visibility, approvals, hides and provider status. The initial community query reads candidate metadata before paging and retrieves preview data only for the requested slots. Load test this metadata scan before a large rollout.

`/api/feed-controls` manages account sync and resets. `/api/feed-events` verifies issued exposures, action permissions, timing and profile generation. `/api/feed-reports` accepts reports for a served item. Guest starts can fall back to the local pack when shared service is unavailable. Existing server cursors and signed-in sessions never silently change owners.

## Content integrations

All third-party discovery is off by default. The old metadata dump is retained for diagnostics. Enabling a source requires an operator's review of its terms, audience and display permissions. Store keys only in the appropriate environment. Avoid committing review queues, private evidence or credentials.

### Dedicated KLIPY browser

Set a browser-safe partner key in `VITE_KLIPY_APP_KEY`, rebuild, then enable `LIBRARY_NETWORK=on` and include `klipy` in the comma-separated `FEED_APPROVED_PROVIDERS`. Open **Community → Tools → Browse KLIPY**. The picker sends a query or trending request from the browser with the high content filter. Memes and clips stay separate, in the order returned by the provider. It uses a temporary ID, preserves delivery URLs and sends share and report events. Unsupported page formats, including ad units that require a separate renderer, fail closed. Test the actual partner account and any advertising or attribution requirements before turning this on for users.

### Reviewed templates and sound effects

1. Set `LIBRARY_NETWORK=on`. Add only reviewed sources to `FEED_APPROVED_PROVIDERS`. Recognized importer names are `imgflip`, `memegen` and `freesound`. Freesound also needs `FREESOUND_API_KEY` on the import worker. Only short CC0 previews are considered.
2. On a persistent worker run `npm run ingest:feed -- imgflip memegen freesound`, choosing only the sources you use. Run it hourly or less often. Each source has its own checkpoint and local lease. Invalid pages, timeouts and HTTP 429 leave the previous candidates intact. A crashed worker can leave a lock. Check that no import is running before clearing that source's lock. No visitor request can trigger ingestion.
3. Inspect the candidates in `.feed-review/<source>.json`. Never publish the whole queue. Check the author, canonical source page, allowed preview URL, license, audience suitability, duplicate group and permitted uses. Set a stable shared `canonicalId` on duplicates. Supply any missing author, license and source page. Imgflip needs its actual template page. Memegen needs the template's API URL. Verify item metadata against the provider before approval.
4. Copy approved rows only to `server/library/approved.json`. Each needs `provider`, `nativeId`, `title`, `author`, `license`, `sourceUrl`, `preview`, a future ISO `expiresAt` and the review object below. Sounds also require the measured duration in seconds and an explicit play grant. Fill in the review after verifying evidence. This example is deliberately inactive.

```json
{
  "status": "pending",
  "reviewer": "",
  "proofRef": "",
  "reviewedAt": "",
  "safe": false,
  "index": false,
  "rank": false,
  "preview": false,
  "play": false,
  "shareLink": false
}
```

5. Use `status` of `approved` only when all necessary decisions have been recorded. Deploy or restart with the reviewed manifest and the same source allowlist. Only preview and source-link actions are enabled. The server never copies the third-party media. Use `removed: true` or a revocation timestamp on withdrawn entries. Restart all workers after changing the manifest.

## Verification and rollback

- Run `npm test`, `npm run lint` and `npm run build`. The repository lint command covers the Firestore rules. The provider tests use fixtures and never need an API key.
- With Playwright and Chromium available, run `node scripts/qa-community.cjs` after the default build. The optional `appBrowser` environment variable can point to a local Chromium executable. To test the server client separately, rebuild with `VITE_FEED_MODE=server` and a non-secret test value for `VITE_KLIPY_APP_KEY`. Run `node scripts/qa-community.cjs --server`. This intercepts the feed using an in-memory test store and blocks external connections. Rebuild with local settings before distributing.
- The `feed-postgres` CI job runs `tests/db/smoke.mjs` against an empty loopback PostgreSQL database with test-only auth stubs. Test the real Supabase login, pooler, grants and partner accounts separately on staging.
- To stop a source, put it in `FEED_DISABLED_PROVIDERS` and restart. To roll back shared feeds, rebuild with `VITE_FEED_MODE=local` and an empty KLIPY key. Set `FEED_BACKEND=local`, `FEED_PROFILE_SYNC=false`, `LIBRARY_NETWORK=off` and an empty approval list. Stop the import worker. Preserve the private tables for retention and deletion requests.
