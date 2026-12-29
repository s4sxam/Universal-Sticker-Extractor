import {randomUUID} from 'node:crypto'
import {catalog as released} from '../library/catalog.js'
import {eligible} from '../library/policy.js'
import {digest,filters,selectPool,catalogVersion} from '../library/feed.js'
import {knownFeature} from '../../src/services/feedFeatures.js'
import {combinedWeights} from '../../src/services/tasteProfile.js'
import {rank} from './rank.js'
import {postgresStore} from './store.js'
import {acceptEvents} from './events.js'
import {communityRows} from './community.js'

const DAY=86400000
const surfaces={images:'image',clips:'video',sounds:'audio',for_you:'mixed',gallery:'image',following:'image'}
const invalid=(status=400,message='Invalid request.')=>{throw Object.assign(Error(message),{status})}
const token=x=>typeof x==='string' && /^[a-zA-Z0-9_-]{8,100}$/.test(x)
const strings=(v,n)=>v==null?[]:Array.isArray(v)&&v.length<=n&&v.every(x=>typeof x==='string'&&x.length<=100)?v:invalid()
function context(raw={}){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))invalid()
  const weights=raw.weights||{}
  if(typeof weights!=='object'||Array.isArray(weights)||Object.keys(weights).length>28||Object.entries(weights).some(([k,v])=>!knownFeature(k)||!Number.isFinite(v)||v< -10||v>20))invalid()
  return {weights,seenIds:strings(raw.seenIds,80),recentIds:strings(raw.recentIds,40),excludeIds:strings(raw.excludeIds,300),
    blocked:strings(raw.blocked,100),muted:strings(raw.muted,40)}
}
function options(b){
  const f=b.filters||{},p=b.preferences||{}
  if(!token(b.visitId)||!Object.hasOwn(surfaces,b.surface)||!['new','earlier'].includes(b.mode||'new')||
    !Number.isInteger(b.limit)||b.limit<1||b.limit>40||typeof (f.q??'')!=='string'||[...(f.q||'')].length>120||
    (p.intlRatio!=null && (!Number.isFinite(p.intlRatio)||p.intlRatio<0||p.intlRatio>1))||
    (b.sort&&!['newest','liked','downloaded','trending'].includes(b.sort))) invalid()
  return filters(surfaces[b.surface],{language:f.language,category:f.category,mood:f.mood,q:f.q,mode:f.searchMode,
    regions:strings(p.regions,12).join(','),langs:strings(p.languages,16).join(','),topics:strings(p.topics,24).join(','),
    intl:p.includeInternational===false?'0':'1',intlRatio:p.intlRatio,onboardingComplete:p.onboardingComplete,picks:b.mode})
}
export function prune(s,now) {
  s.chains=s.chains.filter(c=>now<c.expiry)
  for(const [k,r] of Object.entries(s.requests))if(!s.chains.some(c=>c.id===r.chain))delete s.requests[k]
  for(const [k,t] of Object.entries(s.events))if(t<now-DAY)delete s.events[k]
  for(const [k,v] of Object.entries(s.openings||{}))if(v.at<now-DAY)delete s.openings[k]
  for(const [k,t] of Object.entries(s.views||{}))if(t<now-7*DAY)delete s.views[k]
  if(s.profile?.updatedAt<now-90*DAY)delete s.profile
}
function action(s,b,account,eligibleAccount){
  if(!account)invalid(401)
  if(b.action==='status')return {sync:s.sync,available:eligibleAccount&&process.env.FEED_PROFILE_SYNC==='true',profileEpoch:s.epoch}
  if(['reset','disable_sync','enable_sync'].includes(b.action)){
    if(b.action==='enable_sync' && (process.env.FEED_PROFILE_SYNC!=='true'||!eligibleAccount||b.consent!==true))invalid(403)
    if(b.action!=='reset')s.sync=b.action==='enable_sync'
    s.chains=[];s.requests={};s.openings={};s.views={};s.events={};s.epoch++
    delete s.profile
  }else{
    const category={hide:'hidden',unhide:'hidden',block:'blocked',unblock:'blocked',mute:'muted',unmute:'muted'}
    if(!Object.hasOwn(category,b.action)||typeof b.target!=='string'||!b.target||b.target.length>100)invalid()
    const key=category[b.action], ids=new Set(s.controls[key])
    if(b.action.startsWith('un'))ids.delete(b.target)
    else ids.add(b.target)
    if(ids.size>2000)invalid(409)
    s.controls[key]=[...ids]
  }
  return {profileEpoch:s.epoch,sync:s.sync}
}

