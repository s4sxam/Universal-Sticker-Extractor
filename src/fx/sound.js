import { getSoundEnabled, prefersReducedMotion } from './useMotionPrefs'

let audioCtx = null

function getCtx() {
  if (typeof window === 'undefined') return null
  if (!getSoundEnabled() || prefersReducedMotion()) return null
  const Ctor = window.AudioContext || window.webkitAudioContext
  if (!Ctor) return null
  if (!audioCtx) {
    try {
      audioCtx = new Ctor()
    } catch {
      return null
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

function playNoise(durationSec, freqStart, freqEnd, gainPeak = 0.06, q = 2.0) {
  const ctx = getCtx()
  if (!ctx) return
  try {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec))
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer

    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = q
    const now = ctx.currentTime
    filter.frequency.setValueAtTime(freqStart, now)
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(freqEnd, now + durationSec)
    }

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(Math.min(0.09, gainPeak), now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec)

    source.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    source.start(now)
    source.stop(now + durationSec + 0.02)
  } catch { /* ignore */ }
}

export function playPop() {
  const ctx = getCtx()
  if (!ctx) return
  try {
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(600, now)
    osc.frequency.exponentialRampToValueAtTime(200, now + 0.08)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(0.075, now + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.09)
  } catch { /* ignore */ }
}

export function playClack() {
  playNoise(0.03, 2000, 1800, 0.065, 3.2)
}

export function playPeel() {
  playNoise(0.2, 800, 3000, 0.055, 1.8)
}

export function playBurp() {
  const ctx = getCtx()
  if (!ctx) return
  try {
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(110, now)
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.22)
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(500, now)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(0.06, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.23)
    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.24)
  } catch { /* ignore */ }
}
