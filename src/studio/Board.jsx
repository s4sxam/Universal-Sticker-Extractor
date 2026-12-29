import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Stage, Layer, Image, Line, Rect, Transformer } from 'react-konva'
import { animated, bounds, clamp, nodeFor, snapToGuides } from './model'
import { paintSignature, raster, sourceBox } from './render'
import { useStudio } from './store'

const Piece = memo(function Piece({
  n, asset, maskAsset, masking, draggable, listening,
  onBind, onPick, onActivate, onDragStart, onDragMove, onDragEnd, onPartReady,
}) {
  const [part, setPart] = useState(null)
  const partRef = useRef(null)
  const assets = useMemo(() => {
    const map = {}
    if (n.assetId && asset) map[n.assetId] = asset
    if (n.maskAssetId && maskAsset) map[n.maskAssetId] = maskAsset
    return map
  }, [n.assetId, asset, n.maskAssetId, maskAsset])

  const signature = useMemo(() => paintSignature(n, assets), [n, assets])
  const nodeRef = useRef(n)
  nodeRef.current = n

  useEffect(() => {
    let stopped = false
    const layerNode = nodeRef.current
    const update = (limit, fast) => raster(layerNode, assets, limit, masking, { fast }).then(result => {
      if (stopped) return
      partRef.current = result
      setPart(result)
      onPartReady(layerNode.id)
    }).catch(() => {
      if (!stopped) useStudio.setState({ message: 'Couldn’t draw this layer. Try a smaller photo.' })
    })
    const quick = layerNode.type === 'image' && !!partRef.current
    let timer
    if (quick) {
      update(512, true)
      timer = setTimeout(() => update(1200, true), 180)
    } else {
      update(1200, true)
    }
    return () => { stopped = true; if (timer) clearTimeout(timer) }
  }, [signature, assets, masking, onPartReady])

  const w = part?.width || n.width
  const h = part?.height || n.height

  const handleRef = useCallback(node => onBind(n.id, node), [n.id, onBind])
  const handleDown = useCallback(e => onPick(n.id, e), [n.id, onPick])
  const handleDbl = useCallback(() => onActivate(n.id), [n.id, onActivate])
  const handleDragStart = useCallback(() => onDragStart(n.id), [n.id, onDragStart])
  const handleDragMove = useCallback(e => onDragMove(e, n.id), [n.id, onDragMove])

  return (
    <Image
      ref={handleRef}
      id={n.id}
      x={n.x}
      y={n.y}
      rotation={n.rotation}
      scaleX={n.scaleX}
      scaleY={n.scaleY}
      width={w}
      height={h}
      offsetX={w / 2}
      offsetY={h / 2}
      image={part?.image}
      opacity={n.opacity}
      visible={n.visible}
      globalCompositeOperation={n.blend}
      shadowEnabled={!!n.shadow}
      shadowColor={n.shadowColor || '#101012'}
      shadowBlur={n.softness || 0}
      shadowOffsetX={n.offset || 0}
      shadowOffsetY={n.offset || 0}
      stroke={masking ? '#ff4877' : undefined}
      strokeWidth={masking ? 2 : 0}
      draggable={draggable}
      listening={listening}
      onPointerDown={handleDown}
      onDblClick={handleDbl}
      onDblTap={handleDbl}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragEnd={onDragEnd}
    />
  )
})

