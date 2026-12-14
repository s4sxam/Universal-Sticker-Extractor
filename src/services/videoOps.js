import { withFrame } from './imageOps.js'
import { MAX_BYTES } from './limits.js'

function mp4Type() {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined' ||
    !HTMLCanvasElement.prototype.captureStream || !MediaRecorder.isTypeSupported) return ''
  return ['video/mp4', 'video/mp4;codecs=avc1', 'video/mp4;codecs=vp9'].find(type => MediaRecorder.isTypeSupported(type)) || ''
}

export function canRecordMp4() {
  return !!mp4Type()
}

export function animationPlan(duration, fps = 15) {
  if (!(duration > 0 && Number.isFinite(duration))) throw new Error('Unknown animation length. Try a shorter clip.')
  if (!Number.isInteger(fps) || fps < 1 || fps > 30) throw new Error('Choose a frame rate from 1 to 30.')
  const seconds = Math.min(3, duration)
  return { fps, seconds, total: Math.max(1, Math.ceil(seconds * fps)) }
}

export function animationSize(width, height, target = 320, mp4 = false) {
  if (![width, height, target].every(value => Number.isFinite(value) && value > 0)) throw new Error('Invalid animation size.')
  const scale = Math.min(target / width, 1024 / height, 1024 / width)
  const dimension = n => mp4 ? Math.max(2, Math.floor(n * scale / 2) * 2) : Math.max(1, Math.round(n * scale))
  return { width: dimension(width), height: dimension(height) }
}

function waitUntil(target, signal) {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, Math.max(0, target - performance.now()))
    function abort() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal?.addEventListener('abort', abort, { once: true })
  })
}

async function makeGif(ctx, options, paint) {
  const mod = await import('gifenc')
  const { GIFEncoder, quantize, applyPalette } = mod.GIFEncoder ? mod : mod.default
  const gif = GIFEncoder()
  const { width, height } = ctx.canvas
  const { total, fps, signal, onProgress } = options
  for (let i = 0; i < total; i++) {
    await paint(i)
    const pixels = ctx.getImageData(0, 0, width, height).data
    // Reserve the same transparent index across all frames. GIF has one bit of alpha.
    const palette = quantize(pixels, 255, { format: 'rgba4444', oneBitAlpha: true })
      .filter(color => color[3] > 0)
    if (!palette.length) palette.push([0, 0, 0, 255])
    const indexed = applyPalette(pixels, palette, 'rgba4444')
    for (let p = 0; p < indexed.length; p++) indexed[p] = pixels[p * 4 + 3] < 128 ? 0 : indexed[p] + 1
    palette.unshift([0, 0, 0, 0])
    // Distribute centisecond rounding error instead of slowing a 15 fps animation.
    const delay = 10 * (Math.round((i + 1) * 100 / fps) - Math.round(i * 100 / fps))
    gif.writeFrame(indexed, width, height, { palette, delay, transparent: true, transparentIndex: 0, dispose: 2, repeat: 0 })
    if (gif.bytesView().length > MAX_BYTES) throw new Error('GIF too large. Try a smaller size.')
    onProgress?.(i + 1, total)
    await waitUntil(0, signal)
  }
  gif.finish()
  return new Blob([gif.bytesView()], { type: 'image/gif' })
}

async function recordOnce(ctx, options, paint) {
  const mimeType = mp4Type()
  const { fps, total, signal, onProgress } = options
  const unsupported = 'Couldn’t record MP4 in this browser. Try GIF instead.'
  if (!mimeType) throw new Error(unsupported)
  const stream = ctx.canvas.captureStream(fps)
  let recorder, watchdog
  try {
    const chunks = []
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 })
    let failure = false
    const done = new Promise(resolve => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      recorder.onerror = () => { failure = true; resolve() }
      recorder.onstop = () => resolve()
      watchdog = setTimeout(() => { failure = true; resolve() }, 30000)
    })
    let start
    for (let i = 0; i < total; i++) {
      await paint(i)
      if (failure) throw new Error(unsupported)
      if (i === 0) {
        recorder.start()
        start = performance.now()
      }
      stream.getVideoTracks()[0].requestFrame?.()
      await waitUntil(start + (i + 1) * 1000 / fps, signal)
      onProgress?.(i + 1, total)
    }
    recorder.stop()
    await done
    signal?.throwIfAborted()
    const result = new Blob(chunks, { type: 'video/mp4' })
    if (!failure && result.size === 0) return null
    if (failure || result.size > MAX_BYTES || await result.slice(4, 8).text() !== 'ftyp') throw new Error(unsupported)
    return result
  } catch (cause) {
    signal?.throwIfAborted()
    throw new Error(unsupported, { cause })
  } finally {
    clearTimeout(watchdog)
    if (recorder?.state === 'recording') recorder.stop()
    stream.getTracks().forEach(track => track.stop())
  }
}

