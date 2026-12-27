import { prefersReducedMotion } from './useMotionPrefs'

const COLORS = ['#ffcf48', '#bc9cff', '#5de1ac', '#ff88a7', '#73bcff']

export function burst(target, options = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  if (prefersReducedMotion()) return

  let x = window.innerWidth / 2
  let y = window.innerHeight / 2

  if (target && typeof target.getBoundingClientRect === 'function') {
    const rect = target.getBoundingClientRect()
    x = rect.left + rect.width / 2
    y = rect.top + rect.height / 2
  } else if (target && typeof target.clientX === 'number' && typeof target.clientY === 'number') {
    x = target.clientX
    y = target.clientY
  } else if (target && typeof target.x === 'number' && typeof target.y === 'number') {
    x = target.x
    y = target.y
  }

  const count = Math.min(12, Math.max(4, options.count || 10))
  const spread = options.spread || 56
  const glyphs = options.glyphs || null

  for (let i = 0; i < count; i++) {
    const el = document.createElement('span')
    el.setAttribute('aria-hidden', 'true')
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45
    const dist = spread * (0.55 + Math.random() * 0.55)
    const tx = Math.cos(angle) * dist
    const ty = Math.sin(angle) * dist - 14
    const rot = (Math.random() - 0.5) * 320
    const size = glyphs ? 14 : 6 + Math.random() * 4
    const color = COLORS[i % COLORS.length]

    el.style.position = 'fixed'
    el.style.left = `${x}px`
    el.style.top = `${y}px`
    el.style.pointerEvents = 'none'
    el.style.zIndex = 'var(--z-toast, 95)'
    el.style.willChange = 'transform, opacity'
    el.style.transform = 'translate(-50%, -50%)'

    if (glyphs) {
      el.textContent = glyphs[i % glyphs.length]
      el.style.fontSize = `${size}px`
      el.style.lineHeight = '1'
    } else {
      el.style.width = `${size}px`
      el.style.height = `${size * (i % 2 === 0 ? 1 : 0.65)}px`
      el.style.borderRadius = i % 3 === 0 ? '999px' : '2px'
      el.style.background = color
    }

    document.body.appendChild(el)

    if (typeof el.animate === 'function') {
      const anim = el.animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.4) rotate(0deg)', opacity: 1 },
          {
            transform: `translate(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px)) scale(1) rotate(${rot.toFixed(0)}deg)`,
            opacity: 0,
          },
        ],
        {
          duration: 560 + Math.random() * 140,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        }
      )
      anim.onfinish = () => el.remove()
      anim.oncancel = () => el.remove()
    } else {
      el.remove()
    }
  }
}
