# Build notes

The source release extends the supplied Universal Sticker Extractor. It preserves the project name, original artwork, sample pack and offline filename. The main download archive is named `universal-stickers.zip`. The MIT license applies to the project code. Bundled components retain their own terms.

## Phase coverage

| Phase | Included in this release |
| --- | --- |
| 0 · Foundation | Stable sticker IDs, test fixtures, Node version, CI workflow, icons, manifest, CSP reporting configuration, license and dependency notices |
| 1 · Pack tools | Selection, search, sort, preview, conversion, inspection, clipboard, bulk rename, Instagram preparation, share batches and Cutouts instructions |
| 2 · Conversion and editing | Six static export presets, pack checks, video to GIF and supported MP4, TGS preview and conversion, outlines, trimming, exact duplicates, PNG and PDF contact sheets |
| 3 · Mobile and creative tools | System sharing, installable web app, ZIP share target, photo cutout, captions, English and Hindi, shortcuts, layered Studio, backups, Meme Maker and Story Composer |
| 4 · Optional integrations | Opt-in recent packs in the web app, Telegram pack import and private-chat PNG bot source, Android and iOS Story draft plugin source and setup scripts |

## Scope and compatibility

- The web app can work offline after the service worker has finished its first installation. The cutout model and WebAssembly runtime need a separate first use while online. Cache availability depends on the browser. The ZIP share target uses temporary local storage and removes the shared copy when opened.
- The standalone file has hash navigation and embedded assets. It omits the model, install prompt, persistent project library, recent packs and server features. Use project ZIP backups to move designs between editions.
- TGS playback is limited to supported, bounded vector content. External assets and expressions are rejected. Static exports and imported animations use a still frame. Contact sheets use the first frame. Video and TGS animation exports are silent and limited to three seconds. MP4 depends on browser recording support. Studio animations use 24 frames at 15 fps.
- File sharing, clipboard access, codec support, PWA installation and receiving files depend on browser and OS features. Instagram guidance and platform checks are advisory. The optional native action opens a draft and does not publish it.
- Hindi labels load on demand. Technical names, filenames and some dynamic messages can appear in English. Templates and decorative shapes are included locally.
- The web application can run independently of the service and native packages. See [integration setup](INTEGRATIONS.md) for setup, size limits, privacy and device validation.

## Release verification

From the project root run `npm ci`, `npm test`, `npm run build`, and `npm run standalone`. In each optional package run `npm ci` and `npm test` separately. The tests use synthetic media, local template fixtures and simulated service calls.

The local checks covered extraction, image and animation exports, preset limits, ZIP integrity, Studio editing, project backup and restore, duplicate removal, contact sheets, the cutout worker, recent history and responsive layouts in Edge. Clipboard and system sharing used simulated destinations.

Physical iOS and Android checks, Safari and Firefox verification, live Telegram endpoints, signed application builds, external hosting and real Instagram handoff remain release steps for a configured deployment. Verify opening and cancelling a Story draft on a signed build. Confirm gallery permissions and the fallback actions on a device without Instagram. Test large packs on target hardware before distributing a mobile build.
