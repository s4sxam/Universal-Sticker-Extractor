import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Download, Flame, Sparkles, Trophy, UserCheck, UserPlus } from 'lucide-react'
import MemeViewer from '../memes/MemeViewer'
import Avatar from '../community/Avatar'
import HoloStickerCard from '../ui/HoloStickerCard'
import { useAuth } from '../../firebase/auth'
import { fetchPublicStickers } from '../../services/cloudShareOps'
import {
  fetchCreatorDirectory,
  fetchFollowingIds,
  fetchMemeImageBlob,
  fetchPopularMemesApi,
  toggleFollowCreator,
} from '../../services/creatorOps'
import { convertImage } from '../../services/imageOps'
import { outputName } from '../../services/renameOps'
import { saveFile } from '../../services/sheetOps'
import '../../styles/shared.css'

export default function CommunitySpotlight({ tool }) {
  const navigate = useNavigate()
  const { user, profile, signInWithGoogle, refreshProfile } = useAuth()
  const [viewer, setViewer] = useState(null)
  const [memes, setMemes] = useState([])
  const [creators, setCreators] = useState([])
  const [followingIds, setFollowingIds] = useState(() => new Set())
  const [busyKey, setBusyKey] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetchPopularMemesApi({ category: 'trending', limit: 4 }, controller.signal)
      .then(data => setMemes((data?.items || []).slice(0, 4)))
      .catch(() => {})

    fetchPublicStickers(36)
      .then(async stickers => {
        const dir = await fetchCreatorDirectory(stickers)
        setCreators(dir.slice(0, 4))
      })
      .catch(() => {})

    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!user?.uid) {
      setFollowingIds(new Set())
      return
    }
    fetchFollowingIds(user.uid).then(setFollowingIds).catch(() => {})
  }, [user?.uid])

  async function downloadMeme(item) {
    setBusyKey(item.id)
    try {
      const blob = await fetchMemeImageBlob(item)
      const png = blob.type === 'image/png' ? blob : await convertImage(blob, { type: 'image/png' })
      saveFile(png, outputName(item.title, 'png'))
      tool?.notify?.('Meme downloaded as PNG.')
    } catch {
      tool?.notify?.('Could not download meme right now.', true)
    } finally {
      setBusyKey('')
    }
  }

  async function remixMeme(item) {
    setBusyKey(item.id)
    try {
      const blob = await fetchMemeImageBlob(item)
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Could not load meme.'))
        reader.readAsDataURL(blob)
      })
      navigate('/studio', {
        state: {
          sharedSticker: {
            name: outputName(item.title, 'png'),
            dataUrl,
          },
        },
      })
    } catch {
      tool?.notify?.('Could not open meme in Studio.', true)
    } finally {
      setBusyKey('')
    }
  }

  async function handleFollow(creator) {
    if (!user) {
      await signInWithGoogle()
      return
    }
    if (creator.uid === user.uid || creator.profileOnlyMissing) return
    setBusyKey('follow_' + creator.uid)
    try {
      const currently = followingIds.has(creator.uid)
      const nowFollowing = await toggleFollowCreator({
        user,
        myProfile: profile,
        targetCreatorId: creator.uid,
        currentlyFollowing: currently,
      })
      setFollowingIds(prev => {
        const next = new Set(prev)
        if (nowFollowing) next.add(creator.uid)
        else next.delete(creator.uid)
        return next
      })
      setCreators(prev => prev.map(c => c.uid === creator.uid ? {
        ...c,
        followersCount: Math.max(0, (Number(c.followersCount) || 0) + (nowFollowing ? 1 : -1)),
      } : c))
      await refreshProfile()
    } catch {
      tool?.notify?.('Could not follow creator.', true)
    } finally {
      setBusyKey('')
    }
  }

  if (memes.length === 0 && creators.length === 0) return null

  return (
    <section className="spotlight-band wide" aria-label="Popular memes and top creators">
      {memes.length > 0 && (
        <div className="spotlight-block">
          <div className="spotlight-head">
            <div>
              <h2><Flame size={20} /> Popular memes &amp; templates</h2>
              <p>Download trending memes or open any template in Sticker Studio to add captions and meme filters.</p>
            </div>
            <Link className="text-link" to="/shared?tab=memes">
              Browse all memes <ArrowRight size={16} />
            </Link>
          </div>
          <ul className="spotlight-meme-grid">
            {memes.map(item => (
              <li key={item.id}>
                <HoloStickerCard className="shared-card" maxTilt={5}>
                  <button type="button" className="shared-card-media meme-api-media" style={{ width: '100%' }}
                    aria-label={'View ' + item.title} onClick={() => setViewer(item.id)}>
                    <img src={item.previewProxyUrl || item.proxyUrl} alt={item.title} loading="lazy" referrerPolicy="no-referrer" />
                  </button>
                  <div className="shared-card-body">
                    <strong className="shared-card-title" dir="auto">{item.title}</strong>
                    <div className="shared-card-stats">
                      <span>{item.source}</span>
                      {item.likes > 0 && <><span aria-hidden="true">·</span><span>{item.likes.toLocaleString()} upvotes</span></>}
                    </div>
                    <div className="shared-card-actions">
                      <button type="button" disabled={busyKey === item.id} onClick={() => downloadMeme(item)}>
                        <Download size={15} /> PNG
                      </button>
                      <button type="button" disabled={busyKey === item.id} onClick={() => remixMeme(item)}>
                        <Sparkles size={15} /> Edit in Studio
                      </button>
                    </div>
                  </div>
                </HoloStickerCard>
              </li>
            ))}
          </ul>
        </div>
      )}

      {viewer && <MemeViewer items={memes} initialId={viewer} onClose={() => setViewer(null)}
        onDownload={downloadMeme} onStudio={remixMeme} />}

      {creators.length > 0 && (
        <div className="spotlight-block">
          <div className="spotlight-head">
            <div>
              <h2><Trophy size={20} /> Top creators</h2>
              <p>Follow meme &amp; sticker artists, like their drops, and download or remix their packs.</p>
            </div>
            <Link className="text-link" to="/shared?tab=creators">
              See leaderboard <ArrowRight size={16} />
            </Link>
          </div>
          <ul className="creator-grid">
            {creators.map((c, idx) => {
              const isMe = user?.uid === c.uid
              const isFollowing = followingIds.has(c.uid)
              const profileUrl = c.username ? '/creator/@' + c.username : '/creator/' + c.uid
              const cardContent = (
                <div className="creator-card" style={{ height: '100%' }}>
                  <div className="creator-card-top">
                    <span className="creator-rank">#{idx + 1}</span>
                    <Link to={profileUrl} className="creator-card-identity">
                      <Avatar name={c.displayName} photo={c.avatarUrl} size={46} />
                      <div>
                        <strong dir="auto">{c.displayName}</strong>
                        <span className="creator-sub">
                          {c.username ? '@' + c.username : c.specialty || 'Creator'}
                        </span>
                      </div>
                    </Link>
                    {!isMe && !c.profileOnlyMissing && (
                      <button
                        type="button"
                        className={isFollowing ? 'creator-follow-btn active' : 'creator-follow-btn'}
                        disabled={busyKey === 'follow_' + c.uid}
                        onClick={() => handleFollow(c)}
                      >
                        {isFollowing ? <><UserCheck size={14} /> Following</> : <><UserPlus size={14} /> Follow</>}
                      </button>
                    )}
                  </div>
                  <div className="creator-card-stats">
                    <span>{Number(c.followersCount || 0).toLocaleString()} followers</span>
                    <span aria-hidden="true">·</span>
                    <span>{Number(c.stickersCount || 0)} works</span>
                    <span aria-hidden="true">·</span>
                    <span>{Number(c.likesCount || 0).toLocaleString()} likes</span>
                  </div>
                </div>
              )
              return (
                <li key={c.uid}>
                  {idx < 3 ? (
                    <HoloStickerCard className="leaderboard-card-holo" maxTilt={6}>
                      {cardContent}
                    </HoloStickerCard>
                  ) : cardContent}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
