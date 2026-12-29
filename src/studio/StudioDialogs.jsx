import { useEffect, useRef, useState } from 'react'
import { Camera, Copy, Download, FolderArchive, Globe, ImagePlus, Link2, Pencil, Trash2 } from 'lucide-react'
import Panel from '../components/dialogs/Panel'
import { copyProject, deleteProject, listProjects, loadProject, restore, saveProject } from '../db/projects'
import { layouts, makeTemplate, topics } from './templates'
import { blank, uid } from './model'
import { flush, persistent, useBlobUrl } from './persistence'
import { useStudio } from './store'
import { dataUrlToBlob, fetchPublicStickers } from '../services/cloudShareOps'
import BrandLoader from '../components/community/BrandLoader'

const names = {
  templates: 'Meme templates', library: 'My stickers', photo: 'Upload meme or sticker', file: 'Project',
  help: 'Studio shortcuts',
}

function Preview({ blob }) {
  const url = useBlobUrl(blob)
  return url ? <img src={url} alt="" /> : <span className="st-picture" />
}

const thumbColors = ['#ba9cf6', '#ffb4cb', '#ffce57', '#86e0d5']

function TemplateThumb({ layout }) {
  const cols = layout.cols || 1
  const rows = layout.rows || 1
  const barH = layout.caption === 'Caption bar' || layout.caption === 'Dark bar' ? 20 : 0
  const gridY = barH
  const gridH = 100 - barH
  const cellW = 100 / cols
  const cellH = gridH / rows
  const cells = []
  for (let i = 0; i < cols * rows; i++) {
    const cx = (i % cols) * cellW
    const cy = gridY + Math.floor(i / cols) * cellH
    cells.push(
      <g key={i}>
        <rect x={cx + 2} y={cy + 2} width={cellW - 4} height={cellH - 4} rx={4} fill={thumbColors[i % thumbColors.length]} />
        <circle cx={cx + cellW / 2} cy={cy + cellH * .44} r={Math.min(cellW, cellH) * .17}
          fill={i === 0 ? '#ffcf48' : '#fffaf0'} stroke="#201d29" strokeWidth="1.5" />
        {(!layout.caption || layout.labels) && (
          <rect x={cx + cellW * .16} y={cy + cellH * .73} width={cellW * .68} height={Math.max(4, cellH * .11)} rx={2} fill="#17151e" opacity=".78" />
        )}
      </g>,
    )
  }
  return (
    <svg className="st-template-thumb" viewBox="0 0 100 100" aria-hidden="true">
      <rect width="100" height="100" rx="6" fill="#211e2a" />
      {cells}
      {layout.caption === 'Caption bar' && <>
        <rect x="0" y="0" width="100" height={barH} fill="#ffffff" />
        <rect x="16" y="7" width="68" height="6" rx="2" fill="#17151e" />
      </>}
      {layout.caption === 'Dark bar' && <>
        <rect x="0" y="0" width="100" height={barH} fill="#14121b" />
        <rect x="16" y="7" width="68" height="6" rx="2" fill="#ffffff" />
      </>}
      {layout.caption === 'Classic' && <>
        <rect x="16" y="8" width="68" height="8" rx="2" fill="#ffffff" stroke="#19171d" strokeWidth="1.5" />
        <rect x="16" y="84" width="68" height="8" rx="2" fill="#ffffff" stroke="#19171d" strokeWidth="1.5" />
      </>}
      {layout.caption === 'Speech bubble' && (
        <g>
          <rect x="30" y="8" width="58" height="22" rx="7" fill="#ffffff" stroke="#19171d" strokeWidth="1.5" />
          <polygon points="44,30 38,38 52,30" fill="#ffffff" stroke="#19171d" strokeWidth="1.2" />
          <rect x="38" y="16" width="42" height="5" rx="2" fill="#17151e" />
        </g>
      )}
      {layout.caption === 'Double speech' && (
        <g>
          <rect x="6" y="7" width="42" height="18" rx="6" fill="#ffffff" stroke="#19171d" strokeWidth="1.4" />
          <rect x="13" y="13.5" width="28" height="4.5" rx="2" fill="#17151e" />
          <rect x="52" y="16" width="42" height="18" rx="6" fill="#ffcf48" stroke="#19171d" strokeWidth="1.4" />
          <rect x="59" y="22.5" width="28" height="4.5" rx="2" fill="#17151e" />
        </g>
      )}
      {layout.caption === 'Subtitle' && (
        <rect x="20" y="82" width="60" height="7" rx="3" fill="#ffffff" opacity=".92" />
      )}
      {layout.caption === 'Breaking news' && (
        <g>
          <rect x="5" y="79" width="90" height="15" rx="4" fill="#d62839" stroke="#ffffff" strokeWidth="1.2" />
          <rect x="8" y="73" width="24" height="7" rx="2" fill="#ffcf48" />
          <rect x="14" y="84" width="68" height="5" rx="2" fill="#ffffff" />
        </g>
      )}
      {layout.caption === 'POV' && (
        <g>
          <rect x="12" y="8" width="76" height="14" rx="7" fill="#ffffff" />
          <rect x="22" y="13" width="56" height="4.5" rx="2" fill="#17151e" />
        </g>
      )}
      {layout.caption === 'Poster' && (
        <g>
          <rect x="0" y="76" width="100" height="24" fill="#14121b" />
          <rect x="18" y="81" width="64" height="6" rx="2" fill="#ffcf48" />
          <rect x="28" y="90" width="44" height="3.5" rx="1.5" fill="#f3f1fa" />
        </g>
      )}
      {layout.badge === 'VS' && (
        <g>
          <circle cx="50" cy="60" r="11" fill="#ffcf48" stroke="#17151e" strokeWidth="2" />
          <text x="50" y="63.5" textAnchor="middle" fontSize="9" fontWeight="900" fill="#17151e">VS</text>
        </g>
      )}
    </svg>
  )
}

