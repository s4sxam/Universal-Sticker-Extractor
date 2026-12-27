import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, LoaderCircle, Pause, Play, RefreshCw, Search, SlidersHorizontal, Volume2, X } from 'lucide-react'
import { fetchSoundFxApi } from '../../services/creatorOps'
import { formatPrefsBadge } from '../../services/regionMix'
import { outputName } from '../../services/renameOps'
import { saveFile } from '../../services/sheetOps'
import { loadTasteProfile, recordTasteEvent, serializeTasteWeights, TASTE_DELTAS } from '../../services/tasteProfile'

const SFX_CATEGORIES = [
  ['all', 'All'],
  ['trending', 'Trending'],
  ['reaction', 'Reaction'],
  ['comedy', 'Comedy'],
  ['cartoon', 'Cartoon'],
  ['alerts', 'Alerts'],
  ['gaming', 'Gaming'],
  ['anime', 'Anime'],
  ['animals', 'Animals'],
  ['bollywood', 'Bollywood'],
  ['cricket', 'Cricket'],
]

const SAFE_AUDIO_EXTS = new Set(['mp3', 'ogg', 'oga', 'wav', 'webm', 'm4a', 'aac'])

function formatDuration(seconds) {
  const s = Number(seconds) || 0
  if (s <= 0) return 'FX'
  if (s < 10) return `${s.toFixed(1)}s`
  const mins = Math.floor(s / 60)
  const secs = Math.round(s % 60)
  return mins > 0 ? `${mins}:${String(secs).padStart(2, '0')}` : `${secs}s`
}

function safeProxyUrl(url) {
  return typeof url === 'string' && url.startsWith('/api/sound-fx-audio?') ? url : ''
}