async function makeMp4(ctx, options, paint) {
  // A cold encoder can report success but emit an empty first recording.
  // Retry once with a fresh stream before asking the user to switch formats.
  const output = await recordOnce(ctx, options, paint)
  if (output) return output
  options.signal?.throwIfAborted()
  options.onProgress?.(0, options.total)
  const retry = await recordOnce(ctx, options, paint)
  if (!retry) throw new Error('Couldn’t record MP4 in this browser. Try GIF instead.')
  return retry
}

// Shared by the Studio timeline and the video/TGS exporter. All output is silent.
export async function encodeAnimation(options) {
  const { type = 'image/gif', signal, drawFrame, background } = options
  signal?.throwIfAborted()
  const plan = animationPlan(options.duration, options.fps)
  const mp4 = type === 'video/mp4'
  if (!mp4 && type !== 'image/gif') throw new Error('Choose GIF or MP4.')
  const limit = mp4 ? 1920 : 1024
  const dimension = n => mp4 ? Math.max(2, Math.floor(n / 2) * 2) : Math.round(n)
  if (![options.width, options.height].every(n => Number.isFinite(n) && n >= 1 && n <= limit)) {
    throw new Error('Animation too large. Choose a smaller size.')
  }
  const canvas = document.createElement('canvas')
  const width = canvas.width = dimension(options.width)
  const height = canvas.height = dimension(options.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: !mp4 })
  if (!ctx) throw new Error('Couldn’t open the animation editor. Try a smaller size.')
  try {
    async function paint(index) {
      signal?.throwIfAborted()
      ctx.clearRect(0, 0, width, height)
      ctx.save()
      try {
        await drawFrame(ctx, index / plan.fps, index, plan.total)
      } finally {
        ctx.restore()
      }
      signal?.throwIfAborted()
      if (mp4 || background) {
        ctx.save()
        ctx.fillStyle = background || '#ffffff'
        ctx.globalCompositeOperation = 'destination-over'
        ctx.fillRect(0, 0, width, height)
        ctx.restore()
      }
    }
    options.onProgress?.(0, plan.total)
    return await (mp4 ? makeMp4 : makeGif)(ctx, { ...options, ...plan }, paint)
  } finally {
    canvas.width = canvas.height = 0
  }
}

function seek(video, seconds, signal) {
  if (video.currentTime === seconds && !video.seeking) return
  return new Promise((resolve, reject) => {
    const failed = () => finish(new Error('Couldn’t read this video frame. Try another clip.'))
    const abort = () => finish(signal.reason)
    const timer = setTimeout(failed, 8000)
    function finish(error) {
      clearTimeout(timer)
      video.onseeked = video.onerror = null
      signal?.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve()
    }
    video.onseeked = () => finish()
    video.onerror = failed
    signal?.addEventListener('abort', abort, { once: true })
    try { video.currentTime = seconds } catch { failed() }
  })
}

export async function convertAnimation(blob, { type, signal, fps = 15, animationWidth = 320, background, onProgress } = {}) {
  if (!blob.type.startsWith('video/') && blob.type !== 'application/x-tgsticker') {
    throw new Error('Choose a video or TGS animation.')
  }
  return withFrame(blob, signal, (source, sw, sh, animation) => {
    const { width, height } = animationSize(sw, sh, animationWidth, type === 'video/mp4')
    return encodeAnimation({
      type, width, height, fps, duration: animation?.duration ?? source.duration, signal, background, onProgress,
      async drawFrame(ctx, seconds) {
        if (animation) animation.seek(seconds * animation.fps)
        else await seek(source, seconds, signal)
        ctx.drawImage(source, 0, 0, width, height)
      },
    })
  })
}
