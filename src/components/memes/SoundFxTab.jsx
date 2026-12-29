import { useEffect, useRef, useState } from 'react'
import {
  Download,
  ExternalLink,
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import useMemeFeed from '../../hooks/useMemeFeed'
import { formatPrefsBadge } from '../../services/regionMix'
import { outputName } from '../../services/renameOps'
import { saveFile } from '../../services/sheetOps'
import { recordEvent, exposureTracker } from '../../services/feedEvents'
import { FeedEnd, WhyCard } from './FeedControls'
import { LANGUAGES, moodName } from '../../data/library'
import LibraryFilters from './LibraryFilters'
import FreesoundPicker from './FreesoundPicker'
import WikimediaPicker from './WikimediaPicker'

const topics = [
  ['reaction', 'Reactions'],
  ['comedy', 'Comedy'],
  ['alerts', 'Alerts'],
  ['gaming', 'Gaming'],
  ['cartoon', 'Cartoon'],
  ['anime', 'Anime'],
  ['animals', 'Animals'],
  ['bollywood', 'Bollywood'],
  ['cricket', 'Cricket'],
]

function release(audio) {
  if (!audio) return
  audio.onplaying = audio.onended = audio.onerror = audio.ontimeupdate = null
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
}

export default function SoundFxTab({
  routeQuery='',
  prefs,
  notify,
  onOpenPrefs,
  language,
  mood,
  onFilter,
  category,
  onCategory,
}) {
  const [query, setQuery] = useState(routeQuery)
  const [search, setSearch] = useState(routeQuery)
  const [playing, setPlaying] = useState('')
  const [buffering, setBuffering] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [failed, setFailed] = useState('')
  const audioRef = useRef(null)
  const progress = useRef(null)
  const sentinel = useRef(null)
  const { items, end, refresh, loadMore, status, error, hasMore, counts, moodCounts, margin, offline } = useMemeFeed({
    active: true,
    media: 'audio',
    prefs,
    notify,
    category,
    query: search,
    language,
    mood,
  })

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), query.trim() ? 220 : 0)
    return () => clearTimeout(timer)
  }, [query])

  function stop() {
    const current = audioRef.current
    audioRef.current = null
    release(current)
    setPlaying('')
    setBuffering(false)
  }

  useEffect(() => {
    setPlaying('')
    setBuffering(false)
    setFailed('')
    return () => {
      const old = audioRef.current
      audioRef.current = null
      release(old)
    }
  }, [search, category, language, mood, prefs])

  useEffect(() => {
    const el = sentinel.current
    if (!el || status !== 'ready' || !hasMore || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore()
      },
      { rootMargin: margin + 'px 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [status, hasMore, loadMore, items.length, margin])

  useEffect(()=>{
    function suspend(){if(document.hidden)stop()}
    document.addEventListener('visibilitychange',suspend)
    return ()=>document.removeEventListener('visibilitychange',suspend)
  },[])
  useEffect(()=>{if(playing&&!items.some(x=>x.id===playing))stop()},[items,playing])

  function toggle(item) {
    if (playing === item.id) return stop()
    stop()
    setFailed('')
    setPlaying(item.id)
    setBuffering(true)
    // Each selection owns its player. A late rejection from the last play()
    // must never stop the next item or show a second error toast.
    if(!item.permissions?.play)return stop()
    const tracker=exposureTracker((action,timing)=>recordEvent(item,action,undefined,timing),true)
    const start = (useProxy) => {
      const audio = new Audio()
      audioRef.current = audio
      audio.preload = 'none'
      audio.onplaying = () => {
        if (audioRef.current !== audio) return
        setBuffering(false)
        tracker.sample(audio,!document.hidden)
      }
      audio.ontimeupdate = () => {
        tracker.sample(audio,!document.hidden&&audioRef.current===audio)
        if (audioRef.current === audio && progress.current && audio.duration > 0) {
          progress.current.style.width = Math.min(100, (100 * audio.currentTime) / audio.duration) + '%'
        }
      }
      audio.onended = () => {
        if (audioRef.current === audio) {
          tracker.sample(audio,!document.hidden,true)
          stop()
        }
      }
      const failure = () => {
        if (audioRef.current !== audio) return
        audioRef.current = null
        release(audio)
        if (!useProxy && item.proxyUrl?.startsWith('/api/sound-fx-audio?')) return start(true)
        setPlaying('')
        setBuffering(false)
        setFailed(item.id)
        notify?.('This sound is unavailable. Try the source link.', true)
      }
      audio.onerror = failure
      audio.src = useProxy ? item.proxyUrl : item.audioUrl
      audio.play().catch(failure)
    }
    start(!item.audioUrl)
  }

  async function download(item) {
    if(!item.permissions?.download||!item.downloadUrl)return
    setBusyId(item.id)
    try {
      const response = await fetch(item.downloadUrl)
      if (!response.ok) throw Error()
      const blob = await response.blob()
      if (!blob.size || !/^(audio\/|application\/ogg)/.test(blob.type)) throw Error()
      saveFile(blob, outputName(item.title, blob.type === 'audio/wav' ? 'wav' : 'mp3'))
      recordEvent(item,'download')
      notify?.('Sound FX downloaded.')
    } catch {
      notify?.('Download failed. Try the source link.', true)
    } finally {
      setBusyId('')
    }
  }
  function reload() {
    stop()
    refresh()
  }
  function filters(field, value) {
    if (field === 'clear') {
      setQuery('')
      setSearch('')
    }
    onFilter(field, value)
  }
  return (
    <section aria-label="Sound effects library">
      <div className="discover-toolbar">
        <div className="discover-search">
          <Search size={17} />
          <input
            type="search"
            dir="auto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search sounds and dialogue…"
            aria-label="Search sound effects"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearch('')
                setQuery('')
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
        <button
          className="filter-action"
          type="button"
          onClick={onOpenPrefs}
          title={formatPrefsBadge(prefs)}
          aria-label="Customize regions, languages and topics"
        >
          <SlidersHorizontal size={17} />
          <span>Preferences</span>
        </button>
        <button
          className="filter-action"
          type="button"
          onClick={reload}
          disabled={['refresh', 'loading'].includes(status)}
          aria-label="Refresh sound FX"
        >
          <RefreshCw size={16} className={status === 'refresh' ? 'spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>
      <div className="discover-tools" style={{ marginBottom: 12 }}>
        <FreesoundPicker />
        <WikimediaPicker defaultType="audio" />
      </div>
      <LibraryFilters
        language={language}
        mood={mood}
        onFilter={filters}
        category={category}
        onCategory={onCategory}
        topics={topics}
        counts={counts}
        moodCounts={moodCounts}
      />
      {offline && (
        <p className="feed-offline" role="status">
          Offline · Showing the last available results.{' '}
          <button onClick={reload} type="button">
            Retry
          </button>
        </p>
      )}
      {status === 'loading' ? (
        <div className="sfx-grid" aria-busy="true" aria-label="Loading sound effects">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="sfx-card skel" style={{ minHeight: 100 }} />
          ))}
        </div>
      ) : error ? (
        <div className="shared-empty" role="alert">
          <h2>Could not load sound FX</h2>
          <p>{error}</p>
          <button className="primary" onClick={reload}>
            Retry
          </button>
        </div>
      ) : !items.length && (end?.caughtUp||end?.paused)? null : !items.length ? (
        <div className="shared-empty">
          <h2>No matching sounds</h2>
          <p>Try another mood or search term.</p>
          <button className="secondary" onClick={() => filters('clear')}>
            Reset filters
          </button>
        </div>
      ) : (
        <>
          <ul className="sfx-grid">
            {items.map((item) => {
              const active = playing === item.id
              return (
                <li key={item.id} className={'sfx-card' + (active ? ' is-playing' : '')} data-sound-id={item.id}>
                  <button
                    type="button"
                    className="sfx-play-btn"
                    onClick={() => toggle(item)}
                    aria-label={(active ? 'Stop ' : 'Play ') + item.title}
                  >
                    {active && buffering ? (
                      <LoaderCircle className="spin" size={18} />
                    ) : active ? (
                      <Pause size={18} fill="currentColor" />
                    ) : (
                      <Play size={18} fill="currentColor" />
                    )}
                  </button>
                  <div className="sfx-body">
                    <strong className="sfx-title" title={item.title} dir="auto" lang={item.language}>
                      {item.title}
                      {item.aliases?.[0] && ' · ' + item.aliases[0]}
                    </strong>
                    <div className="sfx-meta">
                      {[
                        LANGUAGES[item.language]?.[1],
                        moodName(item.mood),
                        item.duration ? Number(Number(item.duration).toFixed(1)) + 's' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    <a className="media-credit" href={item.postUrl} target="_blank" rel="noreferrer">
                      {failed === item.id ? 'Try source' : item.source}
                      {item.license === 'CC0 Public Domain' ? ' · CC0' : ''}
                    </a>
                    <div className="sfx-progress" aria-hidden="true">
                      <span key={active ? 'on' : 'off'} ref={active ? progress : null} style={{ width: 0 }} />
                    </div>
                  </div>
                  <WhyCard item={item}/>
                  {item.sourceOnly ? (
                    <a
                      className="sfx-dl-btn"
                      href={item.postUrl}
                      target="_blank"
                      rel="noreferrer"
                      title="Download at source"
                      aria-label={'Open source for ' + item.title}
                    >
                      <ExternalLink size={16} />
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="sfx-dl-btn"
                      disabled={Boolean(busyId)}
                      onClick={() => download(item)}
                      aria-label={'Download ' + item.title}
                      title="Download sound"
                    >
                      {busyId === item.id ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          {hasMore && (
            <div ref={sentinel} className="feed-sentinel">
              <button type="button" className="secondary" onClick={loadMore} disabled={status === 'more'}>
                {status === 'retry' ? 'Retry' : status === 'more' ? 'Loading more…' : 'Load more sound FX'}
              </button>
            </div>
          )}
        </>
      )}
      <FeedEnd state={end} onClear={()=>filters('clear')}/>
    </section>
  )
}
