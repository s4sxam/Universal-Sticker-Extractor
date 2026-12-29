import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Pause, Play, Volume2, X } from 'lucide-react'
import BrandLoader from '../community/BrandLoader'
import './klipy.css'

export default function FreesoundPicker() {
  const dialog = useRef(null)
  const controller = useRef(null)
  const audioRef = useRef(null)
  const [query, setQuery] = useState('')
  const [items, setItems] = useState([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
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

  async function search(nextPage = 1) {
    controller.current?.abort()
    stopAudio()
    const { signal } = (controller.current = new AbortController())
    setBusy(true)
    setNotice('')
    try {
      const url = new URL('/api/providers/freesound', window.location.origin)
      url.searchParams.set('q', query.trim() || 'crowd gasp')
      url.searchParams.set('page', String(nextPage))
      const resp = await fetch(url, { cache: 'no-store', signal })
      const data = await resp.json().catch(() => ({}))
      if (signal.aborted) return
      if (!resp.ok) {
        setItems([])
        setHasMore(false)
        setNotice(data?.error || 'Freesound is unavailable.')
        return
      }
      setItems((prev) => (nextPage > 1 ? [...prev, ...(data.items || [])] : (data.items || [])))
      setPage(nextPage)
      setHasMore(Boolean(data.hasMore))
      if (nextPage === 1 && !data.items?.length) setNotice('No CC0 sound effects found.')
    } catch {
      if (!signal.aborted) setNotice('Freesound is unavailable.')
    } finally {
      if (!signal.aborted) setBusy(false)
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
      setNotice('Could not play that preview.')
    }
    audio.play().catch(() => {
      setPlayingId('')
      setNotice('Tap again to play audio.')
    })
  }

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()}>
        <Volume2 size={16} /> Freesound
      </button>
      <dialog
        className="feed-dialog klipy-picker"
        aria-labelledby="fs-picker-title"
        ref={dialog}
        onClose={() => {
          controller.current?.abort()
          stopAudio()
          setItems([])
          setNotice('')
          setQuery('')
        }}
      >
        <section>
          <header>
            <h3 id="fs-picker-title">Freesound (CC0)</h3>
            <button type="button" aria-label="Close Freesound" onClick={() => dialog.current?.close()}>
              <X size={18} />
            </button>
          </header>
          <p>Short CC0 sound effects via Freesound API v2. Tap to preview.</p>
          <form onSubmit={(e) => { e.preventDefault(); search(1) }}>
            <input
              aria-label="Search Freesound effects"
              maxLength={100}
              value={query}
              placeholder="crowd gasp, boing, buzzer…"
              onChange={(e) => setQuery(e.target.value)}
            />
            <button className="primary" disabled={busy}>Search</button>
          </form>
          {busy && !items.length ? <BrandLoader compact label="Searching Freesound…" /> : <div role="status">{busy ? 'Searching…' : notice}</div>}
          {items.length > 0 && (
            <div className="klipy-results">
              {items.map((item) => (
                <article key={item.id}>
                  <strong dir="auto">{item.title}</strong>
                  <small>{item.author} · {item.duration}s · CC0</small>
                  <footer>
                    <button type="button" onClick={() => togglePlay(item)}>
                      {playingId === item.id ? <><Pause size={13} /> Stop</> : <><Play size={13} /> Play</>}
                    </button>
                    <a href={item.postUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink size={13} /> Source
                    </a>
                  </footer>
                </article>
              ))}
            </div>
          )}
          {hasMore && (
            <footer>
              <button type="button" className="secondary" disabled={busy} onClick={() => search(page + 1)}>
                Load more
              </button>
            </footer>
          )}
        </section>
      </dialog>
    </>
  )
}
