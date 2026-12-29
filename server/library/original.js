// Original two-beat captions. Each pair is an image followed by a different clip.
// Stable IDs are append-only. A new joke gets a new ID, even on the same theme.
const captions = `cricket|শেষ বলে ছয় চাই|বলটাই খুঁজে পাচ্ছি না|ক্যাচটা আমার ছিল|পাশের ছাদে গেল কেন?
exam|কাল থেকে পড়ব|কালও এটাই বলেছিলাম|সব প্রশ্ন চেনা|উত্তরগুলো অচেনা
friends|বন্ধু বলল পাঁচ মিনিট|ঋতু বদলে গেল|গ্রুপে সবাই রাজি|বেরোলাম আমি একাই
gaming|আজ একটাই ম্যাচ|জানলায় সূর্য কেন?|দোষটা আমার না|পিং ৯৯৯
coding|একটা বাগ ঠিক করলাম|সঙ্গে দুটো ফ্রি|আমার ফোনে তো চলে|ফোনটাই দিয়ে দিই?
exam|তিন ঘণ্টার পরীক্ষা|নাম লিখতেই ক্লান্ত|শেষ পাঁচ মিনিট|হাত এখন প্রিন্টার
cricket|ব্যাট আমার|তাই ওপেনিংও আমার|বলটা আস্তে করিস|কাচের দাম জানিস?
friends|টিফিন খুলেছি মাত্র|বন্ধুরা হাজির|এক কামড় চেয়েছিল|বাক্সটা ফেরত পেলাম
gaming|দলকে বাঁচাতে গেলাম|আমাকেই বাঁচাও|গেম সেভ করেছি তো?|বিদ্যুৎ গেল
wholesome|মন খারাপ ছিল|মা লুচি বানিয়েছে|অ্যালার্ম বন্ধ করলাম|বিড়াল চালু হল
cricket|নিজেই আম্পায়ার|নিজেই নট আউট|একা মাঠে নামলাম|বৃষ্টিও এল
exam|বই খুলে বসলাম|মশাও পড়তে এসেছে|রিভিশন শুরু|নতুন অধ্যায় পেলাম
friends|চুপ করে থাকবি তো?|পুরো ক্লাস জানে|ছবি তুলছে বন্ধু|মাথাটাই নেই
coding|পাসওয়ার্ড বদলালাম|এটাও মনে নেই|স্পেস একটা বেশি|রাত তিনটে কম
gaming|শেষ লাইফ বাকি|মা ডাকছে|বসকে হারালাম|টিউশন শুরু
sarcasm|ঘুম থেকে উঠেছি|এটাই আজকের জয়|শুধু সময়টা দেখব|এক ঘণ্টা গেল
cricket|মাঠে ছক্কা মারি|স্বপ্নে রোজ|বল পড়েছে ড্রেনে|ম্যাচ শেষ
exam|এক পাতার নোটস|ফন্ট সাইজ দুই|স্যার বললেন সহজ|কার জন্য স্যার?
friends|প্ল্যান ছিল পাহাড়|গেলাম চায়ের দোকান|বন্ধুর নোটস নিলাম|আমার থেকেও ফাঁকা
wholesome|ছুটির দিন সকাল|কেউ ডাকিস না|বাইরে বৃষ্টি|খিচুড়ি হবে?
gaming|হেডফোন পরে আছি|মাইকও চালু ছিল|শত্রু দেখা যাচ্ছে না|আমি ভুল দিকে
coding|সেভ না করেই বন্ধ|মাথাটাও হ্যাং|কোডটা চলল কী করে?|কিছু ছুঁবি না
exam|আজ অঙ্ক করব|ক্যালকুলেটরটা কই?|পেন তিনটে এনেছি|কালি কারও নেই
cricket|সিঙ্গল নিতে গেলাম|ও দৌড়ল না|হেলমেট পরে তৈরি|ব্যাটিং এল না
friends|কে বিল দেবে?|সবাই অফলাইন|একটা ছবি পাঠা|পেলাম গোটা অ্যালবাম
wholesome|গরম চা হাতে|শীত এবার আসুক|কুকুরটা লেজ নাড়ল|দিনটা ভালো গেল
gaming|ফ্রি পুরস্কার|বিজ্ঞাপন শেষ হয় না|ভলিউম কম ছিল|ভূতটা তবু শুনলাম
sarcasm|পাঁচটা অ্যালার্ম|পাঁচটাকেই হারালাম|ফোনটা কোথায়?|হাতেই ছিল
exam|প্রশ্ন দুটো পেরেছি|দুটোই উদাহরণ|ঘড়ি দেখতে গেলাম|ঘণ্টা বেজে গেল
cricket|আজ ফিল্ডিং করব|বলই এল না|ম্যাচ দেখব বলে বসলাম|হাইলাইটস শেষ
coding|লোড হচ্ছে|ধৈর্য আনইনস্টল|ফাইলের নাম ফাইনাল|এবার ফাইনাল সাত
friends|বলেছিল পাশে বসবে|বসল স্যারের পাশে|আমার গোপন কথা|ওর স্ট্যাটাসে
exam|পড়ার টেবিল গুছিয়েছি|আজ এটুকুই|পরীক্ষা শেষ|এবার উত্তর মনে পড়ছে
gaming|প্র্যাকটিস ম্যাচ|এত সিরিয়াস কেন?|জিততে যাচ্ছিলাম|ব্যাটারি এক শতাংশ
wholesome|প্রথম গোলটা দিলাম|বাবা দেখেছে|ছুটির খবর পেলাম|ব্যাগটা নামাও
cricket|ওভার শেষ|এবার আমিও বোলার|জানলায় বল লেগেছে|সবাই দৌড়
friends|হাসবি না বলেছি|সেটাই ভুল ছিল|শেষ ফুচকাটা আমার|বন্ধুত্ব পরে হবে
coding|আপডেট দেব এখনই|ক্লাস শুরু এক মিনিটে|কমেন্ট লিখেছিলাম|এখন নিজেই বুঝি না
exam|সব মুখস্থ করেছি|শুধু বানান বাদে|বাড়তি পাতা নিলাম|প্রথমটাই ফাঁকা
sarcasm|আজ তাড়াতাড়ি শোব|ঘড়ি হাসছে|একটু বিশ্রাম নেব|সকাল হয়ে গেল
cricket|One run to win|Two bats at one end|Perfect cover drive|Straight into the laundry
exam|Open book test|Wrong book|I know this answer|From a different subject
gaming|Trying stealth mode|My keyboard disagrees|Full health bar|Zero map awareness
coding|Tiny change|Entire app sideways|It finally works|Nobody breathe
friends|Quick group selfie|Forty retakes later|Our plans are final|Nobody picked a date
wholesome|A tiny paw wave|Whole day fixed|Rain outside|Blanket secured
exam|Four options|Five different answers|Study break at six|Still on it at nine
cricket|Backyard cricket|Window on strike|Appeal rejected|Umpire owns the bat
coding|Dark mode on|Bug still visible|One missing bracket|Three missing hours
friends|Just a short story|Chapter sixteen|Shared my fries|Kept the salt
gaming|Perfect strategy|Forgot the controls|Solo queue|Team of philosophers
sarcasm|Set a reminder|Forgot what for|No more tabs|Opens another window`
const effects = [
  ['cricket','Bat crack','ব্যাটের শব্দ'], ['gaming','Laser zap','লেজার'], ['friends','Bubble pop','বুদবুদ'],
  ['exam','Time buzzer','সময় শেষ'], ['coding','Key taps','কিবোর্ড'], ['cricket','Crowd swell','গ্যালারির উল্লাস'],
  ['gaming','Warp swoosh','ঝটকা'], ['wholesome','Water drop','জলের ফোঁটা'], ['friends','Spring bounce','লাফ'],
  ['exam','Page flip','পাতা ওল্টানো'], ['coding','Power down','বন্ধ হল'], ['sarcasm','Record stop','হঠাৎ থামা'],
]
const moods = ['shocked','confused','laughing','facepalm','dramatic','happy','swag','sad']
const grant = Object.freeze({index:true,rank:true,preview:true,play:true,cache:true,download:true,remix:true,shareLink:true,saveReference:true})
function original(id, mediaType, topic, title, language, i) {
  const url = action => '/api/feed-asset?id=' + id + '&action=' + action
  const image = mediaType === 'image'
  const audio = mediaType === 'audio'
  return {id, canonicalId:id, mediaType, language, region:language==='en'?'global':'in', title,
    provider:'original', source:'Pocket Reactions', state:'approved', visibility:'public',
    tags:[topic], category:topic, mood:moods[i % moods.length], quality:0.8,
    permissions:{...grant,play:!image,remix:image,saveReference:!audio},
    postUrl:url(image?'preview':'play'), downloadUrl:url('download'),
    ...(!audio && {imageUrl:url('preview'),width:600,height:image?600:900}),
    ...(!image && {[mediaType+'Url']:url('play'),duration:audio?1.25:3.2})}
}
export const originals = []
for(const [i,line] of captions.split('\n').entries()) {
  const [topic,a,b,c,d] = line.split('|')
  const language = /[\u0980-\u09ff]/.test(a)?'bn':'en'
  for(const [format,x,y] of [['image',a,b],['video',c,d]]) {
    const row = original('pr-'+format+'-'+i,format,topic,x+' / '+y,language,i+(format==='video'?3:0))
    originals.push(row)
  }
}
for(const [i,[topic,en,bn]] of effects.entries()) {
  for(let variant=0;variant<4;variant++) {
    const title = en + ' · ' + ['Mini','Deep','Bright','Echo'][variant]
    originals.push({...original('pr-fx-'+i+'-'+variant,'audio',topic,title,'und',i+variant),
      region:'global',aliases:[bn,en]})
  }
}