function Templates({ start, show }) {
  const [topic, setTopic] = useState(topics[0])
  return <>
    <p>Pick any layout. Replace panel photos and edit every caption directly on the canvas or in the side panel.</p>
    <div className="st-actions">{topics.map(name => <button key={name} aria-pressed={topic === name} onClick={() => setTopic(name)}>{name}</button>)}</div>
    <div className="st-templates">{layouts.map(layout =>
      <button key={layout.title} onClick={() => start(makeTemplate(layout, topic), false, true)}>
        <TemplateThumb layout={layout} /><span dir="auto">{layout.title}</span>
      </button>)}</div>
    {persistent && <button className="secondary" onClick={() => show('library')}>Use my saved designs</button>}
  </>
}

const shortcuts = [
  ['V', 'Move'], ['T', 'Text'], ['S', 'Shapes'], ['P', 'Draw'], ['B', 'Cutout'], ['X', 'Erase or restore'],
  ['[ / ]', 'Brush size or layer order'], ['Arrows', 'Nudge layer'], ['Shift + arrows', 'Nudge 10 px'],
  ['Ctrl/⌘ + D', 'Duplicate'], ['Delete', 'Remove layer'], ['Ctrl/⌘ + Z', 'Undo'],
  ['Ctrl/⌘ + Shift + Z / Y', 'Redo'], ['F2', 'Rename layer'], ['Space / Middle-drag', 'Pan'],
  ['Ctrl/⌘ + scroll', 'Zoom at cursor'], ['+ / − / 0', 'Zoom or fit'], ['?', 'Studio shortcuts'],
]

