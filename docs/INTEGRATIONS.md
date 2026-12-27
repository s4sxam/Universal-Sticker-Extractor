# Optional integrations

The default website and the standalone HTML open local ZIP files without a backend. The two optional packages have independent lockfiles. Neither package is installed by the web project's `npm ci`. You can run their automated tests without credentials, accounts, or live requests.

## Telegram pack import and PNG bot

Use Node.js 22.14 or newer. From the repository root, install the server dependencies, run the tests and start the local service.

```sh
cd integrations/telegram
npm ci
npm test
npm start
```

The default listener is `127.0.0.1:8787`. Change `HOST` and `PORT` to match your host. Both routes respond with 404 until enabled and configured. Supply these values through the server environment before starting it. Restart after changing settings.

| Setting | Purpose |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Private BotFather token used by either route. Keep it in a secret store. Never use a `VITE_` prefix for credentials. |
| `ENABLE_PACK_IMPORT=1` | Enables `GET /api/pack?name=PackName`. |
| `ENABLE_STICKER_BOT=1` | Enables `POST /api/bot` once a webhook secret is also configured. |
| `TELEGRAM_WEBHOOK_SECRET` | Random, private 16–256 character string using ASCII letters, digits, underscores or hyphens. Use a separate value from the bot token. |
| `EXTRACTOR_URL` | Set this to the public HTTPS address of your extractor for the bot's help replies. |
| `TRUST_PROXY=1` | Only enable if the listener is private and your reverse proxy overwrites `X-Real-IP` with the actual client IP. With `VERCEL=1`, the handler uses `X-Vercel-Forwarded-For` instead. |

Use a TLS reverse proxy for the Node process. For a separate Vercel deployment, use `integrations/telegram` as its project root. Its `vercel.json` configures 60-second Node functions. The bot uses the [grammY Node HTTPS adapter for Vercel](https://grammy.dev/hosting/vercel) and accepts either a bounded stream or parsed JSON.

### Public pack import

1. Route `/api/pack` on the website's **own origin** to the server. Preserve the query string. Configure this route before the HTML fallback. Exclude API responses from caches.
2. Set the public build flag `VITE_TELEGRAM_PACK_IMPORT=1` when running `npm run build` at the repository root. This enables the link form only in the web build. The standalone and native builds keep it hidden.
3. Open **Import a Telegram pack**. Enter a public `t.me/addstickers/Name` link or a name containing 1–64 ASCII letters, digits or underscores. Only the name is sent as the application input. The service retrieves the pack via Telegram's [getStickerSet](https://core.telegram.org/bots/api#getstickerset) and [getFile](https://core.telegram.org/bots/api#getfile) methods, returns a ZIP and discards the in-memory files. The browser opens the ZIP through the usual local import flow. Local ZIP files are never sent to this service.

Limits per process are three imports per IP per minute and three simultaneous requests. Each pack may contain up to 120 stickers at 1 MiB each. The combined downloads and the returned ZIP are each limited to 64 MiB, or 4 MiB on Vercel. The server downloads up to four stickers at a time and applies a 50-second timeout. For large packs or failures, import a local ZIP.

### Private Telegram chats

Register the deployed HTTPS `/api/bot` address with Telegram's [setWebhook](https://core.telegram.org/bots/api#setwebhook) method using the configured `secret_token` and `allowed_updates` set to `["message"]`. Use a private deployment tool that redacts the token from URLs and logs. The build and tests never register a webhook.

The bot checks `X-Telegram-Bot-Api-Secret-Token`, accepts private chats only and caps update bodies at 64 KiB. A static sticker sent to the bot is processed on the server with sharp and returned as a PNG document. Animated and video stickers get a link to the web tool. Processing allows ten messages per chat per minute and ignores repeated update IDs for ten minutes. These limits and the duplicate check live in process memory and reset on restart. Use shared limits and duplicate tracking for multiple instances.

Before enabling either endpoint, review the [Telegram developer terms](https://telegram.org/tos/bot-developers) and publish a privacy notice for the deployed service. Disable sensitive request logging, including query strings, webhook headers, update bodies and outbound Telegram URLs. The handlers set `Cache-Control: private, no-store`. Hosting providers may retain their own access logs.

## Instagram Story draft on Android and iOS

The native host wraps the offline HTML. **Send to Story** appears for a PNG when the installed app can open Instagram. The action places a sticker layer in a new Story draft. It neither publishes a Story nor adds anything to the Instagram sticker tray. Save and share remain available when supported.

Use Node.js 24 or newer, npm and the platform toolchain. Choose a bundle identifier you control in `native/capacitor.config.json` before adding platforms. Register your app with Meta and configure its platforms. The numeric Facebook App ID is public and embedded in the host. Keep the app secret out of the build. From the repository root, prepare the offline assets.

```sh
npm ci
npm run standalone
cd native
npm ci
npm test
npm run prepareWeb
```

Set `META_APP_ID` to the numeric app ID in your shell before running a platform configuration command. For example, use `$env:META_APP_ID = 'YOUR_NUMERIC_APP_ID'` in PowerShell or `export META_APP_ID='YOUR_NUMERIC_APP_ID'` in a POSIX shell, replacing the placeholder with digits.

### Android

With Android Studio, a compatible Android SDK and JDK installed, run these commands in `native/`. Run `cap add` only once per platform.

```sh
npx cap add android
npm run android
npx cap sync android
npx cap open android
```

The [Capacitor Android plugin](https://capacitorjs.com/docs/android/custom-code) is registered in the generated Java activity. Configuration adds the Instagram package query and writes the app ID resource. It replaces the generated `res/xml/file_paths.xml` with a FileProvider scope limited to `cache/sticker-stories/`. If you maintain additional provider paths, merge them deliberately before shipping. The Kotlin plugin checks the target, grants temporary read access to a single content URI and schedules deletion after five minutes. Later availability checks also clear expired files.

### iOS

Use macOS with Xcode. From `native/`, run the following commands.

```sh
npx cap add ios
npm run ios
npx cap sync ios
npx cap open ios
```

The [Capacitor iOS plugin](https://capacitorjs.com/docs/ios/custom-code) is attached to the generated SwiftUI bridge controller. Configuration adds the numeric ID and the `instagram-stories` query scheme to `Info.plist`. Sending replaces the current clipboard with a device-local PNG and background colors that expire after five minutes. The previous clipboard contents are not restored.

### Validation and release

- Run the platform configuration again after changing the app ID or plugin sources. After web changes, rebuild the standalone file, run `npm run prepareWeb` in `native/` and repeat `npx cap sync` for the relevant platform. Keep generated projects and signing material private.
- The bridge accepts a PNG up to 8 MiB and 4096 pixels on each side. Check a small transparent PNG on a signed device build with Instagram installed. Confirm the draft opens, the sticker moves independently, cancellation returns to the app and a device without Instagram keeps the fallback actions.
- Recheck [Meta Sharing to Stories](https://developers.facebook.com/documentation/instagram-platform/sharing-to-stories), the [Meta Platform Terms](https://developers.facebook.com/terms/) and the applicable store policies before release. The included automated tests check interface behavior and the pinned Capacitor project templates. They cannot confirm signed builds, Instagram acceptance or live bot connectivity.
