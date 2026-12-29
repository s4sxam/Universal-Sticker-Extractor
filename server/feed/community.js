import { approvedProvider } from '../library/policy.js'

export function communityOrder(posts, sort, following) {
  const score=x=>sort==='liked'?+x.likesCount:sort==='downloaded'?+x.downloadsCount:
    sort==='trending'?2*x.likesCount+(+x.downloadsCount):0
  return posts.filter(p=>p.visibility==='public' && p.state==='approved' && (!following || following.has(p.ownerId)))
    .sort((a,b)=>(following?0:score(b)-score(a)) || Date.parse(b.createdAt)-Date.parse(a.createdAt) || b.id.localeCompare(a.id))
}
// Follow edges are joined before pagination. Preview bytes are read only for the final page.
export async function communityRows(db,owner,following,sort,ids=null) {
  if(!db || !approvedProvider('sticker'))return []
  const {rows}=await db.query('select * from feed_private.community($1,$2,$3)',[owner.startsWith('u:')?owner.slice(2):null,following,ids])
  return communityOrder(rows,following?'newest':sort).map(row=>({...row,postId:row.id,canonicalId:'sticker:'+row.id,
    creatorId:row.ownerId,provider:'sticker',mediaType:'image',source:'Community',
    permissions:{index:true,rank:true,preview:true,download:true,remix:true,shareLink:true}}))
}
