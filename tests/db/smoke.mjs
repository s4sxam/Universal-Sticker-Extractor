// Disposable PostgreSQL only. This test never reads the application's database URL.
import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
import {Pool} from '../../server/feed/postgres/pool.js'
import {transactionalStore} from '../../server/feed/store.js'
import {createFeed} from '../../server/feed/handler.js'

if(process.env.DISPOSABLE_FEED_DB!=='yes'||!process.env.TEST_PG_PASSWORD)throw Error('Disposable test database required')
const db=new Pool({host:'127.0.0.1',port:5432,user:'postgres',password:process.env.TEST_PG_PASSWORD,
  database:'community_feed_test',max:4,connectionTimeoutMillis:4000})
try{
  const {rows:[info]}=await db.query("select current_database() as name,to_regnamespace('auth') as existing")
  assert.equal(info.name,'community_feed_test')
  assert.equal(info.existing,null)
  await db.query(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as 'select null::uuid';
    grant usage on schema auth to public;`)
  const folder=new URL('../../supabase/migrations/',import.meta.url)
  for(const file of (await readdir(folder)).filter(f=>f.endsWith('.sql')).sort()){
    await db.query(await readFile(new URL(file,folder),'utf8'))
  }
  const viewer=randomUUID(),creator=randomUUID(),post='stk_'+randomUUID()
  await db.query('insert into auth.users values ($1),($2)',[viewer,creator])
  await db.query(`insert into public.sticker_creators(uid,username,"displayName")
    values ($1,'first','First'),($2,'second','Second')`,[viewer,creator])
  await db.query('insert into public.sticker_follows("followerId","creatorId") values($1,$2)',[viewer,creator])
  await db.query(`insert into public.sticker_posts(id,"ownerId",title,visibility,"mimeType","originalFormat",width,height,"previewDataUrl")
    values($1,$2,'Example','public','image/png','png',1,1,'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB')`,[post,creator])
  const runtime=new Pool({host:'127.0.0.1',port:5432,user:'postgres',password:process.env.TEST_PG_PASSWORD,
    database:'community_feed_test',max:2,connectionTimeoutMillis:4000})
  try{
    const store=transactionalStore(async()=>{
      const client=await runtime.connect()
      await client.query('set role feed_runtime')
      return client
    })
    const feed=createFeed({store})
    const start=()=>({version:3,action:'start',visitId:randomUUID(),requestId:randomUUID(),surface:'following',limit:5})
    const owner='u:'+viewer
    assert.equal((await feed(owner,start())).items.length,0)
    await db.query("update feed_private.reviews set state='approved',proof_ref='fixture' where post_id=$1",[post])
    const body=start()
    const [page,again]=await Promise.all([feed(owner,body),feed(owner,body)])
    assert.deepEqual(page,again)
    assert.equal(page.items[0].id,post)
    assert.equal((await feed('u:'+creator,start())).items.length,0)
    await store.transact(owner,async(_,client)=>{
      const {rows}=await client.query('select scope from feed_private.reader_state')
      assert.deepEqual(rows,[{scope:owner}])
    })
    const report={version:3,id:post,chainId:page.chainId,exposureId:page.items[0].exposureId,reason:'review'}
    await feed(owner,report,'feed-reports')
    await feed(owner,report,'feed-reports')
    assert.equal((await db.query('select * from feed_private.reports')).rowCount,1)
    await db.query("update public.sticker_posts set title='Edited' where id=$1",[post])
    assert.equal((await feed(owner,body)).items.length,0)
    await db.query('delete from auth.users where id=$1',[viewer])
    assert.equal((await db.query('select * from feed_private.reader_state where account=$1',[viewer])).rowCount,0)
    await db.query('select feed_private.cleanup()')
    console.log('Postgres migrations, roles, replay, reports, review and deletion passed')
  }finally{await runtime.end()}
}finally{await db.end()}
