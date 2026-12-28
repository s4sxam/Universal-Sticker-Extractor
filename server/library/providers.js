import { MOODS, parseLocale } from '../../src/data/library.js'
import { createHash } from 'node:crypto'

const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16)
const blocked =
  /\b(?:nsfw|nude|sex|gore|porn|explicit|abuse|song|dance|bgm|lyrics|soundtrack|phonk|remix|music video|kbc question)\b|গানটি|অশ্লীল/i
const clean = (text) =>
  String(text || '')
    .replace(
      /&(?:amp|quot|#39|#x27|#8211|#8217|lt|gt);/gi,
      (entity) => ({ '&amp;': '&', '&quot;': '"', '&#8211;': '–', '&lt;': '<', '&gt;': '>' })[entity] || "'",
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 130)
const field = (line, key) => clean(line.match(new RegExp('(?:^|\\s)' + key + '="([^"]*)"'))?.[1])
const moodFor = (category, title) => {
  const known = parseLocale(category, MOODS)
  if (known) return known
  if (/🤣|😂|😅|😆|🤭|😝|funny|comedy|laugh|হাসি|মজার|சிரிப்பு|நகைச்சுவை|నవ్వు|కామెడీ/i.test(title)) return 'laughing'
  if (/অভিমান|মন খারাপ|কান্না|কষ্ট|சோகம்|బాధ|🥀/.test(title)) return 'sad'
  if (/এ তো অসম্ভব|এ হতে পারে না|কস কি|সারপ্রাইজ|অবাক|அதிர்ச்சி|షాక్/.test(title)) return 'shocked'
  if (/ডাইরেক্ট ভাইঙ্গা|রাগে|கோபம்|కోపం/.test(title)) return 'angry'
  if (/চাপ|টেনশন|ফাইস্যা|பதற்றம்|టెన్షన్/.test(title)) return 'dramatic'
  if (/enna koduma|onum soldra|এবার গেল|বিরক্ত|🤦/i.test(title)) return 'facepalm'
  if (/খুশি|জিতলে|দারুন|প্রাউড|மகிழ்ச்சி|సంతోషం|క్రిస్మస్/.test(title)) return 'happy'
  if (/😭|😔|💔|crying|sad|sorry/i.test(title)) return 'sad'
  if (/😱|shock|surpris/i.test(title)) return 'shocked'
  if (/🤔|confus|\?/i.test(title)) return 'confused'
  if (/rage|angry|😠/i.test(title)) return 'angry'
  if (/😎|attitude/i.test(title)) return 'swag'
  if (/😊|🥳|celebrat|happy/i.test(title)) return 'happy'
  return ''
}
const hostPath = (s, host, pattern) => {
  try {
    const u = new URL(s)
    return u.origin === 'https://' + host && !u.username && !u.password && pattern.test(u.pathname)
  } catch {
    return false
  }
}
const bangla = 'https://banglameme.com'
const cdn = 'https://media.banglameme.com'

function banglaVideos(items, global) {
  const out = []
  for (const a of items) {
    if (
      !(global ? /^g\d{3,6}$/ : /^(?:kkn-)?\d{3,6}$/).test(a.id) ||
      !(a.dur >= 0.4 && a.dur <= 45) ||
      a.flags?.length ||
      a.nsfw
    )
      continue
    const title = clean(global ? a.label : a.q)
    if (!title || (!global && !/\p{Script=Bengali}/u.test(title)) || blocked.test(title + ' ' + a.label)) continue
    const page = a.show ? '/clips/natok/kothao-keu-nei/' : global ? '/g/' : '/c/'
    const postUrl = bangla + page + a.id + '/'
    const suffix = /^\d{1,4}$/.test(String(a.mver)) ? '-' + a.mver : ''
    out.push({
      id: 'bm-' + a.id,
      title,
      postUrl,
      source: global ? 'Global · Bangla Meme' : 'Bangla Meme',
      imageUrl: postUrl + 'og.jpg',
      videoUrl: cdn + '/v/' + a.id + suffix + '.mp4',
      author: clean(a.credit || a.person),
      duration: a.dur,
      mood: moodFor(a.cat, title),
      aliases: [a.banglish, a.en, a.label, a.person, ...(a.kw || '').split(' | ').slice(0, 2)]
        .filter(Boolean)
        .map(clean),
      category: 'reactions',
      tags: ['reaction', a.cat],
      sourceOnly: true,
    })
  }
  return out
}

function banglaSounds(body) {
  const rows = []
  for (const [button, group] of body.matchAll(/<button class="snd m-([\w-]+)"[^>]{1,1300}>/g)) {
    const id = field(button, 'data-id')
    const title = field(button, 'data-name')
    const audioUrl = field(button, 'data-src')
    const path = field(button, 'data-page')
    const duration = Number(field(button, 'data-d'))
    if (
      !/^bm-(?:kkn-)?\d+$|^(?:orig|pack)-[\w-]+-bangla$/.test(id) ||
      !/\p{Script=Bengali}/u.test(title) ||
      !(duration > 0 && duration <= 20) ||
      !/^\/sounds\/[\w-]+\/$/.test(path) ||
      blocked.test(title) ||
      !hostPath(audioUrl, 'media.banglameme.com', /^\/sounds\/(?:bm\/)?[\w.-]+\.mp3$/)
    )
      continue
    rows.push({
      id: 'sfx-' + id,
      audioUrl,
      title,
      duration,
      postUrl: bangla + path,
      source: 'Bangla Meme',
      mood: moodFor(group, title),
      category: group === 'laughing' ? 'comedy' : 'reaction',
      format: 'mp3',
      tags: [group, 'dialogue'],
      sourceOnly: true,
    })
  }
  return rows
}

function banglaImages(body) {
  const out = []
  const pattern =
    /<a href="(\/bangla\/[\w/-]+\/)"><img src="(\/assets\/[a-f0-9]+\.jpg)"[^>]*><b>([^<]+)<\/b><span lang="bn">([^<]+)<\/span>/g
  for (const [, link, path, alternate, title] of body.matchAll(pattern)) {
    if (blocked.test(title + alternate)) continue
    out.push({
      id: 'md-' + digest(path),
      title: clean(title),
      aliases: [clean(alternate)],
      source: 'MemeDesh',
      imageUrl: 'https://memedesh.com' + path,
      postUrl: 'https://memedesh.com' + link,
      category: 'templates',
      tags: ['reaction', 'dialogue', 'templates'],
      mood: moodFor('', title) || 'talking',
      width: 480,
      height: 320,
      sourceOnly: true,
    })
  }
  return out
}

function teluguImages(posts) {
  return posts.flatMap((post) => {
    if (!hostPath(post.link, 'teluguadda.co.in', /^\/[\w-]+\/$/)) return []
    return Array.from(String(post.content?.rendered || '').matchAll(/<img\s[^>]{1,4000}>/gi))
      .slice(0, 12)
      .flatMap(([tag], i) => {
        const imageUrl = field(tag, 'src')
        if (
          !hostPath(imageUrl, 'images.teluguadda.co.in', /^\/wp-content\/uploads\/[\w%./-]+\.(?:jpg|png|webp)$/i)
        )
          return []
        return [
          {
            id: 'tadd-' + digest(imageUrl),
            source: 'Telugu Adda',
            postUrl: post.link,
            imageUrl,
            title: clean(field(tag, 'alt') || post.title.rendered).split(/ – | - /)[0] + ' · ' + (i + 1),
            category: 'templates',
            tags: ['tollywood', 'templates', 'cinema'],
            templateId: 'movie-' + post.id,
          },
        ]
      })
  })
}

// Only these regional films and reactions have been reviewed. Searching the whole site
// for a language name also returns dubbed clips and unrelated soundtracks.
const cinemaHost = 'indianmemetemplates.com'
const cinemaBase = 'https://' + cinemaHost + '/wp-json/wp/v2/posts?slug='
const stills = [
  [/vedalam-ajith-kumar-laughing/, 'laughing', 'Ajith Kumar · Vedalam'],
  [/vedalam-fight-scene-ajith/, 'angry', 'Vedalam · Ajith Kumar'],
  [/sivagami-lifting-baahubali/, 'dramatic', 'Sivagami · Baahubali'],
  [/kattappa-betraying-baahubali/, 'shocked', 'Kattappa · Baahubali'],
  [/sad-brahmanandam-shocked-happy/, 'shocked', 'Brahmanandam · Vikramarkudu'],
  [/sad-brahmanandam-starts-crying/, 'sad', 'Brahmanandam · Nayak'],
  [/brahmanandam-folded-hands/, 'facepalm', 'Brahmanandam apologizing'],
]
function cinema(posts, slug, type, mood) {
  const post = posts.find((p) => p.link === 'https://' + cinemaHost + '/' + slug + '/')
  if (!post) return []
  const meta = {
    source: 'Indian Meme Templates',
    postUrl: post.link,
    sourceOnly: true,
    tags: ['cinema', 'reaction'],
  }
  const markup = String(post.content?.rendered || '')
  const validImage = (url) => hostPath(url, cinemaHost, /^\/wp-content\/uploads\/[\w-]+\.(?:webp|jpg)$/)
  if (type === 'video') {
    const imageUrl = post._embedded?.['wp:featuredmedia']?.[0]?.source_url
    const videoUrl = field(markup.match(/<video [^>]{1,1200}>/)?.[0] || '', 'src')
    if (
      !validImage(imageUrl) ||
      blocked.test(clean(post.title?.rendered)) ||
      !hostPath(videoUrl, cinemaHost, /^\/wp-content\/uploads\/(?:sivaji-leaving|Chi-Chi-Wow-Nice)\.mp4$/)
    )
      return []
    return [
      {
        ...meta,
        id: 'imt-' + slug,
        title: clean(post.title.rendered),
        mood,
        imageUrl,
        videoUrl,
        category: 'reactions',
      },
    ]
  }
  return Array.from(markup.matchAll(/<img [^>]{1,4000}>/g)).flatMap(([tag], i) => {
    const imageUrl = field(tag, 'src')
    const matched = stills.find(([pattern]) => pattern.test(imageUrl))
    if (!matched || !validImage(imageUrl)) return []
    const [, feeling, title] = matched
    return [
      {
        ...meta,
        id: 'imt-' + digest(imageUrl),
        imageUrl,
        mood: feeling,
        category: 'templates',
        title: title + ' · ' + (i + 1),
      },
    ]
  })
}

function community(rows, sub, category) {
  const out = []
  for (const a of rows.memes || []) {
    if (
      a.nsfw !== false ||
      a.spoiler ||
      !a.title ||
      blocked.test(a.title) ||
      sub.toLowerCase() !== a.subreddit?.toLowerCase()
    )
      continue
    if (
      !hostPath(a.url, 'i.redd.it', /^\/\w+\.(?:png|jpg|webp|gif)$/i) ||
      !hostPath(a.postLink, 'redd.it', /^\/\w+$/)
    )
      continue
    const preview = a.preview?.find?.(
      (url) =>
        hostPath(url, 'preview.redd.it', /^\/\w+\.\w+$/) && Number(new URL(url).searchParams.get('width')) >= 320,
    )
    const title = clean(a.title)
    out.push({
      id: 'sub-' + a.postLink.split('/').pop(),
      source: 'r/' + a.subreddit,
      title,
      postUrl: a.postLink,
      author: clean(a.author),
      imageUrl: a.url,
      preview,
      likes: Math.max(0, Number(a.ups) || 0),
      category,
      mood: moodFor('', title),
      tags: [category, sub.toLowerCase(), 'meme'],
      community: true,
    })
  }
  return out
}

function soup(items, type, language) {
  const rows = []
  for (const a of items.items || []) {
    if (
      a.type !== type ||
      a.size_kb > 4100 ||
      !(a.duration_sec > 0 && a.duration_sec <= 35) ||
      blocked.test(a.name) ||
      /(?:bhsd|bhosd|harami|sale|mc\b|gay|lesbian|slapping|chakkar|gore|phonk|bawasir|shakal|per ghante|role reveal|tonewap|brass|\bsong\b)/i.test(
        a.id + ' ' + a.name,
      )
    )
      continue
    const title = clean(a.name)
    const url = a.stream_url
    const video = type === 'video'
    if (
      !hostPath(
        url,
        'sfx.soupup.ai',
        video
          ? /^\/video\/indian-memes\/[\w.-]+\.mp4$/
          : /^\/audio\/(?:indian-sfx|wyzowl|memes|remotion)\/[\w./-]+\.(?:mp3|wav)$/,
      )
    )
      continue
    if (video && !hostPath(a.thumb_url, 'sfx.soupup.ai', /^\/thumb\/[\w.-]+\.jpg$/)) continue
    if (
      language === 'hi' &&
      !/(?:bhai|hazar|ayega|maza|baap|aayein|arre|yaar|mujhe|koun|kaun|baigan|chalo|ek second|beta|abhi|nahi|uday|akshay|daya|cid|hindi dialogue|rajpal|yaha|shark tank|kya|bahut|pradhanji|babu|gajab|arjun kapoor)/i.test(
        title,
      )
    )
      continue
    if (
      language === 'en' &&
      !a.cc0 &&
      !/boing|laugh|slip|whoosh|gasp|whistle|buzzer|clown|cricket|quack/i.test(title)
    )
      continue
    const mood =
      moodFor('', title) ||
      (/boom|thunder|explosion|impact/i.test(title)
        ? 'dramatic'
        : /celebrat|success|yay/.test(title)
          ? 'happy'
          : /fail|denied|buzzer/.test(title)
            ? 'facepalm'
            : /ayein|kya|huh/.test(title)
              ? 'confused'
              : /boing|slip|clown|whistle/.test(title)
                ? 'laughing'
                : '')
    const tags = (a.tags || [])
      .filter((t) => typeof t === 'string')
      .slice(0, 7)
      .map(clean)
    rows.push({
      id: 'soup-' + digest(a.id),
      title,
      tags,
      source: 'Soupup',
      postUrl: 'https://sfx.soupup.ai/?q=' + encodeURIComponent(title),
      duration: a.duration_sec,
      license: clean(a.license),
      mood,
      category:
        language === 'hi'
          ? 'bollywood'
          : /pop|click|ding|notification|blip/.test(title)
            ? 'alerts'
            : mood === 'laughing'
              ? 'comedy'
              : 'reaction',
      ...(video ? { videoUrl: url, imageUrl: a.thumb_url } : { audioUrl: url, format: a.format.toLowerCase() }),
    })
  }
  return rows
}

function youtube(id, title, author, mood = '') {
  if (!/^[\w-]{11}$/.test(id) || !title || blocked.test(title)) return []
  const url = 'https://www.youtube.com/watch?v=' + id
  return [
    {
      id: 'yt-' + id,
      title: clean(title),
      source: 'YouTube',
      author: clean(author),
      imageUrl: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg',
      videoUrl: url,
      postUrl: url,
      embed: 'youtube',
      sourceOnly: true,
      mood: mood || moodFor('', title),
      category: 'reactions',
      tags: ['reaction', 'comedy'],
    },
  ]
}
function channel(xml) {
  return xml
    .split('<entry>')
    .slice(1, 16)
    .flatMap((entry) => {
      const title = entry.match(/<title>([^<]+)<\/title>/)?.[1]
      if (!entry.includes('youtube.com/shorts/') || !/meme|funny|comedy|காமெடி|மீம்|కామెడీ|🤣|😂|😅|🤭/i.test(title))
        return []
      return youtube(entry.match(/<yt:videoId>([\w-]+)</)?.[1], title, entry.match(/<name>([^<]+)<\/name>/)?.[1])
    })
}
function vimeo(a, mood) {
  if (
    !/^\d+$/.test(a.video_id) ||
    !(a.duration > 0 && a.duration <= 60) ||
    !hostPath(a.thumbnail_url, 'i.vimeocdn.com', /^\/video\/[\w.-]+$/) ||
    blocked.test(a.title)
  )
    return []
  const url = 'https://vimeo.com/' + a.video_id
  return [
    {
      id: 'vm-' + a.video_id,
      title: clean(a.title),
      source: 'Vimeo',
      author: clean(a.author_name),
      videoUrl: url,
      postUrl: url,
      embed: 'vimeo',
      sourceOnly: true,
      imageUrl: a.thumbnail_url,
      duration: a.duration,
      mood,
      category: 'reactions',
      tags: ['comedy', 'kollywood', 'reaction'],
    },
  ]
}

function templates(data, imgflip) {
  const list = imgflip ? data.data.memes : data
  const host = imgflip ? 'i.imgflip.com' : 'api.memegen.link'
  return list.slice(0, 100).flatMap((a) => {
    const imageUrl = imgflip ? a.url : a.blank
    if (!hostPath(imageUrl, host, /\.(?:jpg|jpeg|png|webp)$/i) || blocked.test(a.name)) return []
    return [
      {
        id: 'tpl-' + digest(imageUrl),
        imageUrl,
        source: imgflip ? 'Imgflip' : 'Memegen',
        title: clean(a.name),
        category: 'templates',
        tags: ['classic', 'templates'],
        width: Number(a.width) || 0,
        height: Number(a.height) || 0,
        mood: moodFor('', a.name),
      },
    ]
  })
}
const registry = []
function add(key, language, type, url, transform, onlySync = false) {
  registry.push({
    key,
    language,
    type,
    url,
    onlySync,
    parse(body) {
      const rows = transform(body)
      return rows.map((item) => ({
        ...item,
        language,
        mediaType: type,
        region: language === 'en' ? 'global' : 'in',
      }))
    },
  })
}
const json = (fn) => (body) => fn(JSON.parse(body))
add(
  'imgflip',
  'en',
  'image',
  'https://api.imgflip.com/get_memes',
  json((data) => templates(data, true)),
)
add(
  'memegen',
  'en',
  'image',
  'https://api.memegen.link/templates/',
  json((data) => templates(data, false)),
)
add(
  'bcat',
  'bn',
  'video',
  bangla + '/clips.json',
  json((data) => banglaVideos(data, false)),
)
add(
  'bnat',
  'bn',
  'video',
  bangla + '/natok_clips.json',
  json((data) => banglaVideos(data, false)),
)
add(
  'bgl',
  'en',
  'video',
  bangla + '/global_clips.json',
  json((data) => banglaVideos(data, true)),
)
add('bsnd', 'bn', 'audio', bangla + '/sounds/', banglaSounds)
add('bangla', 'bn', 'image', 'https://memedesh.com/bangla/', banglaImages)
add('bnt', 'bn', 'image', 'https://memedesh.com/bangla/trending/', banglaImages)
add(
  'telposts',
  'te',
  'image',
  'https://teluguadda.co.in/wp-json/wp/v2/posts?categories=994&per_page=10&_fields=id,link,title,content',
  json(teluguImages),
)
const regionalPosts = [
  ['ta', 'kollywood-meme-templates', 'image'],
  ['te', 'tollywood-meme-templates', 'image'],
  ['ta', 'sad-sivaji-leaving', 'video', 'sad'],
  ['te', 'chi-chi-wow-nice', 'video', 'happy'],
]
// Query all four posts together to respect WordPress rate limits.
registry.push({
  key: 'cinema',
  onlySync: true,
  type: 'collection',
  url:
    cinemaBase +
    regionalPosts.map(([, slug]) => slug).join(',') +
    '&_embed=wp:featuredmedia&_fields=id,link,title,content,_links,_embedded',
  parse: json((posts) =>
    regionalPosts.flatMap(([language, slug, mediaType, mood]) =>
      cinema(posts, slug, mediaType, mood).map((item) => ({ ...item, language, region: 'in', mediaType })),
    ),
  ),
})
for (const [key, lang, sub, category = 'trending'] of [
  ['tamilmeme', 'ta', 'TamilMeme'],
  ['tamapi3', 'ta', 'TamilMemes'],
  ['telugumeme', 'te', 'Ni_Bondha'],
  ['banglare', 'bn', 'BengaliMemes'],
  ['hiimg', 'hi', 'IndianMeyMeys'],
  ['bolly', 'hi', 'BollywoodMemes', 'bollywood'],
  ['mlimg', 'ml', 'MalayalamMemes'],
  ['marimg', 'mr', 'MarathiMemes'],
  ['memes', 'en', 'memes'],
  ['crimg', 'cricket', 'CricketShitpost', 'cricket'],
  ['games', 'en', 'gaming', 'gaming'],
  ['cats', 'en', 'catmemes', 'animals'],
  ['anime', 'en', 'Animemes', 'anime'],
  ['wholesome', 'en', 'wholesomememes', 'wholesome'],
  ['coding', 'en', 'ProgrammerHumor', 'coding'],
])
  add(
    key,
    lang,
    'image',
    'https://meme-api.com/gimme/' + sub + '/30',
    json((data) => community(data, sub, category)),
  )
for (const [key, type, query, lang] of [
  ['soupVideo', 'video', 'pack=indian-videos', 'hi'],
  ['soupFx', 'audio', 'pack=indian-sfx', 'hi'],
  ['cc0', 'audio', 'pack=wyzowl&cc0=1', 'en'],
  ['funny', 'audio', 'q=funny', 'en'],
  ['alerts', 'audio', 'q=notification&cc0=1', 'en'],
  ['gamefx', 'audio', 'q=game&cc0=1', 'en'],
  ['whip', 'audio', 'q=whoosh&cc0=1', 'en'],
])
  add(
    key,
    lang,
    type,
    'https://sfx.soupup.ai/api/search?type=' + type + '&limit=50&' + query,
    json((data) => soup(data, type, lang)),
  )
for (const [key, lang, id] of [
  ['yttel', 'te', 'UCK7HHYooXpwvwvL7xADDePA'],
  ['tey2', 'te', 'UCi6v9symFTQk_SEQdzs5nfg'],
  ['tay2', 'ta', 'UCafGziVfBda9dgN8yUkCOlg'],
])
  add(key, lang, 'video', 'https://www.youtube.com/feeds/videos.xml?channel_id=' + id, channel)

for (const [lang, id, mood] of [
  ['mr', 'u2GwRRk2AXc', 'laughing'],
  ['mr', 'M7ZCy2JDRkw', 'talking'],
  ['ml', 'SWr_gAj-8MI', 'laughing'],
  ['te', '4rSodXq7c8Q', 'facepalm'],
  ['te', 'eGVcEeKepqg', 'talking'],
  ['te', 'mdR8RZirvsg', 'shocked'],
  ['te', 'nTXAjDghKDM', 'laughing'],
  ['te', '098VnRT6SAg', 'laughing'],
  ['te', '8vQWSfZhN-s', 'laughing'],
  ['ta', '5T-W0T07uPM', 'talking'],
  ['ta', 'jljLv4bOlpE', 'laughing'],
  ['ta', 'cPp1iflgDj8', 'laughing'],
  ['ta', 'tZDQ_sUueJw', 'laughing'],
  ['ml', '-rf1L5q8hwE', 'sad'],
])
  add(
    'yt' + id,
    lang,
    'video',
    'https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=' + id,
    json((data) => youtube(id, data.title, data.author_name, mood)),
    true,
  )
for (const [mood, ids] of Object.entries({
  laughing: [1225662500, 1219532761, 1219532762, 1205080912, 1201031887, 1199455043, 1195291523],
  angry: [1257760511, 1209049942],
  confused: [1257760469, 1216722560, 1202724891, 1200142737, 1191765428],
  shocked: [1201131920, 1199149508],
  sad: [1257953577, 1215461774],
  talking: [1255358599, 1218652869, 1201031886, 1194938747],
}))
  for (const id of ids)
    add(
      'vm' + id,
      'ta',
      'video',
      'https://vimeo.com/api/oembed.json?url=https://vimeo.com/' + id,
      json((data) => vimeo(data, mood)),
      true,
    )

export const providers = registry
export async function fetchProvider(provider, timeout = 4500) {
  const response = await fetch(provider.url, {
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    headers: {
      'User-Agent': 'UniversalStickerExtractor/3.0 (https://github.com/s4sxam/universal-sticker-extractor)',
    },
  })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error('HTTP ' + response.status)
  }
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.byteLength
    if (bytes > 2500000) throw new Error('Metadata over size limit')
    chunks.push(chunk)
  }
  const rows = provider.parse(Buffer.concat(chunks).toString('utf8'))
  if (!rows.length) throw new Error('No matching items')
  return rows.slice(0, 1200)
}