export default function Board({
  doc, settings, applyMask, addText, addShape, addPhoto, fillSlot, editText,
  playing, view, setView, pan, busy, onSelectionRectChange, onGestureChange,
}) {
  const tool = useStudio(s => s.tool)
  const selection = useStudio(s => s.selection)
  const select = useStudio(s => s.select)
  const add = useStudio(s => s.add)
  const patch = useStudio(s => s.patch)
  const switchTool = useStudio(s => s.switchTool)

  const holder = useRef(null)
  const stage = useRef(null)
  const contentLayer = useRef(null)
  const overlayLayer = useRef(null)
  const overlayLine = useRef(null)
  const guideX = useRef(null)
  const guideY = useRef(null)
  const transformer = useRef(null)
  const refs = useRef(new Map())
  const gesture = useRef(null)
  const pinch = useRef(null)
  const viewRaf = useRef(0)
  const pendingView = useRef(null)
  const rectRaf = useRef(0)
  const [fit, setFit] = useState(1)
  const [grabbing, setGrabbing] = useState(false)
  const [isTouch, setIsTouch] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
  })

  // Keep latest values in refs so callbacks stay stable and Piece memo stays effective
  const latest = useRef({})
  latest.current = { doc, settings, applyMask, addText, addShape, addPhoto, fillSlot, editText, playing, view, setView, pan, busy, tool, selection, fit }

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(pointer: coarse)')
    const sync = () => setIsTouch(mq.matches || navigator.maxTouchPoints > 0)
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  const { width, height, background } = doc.stage
  const scale = fit * view.zoom
  const moving = tool === 'move' && !playing && !busy && !pan
  const current = doc.nodes.find(n => n.id === selection.at(-1))
  const editable = doc.nodes.filter(n => n.visible && !n.locked && selection.includes(n.id))
  const cutting = tool === 'cutout'

  // Coalesce view updates through requestAnimationFrame so wheel/pan/pinch stay 60fps
  const scheduleView = useCallback(updater => {
    pendingView.current = typeof updater === 'function'
      ? updater(pendingView.current || latest.current.view)
      : updater
    if (viewRaf.current) return
    viewRaf.current = requestAnimationFrame(() => {
      viewRaf.current = 0
      const next = pendingView.current
      pendingView.current = null
      if (next) latest.current.setView(next)
    })
  }, [])

  useEffect(() => () => {
    if (viewRaf.current) cancelAnimationFrame(viewRaf.current)
    if (rectRaf.current) cancelAnimationFrame(rectRaf.current)
  }, [])

  const hideGuides = useCallback(() => {
    guideX.current?.visible(false)
    guideY.current?.visible(false)
    overlayLayer.current?.batchDraw()
  }, [])

  const hideOverlay = useCallback(() => {
    const line = overlayLine.current
    if (!line) return
    line.visible(false)
    line.points([])
    overlayLayer.current?.batchDraw()
  }, [])

  const emitSelectionRect = useCallback(() => {
    if (!onSelectionRectChange) return
    if (rectRaf.current) cancelAnimationFrame(rectRaf.current)
    rectRaf.current = requestAnimationFrame(() => {
      rectRaf.current = 0
      const { selection: sel, doc: d, tool: activeTool, playing: isPlaying, busy: isBusy, pan: isPan } = latest.current
      if (sel.length !== 1 || isPlaying || isBusy || isPan || activeTool !== 'move' || gesture.current || pinch.current) {
        onSelectionRectChange(null)
        return
      }
      const node = refs.current.get(sel[0])
      const host = holder.current
      const s = stage.current
      const target = d.nodes.find(item => item.id === sel[0])
      if (!node || !host || !s || !target?.visible) {
        onSelectionRectChange(null)
        return
      }
      const box = node.getClientRect({ relativeTo: s })
      const stageRect = s.container().getBoundingClientRect()
      const hostRect = host.getBoundingClientRect()
      onSelectionRectChange({
        left: stageRect.left - hostRect.left + box.x,
        top: stageRect.top - hostRect.top + box.y,
        width: box.width,
        height: box.height,
        hostWidth: hostRect.width,
        hostHeight: hostRect.height,
      })
    })
  }, [onSelectionRectChange])

  useLayoutEffect(() => {
    const el = holder.current
    if (!el) return
    function resize() {
      const { clientWidth: w, clientHeight: h } = el
      const pad = window.innerWidth <= 760 ? 24 : 56
      setFit(Math.max(.02, Math.min((w - pad) / width, (h - pad) / height)))
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [width, height])

  const syncTransformer = useCallback(() => {
    const tr = transformer.current
    if (!tr) return
    const { doc: d, selection: sel, tool: activeTool, playing: isPlaying, busy: isBusy, pan: isPan } = latest.current
    const canMove = activeTool === 'move' && !isPlaying && !isBusy && !isPan
    const nodes = canMove
      ? d.nodes.filter(n => n.visible && !n.locked && sel.includes(n.id)).map(n => refs.current.get(n.id)).filter(Boolean)
      : []
    tr.nodes(nodes)
    tr.forceUpdate?.()
    overlayLayer.current?.batchDraw()
    emitSelectionRect()
  }, [emitSelectionRect])

  useLayoutEffect(() => {
    syncTransformer()
  }, [selection, doc, moving, scale, view.x, view.y, syncTransformer])

  // Imperative 60fps animation preview via requestAnimationFrame (zero React re-renders!)
  useEffect(() => {
    const layer = contentLayer.current
    if (!playing) {
      if (layer) {
        for (const n of latest.current.doc.nodes) {
          const kn = refs.current.get(n.id)
          if (kn) kn.setAttrs({ x: n.x, y: n.y, rotation: n.rotation, scaleX: n.scaleX, scaleY: n.scaleY })
        }
        layer.batchDraw()
      }
      emitSelectionRect()
      return
    }
    onSelectionRectChange?.(null)
    let rafId = 0
    const start = performance.now()
    const tick = now => {
      const t = ((now - start) % 1600) / 1600
      for (const n of latest.current.doc.nodes) {
        const kn = refs.current.get(n.id)
        if (!kn || !n.visible) continue
        const cur = animated(n, t)
        kn.setAttrs({ x: cur.x, y: cur.y, rotation: cur.rotation, scaleX: cur.scaleX, scaleY: cur.scaleY })
      }
      layer?.batchDraw()
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [playing, emitSelectionRect, onSelectionRectChange])

  // Non-passive wheel handler for cursor-anchored Ctrl/Meta+wheel zoom and trackpad pan
  useEffect(() => {
    const el = holder.current
    if (!el) return
    const onWheel = e => {
      if (latest.current.busy) return
      e.preventDefault()
      const currentView = pendingView.current || latest.current.view
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect()
        const mx = e.clientX - rect.left
        const my = e.clientY - rect.top
        const nextZoom = clamp(currentView.zoom * Math.exp(-e.deltaY * 0.0028), 0.25, 4)
        const ratio = nextZoom / currentView.zoom
        const dx = mx - (rect.width / 2 + currentView.x)
        const dy = my - (rect.height / 2 + currentView.y)
        scheduleView({
          ...currentView,
          zoom: nextZoom,
          x: currentView.x + dx * (1 - ratio),
          y: currentView.y + dy * (1 - ratio),
        })
      } else {
        scheduleView({
          ...currentView,
          x: currentView.x - e.deltaX,
          y: currentView.y - e.deltaY,
        })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [scheduleView])

  // Canvas coordinates from native clientX/Y (works even when pointer leaves canvas!)
  const clientToCanvas = useCallback((clientX, clientY) => {
    const s = stage.current
    if (!s) return [0, 0]
    const rect = s.container().getBoundingClientRect()
    const sc = latest.current.fit * (pendingView.current || latest.current.view).zoom
    return [(clientX - rect.left) / sc, (clientY - rect.top) / sc]
  }, [])

  const maskPoint = useCallback(([x, y]) => {
    const { doc: d, selection: sel } = latest.current
    const cur = d.nodes.find(n => n.id === sel.at(-1))
    const kn = cur && refs.current.get(cur.id)
    if (!cur || !kn) return [x, y]
    const pos = kn.getTransform().copy().invert().point({ x, y })
    const crop = sourceBox(cur, d.assets[cur.assetId])
    const pad = (kn.width() - cur.width) / 2
    return [crop.x + (pos.x - pad) * crop.w / cur.width, crop.y + (pos.y - pad) * crop.h / cur.height]
  }, [])

  // Window-level listeners attached ONLY during active draw/shape/cutout/pan gesture
  const detachGesture = useRef(null)
  const finishGesture = useCallback((cancelled = false) => {
    detachGesture.current?.()
    detachGesture.current = null
    const g = gesture.current
    gesture.current = null
    hideOverlay()
    setGrabbing(false)
    onGestureChange?.(false)
    if (!g || g.pan || cancelled || pinch.current) {
      emitSelectionRect()
      return
    }
    const { doc: d, settings: s, tool: activeTool, applyMask: maskFn, addShape: shapeFn } = latest.current
    const xs = g.points.map(p => p[0])
    const ys = g.points.map(p => p[1])
    const left = Math.min(...xs), top = Math.min(...ys)
    const w = Math.max(1, Math.max(...xs) - left)
    const h = Math.max(1, Math.max(...ys) - top)
    const geometry = { x: left + w / 2, y: top + h / 2, width: w, height: h }
    if (activeTool === 'cutout') return maskFn(g.points.map(maskPoint), s.mode, g.pressure)
    if (activeTool === 'shape') return shapeFn(w > 4 && h > 4 ? geometry : { x: left, y: top })
    if (activeTool !== 'draw') return
    const brush = s.brush
    const weight = s.weight * g.pressure
    const node = nodeFor(d, 'drawing', brush, {
      ...geometry,
      brush,
      weight,
      fill: s.color,
      points: g.points.flatMap(([x, y]) => [x - left, y - top]),
      blend: brush === 'Eraser' ? 'destination-out' : 'source-over',
      opacity: s.opacity * (brush === 'Highlighter' ? .35 : 1),
    })
    add([node], {}, 'Draw stroke')
    switchTool('draw')
  }, [hideOverlay, onGestureChange, emitSelectionRect, maskPoint, add, switchTool])

  const beginGesture = useCallback((g, initialStrokeWidth, initialStrokeColor) => {
    gesture.current = g
    onGestureChange?.(true)
    onSelectionRectChange?.(null)
    if (g.pan) {
      setGrabbing(true)
    } else if (overlayLine.current) {
      overlayLine.current.setAttrs({
        points: g.points.flat(),
        stroke: initialStrokeColor,
        strokeWidth: initialStrokeWidth,
        visible: true,
      })
      overlayLayer.current?.batchDraw()
    }

    const onMove = ev => {
      const active = gesture.current
      if (!active || pinch.current) return
      if (active.pan) {
        scheduleView({
          ...active.view,
          x: active.view.x + ev.clientX - active.x,
          y: active.view.y + ev.clientY - active.y,
        })
        return
      }
      const { tool: activeTool, settings: s } = latest.current
      let p = clientToCanvas(ev.clientX, ev.clientY)
      const last = active.points.at(-1)
      if (Math.hypot(last[0] - p[0], last[1] - p[1]) < 1.5 || active.points.length >= 5000) return
      if (activeTool === 'draw' && s.stabilizer > 0) {
        const list = active.points.slice(-s.stabilizer).concat([p])
        p = [0, 1].map(i => list.reduce((sum, entry) => sum + entry[i], 0) / list.length)
      }
      if (activeTool === 'shape' && ev.shiftKey) {
        const [x, y] = active.points[0]
        const side = Math.max(Math.abs(p[0] - x), Math.abs(p[1] - y))
        p = [x + side * (p[0] < x ? -1 : 1), y + side * (p[1] < y ? -1 : 1)]
      }
      if (activeTool === 'shape') active.points = [active.points[0], p]
      else active.points.push(p)
      if (overlayLine.current) {
        overlayLine.current.points(active.points.flat())
        overlayLayer.current?.batchDraw()
      }
    }
    const onUp = () => finishGesture(false)
    const onCancel = () => finishGesture(true)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    detachGesture.current = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
  }, [clientToCanvas, finishGesture, onGestureChange, onSelectionRectChange, scheduleView])

  useEffect(() => () => detachGesture.current?.(), [])

  const onBoardPointerDown = useCallback(e => {
    const { busy: isBusy, playing: isPlaying, pan: isPan, tool: activeTool, view: curView } = latest.current
    if (isBusy || isPlaying || pinch.current) return
    // Middle mouse button pans from anywhere in the workspace
    if (e.button === 1 || (isPan && e.button === 0)) {
      e.preventDefault()
      beginGesture({ pan: true, x: e.clientX, y: e.clientY, view: pendingView.current || curView })
      return
    }
    // Clicking the outer grey backdrop clears selection cleanly
    if (e.target === holder.current && activeTool === 'move' && e.button === 0) {
      select([])
    }
  }, [beginGesture, select])

  const onStagePointerDown = useCallback(e => {
    const { busy: isBusy, playing: isPlaying, pan: isPan, tool: activeTool, settings: s, doc: d, selection: sel, fit: f, view: curView } = latest.current
    if (isBusy || isPlaying || pinch.current) return
    const button = e.evt.button
    if (button === 1) {
      e.evt.preventDefault()
      beginGesture({ pan: true, x: e.evt.clientX, y: e.evt.clientY, view: pendingView.current || curView })
      return
    }
    if (button > 0) return
    if (isPan) {
      beginGesture({ pan: true, x: e.evt.clientX, y: e.evt.clientY, view: pendingView.current || curView })
      return
    }
    if (activeTool === 'move') {
      if (e.target === stage.current) select([])
      return
    }
    const cur = d.nodes.find(n => n.id === sel.at(-1))
    if (activeTool === 'cutout' && (!cur || cur.type !== 'image' || cur.locked || !cur.visible)) return
    const p = clientToCanvas(e.evt.clientX, e.evt.clientY)
    if (activeTool === 'text') return latest.current.addText(p)
    if (!['shape', 'draw', 'cutout'].includes(activeTool)) return
    const pressure = e.evt.pointerType === 'pen' ? Math.max(.2, e.evt.pressure) : 1
    const sc = f * (pendingView.current || curView).zoom
    const brushW = activeTool === 'cutout' && cur?.type === 'image'
      ? s.size * cur.width * Math.abs(cur.scaleX) / sourceBox(cur, d.assets[cur.assetId]).w
      : s.size
    const strokeW = activeTool === 'cutout'
      ? (s.mode === 'Brush' ? brushW * pressure : 3 / sc)
      : s.weight
    const strokeColor = activeTool === 'cutout' ? '#fa4470' : s.color
    beginGesture({ points: [p], pressure }, strokeW, strokeColor)
  }, [beginGesture, clientToCanvas, select])

  // Stable callbacks for memoized <Piece />
  const handleBind = useCallback((id, node) => {
    if (node) refs.current.set(id, node)
    else refs.current.delete(id)
  }, [])

  const handlePartReady = useCallback(id => {
    if (latest.current.selection.includes(id)) syncTransformer()
  }, [syncTransformer])

  const handlePick = useCallback((id, e) => {
    const { tool: activeTool, playing: isPlaying, busy: isBusy, pan: isPan, doc: d, selection: sel } = latest.current
    if (activeTool !== 'move' || isPlaying || isBusy || isPan || pinch.current || e.evt.button > 0) return
    const n = d.nodes.find(item => item.id === id)
    if (!n || n.locked) return
    const ids = n.group
      ? d.nodes.filter(node => node.group === n.group)
        .sort((a, b) => (a.type === 'text' ? 1 : 0) - (b.type === 'text' ? 1 : 0))
        .map(node => node.id)
      : [n.id]
    if (e.evt.shiftKey) select(sel.includes(n.id) ? sel.filter(item => !ids.includes(item)) : [...new Set([...sel, ...ids])])
    else if (!sel.includes(n.id)) select(ids)
  }, [select])

  const handleActivate = useCallback(id => {
    const { busy: isBusy, playing: isPlaying, doc: d, editText: editFn, fillSlot: slotFn } = latest.current
    if (isBusy || isPlaying) return
    const n = d.nodes.find(item => item.id === id)
    if (!n || n.locked) return
    const textTarget = n.type === 'text'
      ? n
      : n.group
        ? d.nodes.find(item => item.group === n.group && item.type === 'text' && !item.locked)
        : null
    if (textTarget) {
      editFn?.(textTarget)
      return
    }
    const slotTarget = n.slot ? n : n.placeholder ? d.nodes.find(item => item.slot === n.placeholder && !item.locked) : null
    if (slotTarget) {
      select([slotTarget.id])
      slotFn?.(slotTarget)
      return
    }
    select([n.id])
  }, [select])

  const handleDragStart = useCallback(() => {
    onGestureChange?.(true)
    onSelectionRectChange?.(null)
  }, [onGestureChange, onSelectionRectChange])

  const handleDragMove = useCallback((e, id) => {
    const { doc: d, selection: sel, fit: f, view: curView } = latest.current
    if (pinch.current || e.evt.altKey || sel.length > 1) { hideGuides(); return }
    const n = d.nodes.find(item => item.id === id)
    if (!n) return
    const target = e.target
    const others = d.nodes.filter(item => item.visible && item.id !== n.id).map(bounds)
    const sc = f * (pendingView.current || curView).zoom
    const { dx, dy, lines } = snapToGuides(bounds({ ...n, ...target.position() }), others, d.stage, (isTouch ? 10 : 6) / sc)
    target.position({ x: target.x() + dx, y: target.y() + dy })
    let hasX = false, hasY = false
    for (const { axis, value } of lines) {
      if (axis === 'x' && guideX.current) {
        guideX.current.setAttrs({ points: [value, 0, value, d.stage.height], visible: true })
        hasX = true
      }
      if (axis === 'y' && guideY.current) {
        guideY.current.setAttrs({ points: [0, value, d.stage.width, value], visible: true })
        hasY = true
      }
    }
    if (!hasX) guideX.current?.visible(false)
    if (!hasY) guideY.current?.visible(false)
    overlayLayer.current?.batchDraw()
  }, [hideGuides, isTouch])

  const handleEnd = useCallback(e => {
    hideGuides()
    onGestureChange?.(false)
    const { tool: activeTool, playing: isPlaying, busy: isBusy, pan: isPan } = latest.current
    if (pinch.current || activeTool !== 'move' || isPlaying || isBusy || isPan) return
    const ids = useStudio.getState().selection
    if (e.target.id() && ids[0] !== e.target.id() && ids.length > 1) return
    patch(ids, n => {
      const node = refs.current.get(n.id)
      if (!node) return {}
      return { ...node.position(), scaleX: node.scaleX(), scaleY: node.scaleY(), rotation: node.rotation() }
    }, 'Transform layer')
    emitSelectionRect()
  }, [hideGuides, onGestureChange, patch, emitSelectionRect])

  const handleTransformStart = useCallback(() => {
    onGestureChange?.(true)
    onSelectionRectChange?.(null)
  }, [onGestureChange, onSelectionRectChange])

  function touch(e) {
    if (e.touches.length !== 2 || busy || playing) return
    const [a, b] = e.touches
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    const angle = Math.atan2(a.clientY - b.clientY, a.clientX - b.clientX) * 180 / Math.PI
    if (!pinch.current) {
      finishGesture(true)
      const curView = pendingView.current || view
      pinch.current = {
        distance, angle, node: moving && !current?.locked ? current : null, view: curView,
        x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
      }
      onGestureChange?.(true)
      onSelectionRectChange?.(null)
      if (current) refs.current.get(current.id)?.stopDrag()
      return
    }
    const start = pinch.current
    const ratio = clamp(distance / Math.max(1, start.distance), .15, 5)
    if (start.node) {
      const n = start.node
      const node = refs.current.get(n.id)
      start.changes = { rotation: n.rotation + angle - start.angle, scaleX: n.scaleX * ratio, scaleY: n.scaleY * ratio }
      node?.setAttrs(start.changes)
      contentLayer.current?.batchDraw()
    } else {
      scheduleView({
        ...start.view,
        zoom: clamp(start.view.zoom * ratio, .25, 4),
        x: start.view.x + (a.clientX + b.clientX) / 2 - start.x,
        y: start.view.y + (a.clientY + b.clientY) / 2 - start.y,
      })
    }
  }

  function endTouch() {
    if (pinch.current?.changes) patch([pinch.current.node.id], pinch.current.changes, 'Pinch layer')
    if (pinch.current) {
      pinch.current = null
      onGestureChange?.(false)
      emitSelectionRect()
    }
  }

  const grid = useMemo(() => {
    if (!view.grid) return []
    const lines = []
    for (let i = 1; i < 8; i++) {
      lines.push([i * width / 8, 0, i * width / 8, height], [0, i * height / 8, width, i * height / 8])
    }
    return lines
  }, [view.grid, width, height])

  const surface = {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    transform: `translate3d(${view.x}px,${view.y}px,0)`,
  }
  const cursor = grabbing ? 'grabbing' : pan ? 'grab' : moving ? 'default' : 'crosshair'

  return (
    <div
      className="studio-board"
      ref={holder}
      style={{ cursor: grabbing ? 'grabbing' : pan ? 'grab' : undefined }}
      onPointerDown={onBoardPointerDown}
      onTouchStart={touch}
      onTouchMove={touch}
      onTouchEnd={endTouch}
      onTouchCancel={endTouch}
      role="img"
      aria-label={'Sticker canvas, ' + doc.nodes.length + ' layers'}
    >
      <div
        className="studio-surface"
        style={{ ...surface, cursor }}
        onDrop={event => {
          if (busy || !event.dataTransfer.files[0]) return
          const { left, top } = event.currentTarget.getBoundingClientRect()
          const dropPoint = { x: (event.clientX - left) / scale, y: (event.clientY - top) / scale }
          const slot = doc.nodes.slice().reverse().find(n => {
            const node = refs.current.get(n.id)
            if (!n.slot || n.locked || !n.visible || !node) return false
            const local = node.getTransform().copy().invert().point(dropPoint)
            return local.x >= 0 && local.x <= node.width() && local.y >= 0 && local.y <= node.height()
          })
          if (slot) {
            event.preventDefault()
            event.stopPropagation()
            addPhoto(event.dataTransfer.files[0], slot)
          }
        }}
      >
        <Stage
          ref={stage}
          width={surface.width}
          height={surface.height}
          scaleX={scale}
          scaleY={scale}
          onPointerDown={onStagePointerDown}
        >
          <Layer ref={contentLayer}>
            <Rect width={width} height={height} fill={background} listening={false} />
            {doc.nodes.map(n => (
              <Piece
                key={n.id}
                n={n}
                asset={n.assetId ? doc.assets[n.assetId] : undefined}
                maskAsset={n.maskAssetId ? doc.assets[n.maskAssetId] : undefined}
                masking={cutting && current?.id === n.id && settings.showMask}
                draggable={moving && !n.locked}
                listening={moving && !n.locked}
                onBind={handleBind}
                onPick={handlePick}
                onActivate={handleActivate}
                onDragStart={handleDragStart}
                onDragMove={handleDragMove}
                onDragEnd={handleEnd}
                onPartReady={handlePartReady}
              />
            ))}
          </Layer>
          <Layer ref={overlayLayer}>
            {grid.map((line, i) => (
              <Line key={i} points={line} stroke="#838393" opacity={.4} strokeWidth={1 / scale} listening={false} />
            ))}
            {view.safe && [.14, .84].map(f => (
              <Line key={f} points={[0, f * height, width, f * height]} stroke="#ff647c"
                dash={[8 / scale, 5 / scale]} strokeWidth={2 / scale} listening={false} />
            ))}
            <Line ref={guideX} visible={false} listening={false} stroke="#e948ff" strokeWidth={1.5 / scale} points={[0, 0, 0, height]} />
            <Line ref={guideY} visible={false} listening={false} stroke="#e948ff" strokeWidth={1.5 / scale} points={[0, 0, width, 0]} />
            <Line ref={overlayLine} visible={false} lineCap="round" lineJoin="round" opacity={.72} listening={false} points={[]} />
            <Transformer
              ref={transformer}
              anchorSize={isTouch ? 22 : 10}
              anchorCornerRadius={isTouch ? 11 : 5}
              rotateAnchorOffset={isTouch ? 36 : 24}
              padding={isTouch ? 4 : 0}
              shiftBehavior="inverted"
              borderStroke="#aa73ff"
              anchorStroke="#7845c7"
              onTransformStart={handleTransformStart}
              onTransformEnd={handleEnd}
              boundBoxFunc={(old, next) => Math.abs(next.width) < 10 || Math.abs(next.height) < 10 ? old : next}
            />
          </Layer>
        </Stage>
      </div>
    </div>
  )
}
