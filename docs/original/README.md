Telegram Sticker Extractor – Architecture & Working Report
A complete A-to-Z explanation of how the website is built and how it works, based on the project's source code.
Repository: github.com/s4sxam/telegram-sticker-extractor
Live URL (as configured in the code): telegram-sticker-extractor.vercel.app
1. Project Overview
Telegram Sticker Extractor is a free, single-page web tool. The user uploads a Telegram sticker pack as a .zip file. The site unpacks it inside the browser, shows a preview grid of every sticker, and lets the user download stickers one by one or all at once. It is designed so the saved stickers can be added to Instagram Stories and DMs from the phone gallery.
Problem it solves: Telegram stickers are not directly usable on other apps. This tool extracts the image and video files from a sticker-pack ZIP and presents them in a form that is easy to save and reuse.
Key features
Drag-and-drop or click-to-browse ZIP upload
Extracts images (PNG, JPG, WebP, GIF) and videos (MP4, WebM, MOV)
Live preview grid with animated video stickers
Image / video count and total size summary
Download a single sticker (click a card) or all stickers (one button)
Built-in step-by-step guide for adding stickers to Instagram
SEO-ready (meta tags, Open Graph, JSON-LD, sitemap, robots.txt)
2. Technology Stack
Layer	Technology	Purpose
UI library	React 18	Component-based interface and state management
Build tool / dev server	Vite 5	Fast development server and production bundler
React plugin	@vitejs/plugin-react	JSX transform and fast refresh
ZIP handling	JSZip 3.10	Reads and decompresses the ZIP entirely in the browser
Styling	Inline React styles + one <style> block	Layout, theme and animations (no CSS framework)
Hosting	Vercel	Static hosting with automatic deploys from GitHub
Version control	Git / GitHub	Source code and history
A production build produces a single JavaScript bundle of about 248 KB (about 79 KB gzipped) plus index.html.
3. System Architecture
The application is a client-side Single Page Application (SPA). There is no backend server, no database and no API. Everything happens in the user's browser.
  User's browser
  ┌──────────────────────────────────────────────────────────┐
  │  index.html  ──►  src/main.jsx  ──►  <App /> (React)     │
  │                                                          │
  │  .zip file ──► JSZip.loadAsync() ──► filter media files  │
  │      ──► entry.async("blob") ──► typed Blob              │
  │      ──► URL.createObjectURL() ──► React state           │
  │      ──► preview grid ──► <a download> click ──► device  │
  └──────────────────────────────────────────────────────────┘
            ▲
            │ static files only (HTML, JS bundle, SEO files)
  ┌─────────┴────────┐
  │ Vercel hosting   │
  └──────────────────┘
