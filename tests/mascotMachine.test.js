import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createMascotState,
  getMood,
  hasShades,
  onDragState,
  onLongPress,
  onTap,
  onWorkResult,
  onWorkStart,
  pickQuipKey,
  SLEEPY_AFTER_MS,
} from '../src/components/mascot/mascotMachine.js'

test('idle and sleepy derived moods obey SLEEPY_AFTER_MS', () => {
  const s = createMascotState(1000)
  assert.equal(getMood(s, 1000), 'idle')
  assert.equal(getMood(s, 1000 + SLEEPY_AFTER_MS - 1), 'idle')
  assert.equal(getMood(s, 1000 + SLEEPY_AFTER_MS), 'sleepy')
})

test('drag while asleep wakes mascot and returns surprised', () => {
  let s = createMascotState(0)
  s = onLongPress(s, 100)
  assert.equal(getMood(s, 200), 'asleep')
  s = onDragState(s, true, 300)
  assert.equal(s.asleep, false)
  assert.equal(getMood(s, 300), 'surprised')
})

test('error during sleep shows worried until timeout then resumes asleep', () => {
  let s = createMascotState(0)
  s = onLongPress(s, 100)
  assert.equal(getMood(s, 200), 'asleep')
  s = onWorkResult(s, 'error', 500, 'Bad ZIP')
  assert.equal(getMood(s, 600), 'worried')
  assert.equal(getMood(s, 4000), 'asleep')
})

test('working beats happy/worried/asleep/poked', () => {
  let s = createMascotState(0)
  s = onWorkResult(s, 'success', 100)
  s = onWorkStart(s, 200)
  assert.equal(getMood(s, 250), 'working')
})

test('5 taps within 1.6s activates sunglasses accessory', () => {
  let s = createMascotState(0)
  let triggered = false
  for (let i = 0; i < 4; i++) {
    const r = onTap(s, i * 200)
    s = r.state
    triggered = r.triggerShades
    assert.equal(triggered, false)
  }
  const fifth = onTap(s, 800)
  s = fifth.state
  assert.equal(fifth.triggerShades, true)
  assert.equal(hasShades(s, 1000), true)
  assert.equal(hasShades(s, 11000), false)
})

test('long press toggles asleep and clears poke', () => {
  let s = createMascotState(0)
  s = onTap(s, 100).state
  assert.equal(getMood(s, 200), 'poked')
  s = onLongPress(s, 800)
  assert.equal(getMood(s, 900), 'asleep')
  s = onLongPress(s, 1500)
  assert.equal(getMood(s, 1600), 'idle')
})

test('pickQuipKey never repeats previous quip', () => {
  const first = 'Drop a ZIP!'
  for (let i = 0; i < 20; i++) {
    assert.notEqual(pickQuipKey(first), first)
  }
})
