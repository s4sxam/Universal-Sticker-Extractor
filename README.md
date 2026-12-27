# Universal Sticker Extractor

Open a Telegram sticker ZIP, preview static and animated stickers, and batch-export them for use in other apps. You can also design stickers, memes, and Stories in the browser. Local ZIP extraction and editing stay on your device. Cloud sharing is optional and uses Google sign-in.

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

### 3. Google Sign-In & Community Sticker Sharing
- Sign in with **Google** (`src/firebase/auth.jsx`) via the header or navigation drawer.
- Publish creations directly from **Studio** (via the top-bar **Share** button or Export), from the **Pack Inspector**, or by uploading an image directly on **`/shared`**.
- Choose **Public** (listed in the Community Gallery at `/shared`) or **Unlisted** (accessible via `/share/:id`), add captions and up to 5 tags, like community stickers, manage visibility or delete your own uploads, and open any shared sticker directly in **Sticker Studio** for remixing.

### 4. Navigation, PWA & SEO
- Organized **three-line mobile navigation drawer** with a top **Home** button, categorized *Create*, *Library & Community*, and *Guides & Support* sections, Google account card, theme switcher, language toggle, and PWA install prompt.
- Complete **SEO & Social Metadata**: default and per-route `<title>` and meta descriptions, dynamic canonical URLs, OpenGraph & Twitter cards, Schema.org JSON-LD (`WebSite` search action, `WebApplication`, `FAQPage`, `HowTo`, `CollectionPage`, `BreadcrumbList`), `robots.txt`, and `sitemap.xml` covering all prerendered routes and `/shared`.

## Tech Stack

- **Frontend**: React 18, Vite 5, React Router 6, Zustand, Lucide React
- **Canvas & Media**: Konva / React Konva, JSZip, Lottie-Web, Pako, Gifenc, jsPDF, ONNX Runtime Web (`u2netp.onnx`)
- **Backend & Persistence**: Firebase Authentication (Google Sign-In), Cloud Firestore (`firestore.rules` + `firebase-blueprint.json`), Dexie (IndexedDB local autosave)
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
| `npm run preview` | Preview the built `dist/` bundle locally |
| `npm run standalone` | Build single-file offline HTML edition (`standalone/Universal-Sticker-Extractor.html`) |

## Firebase & Environment Setup

- **Firebase Config**: Client configuration lives in `firebase-applet-config.json` and initializes in `src/firebase/config.js`.
- **Firestore Schema & Rules**: Collection schemas are documented in `firebase-blueprint.json` with matching access control and validation in `firestore.rules`.
- **Environment Variables**: Copy `.env.example` if configuring optional integrations:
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
│   ├── firebase/           # Firebase initialization, error mapping, and Google Auth provider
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