export default function StudioDialogs({ panel, show, openDoc, doc, addPhoto, addPhotos, slot, picker, camera, restore: restoreInput, saveBackup, tool }) {
  const [error, setError] = useState('')
  const [action, setAction] = useState(null)
  const [projects, update] = useState([])
  const [pending, wait] = useState(false)
  const [query, setQuery] = useState('')
  const [count, more] = useState(48)
  const [name, rename] = useState('')
  const [community, setCommunity] = useState([])
  const [communityOpen, setCommunityOpen] = useState(false)
  const [communityLoading, setCommunityLoading] = useState(false)
  const zipInput = useRef(null)
  const state = useStudio()
  async function run(fn) {
    if (pending) return
    wait(true)
    setError('')
    try { await fn() }
    catch (err) { setError(err.message || 'This project couldn’t be opened.') }
    finally { wait(false) }
  }
  async function refresh() {
    if (!persistent) return
    await flush()
    update(await listProjects())
  }
  useEffect(() => {
    setAction(null)
    setError('')
    if (panel === 'library') run(refresh)
  }, [panel])
  function start(next, saved, imported) {
    if (state.revision && (!persistent || state.saveState === 'error')) {
      setAction({ replace: next, saved, imported })
      return
    }
    return run(() => openDoc(next, saved, imported))
  }
  async function loadFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    await run(async () => {
      const next = await restore(file)
      if (projects.some(item => item.id === next.id) || next.id === doc.id) setAction({ restore: next })
      else if (!persistent && state.revision) setAction({ replace: next, imported: true })
      else await openDoc(next, false, true)
    })
  }
  async function loadPackZip(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    await tool.openZip(file, true)
  }
  async function loadCommunity() {
    setCommunityOpen(true)
    if (community.length || communityLoading) return
    setCommunityLoading(true)
    try {
      setCommunity(await fetchPublicStickers(16))
    } catch {
      setError('Couldn’t load community stickers right now.')
    } finally {
      setCommunityLoading(false)
    }
  }
  function pickCommunity(item) {
    const blob = dataUrlToBlob(item.previewDataUrl)
    const ext = blob.type === 'image/png' ? 'png' : 'webp'
    addPhoto({ blob, name: (item.title || 'sticker') + '.' + ext }, slot)
  }
  const stickers = tool.pack?.stickers.filter(s => s.name.toLowerCase().includes(query.toLowerCase())) || []
  const title = action?.remove ? 'Delete project?' : action?.clear ? 'Delete all Studio data?' : action?.rename ?
    'Rename project' : action?.restore ? 'Backup already exists' : action?.replace ? 'Replace current work?' : slot ? 'Fill panel ' + slot.slot : names[panel]
  return <Panel title={title} onClose={() => action ? setAction(null) : show(null)}>
    <div className="st-dialog">
      {(error || tool.error) && <p role="alert">{error || tool.error}</p>}
      {(pending || tool.loading) && <p role="status">{tool.loading ? 'Reading sticker pack…' : 'Working…'}</p>}
      {action ? <>
        {(action.clear || action.remove) && <>
          <p>{action.clear ? 'All saved projects and their assets will be removed from this browser.' : 'This project will be removed from this browser.'} Download a backup first if you want to keep it.</p>
          <button className="primary" disabled={pending} onClick={() => run(async () => {
            await flush()
            if (action.clear || action.remove.id === doc.id) state.reset(blank())
            await deleteProject(action.remove?.id)
            await refresh()
            setAction(null)
            useStudio.setState({ message: 'Deleted.' })
          })}>Delete permanently</button>
        </>}
        {action.rename && <>
          <label>Project name<input type="text" value={name} maxLength={90} onChange={e => rename(e.target.value)}/></label>
          <button className="primary" disabled={!name.trim() || pending} onClick={() => run(async () => {
            if (action.rename.id === doc.id) {
              state.commit('Rename project', d => ({ ...d, name }))
              await flush()
            } else {
              const previous = await loadProject(action.rename.id)
              await saveProject({ ...previous, name, updatedAt: Date.now() }, action.rename.thumbnail)
            }
            await refresh()
            setAction(null)
          })}>Save name</button>
        </>}
        {action.restore && <>
          <p>Keep both versions or replace the existing project with the backup.</p>
          {persistent && <button className="primary" onClick={() => run(() => openDoc({ ...action.restore, id: uid() }, false, true))}>Keep both</button>}
          <button className="secondary" onClick={() => run(() => openDoc(action.restore, false, true))}>Replace</button>
        </>}
        {action.replace && <>
          <p>The current design is only in this tab. Download a backup before switching projects.</p>
          <button className="secondary" onClick={() => saveBackup()}>Download backup</button>
          <button className="primary" disabled={pending} onClick={() => run(() => openDoc(action.replace, action.saved, action.imported, true))}>Replace</button>
        </>}
        <button className="st-link" onClick={() => setAction(null)}>Cancel</button>
      </> : panel === 'templates' ? <Templates {...{ start, show }}/> : panel === 'library' ? <>
        <p>{persistent ? 'Stored on this device only. Keep a backup before clearing browser data.' : 'The single-file edition keeps the current project in this tab. Save and restore ZIP backups to keep your work.'}</p>
        <input hidden ref={restoreInput} aria-label="Studio backup" type="file" accept=".zip,application/zip" onChange={loadFile}/>
        <div className="st-actions">
          <button onClick={() => restoreInput.current.click()}>Restore backup</button>
          <button onClick={() => saveBackup()}>Download backup</button>
        </div>
        {persistent && !pending && !projects.length && <p>No saved stickers yet. Start a design to save it here.</p>}
        {projects.map(item => <article className="st-project" key={item.id}>
          <button className="st-load" onClick={() => run(async () => openDoc(await loadProject(item.id), true))}>
            <Preview blob={item.thumbnail}/><span dir="auto">{item.name || 'Untitled'}</span>
          </button>
          <div className="st-actions">
            <button aria-label={'Rename ' + item.name} title="Rename" onClick={() => { setAction({ rename: item }); rename(item.name) }}><Pencil size={17}/></button>
            <button aria-label={'Duplicate ' + item.name} title="Duplicate" onClick={() => run(async () => {
              await copyProject(item, item.name.slice(0, 92) + ' copy')
              await refresh()
            })}><Copy size={17}/></button>
            <button aria-label={'Download backup of ' + item.name} title="Backup" onClick={() => run(async () => saveBackup(await loadProject(item.id)))}><Download size={17}/></button>
            <button aria-label={'Delete ' + item.name} title="Delete" onClick={() => setAction({ remove: item })}><Trash2 size={17}/></button>
          </div>
        </article>)}
        {projects.length > 0 && <button className="secondary" onClick={() => setAction({ clear: true })}>Delete all Studio data</button>}
        <button className="primary" onClick={() => start(blank())}>New sticker</button>
      </> : panel === 'photo' ? <>
        <input hidden ref={zipInput} aria-label="Import sticker pack ZIP" type="file" accept=".zip,application/zip" onChange={loadPackZip} />
        <div className="st-actions">
          <button className="primary" onClick={() => picker.current.click()}><ImagePlus size={18}/>{slot ? 'Upload photo' : 'Upload memes / stickers'}</button>
          <button onClick={() => camera.current.click()}><Camera size={18}/>Camera</button>
        </div>
        <div className="st-actions">
          <button onClick={() => zipInput.current.click()}><FolderArchive size={18}/>{tool.pack ? 'Open different ZIP' : 'Import sticker ZIP'}</button>
          <button onClick={() => show('url')}><Link2 size={18}/>Import from URL</button>
          <button onClick={loadCommunity}><Globe size={18}/>Community stickers</button>
        </div>
        <p>Upload PNG, JPG, WebP, GIF, AVIF, SVG or a Telegram sticker ZIP pack. Drop multiple files directly onto the canvas anytime.</p>
        {communityOpen && <>
          <h3>Community shared</h3>
          {communityLoading ? <BrandLoader compact label="Loading community stickers…" /> : !community.length ? <p>No shared stickers yet.</p> : (
            <div className="st-pick">{community.map(item => <button key={item.id} onClick={() => pickCommunity(item)} title={item.title}>
              <img src={item.previewDataUrl} alt="" /><span dir="auto">{item.title}</span>
            </button>)}</div>
          )}
        </>}
        {tool.pack && <>
          <h3>From your open pack ({tool.pack.stickers.length})</h3>
          <input type="search" aria-label="Find a sticker" value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a sticker"/>
          <div className="st-pick">{stickers.slice(0, count).map(s => <button key={s.id} onClick={() => addPhoto(s, slot)} title={s.name}>
            {s.type === 'image' ? <img src={s.url} alt=""/> : <b>{s.ext.toUpperCase()}</b>}<span dir="auto">{s.name}</span>
          </button>)}</div>
          {stickers.length > count && <button className="secondary" onClick={() => more(count + 48)}>Show more</button>}
        </>}
      </> : panel === 'file' ? <>
        <h3>New canvas</h3>
        <div className="st-actions">
          <button onClick={() => start(blank(512))}>512 × 512</button>
          <button onClick={() => start(blank())}>1024 × 1024</button>
          <button onClick={() => start(blank(1080, 1920, 'My story'))}>Story</button>
        </div>
        <button className="secondary" onClick={() => show('templates')}>Meme templates</button>
        <button className="secondary" onClick={() => show('photo')}>Upload meme, sticker or ZIP</button>
        <button className="secondary" onClick={() => show('library')}>My stickers &amp; backups</button>
        <button className="secondary" onClick={() => saveBackup()}>Download backup</button>
        <button className="secondary" onClick={() => show('help')}>Studio shortcuts</button>
      </> : <dl className="shortcuts">{shortcuts.map(([key, title]) =>
        <div key={key}><dt><kbd>{key}</kbd></dt><dd>{title}</dd></div>)}</dl>}
    </div>
  </Panel>
}
