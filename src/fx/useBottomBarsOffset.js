import { useEffect } from 'react'

const BAR_SELECTORS = '.cookie-banner, .url-paste-toast, .pack-actions'

export default function useBottomBarsOffset() {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return

    const update = () => {
      const bars = document.querySelectorAll(BAR_SELECTORS)
      let maxOffset = 0
      const vh = window.innerHeight
      for (const el of bars) {
        const style = window.getComputedStyle(el)
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue
        const rect = el.getBoundingClientRect()
        if (rect.height <= 0 || rect.bottom <= 0) continue
        const fromBottom = Math.max(0, vh - rect.top)
        if (fromBottom > maxOffset) maxOffset = fromBottom
      }
      document.documentElement.style.setProperty('--bottom-bars', `${Math.round(maxOffset)}px`)
    }

    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(update)
    }

    const observeAll = () => {
      if (!ro) return
      ro.disconnect()
      document.querySelectorAll(BAR_SELECTORS).forEach(el => ro.observe(el))
      update()
    }

    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(observeAll) : null
    mo?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] })

    observeAll()
    window.addEventListener('resize', update, { passive: true })

    return () => {
      ro?.disconnect()
      mo?.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])
}
