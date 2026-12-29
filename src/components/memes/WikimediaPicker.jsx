import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Globe, Pause, Play, X } from 'lucide-react'
import BrandLoader from '../community/BrandLoader'
import './klipy.css'

export default function WikimediaPicker({ defaultType = 'image' }) {
  const dialog = useRef(null)
  const controller = useRef(null)
  const audioRef = useRef(null)
  const [type, setType] = useState(defaultType)
  const [query, setQuery] = useState('')
  const [items, setItems] = useState([])
  const [nextOffset, setNextOffset] = useState(null)
  const [playingId, setPlayingId] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.removeAttribute('src')
      audioRef.current.load()
      audioRef.current = null
    }
    setPlayingId('')
  }

  useEffect(() => () => {
    controller.current?.abort()
    stopAudio()
  }, [])

  async function search(offset = 0) {
    controller.current?.abort()
    stopAudio()
    const { signal } = (controller.current = new AbortController())
    setBusy(true)
    setNotice('')
    try {
      const url = new URL('/api/providers/wikimedia', window.location.origin)
      url.searchParams.set('type', type)
      if (query.trim()) url.searchParams.set('q', query.trim())
      url.searchParams.set('offset', String(offset))
      const resp = await fetch(url, { cache: 'no-store', signal })
      const data = await resp.json().catch(() => ({}))
      if (signal.aborted) return
      if (!resp.ok) {
        setItems([])
        setHasMoreSafe()
        setNotice(data?.error || 'Wikimedia Commons is unavailable.')
        return
      }
      setItems((prev) => (offset > 0 ? [...prev, ...(data.items || [])] : (data.items || [])))
      setNextOffset(data.nextOffset ?? null)
      if (offset === 0 && !data.items?.length) setNotice('No reusable CC0/CC-BY files found. Try a broader term.')
    } catch {
      if (!signal.aborted) setNotice('Wikimedia Commons is unavailable.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }

    function setHasMoreSafe() {
      setNextOffset(null)
    }
  }

  function togglePlay(item) {
    if (playingId === item.id) {
      stopAudio()
      return
    }
    stopAudio()
    const audio = new Audio(item.audioUrl)
    audioRef.current = audio
    setPlayingId(item.id)
    audio.onended = () => setPlayingId('')
    audio.onerror = () => {
      setPlayingId('')
      setNotice('Could not play that audio preview.')
    }
    audio.play().catch(() => {
      setPlayingId('')
      setNotice('Tap again to play audio.')
    })
  }

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()}>
        <Globe size={16} /> Wikimedia
      </button>
      <dialog
        className="feed-dialog klipy-picker"
        aria-labelledby="wm-picker-title"
        ref={dialog}
        onClose={() => {
          controller.current?.abort()
          stopAudio()
          setItems([])
          setNextOffset(null)
          setNotice('')
          setQuery('')
        }}
      >
        <section>
          <header>
            <h3 id="wm-picker-title">Wikimedia Commons</h3>
            <button type="button" aria-label="Close Wikimedia Commons" onClick={() => dialog.current?.close()}>
              <X size={18} />
            </button>
          </header>
          <p>Reusable CC0, Public Domain, and CC-BY images, short clips, and sound effects with attribution.</p>
          <form onSubmit={(e) => { e.preventDefault(); search(0) }}>
            <select aria-label="Media type" value={type} onChange={(e) => { setType(e.target.value); setItems([]); setNextOffset(null); stopAudio() }}>
              <option value="image">Images</option>
              <option value="video">Clips</option>
              <option value="audio">Sound FX</option>
            </select>
            <input
              aria-label="Search Wikimedia Commons"
              maxLength={100}
              value={query}
              placeholder="cartoon, cat, applause, bell…"
              onChange={(e) => setQuery(e.target.value)}
            />
            <button className="primary" disabled={busy}>Search</button>
          </form>
          {busy && !items.length ? <BrandLoader compact label="Searching Wikimedia…" /> : <div role="status">{busy ? 'Searching…' : notice}</div>}
          {items.length > 0 && (
            <div className="klipy-results">
              {items.map((item) => (
                <article key={item.id}>
                  {item.mediaType === 'image' && (
                    <img loading="lazy" referrerPolicy="no-referrer" src={item.imageUrl} alt={item.title} />
                  )}
                  {item.mediaType === 'video' && (
                    <video
                      playsInline
                      controls
                      controlsList="nodownload"
                      preload="none"
                      poster={item.imageUrl || undefined}
                      src={item.videoUrl}
                      aria-label={item.title}
                    />
                  )}
                  <strong dir="auto">{item.title}</strong>
                  <small>{item.author} · {item.license}</small>
                  <footer>
                    {item.mediaType === 'audio' && (
                      <button type="button" onClick={() => togglePlay(item)}>
                        {playingId === item.id ? <><Pause size={13} /> Stop</> : <><Play size={13} /> Play</>}
                      </button>
                    )}
                    <a href={item.postUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink size={13} /> Commons
                    </a>
                  </footer>
                </article>
              ))}
            </div>
          )}
          {nextOffset !== null && (
            <footer>
              <button type="button" className="secondary" disabled={busy} onClick={() => search(nextOffset)}>
                Load more
              </button>
            </footer>
          )}
        </section>
      </dialog>
    </>
  )
}
