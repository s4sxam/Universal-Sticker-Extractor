let dictionary = {}
let version = 0

export function translate(input, terms = dictionary) {
  if (typeof input !== 'string' || !input.length) return input
  const key = input.trim()
  if (key && Object.hasOwn(terms, key)) return input.replace(key, () => terms[key])
  return input
}

export function preferredLanguage(saved, browser) {
  return ['hi', 'en'].includes(saved) ? saved : /^hi(?:[-_]|$)/i.test(browser) ? 'hi' : 'en'
}

export async function setLanguage(code, update, persist = true) {
  const request = ++version
  const messages = code === 'hi' ? (await import('./messages.js')).default : {}
  if (request !== version) return
  dictionary = messages
  document.documentElement.lang = code
  if (persist) {
    try { localStorage.setItem('sticker-lang', code) } catch { /* Session only */ }
  }
  update(code)
}
