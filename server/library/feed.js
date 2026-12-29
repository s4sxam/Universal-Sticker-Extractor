import { createHash } from 'node:crypto'
import { present, compactCard } from '../../src/services/feedItem.js'
import { LANGUAGES, MOODS, parseLocale } from '../../src/data/library.js'
import { searchMemes, normalizeQuery } from '../../src/services/memeSearch.js'
import { topicId, knownFeature } from '../../src/services/feedFeatures.js'
import { catalog } from './catalog.js'
import { eligible } from './policy.js'
import { rank } from '../feed/rank.js'

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('base64url')
export const catalogVersion = digest(catalog).slice(0,16)
const fail = (status,message) => {throw Object.assign(new Error(message),{status})}
const split = text => String(text||'').slice(0,400).split(',').filter(Boolean).slice(0,24)
function list(value,n){
  return Array.isArray(value) ? value.filter(v=>typeof v==='string'&&v.length<=80).slice(0,n):[]
}
function readWeights(text) {
  const result={}
  for(const pair of String(text||'').slice(0,1500).split(',').slice(0,28)){
    const [key,x]=pair.split(':')
    if(knownFeature(key)&&Number.isFinite(Number(x))) result[key]=Math.max(-10,Math.min(20,Number(x)))
  }
  return result
}
export function filters(type,b) {
  const input = String(b.language||b.lang||'').toLowerCase()
  const language = ['in','global'].includes(input)?input:parseLocale(input,LANGUAGES)
  const mood=parseLocale(b.mood,MOODS)
  if((input && !language && input!=='all') || (b.mood && b.mood!=='all' && !mood)) fail(400,'Unknown language or mood.')
  let category=String(b.category||'all').slice(0,40).toLowerCase(), kind=type
  if(type==='mixed' && ['images','videos'].includes(category)){kind=category.slice(0,-1);category='all'}
  if(type==='mixed' && ['image','video'].includes(b.media)) kind=b.media
  const prefs={regions:split(b.regions||'in,global'), languages:split(b.langs||'hi,en'),topics:split(b.topics).map(topicId).filter(Boolean),
    includeInternational:b.intl!=='0',intlRatio:Number.isFinite(+b.intlRatio)?Math.min(1,Math.max(0,+b.intlRatio)):.35,
    onboardingComplete:b.onboardingComplete===true}
  return {kind,category,language,mood,prefs,q:String(b.q||'').trim().normalize().slice(0,120),
    mode:['name','describe'].includes(b.mode)?b.mode:'auto',
    weights:readWeights(b.taste),seed:String(b.seed||'').slice(0,64),earlier:b.picks==='earlier',
    excludeIds:list(b.excludeIds || split(b.exclude),300),recentIds:list(b.recentIds,40),seenIds:list(b.seenIds,80),
    blocked:list(b.blocked,100), muted:list(b.muted,40)}
}

export function selectPool(rows, opts, sources) {
  const {kind,category,language,mood,prefs,q,mode}=opts
  const banned = new Set(opts.excludeIds)
  const unique = new Map(), categoryCounts=Object.create(null),moodCounts=Object.create(null)
  for(const item of rows) {
    if(!eligible(item,Date.now(),sources) || banned.has(item.canonicalId) || banned.has(item.id) ||
      opts.blocked?.includes(item.creatorId) || item.tags?.some(t=>opts.muted?.includes(topicId(t)))) continue
    if(kind==='mixed' ? item.mediaType==='audio'&&!opts.audio : kind!==item.mediaType) continue
    const india=item.region==='in'
    if(language) {
      if(language==='in'?!india:language==='global'?india:language!==item.language) continue
    } else if ((prefs.regions.length===1 && prefs.regions[0]==='global' && india) ||
      (!india && prefs.regions.includes('in') && (!prefs.includeInternational || prefs.intlRatio===0))) continue
    if(unique.has(item.canonicalId))continue
    unique.set(item.canonicalId,item)
  }
  let pool=[...unique.values()],detectedMode=mode==='auto'?'name':mode
  if(q) {
    const lang=parseLocale(q,LANGUAGES), emotion=parseLocale(q,MOODS)
    if(lang||emotion) pool=pool.filter(x=>lang?x.language===lang:x.mood===emotion)
    else {
      const found=searchMemes(pool,topicId(q)||q,{mode,regions:prefs.regions,languages:prefs.languages})
      const exact=x=>normalizeQuery(x.title)===normalizeQuery(q)?2:x.aliases?.some(a=>normalizeQuery(a)===normalizeQuery(q))?1:0
      pool=found.items.sort((a,b)=>exact(b)-exact(a))
      detectedMode=found.detectedMode
    }
  }
  const items=pool.filter(item=>{
    const topic=category==='all'||item.category===category||item.tags?.includes(category)
    const feeling=!mood||item.mood===mood
    if(topic && item.mood) moodCounts[item.mood]=(moodCounts[item.mood]||0)+1
    if(feeling && item.category) categoryCounts[item.category]=(categoryCounts[item.category]||0)+1
    return topic && feeling
  })
  return {items,categoryCounts,moodCounts,detectedMode}
}

