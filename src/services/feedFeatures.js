import { MOODS, LANGUAGES } from '../data/library.js'
import { HUMOR_TOPICS } from './regionMix.js'

const topics = new Set([...HUMOR_TOPICS,'acting','dramatic','sports','school','music','work','food','travel','pets'])
topics.delete('reaction')
const aliases = new Map([['ক্রিকেট','cricket'],['क्रिकेट','cricket'],['পরীক্ষা','exam'],['परीक्षा','exam'],['বন্ধু','friends']])
export function topicId(text) {
  const tag = String(text || '').toLowerCase().trim().normalize('NFC').replace(/^topic\./,'')
  return aliases.get(tag) || (topics.has(tag) ? tag : '')
}
export function features(item) {
  const tags = [...new Set([...(item.tags || []),item.category].map(topicId).filter(Boolean))].slice(0,3)
  return {
    topics: tags, mood: Object.hasOwn(MOODS,item.mood)?item.mood:'',
    lang: Object.hasOwn(LANGUAGES,item.language)?item.language:'',
    creator: /^[a-z0-9_-]{1,36}$/i.test(item.creatorId || '')?item.creatorId:'',
    format: ['video','image','audio'].includes(item.mediaType)?item.mediaType:'',
  }
}
export function featureShares(item, negative=false) {
  const {topics,mood,lang,creator,format}=features(item)
  const result=Object.fromEntries(topics.map(t=>['topic.'+t,.55/topics.length]))
  if(mood) result['mood.'+mood]=.15
  if(!negative){
    if(lang) result['lang.'+lang]=.1
    if(creator) result['creator.'+creator]=.1
    if(format) result['format.'+format]=.1
  }
  return result
}
export function knownFeature(key) {
  const [k,v,...extra]=key.split('.')
  return !extra.length && Boolean(v) && ((k==='topic' && topicId(v)===v) ||
    (k==='lang' && Object.hasOwn(LANGUAGES,v)) || (k==='mood' && Object.hasOwn(MOODS,v)) ||
    (k==='format' && ['image','audio','video'].includes(v)) ||
    (k==='creator' && /^[a-z0-9_-]{1,36}$/i.test(v)))
}
