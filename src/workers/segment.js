import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }

self.onmessage = async ({ data }) => {
  try {
    const size = 320 * 320
    const input = new Float32Array(size * 3)
    let high = 1
    for (let i = 0; i < data.length; i++) if (i % 4 !== 3) high = Math.max(high, data[i])
    for (let i = 0; i < size; i++) {
      input[i] = (data[4 * i] / high - 0.485) / 0.229
      input[size + i] = (data[4 * i + 1] / high - 0.456) / 0.224
      input[2 * size + i] = (data[4 * i + 2] / high - 0.406) / 0.225
    }
    self.postMessage({ progress: 0.15 })
    const session = await ort.InferenceSession.create('/ai/u2netp.onnx', { executionProviders: ['wasm'] })
    self.postMessage({ progress: 0.65 })
    const output = session.outputNames[0]
    const result = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, 320, 320]) }, [output])
    const values = result[output].data
    let low = 1
    high = 0
    for (const value of values) {
      low = Math.min(low, value)
      high = Math.max(high, value)
    }
    const mask = Uint8ClampedArray.from(values, value => 255 * (value - low) / Math.max(0.0001, high - low))
    self.postMessage({ mask }, [mask.buffer])
  } catch {
    self.postMessage({ error: true })
  }
}
