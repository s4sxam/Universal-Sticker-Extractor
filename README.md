# Universal Sticker Extractor

**Community feed build** — Run `npm ci` and `npm start` from this folder with Node 22.14 or newer. Open [Community](http://localhost:3000/shared). The production files are included. See [the setup guide](docs/MEDIA-LIBRARY.md) for Supabase, the optional API integrations, review, testing and rollback.

Open a Telegram sticker ZIP, preview static and animated stickers, and batch-export them for use in other apps. You can also design stickers, memes, and Stories in the browser. Local ZIP extraction and editing stay on your device. You can share a meme file or copy its source link without signing in. Publishing a post and following creators use Google sign-in.

**[Try the web app](https://telegram-sticker-extractor.vercel.app/)** · **[Download the offline edition](../../releases/latest)** · **[Run from source](#run-from-source)**

[![Universal Sticker Extractor ZIP upload screen](public/og-image.png)](https://telegram-sticker-extractor.vercel.app/)

To try it without signing in, open the web app and click **Try sample pack**. Select a sticker to preview it, or select several to convert or download them together.

## Key Features

### 1. Sticker ZIP Extractor & Pack Tools
- Open any Telegram sticker `.zip` archive locally (or click **Try sample pack** using `examples/Sample-Stickers.zip`) — original ZIPs stay untouched on your device.
- Preview **PNG, JPEG, WebP, GIF, MP4, MOV, WebM**, and animated **Telegram TGS** stickers.
- Batch-select or range-select (`Shift`-click), filter, sort, search across pages, deduplicate identical stickers, and batch-rename with patterns like `{pack}_{nnn}_{orig}.{ext}`.
- Convert single stickers or whole packs to **PNG, JPEG, WebP**, or platform-ready presets, trim transparent edges, add outlines, build **PNG/PDF contact sheets**, or prepare numbered batches for **Instagram Stories**.
- Press `?` for keyboard shortcuts, `/` to focus search, `I` to inspect, or `C` to copy as PNG. Switch between **English** and **हिन्दी** in the navigation.

### 2. Sticker Studio, Meme Maker & Story Composer
- **Instant Launch & Vector Previews**: Pre-fetched editor bundle and instant SVG template thumbnails open Studio and Meme Maker without delay.
- **16 Meme Layouts & 6 Topics**: Choose from *Classic*, *Caption bar*, *Dark caption*, *Speech bubble*, *Double speech*, *Subtitle*, *Breaking news*, *POV card*, *Poster*, *Before & after*, *Versus*, *Expectation vs reality*, *Top & bottom*, *Two-part twist*, *Three panels*, and *Four panels* across topics including *Reaction*, *Exam memes*, *Work & coding*, *Cricket*, *Before & after*, and *Friends*.
- **Direct Editing**: Double-click (or double-tap) any meme caption or panel photo directly on the canvas—or use the **Edit meme text & photos** quick panel in the inspector—to update every caption and swap panel photos.
- **Flexible Uploads**: Upload single or multiple memes and stickers (`PNG`, `JPG`, `WebP`, `GIF`, `AVIF`, `SVG`), drag and drop images or `.zip` sticker packs straight onto the canvas, import a sticker ZIP inside Studio, or pick from community shared stickers.
- **Creative Tools**: Layered canvas (`konva` / `react-konva`), fonts, curved text, shapes, brushes, on-device background removal (`onnxruntime-web` / plain cutout), motion animations, **GIF/MP4/PNG/JPG/WebP/Story** export, IndexedDB autosave (**My stickers**), and portable `.zip` project backups.

### 3. Community and sharing
- Open **Community** at `/shared`. Browse 52 images, 52 clips and 48 generated sounds. The original pack includes Bengali and English captions. Language and mood filters carry between tabs.
- **For you** uses your selected interests. With personalization on, it learns from qualified interactions and remembers the previous opening. When you reach the end, you can return to earlier picks.
- In **Clips**, swipe vertically or use the arrow keys. Tap a direct clip to play or pause, double-tap to like and open fullscreen for speed, volume and looping. Press **Play** on a sound to preview it.
- The feed loads smaller pages on slower connections and remembers recent results within the tab. While a direct clip plays, it buffers up to two upcoming clips on slow links and three on faster ones. Save-Data and reduced motion turn off video preloading. See [playback, recommendations and data use](docs/MEDIA-LIBRARY.md#watching-clips).
- Community publishing and following creators use Google sign-in. Browsing the library works without signing in.
- Publish creations directly from **Studio** (via the top-bar **Share** button or Export), from the **Pack Inspector**, or by uploading an image directly on **`/shared`**.
- Choose **Public** (requires review for the shared feed) or **Unlisted** (accessible via `/share/:id`), add captions and up to 5 tags, like community stickers, manage visibility or delete your own uploads, and open any shared sticker directly in **Sticker Studio** for remixing.

### 4. Navigation, PWA & SEO
- Organized **three-line mobile navigation drawer** with a top **Home** button, categorized *Create*, *Library & Community*, and *Guides & Support* sections, Google account card, theme switcher, language toggle, and PWA install prompt.
- Complete **SEO & Social Metadata**: default and per-route `<title>` and meta descriptions, dynamic canonical URLs, OpenGraph & Twitter cards, Schema.org JSON-LD (`WebSite` search action, `WebApplication`, `FAQPage`, `HowTo`, `CollectionPage`, `BreadcrumbList`), `robots.txt`, and `sitemap.xml` covering all prerendered routes and `/shared`.

## Tech Stack

- **Frontend**: React 18, Vite 5, React Router 6, Zustand, Lucide React
- **Canvas & Media**: Konva / React Konva, JSZip, Lottie-Web, Pako, Gifenc, jsPDF, ONNX Runtime Web (`u2netp.onnx`)
- **Backend and persistence** use Supabase Auth and Postgres by default, with Dexie for local autosave and an optional Firebase backend.
- **Testing & Linting**: Node.js built-in test runner (`node --test`), ESLint + `@firebase/eslint-plugin-security-rules`

## Run From Source

Requires **Node.js 22.14+** and **npm**.

```sh
npm ci
npm run dev
```

The development server starts at `http://localhost:3000`.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local Express and Vite development server on port 3000 |
| `npm test` | Run all unit & integration tests (`tests/*.test.js`) |
| `npm run lint` | Validate Firestore security rules (`eslint firestore.rules`) |
| `npm run build` | Build production bundle, prerender static HTML routes, and build service worker |
| `npm start` | Serve the production build and media APIs after running `npm run build` |
| `npm run sync:library` | Optionally update the server’s search index from the configured providers |
| `npm run preview` | Preview the built static bundle locally. Use `npm start` for the API routes. |
| `npm run standalone` | Build single-file offline HTML edition (`standalone/Universal-Sticker-Extractor.html`) |

## Community setup

This copy uses the Supabase project in `supabase/client.json`. It contains the project URL and a public browser key. The migrations under `supabase/migrations/` have already been applied to this project. For a different project, run them in filename order and set both `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in your build environment. Keep database passwords, secret keys, service-role keys and Google client secrets out of the client and Git.

### Enable Google sign-in

1. In [Google Cloud](https://console.cloud.google.com/auth/clients), create or edit a web OAuth client. Add the callback for this project, `https://pgrtpycygelffcltuihz.supabase.co/auth/v1/callback`, to the authorized redirect URIs. For another project, use its callback from Supabase.
2. Enable Google in [Supabase Auth providers](https://supabase.com/dashboard/project/pgrtpycygelffcltuihz/auth/providers) and save the client ID and secret there. See [Supabase's Google setup guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
3. In [URL Configuration](https://supabase.com/dashboard/project/pgrtpycygelffcltuihz/auth/url-configuration), set the Site URL to the deployed origin. Add each origin you use with the exact path and query `/?community-auth=1` to Redirect URLs. Examples include `https://universal-sticker-extractordev.vercel.app/?community-auth=1`, `https://telegram-sticker-extractor.vercel.app/?community-auth=1` and `http://localhost:3000/?community-auth=1`.
4. Test sign-in from the deployed site, publish an unlisted image, and open its link in a separate signed-out browser. Check that it stays out of the public gallery.

Supabase and Firebase have separate users and posts. This switch does not copy old data. To use existing Firestore posts and Firebase accounts, set `VITE_COMMUNITY_BACKEND=firebase` and rebuild. The original configuration and rules remain in `firebase-applet-config.json` and `firestore.rules`.

### Other environment variables

Copy `.env.example` for optional integrations.

  - `VITE_TELEGRAM_PACK_IMPORT=0` — Set to `1` only when running the optional Telegram pack import backend (`/api/pack` in `integrations/telegram/`).
  - `APP_URL` — Optional canonical base URL used during static prerendering (`npm run build`).

## Project Structure

```text
├── public/                 # Static icons, manifest.webmanifest, robots.txt, sitemap.xml, ONNX model
├── scripts/                # i18n Babel plugin, static prerenderer, service worker & standalone builders
├── src/
│   ├── components/         # Layout (header/drawer/footer), upload, preview, dialogs, editors, panels
│   ├── data/               # Page titles/descriptions, Schema.org JSON-LD, FAQ, guides, presets
│   ├── db/                 # Dexie IndexedDB storage for Studio projects & recent packs
│   ├── firebase/           # Shared auth provider and optional Firebase integration
│   ├── hooks/              # ZIP extractor state hook (useZipExtractor)
│   ├── i18n/               # English & Hindi translations
│   ├── routes/             # Home, Creative/Studio loader, Shared gallery/detail, Guides, Info pages
│   ├── services/           # Image/video/TGS/hash/cutout/export/cloud-sharing services
│   ├── studio/             # Konva canvas, Inspector, Dialogs, Templates, Export, Store, Model
│   └── styles/             # Modular CSS token & component stylesheets
├── tests/                  # Automated test suite covering archive, media, studio, sharing, and i18n
├── firestore.rules         # Hardened Firestore security & schema validation rules
└── firebase-blueprint.json # Data model specification for users, sharedStickers, and likes
```

## Documentation & Licenses

- [Build notes and release checks](docs/BUILD-NOTES.md)
- [Optional Telegram service and native Instagram integration](docs/INTEGRATIONS.md)
- [Dependencies and bundled assets](docs/DEPENDENCIES.md)
- [MIT license](LICENSE) and [third-party notices](public/third-party-licenses.txt)

