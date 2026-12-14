import Dexie from 'dexie'
import { convertImage } from '../services/imageOps.js'

let store

function recent() {
  if (!store) {
    store = new Dexie('sticker-pack-history')
    store.version(1).stores({ packs: 'name,time' })
  }
  return store.packs
}

export function listRecent() {
  return recent().orderBy('time').reverse().toArray()
}

export async function rememberPack(pack) {
  const source = pack.stickers.find(s => s.type === 'image') || pack.stickers[0]
  let thumbnail = null
  try {
    const image = await convertImage(source.blob, { maxSize: 80 })
    thumbnail = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = reject
      reader.readAsDataURL(image)
    })
  } catch { /* Keep the name even when the media cannot decode. */ }
  if (localStorage.getItem('sticker-recents') !== '1') return
  const packs = recent()
  await store.transaction('rw', packs, async () => {
    await packs.put({ name: pack.name, thumbnail, time: Date.now() })
    const extra = await packs.orderBy('time').reverse().offset(6).primaryKeys()
    await packs.bulkDelete(extra)
  })
  window.dispatchEvent(new Event('sticker-recent-change'))
}

export function clearRecent() {
  return recent().clear()
}