export function buildPage(rows,opts,sources,legacy=false){
  const result=selectPool(rows,opts,sources)
  const recent = new Map([...opts.seenIds,...opts.recentIds].map((id,i)=>[id,i]))
  const old=x=>recent.has(x.canonicalId)
  const earlier=result.items.filter(old).sort((a,b)=>recent.get(a.canonicalId)-recent.get(b.canonicalId))
  if(opts.q)result.items=result.items.map(x=>({...x,reason:'search'}))
  else if(opts.earlier)result.items=earlier.map(x=>({...x,reason:'earlier'}))
  else {
    result.items=rank(result.items.filter(x=>!old(x)),opts)
    if(legacy) result.items.push(...earlier)
  }
  result.terminalReason=!opts.q&&!opts.earlier&&earlier.length?'earlier_available':result.items.length?'exhausted':'no_matches'
  return result
}
export function libraryHandler(type,rows=catalog,sources,version=catalogVersion){
  const cache=new Map()
  return async (req,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    if(!['POST','GET','HEAD'].includes(req.method)) return res.status(405).end()
    try {
      const b=req.body || req.query || Object.fromEntries(new URL(req.url||'/', 'http://localhost').searchParams)
      if(Buffer.byteLength(JSON.stringify(b))>65536) fail(413,'Request too large.')
      const legacy=b.feedVersion==null
      if(!legacy && (b.feedVersion!==2||req.method!=='POST')) fail(400,'Unsupported feed version.')
      const opts=filters(type,b)
      const limit=Math.max(1,Math.min(40,Math.trunc(+b.limit)||20))
      const scope=digest([opts,legacy,version,rows.filter(x=>eligible(x,Date.now(),sources)).map(x=>x.id)])
      let offset=0,at=Date.now()
      if(b.cursor && (!legacy || !b.refresh)){
        let c
        try{c=JSON.parse(Buffer.from(String(b.cursor).slice(0,500),'base64url'))}catch{}
        if(!Number.isSafeInteger(c?.offset)||c.offset<=0||!Number.isSafeInteger(c.at)||c.at<1||c.at>Date.now()+60000)fail(400,'Invalid feed cursor.')
        if(!legacy && (c.catalog!==version || scope!==c.scope || Date.now()-c.at>86400000))fail(410,'This feed has changed. Refresh for new picks.')
        offset=legacy && opts.excludeIds.includes(c.last)?0:c.offset
        at=c.at
      }
      const key=scope+at
      let result=cache.get(key)
      if(!result) {
        result=buildPage(rows,{...opts,at,seed:opts.seed||String(at)},sources,legacy)
        cache.set(key,result)
        if(cache.size>24)cache.delete(cache.keys().next().value)
      }
      const total=result.items.length
      if(!legacy && offset>total) fail(410,'Expired feed cursor.')
      const items=result.items.slice(offset,offset+limit).filter(x=>eligible(x,Date.now(),sources)).map(b.view==='cards'?compactCard:present)
      const next=offset+items.length
      const nextCursor=next<total && items.length?Buffer.from(JSON.stringify({catalog:version,scope,at,offset:next,last:items.at(-1)?.id})).toString('base64url'):null
      return res.json({...result,items,total,totalEstimate:total,version:2,catalogVersion:version,hasMore:!!nextCursor,nextCursor,
        terminalReason:nextCursor?null:result.terminalReason,unseenRemaining:Math.max(0,total-next),mixSummary:{}})
    } catch(e) {return res.status(e.status||500).json({error:e.status?e.message:'Feed unavailable.'})}
  }
}
