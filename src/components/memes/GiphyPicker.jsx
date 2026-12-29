import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Images, X } from 'lucide-react'
import { giphySearch } from '../../services/giphy'
import BrandLoader from '../community/BrandLoader'
import './klipy.css'

const giphyKey = import.meta.env.VITE_GIPHY_APP_KEY

export default function GiphyPicker() {
  const dialog = useRef(null)
  const controller = useRef(null)
  const [kind, setKind] = useState('gifs')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => () => controller.current?.abort(), [])

  function clear() {
    controller.current?.abort()
    setPage(null)
    setNotice('')
    setBusy(false)
  }

  async function browse(offset = 0) {
    clear()
    if (!giphyKey) {
      setNotice('Add VITE_GIPHY_APP_KEY in environment settings to enable GIPHY search.')
      return
    }
    const { signal } = (controller.current = new AbortController())
    setBusy(true)
    try {
      const result = await giphySearch({
        key: giphyKey,
        kind,
        query,
        offset,
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      })
      if (signal.aborted) return
      setPage(result)
      if (!result.rows.length) setNotice('No matches. Try another phrase.')
      if (dialog.current) dialog.current.scrollTop = 0
    } catch {
      if (!signal.aborted) setNotice('GIPHY is unavailable. Try again later.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  async function shareRow(row) {
    try {
      if (navigator.share) {
        await navigator.share({ url: row.postUrl, title: row.title })
        setNotice('Shared.')
      } else {
        await navigator.clipboard.writeText(row.postUrl)
        setNotice('Link copied.')
      }
    } catch (err) {
      if (err?.name !== 'AbortError') setNotice('Could not copy link.')
    }
  }

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()}>
        <Images size={16} /> Browse GIPHY
      </button>
      <dialog
        className="feed-dialog klipy-picker"
        aria-labelledby="giphy-picker-title"
        ref={dialog}
        onClose={() => { clear(); setQuery('') }}
      >
        <section>
          <header>
            <h3 id="giphy-picker-title">Powered by GIPHY</h3>
            <button type="button" aria-label="Close GIPHY" onClick={() => dialog.current?.close()}>
              <X size={18} />
            </button>
          </header>
          <p>Search sends your phrase directly to GIPHY. Results stay in GIPHY order.</p>
          <form onSubmit={(e) => { e.preventDefault(); browse(0) }}>
            <select aria-label="GIPHY collection" value={kind} onChange={(e) => { clear(); setKind(e.target.value) }}>
              <option value="gifs">GIFs</option>
              <option value="stickers">Stickers</option>
            </select>
            <input
              aria-label="Search GIPHY"
              maxLength={100}
              value={query}
              placeholder="Search GIPHY"
              onChange={(e) => { clear(); setQuery(e.target.value) }}
            />
            <button className="primary" disabled={busy}>{query.trim() ? 'Search' : 'Trending'}</button>
          </form>
          {busy ? <BrandLoader compact label="Loading GIPHY…" /> : <div role="status">{notice}</div>}
          {page && (
            <>
              <div className="klipy-results">
                {page.rows.map((row) => (
                  <article key={row.id}>
                    <img loading="lazy" referrerPolicy="no-referrer" src={row.url} alt={row.title} />
                    <footer>
                      <button type="button" onClick={() => shareRow(row)}>
                        {navigator.share ? 'Share' : 'Copy link'}
                      </button>
                      <a href={row.postUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink size={13} /> GIPHY
                      </a>
                    </footer>
                  </article>
                ))}
              </div>
              <footer>
                {page.offset > 0 && (
                  <button type="button" onClick={() => browse(Math.max(0, page.offset - 20))}>
                    Previous
                  </button>
                )}
                {page.more && (
                  <button type="button" className="secondary" onClick={() => browse(page.nextOffset)}>
                    Next page
                  </button>
                )}
              </footer>
            </>
          )}
        </section>
      </dialog>
    </>
  )
}
