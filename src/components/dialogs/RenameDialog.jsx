import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { buildExportNames } from '../../services/renameOps'
import Panel from './Panel'

export default function RenameDialog({ tool, onClose }) {
  const { pack, update, view, notify } = tool
  const [template, setTemplate] = useState('{pack}_{nnn}.{ext}')
  const items = view.selection?.size ? pack.stickers.filter(s => view.selection.has(s.id)) : pack.stickers
  const preview = buildExportNames(items.slice(0, 3), template, pack.name)

  function rename(reset) {
    const names = new Map(view.names)
    if (reset) {
      for (const item of items) names.delete(item.id)
    } else {
      const results = buildExportNames(items, template, pack.name)
      items.forEach((item, i) => names.set(item.id, results[i]))
    }
    update({ names, page: 1 })
    onClose()
    notify(reset ? 'Original names restored.' : 'Download names updated.')
  }

  return <Panel title="Rename files" onClose={onClose}>
    <p>Change download names for {view.selection?.size ? 'your selection' : 'the whole pack'} ({items.length}). Your ZIP stays untouched.</p>
    <form className="rename-form" onSubmit={event => { event.preventDefault(); rename(false) }}>
      <label>Filename template
        <input type="text" maxLength={180} value={template} spellCheck="false"
          onChange={event => setTemplate(event.target.value)} />
      </label>
      <p className="field-hint">Use <code>{'{pack}'}</code> for the ZIP name, <code>{'{orig}'}</code> for the original name and <code>{'{ext}'}</code> for the output format. Number files with <code>{'{n}, {nn} or {nnn}'}</code>.</p>
      <section className="name-samples">
        <h3>Preview</h3>
        {preview.map((name, i) => <div key={i}>
          <span dir="auto">{items[i].name}</span><ArrowRight size={15} /><strong dir="auto">{name}</strong>
        </div>)}
      </section>
      <div className="panel-actions">
        <button type="button" className="secondary" disabled={!items.some(s => s.exportName)} onClick={() => rename(true)}>Reset names</button>
        <button className="primary" type="submit" disabled={!template.trim()}>Apply names</button>
      </div>
    </form>
  </Panel>
}
