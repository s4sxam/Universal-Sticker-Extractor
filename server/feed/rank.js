import { computeRegionWeights } from '../../src/services/regionMix.js'
import { features } from '../../src/services/feedFeatures.js'

const clamp = x => Math.max(0,Math.min(1,x))
const mean = list => list.length ? list.reduce((a,b)=>a+b,0)/list.length : .5
const match = (choices,values) => choices?.length && values.length ? Number(values.some(v=>choices.includes(v))) : .5
const affinity = x => (1+Math.tanh((Number(x)||0)/3))/2
export function usefulScore(u,n,b) {
  if (!(n>0 && u>=0 && u<=n && b>=0 && b<=1)) return .5
  return clamp(.5+((u+50*b)/(n+50)-b)/(2*Math.max(.02,b)))
}
export function baseScore({T,M,L,C,F,P,Q,R,G}) {
  if (![T,M,L,C,F,P,Q,R,G].every(n=>Number.isFinite(n)&&n>=0&&n<=1)) throw new RangeError('Invalid ranking feature')
  return .27*T+.10*M+.09*L+.07*C+.05*F+.12*P+.12*Q+.10*R+.08*G
}
export function evaluate(item,{prefs={},weights={},kind,at=Date.now(),language}={}) {
  const {topics,lang,mood,creator,format}=features(item)
  const T=mean(topics.map(t=>affinity(weights['topic.'+t])))
  const M=affinity(weights['mood.'+mood]), L=language?.length ? .5 : affinity(weights['lang.'+lang])
  const C=item.followed ? 1 : affinity(weights['creator.'+creator])
  const F=kind==='mixed'?affinity(weights['format.'+format]):.5
  const P=prefs.onboardingComplete ? mean([match(prefs.topics,topics),match(prefs.languages,lang?[lang]:[])]) : .5
  const Q=clamp(item.quality ?? .5)
  const age=(at-Date.parse(item.publishedAt))/3600000
  const R=age>=0 ? 2**(-age/(item.topical?48:format==='video'?168:720)) : .5
  const G=usefulScore(item.stats?.useful,item.stats?.views,item.stats?.mean)
  return {score:baseScore({T,M,L,C,F,P,Q,R,G}),topics,creator,Q,
    reason: T>.51 || (prefs.onboardingComplete && match(prefs.topics,topics)===1) ? 'matched_topic' :
      language ? 'selected_language' : item.followed ? 'following' : R>.8 ? 'new_release':'discovery'}
}

function jitter(seed,id) {
  let n = 0
  for(const ch of id+'|'+seed) n = Math.imul(n^ch.charCodeAt(0),16777619)
  return .015*(n>>>0)/4294967296
}
const same = (a,b) => a && a===b
function similarity(a,b) {
  if(same(a.item.familyId,b.item.familyId)) return 1
  const common=a.topics.filter(t=>b.topics.includes(t)).length
  return Math.max(same(a.creator,b.creator)?.8:0, common / Math.max(1,a.topics.length+b.topics.length-common))
}
export function rank(pool, options, limit=pool.length, prior=[]) {
  const weights=computeRegionWeights(options.prefs)
  const bucket = x => x.region==='in' ? 'in-'+x.language : x.region
  const prepare = item=>({item,bucket:bucket(item),...evaluate(item,options),noise:jitter(options.seed,item.canonicalId)})
  const candidates=pool.map(prepare)
  const history=prior.slice(-10).map(prepare), out=[]
  const regions=new Map(), formats=new Map()
  const formatWeights=options.audio ? {image:11,video:7,audio:2} : {image:12,video:8}
  function accrue(map,values,targets) {
    const unique=[...new Set(values)]
    const total=unique.reduce((sum,k)=>sum+(targets[k]||.045),0)
    for(const k of unique) map.set(k,(map.get(k)||0)+(targets[k]||.045)/total)
  }
  function debit(x) {
    for(const [m,key] of [[regions,x.bucket],[formats,x.item.mediaType]]) m.set(key,(m.get(key)||0)-1)
  }
  const regionKeys=candidates.map(c=>c.bucket), formatKeys=candidates.map(c=>c.item.mediaType)
  for(const item of prior) {
    accrue(regions,regionKeys,weights)
    accrue(formats,formatKeys,formatWeights)
    debit({item,bucket:bucket(item)})
  }
  while(candidates.length && out.length<limit) {
    const slot=prior.length+out.length+1
    accrue(regions,candidates.map(c=>c.bucket),weights)
    accrue(formats,candidates.map(c=>c.item.mediaType),formatWeights)
    const explore=slot%7===0
    let best=-Infinity, selected=0
    for(const [i,c] of candidates.entries()) {
      const {item,creator}=c
      const repeatedMood=item.mood && history.length>=2 && history.slice(-2).every(h=>h.item.mood===item.mood)
      const crowded=creator && (history.at(-1)?.creator===creator || history.filter(h=>h.creator===creator).length>=2)
      const repeat=history.slice(-6).some(h=>same(item.familyId,h.item.familyId))
      const sim=history.reduce((mx,h)=>Math.max(mx,similarity(c,h)),0)
      const priority=2*formats.get(item.mediaType)+regions.get(c.bucket)
      const adjusted=.83*c.score-.17*sim+c.noise
      const value=priority+adjusted-(repeat?6:crowded?4:repeatedMood?2:0)+(explore&&c.Q>=.55&&c.reason==='discovery'?1:0)
      if(value>best || (value===best && item.canonicalId<candidates[selected].item.canonicalId)){
        best=value
        selected=i
      }
    }
    const [winner]=candidates.splice(selected,1)
    out.push({...winner.item,reason:winner.reason})
    debit(winner)
    history.push(winner)
    if(history.length>10) history.shift()
  }
  return out
}
