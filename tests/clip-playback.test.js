import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatClipTime, bufferedThrough, playedSeconds, watchTracker } from '../src/services/clipPlayback.js'

function ranges(pairs) {
  return { length: pairs.length, start: (i) => pairs[i][0], end: (i) => pairs[i][1] }
}

test('the timeline formats missing metadata and reports only the current buffer', () => {
  assert.equal(formatClipTime(NaN), '0:00')
  assert.equal(formatClipTime(125.8), '2:05')
  const chunks = ranges([
    [0, 2],
    [7, 8],
  ])
  assert.equal(bufferedThrough(chunks, 1), 2)
  assert.equal(bufferedThrough(chunks, 4), 4)
  assert.equal(bufferedThrough(chunks, 7), 8)
  assert.equal(playedSeconds(chunks), 3)
})

test('buffering, quick swipes, partial views and completions have distinct outcomes', () => {
  for (const [watched, duration, expected] of [
    [0, 8, []],
    [0.1, 10, []],
    [0.45, 8, ['skipClip']],
    [3, 6, ['dwell']],
    [4.5, 5, ['complete']],
  ]) {
    const signals = []
    const tracker = watchTracker((s) => signals.push(s))
    tracker.progress(watched, duration)
    tracker.leave()
    tracker.leave()
    assert.deepEqual(signals, expected)
  }
})

test('seeking to the end and automatic loops cannot multiply completion signals', () => {
  const signals = []
  const tracker = watchTracker((s) => signals.push(s))
  tracker.progress(
    playedSeconds(
      ranges([
        [0, 0.3],
        [9.3, 10],
      ]),
    ),
    10,
  )
  tracker.replay()
  assert.deepEqual(signals, [])
  for (let loop = 0; loop < 10; loop++) tracker.progress(10, 10)
  assert.deepEqual(signals, ['complete'])
  tracker.replay()
  tracker.replay()
  tracker.leave()
  assert.deepEqual(signals, ['complete', 'replay'])
})
