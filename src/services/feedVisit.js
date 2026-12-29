const DAY=86400000
const root='community:v4:'
const memory=new Map()
const entries=new Map()
let current, database
export const uuid=()=>globalThis.crypto?.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
export const canonical=x=>x.canonicalId||x.memeId||x.id
export function readSetting(key, fallback=null) {
  try { return JSON.parse(localStorage.getItem(key)) ?? memory.get(key) ?? fallback }
  catch { return memory.get(key) ?? fallback }
}
export function writeSetting(key,value) {
  if(value==null) memory.delete(key)
  else memory.set(key,value)
  try {
    if(value==null) localStorage.removeItem(key)
    else localStorage.setItem(key,JSON.stringify(value))
  } catch { /* Private windows use memory only. */ }
}
export function readSavedConsent() {
  const stored=readSetting('sticker-cookie-consent')
  if(typeof stored?.preferences==='boolean')return stored
  const choice=globalThis.document?.cookie?.match(/(?:^|;\s*)sticker_consent=([^;]+)/)?.[1]
  return choice?{essential:true,preferences:choice==='all'}:null
}
export const scopeKey=(name,viewer=current?.viewer||'guest')=>root+viewer+':'+name
export const personalization=viewer=>Boolean(readSavedConsent()?.preferences && readSetting(scopeKey('optin',viewer))===true)
export function beginVisit({viewer='guest', personalized=personalization(viewer), entry, restore=false, now=Date.now()}={}) {
  const epoch=readSetting(scopeKey('epoch',viewer),'0')
  const scope=JSON.stringify([viewer,epoch,personalized])
  const remembered=restore && entries.get(entry)
  current=remembered && remembered.scope===scope && now-remembered.started<1800000 ?
    remembered : {id:uuid(),viewer,scope,epoch,personalized,started:now,openings:new Map(),issued:new Map(),anchors:new Map(),views:new Map()}
  if(entry) linkEntry(entry)
  return current
}
export function linkEntry(entry) {
  entries.set(entry,current)
  if(entries.size>16)entries.delete(entries.keys().next().value)
}
export const visit=()=>current||beginVisit()
export const active=v=>v===current && v.epoch===readSetting(scopeKey('epoch',v.viewer),'0')
export function controls() {
  const state=readSetting(scopeKey('controls'),{})
  return {hidden:state.hidden||[],blocked:state.blocked||[],muted:state.muted||[]}
}
export function changeControl(group,id,remove=false){
  const state=controls(), set=new Set(state[group])
  if(remove)set.delete(id)
  else set.add(id)
  state[group]=[...set]
  writeSetting(scopeKey('controls'),state)
  globalThis.window?.dispatchEvent(new Event('feed-controls'))
}
export function allowedHere(item,state=controls()) {
  return !state.hidden.includes(canonical(item)) && !state.hidden.includes(item.id) &&
    !state.blocked.includes(item.creatorId||item.ownerId) && !item.tags?.some(x=>state.muted.includes(x)) &&
    (!item.expiresAt || Date.parse(item.expiresAt)>Date.now())
}

const openingKey=v=>scopeKey('openings',v.viewer)
export function previousOpening(key,v=visit(),now=Date.now()) {
  if(JSON.parse(key).q)return []
  const entry=v.openings.get(key) || (v.personalized && readSetting(openingKey(v),{})[key])
  return entry && now-entry.at<DAY ? entry.ids : []
}
export function rememberOpening(key,items,v=visit(),now=Date.now()) {
  if(!active(v)||!items.length||JSON.parse(key).q)return
  const entry={at:now,ids:items.slice(0,40).map(canonical)}
  v.openings.set(key,entry)
  if(!v.personalized)return
  const rows=readSetting(openingKey(v),{})
  rows[key]=entry
  writeSetting(openingKey(v),Object.fromEntries(Object.entries(rows).filter(([,x])=>now-x.at<DAY).sort((a,b)=>b[1].at-a[1].at).slice(0,32)))
}

function db(){
  if(!database) database=new Promise(resolve=>{
    if(!globalThis.indexedDB)return resolve(null)
    const req=indexedDB.open('community-history',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('views')
    req.onerror=req.onblocked=()=>resolve(null)
    req.onsuccess=()=>resolve(req.result)
  }).catch(()=>null)
  return database
}
// The read, seven-day trim and write run in one serialized transaction across tabs.
async function history(v,id,clear=false) {
  if(!clear && !v.personalized)return []
  const now=Date.now()
  if(id)v.views.set(id,now)
  const trim=rows=>[...new Map([...rows,...v.views])].filter(([,t])=>t>now-7*DAY).sort((a,b)=>a[1]-b[1]).slice(-2000)
  const store=await db()
  if(store)try{
    await new Promise((resolve,reject)=>{
      const tx=store.transaction('views','readwrite')
      const views=tx.objectStore('views')
      tx.oncomplete=resolve
      tx.onabort=tx.onerror=reject
      if(clear){views.delete(v.viewer);return}
      const req=views.get(v.viewer)
      req.onsuccess=()=>{
        if(!active(v))return
        const rows=trim(req.result||[])
        v.views=new Map(rows)
        views.put(rows,v.viewer)
      }
    })
  }catch{ /* Keep same-visit history when storage is blocked. */ }
  return trim([]).map(([key])=>key)
}
export const recentViews=v=>history(v)
export function viewed(id,v=visit()){
  if(v.personalized && active(v))void history(v,id)
}
export function resetLearning(viewer=visit().viewer, optIn) {
  if(optIn!==undefined)writeSetting(scopeKey('optin',viewer),Boolean(optIn))
  for(const key of ['profile','openings','queue']) writeSetting(scopeKey(key,viewer),null)
  if(viewer==='guest')writeSetting('sticker-taste-profile',null)
  writeSetting(scopeKey('epoch',viewer),uuid())
  entries.clear()
  void history({viewer,views:new Map()},null,true)
  globalThis.window?.dispatchEvent(new Event('feed-scope'))
}
export function forgetLearning(){
  const viewers=new Set([visit().viewer,'guest'])
  try {
    for(const k of Object.keys(localStorage)) if(k.startsWith(root)&&k.endsWith(':optin')) viewers.add(k.slice(root.length,-6))
  }catch{}
  for(const id of viewers)resetLearning(id,false)
}