export function createFeed({store=postgresStore,rows=released,sources,clock=Date.now,community=communityRows}={}){
  return async (owner,b,route='feed',eligibleAccount=false)=>{
    if(!b || b.version!==3 || typeof b!=='object')invalid()
    const account=owner.startsWith('u:')
    if(!account&&b.surface==='following')invalid(401)
    if(Buffer.byteLength(JSON.stringify(b))>(route==='feed-events'?32768:65536))invalid(413)
    return store.transact(owner,async(s,db)=>{
      const now=clock()
      prune(s,now)
      const sync=account && eligibleAccount && s.sync && process.env.FEED_PROFILE_SYNC==='true'
      if(route==='feed-controls')return action(s,b,account,eligibleAccount)
      if(route==='feed-events'){
        if(!sync)invalid(403)
        if(!Array.isArray(b.events)||b.events.length>25)invalid()
        return acceptEvents(s,b.events,rows.filter(x=>eligible(x,now,sources)),now)
      }
      if(route==='feed-reports'){
        const issued=s.chains.some(c=>c.id===b.chainId && c.pages.some(p=>p.slots.some(x=>x.exposureId===b.exposureId&&x.id===b.id)))
        if(!issued||!['review','spam','rights','unsafe'].includes(b.reason))invalid(403)
        s.recentReports=(s.recentReports||[]).filter(t=>now-t<3600000)
        if(s.recentReports.length>=5)invalid(429)
        s.recentReports.push(now)
        if(!db)invalid(503)
        await db.query('insert into feed_private.reports(exposure,media_id,reason) values ($1,$2,$3) on conflict do nothing',[b.exposureId,b.id,b.reason])
        return {accepted:true}
      }
      if(route!=='feed')invalid(404)
      if(!token(b.requestId)||!['start','next'].includes(b.action))invalid()
      const start=b.action==='start'
      if(!start && (!token(b.chainId)||!token(b.cursor)))invalid()
      const key='r:'+b.requestId, prior=s.requests[key], signature=digest(b)
      if(prior && prior.signature!==signature)invalid(409,'Request ID reused.')
      const local=context(b.context)
      let initialCatalog
      let chain=s.chains.find(c=>c.id===(prior?.chain||b.chainId))
      if(start && !prior){
        const opts=options(b)
        if(b.personalized!=null&&typeof b.personalized!=='boolean')invalid()
        if(b.cursor||b.chainId)invalid()
        const gallery=['gallery','following'].includes(b.surface)
        initialCatalog=gallery ? await community(db,owner,b.surface==='following',b.sort,null) : rows
        const filterId=digest([b.surface,{...opts,earlier:false}])
        const recent=[...local.recentIds,...(sync&&b.personalized?s.openings?.[filterId]?.ids||[]:[])]
        const viewed=sync&&b.personalized?[...Object.keys(s.views||{}),...local.seenIds]:local.seenIds
        const result=selectPool(initialCatalog,opts,sources)
        const pinned=result.items
        // Search order is pinned once. Discard the search phrase before persisting the session.
        const search=!!opts.q
        opts.q=''
        chain={id:randomUUID(),filterId,opts,search,detectedMode:result.detectedMode,visit:b.visitId,surface:b.surface,sort:b.sort,limit:b.limit,gallery,
          at:now,expiry:now+7200000,seed:randomUUID(),epoch:s.epoch,version:catalogVersion,model:'rules-1',
          personalized:b.personalized===true,pinned:pinned.map(x=>x.id),recent:[...viewed,...recent],pages:[]}
        s.chains.push(chain)
        if(s.chains.length>12)s.chains.shift()
      }
      if(!chain||chain.epoch!==s.epoch||chain.version!==catalogVersion)invalid(410,'This stream has expired.')
      const input=start?'':b.cursor
      let page=chain.pages.find(p=>p.input===input)
      if(!page && input!==(chain.pages.at(-1)?.nextCursor??''))invalid(410,'Unknown feed cursor.')
      const catalog=initialCatalog??(chain.gallery?await community(db,owner,chain.surface==='following',chain.sort,null):rows)
      const map=new Map(catalog.map(x=>[x.id,x]))
      const opts={...chain.opts,at:chain.at,seed:chain.seed,weights:sync&&chain.personalized&&s.profile?combinedWeights(s.profile,now):local.weights,
        excludeIds:[...s.controls.hidden,...local.excludeIds],blocked:[...s.controls.blocked,...local.blocked],muted:[...s.controls.muted,...local.muted]}
      const live=selectPool(chain.pinned.map(id=>map.get(id)).filter(Boolean),opts,sources)
      const allowed=new Map(live.items.map(x=>[x.id,x]))
      if(!page){
        const issued=chain.pages.flatMap(p=>p.slots)
        const skip=new Set(issued.map(x=>x.canonicalId))
        const recent=new Set(chain.recent)
        const candidates=live.items.filter(x=>!skip.has(x.canonicalId))
        const ordered=chain.gallery||chain.search
        const pool=ordered?candidates:candidates.filter(x=>recent.has(x.canonicalId)===opts.earlier)
        if(!ordered && opts.earlier)pool.sort((a,b)=>chain.recent.indexOf(a.canonicalId)-chain.recent.indexOf(b.canonicalId))
        const selected=ordered||opts.earlier?pool.slice(0,chain.limit):rank(pool,opts,chain.limit,issued.map(x=>map.get(x.id)).filter(Boolean))
        const more=pool.length>selected.length
        const earlier=!opts.earlier&&!ordered&&candidates.some(x=>recent.has(x.canonicalId))
        page={id:randomUUID(),input,nextCursor:more?randomUUID():null,
          terminalReason:more?null:earlier?'earlier_available':issued.length||selected.length?'exhausted':'no_matches',
          slots:selected.map(x=>({id:x.id,canonicalId:x.canonicalId,exposureId:randomUUID(),at:now,
            reason:x.reason||(chain.search?'search':opts.earlier?'earlier':chain.surface==='following'?'following':'discovery')}))}
        chain.pages.push(page)
      }
      chain.expiry=Math.min(chain.at+DAY,now+7200000)
      s.requests[key]={signature,chain:chain.id}
      if(Object.keys(s.requests).length>512)delete s.requests[Object.keys(s.requests)[0]]
      const hydrated=chain.gallery?new Map((await community(db,owner,chain.surface==='following',chain.sort,page.slots.map(x=>x.id))).map(x=>[x.id,x])):allowed
      const items=page.slots.filter(x=>allowed.has(x.id)&&hydrated.has(x.id)).map(slot=>({...hydrated.get(slot.id),
        chainId:chain.id,exposureId:slot.exposureId,reason:slot.reason}))
      return {version:3,sync:sync&&chain.personalized,profileEpoch:s.epoch,chainId:chain.id,pageId:page.id,catalogVersion:chain.version,
        modelVersion:chain.model,items,hasMore:!!page.nextCursor,nextCursor:page.nextCursor,terminalReason:page.terminalReason,
        totalEstimate:chain.pinned.length,categoryCounts:live.categoryCounts,moodCounts:live.moodCounts,detectedMode:chain.detectedMode}
    })
  }
}

