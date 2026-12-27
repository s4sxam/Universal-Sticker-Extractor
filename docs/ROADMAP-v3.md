# Universal Sticker Extractor — v3.0 Feature Roadmap, Algorithms & Visual Design Spec

> **Status:** Proposal & Engineering Specification  
> **Target Release:** v3.0 ("Infinite Meme Library, Smart Discovery & Tactile Motion Studio")  
> **Baseline Codebase:** `universal-sticker-extractor` v2.0.0 (React 18 · Vite 5 · Express 5 · Konva · Firebase Auth/Firestore · Dexie · ONNX Runtime Web)

---

## Table of Contents

1. [Executive Summary & Codebase Alignment](#1-executive-summary--codebase-alignment)
2. [Quick Audit of Current Codebase Opportunities](#2-quick-audit-of-current-codebase-opportunities)
3. [Part A — Core Requested Features (Detailed Spec)](#3-part-a--core-requested-features-detailed-spec)
   - [3.1 Download Any Meme from URL (Universal Meme Fetcher)](#31-download-any-meme-from-url-universal-meme-fetcher)
   - [3.2 Never-Ending Meme Library (Infinite Scroll + Skeleton Loading)](#32-never-ending-meme-library-infinite-scroll--skeleton-loading)
   - [3.3 Dual-Mode Search: By Name & "Describe-a-Meme" Finder](#33-dual-mode-search-by-name--describe-a-meme-finder)
   - [3.4 OTT-Style First-Visit Language & Region Onboarding](#34-ott-style-first-visit-language--region-onboarding)
4. [Part B — Algorithms for Discovery, Personalization & UX](#4-part-b--algorithms-for-discovery-personalization--ux)
   - [4.1 Regional + International Feed Mixing Algorithm](#41-regional--international-feed-mixing-algorithm)
   - [4.2 Hybrid Meme Ranking & Diversity Re-Ranking (MMR)](#42-hybrid-meme-ranking--diversity-re-ranking-mmr)
   - [4.3 Privacy-First On-Device Implicit Feedback Loop](#43-privacy-first-on-device-implicit-feedback-loop)
   - [4.4 Hybrid Name + Hinglish + "Describe-a-Meme" Search Algorithm](#44-hybrid-name--hinglish--describe-a-meme-search-algorithm)
   - [4.5 Perceived-Performance & UX Micro-Algorithms](#45-perceived-performance--ux-micro-algorithms)
5. [Part C — Additional Feature Ideas (Recommended Additions)](#5-part-c--additional-feature-ideas-recommended-additions)
6. [Part D — Textures, Surfaces & Depth System](#6-part-d--textures-surfaces--depth-system)
7. [Part E — Typography & Multi-Script Font System](#7-part-e--typography--multi-script-font-system)
8. [Part F — Motion Design, Micro-Interactions & Animations](#8-part-f--motion-design-micro-interactions--animations)
9. [Part G — API Contracts, Data Schemas & Security Blueprint](#9-part-g--api-contracts-data-schemas--security-blueprint)
10. [Part H — Phased Rollout, Testing & Performance Budgets](#10-part-h--phased-rollout-testing--performance-budgets)

---

## 1. Executive Summary & Codebase Alignment

Universal Sticker Extractor already excels at **local, privacy-first ZIP extraction**, **animated TGS/WebP/Video previews**, **Konva-based Sticker Studio**, **on-device background removal (`u2netp.onnx`)**, and **Firebase community sharing**.

v3.0 expands the **Meme Discovery & Creation loop** so users can:
1. **Paste any meme URL** and instantly preview, convert, edit in Studio, or download it.
2. **Browse a never-ending, zero-jank meme library** with infinite scroll and custom **skeleton shimmer loading**.
3. **Find any meme** either by **exact/fuzzy name** OR by **describing what happens in it** (e.g., *"two red buttons guy sweating"* or *"Indian uncle disappointed hands on hips cricket"*).
4. **Pick regions & languages on first visit like an OTT app** (India — Hindi/Hinglish, Tamil, Telugu, Malayalam, Kannada, Bengali, Marathi, Punjabi, Gujarati — plus International, Anime/Japan, K-Drama/Korea, LATAM, etc.) while optionally keeping International memes mixed in via a transparent blending algorithm.
5. **Experience a tactile, cohesive visual system** with analog grain textures, die-cut vinyl sticker depth, multi-script meme fonts, and snappy spring-based motion choreography.

> **Web vs. Standalone Parity Rule:**  
> Live URL fetching, the infinite remote meme feed, and semantic remote discovery run in the **Web App** (and degrade gracefully when offline). The **Standalone HTML** build (`npm run standalone`) continues to work offline for local ZIPs, Studio editing, backups, and bundled local template previews.

---

## 2. Quick Audit of Current Codebase Opportunities

Based on the current repository snapshot, these concrete integration points matter for v3.0:

| Area | Current State in Repo | v3.0 Action |
| --- | --- | --- |
| **Meme Feed API** | `server.ts` mounts `GET /api/memes` & `GET /api/meme-image` (`server/meme-api.js`). `vercel.json` only rewrites `/share/:shareId` and `/creator/:creatorId`. | Add serverless API parity (or deploy proxy route for `/api/*`) plus new `POST /api/fetch-meme` and cursor pagination on `GET /api/memes`. |
| **CSP Headers** | `vercel.json` `img-src` allows `'self' blob: data: https://*.googleusercontent.com`. | Routing external images through `/api/meme-image` preserves strict CSP without opening wildcard `img-src *`. |
| **Memes Tab UX** | `src/routes/SharedPage.jsx` loads a flat list with `<LoaderCircle /> Loading live popular memes…`. | Replace spinner with card-accurate skeleton shimmer grid, `IntersectionObserver` infinite scroll, scroll restoration, and dual-mode search. |
| **Language / Region** | `src/App.jsx` resets `localStorage.removeItem('sticker-lang')` and locks `lang = 'en'`, while `hi.json`, `help-hi.json`, `media-hi.json` and `Noto Sans Devanagari Variable` already exist in the repo. | Re-enable user-controlled UI language separately from **Meme Content Region/Language** so a user can keep English UI while seeing Hindi + Tamil + International memes (or vice versa). |
| **Design Tokens** | `src/styles/tokens.css` uses `#101012` dark bg, `#ffcf48` gold, `#bc9cff` lilac, `#73bcff` blue, `#ff88a7` pink, and light mode `#fbfaf7`. | Extend `tokens.css` with **texture**, **shadow/depth**, **font**, **motion/easing**, and **skeleton shimmer** tokens (zero breaking changes). |
| **Studio Animations** | `src/studio/Inspector.jsx` supports `None`, `Bounce`, `Shake`, `Spin`, `Float`, `Pulse`. | Upgrade with `PeelIn`, `ZoomSlam`, `Wobble`, `Glitch`, `VHSJitter`, and `PopReveal`. |
| **Firestore Security** | `firestore.rules` enforces default-deny, verified email writes, `hasAll`/`hasOnly`, strict `.size()` bounds, and PII isolation. | Keep user onboarding prefs strictly in `localStorage` for guests and inside a schema-validated owner-only document/fields for signed-in users. |

---

## 3. Part A — Core Requested Features (Detailed Spec)

### 3.1 Download Any Meme from URL (Universal Meme Fetcher)

Let users paste **any direct image/GIF/video meme URL** or **supported meme page link** to preview, convert, edit in Studio, or save locally — without leaving the site or fighting CORS errors.

#### Where It Lives
- **Global Paste Entry:** Compact **"Paste meme URL"** bar inside `/shared?tab=memes` and inside the **DropZone** secondary pill row on `/` (`Drop ZIP` · `Paste meme URL` · `Try sample pack`).
- **Studio Import Dialog:** New tab/button inside `src/studio/StudioDialogs.jsx` (`panel === 'photo'`) -> **"Import from URL"**.
- **Global Keyboard Paste:** When not typing in an `<input>` or `<textarea>`, pasting an `http(s)://...` link shows a non-intrusive floating toast pill: *"Meme URL detected — Fetch & preview?"* (never auto-fetches without user click for privacy and bandwidth).

#### Supported Source Tiers
1. **Tier 1 — Direct Media URLs:** `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.avif`, `.mp4`, `.webm`, `.mov` (validated by magic bytes, not only file extension).
2. **Tier 2 — Meme Platform Page URLs:** Extract canonical media via server-side adapter (`imgflip.com/i/...`, `imgflip.com/memegenerator/...`, `api.memegen.link/...`, public Reddit post JSON links, Tenor/Giphy direct embeds, community `*/share/:id` links).
3. **Tier 3 — Generic OpenGraph Fallback:** Fetch only `<meta property="og:image">` / `twitter:image` with strict byte/time limits when a user pastes a meme blog/article page, displaying the detected image for confirmation before saving.

#### User Experience Flow

```text
[Paste / Type URL]
       │
       ▼
[Client Syntax Validation] ──(invalid)──► Inline shake + crisp hint ("Enter an https:// link")
       │
       ▼ (valid URL)
[Animated Scan Border + Skeleton Preview]
       │
       ▼  POST /api/fetch-meme
[Server SSRF-Safe Fetch + Magic-Byte Check + Size Cap (20 MB)]
       │
       ├──► Direct Error (404 / hotlink blocked / unsupported / too large)
       │        └─► Friendly inline recovery ("Save the file locally & drop it into Studio")
       │
       ▼  (success: returns typed Blob/stream + metadata JSON)
[Rich Preview Card]
  • Live media preview on calibrated checkerboard
  • Metadata chips: Width × Height · Format · Size · Transparency · Animated/Static
  • Format selector: PNG (transparent) · WebP · JPG (with matte color) · GIF (if video)
  • Quick tweaks: Trim empty edges · Add white sticker outline (0–24 px)
  • Actions: [Download]  [Copy PNG]  [Open in Studio]  [Save to Collection]  [Share]
```

#### Safety & Legal Guardrails
- **Strict SSRF Protection (Mandatory):** Block `localhost`, `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, IPv4-mapped IPv6, and non-`http(s)` schemes. Re-validate DNS & target IP on **every HTTP redirect** (max 3 redirects).
- **Hard Limits:** Connect timeout `5s`, total download timeout `12s`, max response size `20 MiB` (images/GIFs) / `30 MiB` (short video), max dimensions `4096 × 4096 px`.
- **Attribution Reminder:** Small muted line beneath preview: *"Only save or remix memes you have permission to use."* Matches existing `TermsPage` wording.

---

### 3.2 Never-Ending Meme Library (Infinite Scroll + Skeleton Loading)

Transform `/shared?tab=memes` from a static flat grid into an **endless, buttery-smooth discovery feed** blending live external sources, curated templates, and community drops.

#### Feed Architecture
- **Source Aggregator (`GET /api/memes`):** Merges paginated buckets from:
  - Curated multi-region template catalog (clean blank templates + rich metadata for instant regional & describe-mode results).
  - Live trending feeds (Imgflip, Memegen, SFW Reddit meme feeds, plus regional community feeds when enabled).
  - Public **Community Gallery** drops from Firestore `sharedStickers` (filtered by region/language tag when present).
- **Cursor-Based Pagination:** Returns `{ items, nextCursor, hasMore, mixSummary, totalEstimate }` in chunks of **20 items per page** (prevents duplicate cards when live rankings shift).
- **Layout:** Responsive **CSS Grid with Masonry-Ready Aspect Boxes** (`aspect-ratio` sent by API so every card reserves its exact box height **before** the image downloads — **zero layout shift / CLS ≈ 0**).
- **Infinite Scroll Trigger:**
  - Invisible sentinel element placed 2–3 rows before the bottom (`IntersectionObserver` with `rootMargin: '800px 0px'`).
  - Automatic pause after **120 loaded items** with a tactile **"Load more memes"** pill button (respects footer reachability and prevents runaway mobile data usage).
  - Clicking a card to visit `/share/:id` or `/studio` caches the feed snapshot + `scrollY` in `sessionStorage` so pressing **Back** returns to the **exact card and scroll position**.
- **DOM Virtualization:** Once loaded count exceeds `150` items, activate windowing (e.g., render viewport ± 3 rows or CSS `content-visibility: auto; contain-intrinsic-size: 260px 320px;`) so memory stays flat on mid-range Android devices.

#### Detailed Skeleton Loading Specification

Never show a lonely spinner (`<LoaderCircle />`) on the meme feed. Use **anatomy-matched skeleton cards** across three distinct loading states:

| State | Count | Behavior |
| --- | --- | --- |
| **Initial Load / Region Switch** | `12` cards (desktop) / `6` cards (mobile) | Full grid of varied-ratio skeleton cards (`1:1`, `4:3`, `4:5`) matching the real card anatomy. |
| **Infinite Scroll Tail Append** | `4` cards (desktop) / `2` cards (mobile) | Appended seamlessly below the last real row when fetching next cursor. |
| **Inline Retry Skeleton** | `1` compact status row | Shown beside a gentle retry button if a page fetch drops offline — **never wipes** already loaded memes. |

**Skeleton Card Anatomy:**
```text
┌─────────────────────────────┐
│  ░░░░░░░░░░░░░░░░░░░░░░░░░  │  ◄─ Media slot (aspect-ratio matches bucket,
│  ░░░░░ diagonal shimmer ░░  │     rounded 12px, subtle recessed surface)
│  ░░░░░░░░░░░░░░░░░░░░░░░░░  │
│  ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒         │  ◄─ Title bar (height: 14px, width: 68%, radius: 6px)
│  ▒▒▒▒▒▒▒▒   ▒▒▒▒            │  ◄─ Region badge + source/votes chip (10px tall)
│  ┌────┐ ┌────────┐ ┌─────┐  │
│  │    │ │        │ │     │  │  ◄─ 3 action pills (Download · Studio · Share, 36px tall)
│  └────┘ └────────┘ └─────┘  │
└─────────────────────────────┘
```

**Skeleton Rules:**
1. **Shimmer technique:** Animate a pseudo-element (`::after`) with `transform: translateX(-100%)` → `translateX(100%)` (GPU-composited; **never** animate `background-position` which triggers paint on every frame).
2. **Staggered Wave:** Offset shimmer start by `calc(var(--col, 0) * 90ms)` so the light sweep glides organically across the grid instead of flashing synchronously.
3. **Anti-Flicker Timing:** Delay skeleton appearance by `120ms` on fast cached requests; once shown, hold minimum `280ms` before cross-fading to real content (see [4.5 Perceived-Performance Algorithms](#45-perceived-performance--ux-micro-algorithms)).
4. **Image Blur-Up Reveal:** Render each card image at `opacity: 0; transform: scale(1.03)` over the skeleton background; once `img.decode()` finishes, smoothly transition to `opacity: 1; transform: scale(1)`.
5. **Accessibility:** Container carries `aria-busy="true"` and an `.sr-only` polite status announcement (*"Loading more memes…"*). Individual skeleton cards use `aria-hidden="true"`. Under `prefers-reduced-motion: reduce`, stop the moving gleam and use a subtle flat tinted placeholder.

---

### 3.3 Dual-Mode Search: By Name & "Describe-a-Meme" Finder

Users often either **know the meme name** (*"Drake"*, *"Baburao"*, *"Distracted Boyfriend"*) OR only **remember what it looks like / feels like** (*"guy choosing between two red buttons sweating"*, *"indian man hands on hips staring disappointedly"*, *"dog sitting in burning room saying fine"*).

#### Search Bar UX Anatomy
```text
┌──────────────────────────────────────────────────────────────────────┐
│ [🔍]  Search by name, quote, or describe it…        [Clear] [Filters]│
├──────────────────────────────────────────────────────────────────────┤
│ Mode:  (● Smart Auto)   ( By Name )   ( Describe it )   [📷 Visual] │
└──────────────────────────────────────────────────────────────────────┘
  Try: "two buttons sweating"  ·  "disappointed cricket fan"  ·  "hera pheri"
```

#### Mode 1 — Name, Quote & Transliteration Search
- **Exact & Prefix Match:** *"drake"* → Drake Hotline Bling.
- **Typo Tolerance:** Normalized Damerau-Levenshtein / trigram match so *"distrakted boyfrnd"* or *"mirzpur"* still resolves cleanly.
- **Hinglish & Multi-Script Aliases:** Users can type `"baburao"`, `"paisa hi paisa"`, `"उठा ले रे बाबा"`, `"chhoti bacchi"`, `"bhai kya kar raha hai"`, `"savage"`, `"arre kehna kya chahte ho"` and match the right template regardless of English/Devanagari/regional spelling.

#### Mode 2 — "Describe-a-Meme" Finder (Tip-of-My-Tongue)
- **Scene-to-Template Matching:** Matches natural-language descriptions of:
  - **Subjects & Props:** *"two buttons"*, *"burning house"*, *"white cat"*, *"woman yelling"*, *"skeleton on bench"*, *"sunglasses"*, *"cricket jersey"*.
  - **Actions & Poses:** *"hands on hips"*, *"looking back"*, *"pointing"*, *"sweating"*, *"crying smiling"*, *"saluting"*, *"walking away"*.
  - **Emotions & Contexts:** *"overthinking"*, *"deadline panic"*, *"salary gone"*, *"exam tomorrow"*, *"awkward silence"*, *"fake smile"*.
  - **Panel Structure:** *"2 panel"*, *"4 panel"*, *"expectation vs reality"*, *"before after"*, *"graph going down"*.
- **Zero-Cost Hybrid Implementation Path:**
  - **Phase 1 (Immediate, 100% Free & Fast):** Rich structured JSON Meme Knowledge Index (`id`, `title`, `aliases[]`, `quotes[]`, `sceneDescription`, `visualEntities[]`, `actions[]`, `emotions[]`, `panelCount`, `regions[]`, `languages[]`) + synonym/concept expansion dictionary + BM25 scoring.
  - **Phase 2 (Optional Upgrade — On-Device Semantic Vectors):** Just like the app already ships `public/ai/u2netp.onnx` lazily for cutouts, offer an optional opt-in compact quantized text-embedding model (or precomputed server-side embedding endpoint) to compute cosine similarity between the user's description and 1,000+ template scene embeddings.
- **Explainable Results ("Why this matched"):** Each result displays a subtle micro-chip under the title: `Match: "sweating" · "two buttons" · panic`, giving users instant confidence in describe-mode results.
- **Fallback Assist:** If top score is low, offer:
  - One-tap relaxed search (`Try searching in International too`).
  - Related emotion chips (`Disappointed`, `Confused`, `Panicked`, `Sarcastic`).
  - **"Can't find it? Paste a URL or ask the community"** CTA.

---

### 3.4 OTT-Style First-Visit Language & Region Onboarding

Just like Netflix, JioHotstar, or Prime Video ask *"What languages & regions do you want to watch?"* on first launch, Universal Sticker Extractor greets new visitors with a fast, visual, **dismissible** picker that immediately shapes their meme feed.

#### Trigger & Non-Blocking Rules
- Appears **only once** on first visit to `/shared?tab=memes` (or optionally triggered via a subtle chip on Home: *"Personalize meme regions"* — **never blocks** the Home ZIP Extractor, because first-time users dropping a Telegram ZIP must still extract immediately!).
- **SEO-safe:** Never rendered during SSR/prerender (`src/prerender.jsx`); opens client-side only after hydration when no `sticker-meme-prefs` record exists.
- **Re-openable anytime:** Compact pill in the Memes toolbar: `[🇮🇳 India · HI + 🌐 Global ▾]` opens the picker again to adjust regions, languages, or mix ratio.

#### Step-by-Step OTT Picker Modal (30 Seconds or Skip)

**Step 1 — Choose Your Meme Region(s) & Languages (Multi-Select Cards with Mini Preview Art):**
- **Global / International** (`en` — Internet classics, Reddit trends, Coding/Work, Gaming)
- **India** *(expandable sub-chips)*:
  - **Hindi / Hinglish** (Bollywood, Hera Pheri, Mirzapur, Panchayat, Desi daily life)
  - **Cricket & Sports** (IPL, World Cup, viral fan reactions)
  - **Tamil** (Kollywood, Vadivelu, Santhanam, Yogi Babu classics)
  - **Telugu** (Tollywood, Brahmanandam reactions)
  - **Malayalam** (Mollywood, Salim Kumar, Suraj classics)
  - **Kannada** · **Bengali** · **Marathi** · **Punjabi** · **Gujarati**
- **More Global Regions:**
  - **Japan** (Anime / Manga reactions)
  - **Korea** (K-Drama / K-Pop reactions)
  - **Spanish / LATAM**
  - **Indonesia / SEA**
  - **Arabic / MENA**

**Step 2 — International Mix Slider (Visible Whenever a Regional Option Is Selected):**
```text
Want International memes mixed into your feed?
[✓] Include International memes

   Regional Only ◄──────────────●────────► Mostly Global
   (100% / 0%)              (65% / 35%)       (30% / 70%)
                              Default
```

**Step 3 — Vibe / Humor Topics (Optional Quick Chips):**
`Reaction` · `Work & Coding` · `Exam / College` · `Cricket` · `Friends` · `Gaming` · `Anime` · `Wholesome` · `Finance` · `Sarcasm`

**Footer Actions:**
- `Skip for now (Global feed)` (secondary ghost button)
- `Save & Explore Memes →` (primary gold CTA — persists locally immediately, syncs to profile only if user is signed in)

#### UI Language vs. Content Language Separation
Keep these **two independent settings**:
- **App UI Language:** English (`en`) or Hindi (`hi` — restoring existing `src/i18n/hi.json`, `help-hi.json`, `media-hi.json` cleanly).
- **Meme Feed Region/Languages:** Multi-select content preferences (e.g., UI in English, Meme feed = 50% Hindi/Hinglish + 15% Tamil + 35% International).

---

## 4. Part B — Algorithms for Discovery, Personalization & UX

These algorithms power the feed, region blending, search relevance, and smooth UX — **privacy-first**, running lightweight math on the client + stateless cursor ranking on the server.

### 4.1 Regional + International Feed Mixing Algorithm

**Goal:** Guarantee that a user who picked `India (Hindi + Tamil)` + `Include International (35%)` sees a naturally interleaved stream — never 18 Hindi memes in a row followed by 10 English ones, and never empty rows when a niche regional bucket runs low.

#### Quota-Slot Interleaving (Modified Weighted Round-Robin + Graceful Spillover)

Given a requested page size $N = 20$ and normalized target weights $W$ (summing to $1.0$):
- Example: User selects `IN-HI` (primary) and `IN-TA` (secondary), `includeInternational = true`, `intlRatio = 0.35`:
  - `W["global"] = 0.35`
  - Remaining `0.65` split across selected local regions (e.g., primary `0.42`, secondary `0.23`, or equal `0.325 / 0.325`).

```js
/**
 * Build a balanced, non-clumped feed page using Deficit Round-Robin (DRR).
 * Prevents consecutive clustering while handling sparse regional buckets.
 */
export function interleaveByRegion(buckets, targetWeights, pageSize = 20, maxRun = 2) {
  const keys = Object.keys(targetWeights).filter(k => targetWeights[k] > 0)
  const deficit = Object.fromEntries(keys.map(k => [k, 0]))
  const cursor = Object.fromEntries(keys.map(k => [k, 0]))
  const output = []
  let lastKey = null
  let runLen = 0

  while (output.length < pageSize) {
    // Refill deficit counters for every bucket that still has candidates
    let activeKeys = keys.filter(k => cursor[k] < (buckets[k]?.length || 0))
    if (!activeKeys.length) break // Graceful stop if all buckets exhausted

    for (const k of activeKeys) deficit[k] += targetWeights[k]

    // Prefer buckets that won't exceed maxRun consecutive cards
    let eligible = activeKeys.filter(k => !(k === lastKey && runLen >= maxRun))
    if (!eligible.length) eligible = activeKeys // Spillover fallback if only 1 bucket left

    // Pick bucket with highest accumulated deficit
    eligible.sort((a, b) => deficit[b] - deficit[a])
    const chosen = eligible[0]

    output.push(buckets[chosen][cursor[chosen]++])
    deficit[chosen] -= 1
    runLen = chosen === lastKey ? runLen + 1 : 1
    lastKey = chosen
  }

  return output
}
```

**Why this works so well:**
- Even in the **very first 6 cards** visible above the fold, the user immediately recognizes their chosen regional identity AND sees international flavor.
- If a smaller regional bucket (e.g., Malayalam or Gujarati) runs dry after 120 items, its deficit **automatically spills over** to the remaining active buckets (never produces dead gaps or blank pages).
- `maxRun = 2` eliminates monotonous streaks.

---

### 4.2 Hybrid Meme Ranking & Diversity Re-Ranking (MMR)

Each candidate meme $m$ in a bucket receives a composite ranking score:

$$\text{Score}(m, u) = w_r \cdot R(m, u) + w_t \cdot T(m, u) + w_e \cdot E(m) + w_f \cdot F(m) + w_q \cdot Q(m) + \epsilon(m)$$

Where:
| Term | Meaning | Formula / Notes |
| --- | --- | --- |
| $R(m, u) \in [0, 1]$ | **Region & Language Affinity** | `1.0` exact primary match, `0.75` secondary match, `0.55` international when opted in, `0.15` unrelated fallback. |
| $T(m, u) \in [0, 1]$ | **Topic / Vibe Affinity** | Dot product / cosine similarity between meme's normalized tag vector and user's local topic weights (explicit onboarding + implicit feedback). |
| $E(m) \in [0, 1]$ | **Smoothed Engagement Quality** | Bayesian / log-scaled score preventing viral skew: $\frac{\log(1 + 2L + 3D + 5X)}{\log(1 + E_{\max})}$ where $L$=likes, $D$=downloads, $X$=Studio remixes. (Remixes weigh highest because creating > passively viewing!) |
| $F(m) \in [0, 1]$ | **Freshness Decay** | Exponential half-life: $e^{-\lambda \cdot \text{ageHours}}$ (`half-life = 48h` for Trending tab, `30 days` for Evergreen Templates). |
| $Q(m) \in [0, 1]$ | **Asset Quality Score** | Boosts crisp high-res images (`≥ 500 px`), transparent PNGs for stickers, valid aspect ratio (`0.55–2.2`), and penalizes blurry/watermarked/dead-link candidates. |
| $\epsilon(m) \in [0, 0.12]$ | **Exploration Jitter** | Deterministic daily-seeded randomness (`hash(day, sessionSeed, m.id)`) so ~12% of slots surface rising/fresh templates to prevent filter bubbles. |

Default weights for **For You / Trending**: `w_r = 0.25`, `w_t = 0.22`, `w_e = 0.23`, `w_f = 0.18`, `w_q = 0.12`.

#### Diversity Re-Ranking (Maximal Marginal Relevance — MMR)

To avoid showing 5 near-identical versions of the same trending template in one screen:

$$\text{MMR}(m) = \alpha \cdot \text{Score}(m, u) - (1 - \alpha) \cdot \max_{s \in S} \text{Sim}(m, s)$$

- Use `α = 0.78`.
- $\text{Sim}(m, s)$ measures template family overlap (`1.0` if same `templateId`, `0.7` if perceptual dHash Hamming distance `≤ 6`, else tag Jaccard similarity).
- Result: Visually varied, punchy feed every single scroll.

---

### 4.3 Privacy-First On-Device Implicit Feedback Loop

Adapts the feed to the user's real taste **entirely inside browser storage** (`localStorage` / `Dexie`) — zero tracking cookies, zero ad pixels, zero PII sent to servers.

#### Signal Weight Table
| User Action | Weight Delta ($\Delta$) | Why |
| --- | :---: | --- |
| Quick dismiss / "Not interested" | `-2.0` | Strong negative signal; hides meme immediately + cools its tags/source |
| Scroll past fast (`< 400ms` visible) | `-0.05` | Gentle drift away from uninteresting vibes |
| Card dwell / hover preview (`> 2.5s`) | `+0.3` | Mild curiosity |
| Like / Bookmark to collection | `+1.5` | Strong positive signal |
| Download PNG / WebP / URL fetch | `+2.2` | High intent — user actually wanted the file |
| **Open in Studio / Remix** | `+3.0` | Highest intent signal |
| Share link / Share to Community | `+2.8` | Viral endorsement |

#### Update Rule with Exponential Forgetting
Every session (or when total weight magnitude exceeds `100`), decay stored weights so taste evolves naturally over weeks:

```js
// Decay old tastes (half-life ~14 days) and apply clamped event delta
export function updateTasteProfile(profile, memeTags, actionDelta, now = Date.now()) {
  const daysElapsed = Math.max(0, (now - (profile.updatedAt || now)) / 86_400_000)
  const decay = Math.pow(0.5, daysElapsed / 14)

  const nextWeights = {}
  for (const [key, val] of Object.entries(profile.weights || {})) {
    const decayed = val * decay
    if (Math.abs(decayed) >= 0.02) nextWeights[key] = decayed
  }

  for (const tag of memeTags) {
    const k = tag.toLowerCase().trim()
    nextWeights[k] = Math.max(-10, Math.min(20, (nextWeights[k] || 0) + actionDelta))
  }

  return { weights: nextWeights, updatedAt: now }
}
```

Include a **"Reset meme recommendations"** button inside the Region/Language picker and Privacy settings so users have full control (aligned with existing `CookieConsent` transparency).

---

### 4.4 Hybrid Name + Hinglish + "Describe-a-Meme" Search Algorithm

```text
User Query: "2 red button sweating guy nervous"
       │
       ├──► Step 1: Normalize & Tokenize
       │      lowercase, strip punctuation, normalize Hinglish vowels
       │      (e.g., "bahut/bohot", "nhi/nahi", "kya/kyaa"), stem common suffixes
       │
       ├──► Step 2: Mode Detection (when mode = "Auto")
       │      • Short (1–2 words) & exact/prefix match exists  → Bias Name Score (0.75)
       │      • Long (≥ 3 words) or verb/adjective/visual word → Bias Describe Score (0.75)
       │        (triggers: "guy", "girl", "cat", "man", "uncle", "buttons", "crying",
       │         "pointing", "looking", "sweating", "holding", "panel", "when", "meme about")
       │
       ├──► Step 3: Multi-Signal Scoring per Template m
       │      S_name     = Exact/Prefix boost + Trigram Jaccard + Edit-Distance Similarity
       │      S_alias    = Best match against aliases[], quotes[], Hinglish/regional romanizations
       │      S_bm25     = BM25 over (sceneDescription + visualEntities + actions + emotions)
       │      S_concept  = Concept Graph Expansion match (e.g., "nervous" → "anxious", "sweating", "choice")
       │      S_semantic = Optional cosine similarity (ONNX MiniLM / server embeddings if enabled)
       │
       ├──► Step 4: Region Soft Boost (Never Hard-Hides Exact Matches!)
       │      Boost × 1.15 if template matches user's selected regions/languages
       │      (Still shows an exact global meme #1 if the user explicitly searches "Drake"!)
       │
       └──► Step 5: Return Top-K + Highlighted Match Reason Tokens
```

**Final Hybrid Search Score:**
$$\text{SearchScore}(q, m) = \big(a \cdot S_{\text{name}} + b \cdot S_{\text{alias}} + c \cdot S_{\text{bm25}} + d \cdot S_{\text{concept}} + e \cdot S_{\text{semantic}}\big) \times (1 + 0.15 \cdot I_{\text{region}} + 0.08 \cdot \text{PopNorm}(m))$$

*(Where coefficients $(a, b, c, d, e)$ shift dynamically based on `Auto` / `By Name` / `Describe it` mode; e.g., in `Describe it`: $a=0.10, b=0.15, c=0.30, d=0.20, e=0.25$, or renormalized without $e$ when running purely lexically.)*

#### Example Concept Expansion Dictionary (Seed Sample)
```json
{
  "sweating": ["nervous", "anxious", "panic", "stress", "hard choice", "dilemma", "tense"],
  "disappointed": ["hands on hips", "staring", "unimpressed", "sigh", "cricket fan", "done"],
  "confused": ["math", "equations", "what", "question mark", "puzzled", "calculating", "blinking"],
  "ignoring": ["looking away", "distracted", "nah", "no", "prefer", "rejecting", "choosing"],
  "screaming": ["yelling", "angry", "argument", "shouting", "pointing", "dramatic"],
  "salary": ["broke", "no money", "paisa", "wallet empty", "month end", "bank balance"],
  "exam": ["studying", "last night", "syllabus", "results", "backbencher", "marks", "college"],
  "coding": ["bug", "production", "works on my machine", "stack overflow", "deploy friday", "git"]
}
```

---

### 4.5 Perceived-Performance & UX Micro-Algorithms

Small algorithmic touches that make the app feel **twice as fast and radically more polished**:

1. **Anti-Flash Skeleton State Machine:**
   - Track `requestStart = performance.now()`.
   - Wait `120ms` before showing skeletons (instant cache hits never flash!).
   - Once skeleton is visible, keep it for at least `280ms` total before fading out (prevents jarring blink on `150ms` responses).
2. **Scroll-Velocity-Aware Image Decoding:**
   - Measure scroll velocity (`ΔscrollY / Δt`). When user is flinging rapidly (`> 2200 px/s`), defer `img.decode()` priority (`fetchPriority="low"` / lightweight placeholder color) until velocity settles `< 600 px/s` — eliminates frame drops during fast mobile scrolling.
3. **Perceptual Deduplication (`dHash` 64-bit):**
   - Compute an 8×8 grayscale difference hash (`dHash`) for incoming feed items and URL fetches (and extend `src/services/hashOps.js` which currently checks exact duplicates!).
   - Any two memes with Hamming distance `≤ 6` collapse into one card (keeping the highest-resolution / watermark-free copy).
4. **Optimistic Actions with Rollback Queue:**
   - Likes, follows, bookmarks, and "Not interested" update the UI in **0ms** with a spring animation. Network writes queue asynchronously; on failure, roll back cleanly and show an actionable toast with a `Retry` chip.
5. **Exponential Backoff + Full Jitter for Infinite Scroll:**
   - Retry transient `429` / `5xx` feed errors automatically: `delay = random(0, min(8000, 500 * 2^attempt))` up to 3 attempts, then surface a clean inline `"Couldn't load more — Retry"` bar.
6. **Smart Clipboard URL Detection Cooldown:**
   - Check pasted/focused URL only once per unique URL (remember dismissed URLs in a `Set` for the session) so users are never nagged twice about the same link.

---

## 5. Part C — Additional Feature Ideas (Recommended Additions)

High-value ideas that complement your vision and build directly on your existing codebase:

| # | Feature | User Benefit | Reuses Existing Code |
| --- | --- | --- | --- |
| **1** | **Reverse Meme Finder ("Drop Image → Clean Blank Template")** | Users drop a blurry WhatsApp-forwarded meme; client computes `dHash` / color-histogram signature to locate the crisp, uncaptioned HD template ready for Studio. | `src/services/hashOps.js`, `DropZone.jsx`, Studio |
| **2** | **Smart One-Tap Caption Generator (Tone Switcher)** | Pick a template + click a vibe pill (*Desi Sarcasm*, *Corporate*, *Exam Panic*, *Cricket*, *Wholesome*, *Gen-Z*) to auto-populate balanced, properly sized captions directly into Studio layers. | `src/studio/templates.js`, `QuickMemeEditor` |
| **3** | **Video/Clip Frame-Grabber → Sticker** | Upload a 3–10s reaction clip (or GIF), scrub frame-by-frame to catch the funniest expression, extract PNG, auto-remove background with `u2netp.onnx`, and add white outline. | `src/services/videoOps.js`, `bgRemoval.js`, `Inspector.jsx` |
| **4** | **Live Chat Bubble & Platform Previewer** | Toggle realistic preview mockups (*WhatsApp Dark/Light*, *Telegram Dark*, *Discord*, *Instagram Story UI safe-zone*) to verify white outlines, readability, and sticker size before exporting. | `src/studio/Board.jsx`, `src/data/presets.js` |
| **5** | **WhatsApp / Telegram Compliant Pack Builder** | Drag saved memes/stickers into a pack tray; one click enforces `512×512 WebP ≤ 100 KB`, builds a `96×96` tray icon, verifies count/names, and exports a ready-to-import ZIP. | `src/components/panels/PackChecker.jsx`, `presets.js`, JSZip |
| **6** | **Saved Collections / Mood Boards (Offline-First)** | Organize URL-fetched memes, infinite-feed favorites, and own creations into custom boards (*"Office Slack"*, *"IPL Night"*, *"Family Group"*, *"Exam Week"*). Local-first via Dexie with optional account sync. | `src/db/`, `src/routes/SharedPage.jsx` |
| **7** | **Meme Remix Lineage Tree** | Show *"Remixed from @user"* and *"14 Remixes"* directly on `/share/:id` via a `parentStickerId` reference — turns static downloads into a creative remix community. | `src/routes/SharedPage.jsx`, `firestore.rules` |
| **8** | **Command Palette (`Ctrl/Cmd + K`)** | Power-user modal to paste a meme URL, describe/search a meme, jump to Studio/Meme Maker, switch region/language mix, toggle theme, or export. | `src/data/shortcuts.js`, `SiteHeader.jsx` |
| **9** | **Sticker Border & Foil Studio Presets** | One-click die-cut presets: *Thick White Vinyl*, *Comic Black Ink*, *Neon Glow*, *Gold Foil*, *Holographic Gloss*, *Torn Paper Edge*. | `src/studio/render.js`, `Inspector.jsx` |
| **10** | **Daily Trend Pulse & Rising Templates** | Compact strip at top of Memes showing top 5 formats spiking fastest in the last 24h (`+340% remixes`) scoped to the user's selected regions. | `CommunitySpotlight.jsx`, `GET /api/memes` |
| **11** | **Restore & Expand Multi-Script UI Localization** | Bring back the existing `hi.json` / `help-hi.json` / `media-hi.json` toggle (decoupled from content region) and prepare lazy packs for Tamil, Telugu, Bengali, Marathi, etc. | `src/i18n/`, `src/App.jsx` |
| **12** | **Safe-Browse Blur Veil & Community Reporting** | Keep public feeds family/work-safe by default; optional blur overlay on edgy/sensitive memes with tap-to-reveal + one-tap *"Wrong region / Broken / Duplicate"* flag. | `SharedPage.jsx`, `server/meme-api.js` |
| **13** | **Weekly Community Meme Battles** | Prompted weekend theme (e.g., *"Monday Standup"* or *"Final Over Drama"*) ranked via Bayesian-smoothed votes & remixes on `/shared?tab=creators`. | `CreatorPage.jsx`, `SharedPage.jsx` |
| **14** | **Batch URL List Importer** | Let power users paste up to 10 newline-separated meme URLs, validate concurrently with progress bars, deduplicate via `dHash`, and download as a single `universal-stickers.zip`. | `src/utils/archive.js`, `POST /api/fetch-meme` |

---

## 6. Part D — Textures, Surfaces & Depth System

Shift the visual feel from *"clean dark SaaS cards"* to **tactile creative studio — part vinyl sticker sheet, part crisp editorial zine, part precision design tool**. All textures are **pure CSS / inline SVG** (zero extra image requests, zero runtime lag).

### 6.1 Core Texture Palette

1. **Analog Fine Film / Paper Grain (`--tex-grain`)**
   - Subtle inline SVG `<feTurbulence type="fractalNoise">` tiled at `160px`, overlaid on page backdrop with `pointer-events: none`.
   - Opacity: `0.028` (dark mode `#101012` gains warmth and stops flat banding), `0.032` with `mix-blend-mode: multiply` (light mode `#fbfaf7` feels like heavy matte sticker backing paper).
2. **Drafting Dot-Grid Matrix (`--tex-dot-grid`)**
   - Upgrade `DropZone` and Studio workspace with dual-layer micro-dots + faint major grid crosshairs every `90px` so it feels like a physical cutting mat.
3. **Calibrated Transparency Checkerboard (`--tex-checker`)**
   - Lower-contrast checkerboard (`#1a1a1f` / `#222228` in dark mode; `#f0efe9` / `#e6e4dc` in light mode) so **both** thick white sticker outlines and dark ink memes stay sharply visible.
4. **Die-Cut Vinyl Sticker Elevation**
   - Dual-layer shadow mimicking a real sticker lifted 2mm off a desk: crisp tight contact shadow + soft ambient shadow + `1px` top specular rim highlight.
5. **Holographic Foil Sheen (Featured / #1 Creator / Rare Stickers)**
   - Optional rainbow prismatic sheen overlay using `linear-gradient(125deg, ...)` + `mix-blend-mode: color-dodge` shifted on pointer hover for *Top Creator* badges, *Rank #1–#3* cards, and *Gold Foil* sticker previews.
6. **Frosted Glass Elevated Chrome**
   - Apply `backdrop-filter: blur(16px) saturate(140%)` with translucent header surface, sticky Memes filter bar, OTT onboarding modal, floating URL-detected toast, and Command Palette.
7. **Halftone Pop-Art Accent Wash**
   - Subtle radial-dot halftone fading out from corners of category headers, `"TRENDING"` ribbons, and empty states — adds playful comic-book meme energy without cluttering card imagery.

### 6.2 Copy-Paste CSS Texture Tokens (Extends `src/styles/tokens.css`)

```css
/* === v3.0 Texture & Depth Tokens === */
:root {
  /* Tactile inline SVG paper/film grain (zero HTTP request) */
  --tex-grain: url("data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.9'/%3E%3C/svg%3E");
  --tex-grain-opacity: 0.028;

  /* Cutting-mat dual dot grid */
  --tex-dot-grid:
    radial-gradient(circle, rgba(255, 207, 72, 0.14) 1px, transparent 1.2px),
    radial-gradient(circle, rgba(255, 255, 255, 0.045) 1px, transparent 1.2px);
  --tex-dot-size: 90px 90px, 18px 18px;

  /* Calibrated transparency checker */
  --tex-checker-a: #1a1a1f;
  --tex-checker-b: #23232a;

  /* Halftone pop-art corner dots */
  --tex-halftone: radial-gradient(circle, rgba(255, 207, 72, 0.16) 1.4px, transparent 1.6px);

  /* Elevated frosted chrome */
  --glass-bg: rgba(20, 20, 24, 0.78);
  --glass-border: rgba(255, 255, 255, 0.08);
  --glass-highlight: inset 0 1px 0 rgba(255, 255, 255, 0.07);

  /* Die-cut vinyl shadows */
  --shadow-sticker: 0 2px 5px rgba(0, 0, 0, 0.35), 0 14px 28px -8px rgba(0, 0, 0, 0.45);
  --shadow-sticker-lift: 0 6px 12px rgba(0, 0, 0, 0.40), 0 24px 40px -10px rgba(0, 0, 0, 0.58);
  --shadow-glow-gold: 0 0 0 1px rgba(255, 207, 72, 0.35), 0 10px 30px -10px rgba(255, 207, 72, 0.28);

  /* Skeleton shimmer palette */
  --skel-base: #1f1f25;
  --skel-sheen: rgba(255, 255, 255, 0.065);
}

:root[data-theme="light"] {
  --tex-grain-opacity: 0.032;
  --tex-dot-grid:
    radial-gradient(circle, rgba(137, 84, 0, 0.15) 1px, transparent 1.2px),
    radial-gradient(circle, rgba(32, 31, 36, 0.055) 1px, transparent 1.2px);
  --tex-checker-a: #f2f1ec;
  --tex-checker-b: #e6e4dc;
  --tex-halftone: radial-gradient(circle, rgba(137, 84, 0, 0.14) 1.4px, transparent 1.6px);
  --glass-bg: rgba(255, 254, 250, 0.80);
  --glass-border: rgba(32, 31, 36, 0.09);
  --glass-highlight: inset 0 1px 0 rgba(255, 255, 255, 0.9);
  --shadow-sticker: 0 2px 5px rgba(32, 28, 18, 0.08), 0 12px 24px -10px rgba(32, 28, 18, 0.14);
  --shadow-sticker-lift: 0 8px 16px rgba(32, 28, 18, 0.12), 0 24px 36px -12px rgba(32, 28, 18, 0.20);
  --shadow-glow-gold: 0 0 0 1px rgba(172, 131, 37, 0.35), 0 10px 26px -10px rgba(172, 131, 37, 0.22);
  --skel-base: #eceae3;
  --skel-sheen: rgba(255, 255, 255, 0.65);
}

/* Global ultra-light ambient grain layer */
body::after {
  content: "";
  position: fixed;
  inset: 0;
  z-index: 40;
  pointer-events: none;
  background-image: var(--tex-grain);
  opacity: var(--tex-grain-opacity);
}
[data-theme="light"] body::after {
  mix-blend-mode: multiply;
}
```

### 6.3 Surface Hierarchy Map
| Layer | Role | Texture / Treatment |
| --- | --- | --- |
| **Layer 0 (Canvas Base)** | Main page backdrop | `--bg` + `--tex-grain` overlay |
| **Layer 1 (Recessed)** | DropZone, media stage, search wells | `--zone` / `--tex-checker` + inner subtle shadow |
| **Layer 2 (Cards)** | Meme cards, Creator cards, Step cards | `--surface` + `1px solid var(--line)` + `--glass-highlight` |
| **Layer 3 (Hover/Lift)** | Focused/hovered sticker cards | Elevated `--shadow-sticker-lift` + gold/lilac edge glow |
| **Layer 4 (Floating Chrome)** | Sticky header, Command Palette, OTT modal, Toast | `--glass-bg` + `backdrop-filter: blur(16px) saturate(140%)` |

---

## 7. Part E — Typography & Multi-Script Font System

Build on the fonts **already bundled** in `package.json` while adding expressive display personality, monospace precision for URLs/specs, and **lazy-loaded regional script packs** so initial bundle size stays fast.

### 7.1 App UI Font Roles

| Role | Font Family | Loading Strategy | Where Used |
| --- | --- | --- | --- |
| **Display / Hero / Section Titles** | `Bricolage Grotesque` *(new option)* or `Baloo 2 Variable` *(already bundled!)* | Self-hosted WOFF2 (`variable`, preload latin subset) | Hero H1, OTT onboarding headings, card rank badges, empty states |
| **Primary UI & Body** | `DM Sans Variable` *(already bundled)* | Preloaded | Navigation, buttons, descriptions, search input, captions |
| **Technical / Mono** | `JetBrains Mono` *(new)* or `Space Mono` | Lazy subset | URL input box, dimensions (`512 × 512 px`), file sizes (`142.3 KB`), keyboard shortcuts (`⌘K`), `#01` ranks |
| **UI Fallback (Devanagari)** | `Noto Sans Devanagari Variable` *(already bundled)* | Preloaded / unicode-range | Hindi UI labels & Hinglish/Hindi meme titles |

### 7.2 Multi-Script Regional Meme Font Matrix (Lazy-Loaded by `unicode-range` / Region Selection)

Only download a script pack when the user **selects that region** in the OTT onboarding OR opens Studio's font picker and filters by script!

| Region / Script | Clean Sans Caption Font | Bold Expressive / Meme Impact Font | Recommended Line-Height |
| --- | --- | --- | :---: |
| **English / Global** | `DM Sans`, `Oswald` *(bundled)* | `Anton` *(bundled)*, `Bebas Neue` *(bundled)*, `Bangers` *(bundled)*, `Permanent Marker` *(bundled)* | `1.08–1.18` |
| **Hindi / Marathi (Devanagari)** | `Hind`, `Mukta`, `Noto Sans Devanagari` *(all bundled)* | `Baloo 2` *(bundled)*, `Rozha One`, `Yatra One`, `Teko` | **`1.35–1.48`** *(matra safety!)* |
| **Tamil** | `Noto Sans Tamil` | `Anek Tamil` (ExtraBold), `Baloo Thambi 2` | `1.38–1.50` |
| **Telugu** | `Noto Sans Telugu` | `Anek Telugu`, `Baloo Tammudu 2` | `1.42–1.55` |
| **Malayalam** | `Noto Sans Malayalam` | `Anek Malayalam`, `Baloo Chettan 2` | `1.45–1.55` |
| **Kannada** | `Noto Sans Kannada` | `Anek Kannada`, `Baloo Tamma 2` | `1.40–1.52` |
| **Bengali** | `Hind Siliguri`, `Noto Sans Bengali` | `Baloo Da 2`, `Galada` | `1.35–1.48` |
| **Punjabi (Gurmukhi)** | `Noto Sans Gurmukhi` | `Baloo Paaji 2` | `1.38–1.50` |
| **Gujarati** | `Noto Sans Gujarati` | `Baloo Bhai 2` | `1.38–1.50` |
| **Japanese (Anime)** | `Noto Sans JP` | `Dela Gothic One`, `M PLUS Rounded 1c` | `1.28–1.40` |
| **Korean (K-Drama)** | `Noto Sans KR` | `Black Han Sans`, `Jua` | `1.28–1.40` |
| **Arabic / MENA** | `Noto Sans Arabic` | `Cairo` (Black), `Changa` | `1.42–1.55` (`dir="rtl"`) |

### 7.3 Studio Meme Typography Presets

Pre-configured one-click font styles inside Studio (`Inspector.jsx`):

1. **Classic Impact:** `Anton` / `Teko` (Devanagari), ALL CAPS, white fill `#FFFFFF`, heavy black stroke (`8–12px`), tight tracking (`+0.02em`), centered top & bottom.
2. **Desi Viral Caption Bar:** `DM Sans` + `Baloo 2` Bold, `#14121B` text on crisp `#FFFFFF` bar (or vice versa for Dark Bar), generous `1.38` line-height so Hindi + English mix cleanly on one line.
3. **Comic / Reaction Bubble:** `Bangers` / `Yatra One`, slight `-2°` tilt, warm gold `#FFCF48` or white bubble with `#19171D` ink outline.
4. **Breaking News Lower-Third:** `Oswald` / `Bebas Neue` Bold, `#FFFFFF` over `#D62839` ticker bar + `#FFCF48` "BREAKING" eyebrow tag.
5. **Cinema Subtitle:** `DM Sans` Medium Italic, `#FFE169` yellow fill, thin dark halo shadow (`rgba(0,0,0,0.85)`), zero heavy stroke.
6. **POV Rounded Pill:** `DM Sans` ExtraBold, `#16161A` text inside floating rounded pill (`border-radius: 999px`) centered near top margin.
7. **Handwritten Sticker Note:** `Permanent Marker` / `Baloo 2` SemiBold, vibrant ink with double white die-cut sticker outline.

### 7.4 Typography Token Rules
- **Numeric Stability:** Apply `font-variant-numeric: tabular-nums;` to likes, download counts, follower KPIs, file sizes, dimensions, rank `#01`, and Studio sliders so numbers never jitter horizontally on update.
- **Font Display:** Use `font-display: swap;` with calibrated metric fallbacks so text paints immediately while custom WOFF2 files load.
- **Mixed-Script Care:** Set `dir="auto"` on all user-generated meme titles, captions, tags, and search inputs (already used in parts of the app — enforce consistently).

---

## 8. Part F — Motion Design, Micro-Interactions & Animations

### 8.1 Motion Philosophy: *"Tactile Vinyl Physics"*
Every animation should behave like **peeling, sticking, and pressing real vinyl stickers** — crisp anticipation, snappy spring settle, tiny playful overshoot (`~3–6%`), and **never sluggish**.

- **Golden Rules:**
  - Animate **only** GPU-composited properties: `transform`, `opacity`, and `clip-path`.
  - Keep micro-interactions `120ms–240ms`; modal/view entrances `260ms–420ms`.
  - Honor `@media (prefers-reduced-motion: reduce)` everywhere — substitute sliding/scaling/shimmering with instant state swaps or soft opacity fades.

### 8.2 Motion Tokens (Add to `src/styles/tokens.css`)

```css
/* === v3.0 Motion Tokens === */
:root {
  --ease-peel: cubic-bezier(0.22, 1, 0.36, 1);        /* Smooth crisp settle */
  --ease-snap: cubic-bezier(0.34, 1.56, 0.64, 1);     /* Playful sticker pop/overshoot */
  --ease-exit: cubic-bezier(0.4, 0, 1, 1);            /* Fast clean exit */
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);

  --dur-instant: 90ms;
  --dur-fast: 160ms;
  --dur-med: 260ms;
  --dur-slow: 420ms;
  --dur-shimmer: 1350ms;
}
```

### 8.3 Complete Animation & Micro-Interaction Choreography

| Component / Event | Animation Description | Properties | Duration / Easing |
| --- | --- | --- | --- |
| **Skeleton Shimmer** | Diagonal light band glides smoothly across cards with column-staggered delay (`col × 90ms`) | `transform: translateX()` | `1350ms linear infinite` |
| **Image Blur-Up Decode** | Real meme fades in & gently settles from `scale(1.03)` over the skeleton box | `opacity`, `transform` | `280ms var(--ease-peel)` |
| **Infinite Feed Entry** | New appended row fades up with `28ms` stagger per card (capped at 8 items) | `opacity`, `transform: translateY(14px -> 0)` | `320ms var(--ease-peel)` |
| **Sticker Card Hover ("Vinyl Lift")** | Card lifts `-4px`, tilts subtly toward cursor (desktop pointer only), diagonal foil glint sweeps across media | `transform`, `box-shadow`, `opacity` | `220ms var(--ease-peel)` |
| **Sticker Card Press** | Physical rubber-stamp squish `scale(0.975)` | `transform` | `90ms var(--ease-standard)` |
| **OTT Onboarding Modal** | Backdrop blurs in; region cards fan in with `35ms` stagger; selecting a card pops an elastic gold checkmark badge & tilts card `±1°` | `opacity`, `transform` | `360ms var(--ease-snap)` |
| **Region Mix Slider** | Live segmented preview bar smoothly resizes color blocks (e.g., `65% India` / `35% Global`) as slider drags | `transform: scaleX()` | `140ms var(--ease-peel)` |
| **URL Fetcher Scanning** | Glowing gold/lilac conic border sweeps around pasted URL card while validating; morphs into loaded preview card | `transform` / `mask` + `opacity` | `1.2s linear infinite` → `300ms snap` |
| **Search Mode Pill Switcher** | Active gold pill glides behind `Auto` / `By Name` / `Describe it` instead of snapping | `transform: translateX()` | `240ms var(--ease-peel)` |
| **Describe-Mode Prompt Hints** | Rotating placeholder examples softly roll vertically every `3.5s` (paused while input focused) | `opacity`, `transform: translateY()` | `350ms var(--ease-peel)` |
| **Like Heart Burst** | Heart scales `0.7 → 1.32 → 1.0` + 6 tiny gold/pink radial dot sparks burst outward | `transform`, `opacity` | `420ms var(--ease-snap)` |
| **Follow Button Morph** | Button transitions from gold `Follow` → raised `Following` with inline SVG checkmark stroke-draw | `stroke-dashoffset`, `transform` | `260ms var(--ease-peel)` |
| **Hero Floating Stickers** | Gentle asynchronous floating drift (`±6px Y`, `±2° rotate`) on `happy`, `ghost`, `plane`, `heart` decals | `transform` | `5.5s–8s ease-in-out infinite` |
| **Route / Detail Card Transition** | Shared-element style lift from grid card into `/share/:id` stage (View Transitions API with CSS fallback) | `opacity`, `transform` | `280ms var(--ease-peel)` |
| **Export Complete** | Circular progress ring morphs cleanly into emerald `#5de1ac` drawn checkmark | `stroke-dashoffset`, `transform` | `380ms var(--ease-snap)` |
| **Toast Notifications** | Slides up from bottom with subtle spring + auto-dismiss shrink progress bar | `transform`, `opacity` | `280ms var(--ease-snap)` |

### 8.4 New Studio Layer Animations (Exported into GIF / MP4!)

Extend the existing list in `src/studio/Inspector.jsx` (`None`, `Bounce`, `Shake`, `Spin`, `Float`, `Pulse`):

| New Motion | Visual Effect | Best For |
| --- | --- | --- |
| **`PeelIn`** | Sticker curls down from top-left corner and snaps flat onto canvas | Sticker reveals, intros |
| **`ZoomSlam`** | Rapid scale `2.2 → 0.94 → 1.0` with tiny impact shake | Dramatic punchlines, "BOOM" text |
| **`Wobble`** | Elastic side-to-side gelatin skew/tilt | Funny reaction faces, animals |
| **`Glitch`** | Brief RGB channel offset & horizontal slice jitter | Cursed/deep-fried coding memes |
| **`VHSJitter`** | Subtle vertical tracking roll + scanline drift | Retro / nostalgic Desi edits |
| **`PopReveal`** | Snappy `0 → 1.15 → 1.0` elastic pop timed on loop | Emoji badges, speech bubbles |

### 8.5 Ready-to-Use Core CSS Keyframes

```css
/* === Skeleton Shimmer (GPU-composited translateX) === */
.skel {
  position: relative;
  overflow: hidden;
  background: var(--skel-base);
  border-radius: 8px;
}
.skel::after {
  content: "";
  position: absolute;
  inset: 0;
  transform: translateX(-100%);
  background: linear-gradient(
    90deg,
    transparent 0%,
    var(--skel-sheen) 50%,
    transparent 100%
  );
  animation: skel-sweep var(--dur-shimmer) linear infinite;
  animation-delay: calc(var(--skel-col, 0) * 90ms);
}
@keyframes skel-sweep {
  100% { transform: translateX(100%); }
}

/* === Blur-Up Image Decode === */
.meme-img {
  opacity: 0;
  transform: scale(1.03);
  transition: opacity 280ms var(--ease-peel), transform 340ms var(--ease-peel);
}
.meme-img.is-loaded {
  opacity: 1;
  transform: scale(1);
}

/* === Card Vinyl Lift & Holographic Foil Sheen === */
.meme-card {
  position: relative;
  box-shadow: var(--shadow-sticker);
  transition: transform 220ms var(--ease-peel), box-shadow 220ms var(--ease-peel), border-color 180ms;
}
@media (hover: hover) and (pointer: fine) {
  .meme-card:hover {
    transform: translateY(-4px);
    box-shadow: var(--shadow-sticker-lift);
  }
}
.meme-card:active {
  transform: scale(0.978);
  transition-duration: var(--dur-instant);
}
.foil-badge::before {
  content: "";
  position: absolute;
  inset: -40%;
  pointer-events: none;
  background: linear-gradient(
    115deg,
    transparent 35%,
    rgba(255, 207, 72, 0.25) 45%,
    rgba(188, 156, 255, 0.28) 50%,
    rgba(115, 188, 255, 0.25) 55%,
    transparent 65%
  );
  transform: translateX(-60%) rotate(8deg);
  transition: transform 650ms var(--ease-peel);
}
.foil-badge:hover::before {
  transform: translateX(60%) rotate(8deg);
}

/* === Elastic Checkmark / Like Heart Pop === */
@keyframes sticker-pop-burst {
  0% { transform: scale(0.75); }
  45% { transform: scale(1.32); }
  72% { transform: scale(0.94); }
  100% { transform: scale(1); }
}
.is-popping {
  animation: sticker-pop-burst 420ms var(--ease-snap);
}

/* === Staggered Feed Row Entry === */
@keyframes feed-rise {
  from { opacity: 0; transform: translateY(14px) scale(0.985); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
.feed-item-enter {
  animation: feed-rise 320ms var(--ease-peel) backwards;
  animation-delay: calc(min(var(--i, 0), 8) * 28ms);
}

/* === Gentle Floating Hero Decals === */
@keyframes decal-float {
  0%, 100% { transform: translateY(0) rotate(var(--tilt, 0deg)); }
  50% { transform: translateY(-7px) rotate(calc(var(--tilt, 0deg) + 2deg)); }
}

/* === URL Scanning Pulse === */
@keyframes scan-sweep {
  from { transform: translateX(-100%); }
  to   { transform: translateX(100%); }
}

/* === Reduced Motion Safety === */
@media (prefers-reduced-motion: reduce) {
  .skel::after, .foil-badge::before, .is-popping, .feed-item-enter {
    animation: none !important;
  }
  .meme-img {
    opacity: 1;
    transform: none;
    transition: none;
  }
}
```

---

## 9. Part G — API Contracts, Data Schemas & Security Blueprint

### 9.1 Enhanced API Endpoints (`server.ts` + Vercel Serverless Functions)

#### `GET /api/memes` — Paginated, Region-Aware, Dual-Search Feed
**Query Params:**
- `cursor` — Opaque pagination cursor (empty for page 1)
- `limit` — `1..40` (default `20`)
- `regions` — Comma-separated codes, e.g. `in,global`
- `langs` — Comma-separated codes, e.g. `hi,ta,en`
- `intl` — `1` or `0` (include International memes)
- `intlRatio` — `0..1` (default `0.35`)
- `category` — `all | trending | templates | wholesome | coding | cricket | bollywood | anime`
- `q` — Search text (name, Hinglish alias, quote, or natural-language description)
- `mode` — `auto | name | describe`
- `seed` — Daily session seed string for reproducible exploration jitter

**Response (`200 OK`):**
```json
{
  "items": [
    {
      "id": "tpl_two_buttons",
      "title": "Daily Struggle / Two Buttons",
      "source": "curated",
      "region": "global",
      "language": "en",
      "aspectRatio": 0.667,
      "width": 600,
      "height": 900,
      "proxyUrl": "/api/meme-image?id=...",
      "previewProxyUrl": "/api/meme-image?id=...&w=480",
      "tags": ["choice", "panic", "sweating", "dilemma", "2-panel"],
      "likes": 14820,
      "dHash": "8f3c2e9012a4b610",
      "matchReasons": ["two buttons", "sweating"]
    }
  ],
  "nextCursor": "eyJvZmZzZXQiOjIwLCJzZWVkIjoiMjAyNi0xMi0yNiJ9",
  "hasMore": true,
  "mixSummary": { "in-hi": 9, "in-ta": 4, "global": 7 }
}
```

#### `POST /api/fetch-meme` — SSRF-Safe Universal Meme URL Fetcher
**Request Body:** `{ "url": "https://..." }`  
**Response:** Streams media binary (or JSON metadata when `Accept: application/json`) with headers:
- `X-Meme-Width`, `X-Meme-Height`, `X-Meme-Format`, `X-Meme-Source`, `X-Meme-Animated`
- `Cache-Control: private, no-store`
- `X-Content-Type-Options: nosniff`

**Error Codes:** `400` invalid/blocked URL · `403` hotlink/private source · `413` exceeds byte cap · `415` unsupported media type · `422` no meme image found on page · `429` rate limit (e.g., 20 fetches / IP / min) · `504` upstream timeout.

> **Deployment Alignment Note (`vercel.json`):**  
> Add matching serverless function handlers under `api/` (or route `/api/*` to the Express backend) so production Vercel deploys serve `/api/memes`, `/api/meme-image`, and `/api/fetch-meme` on the **same origin** as the SPA, keeping the strict `Content-Security-Policy` intact.

### 9.2 Client-Side Preference Schema (`localStorage`: `sticker-meme-prefs`)

```json
{
  "version": 1,
  "onboardingComplete": true,
  "regions": ["in", "global"],
  "languages": ["hi", "en"],
  "includeInternational": true,
  "intlRatio": 0.35,
  "topics": ["reaction", "coding", "cricket", "friends"],
  "safeMode": true,
  "updatedAt": 1766745600000
}
```

### 9.3 Local IndexedDB (`Dexie`) Additions (Offline-First)
- **`memeCollections`**: `{ id, name, icon, createdAt, updatedAt }`
- **`savedMemes`**: `{ id, collectionId, title, sourceUrl, previewBlob, region, language, dHash, tags, savedAt }`
- **`tasteWeights`**: `{ key: 'default', weights: Record<string, number>, hiddenIds: string[], updatedAt }`

### 9.4 Firestore Blueprint & Security Additions (Optional Synced Fields)
Preserve existing `firestore.rules` discipline (default-deny, `request.auth.token.email_verified == true`, strict `hasAll`/`hasOnly`, `size()` bounds):
- **`SharedSticker` optional fields:**
  - `region` (`string`, enum `['global', 'in', 'jp', 'kr', 'latam', 'sea', 'mena', 'other']`)
  - `language` (`string`, 2–8 chars `^[a-z\-]+$`)
  - `parentStickerId` (`string`, optional remix lineage pointer matching `^[a-zA-Z0-9_\-]+$`, max 128 chars)
  - `dHash` (`string`, optional 16-char hex string `^[0-9a-f]{16}$`)
- **`UserProfile` optional private field (owner-only, never public):**
  - `memePrefs` (bounded map with `regions`, `languages`, `intlRatio`) — synced across devices only when signed in with Google.

---

## 10. Part H — Phased Rollout, Testing & Performance Budgets

### 10.1 Phased Implementation Plan

| Phase | Scope | Key Deliverables |
| --- | --- | --- |
| **Phase 1 — Core Discovery & URL Fetcher** | Infrastructure + Infinite Scroll + URL Download | `vercel.json` `/api/*` routing, `POST /api/fetch-meme` with SSRF guards, cursor-paginated `GET /api/memes`, **Skeleton Shimmer Grid**, `IntersectionObserver` infinite scroll, scroll restoration, URL preview/convert modal. |
| **Phase 2 — OTT Onboarding & Regional Engine** | Personalization + Multi-Script Fonts | OTT-style first-visit Region/Language picker (India sub-regions + Global + mix slider), `interleaveByRegion()` DRR algorithm, `updateTasteProfile()` implicit local loop, lazy regional font packs (Devanagari/Tamil/Telugu/Bengali/etc.), restore decoupled UI language toggle (`hi.json`). |
| **Phase 3 — Smart "Describe-a-Meme" & Design Polish** | Search Intelligence + Textures + Motion | Curated structured Meme Knowledge Index + concept expansion graph + Hinglish transliteration, `Auto / Name / Describe` pill switcher with explainable match chips, **analog grain / cutting-mat / vinyl shadow / foil sheen** textures, full motion token suite + new Studio animations (`PeelIn`, `ZoomSlam`, `Wobble`, `Glitch`, `VHSJitter`, `PopReveal`). |
| **Phase 4 — Creator & Power-User Ecosystem** | Retention & Viral Growth | Reverse Meme Finder (`dHash`), Saved Collections (Dexie), Remix Lineage Tree (`parentStickerId`), One-Tap Caption Generator, Live WhatsApp/Telegram/Story Chat Previewer, Command Palette (`⌘K`), Video Frame-Grabber → Sticker, Batch URL List Importer. |

### 10.2 Automated Tests (`tests/*.test.js` via `node --test`)
Follow the repository's existing Node test runner convention:
- `tests/url-fetcher.test.js` — Blocks private IPs (`127.0.0.1`, `169.254.169.254`, `10.0.0.5`, `::1`, redirect-to-private), rejects oversized streams & fake image extensions, accepts valid PNG/WebP/GIF magic bytes.
- `tests/region-mix.test.js` — Verifies `interleaveByRegion()` hits target ratio within `±1` slot, respects `maxRun = 2`, and cleanly spills over when a regional bucket empties.
- `tests/meme-search.test.js` — Verifies exact names, typo tolerance, Hinglish aliases (`"baburao"`, `"paisa"`), natural-language descriptions (`"two buttons sweating"`), and soft region boost never hides exact searches.
- `tests/taste-profile.test.js` — Verifies exponential time decay, weight clamping, and `"Not interested"` suppression.
- `tests/dhash.test.js` — Verifies near-duplicate Hamming distance collapse across resized/recompressed copies.
- `npm run lint` — Verifies updated `firestore.rules` passes `@firebase/eslint-plugin-security-rules`.

### 10.3 Performance & Accessibility Budgets
- **Cumulative Layout Shift (CLS):** `< 0.05` (strict `aspect-ratio` reservation on every feed card & skeleton).
- **Largest Contentful Paint (LCP):** `< 2.2s` on simulated 4G.
- **Initial JS Bundle Impact:** Keep OTT modal, regional font CSS, URL fetcher modal, and optional semantic embedding model **lazy-loaded** (`import()`), adding `< 18 KiB` gzipped to the Home `/` route.
- **Animation Frame Rate:** `60 fps` steady — zero layout/paint keyframes (`transform`, `opacity`, `clip-path` only); full `prefers-reduced-motion` support.
- **Contrast & Tap Targets:** WCAG AA (`≥ 4.5:1` body text, `≥ 3:1` UI controls) in both Dark and Light themes; `≥ 44px` minimum touch target on all mobile buttons, cards, and chips.
- **Privacy Guarantee:** Local ZIP extraction continues to send **0 bytes** off-device; taste weights stay local unless explicitly synced by a signed-in user; cookie/storage consent banner honors opt-out cleanly.

---

*Prepared for Universal Sticker Extractor — keep local privacy sacred, make meme discovery effortless across languages, and make every interaction feel like peeling a fresh vinyl sticker.*