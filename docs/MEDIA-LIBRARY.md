# Media library

Open [Community](http://localhost:3000/shared) in the running app. Choose Images, Clips or Sound FX. The language and mood travel with you between tabs. A topic applies to the current tab. The count beside a mood shows the number of indexed items before applying a search or personal hide list. A grey option has no matches for that tab and topic.

You can type a language name, a reaction, a title, or an indexed alias. Try `শাট আপ` in Bengali clips, `என்னடா` in Tamil sounds, or `పెద్ద స్కెచ్` in Telugu sounds. A search matches the available metadata. The app does not transcribe audio or read text inside pictures.

## Watching clips

Open [Clips](http://localhost:3000/shared?tab=memes&media=video). Swipe up or down over the clip, scroll with the mouse wheel, or use the arrow buttons or keyboard. A single tap pauses or plays a direct video. Double-tap to like it. The right-hand buttons like, share, save, open the original or download an available file, and hide an item. Use the search button on smaller screens for more filters and preferences.

Direct videos start muted and loop. Only the active card plays audio or video. With Save-Data or reduced motion, tap Play to start. The seek bar is at the bottom. Fullscreen adds volume, speed and loop controls. Focus the player and use Space or K for play, M for mute, F for fullscreen, L for looping and the left and right arrows for seeking. A failed direct request tries the validated media proxy when available.

An embedded post opens the provider's player on tap. YouTube and Vimeo keep their own controls. See [YouTube's embedded player requirements](https://developers.google.com/youtube/terms/required-minimum-functionality).

## How the feed adapts

The ranking uses this project's own scoring rules, inspired by [Meta's published description of Explore](https://engineering.fb.com/2023/08/09/ml-applications/scaling-instagram-explore-recommendations-system/). It runs without a Meta account or external recommendation service.

- Explicit language, mood and topic filters narrow the candidate list. Search uses indexed text. For recommendations the server scores preferred regions and topics, freshness, available engagement, quality and learned interests.
- Likes, saves, shares and watching most of a clip increase interest. Early skips and hides reduce it. Playback tracking uses the portions actually played. Seeking past a section and passive loops cannot repeatedly earn completion credit. Embedded players supply no watch-time signal.
- Two sets of weights decay with half-lives of 45 minutes and 14 days. Recent items move down. Diversity ranking reduces runs of similar creators, moods and sources, with extra room for discovery every seventh slot. New pages can use recent actions without moving cards already on screen.
- Likes, interest history and hidden IDs stay in browser storage. Saved collections use IndexedDB on the device. While fetching recommendations, the app can send up to 28 weighted interests, 80 seen IDs, 300 hidden IDs and 40 IDs from the previous feed to its own API in the request body.

## Loading on slow connections

A production visit to `/shared` starts the first request alongside the application download. On a direct Clips visit, the visible video can start muted while the rest of the interface loads. The interactive player takes over the same video element. The app combines simultaneous requests, fetches smaller first pages on slow connections and loads the next page near the end.

Once the visible clip is playing and sufficiently buffered, the feed prepares up to two upcoming clips on slower connections and three on faster ones. It starts them in sequence, giving priority to the nearest clip. A swipe promotes the existing media element as soon as the new card covers most of the screen. Only the foreground player records watch time. Moving out of the feed, changing filters or hiding the tab releases background buffers. Actual network stalls take priority over unfinished background requests.

This trades some extra data for quicker swipes. Save-Data, reduced motion and offline mode disable background video requests. Embedded and sensitive clips are skipped. The browser controls how much media it preloads, and a fast swipe can overtake a download. Only nearby posters are mounted. Save-Data turns off poster prefetching.

The tab keeps up to six first pages in session storage. Search results use memory only. Results are fresh for 90 seconds and expire after 30 minutes. A stale page can appear immediately while the next visit refreshes in the background. Use Refresh to ask for a different ordering immediately. Cached results are metadata. Actual video playback still depends on the media host and network.

## Running locally

Use Node.js 22.14 or newer. Install dependencies with `npm ci` and start development with `npm run dev`. For a production check, run `npm run build`, then `npm start`. Both servers include the API on port 3000 by default. The Vite static preview and offline HTML edition have no API server. Vercel routes are in `api/`.

No additional API keys are needed for the included sources. The app sends search text and preference data to its own server. The server uses predetermined provider URLs. Your browser contacts media hosts when it loads previews, and contacts YouTube or Vimeo when their player opens. Audio previews start on demand.

## Sources and limits

| Library | Source and integration |
| --- | --- |
| Bengali | [Bangla Meme](https://banglameme.com/clips/) supplies clip metadata from its [main](https://banglameme.com/clips.json) and [drama](https://banglameme.com/natok_clips.json) JSON feeds. The [sounds page](https://banglameme.com/sounds/) supplies dialogue metadata. [MemeDesh](https://memedesh.com/bangla/) supplies public template listings. Source links retain the original credits. |
| Tamil and Telugu | [Indian Meme Templates](https://indianmemetemplates.com/) provides selected [Tamil](https://indianmemetemplates.com/kollywood-meme-templates/) and [Telugu](https://indianmemetemplates.com/tollywood-meme-templates/) posts, including [Sad Sivaji Leaving](https://indianmemetemplates.com/sad-sivaji-leaving/) and [Chi Chi Wow Nice](https://indianmemetemplates.com/chi-chi-wow-nice/). [Telugu Adda](https://teluguadda.co.in/) provides additional templates. Both use [WordPress REST](https://developer.wordpress.org/rest-api/reference/posts/). |
| Regional clips | Channel feeds and oEmbed supply public video metadata. YouTube and Vimeo entries use their [YouTube](https://developers.google.com/youtube/player_parameters) or [Vimeo](https://developer.vimeo.com/api/oembed/videos) players. Embedded posts offer a source link. The uploader and platform control playback. |
| Regional audio | The server indexes selected [Tamil](https://www.myinstants.com/en/search/?name=tamil), [Telugu](https://www.myinstants.com/en/search/?name=telugu), Hindi, Marathi and Malayalam soundboard links from Myinstants. These are curated links in `server/library/sounds.json`. The app has no access to private Myinstants search. |
| Regional and international images | [Meme API](https://github.com/D3vd/Meme_Api) supplies community feeds. [Imgflip](https://imgflip.com/api) and [Memegen](https://api.memegen.link/templates/) supply international templates. |
| More clips and effects | [Soupup](https://github.com/weardo/soupup-sfx-mcp) supplies Indian clips and effects, plus international sounds. [Global clips](https://banglameme.com/global_clips.json) supply additional international reactions. |

Language is based on source, community, script, or a reviewed entry. Some regional posts use mixed languages or transliteration. India groups Indian-language collections including Bengali speakers outside India. International includes nonverbal reactions. Moods use provider categories and title cues, so some items lack a mood.

Media stays on third-party hosts. Availability, speed and geographic restrictions depend on those services. Public listings can change or disappear. Where a card offers **Open source**, follow that link for the provider's options. Review each creator's terms and [source credits](https://banglameme.com/credits/) before republishing their work.

## Server API

The endpoints accept GET query parameters or POST JSON. The normal page size is 20, capped at 40. Requests can use `language` with `bn`, `ta`, `te`, `hi`, `ml`, `mr`, `en`, `in` or `global`. The language filter has priority over the saved mix.

| Request | Result |
| --- | --- |
| `GET /api/memes?media=image&language=bn` | Bengali images |
| `GET /api/video-memes?language=ta&mood=confused` | Confused Tamil reactions |
| `GET /api/sound-fx?language=te&q=chiru` | Telugu audio matching Chiru |
| `GET /api/memes?language=in` | Regional image and clip mix |
| `GET /api/sound-fx?language=global` | International effects |

Responses contain `items`, `hasMore`, `nextCursor`, `categoryCounts`, `moodCounts` and `total`. Use the same filters with `cursor` set to the returned `nextCursor` to load another page. Add `view=cards` for a compact response with source metadata. The browser reconstructs file actions from these links. Keep the same seed, preference weights and hidden IDs for each cursor chain. The app sends search terms and learned preferences by POST. A new search cancels obsolete requests. Seekable files can use the same-origin fallback endpoints `/api/meme-image`, `/api/meme-video` and `/api/sound-fx-audio` with validated host and path restrictions.

## Updating the index

`server/library/index.json` contains a compact selection of provider metadata and links. It contains no downloaded clips, images or audio. Normal browsing can return the first page without waiting on external services. The server refreshes eligible feeds in the background, limits provider concurrency to three, and keeps the last usable entries on failure. Compact requests refresh sources after returning the local results. An explicit refresh in the full API can wait up to 850 ms for provider responses. Requests for later pages retain the original feed timestamp. Background updates live in the server process and can be lost when a serverless instance shuts down.

Run `npm run sync:library` to refresh the stored metadata including oEmbed and selected movie posts before a release. To update specific adapters use `npm run sync:library -- bcat bnat bsnd cinema`. Restart or redeploy the server to load the changed file. Public page adapters can need maintenance when a site changes its markup. If a provider fails, the command reports its name and retains the previous entries. For repeatable local checks, `LIBRARY_NETWORK=off` disables runtime metadata refresh. Remote media still needs an internet connection.

## Verification

Run `npm test` for the feed, search, regional scope, paging, invalid URL and range tests. Run `npm run lint` for the project's Firestore rules. For browser checks, scroll fast through multiple pages, go back up, change languages rapidly, switch tabs, preview two different sounds in succession, and open a direct clip and an embedded clip. Verify that switching tabs stops playback and that new rows stay below the current viewport. In Clips, swipe quickly and check that a single active video remains, double-tap to like, save and reload, open fullscreen, seek and try the keyboard. Use a throttled connection to compare a cold visit with a repeat visit. Measure the first API response, card render and first playing frame separately. To test swipe latency, allow the first direct clip to buffer, then check the time from moving to the next card until its first displayed frame. A request for a later byte range is normal. Repeated starts at byte zero on the same handoff can indicate a discarded buffer.
