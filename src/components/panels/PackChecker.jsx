import { useEffect, useState } from 'react'
import { PRESETS, presetSummary } from '../../data/presets'
import { canEncodeWebp } from '../../services/imageOps'
import { checkPack } from '../../services/inspectOps'
import Panel from '../dialogs/Panel'
import '../../styles/pack-checker.css'

export default function PackChecker({ tool, open, onClose }) {
  const { pack, view } = tool
  const [webp] = useState(canEncodeWebp)
  const [done, setDone] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    checkPack(pack.stickers, controller.signal, setDone).then(value => {
      if (!controller.signal.aborted) setResult(value)
    }).catch(() => {
      if (!controller.signal.aborted) setError(true)
    })
    return () => controller.abort()
  }, [pack.stickers])
  return <Panel title="Pack checker" onClose={onClose} side>
    <p>Compare the original files in this pack with static image targets. A match checks format, dimensions and size.</p>
    {error ? <p role="alert">Couldn’t check this pack. Try a smaller ZIP.</p> : !result ? <div className="export-progress">
      <p role="status">Checking {done} of {pack.stickers.length}</p>
      <progress aria-label="Checking stickers" max={pack.stickers.length} value={done} />
      <button className="secondary" onClick={onClose}>Cancel</button>
    </div> : <>
      <p role="status">{result.total} checked{result.unavailable > 0 && ' · ' + result.unavailable + ' unavailable'}</p>
      <ul className="pack-targets">
        {Object.entries(result.counts).map(([key, count]) => {
          const target = PRESETS[key]
          const supported = webp || target.type !== 'image/webp'
          return <li key={key}>
            <div>
              <strong>{target.label}</strong>
              <p>{presetSummary(target)}</p>
              <p>{count} of {result.total} match</p>
            </div>
            {supported ? <button className="secondary" aria-label={'Convert for ' + target.label}
              onClick={() => open({ type: 'convert', preset: key })}>Convert</button>
              : <span>Requires WebP encoding</span>}
          </li>
        })}
      </ul>
      <p className="field-hint">Conversion starts with {view.selection?.size ? 'your selection' : 'the entire pack'}.
        Animated media exports as a still. WhatsApp needs a sticker app to install a pack.</p>
    </>}
  </Panel>
}
