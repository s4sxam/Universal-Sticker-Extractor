import { create } from 'zustand'
import { blank, historyReducer, keepVisible, limitCheck, uid, usedAssets } from './model.js'
import { MAX_BYTES } from '../services/limits.js'

export const useStudio = create((set, get) => ({
  history: { past: [], present: null, future: [] }, selection: [], tool: 'move',
  message: '', revision: 0, saveState: 'idle',
  reset(doc = blank(), saved = false) {
    set({ history: historyReducer(null, { type: 'clear', doc }), selection: [], tool: 'move',
      revision: saved ? 1 : 0, message: '', saveState: saved ? 'saved' : 'idle' })
  },
  select(selection) { set({ selection }) },
  switchTool(tool) { set({ tool }) },
  commit(label, mutate, key) {
    const { history } = get()
    try {
      const prev = history.present
      const changed = mutate(prev)
      if (!changed || changed === prev) return
      const assetsChanged = changed.assets !== prev.assets
      const maybeRemoved = changed.nodes.length < prev.nodes.length ||
        changed.nodes.some((n, i) => prev.nodes[i]?.maskAssetId && !n.maskAssetId)
      const assets = (assetsChanged || maybeRemoved) ? usedAssets(changed) : prev.assets
      const doc = { ...changed, updatedAt: Date.now(), assets }
      limitCheck(doc)
      if (assetsChanged) {
        const bytes = Object.values(assets).reduce((n, item) => n + item.blob.size, 0)
        if (bytes > MAX_BYTES) throw new Error('This project is too large. Remove an image to continue.')
      }
      const next = historyReducer(history, { type: 'push', label, key, doc, time: Date.now() })
      set(state => ({ history: next, message: label, revision: state.revision + 1, saveState: 'pending',
        selection: state.selection.filter(id => next.present.nodes.some(n => n.id === id)) }))
      return true
    } catch (error) {
      set({ message: error.message })
      return false
    }
  },
  step(type) {
    const state = get()
    const item = (type === 'undo' ? state.history.past : state.history.future).at(-1)
    if (!item) return
    const history = historyReducer(state.history, { type })
    set({ history, message: (type === 'undo' ? 'Undid ' : 'Redid ') + item.label, revision: state.revision + 1,
      saveState: 'pending', selection: state.selection.filter(id => history.present.nodes.some(n => n.id === id)) })
  },
  add(nodes, assets = {}, label = 'Add layer') {
    const ok = get().commit(label, doc => ({ ...doc, nodes: [...doc.nodes, ...nodes], assets: { ...doc.assets, ...assets } }))
    if (ok) set({ selection: nodes.map(n => n.id), tool: 'move' })
  },
  patch(ids, value, label = 'Change layer', merge = false) {
    return get().commit(label, doc => ({ ...doc, nodes: doc.nodes.map(n => {
      if (!ids.includes(n.id) || (n.locked && value.locked === undefined && value.visible === undefined)) return n
      return keepVisible({ ...n, ...(typeof value === 'function' ? value(n) : value) }, doc.stage)
    }) }), merge ? label + ids.join() : undefined)
  },
  duplicate() {
    const { history, selection, add } = get()
    const group = uid()
    const nodes = history.present.nodes.filter(n => selection.includes(n.id)).map(n =>
      keepVisible({ ...n, id: uid(), group: n.group ? group : undefined, locked: false, x: n.x + 24, y: n.y + 24,
        name: n.name.slice(0, 90) + ' copy' }, history.present.stage))
    if (nodes.length) add(nodes, {}, 'Duplicate layer')
  },
  remove() {
    const { selection, commit } = get()
    if (selection.length) commit('Delete layer', doc => ({
      ...doc, nodes: doc.nodes.filter(n => n.locked || !selection.includes(n.id)),
    }))
  },
}))
