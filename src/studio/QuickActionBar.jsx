import {
  AlignCenter, AlignCenterHorizontal, AlignLeft, AlignRight,
  ArrowDown, ArrowUp, Copy, FlipHorizontal2, FlipVertical2,
  Lock, Pencil, Scissors, Trash2, Unlock,
} from 'lucide-react'
import { useStudio } from './store'

const ALIGN_ORDER = ['left', 'center', 'right']

export default function QuickActionBar({
  rect, node, doc, editText, activate, hidden,
}) {
  const patch = useStudio(s => s.patch)
  const commit = useStudio(s => s.commit)
  const duplicate = useStudio(s => s.duplicate)
  const remove = useStudio(s => s.remove)

  if (!rect || !node || hidden) return null

  const index = doc.nodes.findIndex(item => item.id === node.id)
  const canUp = index >= 0 && index < doc.nodes.length - 1
  const canDown = index > 0

  const reorder = delta => {
    const to = index + delta
    if (to < 0 || to >= doc.nodes.length) return
    commit('Reorder layers', d => {
      const nodes = d.nodes.slice()
      const [item] = nodes.splice(index, 1)
      nodes.splice(to, 0, item)
      return { ...d, nodes }
    })
  }

  const cycleAlign = () => {
    const cur = ALIGN_ORDER.indexOf(node.align || 'center')
    const next = ALIGN_ORDER[(cur + 1) % ALIGN_ORDER.length]
    patch([node.id], { align: next }, 'Change alignment')
  }

  const centerOnCanvas = () => {
    patch([node.id], { x: doc.stage.width / 2, y: doc.stage.height / 2 }, 'Center layer')
  }

  const AlignIcon = node.align === 'left' ? AlignLeft : node.align === 'right' ? AlignRight : AlignCenter

  // Estimate width by action count and clamp inside workspace bounds
  const estWidth = node.locked ? 148 : 340
  const half = estWidth / 2
  const centerX = rect.left + rect.width / 2
  const clampedX = Math.max(half + 10, Math.min(rect.hostWidth - half - 10, centerX))
  const barHeight = 46
  const preferAbove = rect.top > barHeight + 22
  const top = preferAbove
    ? Math.max(10, rect.top - barHeight - 14)
    : Math.min(rect.hostHeight - barHeight - 12, rect.top + rect.height + 16)

  return (
    <div
      className="st-quickbar"
      role="toolbar"
      aria-label="Selected layer actions"
      style={{
        transform: `translate3d(${Math.round(clampedX)}px, ${Math.round(top)}px, 0) translateX(-50%)`,
      }}
      onPointerDown={e => e.stopPropagation()}
    >
      {node.locked ? (
        <>
          <button type="button" title="Unlock layer" aria-label="Unlock layer"
            onClick={() => patch([node.id], { locked: false }, 'Unlock layer')}>
            <Unlock size={16} /><span>Unlock</span>
          </button>
          <span className="st-quickbar-sep" aria-hidden="true" />
          <button type="button" title="Duplicate" aria-label="Duplicate layer" onClick={duplicate}>
            <Copy size={16} />
          </button>
        </>
      ) : (
        <>
          {node.type === 'text' && (
            <>
              <button type="button" title="Edit text" aria-label="Edit text" onClick={() => editText?.(node)}>
                <Pencil size={16} /><span>Edit</span>
              </button>
              <button type="button" title={`Align: ${node.align || 'center'}`} aria-label="Cycle text alignment" onClick={cycleAlign}>
                <AlignIcon size={16} />
              </button>
              <span className="st-quickbar-sep" aria-hidden="true" />
            </>
          )}
          {node.type === 'image' && (
            <>
              <button type="button" title="Edit cutout" aria-label="Edit cutout" onClick={() => activate('cutout')}>
                <Scissors size={16} /><span>Cutout</span>
              </button>
              <span className="st-quickbar-sep" aria-hidden="true" />
            </>
          )}
          {node.type !== 'text' && (
            <>
              <button type="button" title="Flip horizontal" aria-label="Flip horizontal"
                onClick={() => patch([node.id], { scaleX: -node.scaleX }, 'Flip horizontal')}>
                <FlipHorizontal2 size={16} />
              </button>
              <button type="button" title="Flip vertical" aria-label="Flip vertical"
                onClick={() => patch([node.id], { scaleY: -node.scaleY }, 'Flip vertical')}>
                <FlipVertical2 size={16} />
              </button>
              <button type="button" title="Center on canvas" aria-label="Center on canvas" onClick={centerOnCanvas}>
                <AlignCenterHorizontal size={16} />
              </button>
              <span className="st-quickbar-sep" aria-hidden="true" />
            </>
          )}
          <button type="button" title="Bring forward" aria-label="Bring forward" disabled={!canUp} onClick={() => reorder(1)}>
            <ArrowUp size={16} />
          </button>
          <button type="button" title="Send backward" aria-label="Send backward" disabled={!canDown} onClick={() => reorder(-1)}>
            <ArrowDown size={16} />
          </button>
          <button type="button" title="Duplicate (Ctrl/⌘+D)" aria-label="Duplicate layer" onClick={duplicate}>
            <Copy size={16} />
          </button>
          <button type="button" title="Lock layer" aria-label="Lock layer"
            onClick={() => patch([node.id], { locked: true }, 'Lock layer')}>
            <Lock size={16} />
          </button>
          <span className="st-quickbar-sep" aria-hidden="true" />
          <button type="button" className="st-quickbar-danger" title="Delete (Del)" aria-label="Delete layer" onClick={remove}>
            <Trash2 size={16} />
          </button>
        </>
      )}
    </div>
  )
}
