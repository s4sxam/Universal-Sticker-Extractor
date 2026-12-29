import { active, controls, uuid, visit } from './feedVisit.js'
import { present } from './feedItem.js'
import { knownFeature } from './feedFeatures.js'
import { combinedWeights, loadTasteProfile } from './tasteProfile.js'

export const serverMode=import.meta.env?.VITE_FEED_MODE==='server' && import.meta.env?.VITE_COMMUNITY_BACKEND!=='firebase'
const fail=status=>{throw Object.assign(Error(status===410?'This feed expired. Refresh for new picks.':'Feed service unavailable.'),{status})}
const surfaces={mixed:'for_you',image:'images',video:'clips',audio:'sounds'}
let boot
async function post(route,body,headers,signal){
  const payload=JSON.stringify({...body,version:3})
  const attempts=route==='feed'||route==='feed-events'?3:1
  for(let i=0;i<attempts;i++){
    signal?.throwIfAborted()
    try{
      const timeout=AbortSignal.timeout?.(10000)
      const response=await fetch('/api/'+route,{method:'POST',cache:'no-store',credentials:'same-origin',
        signal:timeout&&AbortSignal.any?AbortSignal.any(signal?[signal,timeout]:[timeout]):signal,
        headers,body:payload})
      if(!response.ok)fail(response.status)
      return await response.json()
    }catch(error){
      if(signal?.aborted||error.status<500||i+1===attempts)throw error
      await new Promise(resolve=>setTimeout(resolve,150*(2**i)+Math.random()*120))
    }
  }
}
export async function sendFeed(body,signal,route='feed',v=visit()){
  if(!serverMode)fail(503)
  const headers={'Content-Type':'application/json',Accept:'application/json'}
  if(v.viewer==='guest'){
    if(!boot||Date.now()-boot.at>6900000){
      boot={at:Date.now(),ready:post('feed',{action:'bootstrap'},headers).catch(e=>{boot=null;throw e})}
    }
    await boot.ready
  }else{
    const {supabase}=await import('./supabase.js')
    const {data:{session}}=await supabase.auth.getSession()
    if(!session?.access_token||session.user.id!==v.viewer)fail(401)
    headers.Authorization='Bearer '+session.access_token
  }
  if(!active(v))throw new DOMException('Visit changed','AbortError')
  try{
    const result=await post(route,body,headers,signal)
    if(!active(v))throw new DOMException('Visit changed','AbortError')
    return result
  }catch(error){
    if(error.status===401&&v.viewer==='guest')boot=null
    throw error
  }
}
function context(rank,v) {
  const state=controls()
  const weights=v.personalized&&rank.taste?Object.fromEntries(Object.entries(combinedWeights(loadTasteProfile()))
    .filter(([k])=>knownFeature(k)).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).slice(0,28)):{}
  return {weights,seenIds:rank.seenIds,recentIds:rank.recentIds,
    excludeIds:[...new Set([...(rank.omit||[]),...state.hidden])].slice(-300),
    blocked:state.blocked.slice(-100),muted:state.muted.slice(-40)}
}

// Preserve the exact request and its ID until a page is acknowledged, including retries.
export async function fetchV3(params,rank,cursor,limit,signal) {
  const v=visit()
  if(!rank.pendingBody||rank.pendingBody.cursor!==cursor){
    const shared={context:context(rank,v),cursor}
    rank.pendingBody=cursor?
      {...shared,action:'next',chainId:rank.chainId,requestId:uuid()}:
      {...shared,action:'start',requestId:rank.requestId,visitId:v.id,mode:rank.picks,limit,
        personalized:v.personalized,surface:surfaces[params.media]||params.surface,sort:params.sort,
        filters:{language:params.language,category:params.category,mood:params.mood,q:params.q,searchMode:params.mode},
        preferences:{regions:params.regions,languages:params.langs,topics:params.topics,
          includeInternational:params.includeInternational,intlRatio:params.intlRatio,onboardingComplete:params.onboardingComplete}}
  }
  const page=await sendFeed(rank.pendingBody,signal,'feed',v)
  if(page.version!==3||!page.chainId||!Array.isArray(page.items)||(cursor&&rank.chainId!==page.chainId))fail(503)
  rank.chainId=page.chainId
  if(!cursor)Object.assign(rank,{pageId:page.pageId,sync:page.sync,profileEpoch:page.profileEpoch})
  rank.pendingBody=null
  return {...page,items:page.items.map(row=>({...present(row),profileEpoch:page.profileEpoch,sync:page.sync,scopeId:v.id}))}
}
export async function galleryPage(tab,sort,q,previous,signal) {
  const rank=previous?.rank||{requestId:uuid(),picks:'new'}
  const data=await fetchV3({surface:tab==='following'?'following':'gallery',sort,q},rank,previous?.nextCursor||'',16,signal)
  return {rank,nextCursor:data.nextCursor,items:[...(previous?.items||[]),...data.items]}
}

// Bound events to this visit. Consent withdrawal or a scope change discards pending data.
const batches=new WeakMap()
export function queueEvent(receipt,event){
  const v=visit()
  if(!serverMode||!v.personalized||!active(v)||v.viewer==='guest'||!receipt?.sync||!receipt.chainId||
    (receipt.scopeId&&receipt.scopeId!==v.id))return
  let batch=batches.get(v)
  if(!batch){batch={rows:[],tail:Promise.resolve()};batches.set(v,batch)}
  batch.rows.push({...event,chainId:receipt.chainId,exposureId:receipt.exposureId,profileEpoch:receipt.profileEpoch,eventId:uuid()})
  if(batch.timer&&batch.rows.length<20)return
  clearTimeout(batch.timer)
  const flush=()=>{
    batch.timer=null
    const events=batch.rows.splice(0,20)
    batch.tail=batch.tail.then(()=>active(v)?sendFeed({events},undefined,'feed-events',v):null).catch(()=>{})
  }
  if(batch.rows.length>=20)flush()
  else batch.timer=setTimeout(flush,400)
}
