import { readFile } from 'node:fs/promises'
import { originals } from '../library/original.js'
import { permitted, eligible } from '../library/policy.js'
import { renderEffect } from '../library/effects.js'
import { parseByteRange } from '../library/range.js'

export async function asset(req,res) {
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  if (!['GET','HEAD'].includes(req.method)) return res.status(405).end()
  const { id, action } = req.query || {}
  const row = originals.find(x=>x.id===id)
  if (!row || !eligible(row) || !['play','download','preview','remix'].includes(action) ||
    !permitted(row,action) || (row.mediaType==='audio' && action==='preview')) return res.status(404).end()
  const ext = action==='preview' || row.mediaType==='image' ? 'png' : row.mediaType==='video' ? 'mp4':'wav'
  try {
    const bytes = ext==='wav' ? renderEffect(id) :
      await readFile(new URL('../library/pack/' + row.id + '.' + ext,import.meta.url))
    res.setHeader('Content-Type', {mp4:'video/mp4',png:'image/png',wav:'audio/wav'}[ext])
    res.setHeader('Accept-Ranges','bytes')
    if (action==='download') res.setHeader('Content-Disposition','attachment; filename="'+id+'.'+ext+'"')
    const range = parseByteRange(req.headers?.range,bytes.length)
    if (range?.invalid) {
      res.setHeader('Content-Range','bytes */'+bytes.length)
      return res.status(416).end()
    }
    if (range) {
      res.status(206)
      res.setHeader('Content-Range','bytes '+range.start+'-'+range.end+'/'+bytes.length)
    }
    const data = range ? bytes.subarray(range.start,range.end+1) : bytes
    res.setHeader('Content-Length',String(data.length))
    return res.end(req.method==='HEAD' ? undefined : data)
  } catch { return res.status(404).end() }
}