export default function SoundFxTab({ prefs, notify, onOpenPrefs }) {
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [items, setItems] = useState([])
  const [nextCursor, setNextCursor] = useState(null)
  const [hasMore, setHasMore] = useState(false)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [playingId, setPlayingId] = useState('')
  const [audioLoadingId, setAudioLoadingId] = useState('')
  const [progress, setProgress] = useState(0)
  const [busyId, setBusyId] = useState('')
  const [categoryCounts, setCategoryCounts] = useState({})

  const audioRef = useRef(null)
  const inflightRef = useRef(null)
  const itemsRef = useRef([])
  const cursorRef = useRef(null)
  const seedRef = useRef(Date.now().toString())
  const prefetchedRef = useRef(new Set())
  const sentinelRef = useRef(null)
  itemsRef.current = items
  cursorRef.current = nextCursor

  const prefetchAudio = useCallback(item => {
    const src = safeProxyUrl(item?.proxyUrl)
    if (!src || prefetchedRef.current.has(src)) return
    prefetchedRef.current.add(src)
    fetch(src).catch(() => { prefetchedRef.current.delete(src) })
  }, [])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), query.trim() ? 220 : 0)
    return () => clearTimeout(t)
  }, [query])

  const paramsKey = useMemo(() => JSON.stringify({
    category, q: debouncedQuery, regions: prefs.regions, langs: prefs.languages,
    topics: prefs.topics, includeInternational: prefs.includeInternational, intlRatio: prefs.intlRatio,
  }), [category, debouncedQuery, prefs])

  const loadFeed = useCallback(async (action = 'loading') => {
    const more = action === 'more'
    const refresh = action === 'refresh'
    if (more && (inflightRef.current || !cursorRef.current)) return
    inflightRef.current?.abort()
    const controller = new AbortController()
    inflightRef.current = controller
    setError('')
    setStatus(action)

    const profile = loadTasteProfile()
    const existing = more ? itemsRef.current : []
    const recentIds = refresh && !debouncedQuery ? existing.slice(0, 40).map(item => item.id) : []
    const seed = more ? seedRef.current : Date.now().toString()
    seedRef.current = seed

    try {
      const data = await fetchSoundFxApi({
        category,
        q: debouncedQuery,
        regions: prefs.regions,
        langs: prefs.languages,
        topics: prefs.topics,
        includeInternational: prefs.includeInternational,
        intlRatio: prefs.intlRatio,
        limit: 24,
        seed,
        refresh,
        cursor: more ? cursorRef.current : '',
        taste: serializeTasteWeights(profile),
        recentIds,
        excludeIds: existing.map(item => item.id),
      }, controller.signal)
      if (controller.signal.aborted) return
      const seen = new Set(existing.map(item => item.id))
      const fresh = data.items.filter(item => !seen.has(item.id))
      setItems([...existing, ...fresh])
      if (!navigator?.connection?.saveData) {
        fresh.slice(0, 6).forEach(prefetchAudio)
      }
      setNextCursor(fresh.length && data.hasMore ? data.nextCursor : null)
      setHasMore(Boolean(fresh.length && data.hasMore && data.nextCursor))
      if (data.categoryCounts && Object.keys(data.categoryCounts).length) {
        setCategoryCounts(data.categoryCounts)
      }
      setStatus('ready')
      if (refresh) notify?.('Sound FX feed refreshed.')
    } catch (err) {
      if (controller.signal.aborted) return
      if (more) {
        setStatus('retry')
      } else {
        setStatus('error')
        setError(err.message || 'Could not load sound FX.')
      }
    } finally {
      if (inflightRef.current === controller) inflightRef.current = null
    }
  }, [category, debouncedQuery, prefs, notify, prefetchAudio])

  useEffect(() => {
    setItems([])
    setNextCursor(null)
    setHasMore(false)
    loadFeed('loading')
    return () => {
      inflightRef.current?.abort()
      inflightRef.current = null
    }
  }, [paramsKey, loadFeed])

  useEffect(() => () => {
    const audio = audioRef.current
    if (audio) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
  }, [])

  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasMore || status !== 'ready') return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) loadFeed('more')
    }, { rootMargin: '600px 0px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasMore, status, loadFeed])

  function stopPlayback() {
    const audio = audioRef.current
    if (audio) audio.pause()
    setPlayingId('')
    setAudioLoadingId('')
    setProgress(0)
  }

  async function togglePlay(item) {
    const src = safeProxyUrl(item.proxyUrl)
    const audio = audioRef.current
    if (!src || !audio) {
      notify?.('This sound clip is unavailable.', true)
      return
    }
    if (playingId === item.id) {
      stopPlayback()
      return
    }
    audio.pause()
    setPlayingId(item.id)
    setAudioLoadingId(item.id)
    setProgress(0)
    audio.src = src
    try {
      await audio.play()
      recordTasteEvent(item.tags || [], TASTE_DELTAS.dwell)
    } catch {
      setPlayingId('')
      setAudioLoadingId('')
      notify?.('Could not play this sound effect.', true)
    }
  }

  async function downloadFx(item) {
    const src = safeProxyUrl(item.proxyUrl)
    if (!src) return
    setBusyId(item.id)
    try {
      const response = await fetch(src)
      if (!response.ok) throw new Error('Download failed.')
      const blob = await response.blob()
      const rawExt = String(item.format || '').toLowerCase()
      const ext = SAFE_AUDIO_EXTS.has(rawExt) ? rawExt : 'mp3'
      saveFile(blob, outputName(item.title, ext))
      recordTasteEvent(item.tags || [], TASTE_DELTAS.download)
      notify?.('Sound FX downloaded.')
    } catch {
      notify?.('Could not download sound FX right now.', true)
    } finally {
      setBusyId('')
    }
  }

  return (
    <section aria-label="Sound effects library">
      <audio
        ref={audioRef}
        preload="none"
        onPlaying={() => setAudioLoadingId('')}
        onTimeUpdate={e => {
          const el = e.currentTarget
          if (el.duration > 0) setProgress(Math.min(100, (el.currentTime / el.duration) * 100))
        }}
        onEnded={() => {
          setPlayingId('')
          setAudioLoadingId('')
          setProgress(0)
        }}
        onError={() => {
          if (playingId) notify?.('Audio stream failed to load.', true)
          setPlayingId('')
          setAudioLoadingId('')
          setProgress(0)
        }}
      />

      <div className="discover-toolbar">
        <label className="discover-search">
          <Search size={17} />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search sound FX — airhorn, laugh, boom, boing, alert…"
            aria-label="Search sound effects"
          />
          {query && (
            <button type="button" onClick={() => { setQuery(''); setDebouncedQuery('') }} aria-label="Clear search">
              <X size={16} />
            </button>
          )}
        </label>
        <button className="filter-action" type="button" onClick={onOpenPrefs}
          title={formatPrefsBadge(prefs)} aria-label="Customize regions, languages and topics">
          <SlidersHorizontal size={17} /><span>Preferences</span>
        </button>
        <button type="button" className="filter-action" disabled={status === 'refresh' || status === 'loading'}
          onClick={() => loadFeed('refresh')} aria-label="Refresh sound FX">
          <RefreshCw size={16} className={status === 'refresh' ? 'spin' : undefined} /><span>Refresh</span>
        </button>
      </div>

      <div className="discover-categories" role="group" aria-label="Sound FX categories">
        {SFX_CATEGORIES.map(([id, label]) => {
          const count = id !== 'all' ? categoryCounts[id] : undefined
          return (
            <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)}>
              {id === 'all' && <Volume2 size={15} />} {label}{count > 0 ? ` (${count})` : ''}
            </button>
          )
        })}
      </div>

      {status === 'loading' ? (
        <div className="sfx-grid" aria-busy="true" aria-label="Loading sound effects">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="sfx-card skel" style={{ minHeight: 92 }} />
          ))}
        </div>
      ) : status === 'error' ? (
        <div className="shared-empty">
          <h2>Could not load sound FX</h2>
          <p>{error}</p>
          <button type="button" className="primary" onClick={() => loadFeed('loading')}>Retry</button>
        </div>
      ) : items.length === 0 ? (
        <div className="shared-empty">
          <h2>No matching sound effects</h2>
          <p>Try another keyword or switch back to All categories.</p>
          <button type="button" className="secondary" onClick={() => { setCategory('all'); setQuery(''); setDebouncedQuery('') }}>
            Reset filters
          </button>
        </div>
      ) : (
        <>
          <ul className="sfx-grid">
            {items.map(item => {
              const isPlaying = playingId === item.id
              const isBuffering = audioLoadingId === item.id
              return (
                <li key={item.id} className={'sfx-card' + (isPlaying ? ' is-playing' : '')}
                  onMouseEnter={() => prefetchAudio(item)} onFocus={() => prefetchAudio(item)}>
                  <button
                    type="button"
                    className="sfx-play-btn"
                    onClick={() => togglePlay(item)}
                    aria-label={(isPlaying ? 'Pause ' : 'Play ') + item.title}
                  >
                    {isBuffering ? (
                      <LoaderCircle size={18} className="spin" />
                    ) : isPlaying ? (
                      <Pause size={18} fill="currentColor" />
                    ) : (
                      <Play size={18} fill="currentColor" />
                    )}
                  </button>

                  <div className="sfx-body">
                    <strong className="sfx-title" dir="auto">{item.title}</strong>
                    <div className="sfx-meta tabular">
                      <span>{item.source}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDuration(item.duration)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{String(item.format || 'mp3').toUpperCase()}</span>
                    </div>
                    <div className="sfx-progress" aria-hidden="true">
                      <span style={{ width: isPlaying ? `${progress}%` : '0%' }} />
                    </div>
                  </div>

                  <button
                    type="button"
                    className="sfx-dl-btn"
                    disabled={busyId === item.id}
                    onClick={() => downloadFx(item)}
                    aria-label={'Download ' + item.title}
                    title="Download audio"
                  >
                    {busyId === item.id ? <LoaderCircle size={16} className="spin" /> : <Download size={16} />}
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="feed-sentinel" ref={sentinelRef}>
            {status === 'retry' ? (
              <button type="button" className="secondary" onClick={() => loadFeed('more')}>
                <RefreshCw size={15} /> Retry
              </button>
            ) : hasMore ? (
              <button type="button" className="text-link" onClick={() => loadFeed('more')} disabled={status === 'more'}>
                {status === 'more' ? 'Loading more…' : 'Load more sound FX'}
              </button>
            ) : null}
          </div>
        </>
      )}
    </section>
  )
}