Why this design? Doing all work client-side means no server cost, no upload wait time, instant results and full privacy: the ZIP never leaves the user's device.
4. Folder Structure
telegram-sticker-extractor/
├── index.html            # Entry page: SEO meta tags, JSON-LD, #root container
├── package.json          # Dependencies and npm scripts (dev, build, preview)
├── vite.config.js        # Vite config with the React plugin
├── README.md             # Project description and usage guide
├── .gitignore            # Ignores node_modules, dist, .env, .DS_Store
├── public/               # Static files copied as-is to the site root
│   ├── robots.txt        # Crawler rules + sitemap location
│   ├── sitemap.xml       # Sitemap for search engines
│   └── google….html      # Google Search Console ownership verification
├── src/
│   ├── main.jsx          # React bootstrap (mounts <App /> into #root)
│   └── App.jsx           # The entire application (all logic and UI)
└── StickerExtractor.jsx  # Original first-draft component (not used by the build)
5. How It Works – Step by Step (A to Z)
5.1 Page load
The browser requests the site from Vercel and receives index.html.
index.html contains the SEO metadata, an empty <div id="root"> and a script tag pointing to /src/main.jsx (bundled by Vite for production).
main.jsx calls ReactDOM.createRoot(...) and renders <App /> inside React.StrictMode.
5.2 Application state
The App component keeps its data in React useState hooks:
State	Type	Meaning
stickers	array	List of extracted sticker objects
phase	"upload" or "preview"	Which screen is currently shown
loading	boolean	True while the ZIP is being processed (shows a spinner)
dragging	boolean	True while a file is dragged over the drop zone (highlights it)
saved	boolean	True for 2.5 s after "Download All" (shows "All Saved!")
A useRef (fileRef) holds a reference to the hidden <input type="file"> so a click on the drop zone can open the file picker.
The app behaves like a tiny state machine: upload screen → (ZIP processed) → preview screen → ("New ZIP") → upload screen.
5.3 Upload screen
A large dashed drop zone listens to onDragOver, onDragLeave, onDrop and onClick.
On drop, onDrop prevents the browser's default behaviour, reads e.dataTransfer.files[0] and checks that the name ends with .zip; otherwise it shows an alert.
On click, the hidden file input (restricted with accept=".zip") opens, and its onChange passes the chosen file to extractZip.
Below the drop zone, a "How to extract Telegram stickers" section renders four instruction cards from a steps array.
5.4 Extraction pipeline – the core logic (extractZip)
setLoading(true) shows the spinner.
JSZip.loadAsync(file) reads the ZIP's directory in memory.
zip.forEach(...) visits every entry. Folders are skipped.
The lower-cased path is tested with regular expressions:
images: .png .jpg .jpeg .webp .gif
videos: .mp4 .webm .mov
anything else is ignored.
For each matching file, entry.async("blob") decompresses it. All files are decompressed in parallel and awaited with Promise.all.
A correct MIME type is assigned (for example jpg becomes image/jpeg, mov becomes video/mp4), and a new Blob with that type is created.
URL.createObjectURL(blob) creates a temporary local URL that <img> and <video> tags can display.
Each result is stored as an object and the list is sorted alphabetically with localeCompare.
setStickers(results) and setPhase("preview") switch to the preview screen.
If anything fails (for example a corrupted ZIP), a catch block alerts the user, and setLoading(false) runs at the end.
The function is wrapped in useCallback so it is not re-created on every render.
Sticker object (data model)
{ name: "sticker_01.webp", url: "blob:https://…", type: "image" | "video", blob: Blob, size: 12345 }
5.5 Preview screen
Stats bar: shows the total number of stickers, separate counts for images and videos (computed with filter), and the combined size formatted by the helper formatSize() (B, KB or MB).
Buttons: "New ZIP" resets the app; "Download All (N)" downloads everything.
Instagram tip banner: quick instructions for using stickers on Instagram.
Sticker grid: a CSS grid (repeat(auto-fill, minmax(130px, 1fr))) that adapts to any screen width and renders one FileCard per sticker.
5.6 The FileCard component
A reusable component that receives sticker, index and onDownload:
Shows a checkerboard background (repeating-conic-gradient) so transparent areas of stickers are visible.
Renders a <video> (muted, looping, autoplay, inline) for video stickers, or a lazy-loaded <img> with descriptive alt text for images.
Shows the file name (truncated with an ellipsis) and a download icon.
Scales up slightly on hover and appears with a staggered "pop" animation (index × 0.03 s delay).
Clicking the card triggers the download.
5.7 Downloading
Single sticker (downloadSticker): creates a temporary <a> element, sets href to the sticker's blob URL and download to its file name, then calls click(). For .webp images the saved file name is changed to .png.
All stickers (downloadAll): loops over every sticker, calls downloadSticker, and waits 200 ms between downloads so the browser does not drop them. Afterwards it sets saved to true for 2.5 seconds to show the "All Saved!" confirmation.
5.8 Reset
The "New ZIP" button clears the stickers array and sets phase back to "upload".
6. User Interface and Design
Theme: dark background (#0a0a0a) with cards in #1c1c1e, and an Instagram-inspired purple → red → orange gradient (#833ab4, #fd1d1d, #fcb045) for the header and primary buttons.
Responsive layout: content is centred in a max-width 800 px container; the sticker grid and the stats bar wrap automatically on small screens.
Feedback: drag-over highlight, spinning loader, hover scaling, and a green "All Saved!" confirmation.
Styling approach: inline style objects, with one <style> element for the pop and spin keyframes and a CSS reset.
Accessibility touches: semantic tags (header, main, section, article, h1–h3), alt text on images, aria-label on the drop zone, and aria-hidden on decorative emoji.
7. SEO and Discoverability
Item	Where	Purpose
Title and meta description / keywords	index.html	Search result snippet and relevance
Canonical link and robots meta	index.html	Avoid duplicate-URL issues, allow indexing
Open Graph and Twitter Card tags	index.html	Rich previews when the link is shared
JSON-LD WebApplication schema	index.html	Structured data (free, any OS, utilities category)
robots.txt	public/	Allows crawlers and points to the sitemap
sitemap.xml	public/	Lists the site's URL for search engines
Google verification file	public/	Proves ownership in Google Search Console
Semantic HTML and alt text	App.jsx	Helps crawlers understand page structure
8. Build, Run and Deployment
Scripts (package.json)
npm run dev – starts the Vite development server with hot reload
npm run build – creates the optimised production bundle in dist/
npm run preview – serves the built bundle locally for testing
Deployment flow: the GitHub repository is connected to Vercel. On every push, Vercel runs npm install and npm run build, then publishes the dist/ folder on its global CDN. Because the output is only static files, hosting is free and fast.
9. Privacy and Security
All processing happens locally; the ZIP file is never uploaded to any server.
There is no login, database, cookie handling or API key, so no sensitive data is stored or transmitted.
Blob URLs only exist inside the user's own browser session.
.env is excluded through .gitignore in case secrets are added later.
10. Limitations and Future Improvements
WebP → PNG: the code renames the downloaded file to .png but does not re-encode the pixels. A true conversion would draw the image on an HTML <canvas> and export it with canvas.toBlob(..., "image/png").
Animated .tgs stickers: Telegram's Lottie-based animated stickers are not recognised, because only image and video extensions are filtered.
Memory: blob URLs are not released with URL.revokeObjectURL() when a new ZIP is loaded; very large packs use more memory.
Download All: triggers many separate downloads, which some browsers may ask permission for. Bundling the result into one ZIP with JSZip would be more reliable.
Error handling: errors use basic alert() dialogs; inline, styled messages would be friendlier. The drop check is case-sensitive (.ZIP is rejected on drop).
SEO: an og:image preview image is not defined yet.
Code hygiene: StickerExtractor.jsx (an early draft) and the placeholder file src/O are unused and can be removed.
Possible new features: sticker search/filter, selecting individual stickers for download, converting video stickers to GIF, and a dark/light theme switch.
11. Conclusion
Telegram Sticker Extractor demonstrates a clean, serverless web architecture: React handles the interface and state, JSZip performs the heavy lifting inside the browser, and Vite plus Vercel provide a modern build-and-deploy pipeline. The result is a fast, private and free tool that turns a Telegram sticker ZIP into ready-to-use files in a few clicks.
