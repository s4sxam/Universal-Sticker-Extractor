import { serverMode, fetchV3, queueEvent } from './feedV3.js'
import { fetchPopularMemesApi, fetchVideoMemesApi, fetchSoundFxApi } from './feedRequest.js'
import { loadTasteProfile, serializeTasteWeights } from './tasteProfile.js'
import { visit, uuid, active, allowedHere, controls, canonical, recentViews, previousOpening, rememberOpening } from './feedVisit.js'
export { beginVisit } from './feedVisit.js'

const endpoints={mixed:fetchPopularMemesApi,image:fetchPopularMemesApi,video:fetchVideoMemesApi,audio:fetchSoundFxApi}
const snapshots=new Map(), pending=new Map(), starts=new Map()
const mediaId=item=>item.audioUrl||item.videoUrl||item.imageUrl||item.id
const maxAge=30*60000
// A cached response is scoped to the live document. Never persist media or searches.
try {
  for(const key of Object.keys(sessionStorage)) if(key.startsWith('sticker-feed-v2:'))sessionStorage.removeItem(key)
} catch {}
export function networkPlan(
  connection = globalThis.navigator?.connection,
  height = globalThis.innerHeight || 800,
) {
  const saver = Boolean(connection?.saveData)
  const slow =
    saver ||
    /^(slow-2g|2g|3g)$/.test(connection?.effectiveType) ||
    (connection?.rtt || 0) > 300 ||
    (connection?.downlink > 0 && connection.downlink < 1.8)
  return {
    initial: saver ? 8 : slow ? 12 : 20,
    margin: saver ? 120 : Math.round(Math.min(1800, Math.max(640, height * (slow ? 1.35 : 1)))),
    posters: saver ? 0 : slow ? 2 : 4,
  }
}

export function feedKey({
  media = 'mixed',
  language = '',
  mood = '',
  category = 'all',
  query = '',
  mode = 'auto',
  prefs,
}) {
  return JSON.stringify({
    media,
    language,
    mood,
    category,
    q: query.trim(),
    mode,
    safeMode: prefs.safeMode !== false, onboardingComplete: !!prefs.onboardingComplete, regions: prefs.regions,
    langs: prefs.languages,
    topics: prefs.topics,
    includeInternational: prefs.includeInternational,
    intlRatio: prefs.intlRatio,
  })
}

