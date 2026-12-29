import {test} from 'node:test'
import assert from 'node:assert/strict'
import {libraryHandler,filters,buildPage} from '../server/library/feed.js'
import {fixture,edgeCases} from './fixtures/feed.js'
import {applyEvent,exposureTracker} from '../src/services/feedEvents.js'
import {createEmptyTasteProfile,combinedWeights,migrateProfile} from '../src/services/tasteProfile.js'
import {baseScore,evaluate} from '../server/feed/rank.js'
import {beginVisit,visit,resetLearning,controls,changeControl} from '../src/services/feedVisit.js'
import {feedKey,firstPage,commitOpening,nextPage,readFeed} from '../src/services/feedLoader.js'
import {originals} from '../server/library/original.js'
import {asset} from '../server/feed/asset.js'

const sources={fixture:{mode:'rankable',reviewed:true}}
const key=feedKey({media:'video',language:'bn',prefs:{}})
async function serve(handler,b) {
  let status=200, result
  await handler({method:'POST',body:{feedVersion:2,...b}},{setHeader(){},json(x){result=x},status(s){status=s;return this}})
  return {status,...result}
}
test('small pool holds back prior openings, earlier mode never widens the language',()=>{
  const rows=edgeCases()
  const params=filters('video',{language:'bn',recentIds:rows.slice(0,20).map(x=>x.canonicalId)})
  const newPage=buildPage(rows,params,sources)
  assert.equal(newPage.items.length,7)
  assert.equal(newPage.terminalReason,'earlier_available')
  assert.equal(buildPage(rows,{...params,earlier:true},sources).items.length,20)
  assert.equal(buildPage(rows,{...params,mood:'sad'},sources).items.length,0)
})
test('a pinned catalog reaches 1000 unique records and rejects drift or malformed cursors',async()=>{
  const rows=fixture(1000)
  const api=libraryHandler('video',rows,sources,'v1')
  let cursor='', n=0
  const ids=new Set()
  do{
    const result=await serve(api,{seed:'s',cursor})
    assert.equal(result.status,200)
    result.items.forEach(x=>ids.add(x.canonicalId))
    cursor=result.nextCursor
    if(!n) {
      assert.equal((await serve(api,{seed:'other',cursor})).status,410)
      assert.equal((await serve(libraryHandler('video',rows,sources,'v2'),{cursor,seed:'s'})).status,410)
      assert.equal((await serve(api,{cursor:'broken'})).status,400)
    }
    assert.ok(++n<=50)
  }while(cursor)
  assert.equal(ids.size,1000)
  assert.equal(n,50)
})
test('device opt-out, uncommitted preload and account isolation',async t=>{
  const bodies=[]
  t.mock.method(globalThis,'fetch',async (u,init)=>{
    bodies.push(JSON.parse(init.body))
    return Response.json({version:2,items:fixture(3)})
  })
  const start=(viewer,personalized)=>beginVisit({viewer,personalized})
  start('A',true)
  await firstPage(key)
  start('A',true)
  commitOpening(await firstPage(key))
  start('B',true)
  assert.equal(readFeed(key),null)
  commitOpening(await firstPage(key))
  start('A',false)
  commitOpening(await firstPage(key))
  assert.ok(bodies.every(x=>!x.recentIds.length && !x.seenIds.length && !x.taste))
  changeControl('hidden','c-4')
  resetLearning()
  assert.deepEqual(controls().hidden,['c-4'])
  assert.equal(readFeed(key),null)
})
test('three locally empty batches pause, Continue advances, repeated cursor fails',async t=>{
  beginVisit({viewer:'C',personalized:false})
  let calls=0
  t.mock.method(globalThis,'fetch',async()=>{
    calls++
    return Response.json({items:calls<=3?[]:fixture(2),hasMore:true,nextCursor:String(Math.min(calls,4))})
  })
  const first=await firstPage(key)
  assert.equal(first.paused,true)
  assert.equal(first.nextCursor,'3')
  const second=await nextPage(first)
  assert.equal(second.items.length,2)
  await assert.rejects(nextPage(second),/advance/)
})
test('controlled topics transfer to clips and audio, state actions reverse with decay, cap and event dedupe hold',()=>{
  const start=1700000000000
  const [item]=fixture(1,{mediaType:'image',tags:['ক্রিকেট','meme'],exposureId:'e'})
  const base=createEmptyTasteProfile(start)
  const one=applyEvent(base,item,'save','one',start)
  assert.equal(one.weights['topic.cricket'],1.32)
  assert.equal(applyEvent(one,item,'like','one',start),one)
  assert.equal(applyEvent(one,item,'save','other',start),one)
  const after=combinedWeights(one,start)
  for(const mediaType of ['audio','video']){
    const candidate={...item,mediaType,tags:['cricket']}
    assert.ok(evaluate(candidate,{weights:after}).score>evaluate({...candidate,tags:['exam']},{weights:after}).score)
  }
  const unsaved=applyEvent(one,item,'unsave','two',start+2700000)
  assert.deepEqual(unsaved.weights,{})
  assert.deepEqual(unsaved.session,{})
  const full=applyEvent(one,item,'share','c',start)
  assert.equal(full.weights['topic.cricket'],2.75)
  const profile=migrateProfile({...base,weights:{cricket:1,'topic.cricket':3,unknown:1}},start)
  assert.deepEqual(profile.weights,{'topic.cricket':4})
  assert.deepEqual(migrateProfile(profile,start),profile)
  assert.ok(Math.abs(baseScore({T:.79,M:.65,L:.8,C:.5,F:.5,P:1,Q:.8,R:.65,G:.5})-.7313)<.00001)
})
test('seek, stall, muted sound and repeated ranges cannot manufacture a completion',()=>{
  const actions=[]
  const el={duration:8,currentTime:0,volume:1,muted:true}
  const play=exposureTracker(x=>actions.push(x),true)
  play.sample(el,true,false,0)
  el.currentTime=7.9
  play.sample(el,true,true,20)
  assert.deepEqual(actions,[])
  el.muted=false
  const sample=(t,n)=>{el.currentTime=t;play.sample(el,true,false,n)}
  sample(0,100);sample(7.8,200)
  for(let i=0;i<12;i++){sample(0,500+i*2000);sample(1,1500+i*2000)}
  assert.deepEqual(actions,['impression','preview'])
  sample(7.5,34000)
  assert.equal(actions.at(-1),'listen')
  const stalled=exposureTracker(x=>actions.push(x))
  el.currentTime=0;stalled.sample(el,true,false,10)
  el.currentTime=.5;stalled.sample(el,true,false,600)
  stalled.stall();stalled.leave(true)
  assert.ok(!actions.includes('skipClip'))
})
test('starter assets exist, actions recheck grants and ranges',async()=>{
  async function request(item,action,range){
    let status=200, data
    await asset({method:'GET',query:{id:item.id,action},headers:{range}},{setHeader(){},status(n){status=n;return this},end(bytes){data=bytes}})
    return {status,data}
  }
  for(const item of originals){
    const action=item.mediaType==='image'?'preview':'play'
    const {status,data}=await request(item,action,'bytes=0-15')
    assert.equal(status,206,item.id)
    assert.equal(data.length,16)
    if(item.mediaType==='video')assert.equal(data.toString('ascii',4,8),'ftyp')
    if(item.mediaType==='audio')assert.equal(data.toString('ascii',0,4),'RIFF')
  }
  assert.equal((await request(originals[1],'remix')).status,404)
  assert.equal((await request(originals[0],'preview','bytes=1-2,4-6')).status,416)
})
