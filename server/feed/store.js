// One lock per owner. Persist a bounded stream of page IDs, never media bytes.
// No process-local fallback in a deployed server.
export const emptyState = () => ({epoch:0, sync:false, chains:[], requests:{}, events:{}, controls:{hidden:[],blocked:[],muted:[]}})
export function memoryStore() {
  const rows=new Map(), locks=new Map()
  return {async transact(owner,fn) {
    const task=(locks.get(owner)||Promise.resolve()).then(async()=>{
      const state=structuredClone(rows.get(owner)||emptyState())
      const result=await fn(state)
      rows.set(owner,state)
      return result
    })
    locks.set(owner,task.catch(()=>{}))
    return task
  }}
}

let pool
export async function connection() {
  if(process.env.FEED_BACKEND!=='postgres'||!process.env.FEED_DATABASE_URL)throw Object.assign(Error('Shared feeds disabled'),{status:503})
  if(!pool){
    const {Pool}=await import('./postgres/pool.js')
    pool ||= new Pool({connectionString:process.env.FEED_DATABASE_URL,max:2,connectionTimeoutMillis:4000,idleTimeoutMillis:15000})
  }
  return pool.connect()
}
export function transactionalStore(connect){return {async transact(owner,fn){
  const db=await connect()
  try {
    await db.query('begin')
    await db.query("select set_config('feed.owner',$1,true)",[owner])
    await db.query("set local statement_timeout='4s'")
    await db.query('insert into feed_private.reader_state(scope,account,state) values ($1,$2,$3) on conflict do nothing',
      [owner,owner.startsWith('u:')?owner.slice(2):null,emptyState()])
    const {rows:[{state}]}=await db.query('select state from feed_private.reader_state where scope=$1 for update',[owner])
    const result=await fn(state,db)
    await db.query('update feed_private.reader_state set state=$2, touched=now() where scope=$1',[owner,state])
    await db.query('commit')
    return result
  }catch(error){
    await db.query('rollback').catch(()=>{})
    throw error
  }finally{db.release()}
}}}
export const postgresStore=transactionalStore(connection)