export const cacheKey=(key,v=visit())=>JSON.stringify([v.scope,v.id,key,JSON.parse(key).safeMode,'pocket-v1'])
export const isFresh=row=>Boolean(row && Date.now()-row.savedAt<90000)
function keep(row) {
  snapshots.delete(row.cacheId)
  snapshots.set(row.cacheId,row)
  if(snapshots.size>8)snapshots.delete(snapshots.keys().next().value)
}
export function readFeed(key) {
  const id=cacheKey(key), row=snapshots.get(id)
  if(!row || Date.now()-row.savedAt>maxAge|| !active(visit()))return null
  return row
}
export function clearFeedCache() {
  for(const job of pending.values())job.controller.abort()
  pending.clear()
  snapshots.clear()
  starts.clear()
}
export function commitOpening(page) {
  const v=visit()
  if(!page || page.cacheId!==cacheKey(page.key,v) || !active(v))return
  const issued=v.issued.get(page.key)||new Set()
  const state=controls()
  const visible=page.items.filter(i=>allowedHere(i,state))
  for(const row of visible) issued.add(canonical(row))
  v.issued.set(page.key,issued)
  if(page.rank.picks==='earlier'||page.rank.committed||!visible.length)return
  page.rank.committed=true
  const opening=visible.slice(0,page.openingSize)
  rememberOpening(page.key,opening,v)
  if(!JSON.parse(page.key).q)queueEvent(page.rank,{type:'page_shown',pageId:page.rank.pageId,ids:opening.map(canonical)})
}
export function mergePage(existing,items) {
  const ids=new Set(existing.map(canonical)),urls=new Set(existing.map(mediaId))
  return items.filter(x=>{
    const id=canonical(x),url=mediaId(x)
    if(ids.has(id)||urls.has(url))return false
    ids.add(id)
    urls.add(url)
    return true
  })
}
async function loadFirst(key,v,signal,previous,earlier){
  const stamp=cacheKey(key,v)+':'+(previous?.rank?.seed||'start')+':'+earlier
  let rank=starts.get(stamp)
  if(!rank){
    const history=await recentViews(v)
    signal.throwIfAborted()
    if(!active(v))throw new DOMException('Visit changed','AbortError')
    const state=controls()
    const last=previousOpening(key,v)
    const recent=earlier ? previous?.rank.recentIds||[] :
      previous?.items?.length ? previous.items.slice(0,40).map(canonical) : last
    const issued=[...(v.issued.get(key)||[])]
    rank={
      feedVersion:2, seed:uuid(), requestId:uuid(), picks:earlier?'earlier':'new',
      taste:v.personalized ? serializeTasteWeights(loadTasteProfile()):'',
      excludeIds:[...new Set([...state.hidden,...(earlier?issued:[])])].slice(-300),
      blocked:state.blocked.slice(-100),muted:state.muted.slice(-40),
      recentIds:recent, seenIds:history.slice(-80), history, omit:earlier?issued:[],
    }
    starts.set(stamp,rank)
    if(starts.size>12) starts.delete(starts.keys().next().value)
  }
  const page=await fetchPage(key,rank,signal,null,Boolean(previous))
  starts.delete(stamp)
  return page
}
async function fetchPage(key,rank,signal,previous,refresh=false){
  const params=JSON.parse(key), audio=params.media==='audio'
  const limit=(previous?20:networkPlan().initial)+(audio?4:0)
  const existing=previous?.items||[], v=visit()
  const suppress=new Set([...rank.omit,...(!params.q && rank.picks!=='earlier'?rank.history:[])])
  const cursors=new Set(previous?.cursors||[])
  let cursor=previous?.nextCursor||'', data, fresh
  for(let hop=0;hop<3;hop++) {
    signal.throwIfAborted()
    data=null
    if(serverMode&&!rank.fallback){
      try{data=await fetchV3(params,rank,cursor,limit,signal)}
      catch(error){
        if(cursor||v.viewer!=='guest'||![401,503].includes(error.status))throw error
        rank.fallback=true
        delete rank.pendingBody
      }
    }
    if(!data)data=await endpoints[params.media]({...params,...rank,refresh:refresh&&!cursor,limit,cursor,compact:true},signal)
    signal.throwIfAborted()
    if(!active(v))throw new DOMException('Visit changed','AbortError')
    if(data.nextCursor && (cursor===data.nextCursor||cursors.has(data.nextCursor)))throw new Error('Feed cursor did not advance.')
    if(data.nextCursor)cursors.add(data.nextCursor)
    const state=controls()
    fresh=mergePage(existing,data.items.filter(x=>allowedHere(x,state) && !suppress.has(canonical(x))))
    if(fresh.length || !data.nextCursor)break
    cursor=data.nextCursor
  }
  const items=existing.concat(fresh.map(x=>({...x,exposureId:x.exposureId||rank.seed+'-'+x.id,scopeId:v.id})))
  return {key,cacheId:cacheKey(key,v),rank,items,openingSize:previous?.openingSize||fresh.length,
    savedAt:previous?.savedAt||Date.now(),nextCursor:data.nextCursor,paused:!fresh.length&&!!data.nextCursor,
    terminalReason:data.terminalReason,detectedMode:data.detectedMode,counts:data.categoryCounts,
    moodCounts:data.moodCounts,total:data.totalEstimate,cursors:[...cursors]}
}
// A route preload and React (including StrictMode's remount) share one request.
// Abort after the last subscriber has gone, allowing a same-tick handoff.
export function firstPage(key, signal, refreshFrom = null, earlier=false) {
  if (signal?.aborted) return Promise.reject(signal.reason)
  const v=visit(), id=cacheKey(key,v)
  let job = pending.get(id)
  if (refreshFrom && job) {
    job.controller.abort()
    job = null
  }
  if (!job || job.controller.signal.aborted) {
    const controller = new AbortController()
    job = { controller, users: 0 }
    pending.set(id, job)
    job.promise = loadFirst(key,v,controller.signal,refreshFrom,earlier)
      .then((result) => {
        if (controller.signal.aborted || !active(v)) throw new DOMException('Visit changed','AbortError')
        keep(result)
        return result
      })
      .finally(() => {
        if (pending.get(id) === job) pending.delete(id)
      })
  }
  job.users++
  let done = false
  const release = () => {
    if (done) return
    done = true
    signal?.removeEventListener('abort', release)
    job.users--
    queueMicrotask(() => {
      if (!job.users && pending.get(id) === job) job.controller.abort()
    })
  }
  signal?.addEventListener('abort', release, { once: true })
  return job.promise.finally(release)
}


export async function nextPage(previous,signal=new AbortController().signal){
  if(!previous.nextCursor)return previous
  if(previous.cacheId!==cacheKey(previous.key))throw new DOMException('Visit changed','AbortError')
  const page=await fetchPage(previous.key,previous.rank,signal,previous)
  if(!signal.aborted && snapshots.get(page.cacheId)?.rank===previous.rank)keep(page)
  return page
}
