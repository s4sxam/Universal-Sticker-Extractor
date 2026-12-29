import assert from 'node:assert/strict'
import test from 'node:test'
import {ingest} from '../server/feed/jobs.js'
import {publish,reviewedCatalog} from '../server/library/catalog.js'
import {eligible,permitted} from '../server/library/policy.js'
import {klipySearch,klipyAction} from '../src/services/klipy.js'
import {providerFlags} from '../server/feed/providers.js'
const env={LIBRARY_NETWORK:'on',FEED_APPROVED_PROVIDERS:'imgflip,memegen,freesound,klipy',FREESOUND_API_KEY:'fixture-token'}
const effect={id:42123,name:'Button tap',username:'tester',license:'https://creativecommons.org/publicdomain/zero/1.0/',
  duration:1.4,url:'https://freesound.org/people/tester/sounds/42123/',
  previews:{'preview-hq-mp3':'https://cdn.freesound.org/previews/42/42123_123-hq.mp3'}}
function configure(t){
  for(const [key,value] of Object.entries({...env,FEED_DISABLED_PROVIDERS:''})){
    const previous=process.env[key]
    t.after(()=>{if(previous===undefined)delete process.env[key];else process.env[key]=previous})
    process.env[key]=value
  }
}
test('metadata import is opt-in, token stays in server headers and pages are idempotent',async()=>{
  let requests=0
  async function request(url,options){
    requests++
    assert.equal(url.origin,'https://freesound.org')
    assert.equal(url.pathname,'/apiv2/search/')
    assert(!url.href.includes('fixture-token'))
    assert.equal(options.headers.Authorization,'Token fixture-token')
    assert.equal(options.redirect,'error')
    return Response.json({results:[effect,effect],next:'untrusted-link'})
  }
  assert.equal((await ingest('freesound',{}, {},request)).status,'disabled')
  assert.equal((await ingest('freesound',{}, {...env,FREESOUND_API_KEY:''},request)).status,'missing_key')
  assert.equal((await ingest('freesound',{}, {...env,FEED_DISABLED_PROVIDERS:'freesound'},request)).status,'disabled')
  assert.equal(requests,0)
  const {state}=await ingest('freesound',{},env,request,1000)
  assert.equal(state.candidates.length,1)
  assert.equal(state.page,2)
  assert.equal(state.candidates[0].review.status,'pending')
  assert(!JSON.stringify(state).includes('fixture-token'))
  assert.equal((await ingest('freesound',state,env,request,1500)).status,'deferred')
  const again=await ingest('freesound',state,env,request,state.retryAt)
  assert.equal(again.state.candidates[0].firstSeenAt,1000)
  assert.equal(again.state.candidates[0].lastSeenAt,state.retryAt)
  assert.equal(requests,2)
})
test('429, invalid previews, empty responses and timeouts retain the last checkpoint',async()=>{
  const old={page:4,candidates:[{nativeId:'x'}]}
  const fail=await ingest('freesound',old,env,async()=>new Response('',{status:429,headers:{'Retry-After':'3600'}}),2000)
  assert(fail.state.retryAt>=3602000)
  for(const request of [async()=>Response.json({results:[]}),async()=>Response.json({results:[{...effect,license:'unknown'}]}),
    async()=>Response.json({results:[{...effect,previews:{'preview-hq-mp3':'https://bad.example/clip.mp3'}}]}),
    async()=>{throw Error('timeout')},async()=>new Response('bad JSON')]){
    const {status,state}=await ingest('freesound',old,env,request)
    assert.equal(status,'retry')
    assert.deepEqual(state.candidates,old.candidates)
    assert.equal(state.page,4)
  }
})
test('publication checks evidence, expiry, source, restrictions, removals and the kill switch',async t=>{
  configure(t)
  const {state}=await ingest('freesound',{},env,async()=>Response.json({results:[effect]}))
  const pending=state.candidates[0]
  assert.equal(publish(pending),null)
  const record={...pending,review:{status:'approved',reviewer:'fixture',proofRef:'test-only',safe:true,rank:true,index:true,
    preview:true,play:true,shareLink:true,reviewedAt:new Date(Date.now()-500).toISOString()},expiresAt:new Date(Date.now()+90000).toISOString()}
  const active=publish(record)
  assert(eligible(active))
  assert(!permitted(active,'download'))
  assert(!permitted(active,'remix'))
  assert(!JSON.stringify(active).includes('test-only'))
  assert.equal(publish({...record,expiresAt:'2000-01-01'}),null)
  assert.equal(publish({...record,preview:'https://cdn.freesound.org.evil.test/x.mp3'}),null)
  assert.equal(reviewedCatalog([record,record]).length,1)
  assert.equal(reviewedCatalog([record,{...record,removed:true}]).length,0)
  process.env.FEED_DISABLED_PROVIDERS='freesound'
  assert.equal(eligible(active),false)
  assert.equal(publish(record),null)
})
test('template APIs keep separate native IDs, metadata waits for review',async()=>{
  const a=await ingest('imgflip',{},env,async()=>Response.json({data:{memes:[{id:42,name:'Reaction',url:'https://i.imgflip.com/1.jpg'}]}}))
  const b=await ingest('memegen',{},env,async()=>Response.json([{id:'42',name:'Test',blank:'https://api.memegen.link/images/42/_.png'}]))
  for(const job of [a,b]){
    assert.equal(job.status,'ok')
    assert.equal(job.state.candidates[0].review.status,'pending')
    assert.equal(publish(job.state.candidates[0]),null)
  }
  assert.notEqual(a.state.candidates[0].provider,b.state.candidates[0].provider)
})
test('KLIPY preserves order and delivery parameters and refuses unsupported pages',async t=>{
  configure(t)
  const input={key:'test-only',kind:'static-memes',query:'hello',customer:'anonymous-123'}
  const rows=['b','a'].map(slug=>({slug,title:slug,file:{hd:{png:{url:'https://static.klipy.com/'+slug+'.png?delivery=1'}}}}))
  const result=await klipySearch(input,async(url,opts)=>{
    assert.equal(url.origin,'https://api.klipy.com')
    assert(url.pathname.endsWith('static-memes/search'))
    assert.equal(url.searchParams.get('content_filter'),'high')
    assert.equal(opts.credentials,'omit')
    assert.equal(opts.cache,'no-store')
    return Response.json({result:true,data:{data:rows,has_next:true}})
  })
  assert.deepEqual(result.rows.map(x=>x.slug),['b','a'])
  assert.equal(result.rows[0].url,rows[0].file.hd.png.url)
  await assert.rejects(klipySearch(input,async()=>Response.json({result:true,data:{data:[...rows,{ad:true}]}})))
  const clips=await klipySearch({...input,kind:'clips',query:''},async url=>{
    assert(url.pathname.endsWith('/clips/trending'))
    return Response.json({result:true,data:{data:[{slug:'clip',file:{md:{mp4:{url:'https://static.klipy.com/test.mp4'}}}}]}})
  })
  assert.equal(clips.rows[0].video,true)
  for(const action of ['share','report']){
    await klipyAction({...input,action,slug:'a'},async(url,opts)=>{
      assert(url.endsWith('/static-memes/'+action+'/a'))
      assert.equal(JSON.parse(opts.body).customer_id,input.customer)
      return Response.json({result:true})
    })
  }
  const flags=()=>providerFlags({method:'GET'},{setHeader(){},json:x=>x})
  assert.deepEqual(flags(),{klipy:true})
  process.env.FEED_DISABLED_PROVIDERS='klipy'
  assert.deepEqual(flags(),{klipy:false})
})
