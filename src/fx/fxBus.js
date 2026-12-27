const listeners = new Map()

export function on(event, handler) {
  if (!event || typeof handler !== 'function') return () => {}
  let set = listeners.get(event)
  if (!set) {
    set = new Set()
    listeners.set(event, set)
  }
  set.add(handler)
  return () => {
    set.delete(handler)
    if (set.size === 0) listeners.delete(event)
  }
}

export function emit(event, data) {
  const set = listeners.get(event)
  if (!set) return
  for (const handler of [...set]) {
    try {
      handler(data)
    } catch (err) {
      if (typeof console !== 'undefined') console.warn(`[fxBus] ${event} handler error`, err)
    }
  }
}
