export const LANGUAGES = {
  bn: ['Bengali', 'বাংলা', 'bangla', 'banglish', 'bengali', 'bangali'],
  ta: ['Tamil', 'தமிழ்', 'tanglish', 'kollywood'],
  te: ['Telugu', 'తెలుగు', 'tollywood', 'telugu', 'telagu'],
  hi: ['Hindi', 'हिन्दी', 'हिंदी', 'hinglish', 'bollywood', 'desi'],
  ml: ['Malayalam', 'മലയാളം', 'mollywood'],
  mr: ['Marathi', 'मराठी'],
  en: ['English', 'English', 'international'],
}
export const MOODS = {
  laughing: [
    'Funny',
    'laugh',
    'funny',
    'comedy',
    'lol',
    'haha',
    'hasi',
    'moja',
    'হাসি',
    'মজা',
    'சிரிப்பு',
    'నవ్వు',
    'हँसी',
  ],
  shocked: ['Shocked', 'shock', 'surprise', 'wow', 'omg', 'অবাক', 'அதிர்ச்சி', 'షాక్', 'हैरान'],
  confused: ['Confused', 'confusion', 'what', 'huh', 'কেন', 'বুঝলাম না', 'என்ன', 'ఏంటి', 'क्या'],
  angry: ['Angry', 'rage', 'anger', 'rag', 'রাগ', 'கோபம்', 'కోపం', 'गुस्सा'],
  sad: ['Sad', 'crying', 'tears', 'heartbreak', 'মন খারাপ', 'কান্না', 'কষ্ট', 'சோகம்', 'బాధ', 'दुख'],
  happy: ['Happy', 'hype', 'win', 'party', 'excited', 'খুশি', 'மகிழ்ச்சி', 'సంతోషం', 'खुशी'],
  facepalm: ['Facepalm', 'fail', 'cringe', 'oops', 'awkward', 'sarcasm', 'বিরক্ত'],
  swag: ['Swag', 'cool', 'boss', 'attitude', 'flex'],
  dramatic: ['Drama', 'drama', 'suspense', 'panic', 'serious', 'tension', 'নাটক'],
  talking: ['Dialogue', 'talk', 'dialog', 'quote', 'কথা', 'সংলাপ', 'வசனம்', 'డైలాగ్'],
}
export const moodName = (id) => MOODS[id]?.[0] || ''
export function parseLocale(value, allowed) {
  const key = String(value || '')
    .trim()
    .toLowerCase()
    .normalize()
  if (!key || key === 'all') return ''
  if (Object.hasOwn(allowed, key)) return key
  return Object.keys(allowed).find((id) => allowed[id].some((v) => v.toLowerCase().normalize() === key)) || ''
}
