# Community feed algorithm and implementation guide

**Universal Sticker Extractor 2.0.0 · React, Vite, Node.js, Express, Vercel and Supabase**  
Prepared for the uploaded `universal-sticker-extractor algo(1).zip` · 28 December 2026  
**Status** · This is an audit and an implementation plan. The attached source is unchanged.

> **Start here.** Keep the user's interests, replace the opening batch on a new visit, and keep every card in place while they scroll. Fix this with the existing catalog first. You can test the fix without buying an API key.

Imagine someone saves a Bengali cricket image, finishes a funny cricket clip and skips a gaming clip. On the next visit, Images should offer *different* cricket jokes. Clips should favor relevant short reactions. Sound FX can suggest a crowd gasp when it has matching tags. The app should still offer discoveries. It should never start playing Sound FX by itself. A Tamil-only search must still return Tamil matches.

Three different pieces make that possible.

| User expectation | Mechanism | First thing to build |
| --- | --- | --- |
| “Show me something new when I come back.” | A new visit with a record of which items actually appeared | Fix the cache and visit lifecycle in `feedLoader.js` and `feed-start.js`. |
| “Remember what I enjoy across formats.” | A shared topic, language and mood profile with separate evidence for each format | Reuse `tasteProfile.js` and correct event collection. |
| “Keep the feed going.” | A growing, permissioned catalog plus reliable next-page requests | Preserve unseen items, import new approved content in background jobs and paginate real community posts. |

**How to use this guide**

