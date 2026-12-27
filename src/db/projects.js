import Dexie from 'dexie'
import { MAX_BYTES } from '../services/limits.js'
import { migrateDoc, uid } from '../studio/model.js'

let db
function database() {
  if (!db) {
    db = new Dexie('sticker-studio-v1')
    db.version(1).stores({ projects: 'id,updatedAt', assets: '[project+id],project' })
  }
  return db
}

export async function listProjects() {
  return database().projects.orderBy('updatedAt').reverse().toArray()
}

export async function loadProject(id) {
  const db = database()
  return db.transaction('r', db.projects, db.assets, async () => {
    const item = await db.projects.get(id)
    if (!item) throw new Error('This project was removed. Choose another project.')
    const assets = await db.assets.where('project').equals(id).toArray()
    return migrateDoc({ ...item.doc, assets: Object.fromEntries(assets.map(({ id, w, h, blob }) => [id, { w, h, blob }])) })
  })
}

function metadata(doc) {
  return { ...doc, assets: Object.fromEntries(Object.entries(doc.assets).map(([key, { w, h }]) => [key, { w, h }])) }
}

export async function saveProject(doc, thumbnail) {
  const db = database()
  return db.transaction('rw', db.projects, db.assets, async () => {
    const keys = await db.assets.where('project').equals(doc.id).primaryKeys()
    const previous = new Set(keys.map(key => key[1]))
    for (const [id, asset] of Object.entries(doc.assets)) {
      if (!previous.has(id)) await db.assets.put({ project: doc.id, id, ...asset })
    }
    await db.assets.bulkDelete(keys.filter(([, key]) => !Object.hasOwn(doc.assets, key)))
    await db.projects.put({ id: doc.id, name: doc.name, updatedAt: doc.updatedAt, doc: metadata(doc), thumbnail })
  })
}

export async function copyProject(item, name) {
  const doc = await loadProject(item.id)
  const copy = { ...doc, name, id: uid(), createdAt: Date.now(), updatedAt: Date.now() }
  await saveProject(copy, item.thumbnail)
}

export async function deleteProject(id) {
  const db = database()
  return db.transaction('rw', db.projects, db.assets, async () => {
    if (!id) {
      await db.assets.clear()
      await db.projects.clear()
    } else {
      await db.assets.where('project').equals(id).delete()
      await db.projects.delete(id)
    }
  })
}

export async function backup(doc) {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  zip.file('project.json', JSON.stringify(metadata(doc)))
  zip.file('README.txt', 'Sticker Studio backup. Open Studio, choose My stickers and then Restore backup.\n')
  for (const [id, asset] of Object.entries(doc.assets)) zip.file('assets/' + id + '.png', await asset.blob.arrayBuffer())
  return zip.generateAsync({ type: 'blob', streamFiles: true })
}

function readBounded(entry, budget) {
  if (!entry || entry.dir) throw new Error('This backup is missing a file. Choose another backup.')
  return new Promise((resolve, reject) => {
    const parts = []
    const stream = entry.internalStream('uint8array')
    stream.on('data', chunk => {
      budget.left -= chunk.length
      if (budget.left < 0) {
        stream.pause()
        reject(new Error('Backup too large. Choose another project.'))
      } else parts.push(chunk)
    })
    stream.on('error', reject)
    stream.on('end', () => resolve(new Blob(parts, { type: 'image/png' })))
    stream.resume()
  })
}

export async function restore(file) {
  if (!file?.name?.toLowerCase().endsWith('.zip') || file.size > MAX_BYTES) throw new Error('Choose a Studio backup ZIP under 256 MB.')
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const json = await readBounded(zip.file('project.json'), { left: 12 * 1024 ** 2 })
  const doc = migrateDoc(JSON.parse(await json.text()))
  const budget = { left: MAX_BYTES - json.size }
  let pixels = 0
  for (const [id, item] of Object.entries(doc.assets)) {
    const blob = await readBounded(zip.file('assets/' + id + '.png'), budget)
    const header = new DataView(await blob.slice(0, 24).arrayBuffer())
    pixels += item.w * item.h
    if (header.byteLength < 24 || header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
        header.getUint32(16) !== item.w || header.getUint32(20) !== item.h || pixels * 4 > MAX_BYTES) {
      throw new Error('Invalid or oversized backup image. Choose a smaller project.')
    }
    const check = await createImageBitmap(blob)
    check.close()
    doc.assets[id] = { w: item.w, h: item.h, blob }
  }
  // Imported asset IDs must never alias immutable local bytes on replacement.
  const keys = new Map(Object.keys(doc.assets).map(id => [id, uid()]))
  doc.assets = Object.fromEntries(Object.entries(doc.assets).map(([id, asset]) => [keys.get(id), asset]))
  doc.nodes = doc.nodes.map(n => ({ ...n, assetId: keys.get(n.assetId), maskAssetId: keys.get(n.maskAssetId) }))
  return doc
}
