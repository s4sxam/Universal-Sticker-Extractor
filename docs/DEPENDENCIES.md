# Dependencies and download sizes

The [project license](../LICENSE) is MIT. The [bundled notices](../public/third-party-licenses.txt) list third-party terms, authors and versions. The figures below are approximate gzip sizes of production chunks measured with Node's `gzipSync`. A chunk can contain several packages and application code. Sizes vary by build.

| Package and locked version | License | Approximate size | Purpose and loading |
| --- | --- | --- | --- |
| React and React DOM 18.3.1, React Router DOM 6.30.6, Lucide React 0.468.0 | MIT, Lucide ISC with MIT Feather credits | 70 KiB combined entry with application code | Interface, routing and icons. The web app prerenders public pages. The offline file uses hash routes. |
| JSZip 3.10.2 | MIT option | 30 KiB | Read and create ZIPs, including Studio backups. Loaded with archive operations. |
| Konva 9.3.22, React Konva 18.2.16, Zustand 5.1.0 | MIT | 116 KiB combined Studio chunk | Editable canvas layers, transforms, undo and project state. Loaded on editor routes. |
| Dexie 4.4.7 | Apache-2.0 | 32 KiB | Transactions for IndexedDB projects, image assets and optional pack history. The standalone app uses ZIP backups for projects. |
| pako 2.2.0, lottie-web 5.13.0 | MIT and Zlib, MIT respectively | 7.5 and 55 KiB | Inflate Telegram TGS content with a size limit and render supported vector animation frames on canvas. Loaded for TGS. |
| gifenc 1.0.3 | MIT | 3.5 KiB | Encode animated GIFs on demand. MP4 uses the browser's MediaRecorder where supported. |
| jsPDF 4.2.1 | MIT | 118 KiB for the PDF chunk | Assemble one or more canvas sheets when PDF is selected. PNG sheets use native canvas export. |
| onnxruntime-web 1.31.1 | MIT with additional notices | 26 KiB worker and 3.7 MiB compressed WebAssembly | Run the cutout model locally in a worker on request in the web app. |
| Fontsource families 5.3.1 and Noto Sans Devanagari Variable 5.3.2 | OFL-1.1 except Permanent Marker under Apache-2.0 | 776 KiB of WOFF2 files, already compressed | Local UI and caption fonts include DM Sans, Baloo 2, Noto Sans Devanagari, Anton, Bangers, Bebas Neue, Hind, Mukta, Oswald and Permanent Marker. |

The web service worker caches the application shell, including split JavaScript and fonts, after installation. It caches the model and WebAssembly files separately on first use. The standalone HTML embeds its libraries, fonts and notices. It uses manual and solid-background cutouts without loading the model. Opening the application does not start media conversion or inference.

## Cutout model

The web package contains [U²-NetP](https://github.com/xuebinqin/U-2-Net) from the [rembg ONNX release](https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx). See the [upstream Apache-2.0 license](../public/ai/LICENSE-U2NET.txt). The model occupies 4,574,861 bytes on disk, about 4 MiB gzipped. The WebAssembly runtime occupies 14,848,852 bytes before compression. Both are served from the application's own origin.

The expected SHA-256 of `public/ai/u2netp.onnx` is `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`.

## Build and optional packages

Vite 5.4.21, the React plugin 4.7.0, Babel Core 7.29.19 and Babel Types 7.29.18 are MIT build tools. After changing dependencies, check each locked package with `npm view <name>@<version> license`. Run `npm ci` and then `node scripts/notices.mjs` from the project directory to regenerate notices. This maintenance command checks the model digest and retrieves pinned upstream notices. Regular builds use the checked-in file.

The [optional integrations](INTEGRATIONS.md) have separate lockfiles. The Telegram service uses grammY 1.48.0 and JSZip 3.10.2 under MIT and sharp 0.35.6 under Apache-2.0. The native host uses Capacitor 9.2.0 under MIT. Their server and platform packages add no download to the web app. Review their platform-specific binary notices before distributing compiled hosts.
