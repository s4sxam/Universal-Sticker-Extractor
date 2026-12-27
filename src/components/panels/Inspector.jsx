import { useEffect } from 'react'
import { CheckCircle2, CircleAlert, Globe, Instagram, RefreshCw } from 'lucide-react'
import { inspect } from '../../services/inspectOps'
import { checkForInstagram } from '../../instagram/instagramChecker'
import { formatSize } from '../../utils/archive'
import Panel from '../dialogs/Panel'
import { Still } from '../preview/StickerCard'
import TgsPreview from '../preview/TgsPreview'
import ChatPlatformPreview from '../ui/ChatPlatformPreview'
import LoupeLens from '../fx/LoupeLens'

const fixes = { png: 'Convert to PNG', resize: 'Resize', trim: 'Trim edges' }

export default function Inspector({ item, checks, setChecks, open, onClose, reduced, onShare, onEdit }) {
  const result = checks.get(item.id)
  const info = result?.info
  useEffect(() => {
    if (result) return
    const controller = new AbortController()
    inspect(item, controller.signal).then(data => {
      if (controller.signal.aborted) return
      const rules = checkForInstagram(data)
      const warnings = rules.some(rule => rule.level === 'warn')
      setChecks(previous => new Map(previous).set(item.id, { info: data, rules, warnings }))
    }).catch(() => {
      if (controller.signal.aborted) return
      setChecks(previous => new Map(previous).set(item.id, { info: { unavailable: true }, rules: [] }))
    })
    return () => controller.abort()
  }, [result, item, setChecks])

  return <Panel title="Sticker details" onClose={onClose} side>
    <h3 dir="auto">{item.name}</h3>
    {!info?.unavailable && <div className="inspect-preview checker">
      {item.type === 'tgs' ? <TgsPreview sticker={item} reduced={reduced} /> :
        item.type === 'video' ? <video controls muted playsInline src={item.url} /> :
        <LoupeLens src={item.url} alt={item.name}>
          {reduced ? <Still sticker={item} /> : <img src={item.url} alt={item.name} />}
        </LoupeLens>}
    </div>}
    <dl className="details-list">
      {item.exportName && <div><dt>Download name</dt><dd dir="auto">{item.exportName}</dd></div>}
      <div><dt>Format</dt><dd>{item.blob.type}</dd></div>
      <div><dt>File size</dt><dd>{formatSize(item.size)}</dd></div>
      {info?.width && <>
        <div><dt>Dimensions</dt><dd>{info.width} × {info.height} px</dd></div>
        {info.durationSec != null && <div><dt>Duration</dt><dd>{info.durationSec.toFixed(2)} seconds</dd></div>}
        {info.frames && <div><dt>Frames</dt><dd>{info.frames} · {info.fps} fps</dd></div>}
        <div><dt>Transparency</dt><dd>{info.hasAlpha ? 'Detected' : 'None detected'}</dd></div>
      </>}
    </dl>
    {!info ? <p role="status">Reading sticker…</p> : info.unavailable ? <p role="status">Preview unavailable</p> : <>
      <div className="panel-actions">
        <button className="secondary" onClick={() => open({ type: 'convert', item })}><RefreshCw size={17} />Convert</button>
        <button className="primary" onClick={() => open({ type: 'instagram', item })}><Instagram size={17} />Instagram</button>
        <button className="secondary" onClick={() => open({ type: 'share-cloud', item })}><Globe size={17} />Share online</button>
        {onEdit && <button className="secondary" onClick={() => onEdit(item)}>Edit in Studio</button>}
        {onShare && <button className="secondary" onClick={() => onShare(item)}>Device share</button>}
      </div>
      <h3>Instagram tips</h3>
      <ul className="tip-list">{result.rules.map(rule =>
        <li key={rule.id}>
          {rule.level === 'warn' ? <CircleAlert size={17} /> : <CheckCircle2 size={17} />}
          <div>{rule.message}
            {rule.fix && <button className="text-link" onClick={() => open({ type: 'convert', item, fix: rule.fix })}>
              {fixes[rule.fix]}</button>}
          </div>
        </li>)}</ul>
      <details className="targets">
        <summary>Static export targets</summary>
        <p>Estimates based on file type, dimensions and size. Animated media may need a still frame.</p>
        <dl className="details-list">{info.platformFit.map(target =>
          <div key={target.label}><dt>{target.label}</dt><dd>{target.fits ? 'Matches' : 'Convert'}</dd></div>)}</dl>
      </details>
      {item.type !== 'tgs' && item.type !== 'video' && (
        <details className="targets">
          <summary>Preview in chat apps &amp; IG Story</summary>
          <ChatPlatformPreview src={item.url} alt={item.name} />
        </details>
      )}
    </>}
  </Panel>
}

