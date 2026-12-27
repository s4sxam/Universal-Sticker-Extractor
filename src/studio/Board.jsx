import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Stage, Layer, Image, Line, Rect, Transformer } from 'react-konva'
import { animated, bounds, clamp, nodeFor, snapToGuides } from './model'
import { raster, sourceBox } from './render'
import { useStudio } from './store'

function Piece({ n, assets, t, bind, masking, ...props }) {
  const [part, setPart] = useState(null)
  const { x, y, rotation, scaleX, scaleY, opacity, name, locked, visible, group, shadow, blend, animation, ...paint } = n
  const signature = JSON.stringify(paint)
  useEffect(() => {
    let stopped = false
    const update = limit => raster(n, assets, limit, masking).then(result => {
      if (!stopped) setPart(result)
    }).catch(() => useStudio.setState({ message: 'Couldn’t draw this layer. Try a smaller photo.' }))
    const quick = n.type === 'image' && !!part
    let timer
    if (quick) {
      update(512)
      timer = setTimeout(() => update(1200), 300)
    } else {
      update(1200)
    }
    return () => { stopped = true; if (timer) clearTimeout(timer) }
  }, [signature, assets[n.assetId], assets[n.maskAssetId], masking])
  const current = animated(n, t)
  const w = part?.width || n.width, h = part?.height || n.height
  return <Image ref={bind} id={n.id} x={current.x} y={current.y} rotation={current.rotation}
    scaleX={current.scaleX} scaleY={current.scaleY} width={w} height={h}
    offsetX={w / 2} offsetY={h / 2} image={part?.image} opacity={n.opacity} visible={n.visible}
    globalCompositeOperation={n.blend} shadowEnabled={!!n.shadow} shadowColor={n.shadowColor || '#101012'}
    shadowBlur={n.softness || 0} shadowOffsetX={n.offset || 0} shadowOffsetY={n.offset || 0}
    stroke={masking ? '#ff4877' : undefined} strokeWidth={masking ? 2 : 0}
    {...props} />
}

