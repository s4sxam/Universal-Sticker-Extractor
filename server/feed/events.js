import {applyEvent, DELTAS} from '../../src/services/feedEvents.js'
import {createEmptyTasteProfile} from '../../src/services/tasteProfile.js'

export function acceptEvents(state,events,catalog,now=Date.now()) {
  const answer={accepted:[],duplicate:[],rejected:[]}
  for(const e of events){
    const id=e?.eventId
    const reject=()=>answer.rejected.push(id)
    if(!state.sync || !/^[\w-]{8,80}$/.test(id||'') || e.profileEpoch!==state.epoch){reject();continue}
    if(state.events['e:'+id]){answer.duplicate.push(id);continue}
    const chain=state.chains.find(c=>c.id===e.chainId && c.expiry>now && c.epoch===state.epoch)
    if(!chain?.personalized){reject();continue}
    const slots=chain?.pages.flatMap(x=>x.slots)||[]
    const slot=slots.find(s=>s.exposureId===e.exposureId)
    const row=slot&&catalog.find(x=>x.id===slot.id)
    if(e.type==='page_shown' && chain?.pages[0]?.id===e.pageId){
      if(chain.search||chain.opts.earlier||!Array.isArray(e.ids)||e.ids.length>40){reject();continue}
      if(!chain.shown){
        chain.shown=true
        state.openings ||= {}
        state.openings[chain.filterId]={at:now,ids:chain.pages[0].slots.filter(s=>e.ids?.includes(s.canonicalId)).map(s=>s.canonicalId)}
      }
    }else{
      if(!row||!Object.hasOwn(DELTAS,e.type)||!['impression','complete','listen','dwell','like','save','share','download','remix','open','copy'].includes(e.type)){reject();continue}
      const visible=Number(e.visibleMs),played=Number(e.uniquePlayedMs)
      if(e.type==='impression'&&!(visible>=1000&&visible<=now-slot.at+1000)){reject();continue}
      if(['complete','listen','dwell'].includes(e.type)){
        if(!slot.viewed || !(visible>=0&&visible<=now-slot.at+1000)){reject();continue}
        if(row.mediaType==='image' ? e.type!=='dwell'||visible<2400 :
          !(played>=0&&played<=visible&&played<=row.duration*1000&&
            (e.type==='dwell'?played>=4000||played>=row.duration*450:played>=row.duration*850 &&
              (row.mediaType==='video'?e.type==='complete':e.type==='listen'&&(row.duration>=1||e.ended===true))))){reject();continue}
      }
      const grant={download:'download',remix:'remix',save:'saveReference',share:'shareLink',copy:'shareLink'}[e.type]
      if(grant&&!row.permissions?.[grant]){reject();continue}
      slot.actions ||= []
      if(slot.actions.includes(e.type)){answer.duplicate.push(id);continue}
      slot.actions.push(e.type)
      if(e.type==='impression'){
        slot.viewed=true
        state.views ||= {}
        state.views[row.canonicalId]=now
        if(Object.keys(state.views).length>2000)delete state.views[Object.keys(state.views)[0]]
      }
      state.profile=applyEvent(state.profile||createEmptyTasteProfile(now),{...row,exposureId:slot.exposureId},e.type,id,now)
    }
    state.events['e:'+id]=now
    answer.accepted.push(id)
  }
  return answer
}
