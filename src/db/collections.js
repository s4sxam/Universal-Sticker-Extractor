import { recordEvent } from '../services/feedEvents.js'
import { visit,canonical } from '../services/feedVisit.js'
import Dexie from 'dexie'

let dbInstance

function getDb() {
  if (!dbInstance) {
    dbInstance = new Dexie('sticker-meme-v3')
    dbInstance.version(1).stores({
      memeCollections: 'id,name,updatedAt',
      savedMemes: 'id,collectionId,region,language,dHash,savedAt',
      tasteWeights: 'key,updatedAt',
    })
  }
  return dbInstance
}

const DEFAULT_COLLECTION_ID = 'col_favorites'

export async function ensureDefaultCollection() {
  const db = getDb()
  const existing = await db.memeCollections.get(DEFAULT_COLLECTION_ID)
  if (!existing) {
    const now = Date.now()
    await db.memeCollections.put({
      id: DEFAULT_COLLECTION_ID,
      name: 'Saved Favorites',
      icon: 'star',
      createdAt: now,
      updatedAt: now,
    })
  }
}

export async function listCollections() {
  await ensureDefaultCollection()
  const db = getDb()
  const cols = await db.memeCollections.orderBy('updatedAt').reverse().toArray()
  const counts = {}
  const allSaved = await db.savedMemes.toArray()
  for (const item of allSaved) {
    counts[item.collectionId] = (counts[item.collectionId] || 0) + 1
  }
  return cols.map(c => ({ ...c, count: counts[c.id] || 0 }))
}

export async function createCollection(name) {
  const clean = String(name || '').trim().slice(0, 48)
  if (!clean) throw new Error('Enter a collection name.')
  const db = getDb()
  const now = Date.now()
  const id = 'col_' + crypto.randomUUID().slice(0, 12)
  const record = { id, name: clean, icon: 'folder', createdAt: now, updatedAt: now }
  await db.memeCollections.put(record)
  return { ...record, count: 0 }
}

export async function saveMemeToCollection(collectionId, meme, previewBlob = null) {
  await ensureDefaultCollection()
  const db = getDb()
  const now = Date.now()
  if(meme.permissions && !meme.permissions.saveReference)throw Error('Unavailable')
  const targetCol = collectionId || DEFAULT_COLLECTION_ID
  const record = {
    id: `${targetCol}::${meme.id}`,
    memeId: meme.id,canonicalId:canonical(meme),permissions:meme.permissions,downloadUrl:meme.downloadUrl,
    mediaType:meme.mediaType,creatorId:meme.creatorId,mood:meme.mood,viewer:visit().viewer,
    collectionId: targetCol,
    title: String(meme.title || 'Saved meme').slice(0, 100),
    sourceUrl: meme.proxyUrl || meme.imageUrl || '',
    videoUrl: meme.videoUrl || '',
    proxyVideoUrl: meme.proxyVideoUrl || '',
    embed: meme.embed || '',
    source: meme.source || '',
    sourceOnly: Boolean(meme.sourceOnly),
    postUrl: meme.postUrl || '',
    previewBlob: previewBlob || null,
    region: meme.region || 'global',
    language: meme.language || 'en',
    dHash: meme.dHash || '',
    tags: Array.isArray(meme.tags) ? meme.tags.slice(0, 10) : [],
    savedAt: now,
  }
  return db.transaction('rw',db.savedMemes,db.memeCollections,async()=>{
    const firstMembership=!(await db.savedMemes.filter(x=>canonical(x)===canonical(meme)).first())
    await db.savedMemes.put(record)
    await db.memeCollections.update(targetCol,{updatedAt:now})
    return {...record,firstMembership}
  })
}

// Read the keys alone so opening Clips never deserializes saved image blobs.
export async function listSavedMemeIds() {
  const keys = await getDb().savedMemes.toCollection().primaryKeys()
  return new Set(keys.map(key => key.slice(key.indexOf('::') + 2)))
}

export async function listSavedMemes(collectionId) {
  const db = getDb()
  const rows=collectionId ? await db.savedMemes.where('collectionId').equals(collectionId).reverse().sortBy('savedAt') :
    await db.savedMemes.orderBy('savedAt').reverse().toArray()
  return rows.map(x=>x.permissions || x.previewBlob ? x :
    {...x,sourceUrl:'',videoUrl:'',proxyVideoUrl:'',postUrl:'',title:x.title+' (source unavailable)'})
}

export async function removeSavedMeme(id) {
  const db = getDb()
  const removed=await db.transaction('rw',db.savedMemes,async()=>{
    const old=await db.savedMemes.get(id)
    await db.savedMemes.delete(id)
    if(old&&!(await db.savedMemes.filter(x=>canonical(x)===canonical(old)).first()))return old
  })
  if(removed?.viewer===visit().viewer)recordEvent(removed,'unsave')
}

export async function renameCollection(id, name) {
  const clean = String(name || '').trim().slice(0, 48)
  if (!clean) throw new Error('Enter a collection name.')
  const db = getDb()
  const now = Date.now()
  await db.memeCollections.update(id, { name: clean, updatedAt: now })
  return db.memeCollections.get(id)
}

export async function deleteCollection(id) {
  if (!id || id === DEFAULT_COLLECTION_ID) {
    throw new Error('The default Saved Favorites board cannot be deleted.')
  }
  const db = getDb()
  const removed=await db.transaction('rw', db.memeCollections, db.savedMemes, async () => {
    const old=await db.savedMemes.where('collectionId').equals(id).toArray()
    await db.savedMemes.where('collectionId').equals(id).delete()
    await db.memeCollections.delete(id)
    const kept=new Set((await db.savedMemes.toArray()).map(canonical))
    return old.filter(x=>!kept.has(canonical(x)))
  })
  for(const item of removed)if(item.viewer===visit().viewer)recordEvent(item,'unsave')
}

