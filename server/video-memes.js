// Small, silent originals keep the Videos section playable during upstream outages.
const clips = [
  ['deploy', 'One tiny fix before the weekend', ['coding', 'work', 'reaction']],
  ['exam', 'Me opening the exam paper', ['exam', 'college', 'panic']],
  ['battery', 'My social battery at a party', ['friends', 'reaction']],
  ['payday', 'My salary after paying rent', ['finance', 'salary']],
  ['wifi', 'Wi-Fi when it’s my turn to present', ['coding', 'exam', 'work']],
  ['squad', 'The group chat at 3 AM', ['friends', 'gaming']],
]

export const videoMemes = clips.map(([key, title, tags]) => ({
  id: 'clip_' + key,
  category: 'videos',
  source: 'Sticker Studio',
  mediaType: 'video',
  region: 'global',
  language: 'en',
  title,
  tags: [...tags, 'video'],
  width: 720,
  height: 720,
  aspectRatio: 1,
  imageUrl: '/memes/' + key + '.webp',
  proxyUrl: '/memes/' + key + '.webp',
  videoUrl: '/memes/' + key + '.mp4',
  duration: 5,
}))

export function redditVideo(post) {
  if (!post || post.over_18 || post.spoiler || post.stickied || post.removed_by_category) return null
  const media = post.secure_media?.reddit_video || post.media?.reddit_video
  if (!media || media.duration > 90 || !/^[a-z0-9]+$/i.test(post.id)) return null
  const videoUrl = media.fallback_url?.split('?')[0]
  const imageUrl = post.thumbnail
  if (!/^https:\/\/v\.redd\.it\/[a-z0-9]+\/DASH_\d+(?:\.mp4)?$/i.test(videoUrl)) return null
  if (!/^https:\/\/[ab]\.thumbs\.redditmedia\.com\/[\w-]+\.jpg$/i.test(imageUrl)) return null
  const title = String(post.title || '').trim().slice(0, 110)
  if (!title) return null
  return {
    id: 'video_' + post.id, title, source: 'r/' + post.subreddit,
    category: 'videos', mediaType: 'video', region: 'global', language: 'en',
    tags: ['video', 'reaction', post.subreddit.toLowerCase()],
    width: media.width, height: media.height, aspectRatio: media.width / media.height || 1,
    likes: Math.max(0, Number(post.ups) || 0), createdAtMs: post.created_utc * 1000,
    imageUrl, proxyUrl: imageUrl, videoUrl, duration: media.duration,
    postUrl: 'https://www.reddit.com/comments/' + post.id,
  }
}
