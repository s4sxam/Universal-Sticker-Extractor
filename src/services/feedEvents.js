import { queueEvent } from './feedV3.js'
import { active, visit, viewed, canonical, uuid } from './feedVisit.js'
import { featureShares } from './feedFeatures.js'
import { loadTasteProfile, saveTasteProfile } from './tasteProfile.js'

export const DELTAS=Object.freeze({impression:0,dwell:.3,open:.45,complete:1.25,replay:.65,
  skipClip:-.6,preview:.3,listen:.9,like:1.5,save:2.4,download:2.2,share:2.8,copy:.6,remix:3,dismiss:-2})
const day=86400000
const attention=new Set(['dwell','open','complete','preview','listen','skipClip'])
const clamp=x=>Math.max(-10,Math.min(20,x))
const ageFactor=(t,half)=>2**(-Math.max(0,t)/half)
const compact=map=>Object.fromEntries(Object.entries(map).filter(([,n])=>Math.abs(n)>=.02)
  .sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).slice(0,128))

export function applyEvent(profile,item,type,eventId,at=Date.now()) {
  const id=canonical(item)
  const key='i:'+id
  const exposure='e:'+(item.exposureId||id)
  const reverse=type==='unlike'||type==='unsave'
  const state=reverse?type.slice(2):type
  const persistent=state==='like'||state==='save'
  if(!id || !eventId || !Object.hasOwn(DELTAS,state) || profile.ids?.includes(eventId))return profile
  if(item.embed && ['complete','skipClip','replay','dwell'].includes(type))return profile
  const now=Math.max(at,profile.updatedAt||0)
  const entry={...profile.actions?.[key]}
  const prev=attention.has(type)?entry[exposure]:persistent?entry[state]:null
  if((reverse&&!prev)||(!reverse&&persistent&&prev))return profile
  if(attention.has(type)&&prev&&(prev.amount>=DELTAS[type]||prev.type==='complete'||prev.type==='listen'))return profile
  if(type==='replay' && (entry[exposure]?.type!=='complete'||entry['replay:'+exposure]))return profile
  if(type==='impression'&&entry['view:'+exposure])return profile
  const budget=(entry.budget||[]).filter(e=>e.at>now-day && !(attention.has(type)&&e.token===exposure))
  const room=Math.max(0,5-budget.reduce((n,e)=>n+e.amount,0))
  const amount=reverse?0:Math.min(room,DELTAS[type])
  const shares=featureShares(item,amount<0)
  const applied={amount,at,type,shares}
  if(amount>0)budget.push({amount,at,token:attention.has(type)?exposure:eventId})
  if(reverse)delete entry[state]
  else if(persistent)entry[state]=applied
  else if(attention.has(type))entry[exposure]=applied
  else if(type==='replay')entry['replay:'+exposure]={at}
  else if(type==='impression')entry['view:'+exposure]={at}
  entry.budget=budget
  entry.last=now
  const actions=Object.fromEntries(Object.entries(profile.actions||{}).filter(([,x])=>x.like||x.save||x.last>now-day))
  for(const [k,x] of Object.entries(entry)) if(k.includes(':') && x.at<=now-day)delete entry[k]
  actions[key]=entry
  function update(base,half) {
    const map={}
    for(const [k,value] of Object.entries(base||{}))map[k]=value*ageFactor(now-profile.updatedAt,half)
    if(prev)for(const [k,share] of Object.entries(prev.shares)) {
      const remaining=prev.amount*share*ageFactor(now-prev.at,half)
      if(map[k]!=null)map[k]=clamp(map[k]-remaining)
    }
    for(const [k,share] of Object.entries(shares))map[k]=clamp((map[k]||0)+amount*share*ageFactor(now-at,half))
    return compact(map)
  }
  return {...profile,version:2,actions,weights:update(profile.weights,14*day),session:update(profile.session,2700000),
    updatedAt:now,ids:[...(profile.ids||[]),eventId].slice(-512)}
}

export function recordEvent(item,type,eventId=uuid(),timing={}){
  const v=visit()
  if(!v.personalized || !active(v)||!item || (item.scopeId && item.scopeId!==v.id))return
  const prev=loadTasteProfile()
  const next=applyEvent(prev,item,type,eventId)
  if(prev===next)return
  saveTasteProfile(next)
  if(['impression','complete','listen','dwell','like','save','share','download','remix','open','copy'].includes(type))
    queueEvent(item,{type,...timing})
  if(['impression','listen','preview','complete','dwell','open'].includes(type))viewed(canonical(item),v)
}

// Integrate media time only while it advances in step with the monotonic clock.
// Union overlapping segments so looping and seeking cannot manufacture progress.
export function exposureTracker(emit,audio=false){
  let segments=[], previous, completed=false, preview=false, invalid=false, duration=0, seconds=0
  let replayAt=null, replayed=false, seen=false
  function sample(el,allowed,ended=false,now=performance.now()){
    const x=el.currentTime
    const valid=allowed && !el.seeking && !el.error && (!el.paused||ended) && (!audio||(!el.muted && el.volume>0))
    if(!valid){previous=null;return}
    duration=Number.isFinite(el.duration)?el.duration:0
    const prev=previous
    previous={x,now}
    if(!prev||x<=prev.x||x-prev.x>(now-prev.now)/1000*(el.playbackRate||1)+.1)return
    let a=prev.x,b=x
    segments=segments.filter(([start,end])=>{
      if(end<a||start>b)return true
      a=Math.min(a,start)
      b=Math.max(b,end)
      return false
    })
    segments.push([a,b])
    seconds=segments.reduce((n,[l,r])=>n+r-l,0)
    const timing={visibleMs:Math.floor(seconds*1000),uniquePlayedMs:Math.floor(seconds*1000),ended}
    if(!seen && seconds>=1){seen=true;emit('impression',timing)}
    if(!completed&&duration>0&&seconds>=duration*.85&&(!audio||duration>=1||ended)){
      completed=true
      emit(audio?'listen':'complete',timing)
    }else if(audio && !preview && !completed && seconds>=1){preview=true;emit('preview')}
    if(completed&&!replayed&&replayAt!=null&&now-replayAt>=500&&x>=.4){replayed=true;emit('replay')}
  }
  return {sample,reset(){previous=null},stall(){invalid=true;previous=null},
    replay(){if(completed)replayAt=performance.now()},
    leave(swiped=false){
      if(completed||audio)return
      if(seconds>=4 || (duration&&seconds/duration>=.45))emit('dwell',{visibleMs:Math.floor(seconds*1000),uniquePlayedMs:Math.floor(seconds*1000)})
      else if(swiped&&!invalid&&duration&&seconds>=.2&&seconds<1.5&&seconds/duration<.15)emit('skipClip')
    }}
}
