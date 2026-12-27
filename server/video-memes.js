// Local prototype clips removed; live MP4 video memes are served from /api/video-memes.
export const videoMemes = []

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
