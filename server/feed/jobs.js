import {safeUrl} from '../library/catalog.js'
import {searchWikimediaCommons} from '../providers/wikimedia.js'

const resources={
  imgflip:'https://api.imgflip.com/get_memes',
  memegen:'https://api.memegen.link/templates/',
  freesound:'https://freesound.org/apiv2/search/',
  wikimedia:'https://commons.wikimedia.org/w/api.php'
}
const list=(env,key)=>(env[key]||'').split(',').map(x=>x.trim())
function normalize(provider,row){
  if(!row?.id||!/^[a-zA-Z0-9_-]{1,54}$/.test(String(row.id))||typeof row.name!=='string'||!row.name.trim())return
  const entry={provider,nativeId:String(row.id),title:row.name.slice(0,150),review:{status:'pending'}}
  if(provider==='freesound'){
    const preview=row.previews?.['preview-hq-mp3']||row.previews?.['preview-lq-mp3']
    if(!safeUrl(preview,'cdn.freesound.org')||!safeUrl(row.url,'freesound.org')||
      !/^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/.test(row.license)||!row.username||
      !(row.duration>=.2&&row.duration<=8))return
    return {...entry,author:row.username,license:row.license,duration:row.duration,sourceUrl:row.url,preview,tags:row.tags}
  }
  if(provider==='memegen'&&safeUrl(row.blank,'api.memegen.link'))return {...entry,preview:row.blank,sourceUrl:resources.memegen+row.id}
  if(provider==='imgflip'&&safeUrl(row.url,'i.imgflip.com'))return {...entry,preview:row.url,sourceUrl:'https://imgflip.com/memetemplate/'+row.id}
}
async function json(response){
  if(!response.headers.get('content-type')?.toLowerCase().includes('application/json'))throw Error()
  const limit=2*1024*1024
  if(+response.headers.get('content-length')>limit)throw Error()
  const parts=[]
  let size=0
  for await(const chunk of response.body){
    size+=chunk.length
    if(size>limit)throw Error()
    parts.push(chunk)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}
// Called by a scheduled operator job only. No viewer query, cookie or IP is forwarded.
export async function ingest(provider,previous={},env=process.env,request=fetch,now=Date.now()){
  if(!Object.hasOwn(resources,provider)||env.LIBRARY_NETWORK!=='on'||!list(env,'FEED_APPROVED_PROVIDERS').includes(provider)||
    list(env,'FEED_DISABLED_PROVIDERS').includes(provider))return {status:'disabled',state:previous}
  if(previous.retryAt>now)return {status:'deferred',state:previous}
  if(provider==='wikimedia'){
    try{
      const result=await searchWikimediaCommons({query:'reaction OR cartoon',type:'image',offset:previous.offset||0,limit:20,request})
      if(!result.items.length)throw Error()
      const candidates=new Map((previous.candidates||[]).map(x=>[x.nativeId,x]))
      for(const item of result.items){
        const old=candidates.get(item.nativeId)
        if(old?.removed||old?.revokedAt)continue
        candidates.set(item.nativeId,{provider:'wikimedia',nativeId:item.nativeId,title:item.title,author:item.author,
          license:item.license,preview:item.imageUrl,sourceUrl:item.postUrl,mediaType:item.mediaType,
          review:{status:'pending'},firstSeenAt:old?.firstSeenAt??now,lastSeenAt:now})
      }
      return {status:'ok',state:{offset:result.nextOffset||0,retryAt:now+3600000,failures:0,completedAt:now,candidates:[...candidates.values()]}}
    }catch{
      const failures=(previous.failures||0)+1
      const delay=Math.min(86400000,60000*2**Math.min(11,failures-1))
      return {status:'retry',state:{...previous,failures,retryAt:now+delay+Math.floor(Math.random()*10000)}}
    }
  }
  const url=new URL(resources[provider]),headers={Accept:'application/json'}
  if(provider==='freesound'){
    if(!env.FREESOUND_API_KEY)return {status:'missing_key',state:previous}
    headers.Authorization='Token '+env.FREESOUND_API_KEY
    url.search=new URLSearchParams({query:'sound effect',filter:'duration:[0.2 TO 8] license:"Creative Commons 0"',
      page:String(previous.page||1),page_size:'20',fields:'id,name,username,license,url,duration,previews,tags'})
  }
  let retry=0
  try{
    const response=await request(url,{headers,redirect:'error',signal:AbortSignal.timeout(8000)})
    if(!response.ok){
      const value=response.headers.get('retry-after')
      if(value)retry=Number.isFinite(+value)?1000*Number(value):Date.parse(value)-now
      throw Error()
    }
    const data=await json(response)
    const records=provider==='memegen'?data:provider==='imgflip'?data?.data?.memes:data?.results
    if(!Array.isArray(records)||!records.length)throw Error()
    const rows=records.map(row=>normalize(provider,row)).filter(Boolean)
    if(!rows.length||rows.length<records.length*.5)throw Error()
    const candidates=new Map((previous.candidates||[]).map(x=>[x.nativeId,x]))
    for(const row of rows){
      const old=candidates.get(row.nativeId)
      if(old?.removed||old?.revokedAt)continue
      candidates.set(row.nativeId,{...row,firstSeenAt:old?.firstSeenAt??now,lastSeenAt:now})
    }
    return {status:'ok',state:{page:provider==='freesound'&&data.next?(previous.page||1)+1:1,
      retryAt:now+3600000,failures:0,completedAt:now,candidates:[...candidates.values()]}}
  }catch{
    const failures=(previous.failures||0)+1
    const delay=Math.max(retry||0,Math.min(86400000,60000*2**Math.min(11,failures-1)))
    return {status:'retry',state:{...previous,failures,retryAt:now+delay+Math.floor(Math.random()*10000)}}
  }
}
