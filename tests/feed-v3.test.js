import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fixture } from './fixtures/feed.js'
import { memoryStore } from '../server/feed/store.js'
import { createFeed,endpoint } from '../server/feed/handler.js'
import { communityOrder } from '../server/feed/community.js'
import { maintenance } from '../server/feed/maintenance.js'

function setup(count=75){
  const rows=fixture(count),store=memoryStore()
  let now=Date.now()
  const options={store,rows,sources:{fixture:{mode:'rankable',reviewed:true}},clock:()=>now}
  return {rows,store,a:createFeed(options),b:createFeed(options),advance:ms=>{now+=ms}}
}
const owner='u:'+randomUUID()
const begin=(overrides={})=>({version:3,visitId:randomUUID(),requestId:randomUUID(),action:'start',limit:20,
  surface:'clips',filters:{language:'bn'},personalized:true,...overrides})
const next=page=>({version:3,action:'next',chainId:page.chainId,cursor:page.nextCursor,requestId:randomUUID()})
const ids=page=>page.items.map(x=>x.canonicalId)
const controls=(worker,action,data={})=>worker(owner,{version:3,action,...data},'feed-controls',true)

test('concurrent starts and next cursors are idempotent across workers',async()=>{
  const {a,b}=setup()
  const body=begin()
  const [first,again]=await Promise.all([a(owner,body),b(owner,body)])
  assert.deepEqual(again,first)
  assert.equal(first.items.length,20)
  const [second,replay]=await Promise.all([b(owner,next(first)),a(owner,next(first))])
  assert.deepEqual(replay,second)
  assert.equal(new Set([...ids(first),...ids(second)]).size,40)
  const third=await a(owner,next(second))
  const end=await b(owner,next(third))
  assert.equal(end.nextCursor,null)
  assert.equal(end.terminalReason,'exhausted')
  assert.equal(new Set([first,second,third,end].flatMap(ids)).size,75)
  await assert.rejects(a(owner,{...body,limit:2}),{status:409})
  await assert.rejects(b(owner,{...next(first),cursor:randomUUID()}),{status:410})
  await assert.rejects(a('u:'+randomUUID(),next(first)),{status:410})
})
test('pagination pins the inventory, rechecks revocation and applies immediate hides on replay',async()=>{
  const {a,b,rows,advance}=setup(24)
  const request=begin(),first=await a(owner,request)
  const added={...rows[0],id:'new',canonicalId:'added'}
  rows.unshift(added)
  rows.find(x=>x.id===first.items[0].id).revokedAt=new Date().toISOString()
  await controls(a,'hide',{target:ids(first)[1]})
  const again=await b(owner,request)
  assert.deepEqual(ids(again),ids(first).slice(2))
  const rest=await b(owner,next(first))
  assert.equal(rest.items.length,4)
  assert(!ids(rest).includes('added'))
  const fresh=await b(owner,begin({context:{recentIds:ids(first)}}))
  assert(ids(fresh).includes('added'))
  assert(!ids(fresh).some(x=>ids(first).includes(x)))
  assert.equal(fresh.terminalReason,'earlier_available')
  advance(7200001)
  await assert.rejects(a(owner,next(first)),{status:410})
})
test('filters and identity are validated, malformed inputs fail without writing reader state',async()=>{
  const {a}=setup()
  for(const update of [{surface:'unknown'},{limit:0},{limit:44},{filters:{language:'invalid'}},{context:{weights:{secret:1}}},{context:{weights:{'topic.exam':999}}}]){
    await assert.rejects(a(owner,begin(update)),{status:400})
  }
  await assert.rejects(a('g:anon',begin({surface:'following'})),{status:401})
  await assert.rejects(a(owner,{version:3,id:'other',reason:'review'},'feed-reports'),{status:403})
  const empty=await a(owner,begin({filters:{language:'en'}}))
  assert.deepEqual(empty.items,[])
  assert.equal(empty.terminalReason,'no_matches')
})
test('sync requires trusted eligibility, consent, a valid exposure and an active profile generation',async t=>{
  const old=process.env.FEED_PROFILE_SYNC
  t.after(()=>{if(old==null)delete process.env.FEED_PROFILE_SYNC;else process.env.FEED_PROFILE_SYNC=old})
  process.env.FEED_PROFILE_SYNC='true'
  const {a,b,advance}=setup()
  await assert.rejects(a(owner,{version:3,action:'enable_sync',eligible:true,consent:true},'feed-controls'),{status:403})
  await assert.rejects(controls(a,'enable_sync'),{status:403})
  await controls(a,'enable_sync',{consent:true})
  const page=await a(owner,begin(),'feed',true)
  assert(page.sync)
  const item=page.items[0]
  const event=(type,fields={})=>({eventId:randomUUID(),type,chainId:page.chainId,profileEpoch:page.profileEpoch,exposureId:item.exposureId,...fields})
  const send=events=>b(owner,{version:3,events},'feed-events',true)
  const impression=event('impression',{visibleMs:1000})
  const shown=event('page_shown',{pageId:page.pageId,ids:ids(page)})
  advance(1100)
  const invalid=event('complete',{visibleMs:8000,uniquePlayedMs:8000})
  const result=await send([shown,impression,impression,invalid,event('like',{exposureId:randomUUID()})])
  assert.deepEqual(result.accepted,[shown.eventId,impression.eventId])
  assert.deepEqual(result.duplicate,[impression.eventId])
  assert.equal(result.rejected.length,2)
  advance(7000)
  assert.equal((await send([event('complete',{visibleMs:8000,uniquePlayedMs:7900})])).accepted.length,1)
  const second=await a(owner,begin(),'feed',true)
  assert(!ids(second).some(x=>ids(page).includes(x)))
  const off=await a(owner,begin({personalized:false}),'feed',true)
  assert(!off.sync)
  await controls(a,'reset')
  assert.equal((await send([impression])).rejected.length,1)
  await assert.rejects(a(owner,next(page)),{status:410})
  await controls(a,'disable_sync')
  await assert.rejects(send([impression]),{status:403})
})
test('following joins before limit and sorts by date, independent of popularity',async()=>{
  const posts=fixture(90).map((x,i)=>({...x,mediaType:'image',imageUrl:'/preview',ownerId:'owner'+i,likesCount:i,
    createdAt:new Date(1700000000000-i*1000).toISOString()}))
  posts[75].state='pending'
  posts[80].visibility='unlisted'
  const following=new Set([68,70,75,80,89].map(i=>'owner'+i))
  const a=createFeed({store:memoryStore(),sources:{fixture:{mode:'rankable',reviewed:true}},
    community:async(db,o,follow,sort,subset)=>communityOrder(posts,sort,follow?following:null).filter(p=>!subset||subset.includes(p.id))})
  const first=await a(owner,begin({surface:'following',filters:{},limit:2,sort:'liked'}))
  assert.deepEqual(ids(first),['c-68','c-70'])
  assert.deepEqual(ids(await a(owner,next(first))),['c-89'])
})
test('HTTP guards reject cross-origin requests, closed services and missing maintenance credentials',async()=>{
  const result=()=>({code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(code){this.code=code;return this},end(){},json(data){this.body=data}})
  const req={method:'POST',headers:{host:'localhost',origin:'https://wrong.test','content-type':'application/json'},body:begin()}
  let res=result()
  await endpoint('feed')(req,res)
  assert.equal(res.code,403)
  assert.equal(res.headers['Cache-Control'],'private, no-store')
  res=result()
  await maintenance({method:'GET',headers:{}},res)
  assert.equal(res.code,401)
  res=result()
  await endpoint('feed')({...req,method:'GET'},res)
  assert.equal(res.code,405)
})
