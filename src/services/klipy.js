const allowedHosts=new Set(['static.klipy.com','static1.klipy.com','static2.klipy.com'])
const categories=new Set(['static-memes','clips','gifs','stickers'])

function source(key,kind){
  if(!categories.has(kind)||!key||!/^[a-zA-Z0-9_-]+$/.test(key))throw Error('Unavailable collection')
  return 'https://api.klipy.com/api/v1/'+key+'/'+kind+'/'
}
function preview(item,kind){
  const video=kind==='clips'
  if(!item||!item.file||!item.slug||item.ad||!/^[-a-zA-Z0-9_]+$/.test(item.slug))throw Error('Unsupported page')
  const versions=[item.file.md,item.file.hd,item.file.sm,item.file.xs,item.file]
  for(const files of versions){
    const value=video?files?.mp4?.url:(files?.gif?.url||files?.webp?.url||files?.png?.url||files?.jpg?.url)
    if(!value)continue
    const parsed=new URL(value)
    if(parsed.protocol!=='https:'||!allowedHosts.has(parsed.host)||parsed.username||parsed.password)throw Error('Invalid media host')
    return {slug:item.slug,title:item.title||item.slug,url:value,video}
  }
  throw Error('Unsupported format')
}

const direct={referrerPolicy:'no-referrer',cache:'no-store',credentials:'omit',redirect:'error'}
export async function klipySearch({key,kind,query='',customer,page=1,signal},request=fetch){
  const q=query.trim().slice(0,100)
  const url=new URL(source(key,kind)+(q?'search':'trending'))
  url.search=new URLSearchParams({per_page:'20',page:String(page),content_filter:'high',customer_id:customer,...(q?{q}:{})})
  const response=await request(url,{...direct,signal})
  if(!response.ok)throw Error('Collection unavailable')
  const result=await response.json()
  if(result.result!==true||!Array.isArray(result.data?.data))throw Error('Invalid collection')
  // Display complete pages in provider order. Do not modify or filter individual results.
  const rows=result.data.data.map(item=>preview(item,kind))
  return {rows,more:!!(rows.length&&result.data.has_next),page,kind,query:q}
}
export async function klipyAction({key,kind,query,customer,slug,action,signal},request=fetch){
  if(!['share','report'].includes(action)||!/^[-a-zA-Z0-9_]+$/.test(slug))throw Error('Invalid action')
  const result=await request(source(key,kind)+action+'/'+slug,{...direct,signal,method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({customer_id:customer,...(action==='share'?{q:query}:{reason:'offensive'})})})
  if(!result.ok||(await result.json()).result!==true)throw Error('Action unavailable')
}
