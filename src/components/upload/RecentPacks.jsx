import { useEffect, useState } from 'react'
import { FileArchive } from 'lucide-react'

export default function RecentPacks({ tool }) {
  const [available, setAvailable] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [items, setItems] = useState([])
  useEffect(() => {
    try {
      setEnabled(localStorage.getItem('sticker-recents') === '1')
      setAvailable(Boolean(window.indexedDB))
    } catch { /* Disabled storage */ }
  }, [])
  useEffect(() => {
    if (!enabled) return
    let active = true
    const load = async () => {
      try {
        const items = await (await import('../../db/recent')).listRecent()
        if (active) setItems(items)
      } catch { if (active) setAvailable(false) }
    }
    load()
    window.addEventListener('sticker-recent-change', load)
    return () => {
      active = false
      window.removeEventListener('sticker-recent-change', load)
    }
  }, [enabled])

  async function toggle(checked, clearing = false) {
    try {
      localStorage.setItem('sticker-recents', checked ? '1' : '0')
      setEnabled(checked)
      if (!checked || clearing) {
        await (await import('../../db/recent')).clearRecent()
        setItems([])
        tool.notify('Pack history cleared.')
      }
    } catch { tool.notify('Couldn’t change local history. Check your storage settings.', true) }
  }

  if (!available) return null
  return <section className="recent-packs narrow" aria-label="Recent packs">
    <label><input type="checkbox" checked={enabled} onChange={event => toggle(event.target.checked)} />
      Remember recent pack names and thumbnails on this device</label>
    {enabled && items.length > 0 && <>
      <div className="recent-items">{items.map(item => <button key={item.name} disabled={!!tool.loading} onClick={() => {
        tool.notify('Select the original ZIP to reopen it.')
        document.getElementById('choose-zip')?.click()
      }}>
        {item.thumbnail ? <img src={item.thumbnail} width="32" height="32" alt="" /> : <FileArchive size={22} />}
        <span dir="auto">{item.name}</span>
      </button>)}</div>
      <button className="text-link" onClick={() => toggle(true, true)}>Clear history</button>
    </>}
  </section>
}
