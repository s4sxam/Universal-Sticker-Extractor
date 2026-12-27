export const SLEEPY_AFTER_MS = 9000
export const POKE_MS = 700
export const HAPPY_MS = 1600
export const WORRIED_MS = 3000
export const SHADES_MS = 10000
export const MULTI_TAP_WINDOW_MS = 1600
export const MULTI_TAP_COUNT = 5

export const QUIP_KEYS = [
  'Drop a ZIP!',
  'Ooh, shiny ✨',
  'Nice meme!',
  'Mind the ring!',
  'Keep it crispy 👀',
  'Tap me 5 times…',
]

export const QUIP_FALLBACKS = Object.fromEntries(QUIP_KEYS.map(k => [k, k]))

export function createMascotState(now = 0) {
  return {
    dragging: false,
    working: false,
    result: null, // { type: 'success' | 'error', until: number, message?: string }
    asleep: false,
    pokeUntil: 0,
    shadesUntil: 0,
    lastInputAt: now,
    taps: [],
    lastQuip: '',
  }
}

/**
 * Pure derived mood function — prevents stuck faces.
 * Priority: surprised > working > happy > worried > asleep > poked > sleepy > idle
 */
export function getMood(state, now = 0) {
  if (state.dragging) return 'surprised'
  if (state.working) return 'working'
  if (state.result && now < state.result.until) {
    if (state.result.type === 'success') return 'happy'
    if (state.result.type === 'error') return 'worried'
  }
  if (state.asleep) return 'asleep'
  if (now < state.pokeUntil) return 'poked'
  if (now - state.lastInputAt >= SLEEPY_AFTER_MS) return 'sleepy'
  return 'idle'
}

export function hasShades(state, now = 0) {
  return now < state.shadesUntil
}

export function onTap(state, now = 0) {
  const recent = state.taps.filter(t => now - t <= MULTI_TAP_WINDOW_MS)
  recent.push(now)
  const triggerShades = recent.length >= MULTI_TAP_COUNT
  return {
    state: {
      ...state,
      asleep: false,
      lastInputAt: now,
      pokeUntil: now + POKE_MS,
      taps: triggerShades ? [] : recent,
      shadesUntil: triggerShades ? now + SHADES_MS : state.shadesUntil,
    },
    triggerShades,
  }
}

export function onLongPress(state, now = 0) {
  return {
    ...state,
    asleep: !state.asleep,
    pokeUntil: 0,
    lastInputAt: now,
  }
}

export function onDragState(state, dragging, now = 0) {
  if (dragging) {
    return {
      ...state,
      dragging: true,
      asleep: false,
      lastInputAt: now,
    }
  }
  return {
    ...state,
    dragging: false,
    lastInputAt: now,
  }
}

export function onWorkStart(state, now = 0) {
  return {
    ...state,
    dragging: false,
    working: true,
    asleep: false,
    lastInputAt: now,
  }
}

export function onWorkResult(state, type, now = 0, message = '') {
  const duration = type === 'error' ? WORRIED_MS : HAPPY_MS
  return {
    ...state,
    dragging: false,
    working: false,
    asleep: type === 'error' ? state.asleep : false,
    lastInputAt: now,
    result: { type, until: now + duration, message },
  }
}

export function onInputActivity(state, now = 0) {
  return {
    ...state,
    lastInputAt: now,
  }
}

export function pickQuipKey(lastQuip = '', rng = Math.random) {
  const pool = QUIP_KEYS.filter(k => k !== lastQuip)
  const idx = Math.floor(rng() * pool.length) % pool.length
  return pool[idx] || QUIP_KEYS[0]
}
