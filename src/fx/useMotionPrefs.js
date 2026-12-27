import { useEffect, useState } from 'react'

const CALM_KEY = 'sticker-calm-mode'
const MASCOT_HIDDEN_KEY = 'sticker-mascot-hidden'
const SOUND_KEY = 'sticker-sound-kit'

const PREF_EVENT = 'sticker-fx-prefs-change'

function readBool(key, fallback = false) {
  if (typeof window === 'undefined') return fallback
  try {
    const val = window.localStorage.getItem(key)
    if (val === '1' || val === 'true') return true
    if (val === '0' || val === 'false') return false
  } catch { /* ignore */ }
  return fallback
}

function writeBool(key, value) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, value ? '1' : '0')
  } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(PREF_EVENT))
}

export function getCalmMode() {
  return readBool(CALM_KEY, false)
}

export function setCalmMode(next) {
  writeBool(CALM_KEY, Boolean(next))
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.calm = next ? '1' : '0'
  }
}

export function getMascotHidden() {
  return readBool(MASCOT_HIDDEN_KEY, false)
}

export function setMascotHidden(next) {
  writeBool(MASCOT_HIDDEN_KEY, Boolean(next))
}

export function getSoundEnabled() {
  return readBool(SOUND_KEY, false)
}

export function setSoundEnabled(next) {
  writeBool(SOUND_KEY, Boolean(next))
}

export function prefersReducedMotion() {
  if (typeof window === 'undefined') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches || getCalmMode()
  } catch {
    return getCalmMode()
  }
}

export function useMotionPrefs() {
  const [state, setState] = useState({
    reduced: false,
    finePointer: false,
    calm: false,
    mascotHidden: false,
    soundOn: false,
  })

  useEffect(() => {
    if (typeof window === 'undefined') return
    const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const pointerMq = window.matchMedia('(pointer: fine) and (hover: hover)')

    const sync = () => {
      const calm = readBool(CALM_KEY, false)
      document.documentElement.dataset.calm = calm ? '1' : '0'
      setState({
        reduced: reduceMq.matches,
        finePointer: pointerMq.matches,
        calm,
        mascotHidden: readBool(MASCOT_HIDDEN_KEY, false),
        soundOn: readBool(SOUND_KEY, false),
      })
    }

    sync()
    reduceMq.addEventListener?.('change', sync)
    pointerMq.addEventListener?.('change', sync)
    window.addEventListener(PREF_EVENT, sync)
    window.addEventListener('storage', sync)

    return () => {
      reduceMq.removeEventListener?.('change', sync)
      pointerMq.removeEventListener?.('change', sync)
      window.removeEventListener(PREF_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  return {
    ...state,
    effectiveReduced: state.reduced || state.calm,
    setCalm: setCalmMode,
    toggleCalm: () => setCalmMode(!state.calm),
    setMascotHidden,
    toggleMascot: () => setMascotHidden(!state.mascotHidden),
    setSoundOn: setSoundEnabled,
    toggleSound: () => setSoundEnabled(!state.soundOn),
  }
}