const run=createFeed()
async function identity(req,res){
  const auth=req.headers.authorization
  if(auth){
    if(!auth.startsWith('Bearer '))invalid(401)
    const {createClient}=await import('@supabase/supabase-js')
    const sb=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
    const {data,error}=await sb.auth.getUser(auth.slice(7))
    if(error||!data.user)invalid(401)
    return {owner:'u:'+data.user.id,eligibleAccount:data.user.app_metadata?.feed_personalization_eligible===true}
  }
  const cookie=req.headers.cookie?.match(/(?:^|;\s*)feed_visit=([a-f0-9-]{36})(?:;|$)/)?.[1]
  if(cookie)return {owner:'g:'+cookie}
  if(req.body?.action!=='bootstrap')invalid(401,'Session unavailable.')
  const id=randomUUID()
  res.setHeader('Set-Cookie','feed_visit='+id+'; Path=/api; HttpOnly; SameSite=Strict; Max-Age=7200'+(process.env.NODE_ENV==='production'?'; Secure':''))
  return {owner:'g:'+id}
}
export const endpoint=route=>async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  try{
    if(req.method!=='POST')invalid(405)
    if(!req.headers['content-type']?.startsWith('application/json'))invalid(400)
    const origin=req.headers.origin
    const expected=process.env.FEED_ORIGIN || (process.env.NODE_ENV==='production'?'https://':'http://')+req.headers.host
    if(!origin||origin!==expected)invalid(403)
    if(process.env.FEED_BACKEND!=='postgres')invalid(503,'Shared feeds are disabled.')
    const {owner,eligibleAccount}=await identity(req,res)
    if(route==='feed'&&req.body?.action==='bootstrap')return res.json({ready:true})
    return res.json(await run(owner,req.body,route,eligibleAccount))
  }catch(e){
    const status=[400,401,403,405,409,410,413,429,503].includes(e.status)?e.status:503
    if(status===429)res.setHeader('Retry-After','3600')
    return res.status(status).json({error:status===410?'Feed expired. Refresh for new picks.':'Request unavailable.'})
  }
}
