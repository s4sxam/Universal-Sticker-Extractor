import { cleanText, isValidHttpsHost, USER_AGENT, readBoundedJson } from './http.js'

const BLOCKED_RE =
  /\b(?:nsfw|nude|sex|gore|porn|explicit|abuse|song|dance|bgm|lyrics|soundtrack|phonk|remix|music video)\b|গানটি|অশ্লীল/i
const IMG_PATH_RE = /^\/[A-Za-z0-9_-]+\.(?:png|jpg|jpeg|webp|gif)$/i
const POST_PATH_RE = /^\/[A-Za-z0-9_-]+$/
const SUB_RE = /^[A-Za-z0-9_]{2,32}$/

export const EXTRA_MEME_SUBREDDITS = Object.freeze([
  { subreddit: 'dankmemes', language: 'en', region: 'global', category: 'trending' },
  { subreddit: 'me_irl', language: 'en', region: 'global', category: 'trending' },
  { subreddit: 'funny', language: 'en', region: 'global', category: 'reactions' },
  { subreddit: 'Indiandankmemes', language: 'hi', region: 'in', category: 'trending' },
  { subreddit: 'SaimanSays', language: 'hi', region: 'in', category: 'trending' },
  { subreddit: 'AdviceAnimals', language: 'en', region: 'global', category: 'templates' },
  { subreddit: 'cleanmemes', language: 'en', region: 'global', category: 'wholesome' },
  { subreddit: 'starterpacks', language: 'en', region: 'global', category: 'trending' },
])

function inferMood(title) {
  if (/🤣|😂|😅|😆|🤭|funny|comedy|laugh|lol|lmao/i.test(title)) return 'laughing'
  if (/😭|😔|💔|crying|sad|sorry/i.test(title)) return 'sad'
  if (/😱|shock|surpris|wtf|bro what/i.test(title)) return 'shocked'
  if (/🤔|confus|\?/i.test(title)) return 'confused'
  if (/rage|angry|mad|😠/i.test(title)) return 'angry'
  if (/😎|attitude|sigma|chad/i.test(title)) return 'swag'
  if (/😊|🥳|celebrat|happy|wholesome/i.test(title)) return 'happy'
  return ''
}

function isSafePreviewUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !isValidHttpsHost(rawUrl, 'preview.redd.it')) return false
  try {
    const u = new URL(rawUrl)
    return /^\/[A-Za-z0-9_.-]+\.(?:png|jpg|jpeg|webp)$/i.test(u.pathname) &&
      Number(u.searchParams.get('width')) >= 320
  } catch {
    return false
  }
}

export function normalizeMemeApiPost(
  post,
  { subreddit = 'memes', language = 'en', region = 'global', category = 'trending' } = {},
) {
  if (!post || post.nsfw !== false || post.spoiler) return null
  const title = cleanText(post.title, 130)
  if (!title || BLOCKED_RE.test(title)) return null
  const actualSub = String(post.subreddit || '')
  if (!SUB_RE.test(actualSub)) return null
  if (subreddit && actualSub.toLowerCase() !== String(subreddit).toLowerCase()) return null
  if (!isValidHttpsHost(post.url, 'i.redd.it') || !isValidHttpsHost(post.postLink, 'redd.it')) return null

  let imgPath = ''
  let postPath = ''
  try {
    imgPath = new URL(post.url).pathname
    postPath = new URL(post.postLink).pathname
  } catch {
    return null
  }
  if (!IMG_PATH_RE.test(imgPath) || !POST_PATH_RE.test(postPath)) return null
  const slug = postPath.slice(1)
  const preview = Array.isArray(post.preview) ? post.preview.find(isSafePreviewUrl) : undefined
  const id = 'sub-' + slug

  return {
    id,
    canonicalId: id,
    provider: 'memeapi',
    creatorId: 'memeapi:' + actualSub.toLowerCase(),
    title,
    source: 'r/' + actualSub,
    postUrl: post.postLink,
    author: cleanText(post.author, 80),
    imageUrl: post.url,
    ...(preview ? { preview } : {}),
    likes: Math.max(0, Number(post.ups) || 0),
    language,
    region,
    mediaType: 'image',
    category,
    mood: inferMood(title),
    tags: [category, actualSub.toLowerCase(), 'meme'],
    community: true,
    state: 'approved',
    visibility: 'public',
    sourceOnly: true,
    quality: 0.72,
    permissions: {
      index: true,
      preview: true,
      rank: true,
      play: false,
      shareLink: true,
      saveReference: false,
      download: false,
      remix: false,
      cache: false,
    },
  }
}

export async function fetchRandomMemeBatch({
  subreddit = 'memes',
  count = 30,
  language = 'en',
  region = 'global',
  category = 'trending',
  request = fetch,
} = {}) {
  const safeSub = String(subreddit || '').trim()
  if (!SUB_RE.test(safeSub)) {
    throw Object.assign(new Error('Invalid subreddit name.'), { status: 400 })
  }
  const safeCount = Math.max(1, Math.min(50, Math.trunc(Number(count)) || 30))
  const endpoint = `https://meme-api.com/gimme/${encodeURIComponent(safeSub)}/${safeCount}`
  const response = await request(endpoint, {
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
    headers: { 'User-Agent': USER_AGENT },
  })
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new Error(`meme-api HTTP ${response.status}`)
  }
  const data = await readBoundedJson(response, 1.5 * 1024 * 1024)
  const list = Array.isArray(data?.memes) ? data.memes : []
  const items = []
  const seen = new Set()
  for (const post of list) {
    const row = normalizeMemeApiPost(post, { subreddit: safeSub, language, region, category })
    if (!row || seen.has(row.id)) continue
    seen.add(row.id)
    items.push(row)
  }
  return items
}
