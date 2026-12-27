const MAX_STORY_BYTES = 8 * 1024 * 1024
const PNG = [137, 80, 78, 71, 13, 10, 26, 10]

export async function storyAvailable(file, host) {
  if (!host || file?.type !== 'image/png' || !file.size || file.size > MAX_STORY_BYTES) return false
  try {
    return (await host.isAvailable()).installed === true
  } catch {
    return false
  }
}

export async function sendStorySticker(file, host) {
  if (!await storyAvailable(file, host)) throw new Error('Instagram is unavailable.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes.length < 24 || !PNG.every((value, i) => value === bytes[i])) throw new Error('Invalid PNG.')
  const header = new DataView(bytes.buffer)
  for (const value of [header.getUint32(16), header.getUint32(20)]) {
    if (!value || value > 4096) throw new Error('Choose a smaller PNG.')
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16384) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
  }
  await host.shareSticker({ stickerBase64: btoa(binary) })
}