export default function Board({ doc, settings, applyMask, addText, addShape, addPhoto, fillSlot, editText, playing, view, setView, pan, busy }) {
  const { tool, selection, select, add, patch, switchTool } = useStudio()
  const holder = useRef(null)
  const stage = useRef(null)
  const transformer = useRef(null)
  const refs = useRef(new Map())
  const gesture = useRef(null)
  const pinch = useRef(null)
  const [t, setTime] = useState(0)
  const [fit, setFit] = useState(1)
  const [marks, setMarks] = useState([])
  const [overlay, setOverlay] = useState([])
  const [isTouch, setIsTouch] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
  })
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
  const shape = tool === 'shape', cutting = tool === 'cutout', drawing = tool === 'draw'

  useLayoutEffect(() => {
    function resize() {
      const { clientWidth: w, clientHeight: h } = holder.current
      setFit(Math.max(.02, Math.min((w - 44) / width, (h - 44) / height)))
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(holder.current)
    return () => observer.disconnect()
  }, [width, height])
  useLayoutEffect(() => {
    transformer.current?.nodes(moving ? editable.map(n => refs.current.get(n.id)).filter(Boolean) : [])
  }, [selection, doc, moving])
  useEffect(() => {
    if (!playing) { setTime(0); return }
    const start = performance.now()
    const timer = setInterval(() => setTime(((performance.now() - start) % 1600) / 1600), 1000 / 24)
    return () => clearInterval(timer)
  }, [playing])

  const point = () => {
    const p = stage.current.getPointerPosition()
    return [p.x / scale, p.y / scale]
  }
  function maskPoint([x, y]) {
    const pos = refs.current.get(current.id).getTransform().copy().invert().point({ x, y })
    const crop = sourceBox(current, doc.assets[current.assetId])
    const pad = (refs.current.get(current.id).width() - current.width) / 2
    return [crop.x + (pos.x - pad) * crop.w / current.width, crop.y + (pos.y - pad) * crop.h / current.height]
  }
  function pointerDown(e) {
    if (busy || playing || pinch.current || e.evt.button > 0) return
    if (pan) {
      gesture.current = { pan: true, x: e.evt.clientX, y: e.evt.clientY, view }
      return
    }
    if (moving) {
      if (e.target === stage.current) select([])
      return
    }
    if (cutting && (!current || current.type !== 'image' || current.locked || !current.visible)) return
    const p = point()
    if (tool === 'text') return addText(p)
    if (!shape && !drawing && !cutting) return
    gesture.current = { points: [p], pressure: e.evt.pointerType === 'pen' ? Math.max(.2, e.evt.pressure) : 1 }
    setOverlay(p)
  }
  function pointerMove(e) {
    const g = gesture.current
    if (!g || pinch.current) return
    if (g.pan) {
      setView({ ...g.view, x: g.view.x + e.evt.clientX - g.x, y: g.view.y + e.evt.clientY - g.y })
      return
    }
    let p = point()
    const last = g.points.at(-1)
    if (Math.hypot(last[0] - p[0], last[1] - p[1]) < 1.5 || g.points.length >= 5000) return
    if (drawing && settings.stabilizer > 0) {
      const list = g.points.slice(-settings.stabilizer).concat([p])
      p = [0, 1].map(i => list.reduce((sum, entry) => sum + entry[i], 0) / list.length)
    }
    if (shape && e.evt.shiftKey) {
      const [x, y] = g.points[0]
      const side = Math.max(Math.abs(p[0] - x), Math.abs(p[1] - y))
      p = [x + side * (p[0] < x ? -1 : 1), y + side * (p[1] < y ? -1 : 1)]
    }
    if (shape) g.points = [g.points[0], p]
    else g.points.push(p)
    setOverlay(g.points.flat())
  }
  function pointerUp() {
    const g = gesture.current
    gesture.current = null
    setOverlay([])
    if (!g || g.pan || pinch.current) return
    const xs = g.points.map(p => p[0]), ys = g.points.map(p => p[1])
    const left = Math.min(...xs), top = Math.min(...ys)
    const w = Math.max(1, Math.max(...xs) - left), h = Math.max(1, Math.max(...ys) - top)
    const geometry = { x: left + w / 2, y: top + h / 2, width: w, height: h }
    if (cutting) return applyMask(g.points.map(maskPoint), settings.mode, g.pressure)
    if (shape) return addShape(w > 4 && h > 4 ? geometry : { x: left, y: top })
    if (!drawing) return
    const brush = settings.brush
    const weight = settings.weight * g.pressure
    const node = nodeFor(doc, 'drawing', brush, {
      ...geometry, brush, weight, fill: settings.color,
      points: g.points.flatMap(([x, y]) => [x - left, y - top]),
      blend: brush === 'Eraser' ? 'destination-out' : 'source-over',
      opacity: settings.opacity * (brush === 'Highlighter' ? .35 : 1),
    })
    add([node], {}, 'Draw stroke')
    switchTool('draw')
  }
  function pick(n, e) {
    if (!moving || n.locked || pinch.current) return
    const ids = n.group
      ? doc.nodes.filter(node => node.group === n.group)
        .sort((a, b) => (a.type === 'text' ? 1 : 0) - (b.type === 'text' ? 1 : 0))
        .map(node => node.id)
      : [n.id]
    if (e.evt.shiftKey) select(selection.includes(n.id) ? selection.filter(id => !ids.includes(id)) : [...new Set([...selection, ...ids])])
    else if (!selection.includes(n.id)) select(ids)
  }
  function activateLayer(n) {
    if (busy || playing || n.locked) return
    const textTarget = n.type === 'text'
      ? n
      : n.group
        ? doc.nodes.find(item => item.group === n.group && item.type === 'text' && !item.locked)
        : null
    if (textTarget) {
      editText?.(textTarget)
      return
    }
    const slotTarget = n.slot ? n : n.placeholder ? doc.nodes.find(item => item.slot === n.placeholder && !item.locked) : null
    if (slotTarget) {
      select([slotTarget.id])
      fillSlot?.(slotTarget)
      return
    }
    select([n.id])
  }
  function drag(e, n) {
    if (pinch.current || e.evt.altKey || selection.length > 1) { setMarks([]); return }
    const target = e.target
    const others = doc.nodes.filter(item => item.visible && item.id !== n.id).map(bounds)
    const { dx, dy, lines } = snapToGuides(bounds({ ...n, ...target.position() }), others, doc.stage, (isTouch ? 10 : 6) / scale)
    target.position({ x: target.x() + dx, y: target.y() + dy })
    setMarks(lines)
  }
  function end(e) {
    setMarks([])
    if (pinch.current || !moving) return
    const ids = useStudio.getState().selection
    if (e.target.id() && ids[0] !== e.target.id() && ids.length > 1) return
    patch(ids, n => {
      const node = refs.current.get(n.id)
      if (!node) return {}
      return { ...node.position(), scaleX: node.scaleX(), scaleY: node.scaleY(), rotation: node.rotation() }
    }, 'Transform layer')
  }
  function touch(e) {
    if (e.touches.length !== 2 || busy || playing) return
    const [a, b] = e.touches
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    const angle = Math.atan2(a.clientY - b.clientY, a.clientX - b.clientX) * 180 / Math.PI
    if (!pinch.current) {
      gesture.current = null
      setOverlay([])
      pinch.current = { distance, angle, node: moving && !current?.locked ? current : null, view,
        x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }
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
    } else setView({ ...start.view, zoom: clamp(start.view.zoom * ratio, .25, 4),
      x: start.view.x + (a.clientX + b.clientX) / 2 - start.x,
      y: start.view.y + (a.clientY + b.clientY) / 2 - start.y })
  }
  function endTouch() {
    if (pinch.current?.changes) patch([pinch.current.node.id], pinch.current.changes, 'Pinch layer')
    pinch.current = null
  }
  const brushWidth = cutting && current?.type === 'image'
    ? settings.size * current.width * Math.abs(current.scaleX) / sourceBox(current, doc.assets[current.assetId]).w
    : settings.size
  const grid = []
  if (view.grid) for (let i = 1; i < 8; i++) grid.push([i * width / 8, 0, i * width / 8, height], [0, i * height / 8, width, i * height / 8])
  const surface = { width: Math.round(width * scale), height: Math.round(height * scale), transform: 'translate(' + view.x + 'px,' + view.y + 'px)' }
  return <div className="studio-board" ref={holder} onTouchStart={touch} onTouchMove={touch} onTouchEnd={endTouch}
    onTouchCancel={endTouch} role="img" aria-label={'Sticker canvas, ' + doc.nodes.length + ' layers'}>
    <div className="studio-surface" style={{ ...surface, cursor: pan ? 'grab' : moving ? 'default' : 'crosshair' }}
      onDrop={event => {
        if (busy || !event.dataTransfer.files[0]) return
        const { left, top } = event.currentTarget.getBoundingClientRect()
        const point = { x: (event.clientX - left) / scale, y: (event.clientY - top) / scale }
        const slot = doc.nodes.slice().reverse().find(n => {
          const node = refs.current.get(n.id)
          if (!n.slot || n.locked || !n.visible || !node) return false
          const local = node.getTransform().copy().invert().point(point)
          return local.x >= 0 && local.x <= node.width() && local.y >= 0 && local.y <= node.height()
        })
        if (slot) {
          event.preventDefault()
          event.stopPropagation()
          addPhoto(event.dataTransfer.files[0], slot)
        }
      }}>
      <Stage ref={stage} width={surface.width} height={surface.height} scaleX={scale} scaleY={scale}
        onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerLeave={pointerUp}
        onPointerCancel={() => { gesture.current = null; setOverlay([]) }}>
        <Layer>
          <Rect width={width} height={height} fill={background} listening={false} />
          {doc.nodes.map(n => <Piece key={n.id} n={n} assets={doc.assets} t={t}
            masking={cutting && current === n && settings.showMask} bind={node => { if (node) refs.current.set(n.id, node); else refs.current.delete(n.id) }}
            draggable={moving && !n.locked} listening={moving && !n.locked}
            onPointerDown={e => pick(n, e)}
            onDblClick={() => activateLayer(n)}
            onDblTap={() => activateLayer(n)}
            onDragMove={e => drag(e, n)} onDragEnd={end} />)}
        </Layer>
        <Layer>
          {grid.map((line, i) => <Line key={i} points={line} stroke="#838393" opacity={.45} strokeWidth={1 / scale} listening={false} />)}
          {view.safe && [.14, .84].map(f => <Line key={f} points={[0, f * height, width, f * height]} stroke="#ff647c"
            dash={[8 / scale, 5 / scale]} strokeWidth={2 / scale} listening={false} />)}
          {marks.map(({ axis, value }) => <Line key={axis} listening={false} stroke="#e948ff" strokeWidth={1.5 / scale}
            points={axis === 'x' ? [value, 0, value, height] : [0, value, width, value]} />)}
          {overlay.length > 0 && <Line points={overlay} stroke={cutting ? '#fa4470' : settings.color}
            strokeWidth={cutting ? settings.mode === 'Brush' ? brushWidth * (gesture.current?.pressure || 1) : 3 / scale : settings.weight}
            lineCap="round" lineJoin="round" opacity={.65} listening={false} />}
          <Transformer
            ref={transformer}
            anchorSize={isTouch ? 22 : 10}
            anchorCornerRadius={isTouch ? 11 : 5}
            rotateAnchorOffset={isTouch ? 36 : 24}
            padding={isTouch ? 4 : 0}
            shiftBehavior="inverted"
            borderStroke="#aa73ff"
            anchorStroke="#7845c7"
            onTransformEnd={end}
            boundBoxFunc={(old, next) => Math.abs(next.width) < 10 || Math.abs(next.height) < 10 ? old : next}
          />
        </Layer>
      </Stage>
    </div>
  </div>
}