- **For the first coding session**, use the [Codex brief](#1-coding-agent-brief), [findings](#2-what-the-zip-actually-does), [fresh-visit fix](#4-fresh-visits-and-stable-scrolling) and [verification kit](#13-verification-kit). Focus on M0 and M1 to keep the change small.
- **For recommendations**, follow the [architecture](#3-architecture-and-surface-rules), [event rules](#5-learning-from-real-actions) and [scoring example](#6-how-to-choose-the-next-card).
- **For continuous scrolling**, use the [API contracts](#7-production-pagination-and-api-contracts), [database plan](#8-database-and-community-integration) and [background jobs](#9-content-supply-and-background-jobs).
- **For launch**, review [provider choices and keys](#10-provider-and-api-key-guide), [configuration and privacy](#11-configuration-privacy-and-reliability) and the [release plan](#12-build-and-release-plan).

**Quick vocabulary** · A *candidate* is an item the feed could show. A *canonical ID* identifies the same item across duplicate listings. A *cursor* is the server's bookmark for the next page. A *half-life* is the time it takes the importance of an action to fall by half. *Reranking* rearranges high-scoring items to improve variety.

## 1. Coding agent brief

Copy this block into Codex with the repository and this document. Each milestone is designed to leave a working app.

```text
Read COMMUNITY_FEED_ALGORITHM.md and inspect the current checkout before editing.
Implement the Community feed in the existing project. Start with M0 and M1,
run their checks, then continue through the locally testable milestones in order.
Preserve /shared deep links, the editor, saved collections, public share links,
the current clip buffer and both Express and Vercel routes. Keep the existing UI
unless this guide specifies a control. Do not create a parallel demo app.

Build a credential-free path first. Reproduce a repeat visit and write failing
regression tests before fixing it. Use ONE ranking owner for each page. Respect
explicit filters, consent, moderation, visibility and per-item permissions.
Implement database migrations and optional integrations behind flags with
offline fixtures. Never paste secrets, guess access, activate a paid service,
change a live database or enable unapproved sources while doing local work.

After each milestone record changed paths, tests run and results. At the end
report what works locally, what needs an account or provider approval, and
the exact rollback flags. Keep unrelated user changes. Update the docs.
```

**What “Instagram-style” means here.** Meta describes [separate ranked surfaces and a retrieval and ranking funnel](https://engineering.fb.com/2025/05/21/production-engineering/journey-to-1000-models-scaling-instagrams-recommendation-system/). Its [Explore engineering article](https://engineering.fb.com/2023/08/09/ml-applications/scaling-instagram-explore-recommendations-system/) describes retrieval from multiple sources, two ranking stages and a final pass for concerns such as integrity and variety. [Meta explains why it combines multiple predictions](https://about.fb.com/news/2023/06/how-ai-ranks-content-on-facebook-and-instagram/), including the likelihood of sharing. The public articles do not provide a reproducible production model, its live training data or a complete set of weights. Every numeric setting proposed below is a project starting point. No Instagram login, scraping, private endpoint or Meta API key is needed.

## 2. What the ZIP actually does

### Reproduced locally

With Node.js 24.24.0 and runtime provider refresh disabled, I walked the existing handlers to their last cursor. The counts below are rows returned by this snapshot before a new permissions review. They do not measure how many links still play, how many are licensed or how many are good jokes.

| Existing surface | All rows | Bengali | Hindi | Tamil | Telugu | Malayalam | Marathi |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Images | 501 | 84 | 37 | 17 | 65 | 8 | 30 |
| Clips | 347 | 180 | 17 | 41 | 15 | 2 | 2 |
| Sound FX | 291 | 90 | 17 | 18 | 9 | 11 | 3 |
| For you, currently images plus clips | 848 | 264 | 54 | 58 | 80 | 10 | 32 |

The three media types total **1,139** rows. For you reuses two of those sets. The raw provider index has 1,106 rows across 71 registered entries. The handler also includes curated records and removes duplicates. Registry entries include individual feeds and individual embeds, so 71 entries do not represent 71 independent suppliers.

- **Repeat reproduced.** I simulated the production first-page lookup for Bengali Clips with a 20-card page. The second lookup returned the same cached object and made zero additional requests. Explicit refresh produced a new page with **0 of 20** IDs shared with the previous page. This was a local handler and loader test, without a browser or live provider calls.
- **A new seed alone still repeats content.** With the offline snapshot and seeds `a` then `b`, the first 20 unfiltered Clips shared seven IDs. Passing the prior 20 IDs as `recentIds` reduced the overlap to zero in that run.
- **Freshness has no usable clock here.** None of the 1,139 returned rows had a positive `createdAtMs`. The current scorer gives all undated items the same 72-hour fallback age. Only 12 image rows had a `dHash`. Neither resorting by date nor calling the existing similarity helper alone can solve repeats.
- **Supply is concentrated.** 270 of 347 clip records came from Bangla Meme including its global collection. Of the clips, 330 were marked `sourceOnly` and 58 were YouTube or Vimeo embeds. There were 264 Reddit-sourced image records. A single source becoming unavailable can change the experience substantially.
- **Existing tests.** All 39 tests in the nine selected feed, playback, search and diversity test files passed. They cover explicit refresh and many edge cases. Re-entry through a still-fresh cache needs its own test. [Reproduce the checks](#13-verification-kit).

### Map the code before editing

| Current code | What happens today | Change to make |
| --- | --- | --- |
| `src/routes/SharedPage.jsx` | For you, Images and Clips use `useMemeFeed`. Gallery and Following call `fetchPublicStickers(60)` and sort or filter locally. Gallery trending uses `2 × likesCount + downloadsCount`. | Keep separate tab meanings. Give public uploads a paged adapter and query followed creators before the limit. |
| `src/feed-start.js`, `src/hooks/useMemeFeed.js` | Both can restore a cached page. The hook's background refresh of a stale page does not replace the currently displayed result. | One shared visit decision must happen before both paths. |
| `src/services/feedLoader.js` | An ordinary first request uses a five-minute seed bucket. Cache freshness is 90 seconds and expiry is 30 minutes. Only explicit refresh normally supplies up to 40 prior IDs. | Separate a visit from a filter key. Keep request deduplication and abort handling. |
| `src/services/feedRequest.js`, `src/services/feedItem.js` | Three list endpoints, compact cards and reconstructed proxy URLs. The UI can receive action URLs even for restricted items. | Add a typed policy and gate actual server actions. Preserve existing response fields. |
| `server/library/feed.js` | Combines catalog sources, ranks by region, uses maximal marginal relevance (MMR) to diversify the top 72 per bucket, interleaves regions, deduplicates and diversifies. Its process-local maps can differ between instances. | Pin the catalog, replace mutable offsets for production, and rank in one place. |
| `src/services/tasteProfile.js` | Local long and short interests, 80 seen IDs and up to 300 hidden IDs during normal updates. Later pages get an extra client diversity pass. | Keep decay. Separate served, viewed and hidden records. Prevent the second ranking pass on new responses. |
| `src/components/memes/SoundFxTab.jsx` | Learns on `playing` and `ended`. It has its own player and search. The hook here receives no live `hiddenIds` set. | Measure unique listening and support the same hide, report and explanation controls. |
| `server/library/providers.js`, `scripts/sync-library.mjs` | Sync samples at most 48 rows for each image adapter and 90 for the others. Runtime refresh starts after many responses. | Keep a small offline starter set. Grow a durable catalog with independent jobs. |
| `src/services/supabase.js`, `src/firebase/auth.jsx`, `supabase/migrations/` | Supabase is the default unless `VITE_COMMUNITY_BACKEND=firebase`. Existing posts hold PNG/WebP previews and public or unlisted visibility. | Extend with new migrations. Do not repurpose a preview data URL as a video or audio store. |

## 3. Architecture and surface rules

Use the existing app and one logical recommendation service. The first release can run entirely in this Node project with the permitted local catalog. For growth, use the existing Supabase project's Postgres database as the shared source of truth. A separate vector database, Redis or model server is unnecessary at this catalog size.

```mermaid
flowchart TD
    A["Creator submissions"] --> C["Review and normalize"]
    B["Approved catalog imports"] --> C
    C --> D[("Catalog and permissions")]
    D --> E["Eligibility and retrieval"]
    P["Preferences and allowed interests"] --> E
    E --> F["Score and diversify"]
    F --> G["Commit a page of IDs"]
    G --> H["Render visible cards"]
    H --> I["Qualify real actions"]
    I --> P
    H --> J["Open provider search"]
    J --> K["Separate provider results"]
```

The catalog contains media the app is allowed to recommend in its own order. A provider that controls ordering or delivery gets its own results screen. A user scrolling through For you should never have to wait for five third-party API requests.

| Route or mode | Candidate set | Ordering contract |
| --- | --- | --- |
| `/shared` or `?tab=memes` | Current images and clips. Add approved stickers and optional silent sound cards after their renderers ship. | Personalized mix with unseen items first. |
| `?tab=memes&media=image` | Images and approved image stickers. Use `variant=gif` for permitted animation. | Image relevance and quality. No audio or video leakage. |
| `?tab=memes&media=video` | Approved playable clips. Handle permitted provider players through a distinct adapter. | Favor a playable first card within the same eligibility and novelty tier. Never invent watch time for an embed. |
| `?tab=sfx` | Approved effects, original voice reactions and licensed short audio | Tap to listen. One sound at a time. Never interpret scrolling past a silent title as dislike. |
| `?tab=community` | Reviewed public community uploads | Retain Newest, Most liked, Most downloaded and Trending. Add a labeled Personalized sort only if needed. |
| `?tab=following` | Only published, public posts from creators the viewer currently follows | Newest first, ordered by timestamp and ID. Never fill gaps with strangers. |
| `?tab=mine`, `?tab=saved`, `?tab=creators` and direct links | The owner's uploads, local saved collections, creator directory or the requested item | Preserve the utility view. An unlisted link never seeds public discovery. |
| Search within a tab | Matching items in the specified media, language, mood and category | Exact match before aliases and descriptive matches. Keep results stable. Discovery slots and stale-content rotation are off. |

**Explicit choice wins.** Preserve `bn`, `hi`, `ta`, `te`, `ml`, `mr`, `en`, `in` and `global`, and the existing legacy `category=images|videos` routes. A chosen language overrides the saved broad region mix. A chosen mood and category further narrow it. A filter cannot override safety or rights. A zero-result filter offers **Clear mood** or **Change language**. It never quietly broadens.

**Fix the taxonomy.** The onboarding list in `regionMix.js` includes `cricket` as an Indian language, and the `crimg` adapter also emits it as a language. Migrate it to `topic.cricket`. Mark unknown language as `und` until reviewed. Keep India as a product collection, distinct from spoken language or a user's location. Only enable exact-language controls with real reviewed supply. Keep Unicode marks, normalize to NFC and reuse `normalizeQuery`, `parseLocale` and `searchMemes`. Add aliases such as `ক্রিকেট`, `cricket` and `क्रिकेट` to a shared topic dictionary. Preserve the original display title. Never infer that a viewer lives in a particular country from a language choice.

## 4. Fresh visits and stable scrolling

### Decide what counts as a visit

| Trigger | Reader experience | Implementation |
| --- | --- | --- |
| Open Community from the homepage, type the URL, reload, open another tab, or tap Refresh | A new first batch, even inside five minutes | Generate a fresh `visitId` with `crypto.randomUUID()`. Read the permitted history once and save a new opening batch after the UI commits it. |
| Production preload, component mount, React StrictMode remount or network retry | One logical request | Reuse the current visit and the same first-page request ID. Never generate these in a component render. |
| Return from a viewer, restore browser Back or resume a brief tab switch | Same position and card | Restore by navigation entry, viewer scope and filter key. Recheck blocks, permissions and age. Preserve the scroll anchor. |
| Resume a long-idle page, initially 30 minutes | A **New picks available** button | Refresh on tap. Never replace the clip in mid-play. A full reload always starts a visit. |
| Change tab, language, mood or category within a visit | Results for that choice | Start a chain for the new scope. Returning to another tab in this visit may resume its chain. Cancel obsolete requests. |
| Sign out, switch users, change consent or reset | No previous user's feed or preferences | Invalidate in-flight responses, clear the in-memory scope and rotate the history version before another preload. |

Use the same UTC millisecond clock and a controllable clock in tests. A **visit** is one entry to Community. A **chain** is one stable stream of pages for a particular tab and filter combination. An **impression** is evidence that an individual item was visible. Keeping these distinct prevents a request for page two from looking like a new visit.

### Keep three kinds of history

| Record | When to write | How to use it |
| --- | --- | --- |
| Issued inside this chain | When the server commits the page | Exclude the same `canonicalId` for the rest of this chain, even if prefetched. A retry returns the same page. |
| Previous opening batch | Once when page one is committed to the active UI, never during an unused preload | Keep up to 40 canonical IDs per viewer and surface scope for 24 hours. Hold them back on the next visit, even after an immediate reload. No interest gain. |
| Qualified view | Only when the visibility or playback rule in Section 5 is met | Keep timestamped canonical IDs across compatible tabs. Prefer items outside the last seven days. Use older views before newer ones when the user asks for earlier picks. |

Also maintain a separate **hard hide and block list**. Hiding an item immediately removes its canonical duplicate group. Blocking a creator removes all that creator's items. Neither expires when the history buffer fills. Resetting recommendation weights leaves explicit hides, blocks, follows and saved collections intact. Provide a separate **Manage hidden items** action. Apply hides across search, cache, back navigation, newly fetched pages and every renderer.

### First repair without a database

1. Create `src/services/feedVisit.js`. Allocate a document-level entry once, shared by the preload and the router. For a client-side trip away and back, let the router signal a genuine entry. Distinguish browser history restoration from a new push. Use `pageshow.persisted` for back/forward cache restoration. No local identity or consent means a fresh in-memory anonymous scope.
2. Keep `feedKey(options)` as the serialized filters used by `fetchPage`. Add a separate `cacheKey` containing `scopeVersion, visitId, feedKey, safetyMode, catalogVersion`. Today `JSON.parse(key)` expects filter fields. Concatenating text onto that key would break requests. Update `pending`, `snapshots`, the session index and every cache read together. Version the prefix and evict old entries.
3. On a genuine entry, bypass earlier visits in **both** `src/feed-start.js` and `useMemeFeed`. Only reuse a result from this same entry. If authentication or permissions are unresolved, preload the shell and network hints only. Do not flash an old account's media. Preserve the existing single-request handoff to React.
4. Replace the five-minute seed with a random per-chain seed. Freeze the rank inputs for all pages of this chain. Load previous opening IDs even if `refreshFrom` is null. Persist them separately from the first-page cache when allowed. Record the first rendered batch once per chain. Never overwrite the prior batch on retry, prefetch or an empty error state.
5. Keep the current POST fields for the compatibility path. Add a versioned request mode, e.g. `feedVersion: 2`, and pass `recentIds`, `seenIds` and `excludeIds` on every page from the **same frozen snapshot**. Update serialization, parsing and tests on both sides. For the small build use the existing 80 seen and 40 recent wire limits. Additional history stays device-side and is applied before rendering. The bigger history window is best effort when storage is unavailable.
6. For this mode, rank against an immutable, reviewed starter catalog. Skip `updates` and `setImmediate(refreshSources)` for its entire cursor chain. Attach a build catalog version and filter digest to the cursor. Deterministically reconstruct the same order if another instance handles page two. Reject a mismatched version with `410`. Keep legacy clients on their existing contract.
7. In `server/library/feed.js` apply current safety, permissions and fixed exclusions first, then rank. Partition the final output into new and earlier picks **after** all special first-clip and mixed-feed adjustments. Never move an earlier item into the new partition. Serve only new by default. Replace silent malformed-cursor restart with a typed error for the versioned path.
8. Filter local hides and the device's extra recent history during merge. Continue with the server's advancing cursor when all cards in one response were rejected. After three empty fetches, keep the next cursor and show **Continue**. A repeated cursor is a protocol error. Do not set `nextCursor=null` merely because one batch had no usable cards. Keep a fixed server exclusion list within an offset chain. Apply mid-chain hides locally until refresh.
9. Keep the previous visual anchor on failed refresh. Offer a retry. Offline, show only permitted locally retained content with an **Offline** label. Never present an old page as newly fetched. For expiring, revocable or third-party-only media that cannot be revalidated, use a placeholder.
10. For versioned responses skip the extra `diversifyFeed` in `feedLoader.js`. The server owns order. At this first milestone new interests affect the next visit or refresh. Section 7 adds learning between pages without breaking order.

**Storage rule.** In local mode use a small timestamped history in IndexedDB, capped initially at 2,000 views and seven days. Keep explicit hides separately without silently evicting them. If a wire limit is reached, continue enforcing the full local list. Use a viewer-scoped store and transactions for concurrent tabs. Broadcast new hides, resets and recent views to other tabs. Without persistent storage, repetition across a full reload is possible. State that limitation honestly.

### When the list gets small

Suppose the filtered catalog has 27 distinct, safe, available items and the user saw 20 yesterday. Send the seven new items. Show **You're caught up** with **See earlier picks** and **Change filters**. An earlier-picks request opens a labeled chain which excludes items already presented in this visit. It can serve the prior 20, oldest view first. If the same two Marathi clips were both just viewed, say so. Never fabricate 20 cards or spin the loader.

The app can continue indefinitely only as eligible inventory grows. After a catalog update, compare the number of new eligible items against the viewer's history. Offer **New picks** instead of moving existing cards. A request to replay old content never overrides safety, blocks or rights.

## 5. Learning from real actions

### Share meaning across media

Use one controlled feature dictionary across images, video, audio and public stickers. A record can have `topic.cricket`, `topic.exam`, `mood.shocked`, `lang.bn` and a permitted creator ID. Tags from raw user text must map to approved identifiers. Ignore generic labels such as “meme” or “template” for taste. Keep format-specific state such as `format.video` or a preference for short clips separate. Never transfer a video completion directly into an audio completion.

### Example of a saved Bengali cricket image

1. A successful save adds positive evidence for cricket and a smaller amount for its mood and language.
2. A Bengali cricket clip matches three shared features. A Hindi cricket clip matches the topic and possibly the mood. Both can compete in an unrestricted feed.
3. A Bengali exam clip can still appear through a discovery slot. An unrelated image gets no cricket bonus. A silent sound card earns no listening credit.
4. A user who then chooses Hindi-only gets Hindi-only results immediately. The underlying profile remains available for an unrestricted visit.

### Event contract

The values below are proposed starting deltas. Retain the project's existing 45-minute and 14-day half-lives. Centralize the mapping in a shared, pure module. Emit event names from components. Never accept a client-supplied score as a public engagement count.

| Event | Qualifying evidence | Initial delta |
| --- | --- | ---: |
| Issued, preloaded, poster requested, autoplay attempted | Network work only | 0 |
| Impression | Loaded and at least 60% visible for 1 continuous second, foreground, no covering modal, once per exposure | 0 |
| Image dwell | Fully loaded, at least 60% visible for 2.4 seconds with foreground focus, once | +0.30 |
| Open image or reveal details | Deliberate viewer action, once, replace passive dwell if higher | +0.45 |
| Direct clip dwell | On leaving, at least 45% uniquely played or 4 seconds, below completion | +0.30 |
| Direct clip completion | At least 85% of unique playable duration, counted once | +1.25 |
| Intentional replay | Explicit replay after completion with meaningful new playback, once | +0.65 |
| Early clip skip | User swipes away after at least 0.2 s but under 1.5 s played and under 15% progress, with no error or stall | −0.60 |
| Sound preview | Deliberate play followed by at least 1 second of audible playback, below completion | +0.30 |
| Sound completion | User initiated, at least 85% uniquely played, credit once. For clips under 1 s require a real ended event. | +0.90 |
| Like | Successful off-to-on change, including a local like with reliable state | +1.50 |
| Save | First successful collection membership for this item | +2.40 |
| Download prepared | Allowed file successfully fetched and handed to the save operation | +2.20 |
| Share completed | Successful share API handoff. A copied link is a separate weaker signal | +2.80 |
| Copy link | Clipboard write succeeded | +0.60 |
| Remix exported | Successful Studio export with a permitted source item | +3.00 |
| Not interested | Remove this item immediately and downweight its specific topics gently | −2.00 |
| Report or block | Remove immediately, route to moderation or block rules | 0 |

**Measurement safeguards**

- A grid item visible while a person reads another card is weak evidence. A quick grid scroll is neutral. Do not send a dislike for every fast pass. Never treat an audio title impression as a listen.
- Keep `src/services/clipPlayback.js` and `ClipPlayer.jsx`. Track the union of played intervals while visible and active. At handoff, take a baseline so background buffering or an earlier node's playback does not become a new view. Pause on visibility loss. Never reward seeking to the end, an automatic loop or an offscreen player. Unknown duration permits measured dwell only.
- In `SoundFxTab.jsx` replace repeated `onplaying` credit with one exposure tracker. A stall, resume or switch to a proxy must not start another reward. Stop the old player on tab changes. Ignore muted playback and buffering when measuring listening.
- In `SharedPage.jsx` a video download click currently earns download credit before the file succeeds. An image opening in Studio earns remix credit before export. Separate `download_intent` and `studio_open` from completed actions. For an ordinary download link the browser may never confirm success. Keep intent at zero or a small explicitly labeled value. A share sheet opening or cancellation is zero.
- In `CollectionPicker.jsx` and `src/db/collections.js` detect existing membership. Saving the same meme into three boards gives one positive state. On the last removal or an unlike, reverse the **remaining decayed contribution** of that state. Do not create a second negative vote or adjust unrelated history.
- Allow only one attention result per exposure. Completion replaces dwell, and a prior completion bars a skip. Keep the replay bonus separate. Cap the sum of positive contributions per viewer and canonical item at +5 per rolling 24 hours. Store the applied amount for reversible states. Apply the cap before splitting by feature. Do not suppress hides, blocks or reports with that cap.
- For embeds, log at most an allowed first-party open, if permitted. A click is never a completion. Provider-controlled search grids stay outside this profile by default.

### Update and read the profile

For a delta `d`, distribute weight across up to three distinct specific topics, a mood, a language, a creator and a format. Start at 55% divided among the topics, 15% mood, 10% language, 10% creator and 10% format. Leave missing shares unused. Negative skips and dismissals update topics and mood only. A single bad joke should not push down an entire language. A hard creator block is separate.

```text
for each affected feature k:
    hours = max(0, (eventTime - lastUpdate[k]) / 3_600_000)
    short[k] = clamp(short[k] * 2^(-hours / 0.75) + applied[k], -10, 20)
    long[k]  = clamp(long[k]  * 2^(-hours / 336)  + applied[k], -10, 20)
    lastUpdate[k] = eventTime

at read time, decay both values to now without adding another event
mix[k] = clamp(0.8 * shortNow[k] + 0.7 * longNow[k], -10, 20)
affinity[k] = (1 + tanh(mix[k] / 3)) / 2
```

Here `^` denotes exponentiation in the formula. Use `**` in JavaScript. Zero evidence maps to 0.5. Drop tiny weights below 0.02 and keep the 128 strongest keys per profile. If using the current single `updatedAt` field, decay **every** key before advancing it. With per-key timestamps, only updated keys need writes. Deduplicate events before applying decay. Use a monotonic effective timestamp for delayed events, reducing an old contribution by its age.

**Worked example.** One save of a single-topic cricket image contributes `2.4 × 0.55 = 1.32` to both cricket stores. Immediately, `mix = 1.98` and the normalized cricket affinity is about `0.789`. After 45 minutes the short value is `0.66`, the long value is still about `1.318`, and affinity is about `0.725`. The person can change interests this evening while yesterday's favorite topic remains useful.

**Migrate existing preferences carefully.** Introduce a profile schema version. Convert a known bare interest such as `cricket` to `topic.cricket`, preserve controlled `lang.*` and `mood.*` identifiers, and merge collisions once with clamping. Drop raw or unknown tags. Avoid reapplying historic likes as new events. Migrate existing hides through the ID map separately from learned weights. Run the migration twice in a test and assert unchanged output.

**Cold start.** When the user picks topics, treat those choices as a separate prior. With no behavior, start with approved high-quality, recently added and varied items from selected languages. Make onboarding skippable. If no preferences exist, use a diverse general collection and offer language selection. The app's current default list is a product default, never evidence of what an individual likes.

## 6. How to choose the next card

### Stage A — Eligibility

Evaluate these hard conditions before scoring, counting or producing preview URLs. Recheck at final delivery and on any file operation.

1. Require an active record, public distribution, cleared moderation, valid rights for this surface, a supported renderer and a live asset or permitted preview. Variants inherit the parent restriction. Do not recommend pending, withheld, removed, expired, unlisted or private material.
2. Exclude viewer hides, creator blocks, muted topics and already issued canonical IDs. Obey the stricter of the service policy and the viewer setting. Treat unknown moderation status as pending. A blur on a loaded image is insufficient protection.
3. Enforce media, language, mood, category, region and search restrictions. For Following, join the verified viewer's follow edges here. A saved global-only selection excludes Indian-only candidates unless the viewer explicitly requests a different region or language.
4. Collapse exact duplicates across providers. Prefer an available, high-quality and properly credited rendition whose specific permissions cover the action. Never transfer another copy's permissions to a restricted asset.
5. Separate new items from prior openings and qualified recent views. A novelty tier is an eligibility rule, so a popular repeat cannot outscore an unseen card.

### Stage B — Retrieval

For the current small collection, evaluate the entire eligible set. As the library grows, collect up to 600 candidates for a page of 20. These budgets guide retrieval. The visible page mix is decided later.

| Pool | Initial maximum | Retrieval method |
| --- | ---: | --- |
| Recent interest | 150 | Match the strongest short-term topics and moods across media. |
| Lasting interests | 120 | Match long-term topics and chosen languages. |
| Followed creators | 90 | Recent eligible public posts from verified follows. |
| Recent releases | 90 | Prefer trusted publication dates and genuinely new catalog entries. |
| Rising items | 90 | Rank by smoothed useful actions against similar items in the same format and language. |
| Discovery | 60 | Underexposed eligible items, unfamiliar creators and adjacent topics with a quality floor. |

Union by `canonicalId` and preserve all matching reasons. Refill from other pools when one is sparse. With no interest evidence, shift its budget to recent, rising and discovery. Add a deterministic keyset scan over all eligible IDs as the final backstop. A 600-item candidate window must never become a 600-item lifetime limit.

Do the cheap pass with indexed matches, availability and coarse relevance. Keep up to 160 diverse finalists while reserving space for each nonempty pool. Avoid full pairwise comparisons over the catalog.

### Stage C — Score comparable values

Normalize each input to `[0,1]`. Use `0.5` for genuinely unknown features. An unavailable media file fails eligibility, regardless of score.

| Symbol | Weight | How to compute it |
| --- | ---: | --- |
| T | 0.27 | Mean affinity of up to three specific topics. |
| M | 0.10 | Learned mood affinity. |
| L | 0.09 | Learned language affinity. If an exact language filter is set this is constant within that result set. |
| C | 0.07 | 1 for a followed creator, otherwise learned creator affinity. Fall back to neutral when the creator is unknown. |
| F | 0.05 | Learned format affinity in mixed feeds. Use 0.5 on a fixed-format tab. |
| P | 0.12 | Average of the explicit topic and preferred language matches. Each is 1 for a match, 0 for a known mismatch, 0.5 if unspecified. Treat defaults as unspecified. |
| Q | 0.12 | Format-specific quality rubric below. |
| R | 0.10 | Freshness with a trustworthy clock. |
| G | 0.08 | Smoothed useful-action performance within the same kind of content. |

```js
export function baseScore({ T, M, L, C, F, P, Q, R, G }) {
  const inputs = [T, M, L, C, F, P, Q, R, G]
  if (inputs.some(x => !Number.isFinite(x) || x < 0 || x > 1)) {
    throw new RangeError('Normalize every ranking feature before scoring')
  }
  return 0.27*T + 0.10*M + 0.09*L + 0.07*C + 0.05*F +
         0.12*P + 0.12*Q + 0.10*R + 0.08*G
}
```

**Quality Q.** Combine 40% successful delivery, 30% format fitness, 20% reviewed metadata and 10% accessibility. Each component is a 0–1 rubric. Start missing metrics at 0.5. On images check legibility and crop. On clips check start failures, stall ratio and usable poster. On audio check decoding, clipping and an intelligible label. For accessibility reward meaningful text alternatives, captions or an effect description. Compare performance within similar network conditions. Never score a sound by image width.

**Freshness R.** For a trustworthy `publishedAt` use `2 ** (-ageHours / H)`. Start `H` at 48 h for topical posts, 168 h for reaction clips and 720 h for evergreen templates or effects. For missing publication dates use `0.5`. A separate recent-import pool may use immutable `firstSeenAt`. Backfilled items get `isBackfill=true` and no new-import boost. Resync only changes `lastCheckedAt`. Flag impossible future dates.

**Useful actions G.** Over the last seven days count a maximum of one eligible exposure and one useful outcome per viewer, canonical item and day. A useful outcome is a save, confirmed share handoff, permitted download handoff or remix export. Use a deduplicated, permitted sample. For cohort mean `b`, useful viewers `u` and exposed viewers `n`, compute `p = (u + 50*b) / (n + 50)` and `G = clamp(0.5 + (p - b) / (2 * max(b, 0.02)), 0, 1)`. Fall back to a wider format cohort when the narrow group is sparse, then 0.5 if there is insufficient data. Example with `b=0.10` and one success in one view gives `p≈0.118`, avoiding an unjustified 100% estimate. Do not compare Reddit votes, static template likes, clip completions and sound plays as one raw metric. Local-only installations can keep G neutral.

**Scoring check.** The following synthetic examples are eligible for the same mixed feed. They illustrate the score before variety or slot rules.

| Candidate | T | M | L | C | F | P | Q | R | G | Score |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bengali cricket clip | .79 | .65 | .80 | .50 | .50 | 1 | .80 | .65 | .50 | .7313 |
| Bengali unrelated image | .50 | .50 | .80 | .50 | .50 | .50 | .95 | .95 | .90 | .6580 |
| Cricket image, language unknown | .79 | .65 | .50 | .50 | .50 | .75 | .90 | .50 | .50 | .6713 |

The cricket clip wins despite the unrelated image's higher popularity. Choosing Bengali-only removes the unknown-language image before scoring. Hiding the winning clip removes it immediately, including copies with the same canonical ID.

### Stage D — Compose the page

- Start with the current `computeRegionWeights` and deficit scheduling from `regionMix.js`. Carry deficits and the last ten selections across pages. When a desired bucket is empty, allocate its space to allowed active buckets and renormalize. An explicit language replaces the saved mix.
- In mixed mode, aim for 11 images or stickers, seven clips and two tap-to-play sounds per 20 **only after** audio cards are available. Before that use 12 images and eight clips. Treat these as soft targets. Never pad with ineligible media.
- For each slot, shortlist candidates in the most underserved eligible format and region. On slots 7, 14, 21 and so on, prefer a high-quality discovery with `Q >= 0.55`. The counter is chain-wide. For the first playable clip, use the best eligible direct player when one is available in the same tier.
- Compute `adjusted = 0.83 * baseScore - 0.17 * maxSimilarity + jitter` against the last ten selected cards. Use `maxSimilarity=0` for empty history. Use 1 for a repeated template family, 0.8 for the same known creator, otherwise topic-set Jaccard similarity with empty union equal to zero. Use the largest applicable value. Jitter is a deterministic value in `[0, 0.015)` derived from the chain seed and canonical ID. Break ties by canonical ID.
- Prefer no adjacent same creator, at most two by one creator in ten, no repeated template in six and no three identical moods consecutively. If there is no feasible item, relax mood, then creator frequency, then template spacing, then soft format or region targets. Keep all hard conditions. Missing authors are distinct unknowns.
- Choose once, append the ID, update deficits and repeat. Adapt the existing MMR and diversity helpers into this one pass. Do not stack two independent rearrangements. Template similarity affects spacing. Two different captions on a familiar template may be different jokes.
- Save an accurate reason code such as `matched_topic`, `selected_language`, `following`, `new_release` or `discovery` alongside each slot. Render **Why this?** with an explanation such as “You saved cricket memes” only when that specific evidence exists. Always offer **Show less**, **Hide**, **Block creator** when known, and **Report**.

### Later model upgrade

Meta's [suggested-posts article](https://engineering.fb.com/2020/12/10/web/how-instagram-suggests-new-content/) describes retrieving similar items from interaction history. Once the app has a reliable, permitted sample, compare the baseline with a model predicting separate probabilities for save, share, remix, meaningful play and hide. Train only on exposed items and only for outcomes that could happen on that surface. Missing actions on an embed are unknown. Keep a time-based train and validation split, group duplicate families and avoid using features recorded after exposure. Calibrate by format, language and length. Test ranking quality on held-out sessions, then a small opt-in experiment. Keep safety and variety rules outside the model. Consider item embeddings or two-tower retrieval only when the catalog outgrows indexed retrieval and the content licenses allow that use.

## 7. Production pagination and API contracts

Move to this design when deploying a shared catalog, multiple server instances or cross-device personalization. Call this path `v3`. Use the same ranker as the small build. Store committed IDs in Postgres so another instance can resume the feed. Never depend on the lifetime of a Node process.

### Public client interface

Add handlers alongside the existing routes in `server.ts` and matching thin modules in `api/`. Both import the same implementation from `server/feed/`. Existing `/api/memes`, `/api/video-memes` and `/api/sound-fx` stay available for older builds.

| Endpoint | Job and access |
| --- | --- |
| `POST /api/feed` | Start, continue or retry one page. Anonymous access for public surfaces. Following requires a verified account. |
| `POST /api/feed-events` | Accept a bounded batch for opted-in sync, validate issued items and return accepted, duplicate and rejected IDs. |
| `POST /api/feed-controls` | Apply hide, unhide, mute, block or reset for a verified account. Local-only controls work without this call. |
| `POST /api/feed-reports` | Accept a reason code and issued item reference independently of analytics consent. Rate limit and protect reporter identity. |
| `GET /api/feed-asset?id=…&action=…` | Resolve a permitted first-party preview, playback or download by asset ID. Never accept an arbitrary upstream URL. |
| `GET /api/feed-jobs` | Optional scheduler entry protected by a server-only scheduler credential. No public jobs or client-specified upstream addresses. |

Example first page for a viewer with an account and permitted profile sync. Send the access token in `Authorization: Bearer <access token>`, outside the JSON. Illustrative IDs and URLs below are placeholders.

```json
{
  "version": 3,
  "action": "start",
  "requestId": "4a25c5c7-cd9c-4ab1-9d81-bd5f95e73a14",
  "visitId": "44c74b05-a32b-4625-920d-b3da70dac0fd",
  "surface": "clips",
  "mode": "new",
  "filters": {
    "language": "bn", "mood": "", "category": "all",
    "q": "", "searchMode": "auto"
  },
  "preferences": {
    "regions": ["in", "global"], "languages": ["bn", "hi"],
    "topics": ["cricket"], "includeInternational": true,
    "intlRatio": 0.35, "safeMode": true
  },
  "limit": 12
}
```

The response below uses a reduced example page with one item. Real responses include up to the requested limit. Set `hasMore` only when an advancing cursor exists. Counts use the eligible set at the chain start, before paging. Label them as estimates if the catalog is changing.

```json
{
  "version": 3,
  "chainId": "ch_example",
  "pageId": "pg_example",
  "catalogVersion": 42,
  "modelVersion": "rules-1",
  "items": [{
    "id": "own_124", "canonicalId": "m_124",
    "exposureId": "ex_example", "mediaType": "video",
    "title": "Last ball reaction", "language": "bn",
    "mood": "shocked", "tags": ["cricket"], "duration": 8,
    "source": "Community", "author": "Example creator",
    "imageUrl": "/api/feed-asset?id=poster_124&action=preview",
    "videoUrl": "/api/feed-asset?id=video_124&action=play",
    "permissions": {
      "preview": true, "play": true, "saveReference": true,
      "download": false, "remix": false, "shareLink": true
    },
    "postUrl": "/community/item/own_124",
    "reason": "matched_topic"
  }],
  "hasMore": true,
  "nextCursor": "opaque_example",
  "terminalReason": null,
  "categoryCounts": {"reactions": 22},
  "moodCounts": {"shocked": 9},
  "totalEstimate": 22,
  "detectedMode": "name"
}
```

Implement a public detail route before returning a new `postUrl`, or use an existing valid public share link. Omit link sharing when no permitted URL exists. For `image` use `imageUrl`, for `audio` use `audioUrl` and `duration`, and for an embed use a validated player kind and platform ID. The compact response must retain the action policy, attribution and explanation. Never return inaccessible originals.

```json
{
  "version": 3,
  "action": "next",
  "requestId": "f543bfa1-85c8-44be-9467-c1168577f09d",
  "chainId": "ch_example",
  "cursor": "opaque_example"
}
```

**Account opening history.** On a successful first render with profile sync enabled, submit a zero-weight `page_shown` event keyed by `chainId` and `pageId`. Use the IDs of the committed page that are actually available to the UI. The server validates membership and writes the opening once per chain. No individual impression is inferred. If a reload races the acknowledgement, include that device's local prior opening on the new start. Keep this lightweight write independent of the delayed feedback batch. With sync off, store the opening only in the permitted device scope.

**Validation.** Use `for_you|images|clips|sounds|gallery|following` as the surface enum. Accept `new|earlier` for recommendation mode, plus a separate allowlisted `sort` for Gallery. Enforce 1–40 items, 120 Unicode characters for search, bounded known preferences and 64 KiB request bodies in both runtimes. Local personalization may send up to 28 controlled weights, 80 viewed IDs, 40 opening IDs and a bounded hide list in POST JSON. They can affect only that requester. Reject invalid fields and non-finite numbers. Enforce safety and account policy on the server regardless of input. Keep personal data, tokens and queries out of URLs and logs. Respond `Cache-Control: private, no-store`.

**Local profile on a server feed.** With device personalization enabled and account sync off, pass a bounded `context` object on start and optionally next. It may contain `weights` as controlled key and value pairs, `seenIds`, `recentIds` and `excludeIds`. Validate against the limits above. Never save the client weight vector in the profile tables. For each new page read the newest context without changing committed pages. An omitted context uses neutral learned features. Keep the original exclusion snapshot for the local offset protocol. In account-sync mode derive learned weights from the server and accept extra local exclusions only.

**Identity.** Validate a Supabase access token using [`auth.getUser(token)`](https://supabase.com/docs/reference/javascript/auth-getuser) on the server. Derive the owner from that result. Reject an invalid token instead of downgrading it to a guest. For anonymous multi-page access, bind the chain to a short-lived, random, same-origin HTTP-only session cookie with Secure in production and SameSite protection. Bootstrap it once before parallel starts. Use only for page continuity. Without cookies, provide the local path. Validate Origin and protect state changes against cross-site requests. Keep account controls separate from the guest history.

### Commit a page exactly once

Use an opaque, high-entropy cursor issued by the server and stored with the chain. It references the **next page number**. Bind it to the viewer, visit, filters, mode, catalog version, model version and expiry. The client cannot select an offset, another viewer or a model. A separate page ID covers input-cursor retries. Use an initial two-hour idle expiry and a 24-hour maximum chain lifetime. Store an input cursor lookup independently from the response so a retry after a dropped response can recover the same committed page.

```text
start(request):
    authenticate or open guest scope
    validate and normalize filters, preferences and request limits
    reuse a prior start for the same owner and requestId if the input matches
    otherwise pin active catalog version, asOf, model version and random seed
    start a chain, then produce page zero in the same transaction

produce(chain, pageNumber):
    lock the chain row, verify owner, token, scope, expiry and profile epoch
    if that page already exists:
        read its committed slots and next token, recheck live restrictions, return
    require pageNumber == chain.nextPageNumber
    read latest permitted profile and current hard exclusions
    scan pinned candidates excluding issued IDs, refill across all pools
    rank only eligible unissued candidates, carry history across prior pages
    revalidate the chosen items, fill any gaps before committing
    probe for another eligible item or save a bounded continuation
    insert page, slots and exposures, advance the chain once
    commit before returning the response
```

- Protect concurrent starts with a unique `(owner_scope, start_request_id)`. Serialize continuation requests with a row lock, then check whether the input page was already committed. A double-click on the same cursor must get the same page, even with different HTTP request IDs. A reused request ID with different input returns `409`.
- Save ordered IDs, reason codes and exposure IDs. Hydrate only these rows after validation. Replays may omit newly blocked or revoked items, but must never append unexpected replacements or advance again. Use a new short-lived media URL if needed. Do not perform upstream network I/O while holding a database lock.
- Use an indexed `NOT EXISTS` against issued slots, with a unique `(chain_id, canonical_id)` constraint as a second defense. Maintain an ordered unseen reservoir or rescan with a stable fallback key. Do not advance a scan watermark over candidates that were never emitted unless retained for later use.
- Freeze catalog membership and ordering inputs such as publication time and the aggregate snapshot. Allow new actions to affect only **uncommitted** pages. Prefetch at most one metadata page. A just-saved item can influence the next uncommitted request without moving visible cards.
- A published catalog version excludes later arrivals from the current chain. Immediately recheck live moderation, permissions, visibility, controls and unfollows even when serving a pinned page. New follow additions can enter on refresh.
- Distinguish `exhausted`, `no_matches` and `earlier_available`. When work hits a time budget but supply remains, return a bounded advancing continuation. The UI stops automatic empty requests after three advances. A network error must leave a retryable state and must never imply exhaustion.

| Response | Client behavior |
| --- | --- |
| `400` invalid input, `413` too large | Fix the input. No automatic retry. |
| `401/403` expired auth or forbidden | Refresh the account session once if appropriate. Never show another account's cached content. |
| `409` scope changed, `410` chain expired | Keep the current visible position and offer a new batch. On resume carry visible IDs into exclusions. Never silently go back to page one. |
| `429` | Honor `Retry-After` and keep available items visible. |
| Timeout or `5xx` | Retry the same page with the same request ID, bounded backoff and jitter. After two failures show **Retry**. |

### Feedback request

```json
{
  "version": 3,
  "events": [{
    "eventId": "0e4ef093-7955-41c5-ad51-170b1d6b45d7",
    "chainId": "ch_example",
    "exposureId": "ex_example",
    "type": "complete",
    "visibleMs": 7600,
    "uniquePlayedMs": 7200,
    "profileEpoch": 4
  }]
}
```

Send at most 25 events or 32 KiB per batch, whichever comes first. Flush on meaningful actions, after five seconds or on page hide if allowed. Retry the same event IDs. The server resolves the item, features, owner, surface and duration from the exposure, verifies a corresponding impression or valid direct action, bounds playback by duration and visible time, and deduplicates event and semantic action. A reported 7.2 seconds of an 8-second clip qualifies at 90%. Telemetry is fallible. Use server-confirmed outcomes for public counts and monitor implausible bursts. Never reward a client claiming someone else's event.

Apply local-only events to the local profile once. In sync mode update server state transactionally and reconcile acknowledged pending events. Do not sum a locally updated profile with the same server-applied events. Give an offline queue a short expiry, such as 24 hours. Delete it on opt-out. Remove a hidden card locally before network acknowledgement and retry its control independently.

## 8. Database and community integration

Use new, additive SQL migrations after `20261227120428_sticker_community_rpc.sql`. Keep the existing public creator, post, like and follow tables. Create a separate non-exposed `feed_private` schema for backend state. Access it from the server with a least-privileged Postgres role. A direct SQL role is separate from the browser's Supabase publishable key.

### Minimum data model

Use UTC `timestamptz`, explicit foreign keys and unique constraints. The table names below are proposed. Use `text` for existing media and sticker IDs and `uuid` for Supabase account identities and internal keys.

| Table | Required fields and constraints | Query or purpose |
| --- | --- | --- |
| `catalog_versions` | `version bigint PK, published_at, status, stats_version` | Atomically activate one reviewed version. Retain older revisions until live chains expire. |
| `media` | `id PK, canonical_id, provider, external_id, owner_id, kind, variant, first_seen_at, state, visibility, policy_id`, unique provider and external ID | Stable identity and live eligibility. Keep native IDs independent of URLs. |
| `media_revisions` | `media_id, valid_from, valid_to, title, language, region, mood, category, topics, family_id, published_at, quality, renderer, asset_ref, poster_ref, duration_ms` | One revision per media and version. Enforce nonoverlapping validity. Index kind, language and date. Use GIN on topics. |
| `media_policies` | `id, permission_basis, proof_ref, attribution, license_url, can_index, can_rank, can_cache, can_preview, can_play, can_save_ref, can_download, can_remix, can_share, expires_at, revoked_at` | Deny unspecified permissions. A provider-wide switch can revoke every linked row. |
| `controls` | `user_id, target_kind, target_id, created_at`, unique on all three identity columns | Explicit item hides, creator blocks and muted topics. |
| `profiles` and `affinities` | Profile keyed by `user_id` with `epoch, sync_enabled`. Feature rows keyed by `user_id, feature` with short, long and timestamp | Only for users who enabled eligible account personalization. |
| `views` and `openings` | `user_id, canonical_id, last_viewed_at` and `user_id, scope, opening_ids, committed_at` | Cross-device novelty if permitted. Index user plus time. |
| `chains` | `id PK, owner_scope, start_request_id, request_digest, filter_state, catalog_version, model_version, seed, as_of, epoch, next_page, diversity_state, expires_at` | Unique start per owner and request ID. Use an expiry index. |
| `pages` and `slots` | Page key `chain_id, page_no` with cursor lookup, next token and terminal reason. Slot key `chain_id, page_no, position` with `media_id, canonical_id, exposure_id, reason` | Unique exposure and unique canonical ID per chain. Replay in position order. |
| `events` and `item_state` | Unique event ID, exposure, action, validated metrics, epoch and time. Current state records per-item positive actions and their actual applied deltas | Prevent repeated rewards and make unlike or unsave reversible. Preserve dedupe evidence through the retry window. |
| `item_stats` | `stats_version, canonical_id, cohort, exposures, useful, hides, errors` | Smoothed, permitted aggregates. Do not expose individual behavior. |
| `provider_jobs` and `reports` | Job state, checkpoint, lease, request budget, last success and failure. Reports carry limited evidence, review state and audit timestamps | Retry imports independently. Restrict access to complainant details. |

**Minimal transaction order.** For event ingestion, verify the owner and the current epoch before inserting an event with a unique event ID. If it already exists, return its previous outcome. Otherwise lock the specific viewer-item action state, derive the allowed change, update relevant feature rows in sorted order, update view history and commit together. A failed commit must allow a safe retry. Use the same lock order on every path. Incrementing the reset epoch prevents an old offline batch from reconstructing a deleted profile.

For the local launch, the approved JSON, in-memory request state and local history implement the same interfaces. Add persistent tables as each milestone needs them. Use `valid_from <= version AND (valid_to IS NULL OR version < valid_to)` to read a revision. Use `media.state` and the current policy as a live veto even for old revisions.

### Fix Gallery and Following at the database

The current schema already has `public.sticker_follows("followerId","creatorId")` and `public.sticker_posts("ownerId","createdAt")`. Start from these. Map a sticker's ID to a unique `provider='sticker'` catalog row. The following is a **query pattern** for the new backend, using bound parameters. Set `$1` from the verified account, `$2/$3` from the last position or both null, and `$4` to page size plus one.

```sql
SELECT p.id, p."ownerId", p.title, p.tags, p."createdAt", m.canonical_id
FROM public.sticker_follows AS f
JOIN public.sticker_posts AS p ON p."ownerId" = f."creatorId"
JOIN feed_private.media AS m ON m.provider = 'sticker' AND m.external_id = p.id
JOIN feed_private.media_policies AS r ON r.id = m.policy_id
WHERE f."followerId" = $1::uuid
  AND p.visibility = 'public' AND m.visibility = 'public'
  AND m.state = 'approved' AND r.can_index AND r.can_preview
  AND r.revoked_at IS NULL AND (r.expires_at IS NULL OR r.expires_at > now())
  AND ($2::timestamptz IS NULL OR (p."createdAt", p.id) < ($2::timestamptz, $3::text))
  AND NOT EXISTS (
    SELECT 1 FROM feed_private.controls AS c
    WHERE c.user_id = $1::uuid AND (
      (c.target_kind = 'creator' AND c.target_id = p."ownerId"::text) OR
      (c.target_kind = 'item' AND c.target_id = m.canonical_id)
    )
  )
ORDER BY p."createdAt" DESC, p.id DESC
LIMIT $4
```

Use a narrowly scoped database function or a role with explicit policies for this join. Existing Supabase policies use `auth.uid()`. A raw backend connection does not automatically acquire the caller's Supabase identity. Test role permissions separately. Never grant broad client reads of all follows. Enforce additional live restrictions, muted topics and deduplication before emission, scanning further as needed. If using the extra row to detect more results, advance from the last **consumed** row so the extra item is available next time.

- Add an index on `("ownerId","createdAt" DESC,id DESC) WHERE visibility='public'` and an equivalent public chronological index. Fetch previews for selected IDs only. Bundling 60 base64 previews into every ranking query is wasteful.
- For Gallery, remove the follow join. Newest uses the same timestamp and ID rule. Freeze score and ID order for Trending, Most liked and Most downloaded for the chain so new likes never shift page boundaries. Use the same policy checks for all four sorts.
- Link each public sticker to its original row. On deletion, new review state or change to unlisted, stop discovery immediately. Recheck the original on every read, including before hydration. The exact-link RPC `sticker_by_id` is never a recommendation source.
- Existing `previewDataUrl` supports PNG/WebP. Add a separate upload record for future sound and clip originals with a private object key, owner, moderation state, size and detected type. Start with signed uploads to quarantine, validate bytes, generate safe renditions, review rights, then publish. Do not turn a publicly readable base64 column into a file bucket.
- Preserve the Firebase option. In Firebase mode keep the old adapter working unless implementing equivalent rules, indexed ordering and server-verified Firebase identity. Never pass a Firebase UID into a Postgres UUID query. Test and label the fallback. Cross-device ranking in this guide targets Supabase.

### Database access boundaries

Revoke access to private tables from `PUBLIC`, `anon` and `authenticated`, including default privileges for new objects. Grant only the operations needed by the feed reader, event writer and import worker. For any browser-readable table, enable and test row-level security. Restrict function execution and qualify object names. Use parameterized queries. For serverless deployments use the documented transaction pooler with compatible driver settings, small connection budgets and no named prepared statements in that mode. The `pg` package is a proposed new dependency for direct SQL and is absent from the supplied package file.

References · [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Roles](https://supabase.com/docs/guides/database/postgres/roles) · [Connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres) · [PostgreSQL row locks](https://www.postgresql.org/docs/current/explicit-locking.html) · [Storage access](https://supabase.com/docs/guides/storage/security/access-control)

## 9. Content supply and background jobs

### Admit each source deliberately

Classify sources once in a server-side registry. Apply the classification to bundled rows, refresh jobs, search, previews, the legacy APIs and `Saved`. Turning off a provider must also remove its already indexed records from public delivery.

| Mode | What the app may do after verification |
| --- | --- |
| `rankable` | Index and reorder permitted first-party or licensed items. Check preview, playback, storage, sharing, download and remix rights independently. |
| `provider_grid` | Launch a separate provider experience using its required attribution, ordering, delivery and reporting. No ingestion into the app ranker. |
| `embed` | Display an approved official player with its controls, restrictions and link. No extraction or local media mirror. |
| `link_only` | Offer a permitted source link with approved metadata. No media fetch, thumbnail proxy, editor import or offline copy. |
| `disabled` or unknown | Return nothing publicly. Keep a review record with source contact and missing evidence. |

**Launch inventory check.** Run a dry inventory report by source, media type and language with counts for raw, verified, rejected, expired and recommendable records. Review the highest-volume gaps first. For a deterministic two-visit demo, create at least 40 distinct original fixtures per tested surface with approved actions and at least two topics. Keep synthetic fixtures in tests and development only. In production show an honest empty state when no approved items exist. Never enable every existing adapter just to restore the old counts.

Map the current `sourceOnly` flag conservatively. It must never enable file download or remix. It also cannot prove that a local preview or direct playback is permitted. Update `present()`, `MemeCard`, `MemeViewer`, `ClipFeed`, `SoundFxTab`, the deck, collection storage and Studio imports. Enforce the same policy in every legacy proxy and file endpoint. Existing saved references may become unavailable on takedown. Explain this without deleting unrelated user-created files.

### Import and publish

1. **Select.** Pull only adapters explicitly approved for automated indexing. Use a finite request budget, allowlisted origin, documented pagination, timeout and source-specific limits. Never send an individual taste vector or raw search history to an ingestion job.
2. **Normalize.** Convert metadata to a shared schema, preserve original IDs and source credits, map language and topics, record what was reviewed and when. Separate metadata links from media bytes. Preserve an allowed native ID through URL changes. Support old IDs via a mapping for current likes, boards and hides.
3. **Validate.** Reject invalid hosts, disallowed redirect targets, mismatched content, missing credit or unverified permissions. Treat source titles and WordPress markup as untrusted. Extract plain text. Apply source filters, moderation and human review for ambiguous regional slang, reports and uncertain rights. A keyword blacklist alone is insufficient.
4. **Deduplicate.** Use provider plus native ID first, then approved stable asset identifiers. For assets that may be processed, compare bytes for exact copies and use the existing image dHash for similarity review. A distance of six is a candidate threshold. Check captions before merging. Treat video frame similarity or audio fingerprinting as optional work on licensed assets only. Do not analyze or download restricted embeds.
5. **Stage.** Upsert idempotently. Save a page checkpoint only after its write commits. Record rejected counts by reason. Never replace a working catalog with an empty parse or a partial failure. A missing item in a sampled response does not prove deletion.
6. **Publish.** Check counts and playback health against the last valid version. Promote an approved version atomically. Revoke confirmed deletions and expired rights independently of that schedule. Invalidate cached action links. Preserve the last good version only while still permitted.
7. **Measure.** Track unique publishable additions by language and format, age of last good update, failure rate, duplicates and cost. If 100 people request the same catalog this hour, they should share the ingest work.

### Job schedule

These are initial targets, conditional on provider limits and hosting plans.

| Job | When | Result and failure behavior |
| --- | --- | --- |
| `review_upload` | On submission or edit | Keep quarantined until validated and approved. Retry transient processing errors. |
| `sync_provider` | Approved active feeds every 30–60 minutes, template lists daily | Start with three concurrent jobs across providers and one per provider. Use a lease, progress checkpoint and a maximum page count. |
| `publish_catalog` | After validated imports | Transactionally advance the active version. Keep the old revision on rejection. |
| `rollup_stats` | Every 15–60 minutes | Deduplicate, screen abuse and publish cohort aggregates for future chains. |
| `check_health` | Daily or sooner after errors | Verify permitted previews using bounded requests. Suppress broken items. Do not fetch player-only assets. |
| `revoke_item` | Immediately on removal, expired license or moderation decision | Block reads, cancel jobs and remove stored derivatives as required. Keep a tombstone to prevent reinsertion. |
| `cleanup` | Daily | Expire chains, old events, stale history and unused catalog versions. Preserve explicit user controls. |

On `429` obey `Retry-After`. On timeouts or `5xx` retry with backoff, for example 1, 5 and 30 minutes plus jitter. Pause after repeated failures. On `401/403` disable the integration and alert the operator. Do not create extra credentials to bypass a limit. Alert on an unexplained drop of more than 30% in accepted rows.

Use a durable worker or approved scheduler for imports. [Vercel Hobby cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) allows daily scheduling. For that plan start with daily sync or use an available worker such as [Supabase Cron](https://supabase.com/docs/guides/cron) to dispatch bounded tasks. [Vercel cron authentication](https://vercel.com/docs/cron-jobs/manage-cron-jobs) uses `CRON_SECRET` as a bearer token. Reject a missing or invalid secret, lock each job and make repeat invocations harmless. Keep `npm run sync:library` as a manual build tool with an explicit approved-source allowlist. Its existing behavior alone does not grow a production catalog.

## 10. Provider and API key guide

### Which service to choose

**My launch choice for this project** is approved creator uploads and licensed regional packs for For you, the existing Imgflip and Memegen adapters for permitted templates, and a small curated collection of original effects. Add **KLIPY** first if you want a searchable library of ready-made memes, clips, stickers and GIFs. Add **Freesound** when you need more sound effects and have the right API terms. Add **Cloudflare Stream** only when creators need video hosting. Test one new integration at a time.

No outside API supplies both an unlimited collection of unique Bengali jokes and unrestricted permission to personalize, download and remix them. A template is a blank starting point. A finished meme has a caption or punchline. Keep those categories distinct in retrieval and metrics.

| Need | Service | Credential location | Recommended placement |
| --- | --- | --- | --- |
| Personalized finished memes and reactions | Creator submissions and licensed regional collections | Existing auth and private storage. No content-vendor key for owned media. | Main feed after review |
| Ready-made memes, clips, GIFs and stickers | [KLIPY Partner Panel](https://partner.klipy.com/) | Client app key for the standard integration | Separate KLIPY search and trending screen |
| Classic templates | [Imgflip](https://imgflip.com/api) and [Memegen](https://github.com/jacebrowning/memegen) | No credential for the basic public listing examples | Templates and Studio where permitted |
| Short non-musical effects | [Freesound](https://freesound.org/apiv2/apply) | Server token, plus OAuth for original-quality download | Approved effects or sound search under applicable terms |
| Alternative GIF and sticker search | [GIPHY dashboard](https://developers.giphy.com/dashboard/) | Client integration key | Separate branded picker |
| Public video discovery | [YouTube Data API](https://developers.google.com/youtube/registering_an_application) | Restricted server key for public search | Dedicated YouTube results and official player |
| Creator video processing | [Cloudflare Stream](https://developers.cloudflare.com/stream/get-started/) | Account ID and private Stream token | Approved first-party uploads |
| Reusable source material | [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) | Public read queries generally need no key | Curate backgrounds and effects after checking each file |

Provider access and limits below are based on public documentation checked on 28 December 2026. Check the dashboard and current agreement before activating a source. Account-specific terms control actual access. The credential names in this guide are configuration names. Only the account holder or an authorized maintainer can issue live credentials. No real secrets are included.

### A. KLIPY for a ready-made meme picker

1. Sign in to the [Partner Panel](https://partner.klipy.com/), select **API Keys**, create the platform for this website and obtain the testing app key. Follow the [quickstart](https://docs.klipy.com/) for attribution. Testing is listed at 100 requests per hour. Request production access through the panel after testing.
2. Use a dedicated client module and view, for example `src/components/memes/KlipyPicker.jsx`. Configure the approved public client key through `VITE_KLIPY_APP_KEY`. A web client key is visible to users. Keep any account management credential separate.
3. Use the documented [Meme Trending](https://docs.klipy.com/memes-api/memes-trending-api), [Meme Search](https://docs.klipy.com/memes-api/memes-search-api) or [Clip Search](https://docs.klipy.com/clips-api/clips-search-api) endpoints on opening the picker or submitting a query. Example URL patterns follow.

```text
https://api.klipy.com/api/v1/{app_key}/static-memes/trending?page=1&per_page=20
https://api.klipy.com/api/v1/{app_key}/static-memes/search?q=cricket&page=1&per_page=20&locale=bn_IN
https://api.klipy.com/api/v1/{app_key}/clips/search?q=shocked&page=1&per_page=20
```

4. Build query parameters with `URLSearchParams`. Treat `bn_IN` as a localization test, never a promise of Bengali inventory. Verify endpoint-specific fields and permitted content filters in the panel. Avoid sending a stable `customer_id` unless the integration needs it and the user has permitted that use. Never pass an email, account ID or taste vector. Wire required reporting and share actions per the chosen product.
5. [KLIPY's integration requirements](https://docs.klipy.com/integration-requirements) call for client-originated requests, unchanged media URLs, preserved result composition and ordering, and a separate result area. Do not proxy, cache, blend, locally filter, rescore or insert your own cards into that result set under the standard integration. Configure filtering with the provider. If required safety or privacy controls cannot be met, keep the picker disabled. Obtain written approval for nonstandard use.

### B. Imgflip and Memegen for templates

- The existing `imgflip` adapter calls [`GET https://api.imgflip.com/get_memes`](https://imgflip.com/api). The public example lists popular templates without a key. Read `data.memes`. Map `id`, `name`, `url`, `width` and `height`. Retain the native ID. Do not expect every request to supply new finished jokes.
- The `memegen` adapter reads [`GET https://api.memegen.link/templates/`](https://api.memegen.link/templates/). Use `id`, `name` and `blank`. The [open-source server](https://github.com/jacebrowning/memegen) is useful for understanding generation. Its code license does not establish rights to every template.
- If the limited list proves insufficient, [Imgflip API Settings](https://imgflip.com/api-settings) issues an API key. Store it as `IMGFLIP_API_KEY` on the server. The current [API reference](https://imgflip.com/api) uses bearer authentication. `POST /search_memes` is a premium form-encoded template search with `query`. Avoid paid search for routine scrolling. Keep personal captions in the existing browser editor unless users expressly choose an external generator.
- Sync approved listing metadata daily at most to begin with. If a response fails validation, preserve the last permitted version. Gate downloads and Studio editing separately from discovery.

### C. Freesound for sound effects

1. Create an account, [apply for a credential](https://freesound.org/apiv2/apply) and describe the app accurately. Save the token as `FREESOUND_API_KEY` on the server. [API terms](https://freesound.org/docs/api/terms_of_use.html) provide free noncommercial access. For commercial use contact Freesound about licensing. A CC0 item does not waive API terms.
2. For search, call `GET https://freesound.org/apiv2/search/` with `Authorization: Token <server token>`. Use `fields` to get metadata in one request. Start with reviewed effect queries such as “crowd gasp”, “boing” and “buzzer”. The following builds a metadata request without executing it.

```js
const url = new URL('https://freesound.org/apiv2/search/')
url.search = new URLSearchParams({
  query: 'crowd gasp',
  filter: 'duration:[0.2 TO 8] license:"Creative Commons 0"',
  fields: 'id,name,username,license,url,duration,previews,tags',
  page: '1',
  page_size: '20'
}).toString()
const headers = { Authorization: 'Token ' + process.env.FREESOUND_API_KEY }
```

3. Validate the returned license URL, creator, duration, actual type and source link. If the filter syntax or license metadata changes, reject unverified rows. Keep the provider and author credit. Use permitted preview URLs from `previews` only after a tap. Original-quality downloads require the documented OAuth2 flow. The existing audio proxy allowlist alone does not authorize copying.
4. The [overview](https://freesound.org/docs/api/overview.html) lists standard limits of 60 requests per minute and 2,000 per day, with tighter limits for certain actions. Respect the lower applicable budget. See [authentication](https://freesound.org/docs/api/authentication.html) and [search fields](https://freesound.org/docs/api/resources_apiv2.html). Use authentic creator submissions for region-specific spoken jokes. Do not assume a sound effect library has reusable film dialogue.

### D. GIPHY as an alternative GIF picker

Create an app at the [developer dashboard](https://developers.giphy.com/dashboard/), choose the documented API or SDK integration, add the required Powered By GIPHY branding, then apply for production. The [API guide](https://developers.giphy.com/docs/api/) lists 100 calls per hour for beta keys. Production access and pricing require review. Use a dedicated client key such as `VITE_GIPHY_APP_KEY` only for the intended public integration.

Call `https://api.giphy.com/v1/gifs/search` or `/v1/stickers/search` with `api_key`, `q`, the appropriate `rating` and documented paging fields. Use a user-triggered picker with provider order and branding. Follow GIPHY's client-side request, attribution and analytics requirements. No server proxy, media or result caching, custom reordering or mixed grid. Prefer one provider picker at launch to reduce complexity and third-party exposure.

### E. YouTube and Vimeo for official players

For known permitted public embeds, use the official player path. The existing project uses channel metadata and oEmbed. A Data API key is useful when you add public video search.

1. In [Google Cloud](https://console.cloud.google.com/) create or select a project, enable **YouTube Data API v3** in the API Library, then open **Credentials → Create credentials → API key**. Follow [Google's setup](https://developers.google.com/youtube/registering_an_application) and restrict the key to that API and the appropriate application environment. Keep `YOUTUBE_API_KEY` on the server.
2. Use [`search.list`](https://developers.google.com/youtube/v3/docs/search/list) for explicit searches with `part=snippet`, `type=video`, `videoEmbeddable=true`, `videoSyndicated=true`, `safeSearch=strict`, `q` and `maxResults`. Follow `nextPageToken`. Check [`videos.list`](https://developers.google.com/youtube/v3/docs/videos/list) for status and duration. Unavailability can still vary by viewer or region.
3. The current [quota calculator](https://developers.google.com/youtube/v3/determine_quota_cost) lists a separate default allowance of 100 search calls a day. Each results page consumes a call. Confirm the actual project quota. Never call search for every swipe or keystroke.
4. Use a separate results view. Present the authorized title, thumbnail, channel and source. Preserve official controls and branding. Move the app's overlay buttons **outside** the embedded player. Never download video, extract sound, create a local mirror or turn YouTube statistics into your own engagement score. Respect the [developer policies](https://developers.google.com/youtube/terms/developer-policies), including refresh or deletion deadlines for stored metadata, and [player requirements](https://developers.google.com/youtube/terms/required-minimum-functionality).
5. For Vimeo, honor [embedding privacy](https://help.vimeo.com/hc/en-us/articles/12427906892689-Use-oEmbed-with-private-videos). If playback is restricted, offer an authorized source link or mark it unavailable. Never seek a direct stream as a workaround.

### F. Hosting your own clips and collecting original content

Start with original regional packs from contributors who can authorize the intended uses. Record the creator, attribution, publication territory if applicable, allowed actions, expiry and withdrawal contact. Give creators a clear submission form, a preview and a way to remove their work. Ask for original punchlines, short reaction videos, effects or spoken reactions, with native-script and transliterated labels. Rights for a film still or recorded dialogue can differ from rights to a contributor's caption.

With small permitted files, use private Supabase Storage and a signed delivery path. If video transcoding and adaptive playback become operational problems, use Cloudflare Stream.

1. Enable Stream in the selected Cloudflare account, review costs and generate a scoped [Stream Write token](https://developers.cloudflare.com/api/resources/stream/subresources/direct_upload/methods/create). Store `CF_ACCOUNT_ID` and `CF_STREAM_API_TOKEN` on the server.
2. Authenticate the creator and check per-user quotas. Request a short-lived, single-use upload URL through `POST /accounts/{account_id}/stream/direct_upload` with a duration limit. Use [direct creator uploads](https://developers.cloudflare.com/stream/uploading-videos/direct-creator-uploads/) and require protected playback before approval. The client receives the upload URL only.
3. Verify the [processing webhook](https://developers.cloudflare.com/stream/manage-video-library/using-webhooks/) using the provider procedure and server-side secret. Deduplicate notifications. Record ready or failed processing. Ready still needs moderation and permission checks.
4. Add a [supported HLS or DASH player](https://developers.cloudflare.com/stream/viewing-videos/using-own-player/) or the official player. The current MP4 fallback and byte-range proxy cannot stand in for a streaming manifest player. Measure start time, stalls and bandwidth before broad rollout.

For additional reusable ingredients, use public Wikimedia Commons file search with [MediaWiki Search](https://www.mediawiki.org/wiki/API:Search) in file namespace 6 and [Imageinfo](https://www.mediawiki.org/wiki/API:Imageinfo) for `url`, `mime` and `extmetadata`. Send a [descriptive User-Agent](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy). Review the original file page for author and terms. [CC0](https://creativecommons.org/publicdomain/zero/1.0/) is the simplest starting collection. If accepting [CC BY](https://creativecommons.org/licenses/by/4.0/), preserve the required attribution, license and modification credit through exports. Skip unclear rights, incompatible restrictions and unsupported attribution requirements. This is an ingredient library, so count only finished, reviewed creations as new memes.

### G. Decisions on existing and frequently suggested sources

| Source | Decision and reason |
| --- | --- |
| Bangla Meme | High priority for a partnership because of the current Bengali coverage. Its [credits page](https://banglameme.com/credits/) says ownership stays with original rightsholders. Verify feed access, previews, hotlinking, ranking and app usage before enabling catalog imports. |
| MemeDesh, Indian Meme Templates, Telugu Adda | Preserve credits. [MemeDesh terms](https://memedesh.com/terms.html) caution against excessive automated access and republishing the library. A WordPress endpoint or HTML parser is a technical interface. Get separate approval for the intended reuse and use link-only or disabled mode where appropriate. |
| Myinstants and Soupup | The ZIP contains curated links and a search adapter. Verify item provenance, API scope and any reuse grants before indexing or enabling downloads. No blanket commercial permission was established in this review. |
| Reddit and `meme-api.com` | The [Meme API repository](https://github.com/D3vd/Meme_Api) describes a third-party source. Under [Reddit's Responsible Builder Policy](https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy), seek the required explicit approval, including written commercial approval where applicable. Disable unapproved Reddit ingestion and bundled records. A wrapper cannot provide this permission for your app. |
| Tenor | Skip for a new integration. [Google's quickstart](https://developers.google.com/tenor/guides/quickstart?hl=en) says new API clients have not been accepted since January 2026. |
| Instagram | Use Meta's engineering articles as design references. No Instagram credential is needed. Do not use private endpoints, copy a user's feed or depend on scraped Reels. |

### H. How to test which API is actually best

Evaluate each product in its intended use. Do not compare a blank-template API to a finished-joke search by total result count. For a human review, try native and transliterated queries such as `পরীক্ষার আগের রাত`, `exam er ager rat`, `শেষ বলে ছক্কা`, `last ball six`, `kya yaar` and the existing test phrase `শাট আপ`. Include Marathi and Malayalam to expose the smallest clip pools.

For each format and language, try 10 queries and review the first 10 results in the permitted interface. Record aggregate observations only where allowed. Start with these trial criteria.

| Measure | Proposed pilot target |
| --- | --- |
| Relevant, correctly labeled and useful results | At least 7 of 10 for the median query |
| Safe and permitted for the proposed placement | Every displayed item |
| Broken previews on tested devices | Under 2% |
| Near duplicates in a sampled result page | Below 10% |
| Fresh supply for a rankable collection | Track net approved unique additions per week, after removals |
| Cost | Compute monthly subscription, request charges, processing, storage and delivery per 1,000 successful displays |

Use measured local performance before paying. A service that wins in English may fail Bengali queries. A provider that disallows reranking cannot win the personalized-feed category regardless of search relevance.

## 11. Configuration, privacy and reliability

### Environment variables

Keep the existing public app configuration. The following is a **template** for the agent to merge into `.env.example`. Blank optional settings mean the adapter is disabled. All flags here except the existing app settings and `LIBRARY_NETWORK` must be implemented.

```dotenv
# Existing browser-safe settings
VITE_COMMUNITY_BACKEND=
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
VITE_TELEGRAM_PACK_IMPORT=

# New public switches and intentionally public provider app identifiers
VITE_FEED_MODE=local
VITE_MIXED_AUDIO=false
VITE_KLIPY_APP_KEY=
VITE_GIPHY_APP_KEY=

# Node runtime and worker only
LIBRARY_NETWORK=off
FEED_BACKEND=local
FEED_PROFILE_SYNC=false
FEED_APPROVED_PROVIDERS=
FEED_DATABASE_URL=
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
CRON_SECRET=
IMGFLIP_API_KEY=
FREESOUND_API_KEY=
YOUTUBE_API_KEY=
CF_ACCOUNT_ID=
CF_STREAM_API_TOKEN=
CF_STREAM_WEBHOOK_SECRET=
```

- For M1 use `local` with no additional vendor key, no paid worker and no network refresh. For M3 enable `FEED_BACKEND=postgres` on staging, then `VITE_FEED_MODE=server`. The client switch cannot grant a capability that the server disabled. An empty external allowlist denies all external imports. Keep approved owned starter fixtures available.
- Get the project URL and publishable key from the [Supabase project settings](https://supabase.com/docs/guides/api/api-keys). Use the same project for browser and server. The database connection string comes from **Connect** with the dedicated role. Never use a secret or service-role key in a browser build. Never place secrets in `supabase/client.json`, Firebase client configuration, the starter index or a Git commit.
- The supplied `.gitignore` covers `.env` but omits other environment file variants. Add `.env.*` with `!.env.example` before using other local files. Vite exposes `VITE_*` at build time as described in its [environment guide](https://vite.dev/guide/env-and-mode). Only deliberately public client configuration belongs there. If an integration requires a private credential, do not prefix it with `VITE_`.
- Server secrets must exist in `process.env` before the Node entry runs. In development, use the shell's secret injection or a Node command such as `node --env-file=.env --import tsx server.ts` with the installed dependency. Vite's client environment handling alone does not configure every Node script. [Node environment reference](https://nodejs.org/api/environment_variables.html).
- On Vercel use project environment settings with distinct preview and production credentials, redeploy after a browser variable change, mask request logs, set budget alerts and revoke or rotate exposed credentials. Test the public bundle for secret values. Disable a failing adapter independently of the feed.

### Privacy defaults

1. Extract consent reading from `src/components/layout/CookieConsent.jsx` into a shared module usable before React. The current storage key is `sticker-cookie-consent` and the cookie is `sticker_consent`. The existing essential-only choice does not by itself guard every taste read or write in the ZIP.
2. Offer **Personalized recommendations** separately from account sync. With no choice, essential-only or ineligible users, use contextual recommendations from explicit current filters, reviewed popularity and a fresh visit seed. Disable behavioral learning, cross-visit history and event uploads. Keep only necessary same-visit continuity and explicit user controls. Make the effect of disabling history clear.
3. For eligible users who choose device personalization, keep detailed history locally. Describe that compact preferences and limited exclusion IDs go to this site's own feed service. Never send raw viewing timelines, searches, uploads, contacts or emails to content providers. A direct provider picker necessarily sends that picker's search request and network information to the provider. Explain that before enabling it.
4. Enable account sync only as a separate informed choice. Never merge guest history into an account automatically. Scope caches, likes and queued events by viewer. Clear the old scope on account switches. Leave unrelated local Studio projects and saved work intact.
5. **Reset recommendations** clears learned weights, exposure history, prior openings and outstanding learning events for that scope. Increment the profile epoch and reject stale writes. Keep explicit hides, blocks, follows and saved boards. Extend `RegionOnboarding.jsx` and the current reset callback, which otherwise clears hidden state. Disabling sync offers server-side deletion. Provide a separate full account deletion path.
6. Proposed retention defaults are 24 hours for opening IDs, seven days for recent views and up to 30 days for permitted raw feedback. Expire inactive learned profiles after 90 days. Purge personal rows on deletion and account removal. Apply shorter source-specific limits. Do not include individual histories in dashboards or logs.
7. As a conservative product default, provide a contextual experience with behavioral profiling disabled for children and when eligibility is uncertain. Avoid sensitive-interest inference, precise location, fingerprinting and advertising profiles. Review applicable age, consent and regional rules before activating behavioral learning. For an India launch, include [India's Digital Personal Data Protection Act, section 9](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf#page=8) and current commencement rules in that review. Confirm the applicable requirements for the launch market before release.

### Media delivery and performance

- Preserve `networkPlan`. The current initial visual sizes are 8 for Save-Data, 12 on slow connections and 20 otherwise. Audio starts four higher. Ordinary continuations are 20 visual or 24 sound cards. Keep an accessible **Load more** control alongside the observer, a single in-flight continuation and cancellation on changes.
- Keep `clipBuffer.js` and the first-node handoff. Current prefetch expects absolute HTTPS links. Explicitly support validated same-origin asset paths in the new adapter. Resolve them against the trusted app origin and never wrap an app path inside `/api/meme-video?url=…`. Use a v3 presenter instead of blindly applying `present()`.
- Preserve keyboard controls, visible focus, captions, mute and pause. Play only the visible card. Disable speculative media on Save-Data, reduced motion or offline. Preload up to two next direct clips on slower links and three on fast links only after the active one has a safe playback buffer. A stall cancels speculative work.
- Keep the virtualized image grid. `ClipFeed.jsx` currently maps every wrapper even when only nearby players mount. For long sessions use windowed wrappers with spacers, stable IDs, scroll restoration and snap tests. Window Sound FX too. Retain a bounded cache of page metadata and rehydrate old committed pages by ID on Back. Never lose the active card or keep unbounded DOM nodes.
- Validate all media permissions server-side. Use scoped signed URLs with short expiries for private storage. For permitted proxies enforce HTTPS, exact host and path rules, public network destinations, redirect checks, MIME, byte limits, timeouts and single-range handling. Preserve `206` and `416` semantics. Never make the general URL import feature an automatic feed source.
- `vercel.json` currently uses `Content-Security-Policy-Report-Only`. Add only the approved delivery origins to the appropriate directives, inspect reports and test before enforcement. Keep `src/pwa/sw.js` bypassing personalized APIs and third-party provider grids. Keep the existing offline shell.
- Start with measurable budgets, e.g. warm server page p95 below 350 ms, first card visible p75 under 1.5 s on a defined fast-4G lab profile and no provider lookup on the normal feed path. Record cold starts and first playing frame separately. Treat these as proposed targets until measured on real devices.

Engineering references · [OWASP sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) · [REST security](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) · [URL fetching](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) · [File uploads](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) · [API key management](https://cloud.google.com/docs/authentication/api-keys-best-practices)

## 12. Build and release plan

Use small reviewable changes. Keep the feed functional with every optional provider disabled. The file paths for new modules are suggested names, relative to the repository root.

| Milestone | Work for the coding agent | Exit condition |
| --- | --- | --- |
| M0 · Reproduce and protect | Capture the baseline in Section 13. Add `tests/feed-visit.test.js` and fixture-only catalogs for known timestamps, duplicate families, limited languages and revoked items. Add `server/library/policy.js` and a provider registry with reviewed flags. | The new visit regression fails against the old implementation. Permission tests can run without external services. |
| M1 · Fresh return | Implement Section 4 in `src/services/feedVisit.js`, `src/feed-start.js`, `feedLoader.js`, `feedRequest.js`, `useMemeFeed.js` and `server/library/feed.js`. Add the consent gate and viewer-scoped storage now. | With permitted history and sufficient inventory, a reload gets different cards. Back restores position. Preload plus mount makes one request. No new API key. |
| M2 · Shared interests | Create `src/services/feedEvents.js` and `server/feed/rank.js`. Reuse the existing taste, search and region utilities. Update `MemeCard.jsx`, `ClipPlayer.jsx`, `SoundFxTab.jsx`, `CollectionPicker.jsx` and `SharedPage.jsx`. Add explanation and hide controls. | Saves influence new eligible content in another format. Passive playback, failed actions and duplicate events cannot inflate the profile. |
| M3 · Shared production state | Add migrations, `server/feed/store.js`, `server/feed/handler.js` and `server/feed/events.js`. Register all Section 7 routes in Express and Vercel. Add `src/services/feedV3.js` and a versioned card presenter. | Two instances can alternate pages. Replayed requests are stable. Database role isolation, consent, expiry and reset tests pass. |
| M4 · Community supply | Add `server/feed/community.js`, paged Gallery and Following, verified creator uploads, revocation and optional mixed sound cards. Keep `src/services/cloudShareOps.js` compatible. | A followed post outside the newest 60 public posts is discoverable. An unlisted item never appears publicly. |
| M5 · Ingestion and optional APIs | Add `scripts/ingest-feed.mjs` and `server/feed/jobs.js`. Use fixtures first. Pilot one approved provider and optionally a separate picker. Update CSP, `docs/MEDIA-LIBRARY.md` and `src/routes/InfoPage.jsx`. | An unavailable provider never blocks browsing. Rate limits, rights, attribution and takedown behavior are verified. |
| M6 · Tune | Add cohort metrics and experiments. Measure the actual need for embeddings or learned prediction. | Ship only changes that improve useful outcomes without increasing repeat, hide or playback error rates beyond agreed limits. |

**Compatibility note.** Preserve the original snapshot checks as offline diagnostics. Where production policy now excludes a sample provider, use explicitly approved synthetic fixtures in the functional tests. Keep parser and permission tests separate. A test may never grant production access to an unverified catalog.

**Deployment and rollback**

1. Run tests locally. Apply migrations to an isolated test database, verify roles and check query plans with representative data. Run the starter importer twice. The second import must create no duplicate items or fake new timestamps.
2. Release the backward-compatible server first. Compare local and production candidates on fixed fixtures. Add a server-controlled cohort switch, starting with internal testing then 5%, 25% and 100% if stable. Persist an experiment assignment only when allowed. Treat these as proposed increments.
3. A new build must tolerate old cached clients. Include the protocol and model version in requests and metrics. Keep prior catalog revisions available for active chains. Make timeouts and provider failures visible in diagnostics without logging private payloads.
4. To roll back, disable the failing provider, mixed audio or sync independently. For a server fault, revert the cohort to the tested local path and deploy the corresponding client mode if needed. End incompatible chains explicitly. Keep live deletion, consent and permission enforcement active on every fallback. Preserve existing tables and user data.

**Success measures.** Count meaningful actions per 100 qualified impressions, impressions followed by hides or reports, unique items per 50 slots, distinct creators per 20, first-page overlap between eligible visits, median playable inventory by language, and playback or preview failures. Separate signed-in and guest cohorts, media formats, network conditions and tiny catalogs. A high completion rate for one-second effects should never decide the ranking of 30-second clips.

**Supply calculation.** A person consuming 40 unique cards a day needs 280 eligible items to cover seven days before any new imports. At that pace 180 Bengali clip records cover at most 4.5 days before rights checks or broken links. Solve the shortfall with approved additions and a visible earlier-picks choice. Increasing a page limit does not create content.

## 13. Verification kit

### Reproduce the original snapshot

From the unmodified project root in Bash, use Node.js 22.14 or later as specified in `package.json`. I ran the following targeted suite on Node.js 24.24.0. The library test temporarily enables a mocked provider to test concurrency.

```bash
LIBRARY_NETWORK=off node --test \
  tests/fast-feed.test.js tests/library.test.js tests/clip-playback.test.js \
  tests/clip-buffer.test.js tests/meme-feed.test.js tests/region-mix.test.js \
  tests/taste-profile.test.js tests/meme-search.test.js tests/dhash.test.js
```

The diagnostic below exercises the existing API handlers in memory with no external fetches. It prints the counts and demonstrates the current cache branch. It is intended for the **original** source. Replace the cached-return expectation with the new entry tests once M1 is implemented.

```bash
LIBRARY_NETWORK=off node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { libraryHandler } from './server/library/feed.js'
import { DEFAULT_MEME_PREFS } from './src/services/regionMix.js'
import { feedKey, firstPage, readFeed } from './src/services/feedLoader.js'

async function request(kind, body) {
  let result
  await libraryHandler(kind)({ method: 'POST', body }, {
    setHeader() {},
    status(code) { throw new Error('Unexpected status ' + code) },
    json(data) { result = data }
  })
  return result
}

for (const kind of ['image', 'video', 'audio', 'mixed']) {
  let cursor = ''
  const rows = []
  const visited = new Set()
  do {
    assert(!visited.has(cursor), 'repeated cursor')
    visited.add(cursor)
    const page = await request(kind, {cursor, seed: 'test', view: 'cards', limit: 40})
    rows.push(...page.items)
    cursor = page.nextCursor
  } while (cursor)
  assert.equal(new Set(rows.map(x => x.id)).size, rows.length)
  console.log(kind, rows.length, 'bn', rows.filter(x => x.language === 'bn').length,
    'dated', rows.filter(x => x.createdAtMs > 0).length)
}

let calls = 0
globalThis.fetch = async (url, init) => {
  calls++
  const body = init.body ? JSON.parse(init.body) :
    Object.fromEntries(new URL(url, 'http://localhost').searchParams)
  return Response.json(await request('video', body))
}
const key = feedKey({media: 'video', language: 'bn', prefs: DEFAULT_MEME_PREFS})
const first = await firstPage(key)
const returned = readFeed(key) || await firstPage(key)
assert.equal(calls, 1)
assert.equal(returned, first)
const refreshed = await firstPage(key, undefined, returned)
const ids = new Set(first.items.map(x => x.id))
const overlap = refreshed.items.filter(x => ids.has(x.id)).length
console.log('first', first.items.length, 'requests after refresh', calls, 'overlap', overlap)
assert.equal(calls, 2)
assert.equal(overlap, 0)
JS
```

Expected snapshot totals are **501, 347, 291, 848** in that order. The simulated manual refresh should show two cumulative requests with no overlapping IDs. These figures are a diagnostic for this ZIP. Do not hard-code them into tests for future catalogs.

### Acceptance tests for the new implementation

| Test | Setup | Required result |
| --- | --- | --- |
| Fresh entry | 80 approved unique clips, 20 per page, history enabled, reload after 3 seconds | Zero overlap with the prior opening. Same explicit filters. A different visit ID. |
| Narrow pool | 27 eligible items, 20 seen recently | Seven new cards, then an earlier-picks control. No invented rows or silent switches. |
| Stable paging | 1,000 unique eligible records, 50 pages of 20, no exclusions | Exactly 1,000 unique IDs and a final null cursor. Retrieval continues past 600. |
| Concurrent retry | Two requests on the same cursor reach different workers | Same committed page and next cursor. One write. No skipped page. |
| Live change | Insert a new item, hide an upcoming card and revoke another between pages | New item waits for refresh. Hidden and revoked cards disappear. Earlier visible order remains stable. |
| Cross-format | Save a cricket image. Compare equal-quality cricket and unrelated clips or sounds with a fixed seed. | Matching topic scores increase. Silent audio and prefetch have no influence. |
| Event integrity | Reuse an event ID, repeat a save, unlike, seek, loop, force stalls and cancel a share | No duplicate rewards, negative error signals or manufactured completions. |
| Private data | Sign in as A, sign out, switch to B, submit a cursor from A, then reset with pending events | No data crossover. Stale events and mismatched cursors are rejected. |
| Essential only | Disable history, reload, inspect network, local storage and server records | No learned weights, durable viewing history or behavioral event uploads. Explicit filters still work. |
| Community | Follow a creator whose sole public sticker sits at position 75 globally. Include unlisted and removed siblings. | Only the public permitted sticker appears in Following. Unfollow removes it. |
| Regional search | Test `শাট আপ`, `என்னடா`, `పెద్ద స్కెచ్`, an empty mood and a rapid switch from Bengali to Hindi | Correct script handling, stable results, no late stale response or accidental fallback. |
| Source controls | Try restricted media in grid, viewer, deck, Saved export, Studio and file APIs | Every surface enforces the same rights. A disabled provider never leaks from a bundled index. |
| Provider failure | Mock a timeout, malformed HTML, empty result, 429, expired permission and duplicate notification | Serving continues. The last permitted catalog survives. Revoked items stay gone. |
| Low bandwidth | Test reduced motion, Save-Data, offline, background tab and rapid clip swipes | One active player, no unwanted audio, bounded memory and accessible retry controls. |

### Final project checks

After installing dependencies, run the complete repository checks with mocked provider traffic. The original `npm run lint` covers Firestore rules only. Add explicit JavaScript checks for new modules.

```bash
npm ci
LIBRARY_NETWORK=off npm test
npm run lint
npm run build
LIBRARY_NETWORK=off npm start
```

Use `npm run dev` for development. Test both the production server and the Vercel preview. A static Vite preview or standalone HTML build does not provide these API handlers. Check `/shared` from a cold open, reload, browser Back, tab switching and an authenticated account change. Include at least one real mobile browser. Test database policies and concurrency with isolated users in staging. A passing loader test cannot prove real device playback, provider access or database isolation.

**Definition of done.** A returning viewer with history enabled gets a different opening when inventory allows. Their choices influence later uncommitted recommendations across media. Scroll position stays stable. Search and Following honor explicit intent. Restricted media stays within permitted actions. Exhaustion is clear. The feed remains usable when every optional API is unavailable.
