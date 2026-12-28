import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clipPolicy, upcomingClips, createClipBuffer, canSpareBandwidth } from '../src/services/clipBuffer.js'

function media(src = '') {
  const element = Object.assign(new EventTarget(), {
    src,
    readyState: 0,
    networkState: 2,
    paused: true,
    currentTime: 0,
    duration: 10,
    loads: 0,
    buffered: { length: 0 },
    pause() {
      this.paused = true
    },
    removeAttribute(name) {
      if (name === 'src') this.src = ''
    },
    load() {
      this.loads++
    },
    buffer(end, event = 'progress') {
      this.readyState = 3
      this.buffered = { length: 1, start: () => 0, end: () => end }
      this.networkState = end >= this.duration ? 1 : 2
      this.dispatchEvent(new Event(event))
    },
    start(end) {
      this.paused = false
      this.buffer(end, 'playing')
    },
  })
  return element
}

function setup(t) {
  const prepared = []
  const pool = createClipBuffer(() => {
    const v = media()
    prepared.push(v)
    return v
  })
  const active = media('first')
  const detach = pool.watch(active)
  t.after(() => {
    detach()
    pool.setWindow([], false)
  })
  return { pool, prepared, active, detach }
}

test('buffer two on 3G, three on fast links, none on Save-Data, reduced motion or offline', () => {
  assert.equal(clipPolicy({ effectiveType: '3g' }).depth, 2)
  assert.equal(clipPolicy({ effectiveType: '2g' }).depth, 2)
  assert.equal(clipPolicy({ effectiveType: '4g', rtt: 550 }).depth, 2)
  assert.equal(clipPolicy({ effectiveType: '4g', rtt: 60 }).depth, 3)
  assert.equal(clipPolicy({ saveData: true }).depth, 0)
  assert.equal(clipPolicy({}, true).autoPlay, false)
  assert.equal(clipPolicy({}, false, false).depth, 0)
})

test('the lookahead excludes embeds, sensitive content, duplicates and links outside its window', () => {
  const direct = { videoUrl: 'https://example.org/first.mp4' }
  const next = { videoUrl: 'https://example.org/next.mp4' }
  assert.deepEqual(
    upcomingClips([direct, { ...next, embed: 'youtube' }, { ...next, sensitive: true }, next], 0, 2),
    [],
  )
  assert.deepEqual(upcomingClips([direct, direct, next, next], 0, 3), [next.videoUrl])
  assert.deepEqual(upcomingClips([direct, { videoUrl: 'data:invalid' }, next], 0, 0), [])
})

test('foreground playback must have a safe lead before preparing the next two in order', (t) => {
  const { pool, prepared, active } = setup(t)
  pool.setWindow(['second', 'third', 'fourth'], true)
  active.buffer(4)
  assert.equal(prepared.length, 0)
  active.start(1.4)
  assert.equal(prepared.length, 0)
  active.buffer(3)
  assert.deepEqual(
    prepared.map((v) => v.src),
    ['second'],
  )
  prepared[0].buffer(0.3)
  assert.equal(prepared.length, 1)
  prepared[0].buffer(2)
  prepared[1].buffer(3)
  assert.deepEqual(
    prepared.map((v) => v.src),
    ['second', 'third'],
  )
  assert.ok(prepared.every((v) => v.paused && v.muted && v.preload === 'auto'))
  const next = pool.take('second')
  assert.equal(next, prepared[0])
  assert.equal(next.loads, 0)
  assert.equal(pool.take('second'), undefined)
})

test('very short fully buffered clips have enough headroom even when close to looping', () => {
  const v = media()
  v.duration = 1.1
  v.start(1.1)
  v.currentTime = 0.99
  assert.equal(canSpareBandwidth(v, 2.25), true)
  v.seeking = true
  assert.equal(canSpareBandwidth(v, 2.25), false)
})

test('fast swipes promote in-flight downloads, retire obsolete work and ignore old events', (t) => {
  const { pool, prepared, active, detach } = setup(t)
  pool.setWindow(['second', 'third', 'fourth'], false)
  active.start(4)
  prepared[0].buffer(2)
  const third = pool.take('third')
  assert.equal(third, prepared[1])
  detach()
  const cleanup = pool.watch(third)
  pool.setWindow(['fourth', 'fifth', 'sixth'], false)
  assert.equal(prepared[0].loads, 1)
  assert.equal(third.loads, 0)
  active.buffer(10)
  assert.equal(prepared.length, 2)
  third.start(3)
  assert.equal(prepared[2].src, 'fourth')
  pool.setWindow([], false)
  assert.equal(prepared[2].src, '')
  prepared[2].buffer(4)
  assert.equal(prepared.length, 3)
  cleanup()
})

test('stalls release unfinished speculation and ready files survive until handoff', (t) => {
  const { pool, prepared, active } = setup(t)
  pool.setWindow(['second', 'third', 'fourth', 'fifth'], false)
  active.start(5)
  prepared[0].buffer(10)
  prepared[1].buffer(2)
  assert.equal(prepared.length, 3)
  active.readyState = 2
  active.dispatchEvent(new Event('waiting'))
  assert.equal(prepared[0].loads, 0)
  assert.equal(prepared[1].loads, 1)
  assert.equal(prepared[2].loads, 1)
  active.start(5)
  assert.equal(prepared[3].src, 'third')
  assert.equal(pool.take('second'), prepared[0])
})

test('a loop inside the current buffer does not discard the next download', (t) => {
  const { pool, prepared, active } = setup(t)
  pool.setWindow(['second', 'third'], true)
  active.start(10)
  active.readyState = 1
  active.seeking = true
  active.dispatchEvent(new Event('waiting'))
  active.seeking = false
  active.start(10)
  assert.equal(prepared.length, 1)
  assert.equal(prepared[0].loads, 0)
  assert.equal(pool.take('second'), prepared[0])
})

test('a failed warmup cannot stall the queue or retry in a loop', (t) => {
  const { pool, prepared, active } = setup(t)
  pool.setWindow(['broken', 'good'], true)
  active.start(5)
  prepared[0].error = new Error()
  prepared[0].dispatchEvent(new Event('error'))
  assert.equal(prepared[0].loads, 1)
  assert.equal(prepared[1].src, 'good')
  active.buffer(8)
  assert.equal(prepared.length, 2)
  assert.equal(pool.take('broken'), undefined)
})
