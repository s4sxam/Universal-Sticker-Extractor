import assert from 'node:assert/strict'
import test from 'node:test'
import {transactionalStore,emptyState,memoryStore} from '../server/feed/store.js'
import {createFeed} from '../server/feed/handler.js'
import {randomUUID} from 'node:crypto'

test('Postgres sets the reader scope before taking the row lock, rolls back on failure and always releases',async()=>{
  const log=[]
  const store=transactionalStore(async()=>({
    query:async(sql,values)=>{log.push([sql,values]);return {rows:[{state:emptyState()}]}},
    release:()=>log.push(['release'])
  }))
  const owner='u:'+randomUUID()
  const value=await store.transact(owner,async state=>{state.epoch++;return state.epoch})
  assert.equal(value,1)
  assert.equal(log[0][0],'begin')
  assert.match(log[1][0],/set_config\('feed.owner'/)
  assert.deepEqual(log[1][1],[owner])
  assert.match(log[4][0],/for update/)
  assert.equal(log[5][1][1].epoch,1)
  assert.deepEqual(log.slice(-2).map(([s])=>s),['commit','release'])
  log.length=0
  await assert.rejects(store.transact(owner,()=>{throw Error('failed page')}),/failed page/)
  assert.deepEqual(log.slice(-2).map(([s])=>s),['rollback','release'])
  assert(!log.some(([s])=>s.startsWith('update ')))
})
test('shared search keeps issued IDs without saving the raw query',async()=>{
  const store=memoryStore(),feed=createFeed({store}),owner='g:'+randomUUID()
  const q='unusual private query'
  await feed(owner,{action:'start',version:3,surface:'images',visitId:randomUUID(),requestId:randomUUID(),limit:8,filters:{q}})
  await store.transact(owner,state=>assert(!JSON.stringify(state).includes(q)))
})
